// One release on screen, the same on the home page and on the release's own page: the hero with its facts and the
// release documents, the four document cards, the downloads table (SHA-256 with a Copy button), what's new and the
// install steps side by side. Everything works without scripts; static/dl.js adds the Copy buttons, the download
// suggested for the visitor's system and, for admins, the download counts.
import { byPlatform, kindOf, mainFile } from '../data/kinds.mjs';
import { versionOf } from '../data/model.mjs';
import { esc, href, size, svg, time } from '../lib/html.mjs';
import { inline, notesHtml, noteSections, splitNotes } from '../lib/notes.mjs';

/** Files a visitor installs: every file but the check files and the team's own release documents (those are cards). */
const TABLE_OUT = new Set(['check', 'reldocs']);

/** A link that is a site path (/documents/…) or an https address; anything else becomes '#'. */
const link = (u) => (typeof u === 'string' && /^\/[A-Za-z0-9._~/-]*$/.test(u) ? esc(u) : href(u));

const channel = (r) => (r.preview ? '<span class="badge warn">Sandbox preview</span>' : '<span class="badge ok">General release</span>');
const checksums = (r) => (r.signedManifest ? `<span class="badge ok">Signed manifest ${svg('check')}</span>` : '<span class="badge bad">None: no valid signed manifest</span>');

/** The file for other systems: the first installable file not for Windows, when the main one is for Windows. */
function altFile(r, main) {
  if (!main || main.kind.platform !== 'windows') return null;
  return byPlatform(r.files).filter((c) => ['anyos', 'containers'].includes(c.platform.id)).flatMap((c) => c.files)[0] || null;
}

const fileLine = (f) => `${esc(f.name)} · ${size(f.size)}${f.kind.for ? ` · ${esc(f.kind.for)}` : ''}`;

/** The hero: version, facts, the main download (dl.js offers the file for the visitor's system) and the documents. */
export function releaseHero(r, { eyebrow = 'Latest release', downloadsHref = '#downloads' } = {}) {
  const main = mainFile(r.files);
  const alt = altFile(r, main);
  const v = versionOf(r);
  const forWho = main?.kind.platform === 'windows' ? ' for Windows' : '';
  const button = main
    ? `<a class="btn big light" id="main-download" href="${href(main.url)}"${alt ? ` data-alt-href="${href(alt.url)}" data-alt-label="Download for ${esc(alt.kind.platform === 'anyos' ? 'Linux or any OS' : 'containers')}" data-alt-file="${fileLine(alt)}"` : ''}>${svg('download')}<span class="dl-label">Download${forWho}</span><span class="sr-only"> ${esc(main.name)}</span></a>`
    : `<a class="btn big light" href="${downloadsHref}">See the files</a>`;
  return `<section class="hero dl-hero"><div class="wrap">
<div class="hero-text">
<p class="eyebrow">${esc(eyebrow)}</p>
<h1><span class="brand-name">ONEOFFICEAUTOMATION</span> <span class="hero-version">${esc(v)}</span></h1>
<p class="lead">Install ONEOFFICEAUTOMATION on your own computers and servers.</p>
<dl class="facts">
<div><dt>Version</dt><dd>${esc(v)}</dd></div>
<div><dt>Released</dt><dd>${time(r.published)}</dd></div>
<div><dt>Channel</dt><dd>${channel(r)}</dd></div>
<div><dt>Checksums</dt><dd>${checksums(r)}</dd></div>
</dl>
<div class="hero-actions">${button}
<a class="btn big outline-light" href="${downloadsHref}">Other systems</a></div>
${main ? `<p class="hero-file mono" id="main-file">${fileLine(main)}</p>` : ''}
</div>
${docsBox(r)}
</div></section>`;
}

/** The release documents in the hero: one line per document, a link per format. */
function docsBox(r) {
  const docs = r.documents || [];
  if (!docs.length) return '';
  return `<aside class="docs-box" aria-labelledby="docs-box">
<h2 id="docs-box">Release documents</h2>
<ul>${docs.map((d) => `<li><span>${esc(d.title)}</span><span class="docs-links">${d.formats.map((f) => `<a href="${link(f.href)}">${esc(f.label)}<span class="sr-only"> ${esc(d.title)}</span></a>`).join('')}</span></li>`).join('\n')}</ul>
<p><a href="#documents">All documents for ${esc(versionOf(r))} ›</a></p>
</aside>`;
}

const DOC_MARK = { notes: ['PDF', 'pdf'], install: ['DOC', 'doc'], deck: ['PPT', 'ppt'], upgrade: ['UPG', 'upg'] };

/** The four document cards: what each holds, its pages and size, a button per format. */
export function documentCards(r) {
  const docs = r.documents || [];
  if (!docs.length) return '';
  const meta = (d) => {
    const f = d.formats.find((x) => x.pages) || d.formats[0];
    const unit = d.id === 'deck' ? 'slide' : 'page';
    return [f.pages ? `${f.pages} ${unit}${f.pages === 1 ? '' : 's'}` : null, d.formats[0].size ? size(d.formats[0].size) : null, d.formats.some((x) => x.team) ? 'From our team' : null]
      .filter(Boolean).join(' · ');
  };
  return `<section class="section first" id="documents" aria-labelledby="docs-title">
<div class="section-head"><h2 id="docs-title">Release documents</h2><span class="muted small">Made for every release. Where our team attaches its own document to the release, that one is shown instead.</span></div>
<div class="doc-grid">
${docs.map((d) => {
    const [mark, cls] = DOC_MARK[d.id] || ['DOC', 'doc'];
    return `<section class="card doc-card" aria-labelledby="doc-${esc(d.id)}">
<div class="doc-head"><span class="doc-mark ${cls}" aria-hidden="true">${mark}</span><div><h3 id="doc-${esc(d.id)}">${esc(d.title)}</h3><p class="muted">${esc(d.desc)}</p></div></div>
<p class="doc-meta">${meta(d)}</p>
<p class="doc-get">${d.formats.map((f, i) => `<a class="btn small${i ? ' secondary' : ''}" href="${link(f.href)}">${svg('download')}${esc(f.label)}<span class="sr-only"> ${esc(d.title)}</span></a>`).join('')}</p>
</section>`;
  }).join('\n')}
</div>
</section>\n`;
}

/** A SHA-256 cell: the whole value (shortened on screen by CSS, selected whole on a click) and a Copy button for dl.js. */
function shaCell(f, signed) {
  if (!f.sha256) return `<span class="muted small">${signed ? 'Not in the signed manifest' : 'No signed manifest'}</span>`;
  return `<span class="sha-copy"><code class="sha-value" title="${esc(f.sha256)}">${esc(f.sha256)}</code><button type="button" class="copy" data-copy="${esc(f.sha256)}" hidden>Copy<span class="sr-only"> the SHA-256 of ${esc(f.name)}</span></button></span>`;
}

function fileRow(f, { main, signed }) {
  return `<tr><td data-label="File"><span class="dl-cell"><span class="dl-title"><strong>${esc(f.kind.short || f.name)}</strong>${main ? '<span class="badge ok">Recommended</span>' : ''}</span>${f.kind.short ? `<span class="mono">${esc(f.name)}</span>` : ''}<span class="dl-count" data-count="${esc(f.name)}" hidden></span></span></td>
<td data-label="For">${esc(f.kind.for)}</td><td data-label="Size" class="num">${size(f.size)}</td><td data-label="SHA-256">${shaCell(f, signed)}</td>
<td class="get"><a class="btn small${main ? '' : ' secondary'}" href="${href(f.url)}">${svg('download')}Download<span class="sr-only"> ${esc(f.name)}</span></a></td></tr>`;
}

/** The downloads table; the check files (signed manifest, bill of materials) folded under it. */
export function downloadsTable(r, { root = '' } = {}) {
  const files = r.files.map((f) => ({ ...f, kind: kindOf(f.name) }));
  const cards = byPlatform(r.files);
  const main = mainFile(r.files);
  const shown = cards.filter((c) => !TABLE_OUT.has(c.platform.id)).flatMap((c) => c.files);
  const checks = cards.filter((c) => c.platform.id === 'check').flatMap((c) => c.files);
  const head = `<div class="section-head"><h2 id="dl-title">Downloads</h2><span class="muted small">${r.signedManifest ? 'Click a SHA-256 to select it, or use Copy. ' : ''}<a href="${root}verify.html">Verify a download</a></span></div>`;
  if (!files.length) return `<section class="section" id="downloads" aria-labelledby="dl-title">${head}<p class="muted">No files are attached to this release.</p></section>\n`;
  const notice = r.signedManifest ? '' : '<p class="notice warn"><span><strong>No valid signed manifest for this release:</strong> no checksums are shown.</span></p>\n';
  const table = shown.length ? `<table class="dl-table"><thead><tr><th scope="col">File</th><th scope="col">For</th><th scope="col" class="num">Size</th><th scope="col">SHA-256</th><th scope="col"><span class="sr-only">Download</span></th></tr></thead><tbody>
${shown.map((f) => fileRow(f, { main: main && f.name === main.name, signed: r.signedManifest })).join('\n')}
</tbody></table>` : '';
  const fold = checks.length ? `<details class="checks"><summary>Check files: ${esc(checks.map((f) => f.kind.short.replace(/ \(.*\)$/, '').toLowerCase()).join(' and '))} (${checks.length})</summary>
<table class="dl-table"><tbody>${checks.map((f) => fileRow(f, { main: false, signed: r.signedManifest })).join('\n')}</tbody></table></details>` : '';
  return `<section class="section" id="downloads" aria-labelledby="dl-title">${head}
${notice}<div class="dl-box">${table}${fold}</div></section>\n`;
}

const doc = (r, id, fmt = 'pdf') => (r.documents || []).find((d) => d.id === id)?.formats.find((f) => f.fmt === fmt) || null;

/** What's new: the release text in its sections (What's new, Fixed, Known issues), or as written when it has none. */
export function whatsNewCard(r) {
  const s = noteSections(r.notes);
  const list = (items) => `<ul>${items.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>`;
  const news = [...s.highlights, ...s.whatsNew];
  let body;
  if (news.length || s.fixed.length || s.knownIssues.length) {
    body = (s.intro.length ? s.intro.map((p) => `<p>${inline(p)}</p>`).join('') : '')
      + (news.length ? list(news) : '')
      + (s.fixed.length ? `<h3>Fixed</h3>${list(s.fixed)}` : '')
      + (s.knownIssues.length ? `<h3>Known issues</h3>${list(s.knownIssues)}` : '');
  } else {
    const changes = splitNotes(r.notes).changes;
    body = changes.trim() ? notesHtml(changes, { level: 3 }) : '<p class="muted">No notes were given for this release.</p>';
  }
  const pdf = doc(r, 'notes');
  return `<section class="card notes" aria-labelledby="changed">
<h2 id="changed">What's new in ${esc(versionOf(r))}</h2>
${body}
${s.built ? `<p class="muted small">${inline(s.built)}</p>` : ''}
<p class="card-foot">${pdf ? `<a href="${link(pdf.href)}">Full release notes (PDF)</a> · ` : ''}<a href="${href(r.page)}">Release page on GitHub</a></p>
</section>`;
}

/** Install in 3 steps, what you need, and the installation guide. Facts only from the product's own install files. */
export function installCard(r, { root = '' } = {}) {
  const files = r.files.map((f) => ({ ...f, kind: kindOf(f.name) }));
  const setup = files.find((f) => /^ooa-setup-.+\.zip$/i.test(f.name));
  const noJava = files.find((f) => /^ooa-customer-.+\.zip$/i.test(f.name));
  const first = setup || noJava;
  const guide = doc(r, 'install');
  const java = setup && noJava ? 'Java 21 (included for Windows)' : setup ? 'Java 21 (included)' : 'Java 21 installed';
  const steps = first ? `<ol class="steps-list">
<li><strong>Download</strong> <a href="${href(first.url)}">${esc(first.name)}</a> (${size(first.size)}) and <a href="${root}verify.html">verify it</a>.</li>
<li><strong>Unzip and run</strong> ${setup ? '<code>Install.cmd</code>. For a silent install, follow <code>README.txt</code> in the package.' : '<code>START-OOA.cmd</code>. Java 21 must be installed first.'}</li>
<li><strong>Add your licence</strong> in Manage › Licenses. Without one, a new install runs a 60-day evaluation.</li>
</ol>` : '<p class="muted">This release has no installation package.</p>';
  return `<section class="card install" aria-labelledby="steps">
<h2 id="steps">Install in 3 steps</h2>
${steps}
<h3>What you need</h3>
<p class="muted">${java} · SQL Server for a licensed install · a licence file, or a 60-day evaluation without one.</p>
<p class="muted small">The downloads hold installation files only: no licence or configuration is inside.</p>
<p class="card-foot">${guide ? `<a href="${link(guide.href)}">Installation guide (PDF)</a> · ` : ''}Linux, Docker or Kubernetes: see the installation guide in the documentation.</p>
</section>`;
}

/** What's new and the install steps, side by side (one above the other on a phone). */
export const notesAndInstall = (r, opts) => `<div class="pair section">${whatsNewCard(r)}${installCard(r, opts)}</div>\n`;

export const sampleNotice = '<p class="notice warn"><span><strong>Sample data:</strong> this page was built from made-up releases signed with a test key, for checking the layout.</span></p>\n';
