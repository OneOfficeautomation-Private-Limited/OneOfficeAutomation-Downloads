// A release's files: the download cards (one per kind of system), a compact table, and the notices about checksums.
// A SHA-256 value is a code box that selects whole on one click (CSS user-select).
import { byPlatform, kindOf, mainFile } from '../data/kinds.mjs';
import { esc, href, icon, size, svg } from '../lib/html.mjs';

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

export function platformCards(r, { root = '' } = {}) {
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
export function fileTable(r) {
  const rows = r.files.map((f) => ({ ...f, kind: kindOf(f.name) }));
  if (!rows.length) return '<p class="muted">No files are attached to this release.</p>\n';
  const order = ['windows', 'anyos', 'containers', 'addons', 'docs', 'check', 'other'];
  rows.sort((a, b) => order.indexOf(a.kind.platform) - order.indexOf(b.kind.platform) || a.kind.order - b.kind.order || a.name.localeCompare(b.name));
  return `<div class="scroll"><table class="files"><thead><tr><th scope="col">File</th><th scope="col">What it is</th><th scope="col" class="num">Size</th><th scope="col">SHA-256</th></tr></thead><tbody>
${rows.map((f) => `<tr><td><a href="${href(f.url)}">${esc(f.name)}</a></td><td>${esc(f.kind.label || '–')}</td><td class="num">${size(f.size)}</td>`
    + `<td>${f.sha256 ? `<code class="sha-value">${esc(f.sha256)}</code>` : '<span class="muted">Not in a signed manifest</span>'}</td></tr>`).join('\n')}
</tbody></table></div>\n`;
}

export const signedNotice = (r) => (r.signedManifest
  ? '<p class="notice ok">Checksums below come from this release\'s signed manifest.</p>\n'
  : '<p class="notice warn"><span><strong>No valid signed manifest for this release:</strong> no checksums are shown.</span></p>\n');

export const sampleNotice = '<p class="notice warn"><span><strong>Sample data:</strong> this page was built from made-up releases signed with a test key, for checking the layout.</span></p>\n';
