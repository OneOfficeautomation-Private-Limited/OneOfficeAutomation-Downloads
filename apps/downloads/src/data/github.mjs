// Reads the published GitHub releases of the customer repository and checks each one against its signed manifest,
// the same rules as the product's `ooa release page` (platform/cli ReleasePage.java):
// drafts are left out; a file gets a checksum only when the signed manifest lists it with the size GitHub holds.
// Each file also gets the manifest's download rule (`requires`, data/rules.mjs); without one, any licence.
// A file the signed manifest lists but GitHub does not hold (installers since L8: the release script puts them on the
// downloads server only) is listed too, with the manifest's size and SHA-256 and no GitHub address (`url: null`):
// it can only be had through the site's licence-checked /get/.
import { readManifest } from './manifest.mjs';
import { fileRule } from './rules.mjs';

export const DEFAULT_REPO = 'OneOfficeautomation-Private-Limited/OneOfficeAutomation-Customer-Build';

async function get(url, { token, accept, fetchImpl }) {
  const headers = { Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'ooa-downloads-portal' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetchImpl(url, { headers, redirect: 'follow' });
  if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${url}`);
  return r.text();
}

export async function fetchReleases({ api = 'https://api.github.com', repo = DEFAULT_REPO, token, key, fetchImpl = fetch }) {
  const list = JSON.parse(await get(`${api}/repos/${repo}/releases?per_page=100`, { token, accept: 'application/vnd.github+json', fetchImpl }));
  const out = [];
  for (const r of list) {
    if (r.draft) continue;
    const assets = Array.isArray(r.assets) ? r.assets : [];
    let listed = null;
    let version = null;
    for (const a of assets) {
      if (!String(a.name).endsWith('.manifest.json')) continue;
      const text = await get(`${api}/repos/${repo}/releases/assets/${a.id}`, { token, accept: 'application/octet-stream', fetchImpl });
      const body = readManifest(text, key);
      if (body) {
        listed = new Map(body.files.map((f) => [String(f.name), f]));
        version = body.version ?? null;
      } else listed = null;
    }
    const files = assets.map((a) => {
      const m = listed?.get(String(a.name));
      const size = Number(a.size ?? 0);
      const sha256 = m && Number(m.size) === size && /^[0-9a-f]{64}$/i.test(String(m.sha256)) ? String(m.sha256).toLowerCase() : null;
      return { name: String(a.name), size, url: String(a.browser_download_url), sha256, requires: fileRule(String(a.name), m), downloads: Number(a.download_count ?? 0) };
    });
    const onGitHub = new Set(files.map((f) => f.name));
    for (const [name, m] of listed ?? []) {
      if (onGitHub.has(name) || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,199}$/.test(name) || !(Number(m.size) >= 0)) continue;
      const sha256 = /^[0-9a-f]{64}$/i.test(String(m.sha256)) ? String(m.sha256).toLowerCase() : null;
      files.push({ name, size: Number(m.size), url: null, sha256, requires: fileRule(name, m), downloads: 0, serverOnly: true });
    }
    out.push({
      tag: String(r.tag_name),
      name: String(r.name || r.tag_name),
      version,
      published: String(r.published_at || ''),
      preview: Boolean(r.prerelease),
      notes: r.body ? String(r.body) : '',
      page: String(r.html_url),
      signedManifest: listed !== null,
      files,
    });
  }
  out.sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0));
  return out;
}
