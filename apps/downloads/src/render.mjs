// HTML and JSON for downloads.oneofficeautomation.com, in the portals' shared look (packages/brand, "look A") and the
// shared frame (packages/portal-frame: the person at the top left, one tree, More sites the only link to another
// portal). The list of releases and each release's page use the shared page kit (kit.mjs, kit.css). Scripts: the
// frame's own (frame/frame.js) on every page, and on the list our releases.js, which filters and pages the list in the
// browser (a static site has no server to do it). A SHA-256 value is a code box that selects whole on one click (CSS
// user-select) instead of a copy button.
import { byPlatform, kindOf, mainFile, PLATFORMS, PRODUCT } from './kinds.mjs';
import { renderFrame } from '../../../packages/portal-frame/frame.mjs';
import { applyList, hrefWith, listState, renderDetail, renderListPage } from '../../../packages/portal-frame/kit.mjs';
import { makeT } from '../../../packages/portal-frame/text.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** ?v= on the stylesheet and script links: changes when their content changes, so a new release never shows with old cached CSS. */
export const ASSET_V = (() => {
  const h = createHash('sha256');
  for (const f of ['../../../packages/brand/brand.css', '../../../packages/portal-frame/frame.css', '../../../packages/portal-frame/kit.css', '../static/downloads.css', '../../../packages/portal-frame/frame.js']) {
    try { h.update(readFileSync(fileURLToPath(new URL(f, import.meta.url)))); } catch { /* not there: the others still count */ }
  }
  return h.digest('hex').slice(0, 10);
})();

export const SITE = {
  title: 'ONEOFFICEAUTOMATION downloads',
  home: 'https://oneofficeautomation.com/',
};

/** Product pictures that may sit in packages/brand/brand/shots/ (1440 x 900 PNG). Each is shown only when it is there. */
export const SHOTS = ['console-overview', 'agents', 'studio', 'templates-store', 'runs', 'documents'];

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
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "20 Nov 2026" from an ISO date, the same in every time zone and locale. */
export function longDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : (iso || '');
}
const time = (iso) => (iso ? `<time datetime="${esc(day(iso))}">${esc(longDay(iso))}</time>` : 'date not given');
export const versionOf = (r) => r.version || r.tag.replace(/^v/, '').replace(/-preview$/, '');

// Our own simple stroke drawings on a 24 px grid.
const ICONS = {
  windows: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 6.5h.01M11 6.5h.01"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 10 3 2.5L7 15M12.5 15.5H17"/>',
  box: '<path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9L12 3Z"/><path d="M3.5 7.5 12 12l8.5-4.5M12 12v9"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8ZM12 17v4"/>',
  book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15Z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.4 3.2 8 7.5 9.5 4.3-1.5 7.5-5.1 7.5-9.5V6L12 3Z"/><path d="m8.8 12 2.3 2.3 4.2-4.6"/>',
  file: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8l-5-5Z"/><path d="M14 3v5h5"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3M14 9l2 2"/>',
  db: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.5"/><path d="M4.5 5.5v13c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5v-13M4.5 12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5"/>',
  java: '<path d="M6 10h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5v-4ZM17 11h1.5a2 2 0 0 1 0 4H17M9 3c0 1.5 1.5 1.5 1.5 3M13 3c0 1.5 1.5 1.5 1.5 3"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2-2.4 3.5M12 17h.01"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
};
export const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ICONS.file}</svg>`;
const icon = (name) => `<span class="icon">${svg(name)}</span>`;

/** The site's tree in the shared frame (packages/portal-frame): its own pages only, no other portal. */
export const TREE = [
  { href: '/', label: 'Home', labelKey: 'frame.home', icon: 'home' },
  { group: 'Releases', items: [{ href: '/releases/', label: 'All releases', icon: 'list' }] },
  { group: 'Check', items: [{ href: '/verify.html', label: 'Verify a download', icon: 'shield' }] },
];
const PATHS = { home: '/', all: '/releases/', verify: '/verify.html' };

/** The words on the pages: English only today (the language menu shows English); the frame's and kit's own words. */
const LANG = 'en';
const WORDS = { 'kit.prev': 'Newer release', 'kit.next': 'Older release' };

/** A page in the shared frame. The person at the top left comes from the sign-in service (/_sso/me, read by frame.js).
 *  The rail is drawn open; frame.js shows it folded or hidden when the ooa_rail cookie says so. */
function shell({ title, description, current, path, hero = '', body, root = '', scripts = [] }) {
  const content = `${hero}
<main id="main" class="wrap page of-content">
${body}
</main>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description || 'Installation files for ONEOFFICEAUTOMATION with SHA-256 checksums from each release\'s signed manifest.')}">
<link rel="icon" href="${root}brand/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}brand/apple-touch-icon.png">
<link rel="stylesheet" href="${root}brand.css?v=${ASSET_V}">
<link rel="stylesheet" href="${root}frame/frame.css?v=${ASSET_V}">
<link rel="stylesheet" href="${root}frame/kit.css?v=${ASSET_V}">
<link rel="stylesheet" href="${root}downloads.css?v=${ASSET_V}">
<script src="${root}frame/frame.js?v=${ASSET_V}"></script>
${scripts.map((src) => `<script src="${root}${src}" defer></script>
`).join('')}</head><body class="framed">
${renderFrame({
    portal: 'Downloads', site: 'downloads', home: '/', path: path ?? PATHS[current] ?? '/404', title: title.split(' · ')[0], tree: TREE,
    lang: LANG, t: makeT(LANG), rail: 'open',
    userFrom: '/_sso/me', accountHref: `${SITE.home}account`, signOut: { href: '/_sso/signout' },
    logoSrc: `${root}brand/logo.svg`, content,
  })}
</body></html>
`;
}

function slimHero({ crumbs, title, lead, root }) {
  const trail = [['Downloads', `${root}index.html`], ...crumbs];
  const last = trail.length - 1;
  return `<section class="hero slim"><div class="wrap"><div class="hero-text">
<nav class="crumbs" aria-label="Breadcrumb">${trail.map(([t, u], i) => (i === last ? `<span aria-current="page">${esc(t)}</span>` : `<a href="${u}">${esc(t)}</a><span aria-hidden="true">›</span>`)).join('')}</nav>
<h1>${esc(title)}</h1>
${lead ? `<p class="lead">${lead}</p>` : ''}
</div></div></section>`;
}

// ---- Release notes: a small, safe subset of Markdown (paragraphs, lists, headings, bold, code, https links) ----

/** Splits a release's text: what changed, the "**Install:**" paragraph (shown as steps instead) and the "Built from" line. */
export function splitNotes(text) {
  const out = { changes: [], install: '', built: '' };
  for (const p of String(text || '').replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const t = p.trim();
    if (!t) continue;
    if (/^\*\*Install:?\*\*/i.test(t)) out.install = t;
    else if (/^Built from /i.test(t)) out.built = t;
    else out.changes.push(t);
  }
  return { ...out, changes: out.changes.join('\n\n') };
}

function inline(s) {
  return esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
}

/** Release notes as HTML. `level` is the heading level a "#" line becomes (deeper ones go one further, up to h6). */
export function notesHtml(text, { level = 3 } = {}) {
  let html = '';
  for (const block of String(text || '').replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
    let para = [];
    let list = [];
    const flushPara = () => { if (para.length) html += `<p>${para.map(inline).join('<br>')}</p>\n`; para = []; };
    const flushList = () => { if (list.length) html += `<ul>${list.map((l) => `<li>${inline(l)}</li>`).join('')}</ul>\n`; list = []; };
    for (const line of lines) {
      const h = /^\s*(#{1,6})\s+(.*)$/.exec(line);
      const li = /^\s*[-*+]\s+(.*)$/.exec(line);
      if (h) { flushPara(); flushList(); const n = Math.min(6, level + h[1].length - 1); html += `<h${n}>${inline(h[2])}</h${n}>\n`; }
      else if (li) { flushPara(); list.push(li[1]); }
      else { flushList(); para.push(line.trim()); }
    }
    flushPara(); flushList();
  }
  return html;
}

// ---- Files ----

function shaBox(f, signed) {
  if (f.sha256) return `<div class="sha"><span class="sha-label">SHA-256</span><code class="sha-value" title="Click to select the whole value">${esc(f.sha256)}</code></div>`;
  return `<p class="sha none">${signed ? 'No SHA-256: this file is not in the signed manifest.' : 'No SHA-256: this release has no valid signed manifest.'}</p>`;
}

function fileRow(f, { filled, signed, main }) {
  return `<li class="dl-file">
<div class="dl-file-head"><div class="dl-file-name"><strong>${esc(f.kind.label || f.name)}</strong>${main ? ' <span class="badge ok">Recommended</span>' : ''}
<span class="mono">${esc(f.name)}</span></div>
<div class="dl-file-get"><span class="dl-size">${size(f.size)}</span><a class="btn small${filled ? '' : ' secondary'}" href="${href(f.url)}">${svg('download')}Download<span class="sr-only"> ${esc(f.name)}</span></a></div></div>
${shaBox(f, signed)}
</li>`;
}

function platformCards(r, { root = '' } = {}) {
  const main = mainFile(r.files);
  return `<div class="dl-grid">\n${byPlatform(r.files).map(({ platform: p, files }) => {
    const filledFirst = !['check', 'other', 'docs'].includes(p.id);
    return `<section class="card dl-card" aria-labelledby="files-${p.id}">
<div class="dl-card-head">${icon(p.icon)}<div><h3 id="files-${p.id}">${esc(p.title)}</h3><p class="muted">${esc(p.desc)}</p></div></div>
<ul class="dl-files">
${files.map((f, i) => fileRow(f, { filled: filledFirst && i === 0, signed: r.signedManifest, main: main && f.name === main.name && p.id !== 'check' })).join('\n')}
</ul>
<p class="dl-card-foot"><a href="${root}verify.html">Verify a download</a></p>
</section>`;
  }).join('\n')}\n</div>\n`;
}

/** A compact table of a release's files (preview release, all-releases page). */
function fileTable(r) {
  const rows = r.files.map((f) => ({ ...f, kind: kindOf(f.name) }));
  if (!rows.length) return '<p class="muted">No files are attached to this release.</p>\n';
  const order = ['windows', 'anyos', 'containers', 'addons', 'docs', 'check', 'other'];
  rows.sort((a, b) => order.indexOf(a.kind.platform) - order.indexOf(b.kind.platform) || a.kind.order - b.kind.order || a.name.localeCompare(b.name));
  return `<div class="scroll"><table class="files"><thead><tr><th scope="col">File</th><th scope="col">What it is</th><th scope="col" class="num">Size</th><th scope="col">SHA-256</th></tr></thead><tbody>
${rows.map((f) => `<tr><td><a href="${href(f.url)}">${esc(f.name)}</a></td><td>${esc(f.kind.label || '–')}</td><td class="num">${size(f.size)}</td>`
    + `<td>${f.sha256 ? `<code class="sha-value">${esc(f.sha256)}</code>` : '<span class="muted">Not in a signed manifest</span>'}</td></tr>`).join('\n')}
</tbody></table></div>\n`;
}

const signedNotice = (r) => (r.signedManifest
  ? '<p class="notice ok">Checksums below come from this release\'s signed manifest.</p>\n'
  : '<p class="notice warn"><span><strong>No valid signed manifest for this release:</strong> no checksums are shown.</span></p>\n');

const sampleNotice = '<p class="notice warn"><span><strong>Sample data:</strong> this page was built from made-up releases signed with a test key, for checking the layout.</span></p>\n';

// ---- Home ----

function heroMedia(r, main, shots) {
  if (shots.has('console-overview')) {
    return `<figure class="shot"><div class="bar" aria-hidden="true"><i></i><i></i><i></i></div>
<img src="brand/shots/console-overview.png" width="1440" height="900" alt="The ONEOFFICEAUTOMATION console overview, with sample data"></figure>`;
  }
  // No picture yet: the release at a glance instead, so the band never has a hole.
  if (!r) return '';
  const installFiles = byPlatform(r.files).filter((c) => !['check', 'other'].includes(c.platform.id)).reduce((n, c) => n + c.files.length, 0);
  return `<div class="glance"><p class="glance-title">This release at a glance</p><dl>
<div><dt>Version</dt><dd>${esc(versionOf(r))}</dd></div>
<div><dt>Released</dt><dd>${time(r.published)}</dd></div>
<div><dt>Files to install</dt><dd>${installFiles}</dd></div>
<div><dt>Checksums</dt><dd>${r.signedManifest ? '<span class="badge ok">From the signed manifest</span>' : '<span class="badge warn">None: no valid signed manifest</span>'}</dd></div>
${main ? `<div><dt>Main file</dt><dd class="mono">${esc(main.name)}</dd></div>` : ''}
</dl></div>`;
}

function homeHero(r, shots) {
  if (!r) {
    return `<section class="hero"><div class="wrap"><div class="hero-text"><p class="eyebrow">Downloads</p><h1>Downloads</h1>
<p class="lead">No releases are published yet. Come back soon.</p></div></div></section>`;
  }
  const main = mainFile(r.files);
  const v = versionOf(r);
  const actions = `<div class="hero-actions">${main ? `<a class="btn big" href="${href(main.url)}">${svg('download')}Download<span class="sr-only"> ${esc(main.name)}</span></a>` : '<a class="btn big" href="#files">See the files</a>'}
<a class="btn big secondary" href="releases/index.html">All releases</a></div>
${main ? `<p class="hero-file"><span class="mono">${esc(main.name)}</span> · ${size(main.size)}${main.kind.label ? ` · ${esc(main.kind.label)}` : ''}</p>` : ''}`;
  const points = [r.signedManifest ? 'Checksums from the signed manifest' : null, main?.kind.main ? 'Java 21 included' : null, '60-day evaluation without a licence'].filter(Boolean);
  return `<section class="hero dl-hero"><div class="wrap">
<div class="hero-text">
<p class="eyebrow">Downloads</p>
<h1><span class="brand-name">ONEOFFICEAUTOMATION</span> ${esc(v)}</h1>
<p class="lead">Install ONEOFFICEAUTOMATION on your own computers and servers. Released ${time(r.published)}.</p>
${actions}
<ul class="hero-points">${points.map((p) => `<li>${p}</li>`).join('')}</ul>
</div>
<div class="hero-media">${heroMedia(r, main, shots)}</div>
</div></section>`;
}

function installSteps(r) {
  const files = r.files.map((f) => ({ ...f, kind: kindOf(f.name) }));
  const setup = files.find((f) => /^ooa-setup-.+\.zip$/i.test(f.name));
  const noJava = files.find((f) => /^ooa-customer-.+\.zip$/i.test(f.name));
  const first = setup || noJava;
  if (!first) return '';
  const run = setup
    ? 'Unzip it and double-click <code>Install.cmd</code>. For a silent install, follow <code>README.txt</code> in the package.'
    : 'Unzip it and double-click <code>START-OOA.cmd</code>. Java 21 must be installed first.';
  return `<section class="section" aria-labelledby="steps">
<div class="section-head"><h2 id="steps">Install in 3 steps</h2></div>
<ol class="steps">
<li><strong>Download</strong>Get <a href="${href(first.url)}">${esc(first.name)}</a> (${size(first.size)}).${setup ? ' Java is included.' : ''} <a href="verify.html">Verify it</a> before you install.</li>
<li><strong>Unzip and run</strong>${run}</li>
<li><strong>Install your licence</strong>Open Manage &gt; Licenses and add your licence file. Without one, a new install runs a 60-day evaluation.</li>
</ol>
<p class="muted">Installing on Linux, Docker or Kubernetes? The installation guide in the documentation covers each of them.</p>
</section>\n`;
}

function needCard(r) {
  const names = r.files.map((f) => f.name);
  const setup = names.some((n) => /^ooa-setup-.+\.zip$/i.test(n));
  const noJava = names.some((n) => /^ooa-customer-.+\.zip$/i.test(n));
  const java = setup && noJava
    ? 'Included in the setup package for Windows. The product without Java needs Java 21 installed.'
    : setup ? 'Included in the setup package for Windows.' : 'Java 21 installed on the computer.';
  return `<section class="card need" aria-labelledby="need">
<h2 id="need">What you need</h2>
<ul class="need-list">
<li>${icon('java')}<div><strong>Java 21</strong><span>${java}</span></div></li>
<li>${icon('db')}<div><strong>SQL Server</strong><span>A SQL Server database for a licensed install.</span></div></li>
<li>${icon('key')}<div><strong>A licence file</strong><span>Install it in Manage &gt; Licenses.</span></div></li>
<li>${icon('clock')}<div><strong>No licence yet?</strong><span>A new install runs a 60-day evaluation.</span></div></li>
</ul>
<p class="muted small">The downloads hold installation files only: no licence or configuration is inside.</p>
</section>`;
}

function helpCard(root = '') {
  return `<section class="card soft" aria-labelledby="help">
<h2 id="help">More on this site</h2>
<ul class="link-list">
<li><a href="${root}verify.html">Verify a download</a></li>
<li><a href="${root}releases/index.html">All releases and earlier versions</a></li>
</ul>
<h3>For scripts</h3>
<p class="small">Machine-readable lists: <a href="${root}releases.json">releases.json</a> and <a href="${root}latest.json">latest.json</a>.</p>
</section>`;
}

function changesCard(r) {
  const n = splitNotes(r.notes);
  const body = n.changes.trim() ? notesHtml(n.changes, { level: 3 }) : '<p class="muted">No notes were given for this release.</p>';
  return `<section class="card notes" aria-labelledby="changed">
<div class="section-head"><h2 id="changed">What changed in ${esc(versionOf(r))}</h2><a href="${href(r.page)}">Release page on GitHub</a></div>
${body}${n.built ? `<p class="muted small">${inline(n.built)}</p>` : ''}
</section>`;
}

const PRODUCT_SHOTS = [
  ['studio', 'Studio', 'Build automations step by step.'],
  ['runs', 'Runs', 'See every run and how it ended.'],
  ['documents', 'Documents', 'Read invoices and other documents.'],
  ['agents', 'Agents', 'Keep your automations in one place.'],
  ['templates-store', 'Templates', 'Start from a ready-made template.'],
];

function productShots(shots) {
  const have = PRODUCT_SHOTS.filter(([id]) => shots.has(id)).slice(0, 3);
  if (!have.length) return '';
  return `<section class="section" aria-labelledby="inside"><h2 id="inside">Inside the product</h2><div class="cols-3">
${have.map(([id, t, d]) => `<div class="item-card"><div class="thumb"><img src="brand/shots/${id}.png" width="1440" height="900" loading="lazy" alt="${esc(t)} screen, with sample data"></div>
<div class="body"><h3>${esc(t)}</h3><p class="muted">${esc(d)}</p></div></div>`).join('\n')}
</div></section>\n`;
}

export function indexPage(releases, { sample = false, shots = new Set() } = {}) {
  const general = releases.find((r) => !r.preview);
  const preview = releases.find((r) => r.preview && (!general || r.published > general.published));
  const lead = general || preview;
  let body = '';
  if (sample) body += sampleNotice;
  if (!lead) body += `<div class="empty">${icon('download')}<p>No releases are published yet.</p></div>\n`;
  if (lead) {
    body += `<section class="section first" id="files" aria-labelledby="choose">
<div class="section-head"><h2 id="choose">Choose your download</h2><span class="muted small">Click a SHA-256 value to select all of it, then copy.</span></div>
${signedNotice(lead)}${platformCards(lead)}</section>\n`;
    body += installSteps(lead);
    body += `<div class="split dl-split section"><div class="main">${changesCard(lead)}</div><div class="side">${needCard(lead)}${helpCard()}</div></div>\n`;
  }
  if (general && preview) {
    body += `<section class="section card soft preview" aria-labelledby="preview">
<div class="section-head"><h2 id="preview">Sandbox preview: ${esc(preview.name)}</h2><span class="badge warn">Preview</span></div>
<p>For testing on a sandbox One CommandCenter about three weeks before the general release. Released ${time(preview.published)}.</p>
${signedNotice(preview)}${fileTable(preview)}</section>\n`;
  }
  body += productShots(shots);
  const earlier = releases.filter((r) => r !== lead && r !== (general && preview ? preview : null)).slice(0, 3);
  if (earlier.length) {
    body += `<section class="section" aria-labelledby="earlier">
<div class="section-head"><h2 id="earlier">Earlier versions</h2><a class="btn secondary" href="releases/index.html">All releases</a></div>
<div class="cols-3">${earlier.map((r) => `<a class="tile" href="releases/${esc(releaseSlug(r.tag))}/">${icon('list')}<span><strong>${esc(r.name)}</strong><span class="desc">${time(r.published)}${r.preview ? ' · preview' : ''}</span></span></a>`).join('\n')}</div>
</section>\n`;
  }
  const title = lead ? `Download ONEOFFICEAUTOMATION ${versionOf(lead)} · ${SITE.title}` : SITE.title;
  return shell({ title, current: 'home', hero: homeHero(lead, shots), body });
}

// ---- All releases: the page kit's list (look A), one row per file ----

/** The folder of a release's own page under /releases/: its tag, anything but letters, digits, dot, dash and underscore
 *  made a dash (so a tag can never climb out of the folder). */
export function releaseSlug(tag) {
  return String(tag).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '') || 'release';
}
export const releaseHref = (r) => `/releases/${releaseSlug(r.tag)}/`;

/** "0.3" from "0.3.0": the version line a release belongs to (the whole version when it is not numbered that way). */
export function versionLine(r) {
  const m = /^(\d+)\.(\d+)/.exec(versionOf(r));
  return m ? `${m[1]}.${m[2]}` : versionOf(r);
}
const lineLabel = (l) => (/^\d+\.\d+$/.test(l) ? `${l}.x` : l);
const CHANNELS = [{ value: 'general', label: 'General release' }, { value: 'preview', label: 'Sandbox preview' }];
const PLATFORM_TITLE = Object.fromEntries(PLATFORMS.map((p) => [p.id, p.title]));
const productOrder = (a, b) => (a === PRODUCT ? -1 : b === PRODUCT ? 1 : a.localeCompare(b));
const byLine = (a, b) => b.localeCompare(a, 'en', { numeric: true });
const LIST_BASE = '/releases/';
const SEARCH_IN = ['name', 'tag', 'version', 'fileName', 'label', 'product'];

/** One row per file of every release: newest release first, each release's files in the order of the download cards. */
export function fileRows(releases) {
  const order = PLATFORMS.map((p) => p.id);
  return releases.flatMap((r) => r.files.map((f) => ({ ...f, kind: kindOf(f.name) }))
    .sort((a, b) => order.indexOf(a.kind.platform) - order.indexOf(b.kind.platform) || a.kind.order - b.kind.order || a.name.localeCompare(b.name))
    .map((f) => ({
      release: r, file: f, name: r.name, tag: r.tag, version: versionOf(r), line: versionLine(r), channel: r.preview ? 'preview' : 'general',
      product: f.kind.product, platform: f.kind.platform, fileName: f.name, label: f.kind.label,
    })));
}

/** The list's filters, offering only the values the releases have. */
export function listFilters(rows) {
  const uniq = (key) => [...new Set(rows.map((x) => x[key]))];
  return [
    { name: 'product', label: 'Product', options: uniq('product').sort(productOrder).map((v) => ({ value: v, label: v })) },
    { name: 'channel', label: 'Channel', options: CHANNELS.filter((c) => rows.some((x) => x.channel === c.value)) },
    { name: 'line', label: 'Version', options: uniq('line').sort(byLine).map((v) => ({ value: v, label: lineLabel(v) })) },
    { name: 'platform', label: 'Platform', options: PLATFORMS.filter((p) => rows.some((x) => x.platform === p.id)).map((p) => ({ value: p.id, label: p.title })) },
  ];
}

/** The grouped list on the left: one group per product, then its version lines. Each entry is a link with its filters. */
function productGroups(rows, filters) {
  return filters[0].options.map(({ value: product }) => {
    const mine = rows.filter((x) => x.product === product);
    const lines = [...new Set(mine.map((x) => x.line))].sort(byLine);
    return {
      label: product, count: mine.length, open: true,
      items: [
        { label: 'All versions', count: mine.length, href: hrefWith(LIST_BASE, '', { product }) },
        ...lines.map((line) => ({ label: lineLabel(line), count: mine.filter((x) => x.line === line).length, href: hrefWith(LIST_BASE, '', { product, line }) })),
      ],
    };
  });
}

function fileCell(x) {
  const sha = x.file.sha256
    ? `<code class="sha-value" title="Click to select the whole value">${esc(x.file.sha256)}</code>`
    : `<span class="muted small">${x.release.signedManifest ? 'No SHA-256: not in the signed manifest' : 'No SHA-256: no valid signed manifest'}</span>`;
  return `<span class="dl-cell"><strong>${esc(x.label || x.fileName)}</strong><span class="mono">${esc(x.fileName)}</span>${sha}</span>`;
}

const COLUMNS = [
  { key: 'name', label: 'Release', width: 14, html: (x) => `<span class="dl-cell"><a href="${esc(releaseHref(x.release))}" title="${esc(x.name)}">${esc(x.tag)}</a>${x.channel === 'preview' ? '<span class="badge warn">Preview</span>' : ''}</span>` },
  { key: 'fileName', label: 'File and SHA-256', width: 32, cls: 'wrap', html: fileCell },
  { key: 'version', label: 'Version', width: 8, cls: 'mono' },
  { key: 'date', label: 'Date', width: 12, html: (x) => time(x.release.published) },
  { key: 'platform', label: 'Platform', width: 10, html: (x) => esc(PLATFORM_TITLE[x.platform] ?? x.platform) },
  { key: 'size', label: 'Size', width: 6, cls: 'num', html: (x) => size(x.file.size) },
  { key: 'download', label: 'Download', width: 10, html: (x) => `<a class="dl-get" href="${href(x.file.url)}">${svg('download')}Download<span class="sr-only"> ${esc(x.fileName)}</span></a>` },
];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * The list of releases. A static site has no server to read the address, so the page is built for the plain address
 * (newest first, page 1) and holds every row in a <template>; releases.js filters and pages those rows in the browser
 * from the address (?q=…&product=…&page=2), with the kit's own links, chips and pager. Without the script the plain
 * page still works: the first page, the list's links and each release's own page.
 */
export function allPage(releases, { sample = false } = {}) {
  const root = '../';
  const t = makeT(LANG);
  const rows = fileRows(releases);
  const filters = rows.length ? listFilters(rows) : [];
  const state = listState('', { filters });
  const common = {
    t, base: LIST_BASE, query: '', eyebrow: 'Downloads', title: 'All releases',
    intro: 'Every published release, newest first: each file with its size, SHA-256 and download link.',
    badges: [plural(releases.length, 'release', 'releases'), plural(rows.length, 'file', 'files')],
    search: { placeholder: 'Find a release or file' }, filters, state,
    groups: rows.length ? productGroups(rows, filters) : [], groupsLabel: 'Products',
    columns: COLUMNS, empty: { title: 'No releases are published yet.', hint: 'Come back soon.' },
  };
  const page = renderListPage({ ...common, result: applyList(rows, state, { searchIn: SEARCH_IN, filters }) });
  // every row, in the kit's own markup, with the values releases.js filters on
  const all = renderListPage({ ...common, result: { rows, total: rows.length, pages: 1, page: 1, from: 1, to: rows.length } });
  let i = 0;
  const tbody = rows.length ? all.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].replace(/<tr>/g, () => {
    const x = rows[i++];
    const find = SEARCH_IN.map((k) => String(x[k] ?? '')).join(' ').toLowerCase();
    return `<tr data-product="${esc(x.product)}" data-channel="${esc(x.channel)}" data-line="${esc(x.line)}" data-platform="${esc(x.platform)}" data-find="${esc(find)}">`;
  }) : '';
  const words = Object.fromEntries(['kit.showing', 'kit.removeFilter', 'kit.clearAll', 'kit.none', 'kit.noneHint', 'kit.prev', 'kit.next', 'kit.page', 'kit.rowsPerPage'].map((k) => [k, t(k)]));
  const filterData = filters.map((f) => ({ name: f.name, label: f.label, options: f.options }));
  let body = '';
  if (sample) body += '<p class="notice warn"><span><strong>Sample data</strong> signed with a test key.</span></p>\n';
  body += `<div class="dl-list" data-base="${esc(LIST_BASE)}" data-filters="${esc(JSON.stringify(filterData))}" data-words="${esc(JSON.stringify(words))}">
${page}
</div>
<template id="dl-rows"><table><tbody>${tbody}</tbody></table></template>
<p class="muted small">For scripts: <a href="${root}releases.json">releases.json</a> and <a href="${root}latest.json">latest.json</a>. To check a file, see <a href="${root}verify.html">Verify a download</a>.</p>\n`;
  return shell({ title: `All releases · ${SITE.title}`, current: 'all', body, root, scripts: ['releases.js'] });
}

// ---- One release (the page kit's detail page) ----

/** A release's own page: its fields, what changed, its files with their checksums, and the newer and older release. */
export function releasePage(r, { newer = null, older = null, sample = false } = {}) {
  const root = '../../';
  const t = makeT(LANG, WORDS);
  const n = splitNotes(r.notes);
  const main = mainFile(r.files);
  const fields = [
    ['Version', versionOf(r)],
    ['Tag', { html: `<span class="badge navy">${esc(r.tag)}</span>` }],
    ['Released', { html: time(r.published) }],
    ['Channel', r.preview ? 'Sandbox preview' : 'General release'],
    ['Checksums', { html: r.signedManifest ? '<span class="badge ok">From the signed manifest</span>' : '<span class="badge bad">None: no valid signed manifest</span>' }],
    ['Files', String(r.files.length)],
    ...(main ? [['Main file', { html: `<span class="mono">${esc(main.name)}</span>` }]] : []),
    ['Release page', { html: `<a href="${href(r.page)}">On GitHub</a>` }],
  ];
  const changes = (n.changes.trim() ? notesHtml(n.changes, { level: 3 }) : '<p class="muted">No notes were given for this release.</p>')
    + (n.built ? `<p class="muted small">${inline(n.built)}</p>` : '');
  const files = r.files.length ? `${signedNotice(r)}${platformCards(r, { root })}` : '<p class="muted">No files are attached to this release.</p>';
  const detail = renderDetail({
    t, eyebrow: r.preview ? 'Sandbox preview' : 'Release', title: r.name, summary: `Released ${longDay(r.published) || 'on a date not given'}.`,
    fields,
    sections: [{ title: 'What changed', html: `<div class="notes">${changes}</div>` }, { title: 'Files', html: files }],
    prev: newer ? { href: releaseHref(newer), label: newer.name } : null,
    next: older ? { href: releaseHref(older), label: older.name } : null,
    actions: `${main ? `<a class="btn" href="${href(main.url)}">${svg('download')}Download<span class="sr-only"> ${esc(main.name)}</span></a>` : ''}<a class="btn secondary" href="${LIST_BASE}">All releases</a>`,
  });
  return shell({ title: `${r.name} · ${SITE.title}`, current: 'all', path: LIST_BASE, body: `${sample ? sampleNotice : ''}${detail}`, root });
}

// ---- Verify ----

export function verifyPage() {
  const hero = slimHero({ crumbs: [['Verify a download']], title: 'Verify a download', root: '',
    lead: 'Every release comes with a manifest signed with the ONEOFFICEAUTOMATION vendor key. It lists each file\'s name, size and SHA-256.' });
  const body = `<div class="cols-2 verify">
<section class="card" aria-labelledby="v-installed">
<div class="dl-card-head">${icon('shield')}<h2 id="v-installed">With ONEOFFICEAUTOMATION already installed</h2></div>
<p>Put the downloads and <code>ooa-VERSION.manifest.json</code> in one folder, then run:</p>
<pre><code>ooa release verify ooa-VERSION.manifest.json --dir C:\\downloads</code></pre>
<ul class="need-list compact">
<li><span class="badge ok">PASS</span><span>The file matches the signed manifest.</span></li>
<li><span class="badge bad">FAIL</span><span>The file was changed: do not install it.</span></li>
</ul>
<p class="muted small">A changed manifest is refused as a whole.</p>
</section>
<section class="card" aria-labelledby="v-fresh">
<div class="dl-card-head">${icon('code')}<h2 id="v-fresh">Without an earlier install</h2></div>
<p>Work out the file's SHA-256 and compare it with the value on this site:</p>
<h3>Windows</h3>
<pre><code>certutil -hashfile ooa-setup-VERSION.zip SHA256</code></pre>
<h3>Linux</h3>
<pre><code>sha256sum ooa-setup-VERSION.zip</code></pre>
<p class="muted small">The two values must be the same, letter for letter.</p>
</section>
</div>
<p class="notice"><span>The Windows MSI is built separately and is not in the signed manifest. Where a checked download matters, install from the setup package.</span></p>
<p><a class="btn" href="index.html">Back to downloads</a></p>`;
  return shell({ title: `Verify a download · ${SITE.title}`, current: 'verify', hero, body });
}

// ---- 404 ----

export function notFoundPage() {
  const root = '/';
  const hero = slimHero({ crumbs: [['Page not found']], title: 'Page not found', root,
    lead: 'This address is not on the downloads site. It may have moved, or the link may be wrong.' });
  const tiles = [
    ['download', 'Downloads', 'The latest release and its files.', `${root}index.html`],
    ['list', 'All releases', 'Every version, newest first.', `${root}releases/index.html`],
    ['shield', 'Verify a download', 'Check a file against the signed manifest.', `${root}verify.html`],
  ];
  const body = `<div class="cols-2">${tiles.map(([i, t, d, u]) => `<a class="tile" href="${u}">${icon(i)}<span><strong>${t}</strong><span class="desc">${d}</span></span></a>`).join('\n')}</div>`;
  return shell({ title: `Not found · ${SITE.title}`, current: null, hero, body, root });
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
