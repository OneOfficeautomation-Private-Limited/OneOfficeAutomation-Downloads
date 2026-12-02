// HTML and JSON for downloads.oneofficeautomation.com. Plain HTML, no scripts, so it works with a strict security policy.
import { GROUPS, kindOf } from './kinds.mjs';

export const SITE = {
  title: 'ONEOFFICEAUTOMATION downloads',
  home: 'https://oneofficeautomation.com/',
  docs: 'https://docs.oneofficeautomation.com/',
  support: 'https://support.oneofficeautomation.com/',
  store: 'https://store.oneofficeautomation.com/',
};

export function esc(v) {
  return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
/** Only https addresses become links: nothing else from the API is ever put in an href. */
export function href(url) { return typeof url === 'string' && url.startsWith('https://') ? esc(url) : '#'; }
export function size(bytes) {
  if (bytes >= 1 << 20) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1 << 10) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}
const day = (iso) => (iso.length >= 10 ? iso.slice(0, 10) : iso);

function shell({ title, current, body, root = '' }) {
  const nav = [
    ['Downloads', `${root}index.html`, 'home'],
    ['All releases', `${root}releases/index.html`, 'all'],
    ['Check a download', `${root}verify.html`, 'verify'],
    ['Docs', SITE.docs, null],
    ['Support', SITE.support, null],
  ];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="Installation files for ONEOFFICEAUTOMATION with SHA-256 checksums from each release's signed manifest.">
<link rel="stylesheet" href="${root}brand.css">
</head><body>
<header class="topbar"><div class="in"><a class="brand" href="${SITE.home}">ONEOFFICEAUTOMATION</a><nav aria-label="Main">
${nav.map(([t, u, id]) => `<a href="${u}"${id === current ? ' aria-current="page"' : ''}>${t}</a>`).join('\n')}
</nav></div></header>
<main>
${body}
</main>
<footer>Installation files only: no licence or configuration is inside. Install your licence file in Manage &gt; Licenses; without one, a new install runs a 60-day evaluation.
Machine-readable: <a href="${root}releases.json">releases.json</a>, <a href="${root}latest.json">latest.json</a>.</footer>
</body></html>
`;
}

function fileTable(files) {
  const sorted = files.map((f) => ({ ...f, kind: kindOf(f.name) }));
  let html = '';
  for (const g of GROUPS) {
    const rows = sorted.filter((f) => f.kind.group === g.id).sort((a, b) => a.kind.order - b.kind.order || a.name.localeCompare(b.name));
    if (!rows.length) continue;
    html += `<h3>${g.title}</h3>\n<div class="scroll"><table class="grid"><thead><tr><th scope="col">File</th><th scope="col">What it is</th><th scope="col">Size</th><th scope="col">SHA-256</th></tr></thead><tbody>\n`;
    for (const f of rows) {
      html += `<tr><td><a href="${href(f.url)}">${esc(f.name)}</a></td><td>${esc(f.kind.label || '–')}</td><td>${size(f.size)}</td>`
        + `<td class="sha">${f.sha256 ? esc(f.sha256) : '<span class="muted" title="Not in the signed manifest">–</span>'}</td></tr>\n`;
    }
    html += '</tbody></table></div>\n';
  }
  return html;
}

function releaseCard(r, { headingLevel = 'h2' } = {}) {
  const h = headingLevel;
  let s = `<section class="card" id="${esc(r.tag)}"><${h}>${esc(r.name)}${r.preview ? '<span class="tag">sandbox preview</span>' : ''}</${h}>
<div class="muted">${esc(r.tag)} · ${esc(day(r.published))} · <a href="${href(r.page)}">on GitHub</a></div>\n`;
  s += r.signedManifest
    ? '<p class="ok">Checksums below come from this release\'s signed manifest.</p>\n'
    : '<p class="warn">No valid signed manifest for this release: no checksums are shown.</p>\n';
  if (r.notes.trim()) s += `<details><summary>What changed</summary><p class="pre">${esc(r.notes.replace(/\*\*/g, ''))}</p></details>\n`;
  s += fileTable(r.files);
  return `${s}</section>\n`;
}

export function indexPage(releases, { sample = false } = {}) {
  const general = releases.find((r) => !r.preview);
  const preview = releases.find((r) => r.preview && (!general || r.published > general.published));
  let body = `<h1>Downloads</h1>
<p class="muted">Installation files for ONEOFFICEAUTOMATION. New here? Download the <b>setup package</b>, unzip it and run <code>Install.cmd</code>.
Read <a href="${SITE.docs}">the installation guide</a> for Linux, Docker and Kubernetes.</p>\n`;
  if (sample) body += '<p class="warn"><b>Sample data:</b> this page was built from made-up releases signed with a test key, for checking the layout.</p>\n';
  if (!general && !preview) body += '<p>No releases are published yet.</p>\n';
  if (general) body += `<h2 class="mt">Latest release</h2>\n${releaseCard(general, { headingLevel: 'h3' })}`;
  if (preview) body += `<h2 class="mt">Sandbox preview</h2>\n<p class="muted">For testing on a sandbox One CommandCenter about three weeks before the general release.</p>\n${releaseCard(preview, { headingLevel: 'h3' })}`;
  if (releases.length > 1) body += '<p><a href="releases/index.html">All releases</a></p>\n';
  return shell({ title: SITE.title, current: 'home', body });
}

export function allPage(releases, { sample = false } = {}) {
  let body = '<h1>All releases</h1>\n<p class="muted">Every published release, newest first.</p>\n';
  if (sample) body += '<p class="warn"><b>Sample data</b> signed with a test key.</p>\n';
  if (!releases.length) body += '<p>No releases are published yet.</p>\n';
  for (const r of releases) body += releaseCard(r);
  return shell({ title: `All releases · ${SITE.title}`, current: 'all', body, root: '../' });
}

export function verifyPage() {
  const body = `<h1>Check a download</h1>
<p>Every release comes with a manifest signed with the ONEOFFICEAUTOMATION vendor key. It lists each file's name, size and SHA-256.</p>
<h2 class="mt">With ONEOFFICEAUTOMATION already installed</h2>
<p>Put the downloads and <code>ooa-VERSION.manifest.json</code> in one folder, then run:</p>
<pre class="card mono">ooa release verify ooa-VERSION.manifest.json --dir C:\\downloads</pre>
<p><code>PASS</code> means the file matches; <code>FAIL</code> means it was changed: do not install it. A changed manifest is refused as a whole.</p>
<h2 class="mt">Without an earlier install</h2>
<p>Compare the file's SHA-256 with the value on this site:</p>
<pre class="card mono">certutil -hashfile ooa-setup-VERSION.zip SHA256     (Windows)
sha256sum ooa-setup-VERSION.zip                     (Linux)</pre>
<p class="muted">The Windows MSI is built separately and is not in the signed manifest. Where a checked download matters, install from the setup package.</p>`;
  return shell({ title: `Check a download · ${SITE.title}`, current: 'verify', body });
}

export function notFoundPage() {
  return shell({ title: `Not found · ${SITE.title}`, current: null, root: '/', body: '<h1>Page not found</h1><p><a href="/">Go to downloads</a></p>' });
}

/** Same shape as the product's releases.json (ooa release page), so scripts written for one read the other. */
export function releasesJson(releases) {
  return `${JSON.stringify(releases.map((r) => ({
    tag: r.tag, name: r.name, published: r.published, preview: r.preview, signed_manifest: r.signedManifest, page: r.page,
    files: r.files.map((f) => ({ name: f.name, size: f.size, url: f.url, ...(f.sha256 ? { sha256: f.sha256 } : {}) })),
  })), null, 2)}\n`;
}

export function latestJson(releases, generatedAt) {
  const pick = (r) => (r ? { tag: r.tag, version: r.version, published: r.published, signed_manifest: r.signedManifest } : null);
  return `${JSON.stringify({ generated: generatedAt, latest: pick(releases.find((r) => !r.preview)), preview: pick(releases.find((r) => r.preview)) }, null, 2)}\n`;
}
