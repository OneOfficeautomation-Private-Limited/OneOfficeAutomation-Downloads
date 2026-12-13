// One release's own page: the same table with this release's row, and with history on (after 1.0) its newer and
// older release and the list of all releases.
import { releaseHref, versionOf } from '../data/model.mjs';
import { esc, href, time } from '../lib/html.mjs';
import { pageHeader, releaseTable, sampleNotice } from '../components/release-table.mjs';
import { shell, SITE } from '../components/shell.mjs';
import { LIST_BASE } from './releases.mjs';

export function releasePage(r, { newer = null, older = null, sample = false, history = true } = {}) {
  const root = '../../';
  const nav = history && (newer || older)
    ? `<nav class="prevnext" aria-label="Other releases">${newer ? `<a href="${releaseHref(newer)}"><span>Newer release</span>${esc(newer.name)}</a>` : '<span></span>'}${older ? `<a class="older" href="${releaseHref(older)}"><span>Older release</span>${esc(older.name)}</a>` : ''}</nav>\n`
    : '';
  const hero = pageHeader({ eyebrow: r.preview ? 'Sandbox preview' : 'Release', title: `ONEOFFICEAUTOMATION ${versionOf(r)}`,
    lead: `Released ${time(r.published)}. <a href="${href(r.page)}">Release page on GitHub</a>` });
  const body = `${sample ? sampleNotice : ''}<section class="section first" aria-label="Files and documents">
<div class="section-head"><span></span><span class="small"><a href="${root}verify.html">Verify a download</a></span></div>
${releaseTable([r], { latest: !r.preview && (!newer || newer.preview) ? r : null })}</section>
${nav}${history ? `<p><a class="btn secondary" href="${LIST_BASE}">All releases</a></p>\n` : `<p><a class="btn secondary" href="${root}index.html">Back to downloads</a></p>\n`}`;
  return shell({ title: `${r.name} · ${SITE.title}`, current: history ? 'all' : 'home', path: history ? LIST_BASE : undefined, hero, body, root, history, scripts: ['dl.js'] });
}
