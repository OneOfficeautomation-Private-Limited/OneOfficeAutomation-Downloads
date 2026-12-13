// The single sign-on service of a static portal against a fake oneofficeautomation.com (discovery, keys, token,
// revoke, logout), signing ES256 tokens the way the website does. Run: node --test deploy/vps/sso-gate/test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, rmSync, mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { configFromEnv, createService, isEntry } from './server.mjs';

const b64u = (b) => Buffer.from(b).toString('base64url');
const sha = (s) => createHash('sha256').update(s).digest('base64url');
const quiet = { info() {}, warn() {}, error(m) { console.error(m); } };

// ---------- the fake .com ----------
const idpKey = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const otherKey = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const KID = 'k1';
const jwt = (payload, { key = idpKey.privateKey } = {}) => {
  const h = b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: KID }));
  const b = b64u(JSON.stringify(payload));
  return `${h}.${b}.${b64u(sign('sha256', Buffer.from(`${h}.${b}`), { key, dsaEncoding: 'ieee-p1363' }))}`;
};
const sec = () => Math.floor(Date.now() / 1000);
const CLIENT = 'docs';
const SECRET = 'docs-secret-for-tests';
const idp = { people: new Map(), codes: new Map(), refresh: new Map(), down: false, tamper: null, revoked: [], issuer: '' };
function idToken(sub, extra = {}) {
  const t = sec();
  const p = { iss: idp.issuer, aud: CLIENT, iat: t, exp: t + 300, sid: `sid-${sub}`, email_verified: true, ...idp.people.get(sub), sub, ...extra };
  const how = idp.tamper; idp.tamper = null;
  if (how === 'aud') p.aud = 'someone-else';
  if (how === 'nonce') p.nonce = 'wrong';
  if (how === 'iss') p.iss = 'https://evil.test';
  return jwt(p, how === 'key' ? { key: otherKey.privateKey } : {});
}
function issue(sub, nonce) {
  const r = b64u(randomBytes(24));
  idp.refresh.set(r, sub);
  return { access_token: 'at', token_type: 'Bearer', expires_in: 900, id_token: idToken(sub, nonce ? { nonce } : {}), refresh_token: r };
}
const idpServer = http.createServer(async (req, res) => {
  const url = new URL(req.url, idp.issuer);
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (idp.down) return send(503, { error: 'down' });
  let body = '';
  for await (const c of req) body += c;
  const form = new URLSearchParams(body);
  const clientOk = req.headers.authorization === `Basic ${Buffer.from(`${CLIENT}:${SECRET}`).toString('base64')}`;
  switch (url.pathname) {
    case '/.well-known/openid-configuration':
      return send(200, {
        issuer: idp.issuer, authorization_endpoint: `${idp.issuer}/oauth2/authorize`, token_endpoint: `${idp.issuer}/oauth2/token`, jwks_uri: `${idp.issuer}/oauth2/jwks.json`,
        end_session_endpoint: `${idp.issuer}/oauth2/logout`, revocation_endpoint: `${idp.issuer}/oauth2/revoke`,
      });
    case '/oauth2/jwks.json': {
      const j = idpKey.publicKey.export({ format: 'jwk' });
      return send(200, { keys: [{ kty: j.kty, crv: j.crv, x: j.x, y: j.y, kid: KID, use: 'sig', alg: 'ES256' }] });
    }
    case '/oauth2/token': {
      if (!clientOk) return send(401, { error: 'invalid_client' });
      if (form.get('grant_type') === 'authorization_code') {
        const c = idp.codes.get(form.get('code')); idp.codes.delete(form.get('code'));
        if (!c || c.redirect !== form.get('redirect_uri') || sha(form.get('code_verifier') ?? '') !== c.challenge) return send(400, { error: 'invalid_grant' });
        return send(200, issue(c.sub, c.nonce));
      }
      if (form.get('grant_type') === 'refresh_token') {
        const sub = idp.refresh.get(form.get('refresh_token')); idp.refresh.delete(form.get('refresh_token'));
        if (!sub) return send(400, { error: 'invalid_grant' });
        return send(200, issue(sub));
      }
      return send(400, { error: 'unsupported_grant_type' });
    }
    case '/oauth2/revoke':
      if (clientOk) { idp.revoked.push(form.get('token')); idp.refresh.delete(form.get('token')); }
      return send(200, {});
    default: return send(404, {});
  }
});

// ---------- the service ----------
let svc; let base; let dir;
const env = () => ({
  SSO_PORTAL: 'docs', SSO_SITE_NAME: 'Docs', SSO_BASE_URL: base, SSO_ISSUER: idp.issuer, SSO_CLIENT_ID: CLIENT, SSO_CLIENT_SECRET: SECRET,
  SSO_KEY: KEY, SSO_PORT: '0', SSO_DATA: path.join(dir, 'sessions.json'),
  // licence-checked downloads (downloads.mjs), against the fake Licenses below
  DL_LICENSES_URL: 'https://licenses.test', SERVICE_KEY_DOWNLOADS: LIC_KEY, DL_FILES: path.join(dir, 'files'),
  DL_RULES: path.join(dir, 'rules.json'), DL_LOG: path.join(dir, 'downloads.log'),
});
// ---------- the fake Licenses portal (GET /api/service/entitlements) ----------
const LIC_KEY = 'downloads-service-key-for-tests';
const lic = { calls: 0, down: false, by: new Map(), reports: [], keys: new Map(), keyCalls: 0 };
const fetchLicenses = async (url, init) => {
  if (lic.down) throw new Error('connect ECONNREFUSED');
  const u = new URL(url);
  if (init.headers.authorization !== `Bearer ${LIC_KEY}`) return new Response('{"error":"unauthorised"}', { status: 401 });
  if (u.origin === 'https://licenses.test' && u.pathname === '/api/service/downloads' && init.method === 'POST') {
    lic.reports.push(JSON.parse(init.body));
    return Response.json({ id: lic.reports.length, customer_id: null }, { status: 201 });
  }
  if (u.origin === 'https://licenses.test' && u.pathname === '/api/service/download-keys/check' && init.method === 'POST') {
    lic.keyCalls++;
    const k = lic.keys.get(JSON.parse(init.body).key);
    return k ? Response.json({ staff: false, complete: true, editions: [], features: [], any_licence: false, ...k }) : Response.json({ error: 'unknown_key' }, { status: 404 });
  }
  if (u.origin !== 'https://licenses.test' || u.pathname !== '/api/service/entitlements') return new Response('{}', { status: 404 });
  lic.calls++;
  const email = u.searchParams.get('email');
  const e = lic.by.get(email) ?? {};
  return Response.json({ email, staff: false, partner: null, complete: true, customers: [], editions: [], features: [], any_licence: false, ...e });
};
const KEY = randomBytes(32).toString('hex');
async function start() {
  const probe = http.createServer(); await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port; await new Promise((r) => probe.close(r));
  base = `http://127.0.0.1:${port}`;
  svc = createService(configFromEnv(env()), { log: quiet, fetchLicenses });
  await new Promise((r) => svc.server.listen(port, '127.0.0.1', r));
}
const stop = () => new Promise((r) => { svc.server.close(r); svc.server.closeAllConnections(); });

before(async () => {
  await new Promise((r) => idpServer.listen(0, '127.0.0.1', r));
  idp.issuer = `http://127.0.0.1:${idpServer.address().port}`;
  dir = mkdtempSync(path.join(os.tmpdir(), 'sso-gate-'));
  await start();
});
after(async () => { await stop(); idpServer.close(); rmSync(dir, { recursive: true, force: true }); });

/** A browser: keeps cookies, never follows redirects. */
function browser() {
  const jar = new Map();
  const go = async (p, { method = 'GET', body, headers = {} } = {}) => {
    const res = await fetch(p.startsWith('http') ? p : `${base}${p}`, {
      method, redirect: 'manual', body,
      headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(body ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...headers },
    });
    for (const c of res.headers.getSetCookie()) {
      const [kv, ...attrs] = c.split(';'); const [k, v] = kv.split('=');
      if (attrs.some((a) => /max-age=0/i.test(a.trim())) || !v) jar.delete(k); else jar.set(k, v);
    }
    return { status: res.status, location: res.headers.get('location') ?? '', text: await res.text(), headers: res.headers };
  };
  return { go, jar, check: async () => (await go('/_sso/check')).status };
}
async function signIn(sub, claims, { next = '/latest/', b = browser(), edit } = {}) {
  if (claims) idp.people.set(sub, claims);
  const s = await b.go(`/_sso/signin?next=${encodeURIComponent(next)}`);
  assert.equal(s.status, 303);
  const az = new URL(s.location);
  assert.equal(az.origin + az.pathname, `${idp.issuer}/oauth2/authorize`);
  const q = az.searchParams;
  assert.equal(q.get('code_challenge_method'), 'S256');
  assert.match(q.get('scope'), /ooa\.portals/);
  const code = b64u(randomBytes(16));
  idp.codes.set(code, { sub, challenge: q.get('code_challenge'), nonce: q.get('nonce'), redirect: q.get('redirect_uri') });
  const cb = new URL(q.get('redirect_uri'));
  cb.searchParams.set('code', code); cb.searchParams.set('state', q.get('state')); cb.searchParams.set('iss', idp.issuer);
  if (edit) edit(cb.searchParams, b);
  const done = await b.go(cb.pathname + cb.search);
  return { b, done };
}
const reader = (email, extra = {}) => ({ email, name: email.split('@')[0], ooa_portals: [{ portal: 'docs', role: 'member' }], ...extra });
const due = () => { for (const s of Object.values(svc.store.st.sessions)) s.nextCheck = 0; };

test('starts when run directly and when PM2 runs it (PM2 wraps the file)', () => {
  const self = path.resolve('/srv/portals/docs/sso-gate/server.mjs');
  assert.equal(isEntry(self, undefined, self), true);
  assert.equal(isEntry('/usr/lib/node_modules/pm2/lib/ProcessContainerFork.js', self, self), true);
  assert.equal(isEntry('/usr/lib/node_modules/pm2/lib/ProcessContainerFork.js', undefined, self), false);
  assert.equal(isEntry(undefined, undefined, self), false);
});

test('settings: every value is needed', () => {
  assert.throws(() => configFromEnv({}), /SSO_PORTAL.*SSO_BASE_URL.*SSO_CLIENT_ID.*SSO_CLIENT_SECRET.*SSO_KEY/);
  assert.equal(configFromEnv(env()).portal, 'docs');
});

test('signed out: the check says no; the sign-in page is 200 at / and 401 elsewhere', async () => {
  const b = browser();
  assert.equal(await b.check(), 401);
  const home = await b.go('/_sso/wall', { headers: { 'x-original-uri': '/' } });
  assert.equal(home.status, 200);
  assert.match(home.text, /Sign in to Docs/);
  assert.match(home.text, /href="\/_sso\/signin\?next=%2F"/);
  assert.match(home.text, /\/signup\?continue=[^"]*%2F_sso%2Fsignin[^"]*&amp;portal=docs" data-kind="register"><svg[^]*?<span>Register</);
  assert.match(home.text, /data-kind="customer"><svg[^]*?<span>Customer or partner sign in</);
  assert.match(home.text, /href="\/_sso\/signin\?next=%2F&amp;as=staff" data-kind="employee"><svg[^]*?<span>Employee sign in</);
  assert.equal([...home.text.matchAll(/data-kind="register"/g)].length, 1, 'the buttons show once, in the card');
  assert.doesNotMatch(home.text, /ask for access/i, 'docs is open to every account');
  // the same frame as the portals: side rail with the welcome and More sites, the site's few words beside the card
  assert.match(home.text, /class="of-rail"[^]*Welcome to Docs/);
  assert.match(home.text, /aria-label="More sites"/);
  assert.match(home.text, /<h2>Product documentation<\/h2>/);
  for (const f of ['/_sso/frame/frame.css', '/_sso/frame/frame.js', '/_sso/assets/gate.css']) assert.equal((await b.go(f)).status, 200, f);
  assert.match(home.headers.get('x-robots-tag'), /noindex/);
  const deep = await b.go('/_sso/wall', { headers: { 'x-original-uri': '/latest/guide?x=1' } });
  assert.equal(deep.status, 401);
  assert.match(deep.text, /next=%2Flatest%2Fguide%3Fx%3D1/);
  assert.equal((await b.go('/_sso/assets/sso.css')).status, 200);
  assert.equal((await b.go('/_sso/assets/../server.mjs')).status, 404);
});

test('with access: signed in, sent on to the page asked for; the check lets pages through', async () => {
  const { b, done } = await signIn('sub-1', reader('one@t.test'), { next: '/latest/guide' });
  assert.equal(done.status, 303);
  assert.equal(done.location, '/latest/guide');
  assert.equal(await b.check(), 204);
  // the session file holds no readable refresh token
  svc.store.flush();
  const file = readFileSync(path.join(dir, 'sessions.json'), 'utf8');
  for (const r of idp.refresh.keys()) assert.ok(!file.includes(r));
});

test('/_sso/me: who is signed in for the portal frame; 401 when signed out', async () => {
  const b0 = browser();
  const out = await b0.go('/_sso/me');
  assert.equal(out.status, 401);
  assert.equal(out.headers.get('cache-control'), 'no-store');
  const { b } = await signIn('sub-me', reader('me@t.test', { name: 'Asha Rao', ooa_company: 'Brightwater', ooa_portals: [{ portal: 'docs', role: 'admin' }] }));
  const me = await b.go('/_sso/me');
  assert.equal(me.status, 200);
  assert.match(me.headers.get('content-type'), /application\/json/);
  assert.deepEqual(JSON.parse(me.text), { name: 'Asha Rao', detail: 'Brightwater · Admin' });
});

test('no access: the no-access page with the request link, no session, token revoked', async () => {
  const before = idp.revoked.length;
  const { b, done } = await signIn('sub-none', { email: 'none@t.test', ooa_portals: [{ portal: 'store', role: 'admin' }] });
  assert.equal(done.status, 403);
  assert.match(done.text, /action="[^"]+\/account\/portals"/);
  assert.match(done.text, /name="request" value="docs"/);
  assert.match(done.text, /Ask for access/);
  assert.equal(idp.revoked.length, before + 1);
  assert.equal(await b.check(), 401);
});

test('wrong answers are refused: other window, issuer, audience, nonce, signature, token issuer', async () => {
  const other = await signIn('sub-2', reader('two@t.test'), { edit: (q, b) => b.jar.delete('ooa_sso_docs_login') });
  assert.equal(other.done.status, 400);
  const iss = await signIn('sub-2', null, { edit: (q) => q.set('iss', 'https://evil.test') });
  assert.equal(iss.done.status, 400);
  for (const how of ['aud', 'nonce', 'key', 'iss']) {
    idp.tamper = how;
    const r = await signIn('sub-2');
    assert.equal(r.done.status, 400, how);
    assert.equal(await r.b.check(), 401, how);
  }
  const bad = await signIn('sub-2', null, { next: '//evil.test/x' });
  assert.equal(bad.done.location, '/');
  const loop = await signIn('sub-2', null, { next: '/_sso/signout' });
  assert.equal(loop.done.location, '/');
});

test('the 15-minute check: access removed or signed out on .com ends the session; .com down: 60 more minutes', async () => {
  const { b } = await signIn('sub-3', reader('three@t.test'));
  due(); assert.equal(await b.check(), 204); // a fresh token
  idp.people.set('sub-3', { ...reader('three@t.test'), ooa_portals: [] });
  due(); assert.equal(await b.check(), 401);

  const s2 = await signIn('sub-4', reader('four@t.test'));
  idp.refresh.clear(); // signed out on .com: the refresh token is gone
  due(); assert.equal(await s2.b.check(), 401);

  const s3 = await signIn('sub-5', reader('five@t.test'));
  idp.down = true;
  try {
    due(); assert.equal(await s3.b.check(), 204);
    const s = Object.values(svc.store.st.sessions).find((x) => x.sub === 'sub-5');
    assert.ok(s.unreachableSince);
    s.unreachableSince = Date.now() - 61 * 60000; s.nextCheck = 0;
    assert.equal(await s3.b.check(), 401);
  } finally { idp.down = false; }
});

test('back-channel sign-out: by sid, by sub, no replay, bad tokens refused', async () => {
  const send = (t) => fetch(`${base}/api/sso/backchannel-logout`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: `logout_token=${t}` });
  const lt = (extra, opts) => jwt({ iss: idp.issuer, aud: CLIENT, iat: sec(), jti: b64u(randomBytes(9)), events: { 'http://schemas.openid.net/event/backchannel-logout': {} }, ...extra }, opts);
  const a = await signIn('sub-6', reader('six@t.test'));
  const one = lt({ sid: 'sid-sub-6' });
  assert.equal((await send(one)).status, 200);
  assert.equal(await a.b.check(), 401);
  assert.deepEqual(await (await send(one)).json(), { ok: true, repeat: true });
  const c = await signIn('sub-7', reader('seven@t.test'));
  const d = await signIn('sub-7');
  assert.equal((await send(lt({ sub: 'sub-7' }))).status, 200);
  assert.equal(await c.b.check(), 401);
  assert.equal(await d.b.check(), 401);
  const e = await signIn('sub-8', reader('eight@t.test'));
  assert.equal((await send(lt({ sid: 'sid-sub-8' }, { key: otherKey.privateKey }))).status, 400);
  assert.equal((await send(lt({ sid: 'sid-sub-8', aud: 'store' }))).status, 400);
  assert.equal((await send(lt({ sid: 'sid-sub-8', nonce: 'x' }))).status, 400);
  assert.equal((await send(lt({ sid: 'sid-sub-8', iat: sec() - 3600 }))).status, 400);
  assert.equal(await e.b.check(), 204);
});

test('sign-out: only from this site, ends the session, revokes the token, goes on to .com', async () => {
  const { b } = await signIn('sub-9', reader('nine@t.test'));
  const form = await b.go('/_sso/signout');
  assert.match(form.text, /action="\/_sso\/signout"/);
  assert.match(form.headers.get('content-security-policy'), new RegExp(`form-action 'self' ${idp.issuer.replace(/[.]/g, '\\.')}`));
  assert.equal((await b.go('/_sso/signout', { method: 'POST', body: 'x=1', headers: { origin: 'https://evil.test' } })).status, 403);
  assert.equal(await b.check(), 204);
  const before = idp.revoked.length;
  const out = await b.go('/_sso/signout', { method: 'POST', body: 'x=1', headers: { origin: base, 'sec-fetch-site': 'same-origin' } });
  assert.equal(out.status, 303);
  const u = new URL(out.location);
  assert.equal(u.origin + u.pathname, `${idp.issuer}/oauth2/logout`);
  assert.equal(u.searchParams.get('post_logout_redirect_uri'), `${base}/_sso/signed-out`);
  assert.equal(idp.revoked.length, before + 1);
  assert.equal(await b.check(), 401);
  assert.equal((await b.go('/_sso/signed-out')).status, 200);
});

test('sessions last over a restart (the session file)', async () => {
  const { b } = await signIn('sub-10', reader('ten@t.test'));
  await stop();
  const port = new URL(base).port;
  svc = createService(configFromEnv(env()), { log: quiet, fetchLicenses });
  await new Promise((r) => svc.server.listen(Number(port), '127.0.0.1', r));
  await new Promise((r) => setTimeout(r, 200)); // the client notices its old connections are gone
  assert.equal(await b.check(), 204);
});

test('the service uses only Node and its own oidc.mjs', () => {
  for (const f of ['server.mjs', 'oidc.mjs', 'downloads.mjs']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/^import .* from '([^']+)';$/gm)) assert.ok(m[1].startsWith('node:') || ['./oidc.mjs', './downloads.mjs'].includes(m[1]), `${f} imports ${m[1]}`);
  }
});

// ---------- licence-checked downloads (downloads.mjs) ----------
const REL = 'v0.2.0';
function releaseFiles() {
  mkdirSync(path.join(dir, 'files', REL), { recursive: true });
  for (const f of ['ooa-setup-0.2.0.zip', 'ooa-customer-0.2.0.zip', 'ooa-0.2.0-sbom.cdx.json']) writeFileSync(path.join(dir, 'files', REL, f), 'x');
  writeFileSync(path.join(dir, 'rules.json'), JSON.stringify({ [REL]: {
    'ooa-setup-0.2.0.zip': 'any-licence', 'ooa-customer-0.2.0.zip': 'edition:Enterprise', 'ooa-0.2.0-sbom.cdx.json': 'public',
    'ooa-not-copied-0.2.0.zip': 'any-licence', 'odd.zip': 'staff-only',
  } }));
}
const logLines = () => (existsSync(path.join(dir, 'downloads.log')) ? readFileSync(path.join(dir, 'downloads.log'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

test('download settings: off without DL_LICENSES_URL; all needed once it is set', async () => {
  const { DL_LICENSES_URL, SERVICE_KEY_DOWNLOADS, ...plain } = env();
  assert.equal(configFromEnv(plain).downloads, null);
  assert.throws(() => configFromEnv({ ...plain, DL_LICENSES_URL: 'https://licenses.test' }), /SERVICE_KEY_DOWNLOADS/);
  assert.throws(() => configFromEnv({ ...env(), DL_FILES: 'files' }), /DL_FILES/);
  const c = configFromEnv(env()).downloads;
  assert.equal(c.requestUrl, 'https://licenses.test/requests/new');
  const { allows } = await import('./downloads.mjs');
  assert.equal(allows('edition:Enterprise', { editions: ['Enterprise'] }), true);
  assert.equal(allows('edition:enterprise', { editions: ['Enterprise'] }), true);
  assert.equal(allows('feature:workflows', { features: ['sso'] }), false);
  assert.equal(allows('any-licence', { any_licence: false, staff: true }), true);
  assert.equal(allows('nonsense', { any_licence: true }), false);
});

test('downloads: signed out goes to sign-in; a licence lets the file through nginx; the rule is checked', async () => {
  releaseFiles();
  const out = browser();
  const so = await out.go(`/get/${REL}/ooa-setup-0.2.0.zip`);
  assert.equal(so.status, 303);
  assert.equal(so.location, `/_sso/signin?next=${encodeURIComponent(`/get/${REL}/ooa-setup-0.2.0.zip`)}`);

  lic.by.set('cust@t.test', { any_licence: true, editions: ['Standard'], features: ['workflows', 'sso'] });
  const { b } = await signIn('sub-dl1', reader('cust@t.test'));
  const calls = lic.calls;
  const ok = await b.go(`/get/${REL}/ooa-setup-0.2.0.zip`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('x-accel-redirect'), `/_files/${REL}/ooa-setup-0.2.0.zip`);
  assert.equal(ok.headers.get('content-disposition'), 'attachment; filename="ooa-setup-0.2.0.zip"');
  assert.match(ok.headers.get('cache-control'), /no-store/);
  const line = logLines().at(-1);
  assert.deepEqual({ ...line, at: undefined }, { at: undefined, email: 'cust@t.test', sub: 'sub-dl1', release: REL, file: 'ooa-setup-0.2.0.zip', rule: 'any-licence', why: 'licence' });

  const no = await b.go(`/get/${REL}/ooa-customer-0.2.0.zip`);
  assert.equal(no.status, 403);
  assert.match(no.text, /Not in your licence/);
  assert.match(no.text, /needs: Enterprise licence/);
  assert.match(no.text, /href="https:\/\/licenses\.test\/requests\/new"[^>]*>Request access|>Request access/);
  assert.equal(no.headers.get('x-accel-redirect'), null);
  assert.equal(lic.calls, calls + 1, 'the answer is kept: one call to Licenses for both');

  // the public file needs no licence; a resumed download (Range not from 0) is not logged again
  const before = logLines().length;
  const pub = await b.go(`/get/${REL}/ooa-0.2.0-sbom.cdx.json`);
  assert.equal(pub.status, 200);
  await b.go(`/get/${REL}/ooa-setup-0.2.0.zip`, { headers: { range: 'bytes=100-' } });
  assert.equal(logLines().length, before + 1);
  assert.equal(logLines().at(-1).why, 'public');
});

test('downloads: not found, path tricks, a file not copied yet, an unknown rule word is any licence', async () => {
  releaseFiles();
  lic.by.set('cust2@t.test', { any_licence: true });
  const { b } = await signIn('sub-dl2', reader('cust2@t.test'));
  for (const p of [`/get/${REL}/nothing.zip`, '/get/v9/ooa-setup-0.2.0.zip', `/get/${REL}/..%2Frules.json`, '/get/..%2F..%2Fetc/passwd', `/get/${REL}/.hidden`, `/get/${REL}`, `/get/${REL}/a/b`]) {
    const r = await b.go(p);
    assert.equal(r.status, 404, p);
    assert.equal(r.headers.get('x-accel-redirect'), null, p);
  }
  const missing = await b.go(`/get/${REL}/ooa-not-copied-0.2.0.zip`);
  assert.equal(missing.status, 404);
  assert.match(missing.text, /Not on this server yet/);
  const odd = await b.go(`/get/${REL}/odd.zip`);
  assert.equal(odd.status, 404, 'allowed (any licence), but not in the folder');
});

test('downloads: staff and admins pass every rule without asking Licenses; Licenses down or partial: try again', async () => {
  releaseFiles();
  const calls = lic.calls;
  const staff = await signIn('sub-dl3', reader('emp@t.test', { ooa_staff: true }));
  assert.equal((await staff.b.go(`/get/${REL}/ooa-customer-0.2.0.zip`)).status, 200);
  const admin = await signIn('sub-dl4', reader('adm@t.test', { ooa_portals: [{ portal: 'docs', role: 'admin' }] }));
  assert.equal((await admin.b.go(`/get/${REL}/ooa-customer-0.2.0.zip`)).status, 200);
  assert.equal(lic.calls, calls);
  assert.deepEqual(logLines().slice(-2).map((l) => l.why), ['staff', 'admin']);

  const down = await signIn('sub-dl5', reader('down@t.test'));
  lic.down = true;
  try {
    const r = await down.b.go(`/get/${REL}/ooa-setup-0.2.0.zip`);
    assert.equal(r.status, 503);
    assert.match(r.text, /could not be checked/);
    assert.equal(r.headers.get('retry-after'), '60');
  } finally { lic.down = false; }
  // not cached after a failure: the next try asks again and goes through
  lic.by.set('down@t.test', { any_licence: true });
  assert.equal((await down.b.go(`/get/${REL}/ooa-setup-0.2.0.zip`)).status, 200);

  // the partner side could not be read: a "no" might be wrong, so try again; a "yes" is still a yes
  lic.by.set('part@t.test', { any_licence: true, complete: false });
  const part = await signIn('sub-dl6', reader('part@t.test'));
  assert.equal((await part.b.go(`/get/${REL}/ooa-customer-0.2.0.zip`)).status, 503);
  assert.equal((await part.b.go(`/get/${REL}/ooa-setup-0.2.0.zip`)).status, 200);
});

test('/_sso/entitlements: what the page script needs; 401 signed out', async () => {
  assert.equal((await browser().go('/_sso/entitlements')).status, 401);
  lic.by.set('ent@t.test', { any_licence: true, editions: ['Standard'], features: ['sso'] });
  const { b } = await signIn('sub-dl7', reader('ent@t.test'));
  const r = await b.go('/_sso/entitlements');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.deepEqual(JSON.parse(r.text), { checked: true, all: false, any_licence: true, editions: ['Standard'], features: ['sso'], complete: true, request_url: 'https://licenses.test/requests/new' });
  const staff = await signIn('sub-dl8', reader('emp2@t.test', { ooa_staff: true }));
  assert.equal(JSON.parse((await staff.b.go('/_sso/entitlements')).text).all, true);
  const nobody = await signIn('sub-dl9', reader('nobody@t.test'));
  lic.down = true;
  try { assert.equal(JSON.parse((await nobody.b.go('/_sso/entitlements')).text).checked, false); } finally { lic.down = false; }
});

test('L7: each download goes to Licenses; when Licenses is down it waits in the unsent file and is sent later', async () => {
  releaseFiles();
  lic.by.set('rep@t.test', { any_licence: true });
  const { b } = await signIn('sub-dl10', reader('rep@t.test'));
  const n = lic.reports.length;
  assert.equal((await b.go(`/get/${REL}/ooa-setup-0.2.0.zip`)).status, 200);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual({ ...lic.reports.at(-1), at: undefined }, { at: undefined, email: 'rep@t.test', release: REL, file: 'ooa-setup-0.2.0.zip', rule: 'any-licence', why: 'licence' });
  assert.equal(lic.reports.length, n + 1);

  // Licenses down: the download still goes through (the entitlement was cached), the line waits
  lic.down = true;
  try { assert.equal((await b.go(`/get/${REL}/ooa-0.2.0-sbom.cdx.json`)).status, 200); await new Promise((r) => setTimeout(r, 50)); } finally { lic.down = false; }
  const unsent = path.join(dir, 'downloads.log.unsent');
  assert.match(readFileSync(unsent, 'utf8'), /ooa-0\.2\.0-sbom\.cdx\.json/);
  assert.equal(lic.reports.length, n + 1);
  // the next round sends it and empties the file
  const dl = svc.dl;
  assert.equal(await dl.resend(), 1);
  assert.equal(lic.reports.at(-1).file, 'ooa-0.2.0-sbom.cdx.json');
  assert.equal(existsSync(unsent), false);
});

test('L7: download counts from the log, for staff and admins only', async () => {
  assert.equal((await browser().go('/_sso/download-counts')).status, 401);
  const member = await signIn('sub-dl11', reader('member@t.test'));
  assert.equal((await member.b.go('/_sso/download-counts')).status, 403);
  const admin = await signIn('sub-dl12', reader('adm2@t.test', { ooa_portals: [{ portal: 'docs', role: 'admin' }] }));
  const r = await admin.b.go('/_sso/download-counts');
  assert.equal(r.status, 200);
  const c = JSON.parse(r.text);
  const fromLog = logLines().filter((l) => l.release === REL && l.file === 'ooa-setup-0.2.0.zip').length;
  assert.ok(fromLog > 0);
  assert.equal(c[REL]['ooa-setup-0.2.0.zip'], fromLog);
});

test('L10: a download key gets its customer\'s files without a sign-in; unknown, revoked or wrong addresses get nothing', async () => {
  releaseFiles();
  const good = `ooa_dl_${'A'.repeat(43)}`;
  const gone = `ooa_dl_${'B'.repeat(43)}`;
  lic.keys.set(good, { customer: { id: 7, name: 'Alpha' }, key: { prefix: good.slice(0, 14), name: 'Build server' }, any_licence: true, editions: ['Standard'] });
  const script = (p, key = good, extra = {}) => fetch(`${base}${p}`, { redirect: 'manual', headers: { authorization: `Bearer ${key}`, ...extra } });
  const nginxCheck = (uri, key = good) => fetch(`${base}/_sso/check`, { headers: { authorization: `Bearer ${key}`, 'x-original-uri': uri } });

  // nginx's check: a known key, a plain /get/ address only
  assert.equal((await nginxCheck(`/get/${REL}/ooa-setup-0.2.0.zip`)).status, 204);
  for (const uri of ['/index.html', `/get/${REL}/../../index.html`, `/get/${REL}/..%2Findex.html`, `/get/${REL}/x.zip?y=1`, '/get/v0.2.0', `/get/${REL}/%2e%2e`, '/_files/v0.2.0/ooa-setup-0.2.0.zip']) {
    assert.equal((await nginxCheck(uri)).status, 401, uri);
  }
  assert.equal((await nginxCheck(`/get/${REL}/ooa-setup-0.2.0.zip`, gone)).status, 401);
  assert.equal((await nginxCheck(`/get/${REL}/ooa-setup-0.2.0.zip`, 'not-a-key')).status, 401);

  const n = lic.reports.length; const calls = lic.keyCalls;
  const ok = await script(`/get/${REL}/ooa-setup-0.2.0.zip`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('x-accel-redirect'), `/_files/${REL}/ooa-setup-0.2.0.zip`);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual({ ...lic.reports.at(-1), at: undefined }, { at: undefined, key_prefix: good.slice(0, 14), release: REL, file: 'ooa-setup-0.2.0.zip', rule: 'any-licence', why: 'key' });
  assert.equal(lic.reports.length, n + 1);
  assert.equal(logLines().at(-1).customer_id, 7);
  assert.equal(lic.keyCalls, calls, 'the check above was kept: no new call to Licenses');

  const no = await script(`/get/${REL}/ooa-customer-0.2.0.zip`);
  assert.equal(no.status, 403);
  assert.match(no.headers.get('content-type'), /text\/plain/);
  assert.match(await no.text(), /Not in the licence of Alpha: ooa-customer-0\.2\.0\.zip needs Enterprise licence/);
  const unknown = await script(`/get/${REL}/ooa-setup-0.2.0.zip`, gone);
  assert.equal(unknown.status, 401);
  assert.match(await unknown.text(), /Unknown or revoked download key/);
  assert.equal((await script(`/get/${REL}/nothing.zip`)).status, 404);
  lic.down = true;
  try { assert.equal((await script(`/get/${REL}/ooa-setup-0.2.0.zip`, `ooa_dl_${'C'.repeat(43)}`)).status, 503); } finally { lic.down = false; }
  // without a key and without a session: the sign-in, as before
  assert.equal((await fetch(`${base}/get/${REL}/ooa-setup-0.2.0.zip`, { redirect: 'manual' })).status, 303);
});
