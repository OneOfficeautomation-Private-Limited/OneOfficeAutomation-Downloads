// The releases as one table: a row per version with its release date, its main installation file (small Download
// button, SHA-256 with Copy, the other files folded under "+N more files") and its four release documents as
// PDF / DOC / PPT buttons. On a phone each row becomes a card. Works without scripts; static/dl.js adds the Copy
// buttons, the file for the visitor's system on the latest row, and download counts for admins.
import { byPlatform, mainFile } from '../data/kinds.mjs';
import { releaseHref, versionOf } from '../data/model.mjs';
import { DOCUMENTS } from '../data/documents.mjs';
import { esc, fileHref, href, size, svg, time } from '../lib/html.mjs';
import { ruleFor, ruleLabel } from '../data/rules.mjs';

/** A link that is a site path (/documents/…) or an https address; anything else becomes '#'. */
const link = (u) => (typeof u === 'string' && /^\/[A-Za-z0-9._~/-]*$/.test(u) ? esc(u) : href(u));

/** The short mark on a document button, by format. */
const MARK = { pdf: ['PDF', 'pdf'], docx: ['DOC', 'doc'], pptx: ['PPT', 'ppt'] };

/** Who may download it (the signed manifest's rule), as a small tag. */
const ruleTag = (f) => `<span class="rt-rule" title="Who may download this file">${esc(ruleLabel(ruleFor(f)))}</span>`;

/** The file's name and size on one line, what it is for and who may download it under it. */
const fileText = (f, id = '') => `<span class="mono"${id ? ` id="${id}"` : ''}>${esc(f.name)} · ${size(f.size)}</span>${f.kind.for ? `<span class="rt-for">${esc(f.kind.for)}</span>` : ''}${ruleTag(f)}`;

function sha(f, signed) {
  if (!f.sha256) return `<span class="rt-nosha">${signed ? 'Not in the signed manifest' : 'No checksum: no signed manifest'}</span>`;
  return `<span class="rt-sha">SHA-256 <code class="sha-value" title="${esc(f.sha256)}">${esc(f.sha256)}</code><button type="button" class="copy" data-copy="${esc(f.sha256)}" hidden>Copy<span class="sr-only"> the SHA-256 of ${esc(f.name)}</span></button></span>`;
}

function getButton(f, { primary, id = '', alt = null }) {
  const altAttrs = alt ? ` data-alt-href="${fileHref(alt)}" data-alt-label="Download" data-alt-file="${esc(alt.name)} · ${size(alt.size)}" data-alt-rule="${esc(ruleFor(alt))}"` : '';
  return `<a class="btn small${primary ? '' : ' secondary'} rt-get"${id ? ` id="${id}"` : ''} href="${fileHref(f)}"${altAttrs} data-rule="${esc(ruleFor(f))}">${svg('download')}<span class="dl-label">Download</span><span class="sr-only"> ${esc(f.name)}</span></a>`;
}

/** One file inside "+N more files". */
const moreFile = (f, signed) => `<li><span class="rt-file-text">${fileText(f)}${sha(f, signed)}<span class="dl-count" data-count="${esc(f.name)}" hidden></span></span>${getButton(f, { primary: false })}</li>`;

/** The installation-file cell: the main file, its checksum, the other files folded. */
function installCell(r, latest) {
  const main = mainFile(r.files);
  const cards = byPlatform(r.files).filter((c) => c.platform.id !== 'reldocs');
  const all = cards.flatMap((c) => c.files);
  if (!all.length) return '<span class="muted small">No files are attached to this release.</span>';
  const first = main || all[0];
  const rest = all.filter((f) => f.name !== first.name);
  // the latest row's button offers the file for other systems on a computer that is not Windows (dl.js)
  const alt = latest && first.kind.platform === 'windows'
    ? cards.filter((c) => ['anyos', 'containers'].includes(c.platform.id)).flatMap((c) => c.files)[0] || null : null;
  const more = rest.length ? `<details class="rt-more"><summary>+${rest.length} more file${rest.length === 1 ? '' : 's'}</summary><ul>${rest.map((f) => moreFile(f, r.signedManifest)).join('')}</ul></details>` : '';
  return `<div class="rt-install"><div class="rt-file-text">${fileText(first, latest ? 'main-file' : '')}${sha(first, r.signedManifest)}<span class="dl-count" data-count="${esc(first.name)}" hidden></span></div>${getButton(first, { primary: latest, id: latest ? 'main-download' : '', alt })}</div>${more}`;
}

/** A document cell: a button per format, or a dash. */
function docCell(r, doc) {
  const d = (r.documents || []).find((x) => x.id === doc.id);
  if (!d || !d.formats.length) return `<td class="rt-doc" data-label="${esc(doc.title)}"><span class="muted">–</span></td>`;
  return `<td class="rt-doc" data-label="${esc(doc.title)}"><span class="rt-docs">${d.formats.map((f) => {
    const [mark, cls] = MARK[f.fmt] || ['DOC', 'doc'];
    return `<a class="rt-chip ${cls}" href="${link(f.href)}" title="${esc(`${d.title}, ${f.label}${f.size ? `, ${size(f.size)}` : ''}`)}"><span aria-hidden="true">${mark}</span><span class="sr-only">${esc(`${d.title} ${versionOf(r)}, ${f.label}`)}</span></a>`;
  }).join('')}</span></td>`;
}

function row(r, { latest, linkVersion }) {
  const v = esc(versionOf(r));
  return `<tr${latest ? ' class="rt-latest"' : ''}>
<th scope="row" class="rt-ver" data-label="Version"><span class="rt-vnum">${linkVersion ? `<a href="${releaseHref(r)}">${v}</a>` : v}</span>${latest ? '<span class="badge ok">Latest</span>' : ''}${r.preview ? '<span class="badge warn">Preview</span>' : ''}</th>
<td class="rt-date" data-label="Release date">${time(r.published)}</td>
<td class="rt-inst" data-label="Product installation file">${installCell(r, latest)}</td>
${DOCUMENTS.map((doc) => docCell(r, doc)).join('\n')}
</tr>`;
}

/** The table of releases. `latest` is the release marked Latest; `linkVersion` links each version to its own page. */
export function releaseTable(releases, { latest = null, linkVersion = false } = {}) {
  if (!releases.length) return '<p class="muted">No releases are published yet.</p>\n';
  return `<div class="rt-box"><table class="rt">
<thead><tr><th scope="col" class="rt-ver">Version</th><th scope="col">Release date</th><th scope="col">Product installation file</th>${DOCUMENTS.map((d) => `<th scope="col" class="rt-doc">${esc(d.title)}</th>`).join('')}</tr></thead>
<tbody>
${releases.map((r) => row(r, { latest: r === latest, linkVersion })).join('\n')}
</tbody></table></div>\n`;
}

/** The slim navy header of the home and release pages. */
export function pageHeader({ eyebrow = 'Downloads', title, lead }) {
  return `<section class="hero rt-hero"><div class="wrap"><div class="hero-text">
<p class="eyebrow">${esc(eyebrow)}</p>
<h1>${esc(title)}</h1>
${lead ? `<p class="lead">${lead}</p>` : ''}
</div></div></section>`;
}

export const sampleNotice = '<p class="notice warn"><span><strong>Sample data:</strong> this page was built from made-up releases signed with a test key, for checking the layout.</span></p>\n';
