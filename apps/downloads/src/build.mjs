// Builds downloads.oneofficeautomation.com into a folder of static files.
//   node src/build.mjs --out dist [--repo OWNER/NAME] [--sample] [--history] [--licensed] [--files-list FILE]
// Latest release only until 1.0; --history (or DOWNLOADS_HISTORY=on) builds every release, the list and older pages.
// --licensed (or DOWNLOADS_LICENSED=on): Download links go to this site's /get/<release>/<file>, where the sign-in
// service checks the person's licence (deploy/vps/sso-gate/downloads.mjs); off, they go to GitHub as before.
// Always writes rules.json (each file's download rule, read by the sign-in service); --files-list writes the release
// files the deploy copies to the server's private folder (deploy/vps/sync-release-files.sh); DOWNLOADS_FILES_LIST too.
// Reads GITHUB_TOKEN when set (higher GitHub rate limit; not needed for the public customer repository).
// Fails (exit 1) when GitHub cannot be read, so a failed run never replaces the live site with an empty page.
import { copyFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicKey, VENDOR_PUBLIC_KEY } from './data/manifest.mjs';
import { DEFAULT_REPO, fetchReleases } from './data/github.mjs';
import { allPage, atomFeed, indexPage, latestJson, notFoundPage, releasePage, releaseSlug, releasesJson, SHOTS, statsJson, verifyPage } from './site.mjs';
import { sampleGitHub } from './data/sample.mjs';
import { documentsFor } from './data/documents.mjs';
import { makeDocuments } from './docs/make.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const BRAND = resolve(here, '../../../packages/brand');

/** Copies a folder with everything in it (fs.cp is still experimental on Node 20). */
async function copyDir(from, to) {
  await mkdir(to, { recursive: true });
  for (const e of await readdir(from, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) await copyDir(join(from, e.name), join(to, e.name));
    else if (e.isFile()) await copyFile(join(from, e.name), join(to, e.name));
  }
}

/** Which product pictures are there (brand/shots/NAME.png). A missing folder or picture is fine: the page leaves it out. */
export async function findShots(brandDir = BRAND) {
  const found = new Set();
  for (const name of SHOTS) {
    try { if ((await stat(join(brandDir, 'brand', 'shots', `${name}.png`))).isFile()) found.add(name); } catch { /* not there yet */ }
  }
  return found;
}

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--sample') o.sample = true;
    else if (a === '--history') o.history = true;
    else if (a === '--licensed') o.licensed = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
  }
  return o;
}

/** Until 1.0 the site shows the latest general release only: no preview, no earlier versions, no releases list.
 *  `history: true` (DOWNLOADS_HISTORY=on, or --history) shows every release again, as before. */
export function shownReleases(releases, history) {
  if (history) return releases;
  const latest = releases.find((r) => !r.preview);
  return latest ? [latest] : [];
}

/** The licence-checked address of a release file on this site, or null for a name the sign-in service would refuse. */
export function getPath(r, f) {
  const slug = releaseSlug(r.tag);
  return /^[A-Za-z0-9]/.test(slug) && /^[A-Za-z0-9][A-Za-z0-9._+-]{0,199}$/.test(f.name) ? `/get/${slug}/${encodeURIComponent(f.name)}` : null;
}

/** rules.json: { "<release>": { "<file>": "<rule>" } } for the sign-in service. */
export const rulesJson = (releases) => `${JSON.stringify(Object.fromEntries(releases.map((r) => [releaseSlug(r.tag), Object.fromEntries(r.files.map((f) => [f.name, f.requires]))])), null, 2)}\n`;

/** The files the deploy copies to the private folder: release folder, name, size, SHA-256 (when signed), GitHub address. */
export const filesList = (releases) => `${JSON.stringify(releases.flatMap((r) => r.files.filter((f) => getPath(r, f)).map((f) => ({ release: releaseSlug(r.tag), name: f.name, size: f.size, sha256: f.sha256, url: f.url }))), null, 2)}\n`;
// (a file with url null is on the server already, put there by the release script: the deploy only checks it is there)

export async function build({ out, repo = DEFAULT_REPO, sample = false, token, now = new Date(), brandDir = BRAND, history = false, licensed = false, filesListFile = null }) {
  const src = sample ? sampleGitHub() : { fetchImpl: fetch, key: publicKey(VENDOR_PUBLIC_KEY) };
  const releases = shownReleases(await fetchReleases({ repo, token, key: src.key, fetchImpl: src.fetchImpl }), history);
  // licence-checked: every file through /get/. A file only on the server (no GitHub address) always is: it has no other way.
  for (const r of releases) for (const f of r.files) { if (!licensed && f.url) continue; const g = getPath(r, f); if (g) f.get = g; }
  await rm(out, { recursive: true, force: true });
  await mkdir(join(out, 'releases'), { recursive: true });
  // brand.css and its brand/ folder (logo, icons, fonts, product pictures) side by side, as brand.css expects.
  await copyFile(join(brandDir, 'brand.css'), join(out, 'brand.css'));
  await copyDir(join(brandDir, 'brand'), join(out, 'brand'));
  await copyFile(resolve(here, '../static/downloads.css'), join(out, 'downloads.css'));
  // the pages' own script: Copy buttons, the download for the visitor's system, the browser check, counts for admins
  await copyFile(resolve(here, '../static/dl.js'), join(out, 'dl.js'));
  // the list's own script: filters and pages the releases list in the browser (served from 'self')
  if (history) await copyFile(resolve(here, '../static/releases.js'), join(out, 'releases.js'));
  // the shared frame's stylesheet and script, and the page kit's stylesheet (packages/portal-frame)
  await mkdir(join(out, 'frame'), { recursive: true });
  for (const f of ['frame.css', 'frame.js', 'kit.css']) await copyFile(resolve(here, '../../../packages/portal-frame', f), join(out, 'frame', f));
  // the release documents (PDF, Word, PowerPoint), made for every release shown; the pages link to them
  for (const r of releases) r.documents = documentsFor(r, await makeDocuments(r, out));
  const shots = await findShots(brandDir);
  await writeFile(join(out, 'index.html'), indexPage(releases, { sample, shots, history }));
  if (history) await writeFile(join(out, 'releases', 'index.html'), allPage(releases, { sample }));
  // a page per release (newest first, so the one before is newer and the one after older)
  for (const [i, r] of releases.entries()) {
    const dir = join(out, 'releases', releaseSlug(r.tag));
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'index.html'), releasePage(r, { newer: releases[i - 1] ?? null, older: releases[i + 1] ?? null, sample, history }));
  }
  await writeFile(join(out, 'verify.html'), verifyPage({ history, releases }));
  await writeFile(join(out, '404.html'), notFoundPage({ history }));
  await writeFile(join(out, 'releases.json'), releasesJson(releases));
  await writeFile(join(out, 'latest.json'), latestJson(releases, now.toISOString()));
  await writeFile(join(out, 'releases.xml'), atomFeed(releases));
  // download counts (public on GitHub too); dl.js shows them only to admins. Left out of the deploy fingerprint.
  await writeFile(join(out, 'stats.json'), statsJson(releases));
  await writeFile(join(out, 'robots.txt'), 'User-agent: *\nAllow: /\n');
  await writeFile(join(out, 'rules.json'), rulesJson(releases));
  if (filesListFile) await writeFile(filesListFile, filesList(releases));
  return releases;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = args(process.argv.slice(2));
  if (!o.out) { console.error('Usage: node src/build.mjs --out DIR [--repo OWNER/NAME] [--sample] [--history] [--licensed] [--files-list FILE]'); process.exit(2); }
  try {
    const history = Boolean(o.history) || process.env.DOWNLOADS_HISTORY === 'on';
    const licensed = Boolean(o.licensed) || process.env.DOWNLOADS_LICENSED === 'on';
    const releases = await build({ out: o.out, repo: o.repo, sample: Boolean(o.sample), token: process.env.GITHUB_TOKEN, history, licensed, filesListFile: o['files-list'] ?? process.env.DOWNLOADS_FILES_LIST ?? null });
    const unsigned = releases.filter((r) => !r.signedManifest).length;
    console.log(`Wrote ${o.out} with ${releases.length} release(s)${history ? '' : ' (latest only)'}${licensed ? ', licence-checked downloads' : ''}${unsigned ? `; ${unsigned} without a valid signed manifest` : ''}${o.sample ? ' (SAMPLE data)' : ''}.`);
  } catch (e) {
    console.error(`Build failed: ${e.message}`);
    if (process.env.DEBUG) console.error(e.stack);
    process.exit(1);
  }
}
