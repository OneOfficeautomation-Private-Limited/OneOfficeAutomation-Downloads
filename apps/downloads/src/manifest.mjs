// Checks a ONEOFFICEAUTOMATION release manifest exactly as the product does (platform/cli ReleaseCommand.readManifest):
// {format: "ooa-release-1", payload: Base64 of the JSON body, signature: Base64 Ed25519 signature of the payload bytes}.
// Nothing outside the payload is trusted.
import { createPublicKey, verify } from 'node:crypto';

export const FORMAT = 'ooa-release-1';

// The vendor's Ed25519 public key built into the product (control-room License.VENDOR_PUBLIC_KEY, X.509 SubjectPublicKeyInfo).
export const VENDOR_PUBLIC_KEY = 'MCowBQYDK2VwAyEA5izC9CueL5Ke+I+88gmudgf4fs1wlxELhf9qRZ7J+uI=';

export function publicKey(base64) {
  return createPublicKey({ key: Buffer.from(base64.trim(), 'base64'), format: 'der', type: 'spki' });
}

/** The signed body ({product, version, created, files:[{name,size,sha256}]}), or null when the manifest is not valid. */
export function readManifest(text, key) {
  let m;
  try { m = JSON.parse(String(text).trim()); } catch { return null; }
  if (!m || m.format !== FORMAT || typeof m.payload !== 'string' || typeof m.signature !== 'string') return null;
  const payload = Buffer.from(m.payload, 'base64');
  let ok = false;
  try { ok = verify(null, payload, key, Buffer.from(m.signature, 'base64')); } catch { ok = false; }
  if (!ok) return null;
  try {
    const body = JSON.parse(payload.toString('utf8'));
    return body && Array.isArray(body.files) ? body : null;
  } catch { return null; }
}
