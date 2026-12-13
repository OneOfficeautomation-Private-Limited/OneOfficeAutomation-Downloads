// Single sign-on in front of a static portal (docs, downloads): people sign in with their oneofficeautomation.com
// account, and only people with access to this portal (the `ooa_portals` claim) see any page. nginx asks this service
// before every page (auth_request to /_sso/check); everything else of the site stays plain files.
//
// Its own module: no dependencies outside Node, its own settings file, its own session file, its own tests
// (test.mjs next to this). How it is installed and switched: README.md next to this.
//
//   /_sso/check      (nginx only) 204 = let the page through, 401 = show the sign-in page. Every 15 minutes the
//                    refresh token is used; signed out on .com or access removed ends the session. .com unreachable:
//                    the session goes on for at most 60 minutes.
//   /_sso/wall       (nginx only, for a 401) the sign-in page: 200 at /, 401 elsewhere
//   /_sso/signin     to .com (authorization code + PKCE, state, nonce); the answer comes back to /_sso/callback
//   /_sso/signout    a page with a Sign out button; the POST ends the session, revokes the token, goes on to .com
//   /_sso/signed-out the page after signing out
//   /_sso/assets/*   the page's look (logo, CSS, fonts)
//   /_sso/me         who is signed in, for the shared portal frame (packages/portal-frame): { name, detail } or 401
//   POST /api/sso/backchannel-logout   .com signs a person out (logout_token, by sid or sub)
//   /get/<release>/<file>, /_sso/entitlements   licence-checked downloads (downloads.mjs; only with DL_LICENSES_URL)
//
// Settings (environment, from the settings file): SSO_PORTAL, SSO_SITE_NAME, SSO_BASE_URL, SSO_ISSUER, SSO_CLIENT_ID,
// SSO_CLIENT_SECRET, SSO_KEY (32 bytes, hex), SSO_PORT, SSO_DATA (session file); for downloads the DL_* settings
// and SERVICE_KEY_DOWNLOADS (downloads.mjs).
import http from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seal, unseal, idpClient, checkIdToken, portalRole, b64urlSha, sec, LOGOUT_EVENT } from './oidc.mjs';
import { downloadsConfig, createDownloads, ruleLabel, keyOf, plainGetUri } from './downloads.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

// The shared portal frame (packages/portal-frame), so the sign-in page has the same side rail as every portal. On the
// server the deploy puts a copy in ./frame; in the repository it is the package itself. Without it the plain page shows.
const FRAME_DIR = [process.env.SSO_FRAME_DIR, path.join(here, 'frame'), path.join(here, '..', '..', '..', 'packages', 'portal-frame')]
  .find((d) => d && existsSync(path.join(d, 'frame.mjs')));
const FRAME = FRAME_DIR ? await import(pathToFileURL(path.join(FRAME_DIR, 'frame.mjs')).href) : null;
// a few words about the site beside the sign-in card (assets/pitch.json, by portal)
const PITCH = (() => { try { return JSON.parse(readFileSync(path.join(here, 'assets', 'pitch.json'), 'utf8')); } catch { return {}; } })();

/** Who the person is, for /_sso/me: name, company (partner company first) and role on this portal. */
function personOf(c, portal) {
  const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const role = portalRole(c, portal);
  return {
    name: str(c.name, 200),
    company: str(c.ooa_partner_org?.name, 200) || str(c.ooa_company, 200),
    role: role === 'admin' ? 'Admin' : role ? 'Member' : '',
    staff: c.ooa_staff === true,
  };
}
const CHECK_MS = 14 * 60000;
const RETRY_MS = 60000;
const UNREACHABLE_MS = 60 * 60000;
const SESSION_MS = 14 * 86400000; // a session not used for 14 days ends
const LOGIN_MS = 15 * 60000;
const SKEW_S = 120;
const SCOPE = 'openid email profile ooa.portals offline_access';
const KEY_RE = /^[a-z][a-z0-9]{1,19}$/;

/** The settings from the environment. Throws when one is missing or wrong, so a bad file stops the start. */
export function configFromEnv(env = process.env) {
  const c = {
    portal: env.SSO_PORTAL || '',
    siteName: env.SSO_SITE_NAME || env.SSO_PORTAL || 'this site',
    open: String(env.SSO_OPEN ?? 'on').toLowerCase() !== 'off', // anyone with a .com account may open it (docs, downloads)
    baseUrl: (env.SSO_BASE_URL || '').replace(/\/+$/, ''),
    issuer: (env.SSO_ISSUER || 'https://oneofficeautomation.com').replace(/\/+$/, ''),
    clientId: env.SSO_CLIENT_ID || '',
    clientSecret: env.SSO_CLIENT_SECRET || '',
    port: Number(env.SSO_PORT || 0),
    host: env.SSO_HOST || '127.0.0.1',
    dataFile: env.SSO_DATA || '',
    key: null,
    downloads: downloadsConfig(env), // null: no licence-checked downloads (docs, or downloads before it is set up)
  };
  const raw = String(env.SSO_KEY ?? '').trim();
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  const missing = [];
  if (!KEY_RE.test(c.portal)) missing.push('SSO_PORTAL');
  if (!/^https?:\/\/[^/]+$/.test(c.baseUrl)) missing.push('SSO_BASE_URL');
  if (!/^https?:\/\/[^/]+$/.test(c.issuer)) missing.push('SSO_ISSUER');
  if (!c.clientId) missing.push('SSO_CLIENT_ID');
  if (!c.clientSecret) missing.push('SSO_CLIENT_SECRET');
  if (key.length !== 32) missing.push('SSO_KEY (32 bytes: openssl rand -hex 32)');
  if (!Number.isInteger(c.port) || c.port < 0 || c.port > 65535) missing.push('SSO_PORT');
  if (missing.length) throw new Error(`These settings are missing or wrong: ${missing.join(', ')}`);
  c.key = key;
  return c;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
/** ?v= on the stylesheet and script links: changes when their content changes, so a new release never shows with old cached CSS. */
const ASSET_V = (() => {
  const h = createHash('sha256');
  for (const f of [path.join(FRAME_DIR ?? '', 'frame.css'), path.join(FRAME_DIR ?? '', 'frame.js'), path.join(here, 'assets', 'gate.css')]) {
    try { h.update(readFileSync(f)); } catch { /* the frame may be missing: the plain page is used */ }
  }
  return h.digest('hex').slice(0, 10);
})();
const token = (n = 32) => randomBytes(n).toString('base64url');
const sameText = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
/** Where to go after signing in: a page of this site, never one of the sign-in addresses. */
const safeNext = (n) => (typeof n === 'string' && /^\/(?!\/)[\w\-/?=&%.#~+]*$/.test(n) && !n.startsWith('/_sso/') && n.length <= 500 ? n : '/');

/** The sessions and pending sign-ins, kept in memory and written to one file (refresh tokens sealed with SSO_KEY). */
function createStore(file) {
  const st = { sessions: {}, logins: {}, seen: {} };
  if (file && existsSync(file)) {
    try { Object.assign(st, JSON.parse(readFileSync(file, 'utf8'))); } catch { /* a broken file: everyone signs in again */ }
  }
  let timer = null;
  const save = () => {
    if (!file || timer) return;
    timer = setTimeout(() => {
      timer = null;
      const tmp = `${file}.tmp`;
      writeFileSync(tmp, JSON.stringify(st), { mode: 0o600 });
      renameSync(tmp, file);
    }, 200);
    timer.unref?.();
  };
  const flush = () => { if (timer) { clearTimeout(timer); timer = null; } if (file) { writeFileSync(`${file}.tmp`, JSON.stringify(st), { mode: 0o600 }); renameSync(`${file}.tmp`, file); } };
  const prune = () => {
    const t = Date.now();
    for (const [k, s] of Object.entries(st.sessions)) if (t - s.usedAt > SESSION_MS) delete st.sessions[k];
    for (const [k, l] of Object.entries(st.logins)) if (t - l.at > LOGIN_MS) delete st.logins[k];
    for (const [k, at] of Object.entries(st.seen)) if (t - at > 86400000) delete st.seen[k];
    save();
  };
  return { st, save, flush, prune };
}

/** The service. opt.client: for tests, makes the .com client. Returns { server, store, cfg }. */
export function createService(cfg, opt = {}) {
  const idp = (opt.client ?? idpClient)(cfg);
  const store = createStore(cfg.dataFile);
  const { st } = store;
  const secure = cfg.baseUrl.startsWith('https://');
  const COOKIE = `ooa_sso_${cfg.portal}`;
  const LOGIN_COOKIE = `ooa_sso_${cfg.portal}_login`;
  const issuerOrigin = new URL(cfg.issuer).origin;
  const busy = new Map(); // session key -> running check
  const log = opt.log ?? console;
  const frame = opt.frame === undefined ? FRAME : opt.frame;
  const dl = cfg.downloads ? createDownloads(cfg.downloads, { log, fetchImpl: opt.fetchLicenses }) : null;

  const cookies = (req) => Object.fromEntries(String(req.headers.cookie ?? '').split(';').map((c) => c.trim().split('='))
    .filter((p) => p.length === 2).map(([k, v]) => { try { return [k, decodeURIComponent(v)]; } catch { return [k, '']; } }));
  const setCookie = (name, value, maxAgeS) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}; Max-Age=${maxAgeS}`;
  const headers = (extra = {}) => ({
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'x-robots-tag': 'noindex, nofollow',
    'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self' ${issuerOrigin}; frame-ancestors 'none'`,
    ...extra,
  });
  /** A page in the portal frame: the side rail (welcome, More sites, language, fold), a card, and the site's few words. */
  const framed = (res, status, title, body, extra, { choices = [], aside = false } = {}) => {
    const p = aside ? (PITCH[cfg.portal] ?? {}) : {};
    // the site's few words go below the card, in one centred column
    const words = p.title ? `<section class="gate-aside"><span class="eyebrow">About ${esc(cfg.siteName)}</span><h2>${esc(p.title)}</h2>${p.text ? `<p class="lead">${esc(p.text)}</p>` : ''}${(p.points ?? []).length ? `<ul class="gate-points">${p.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</section>` : '';
    const content = `<main id="main" class="gate"><section class="gate-card"><h1>${esc(title)}</h1>
${body}${choices.length ? `<div class="gate-choices">${frame.signInButtons(choices, undefined, 'gate-btn')}</div>` : ''}${extra.after ?? ''}</section>${words}</main>`;
    const html = frame.renderFrame({
      portal: cfg.siteName, site: cfg.portal, home: '/', path: '/', title,
      tree: [{ href: '/', label: 'Home', labelKey: 'frame.home', icon: 'home' }],
      user: null, signIn: choices, signInOnPage: true, logoSrc: '/_sso/assets/logo.svg',
      rail: frame.railFromCookie(res.req?.headers?.cookie), content,
    });
    const { after, ...hdr } = extra;
    res.writeHead(status, headers(hdr));
    res.end(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)} · ${esc(cfg.siteName)}</title>
<link rel="icon" href="/_sso/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/_sso/frame/frame.css?v=${ASSET_V}">
<link rel="stylesheet" href="/_sso/assets/gate.css?v=${ASSET_V}">
<script src="/_sso/frame/frame.js?v=${ASSET_V}"></script>
</head>
<body data-ooa-sso class="framed">
${html}
</body>
</html>`);
  };
  const page = (res, status, title, body, extra = {}, opt2 = {}) => {
    if (frame) return framed(res, status, title, body, extra, opt2);
    const { after, ...hdr } = extra;
    const buttons = (opt2.choices ?? []).map((c) => `<a class="btn${c.kind === 'register' ? '' : ' line'}" href="${esc(c.href)}">${esc({ register: 'Register', customer: 'Customer or partner sign in', employee: 'Employee sign in' }[c.kind])}</a>`).join('\n');
    body = `${body}${buttons ? `<p class="choices">${buttons}</p>` : ''}${after ?? ''}`;
    extra = hdr;
    res.writeHead(status, headers(extra));
    res.end(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)} · ${esc(cfg.siteName)}</title>
<link rel="icon" href="/_sso/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/_sso/assets/sso.css">
</head>
<body data-ooa-sso>
<header class="bar"><img src="/_sso/assets/logo.svg" alt="ONEOFFICEAUTOMATION" width="72" height="44"><span>${esc(cfg.siteName)}</span></header>
<main class="band">
<h1>${esc(title)}</h1>
${body}
</main>
<footer class="foot"><span>ONEOFFICEAUTOMATION</span><a href="${esc(cfg.issuer)}/">oneofficeautomation.com</a></footer>
</body>
</html>`);
  };
  const redirect = (res, to, extra = {}) => { res.writeHead(303, { location: to, 'cache-control': 'no-store', ...extra }); res.end(); };
  const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };

  const signInLink = (next) => `/_sso/signin?next=${encodeURIComponent(safeNext(next))}`;
  // signed out: Register (on .com, then back here) / Customer or partner sign in / Employee sign in (two steps, staff)
  const registerLink = (next) => `${cfg.issuer}/signup?continue=${encodeURIComponent(`${cfg.baseUrl}${signInLink(next)}`)}&portal=${encodeURIComponent(cfg.portal)}`;
  const wall = (res, status, next, note = '') => page(res, status, `Sign in to ${cfg.siteName}`, `
${note ? `<p class="note">${esc(note)}</p>` : ''}<p>Use your oneofficeautomation.com account. One account works on every OneOfficeAutomation site.</p>`,
  { after: `<p class="small">Employee sign-in needs a staff account and two-step sign-in.${cfg.open ? '' : ` After registering, ask for access to ${esc(cfg.siteName)}.`}</p>` },
  { aside: true, choices: [
    { kind: 'customer', href: signInLink(next) },
    { kind: 'employee', href: `${signInLink(next)}&as=staff` },
    { kind: 'register', href: registerLink(next) },
  ] });
  const NOTES = {
    ended: 'Your sign-in ended (you signed out on oneofficeautomation.com, or your access was removed).',
    unreachable: 'oneofficeautomation.com could not be reached for an hour, so you were signed out. Try again.',
  };

  /** The session of this request, or null. Checks it with .com when due; ends it when .com says so. */
  const sessionOf = async (req) => {
    const t = cookies(req)[COOKIE];
    if (!t || t.length > 100) return null;
    const key = sha256(t);
    const s = st.sessions[key];
    if (!s) return null;
    if (Date.now() - s.usedAt > SESSION_MS) { delete st.sessions[key]; store.save(); return null; }
    if (Date.now() >= s.nextCheck) {
      if (!busy.has(key)) busy.set(key, check(key, s).finally(() => busy.delete(key)));
      await busy.get(key);
      if (!st.sessions[key]) return null;
    }
    if (Date.now() - s.usedAt > 60000) { s.usedAt = Date.now(); store.save(); }
    return s;
  };
  const end = (key, why) => { const s = st.sessions[key]; if (s) { delete st.sessions[key]; store.save(); log.info?.(`sso session ended (${why}) sub=${s.sub}`); } };
  const check = async (key, s) => {
    try {
      const refresh = unseal(cfg.key, s.refresh);
      if (!refresh) return end(key, 'unreadable');
      const { status, body } = await idp.token({ grant_type: 'refresh_token', refresh_token: refresh });
      if (status !== 200 || !body?.id_token || !body?.refresh_token) return end(key, body?.error ?? `status ${status}`);
      const chk = await checkIdToken(idp, cfg, body.id_token, { sub: s.sub });
      if (chk.problem) return end(key, chk.problem);
      if (!portalRole(chk.claims, cfg.portal)) { await idp.revoke(body.refresh_token); return end(key, 'no_access'); }
      Object.assign(s, { refresh: seal(cfg.key, body.refresh_token), idToken: body.id_token, nextCheck: Date.now() + CHECK_MS, unreachableSince: null, ...personOf(chk.claims, cfg.portal) });
      store.save();
    } catch (e) {
      if (!e.unreachable) throw e;
      if (!s.unreachableSince) { s.unreachableSince = Date.now(); log.warn?.(`sso: oneofficeautomation.com unreachable: ${e.message}`); }
      if (Date.now() - s.unreachableSince > UNREACHABLE_MS) return end(key, 'unreachable');
      s.nextCheck = Date.now() + RETRY_MS;
      store.save();
    }
  };

  const readBody = async (req, max = 20000) => {
    let b = '';
    for await (const c of req) { b += c; if (b.length > max) throw Object.assign(new Error('too large'), { status: 413 }); }
    return b;
  };

  const handle = async (req, res) => {
    const url = new URL(req.url, cfg.baseUrl);
    const p = url.pathname;
    const method = req.method ?? 'GET';

    if (p === '/_sso/check') {
      let ok = Boolean(await sessionOf(req));
      // a script with a download key: only for a plain /get/ address, and only a key Licenses knows
      if (!ok && dl && keyOf(req) && plainGetUri(req.headers['x-original-uri'])) ok = Boolean(await dl.checkKey(keyOf(req)));
      res.writeHead(ok ? 204 : 401, { 'cache-control': 'no-store' });
      return res.end();
    }
    if (p === '/_sso/wall') {
      const original = String(req.headers['x-original-uri'] ?? '/');
      return wall(res, original === '/' ? 200 : 401, original);
    }
    if (p === '/_sso/me' && method === 'GET') {
      const s = await sessionOf(req);
      const json = (status, body) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(body)); };
      if (!s) return json(401, { error: 'signed_out' });
      return json(200, { name: s.name || s.email, detail: [s.company, s.role].filter(Boolean).join(' · ') });
    }
    if ((p === '/_sso/frame/frame.css' || p === '/_sso/frame/frame.js') && method === 'GET' && frame) {
      const file = path.join(FRAME_DIR, p.slice('/_sso/frame/'.length));
      res.writeHead(200, { 'content-type': p.endsWith('.css') ? 'text/css' : 'text/javascript', 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff' });
      return res.end(readFileSync(file));
    }
    if (p.startsWith('/_sso/assets/') && method === 'GET') {
      const name = p.slice('/_sso/assets/'.length);
      if (!/^(fonts\/)?[a-z0-9-]+\.(css|svg|woff2)$/.test(name)) return page(res, 404, 'Not found', '<p>This address does not exist.</p>');
      const file = path.join(here, 'assets', name);
      if (!existsSync(file)) return page(res, 404, 'Not found', '<p>This address does not exist.</p>');
      const type = { css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2' }[name.split('.').pop()];
      res.writeHead(200, { 'content-type': type, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' });
      return res.end(readFileSync(file));
    }
    if (p === '/_sso/signin' && method === 'GET') {
      const next = safeNext(url.searchParams.get('next'));
      if (await sessionOf(req)) return redirect(res, next);
      const why = NOTES[url.searchParams.get('ended') ?? ''];
      if (why) return wall(res, 200, next, why);
      const bind = token(24); const state = token(24); const nonce = token(24); const verifier = token(48);
      const asStaff = url.searchParams.get('as') === 'staff';
      st.logins[sha256(state)] = { bind: sha256(bind), nonce, verifier, next, asStaff, at: Date.now() };
      store.prune();
      let to;
      try {
        to = await idp.authorizeUrl({
          client_id: cfg.clientId, redirect_uri: `${cfg.baseUrl}/_sso/callback`, response_type: 'code', scope: SCOPE, state, nonce,
          code_challenge: b64urlSha(verifier), code_challenge_method: 'S256', ...(asStaff ? { acr_values: 'mfa' } : {}),
        });
      } catch (e) {
        log.warn?.(`sso start: ${e.message}`);
        return page(res, 503, 'Sign-in is not available', '<p>oneofficeautomation.com cannot be reached right now. Try again in a few minutes.</p>');
      }
      return redirect(res, to, { 'set-cookie': setCookie(LOGIN_COOKIE, bind, LOGIN_MS / 1000) });
    }
    if (p === '/_sso/callback' && method === 'GET') {
      const state = url.searchParams.get('state') ?? '';
      const pending = state && state.length < 500 ? st.logins[sha256(state)] : null;
      if (pending) { delete st.logins[sha256(state)]; store.save(); }
      const clearLogin = setCookie(LOGIN_COOKIE, '', 0);
      const again = (text, status = 400) => page(res, status, 'Sign-in did not finish', `<p>${esc(text)}</p><p><a class="btn" href="${esc(signInLink(pending?.next ?? '/'))}">Try again</a></p>`, { 'set-cookie': clearLogin });
      const bind = cookies(req)[LOGIN_COOKIE] ?? '';
      if (!pending || !sameText(sha256(bind), pending.bind) || Date.now() - pending.at > LOGIN_MS) return again('The sign-in took too long or was started in another window.');
      if (url.searchParams.get('iss') && url.searchParams.get('iss') !== cfg.issuer) return again('The answer came from the wrong place.');
      if (url.searchParams.get('error')) return again(url.searchParams.get('error') === 'access_denied' ? 'The sign-in was cancelled.' : 'oneofficeautomation.com did not finish the sign-in.');
      const code = url.searchParams.get('code') ?? '';
      if (!code || code.length > 500) return again('The answer had no sign-in code.');
      let tok;
      try {
        tok = await idp.token({ grant_type: 'authorization_code', code, redirect_uri: `${cfg.baseUrl}/_sso/callback`, code_verifier: pending.verifier });
      } catch (e) {
        log.warn?.(`sso token: ${e.message}`);
        return again('oneofficeautomation.com cannot be reached right now.', 503);
      }
      if (tok.status !== 200 || !tok.body?.id_token) return again('oneofficeautomation.com did not accept the sign-in.');
      const chk = await checkIdToken(idp, cfg, tok.body.id_token, { nonce: pending.nonce });
      if (chk.problem) { log.warn?.(`sso sign-in refused: id_token ${chk.problem}`); return again('The sign-in answer could not be checked.'); }
      const c = chk.claims;
      if (pending.asStaff && !(c.ooa_staff === true && c.acr === 'mfa')) {
        if (tok.body.refresh_token) await idp.revoke(tok.body.refresh_token);
        log.info?.(`sso employee sign-in refused sub=${c.sub}`);
        return page(res, 403, 'Employee sign-in refused', `<p>${c.ooa_staff === true ? 'Employee sign-in needs two-step sign-in. Set it up on your oneofficeautomation.com account, then try again.' : 'This oneofficeautomation.com account is not an employee account.'}</p>
<p><a class="btn" href="${esc(signInLink(pending.next))}">Customer or partner sign in</a></p>`, { 'set-cookie': clearLogin });
      }
      if (!portalRole(c, cfg.portal)) {
        if (tok.body.refresh_token) await idp.revoke(tok.body.refresh_token);
        log.info?.(`sso no access sub=${c.sub}`);
        return page(res, 403, 'No access yet', `<p>Your oneofficeautomation.com account does not have access to ${esc(cfg.siteName)} yet.</p>
<form method="get" action="${esc(cfg.issuer)}/account/portals"><input type="hidden" name="request" value="${esc(cfg.portal)}">
<p><label for="why">Reason</label><br><textarea id="why" name="note" rows="3" maxlength="500" required></textarea></p>
<p><button class="btn" type="submit">Ask for access</button></p></form>
<p class="small">You get an e-mail when the ${esc(cfg.siteName)} team decides. Then <a href="${esc(signInLink(pending.next))}">sign in again</a>.</p>`, { 'set-cookie': clearLogin });
      }
      if (!tok.body.refresh_token) return again('oneofficeautomation.com did not allow a lasting sign-in.');
      const t = token(32);
      st.sessions[sha256(t)] = {
        sub: c.sub, sid: typeof c.sid === 'string' ? c.sid.slice(0, 100) : null, email: String(c.email).slice(0, 200), ...personOf(c, cfg.portal),
        refresh: seal(cfg.key, tok.body.refresh_token), idToken: tok.body.id_token,
        nextCheck: Date.now() + CHECK_MS, unreachableSince: null, at: Date.now(), usedAt: Date.now(),
      };
      store.save();
      log.info?.(`sso signed in sub=${c.sub} acr=${c.acr ?? ''}`);
      return redirect(res, pending.next, { 'set-cookie': [setCookie(COOKIE, t, SESSION_MS / 1000), clearLogin] });
    }
    if (p === '/_sso/signout' && method === 'GET') {
      return page(res, 200, 'Sign out', `<p>Sign out of ${esc(cfg.siteName)} and of oneofficeautomation.com.</p>
<form method="post" action="/_sso/signout"><button class="btn" type="submit">Sign out</button></form>`);
    }
    if (p === '/_sso/signout' && method === 'POST') {
      // a form of this site only (the browser says where the form came from)
      const origin = req.headers.origin; const site = req.headers['sec-fetch-site'];
      if ((origin && origin !== new URL(cfg.baseUrl).origin) || (site && site !== 'same-origin')) return page(res, 403, 'Not allowed', '<p>Sign out from this site\'s own page.</p>');
      await readBody(req).catch(() => '');
      const t = cookies(req)[COOKIE];
      const key = t ? sha256(t) : '';
      const s = key ? st.sessions[key] : null;
      const clear = setCookie(COOKIE, '', 0);
      if (!s) return redirect(res, '/_sso/signed-out', { 'set-cookie': clear });
      end(key, 'signout');
      const refresh = unseal(cfg.key, s.refresh);
      if (refresh) await idp.revoke(refresh);
      try {
        return redirect(res, await idp.logoutUrl({ id_token_hint: s.idToken, client_id: cfg.clientId, post_logout_redirect_uri: `${cfg.baseUrl}/_sso/signed-out` }), { 'set-cookie': clear });
      } catch { return redirect(res, '/_sso/signed-out', { 'set-cookie': clear }); }
    }
    if (p === '/_sso/signed-out' && method === 'GET') {
      return page(res, 200, 'Signed out', `<p>You are signed out.</p><p><a class="btn" href="${esc(signInLink('/'))}">Sign in again</a></p>`);
    }
    if (p === '/api/sso/backchannel-logout' && method === 'POST') {
      const bad = (why) => { log.warn?.(`sso backchannel: ${why}`); return json(res, 400, { error: 'invalid_request' }); };
      let jwt = '';
      try { jwt = new URLSearchParams(await readBody(req)).get('logout_token') ?? ''; } catch { return bad('body'); }
      let v;
      try { v = await idp.verifyJwt(jwt); } catch (e) { return json(res, 503, { error: 'temporarily_unavailable' }); }
      if (!v) return bad('signature');
      const q = v.payload; const now = sec();
      if (q.iss !== cfg.issuer) return bad('issuer');
      if (!(q.aud === cfg.clientId || (Array.isArray(q.aud) && q.aud.includes(cfg.clientId)))) return bad('audience');
      if (typeof q.iat !== 'number' || q.iat - SKEW_S > now || q.iat + 600 + SKEW_S < now || (typeof q.exp === 'number' && q.exp + SKEW_S < now)) return bad('time');
      if (!q.events || typeof q.events !== 'object' || !(LOGOUT_EVENT in q.events) || 'nonce' in q) return bad('event');
      if (typeof q.jti !== 'string' || !q.jti || q.jti.length > 100) return bad('jti');
      const sid = typeof q.sid === 'string' ? q.sid : null; const sub = typeof q.sub === 'string' ? q.sub : null;
      if (!sid && !sub) return bad('sid/sub');
      if (st.seen[q.jti]) return json(res, 200, { ok: true, repeat: true });
      st.seen[q.jti] = Date.now();
      let n = 0;
      for (const [k, s] of Object.entries(st.sessions)) {
        if (sid ? s.sid === sid && (!sub || s.sub === sub) : s.sub === sub) { delete st.sessions[k]; n++; }
      }
      store.save();
      log.info?.(`sso backchannel logout ended=${n} reason=${typeof q.ooa_reason === 'string' ? q.ooa_reason.slice(0, 30) : ''}`);
      return json(res, 200, { ok: true, ended: n });
    }
    if (dl && p === '/_sso/download-counts' && method === 'GET') {
      const s = await sessionOf(req);
      if (!s) return json(res, 401, { error: 'signed_out' });
      if (!(s.staff === true || s.role === 'Admin')) return json(res, 403, { error: 'admins_only' });
      return json(res, 200, dl.counts());
    }
    if (dl && p === '/_sso/entitlements' && method === 'GET') {
      const s = await sessionOf(req);
      if (!s) return json(res, 401, { error: 'signed_out' });
      return json(res, 200, await dl.summary(s));
    }
    if (dl && p.startsWith('/get/') && (method === 'GET' || method === 'HEAD')) {
      const s = await sessionOf(req);
      const key = s ? null : keyOf(req);
      if (!s && !key) return redirect(res, signInLink(p));
      const parts = p.slice('/get/'.length).split('/');
      let release = ''; let file = '';
      try { [release, file] = parts.length === 2 ? parts.map(decodeURIComponent) : ['', '']; } catch { /* bad escapes: not found */ }
      if (key) {
        // a script: plain-text answers
        const text = (status, body, extra = {}) => { res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra }); res.end(`${body}\n`); };
        const ent = await dl.checkKey(key);
        if (ent === null) return text(503, 'The licence service cannot be asked right now. Try again in a minute.', { 'retry-after': '60' });
        if (ent === false) return text(401, 'Unknown or revoked download key.');
        const d = await dl.decide(null, release, file, ent);
        if (d.status === 'not-found') return text(404, 'This release file does not exist.');
        if (d.status === 'missing') return text(404, 'This file is not on this server yet. Try again in a few minutes.');
        if (d.status === 'denied') return text(403, `Not in the licence of ${ent.customer.name}: ${file} needs ${ruleLabel(d.rule)}.`);
        dl.record({ keyPrefix: ent.key.prefix, customerId: ent.customer.id }, release, file, d, req);
        res.writeHead(200, {
          'x-accel-redirect': dl.internal(release, file), 'content-type': 'application/octet-stream',
          'content-disposition': `attachment; filename="${file}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
        });
        return res.end();
      }
      const d = await dl.decide(s, release, file);
      const back = '<p><a class="btn line" href="/">Back to downloads</a></p>';
      if (d.status === 'not-found') return page(res, 404, 'Not found', `<p>This release file does not exist.</p>${back}`);
      if (d.status === 'missing') return page(res, 404, 'Not on this server yet', `<p>${esc(file)} is not ready to download here yet. Try again in a few minutes.</p>${back}`);
      if (d.status === 'retry') return page(res, 503, 'Your licences could not be checked', `<p>The licence service did not answer in full just now, so ${esc(file)} could not be checked. Try again in a minute.</p><p><a class="btn" href="${esc(p)}">Try again</a></p>`, { 'retry-after': '60' });
      if (d.status === 'denied') {
        return page(res, 403, 'Not in your licence', `<p><strong>${esc(file)}</strong> needs: ${esc(ruleLabel(d.rule))}. None of the licences linked to your account (${esc(s.email)}) gives it.</p>
<p>Ask the licence team: they check the request and tell you by e-mail.</p>
<p><a class="btn" href="${esc(cfg.downloads.requestUrl)}">Request access</a> <a class="btn line" href="/">Back to downloads</a></p>`);
      }
      dl.record(s, release, file, d, req);
      res.writeHead(200, {
        'x-accel-redirect': dl.internal(release, file), 'content-type': 'application/octet-stream',
        'content-disposition': `attachment; filename="${file}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
      });
      return res.end();
    }
    if (p === '/_sso/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
    return page(res, 404, 'Not found', '<p>This address does not exist.</p>');
  };

  const server = http.createServer((req, res) => {
    handle(req, res).catch((e) => {
      log.error?.(`sso ${req.method} ${req.url}: ${e.stack ?? e.message}`);
      if (res.headersSent) return res.destroy();
      if (String(req.url).startsWith('/_sso/check')) { res.writeHead(500); return res.end(); }
      page(res, e.status ?? 500, 'Something went wrong', '<p>Try again in a moment.</p>');
    });
  });
  const pruneTimer = setInterval(() => store.prune(), 3600000);
  pruneTimer.unref?.();
  server.on('close', () => { clearInterval(pruneTimer); dl?.stop(); store.flush(); });
  return { server, store, cfg, dl };
}

// started directly (PM2): node --env-file=<settings file> server.mjs
// Started directly (node server.mjs) or by PM2, whose wrapper is argv[1] and which names the file in pm_exec_path.
export const isEntry = (argv1, pmExecPath, self) => [pmExecPath, argv1].some((f) => f && path.resolve(f) === self);
if (isEntry(process.argv[1], process.env.pm_exec_path, fileURLToPath(import.meta.url))) {
  const cfg = configFromEnv();
  const { server, store } = createService(cfg);
  server.listen(cfg.port, cfg.host, () => console.log(`sso for ${cfg.portal} on http://${cfg.host}:${cfg.port}, public address ${cfg.baseUrl}`));
  const stop = () => { store.flush(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
