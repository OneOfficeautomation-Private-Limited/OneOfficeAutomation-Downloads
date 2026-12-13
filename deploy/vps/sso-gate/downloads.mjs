// Licence-checked downloads (downloads portal only; on when DL_LICENSES_URL is set). server.mjs uses it for:
//
//   /get/<release>/<file>   the person must be signed in. The file's rule (rules.json of the built site, from the
//                           signed manifest: public, any-licence, edition:X, feature:Y) is checked against what the
//                           Licenses portal says the person's licences allow (GET /api/service/entitlements, with
//                           SERVICE_KEY_DOWNLOADS; kept 10 minutes). Staff and the portal's admins pass every rule.
//                           Allowed: one line in the download log, then nginx sends the file from the private folder
//                           (X-Accel-Redirect to /_files/, an internal location). Not allowed: "Not in your licence"
//                           with a Request access link. Licenses cannot be reached, or could not read the partner
//                           side (complete: false): "try again", never a wrong no.
//   /_sso/entitlements      what the signed-in person may download, for the page's script (static/dl.js): the
//                           buttons say Download or Request access. Only a help: /get/ checks again.
//   /_sso/download-counts   for staff and the portal's admins: downloads per release and file, from the log.
//
// Download keys (for a customer's scripts; made on the customer's page in Licenses): a request to /get/ with
// `Authorization: Bearer ooa_dl_…` and no sign-in is checked with Licenses (POST /api/service/download-keys/check,
// kept 10 minutes; an unknown key 1 minute) and gets what that customer's licences allow. Answers are plain text.
// nginx's sign-in check lets such a request through only for a well-formed /get/<release>/<file> address and a key
// Licenses knows.
//
// Each download is also sent to the Licenses portal (POST /api/service/downloads), which shows it on the customer's
// page. When Licenses cannot be reached the line waits in <DL_LOG>.unsent and is sent again every 5 minutes.
//
// Settings (the settings file): DL_LICENSES_URL, SERVICE_KEY_DOWNLOADS, DL_FILES (the private folder),
// DL_RULES (rules.json of the live site), DL_LOG (the download log, JSON lines), DL_REQUEST_URL (Request access).
// Only Node: it goes to the server next to server.mjs.
import { appendFileSync, existsSync, readFileSync, renameSync, statSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const CACHE_MS = 10 * 60000;
const INCOMPLETE_MS = 60000; // a partial answer (partner side missing) is asked again soon
const TIMEOUT_MS = 5000;
const RESEND_MS = 5 * 60000;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,199}$/;
const RULE_RE = /^(public|any-licence|edition:[A-Za-z][A-Za-z0-9_-]{0,39}|feature:[a-z][a-z0-9_.-]{0,39})$/;
const BEARER_RE = /^Bearer\s+(ooa_dl_[A-Za-z0-9_-]{43})$/;
const UNKNOWN_KEY_MS = 60000;
/** The download key a request carries, or null. */
export const keyOf = (req) => BEARER_RE.exec(String(req.headers.authorization ?? ''))?.[1] ?? null;
/** A plain /get/<release>/<file> address, as nginx gave it (X-Original-URI): no query, no climbing, no escaped slash
 *  or dot, so a key opens nothing but the download service. */
export const plainGetUri = (u) => {
  const m = /^\/get\/([A-Za-z0-9][A-Za-z0-9._+-]{0,199})\/([A-Za-z0-9][A-Za-z0-9._%+-]{0,299})$/.exec(String(u ?? ''));
  return Boolean(m) && !/%2[fFeE]|%5[cC]|\.\./.test(u);
};

/** The settings, or null when licence-checked downloads are off (no DL_LICENSES_URL). Throws when one is wrong. */
export function downloadsConfig(env = process.env) {
  const licenses = String(env.DL_LICENSES_URL ?? '').trim().replace(/\/+$/, '');
  if (!licenses) return null;
  const c = {
    licenses,
    key: String(env.SERVICE_KEY_DOWNLOADS ?? '').trim(),
    files: String(env.DL_FILES ?? '/srv/portals/downloads/files').trim(),
    rules: String(env.DL_RULES ?? '/srv/portals/downloads/current/rules.json').trim(),
    log: String(env.DL_LOG ?? '').trim(),
    requestUrl: String(env.DL_REQUEST_URL ?? '').trim() || `${licenses}/requests/new`,
  };
  const wrong = [];
  if (!/^https?:\/\/[^/]+$/.test(c.licenses)) wrong.push('DL_LICENSES_URL');
  if (c.key.length < 16) wrong.push('SERVICE_KEY_DOWNLOADS (the same value as in the Licenses settings file)');
  if (!path.isAbsolute(c.files)) wrong.push('DL_FILES');
  if (!path.isAbsolute(c.rules)) wrong.push('DL_RULES');
  if (c.log && !path.isAbsolute(c.log)) wrong.push('DL_LOG');
  if (!/^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(c.requestUrl)) wrong.push('DL_REQUEST_URL');
  if (wrong.length) throw new Error(`These download settings are missing or wrong: ${wrong.join(', ')}`);
  return c;
}

/** Does the Licenses answer allow this rule? Staff (and admins, by the caller) pass every rule. */
export function allows(rule, ent) {
  if (rule === 'public') return true;
  if (!ent) return false;
  if (ent.staff === true) return true;
  if (rule === 'any-licence') return ent.any_licence === true;
  const [kind, name] = String(rule).split(':');
  if (kind === 'edition') return (ent.editions ?? []).some((e) => String(e).toLowerCase() === name.toLowerCase());
  if (kind === 'feature') return (ent.features ?? []).includes(name);
  return false;
}

/** The same words as the page (apps/downloads/src/data/rules.mjs). */
const FEATURE_LABEL = { workflows: 'Workflows', ai_agents: 'AI agents', event_subscriptions: 'Event subscriptions', git_sync: 'Git sync', insights_business: 'Business insights', sso: 'Single sign-on' };
export function ruleLabel(rule) {
  if (rule === 'public') return 'Everyone signed in';
  if (rule === 'any-licence' || !RULE_RE.test(rule)) return 'Any licence';
  const [kind, name] = rule.split(':');
  if (kind === 'edition') return `${name.charAt(0).toUpperCase()}${name.slice(1)} licence`;
  return `Licence with ${FEATURE_LABEL[name] ?? name.replace(/_/g, ' ')}`;
}

/** opt: { log, fetchImpl, now } (tests). */
export function createDownloads(c, opt = {}) {
  const log = opt.log ?? console;
  const fetchImpl = opt.fetchImpl ?? fetch;
  const now = opt.now ?? (() => Date.now());
  const cache = new Map(); // e-mail -> { at, ttl, ent }
  let rules = { mtime: -1, map: {} };

  /** rules.json of the live site: { "<release>": { "<file>": "<rule>" } }. Read again when the deploy changes it. */
  const rulesNow = () => {
    let st;
    try { st = statSync(c.rules); } catch { return {}; }
    if (st.mtimeMs !== rules.mtime) {
      try { rules = { mtime: st.mtimeMs, map: JSON.parse(readFileSync(c.rules, 'utf8')) ?? {} }; } catch (e) { log.warn?.(`downloads: rules.json unreadable: ${e.message}`); }
    }
    return rules.map;
  };
  const ruleOf = (release, file) => {
    const r = rulesNow()?.[release];
    if (!r || !Object.hasOwn(r, file)) return null;
    return RULE_RE.test(String(r[file])) ? String(r[file]) : 'any-licence';
  };

  /** What the person's licences allow, from Licenses (kept 10 minutes). null: Licenses cannot be asked now. */
  const entitlements = async (email) => {
    const key = String(email ?? '').trim().toLowerCase();
    if (!key) return null;
    const hit = cache.get(key);
    if (hit && now() - hit.at < hit.ttl) return hit.ent;
    try {
      const r = await fetchImpl(`${c.licenses}/api/service/entitlements?email=${encodeURIComponent(key)}`, {
        headers: { authorization: `Bearer ${c.key}`, accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!r.ok) { log.warn?.(`downloads: Licenses answered ${r.status}`); return null; }
      const ent = await r.json();
      if (!ent || typeof ent !== 'object') return null;
      cache.set(key, { at: now(), ttl: ent.complete === false ? INCOMPLETE_MS : CACHE_MS, ent });
      if (cache.size > 5000) cache.delete(cache.keys().next().value);
      return ent;
    } catch (e) {
      log.warn?.(`downloads: Licenses cannot be reached: ${e.message}`);
      return null;
    }
  };

  const keyCache = new Map(); // SHA-256 of the key -> { at, ttl, ent (false: unknown) }
  /** What a download key's customer may download (the Licenses answer), false for an unknown or revoked key, null
   *  when Licenses cannot be asked now. */
  const checkKey = async (key) => {
    const h = createHash('sha256').update(key).digest('hex');
    const hit = keyCache.get(h);
    if (hit && now() - hit.at < hit.ttl) return hit.ent;
    try {
      const r = await fetchImpl(`${c.licenses}/api/service/download-keys/check`, {
        method: 'POST', headers: { authorization: `Bearer ${c.key}`, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ key }), signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (r.status === 404) { keyCache.set(h, { at: now(), ttl: UNKNOWN_KEY_MS, ent: false }); return false; }
      if (!r.ok) { log.warn?.(`downloads: Licenses answered ${r.status} for a key`); return null; }
      const ent = await r.json();
      if (!ent?.key?.prefix || !ent?.customer?.id) return null;
      keyCache.set(h, { at: now(), ttl: CACHE_MS, ent: { ...ent, staff: false } });
      if (keyCache.size > 5000) keyCache.delete(keyCache.keys().next().value);
      return keyCache.get(h).ent;
    } catch (e) {
      log.warn?.(`downloads: Licenses cannot be reached: ${e.message}`);
      return null;
    }
  };

  /** The answer for one file: { status: 'ok' | 'not-found' | 'missing' | 'retry' | 'denied', rule, why }.
   *  session: the signed-in person; or keyEnt: the Licenses answer for a download key. */
  const decide = async (session, release, file, keyEnt = null) => {
    if (!NAME_RE.test(release) || !NAME_RE.test(file)) return { status: 'not-found' };
    const rule = ruleOf(release, file);
    if (!rule) return { status: 'not-found' };
    let why = null;
    if (rule === 'public') why = 'public';
    else if (keyEnt) {
      if (!allows(rule, keyEnt)) return { status: 'denied', rule };
      why = 'key';
    }
    else if (session.staff === true) why = 'staff';
    else if (session.role === 'Admin') why = 'admin';
    else {
      const ent = await entitlements(session.email);
      if (!ent) return { status: 'retry', rule };
      if (allows(rule, ent)) why = ent.staff === true ? 'staff' : 'licence';
      else return { status: ent.complete === false ? 'retry' : 'denied', rule };
    }
    try { if (!statSync(path.join(c.files, release, file)).isFile()) return { status: 'missing', rule }; } catch { return { status: 'missing', rule }; }
    return { status: 'ok', rule, why };
  };

  /** Sends one download to Licenses; false when it did not take it. */
  const report = async (line) => {
    const body = { release: line.release, file: line.file, rule: line.rule, why: line.why, at: line.at, ...(line.key_prefix ? { key_prefix: line.key_prefix } : { email: line.email }) };
    try {
      const r = await fetchImpl(`${c.licenses}/api/service/downloads`, {
        method: 'POST', headers: { authorization: `Bearer ${c.key}`, 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // 400: Licenses will never take this line (e.g. a key since deleted): do not keep it
      if (r.status === 400) { log.warn?.(`downloads: Licenses refused a download line: ${release(line)}`); return true; }
      return r.ok;
    } catch { return false; }
  };
  const release = (l) => `${l.release}/${l.file}`;
  const unsent = c.log ? `${c.log}.unsent` : '';
  const keep = (line) => { if (unsent) try { appendFileSync(unsent, `${JSON.stringify(line)}\n`, { mode: 0o600 }); } catch (e) { log.warn?.(`downloads: unsent line lost: ${e.message}`); } };
  /** Sends the lines that waited (the file is taken first, so lines added meanwhile wait for the next round). */
  const resend = async () => {
    if (!unsent || !existsSync(unsent)) return 0;
    const work = `${unsent}.sending`;
    try { renameSync(unsent, work); } catch { return 0; }
    const lines = readFileSync(work, 'utf8').split('\n').filter(Boolean);
    let sent = 0;
    for (const [i, l] of lines.entries()) {
      let line; try { line = JSON.parse(l); } catch { continue; }
      if (await report(line)) { sent++; continue; }
      for (const rest of lines.slice(i)) appendFileSync(unsent, `${rest}\n`, { mode: 0o600 });
      break;
    }
    try { unlinkSync(work); } catch { /* ignore */ }
    return sent;
  };
  const timer = opt.resendEvery === 0 ? null : setInterval(() => resend().catch(() => {}), opt.resendEvery ?? RESEND_MS);
  timer?.unref?.();

  /** One line per download (a resumed download, Range not from 0, is not counted again); sent on to Licenses. */
  const record = (who, release, file, d, req) => {
    const range = String(req.headers.range ?? '');
    if (range && !/^bytes=0-/.test(range)) return null;
    const line = { at: new Date(now()).toISOString(), ...(who.keyPrefix ? { key_prefix: who.keyPrefix, customer_id: who.customerId } : { email: who.email, sub: who.sub }), release, file, rule: d.rule, why: d.why };
    log.info?.(`download ${release}/${file} ${who.keyPrefix ? `key=${who.keyPrefix}` : `sub=${who.sub}`} why=${d.why}`);
    if (c.log) try { appendFileSync(c.log, `${JSON.stringify(line)}\n`, { mode: 0o600 }); } catch (e) { log.warn?.(`downloads: log not written: ${e.message}`); }
    return report(line).then((ok) => { if (!ok) keep(line); return ok; });
  };

  /** Downloads per release and file, from the log: { "<release>": { "<file>": n } }. */
  const counts = () => {
    const out = {};
    if (!c.log || !existsSync(c.log)) return out;
    for (const l of readFileSync(c.log, 'utf8').split('\n')) {
      if (!l) continue;
      let x; try { x = JSON.parse(l); } catch { continue; }
      if (!x.release || !x.file) continue;
      (out[x.release] ??= {})[x.file] = (out[x.release][x.file] ?? 0) + 1;
    }
    return out;
  };

  /** For the page's script: may the person download, by rule. */
  const summary = async (session) => {
    const admin = session.staff === true || session.role === 'Admin';
    const ent = admin ? null : await entitlements(session.email);
    return {
      checked: admin || Boolean(ent),
      all: admin || ent?.staff === true,
      any_licence: ent?.any_licence === true,
      editions: Array.isArray(ent?.editions) ? ent.editions.map(String) : [],
      features: Array.isArray(ent?.features) ? ent.features.map(String) : [],
      complete: admin ? true : ent ? ent.complete !== false : false,
      request_url: c.requestUrl,
    };
  };

  /** The internal address nginx sends the file from. */
  const internal = (release, file) => `/_files/${encodeURIComponent(release)}/${encodeURIComponent(file)}`;

  return { decide, record, summary, internal, entitlements, counts, resend, checkKey, stop: () => timer && clearInterval(timer), cfg: c };
}
