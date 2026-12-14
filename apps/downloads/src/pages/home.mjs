// The home page: a slim header naming the latest version, then the releases as one table (until 1.0 only the latest
// general release; with history on, every release). The product pictures follow when they are there.
import { versionOf } from '../data/model.mjs';
import { esc, time } from '../lib/html.mjs';
import { pageHeader, releaseTable, sampleNotice } from '../components/release-table.mjs';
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

/** The sign-up for release e-mails: a plain form post to the licences portal, which sends a confirmation e-mail first.
 *  The `website` field is a trap for bots: people never see it. */
export function releaseMailForm(licenses = SITE.licenses) {
  return `<section class="section" aria-labelledby="release-mail"><h2 id="release-mail">E-mail me about new releases</h2>
<form class="signup" method="post" action="${esc(licenses)}/api/releases/subscribe"><label for="rm-email">E-mail address</label>
<div class="signup-row"><input id="rm-email" type="email" name="email" required maxlength="254" autocomplete="email"><button class="btn" type="submit">Sign up</button></div>
<span class="sr-only" aria-hidden="true"><label for="rm-website">Leave this empty</label><input id="rm-website" type="text" name="website" tabindex="-1" autocomplete="off"></span></form>
<p class="muted small">One e-mail per new release, after you confirm your address. Every e-mail has a link to stop them.</p></section>\n`;
}

export function indexPage(releases, { sample = false, shots = new Set(), history = true } = {}) {
  const shown = history ? releases : releases.filter((r) => !r.preview);
  const latest = shown.find((r) => !r.preview) || null;
  const lead = latest
    ? `Installation files and release documents${history ? ' for every version' : ''}. Latest: <strong>${esc(versionOf(latest))}</strong>, released ${time(latest.published)}.`
    : 'No releases are published yet. Come back soon.';
  const hero = pageHeader({ title: 'ONEOFFICEAUTOMATION downloads', lead });
  const body = `${sample ? sampleNotice : ''}<section class="section first" aria-labelledby="releases">
<div class="section-head"><h2 id="releases">${history ? 'Releases' : 'Latest release'}</h2><span class="small"><a href="verify.html">Verify a download</a> · <a href="releases.xml">Release feed</a></span></div>
${releaseTable(shown, { latest, linkVersion: history })}</section>
${releaseMailForm()}${productShots(shots)}<p class="muted small for-scripts">For scripts: <a href="releases.json">releases.json</a>, <a href="latest.json">latest.json</a> and the <a href="releases.xml">release feed</a> (Atom).</p>\n`;
  const title = latest ? `Download ONEOFFICEAUTOMATION ${versionOf(latest)} · ${SITE.title}` : SITE.title;
  return shell({ title, current: 'home', hero, body, history, scripts: ['dl.js'] });
}
