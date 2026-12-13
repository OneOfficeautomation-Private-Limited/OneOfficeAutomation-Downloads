// One release's own page (the page kit's detail page).
import { mainFile } from '../data/kinds.mjs';
import { releaseHref, versionOf } from '../data/model.mjs';
import { esc, href, longDay, svg, time } from '../lib/html.mjs';
import { inline, notesHtml, splitNotes } from '../lib/notes.mjs';
import { renderDetail } from '../../../../packages/portal-frame/kit.mjs';
import { makeT } from '../../../../packages/portal-frame/text.mjs';
import { platformCards, sampleNotice, signedNotice } from '../components/files.mjs';
import { LANG, shell, SITE, WORDS } from '../components/shell.mjs';
import { LIST_BASE } from './releases.mjs';

/** A release's own page: its fields, what changed, its files with their checksums, and the newer and older release. */
export function releasePage(r, { newer = null, older = null, sample = false, history = true } = {}) {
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
    actions: `${main ? `<a class="btn" href="${href(main.url)}">${svg('download')}Download<span class="sr-only"> ${esc(main.name)}</span></a>` : ''}${history ? `<a class="btn secondary" href="${LIST_BASE}">All releases</a>` : ''}`,
  });
  return shell({ title: `${r.name} · ${SITE.title}`, current: history ? 'all' : 'home', path: history ? LIST_BASE : undefined, body: `${sample ? sampleNotice : ''}${detail}`, root, history });
}
