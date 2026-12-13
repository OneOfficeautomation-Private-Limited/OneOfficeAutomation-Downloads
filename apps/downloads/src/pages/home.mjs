// The home page: the latest release with its download, the files, install steps, notes, the preview and earlier versions.
import { byPlatform, kindOf, mainFile } from '../data/kinds.mjs';
import { releaseSlug, versionOf } from '../data/model.mjs';
import { esc, href, icon, size, svg, time } from '../lib/html.mjs';
import { inline, notesHtml, splitNotes } from '../lib/notes.mjs';
import { fileTable, platformCards, sampleNotice, signedNotice } from '../components/files.mjs';
import { shell, SITE } from '../components/shell.mjs';

/** Product pictures that may sit in packages/brand/brand/shots/ (1440 x 900 PNG). Each is shown only when it is there. */
export const SHOTS = ['console-overview', 'agents', 'studio', 'templates-store', 'runs', 'documents'];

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

function homeHero(r, shots, history) {
  if (!r) {
    return `<section class="hero"><div class="wrap"><div class="hero-text"><p class="eyebrow">Downloads</p><h1>Downloads</h1>
<p class="lead">No releases are published yet. Come back soon.</p></div></div></section>`;
  }
  const main = mainFile(r.files);
  const v = versionOf(r);
  const actions = `<div class="hero-actions">${main ? `<a class="btn big" href="${href(main.url)}">${svg('download')}Download<span class="sr-only"> ${esc(main.name)}</span></a>` : '<a class="btn big" href="#files">See the files</a>'}
${history ? '<a class="btn big secondary" href="releases/index.html">All releases</a>' : ''}</div>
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

function helpCard(root = '', history = true) {
  return `<section class="card soft" aria-labelledby="help">
<h2 id="help">More on this site</h2>
<ul class="link-list">
<li><a href="${root}verify.html">Verify a download</a></li>
${history ? `<li><a href="${root}releases/index.html">All releases and earlier versions</a></li>` : ''}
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

export function indexPage(releases, { sample = false, shots = new Set(), history = true } = {}) {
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
    body += `<div class="split dl-split section"><div class="main">${changesCard(lead)}</div><div class="side">${needCard(lead)}${helpCard('', history)}</div></div>\n`;
  }
  if (general && preview) {
    body += `<section class="section card soft preview" aria-labelledby="preview">
<div class="section-head"><h2 id="preview">Sandbox preview: ${esc(preview.name)}</h2><span class="badge warn">Preview</span></div>
<p>For testing on a sandbox One CommandCenter about three weeks before the general release. Released ${time(preview.published)}.</p>
${signedNotice(preview)}${fileTable(preview)}</section>\n`;
  }
  body += productShots(shots);
  const earlier = releases.filter((r) => r !== lead && r !== (general && preview ? preview : null)).slice(0, 3);
  if (history && earlier.length) {
    body += `<section class="section" aria-labelledby="earlier">
<div class="section-head"><h2 id="earlier">Earlier versions</h2><a class="btn secondary" href="releases/index.html">All releases</a></div>
<div class="cols-3">${earlier.map((r) => `<a class="tile" href="releases/${esc(releaseSlug(r.tag))}/">${icon('list')}<span><strong>${esc(r.name)}</strong><span class="desc">${time(r.published)}${r.preview ? ' · preview' : ''}</span></span></a>`).join('\n')}</div>
</section>\n`;
  }
  const title = lead ? `Download ONEOFFICEAUTOMATION ${versionOf(lead)} · ${SITE.title}` : SITE.title;
  return shell({ title, current: 'home', hero: homeHero(lead, shots, history), body, history });
}
