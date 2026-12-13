// The 404 page.
import { icon } from '../lib/html.mjs';
import { shell, SITE, slimHero } from '../components/shell.mjs';

export function notFoundPage({ history = true } = {}) {
  const root = '/';
  const hero = slimHero({ crumbs: [['Page not found']], title: 'Page not found', root,
    lead: 'This address is not on the downloads site. It may have moved, or the link may be wrong.' });
  const tiles = [
    ['download', 'Downloads', 'The latest release and its files.', `${root}index.html`],
    ...(history ? [['list', 'All releases', 'Every version, newest first.', `${root}releases/index.html`]] : []),
    ['shield', 'Verify a download', 'Check a file against the signed manifest.', `${root}verify.html`],
  ];
  const body = `<div class="cols-2">${tiles.map(([i, t, d, u]) => `<a class="tile" href="${u}">${icon(i)}<span><strong>${t}</strong><span class="desc">${d}</span></span></a>`).join('\n')}</div>`;
  return shell({ title: `Not found · ${SITE.title}`, current: null, hero, body, root, history });
}
