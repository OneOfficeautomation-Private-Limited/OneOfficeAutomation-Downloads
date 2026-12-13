// One release's own page, in the same design as the home page: hero, documents, downloads, what's new and install.
// With history on (after 1.0) it links the newer and the older release and the list of all releases.
import { releaseHref } from '../data/model.mjs';
import { esc } from '../lib/html.mjs';
import { documentCards, downloadsTable, notesAndInstall, releaseHero, sampleNotice } from '../components/release-view.mjs';
import { shell, SITE } from '../components/shell.mjs';
import { LIST_BASE } from './releases.mjs';

export function releasePage(r, { newer = null, older = null, sample = false, history = true } = {}) {
  const root = '../../';
  const nav = history && (newer || older)
    ? `<nav class="prevnext" aria-label="Other releases">${newer ? `<a href="${releaseHref(newer)}"><span>Newer release</span>${esc(newer.name)}</a>` : '<span></span>'}${older ? `<a class="older" href="${releaseHref(older)}"><span>Older release</span>${esc(older.name)}</a>` : ''}</nav>\n`
    : '';
  const body = `${sample ? sampleNotice : ''}${documentCards(r)}${downloadsTable(r, { root })}${notesAndInstall(r, { root })}${nav}`
    + `${history ? `<p><a class="btn secondary" href="${LIST_BASE}">All releases</a></p>\n` : ''}`;
  const hero = releaseHero(r, { eyebrow: r.preview ? 'Sandbox preview' : 'Release' });
  return shell({ title: `${r.name} · ${SITE.title}`, current: history ? 'all' : 'home', path: history ? LIST_BASE : undefined, hero, body, root, history, scripts: ['dl.js'] });
}
