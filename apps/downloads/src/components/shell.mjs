// The page around every page: the shared frame (packages/portal-frame: the person at the top left, one tree, More sites
// the only link to another portal), the head with versioned stylesheet links, and the slim heading of the small pages.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderFrame } from '../../../../packages/portal-frame/frame.mjs';
import { makeT } from '../../../../packages/portal-frame/text.mjs';
import { esc } from '../lib/html.mjs';

/** ?v= on the stylesheet and script links: changes when their content changes, so a new release never shows with old cached CSS. */
export const ASSET_V = (() => {
  const h = createHash('sha256');
  for (const f of ['../../../../packages/brand/brand.css', '../../../../packages/portal-frame/frame.css', '../../../../packages/portal-frame/kit.css', '../../static/downloads.css', '../../static/dl.js', '../../static/releases.js', '../../../../packages/portal-frame/frame.js']) {
    try { h.update(readFileSync(fileURLToPath(new URL(f, import.meta.url)))); } catch { /* not there: the others still count */ }
  }
  return h.digest('hex').slice(0, 10);
})();

export const SITE = {
  title: 'ONEOFFICEAUTOMATION downloads',
  home: 'https://oneofficeautomation.com/',
  // release e-mails: the sign-up form posts to the licences portal (its releasemail module)
  licenses: (process.env.LICENSES_URL || 'https://licenses.oneofficeautomation.com').replace(/\/+$/, ''),
};

/** The site's tree in the shared frame (packages/portal-frame): its own pages only, no other portal. */
export const TREE = [
  { href: '/', label: 'Home', labelKey: 'frame.home', icon: 'home' },
  { group: 'Releases', items: [{ href: '/releases/', label: 'All releases', icon: 'list' }] },
  { group: 'Check', items: [{ href: '/verify.html', label: 'Verify a download', icon: 'shield' }] },
];
/** The tree without the releases list: until 1.0 the site shows the latest release only (build option `history`). */
export const treeFor = (history) => (history ? TREE : TREE.filter((n) => n.group !== 'Releases'));
export const PATHS = { home: '/', all: '/releases/', verify: '/verify.html' };

/** The words on the pages: English only today (the language menu shows English); the frame's and kit's own words. */
export const LANG = 'en';
export const WORDS = { 'kit.prev': 'Newer release', 'kit.next': 'Older release' };

/** A page in the shared frame. The person at the top left comes from the sign-in service (/_sso/me, read by frame.js).
 *  The rail is drawn open; frame.js shows it folded or hidden when the ooa_rail cookie says so. */
export function shell({ title, description, current, path, hero = '', body, root = '', scripts = [], history = true }) {
  const content = `${hero}
<main id="main" class="wrap page of-content">
${body}
</main>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description || 'Installation files for ONEOFFICEAUTOMATION with SHA-256 checksums from each release\'s signed manifest.')}">
<link rel="icon" href="${root}brand/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}brand/apple-touch-icon.png">
<link rel="alternate" type="application/atom+xml" title="ONEOFFICEAUTOMATION releases" href="${root}releases.xml">
<link rel="stylesheet" href="${root}brand.css?v=${ASSET_V}">
<link rel="stylesheet" href="${root}frame/frame.css?v=${ASSET_V}">
<link rel="stylesheet" href="${root}frame/kit.css?v=${ASSET_V}">
<link rel="stylesheet" href="${root}downloads.css?v=${ASSET_V}">
<script src="${root}frame/frame.js?v=${ASSET_V}"></script>
${scripts.map((src) => `<script src="${root}${src}?v=${ASSET_V}" defer></script>
`).join('')}</head><body class="framed">
${renderFrame({
    portal: 'Downloads', site: 'downloads', home: '/', path: path ?? PATHS[current] ?? '/404', title: title.split(' · ')[0], tree: treeFor(history),
    lang: LANG, t: makeT(LANG), rail: 'open',
    userFrom: '/_sso/me', accountHref: `${SITE.home}account`, signOut: { href: '/_sso/signout' },
    logoSrc: `${root}brand/logo.svg`, content,
  })}
</body></html>
`;
}

export function slimHero({ crumbs, title, lead, root }) {
  const trail = [['Downloads', `${root}index.html`], ...crumbs];
  const last = trail.length - 1;
  return `<section class="hero slim"><div class="wrap"><div class="hero-text">
<nav class="crumbs" aria-label="Breadcrumb">${trail.map(([t, u], i) => (i === last ? `<span aria-current="page">${esc(t)}</span>` : `<a href="${u}">${esc(t)}</a><span aria-hidden="true">›</span>`)).join('')}</nav>
<h1>${esc(title)}</h1>
${lead ? `<p class="lead">${lead}</p>` : ''}
</div></div></section>`;
}
