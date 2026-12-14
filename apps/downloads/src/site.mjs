// Everything a page needs, in one place for build.mjs and the tests. The code lives in:
//   data/        where the facts come from (GitHub releases, the signed manifest, what each file is, a release's version)
//   lib/         small helpers (HTML escaping, sizes, dates, icons; release-notes Markdown)
//   components/  the parts of a page (the frame around it; one release on screen: hero, documents, downloads, notes)
//   pages/       one file per page; a page only places components
//   feeds/       the machine-readable files (releases.json, latest.json, releases.xml, stats.json)
export { esc, href, longDay, size, svg } from './lib/html.mjs';
export { notesHtml, splitNotes } from './lib/notes.mjs';
export { releaseHref, releaseSlug, versionLine, versionOf } from './data/model.mjs';
export { ASSET_V, SITE, TREE } from './components/shell.mjs';
export { indexPage, releaseMailForm, SHOTS } from './pages/home.mjs';
export { allPage, fileRows, listFilters } from './pages/releases.mjs';
export { releasePage } from './pages/release.mjs';
export { verifyPage } from './pages/verify.mjs';
export { notFoundPage } from './pages/not-found.mjs';
export { latestJson, releasesJson, statsJson } from './feeds/json.mjs';
export { atomFeed } from './feeds/atom.mjs';
