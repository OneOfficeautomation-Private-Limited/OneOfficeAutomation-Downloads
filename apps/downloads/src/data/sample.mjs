// Made-up releases signed with a throwaway key, to check the layout and the tests without GitHub. Never published:
// the deploy workflow always builds from the real releases.
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { FORMAT } from './manifest.mjs';

export function signManifest(version, files, privateKey) {
  const payload = Buffer.from(JSON.stringify({ product: 'ONEOFFICEAUTOMATION', version, created: '2026-12-01T10:00:00Z', files }), 'utf8');
  return JSON.stringify({ format: FORMAT, payload: payload.toString('base64'), signature: sign(null, payload, privateKey).toString('base64') });
}

const sha = (s) => createHash('sha256').update(s).digest('hex');

/** Release text in the shape the Platform's scripts/publish-customer-release.ps1 writes: first line, notes, install, source. */
function notes(v, preview) {
  return [
    preview ? `ONEOFFICEAUTOMATION ${v} preview, for sandbox One CommandCenter installations.` : `ONEOFFICEAUTOMATION ${v} for customers.`,
    `**What's new in ${v}**\n- Example change one, with \`code\`\n- Example change two\n- Example change three: [a link](https://example.com/)`,
    `**Install:** download ooa-setup-${v}.zip (Java included), unzip it and double-click Install.cmd. Then install your license.`,
    'Built from oneofficeautomation@0000000 (sample).',
  ].join('\n\n');
}

/** A fake GitHub API (fetch) with two general releases, one preview and one draft, plus the key that signed them. */
export function sampleGitHub() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const assets = new Map();
  let id = 1;
  const release = (tag, { preview = false, draft = false, published, signed = true }) => {
    const v = tag.replace(/^v/, '').replace(/-preview$/, '');
    const files = [
      { name: `ooa-setup-${v}.zip`, size: 312_000_000 },
      { name: `ooa-customer-${v}.zip`, size: 148_000_000, requires: 'edition:Enterprise' },
      { name: `ooa-${v}-sbom.cdx.json`, size: 420_000, requires: 'public' },
    ].map((f) => ({ ...f, sha256: sha(f.name) }));
    const list = files.map((f, i) => ({ id: id++, name: f.name, size: f.size, download_count: 40 - i * 15, browser_download_url: `https://github.com/example/releases/download/${tag}/${f.name}` }));
    const mid = id++;
    assets.set(mid, signed ? signManifest(v, files, privateKey) : '{"format":"ooa-release-1","payload":"e30=","signature":"AAAA"}');
    list.push({ id: mid, name: `ooa-${v}.manifest.json`, size: 900, browser_download_url: `https://github.com/example/releases/download/${tag}/ooa-${v}.manifest.json` });
    list.push({ id: id++, name: 'notes-extra.txt', size: 1200, browser_download_url: `https://github.com/example/releases/download/${tag}/notes-extra.txt` });
    return { tag_name: tag, name: `ONEOFFICEAUTOMATION ${v}${preview ? ' preview' : ''}`, draft, prerelease: preview, published_at: published,
      body: notes(v, preview), html_url: `https://github.com/example/releases/tag/${tag}`, assets: list };
  };
  const releases = [
    release('v0.2.0', { published: '2026-11-20T09:00:00Z' }),
    release('v0.3.0-preview', { preview: true, published: '2026-12-01T09:00:00Z' }),
    release('v0.1.1', { published: '2026-10-20T09:00:00Z', signed: false }),
    release('v0.4.0', { draft: true, published: '' }),
  ];
  const fetchImpl = async (url) => {
    const ok = (text) => ({ ok: true, status: 200, text: async () => text });
    if (/\/releases\?per_page=/.test(url)) return ok(JSON.stringify(releases));
    const m = url.match(/\/releases\/assets\/(\d+)$/);
    if (m && assets.has(Number(m[1]))) return ok(assets.get(Number(m[1])));
    return { ok: false, status: 404, text: async () => '' };
  };
  return { fetchImpl, key: publicKey, privateKey };
}
