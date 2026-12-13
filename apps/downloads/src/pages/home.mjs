// The home page: the latest release (hero, release documents, downloads, what's new and the install steps), then,
// with history on (after 1.0), the preview channel and earlier versions; the product pictures when they are there.
import { mainFile } from '../data/kinds.mjs';
import { releaseHref, versionOf } from '../data/model.mjs';
import { esc, href, icon, size, svg, time } from '../lib/html.mjs';
import { documentCards, downloadsTable, notesAndInstall, releaseHero, sampleNotice } from '../components/release-view.mjs';
import { shell, SITE } from '../components/shell.mjs';

/** Product pictures that may sit in packages/brand/brand/shots/ (1440 x 900 PNG). Each is shown only when it is there. */
export const SHOTS = ['console-overview', 'agents', 'studio', 'templates-store', 'runs', 'documents'];

const PRODUCT_SHOTS = [
  ['console-overview', 'Console', 'Everything at a glance.'],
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

const docLinks = (r) => (r.documents || []).filter((d) => d.id !== 'upgrade').map((d) => {
  const f = d.formats.find((x) => x.fmt === 'pdf') || d.formats[0];
  return `<a href="${esc(f.href)}">${esc({ notes: 'Notes', install: 'Install', deck: 'Deck' }[d.id] || d.title)}</a>`;
}).join(' · ');

/** The preview channel: one line, with history on only. */
function previewRow(p) {
  return `<section class="section" aria-labelledby="preview"><h2 id="preview">Preview channel</h2>
<div class="card preview-row"><span class="badge warn">Preview</span><strong>${esc(versionOf(p))} preview</strong>
<span class="muted">Released ${time(p.published)} · for sandbox installations, about three weeks before the general release</span>
<a class="btn small secondary" href="${releaseHref(p)}">Open release</a></div></section>\n`;
}

/** Earlier versions: a short table, with history on only. */
function earlierTable(list) {
  return `<section class="section" aria-labelledby="earlier">
<div class="section-head"><h2 id="earlier">Earlier versions</h2><a class="btn secondary" href="releases/index.html">All releases</a></div>
<div class="dl-box"><table class="dl-table"><thead><tr><th scope="col">Version</th><th scope="col">Released</th><th scope="col">Channel</th><th scope="col">Documents</th><th scope="col">Main file</th><th scope="col"><span class="sr-only">Download</span></th></tr></thead><tbody>
${list.map((r) => {
    const main = mainFile(r.files);
    return `<tr><td data-label="Version"><a href="${releaseHref(r)}">${esc(versionOf(r))}</a></td><td data-label="Released">${time(r.published)}</td><td data-label="Channel">${r.preview ? 'Preview' : 'General'}</td>
<td data-label="Documents">${docLinks(r) || '–'}</td><td data-label="Main file"><span class="mono">${main ? `${esc(main.name)} · ${size(main.size)}` : '–'}</span></td>
<td class="get">${main ? `<a class="btn small secondary" href="${href(main.url)}">${svg('download')}Download<span class="sr-only"> ${esc(main.name)}</span></a>` : ''}</td></tr>`;
  }).join('\n')}
</tbody></table></div></section>\n`;
}

/** The "for scripts" line at the end of the page. */
const forScripts = (root = '') => `<p class="muted small for-scripts">For scripts: <a href="${root}releases.json">releases.json</a>, <a href="${root}latest.json">latest.json</a> and the <a href="${root}releases.xml">release feed</a> (Atom).</p>\n`;

export function indexPage(releases, { sample = false, shots = new Set(), history = true } = {}) {
  const general = releases.find((r) => !r.preview);
  const preview = history ? releases.find((r) => r.preview && (!general || r.published > general.published)) : null;
  const lead = general || (history ? preview : null);
  let body = sample ? sampleNotice : '';
  let hero;
  if (!lead) {
    hero = `<section class="hero dl-hero"><div class="wrap"><div class="hero-text"><p class="eyebrow">Downloads</p><h1>Downloads</h1>
<p class="lead">No releases are published yet. Come back soon.</p></div></div></section>`;
    body += `<div class="empty">${icon('download')}<p>No releases are published yet.</p></div>\n`;
  } else {
    hero = releaseHero(lead, { eyebrow: lead.preview ? 'Sandbox preview' : 'Latest release' });
    body += documentCards(lead) + downloadsTable(lead) + notesAndInstall(lead);
    if (general && preview) body += previewRow(preview);
  }
  body += productShots(shots);
  const earlier = releases.filter((r) => r !== lead && r !== preview).slice(0, 3);
  if (history && earlier.length) body += earlierTable(earlier);
  body += forScripts();
  const title = lead ? `Download ONEOFFICEAUTOMATION ${versionOf(lead)} · ${SITE.title}` : SITE.title;
  return shell({ title, current: 'home', hero, body, history, scripts: ['dl.js'] });
}
