// The sign-in checks of the single sign-on service (identity contract v1, Platform repo docs/integration/identity-contract.md).
// A copy of the tested functions in the portals' packages/portal-core/src/modules/sso.mjs (Store and Support repos):
// sealing, the .com client (discovery, keys, token, revoke, logout) and the ID token check. Keep the two the same.
import { createCipheriv, createDecipheriv, createHash, createPublicKey, randomBytes, verify as verifySig } from 'node:crypto';

const TIMEOUT_MS = 8000;
const SKEW_S = 120; // allowed clock difference
export const LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout';

// ---------- sealing the refresh token (AES-256-GCM with SSO_KEY) ----------
export function seal(key, text) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${ct.toString('base64url')}`;
}
export function unseal(key, sealed) {
  const [v, iv, tag, ct] = String(sealed ?? '').split('.');
  if (v !== 'v1' || !ct) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
  } catch { return null; }
}

export const b64urlSha = (s) => createHash('sha256').update(s).digest('base64url');
export const sec = (ms = Date.now()) => Math.floor(ms / 1000);

/** Talks to .com: discovery, keys, token, revoke. Network trouble throws an error with .unreachable = true. */
export function idpClient(cfg, { fetchImpl = globalThis.fetch } = {}) {
  let disc = null; let discAt = 0;
  let keys = null; let keysAt = 0;
  const call = async (url, opts = {}) => {
    let res;
    try { res = await fetchImpl(url, { ...opts, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) }); } catch (e) {
      const err = new Error(`cannot reach ${new URL(url).host}: ${e.message}`); err.unreachable = true; throw err;
    }
    if (res.status >= 500) { const err = new Error(`${new URL(url).pathname} answered ${res.status}`); err.unreachable = true; throw err; }
    let body = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  };
  const discovery = async () => {
    if (disc && Date.now() - discAt < 3600000) return disc;
    const { status, body } = await call(`${cfg.issuer}/.well-known/openid-configuration`);
    if (status !== 200 || !body || body.issuer !== cfg.issuer) { const e = new Error('discovery: wrong answer'); e.unreachable = status === 200; throw e; }
    disc = body; discAt = Date.now();
    return disc;
  };
  const jwks = async (force) => {
    if (keys && !force && Date.now() - keysAt < 3600000) return keys;
    if (keys && force && Date.now() - keysAt < 30000) return keys; // an unknown kid refetches at most every 30 seconds
    const { status, body } = await call((await discovery()).jwks_uri);
    if (status !== 200 || !Array.isArray(body?.keys)) { const e = new Error('jwks: wrong answer'); e.unreachable = true; throw e; }
    keys = body.keys; keysAt = Date.now();
    return keys;
  };
  const basic = `Basic ${Buffer.from(`${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(cfg.clientSecret)}`).toString('base64')}`;
  const post = async (url, params) => call(url, {
    method: 'POST', headers: { authorization: basic, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams(params).toString(),
  });
  return {
    discovery,
    /** Checks an ES256 token against .com's published keys. Returns { header, payload } or null. Expiry and audience: the caller. */
    async verifyJwt(jwt) {
      if (typeof jwt !== 'string' || jwt.length > 8000) return null;
      const parts = jwt.split('.');
      if (parts.length !== 3) return null;
      let header; let payload;
      try {
        header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
        payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      } catch { return null; }
      if (header?.alg !== 'ES256' || typeof header.kid !== 'string' || !payload || typeof payload !== 'object') return null;
      let k = (await jwks(false)).find((x) => x.kid === header.kid);
      if (!k) k = (await jwks(true)).find((x) => x.kid === header.kid);
      if (!k || k.kty !== 'EC' || k.crv !== 'P-256') return null;
      try {
        const pub = createPublicKey({ key: { kty: k.kty, crv: k.crv, x: k.x, y: k.y }, format: 'jwk' });
        const ok = verifySig('sha256', Buffer.from(`${parts[0]}.${parts[1]}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(parts[2], 'base64url'));
        return ok ? { header, payload } : null;
      } catch { return null; }
    },
    async authorizeUrl(params) {
      const u = new URL((await discovery()).authorization_endpoint);
      for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
      return u.toString();
    },
    async token(params) { return post((await discovery()).token_endpoint, params); },
    async revoke(refreshToken) { try { await post((await discovery()).revocation_endpoint, { token: refreshToken, token_type_hint: 'refresh_token' }); } catch { /* best effort */ } },
    async logoutUrl(params) {
      const u = new URL((await discovery()).end_session_endpoint);
      for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
      return u.toString();
    },
  };
}

/** Checks an ID token (signature, issuer, audience, time, nonce when given) and returns its claims, or a reason. */
export async function checkIdToken(idp, cfg, jwt, { nonce, sub } = {}) {
  const v = await idp.verifyJwt(jwt);
  if (!v) return { problem: 'signature' };
  const p = v.payload;
  const t = sec();
  if (p.iss !== cfg.issuer) return { problem: 'issuer' };
  if (!(p.aud === cfg.clientId || (Array.isArray(p.aud) && p.aud.includes(cfg.clientId)))) return { problem: 'audience' };
  if (typeof p.exp !== 'number' || p.exp + SKEW_S < t || typeof p.iat !== 'number' || p.iat - SKEW_S > t) return { problem: 'time' };
  if (nonce !== undefined && p.nonce !== nonce) return { problem: 'nonce' };
  if (typeof p.sub !== 'string' || !p.sub || p.sub.length > 100) return { problem: 'sub' };
  if (sub !== undefined && p.sub !== sub) return { problem: 'sub_changed' };
  if (p.email_verified !== true || typeof p.email !== 'string' || !p.email.includes('@')) return { problem: 'email' };
  return { claims: p };
}

/** The role this person has on this portal (from ooa_portals), or null when they have no access. */
export function portalRole(claims, portal) {
  const list = Array.isArray(claims?.ooa_portals) ? claims.ooa_portals : [];
  const g = list.find((x) => x && x.portal === portal);
  return g ? (g.role === 'admin' ? 'admin' : 'member') : null;
}
