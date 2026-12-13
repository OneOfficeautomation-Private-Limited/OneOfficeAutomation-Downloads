// releases.xml: an Atom feed of the releases shown, for feed readers. Built from the release dates only (no build
// time), so it changes only when a release does and never causes a redeploy on its own.
import { esc } from '../lib/html.mjs';
import { releaseHref, versionOf } from '../data/model.mjs';
import { plain, splitNotes } from '../lib/notes.mjs';

export const ORIGIN = 'https://downloads.oneofficeautomation.com';

export function atomFeed(releases) {
  const updated = releases.map((r) => r.published).filter(Boolean).sort().pop() || '2026-01-01T00:00:00Z';
  const entry = (r) => {
    const url = `${ORIGIN}${releaseHref(r)}`;
    const summary = plain(splitNotes(r.notes).changes).replace(/\s+/g, ' ').trim().slice(0, 600);
    return `<entry>
<id>${esc(url)}</id>
<title>${esc(`ONEOFFICEAUTOMATION ${versionOf(r)}${r.preview ? ' (sandbox preview)' : ''}`)}</title>
<link rel="alternate" type="text/html" href="${esc(url)}"/>
<updated>${esc(r.published || updated)}</updated>
<published>${esc(r.published || updated)}</published>
<summary>${esc(summary || 'A new release.')}</summary>
</entry>`;
  };
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
<id>${ORIGIN}/</id>
<title>ONEOFFICEAUTOMATION releases</title>
<link rel="self" type="application/atom+xml" href="${ORIGIN}/releases.xml"/>
<link rel="alternate" type="text/html" href="${ORIGIN}/"/>
<updated>${esc(updated)}</updated>
<author><name>ONEOFFICEAUTOMATION</name></author>
${releases.map(entry).join('\n')}
</feed>
`;
}
