// The downloads site in the portals' shared look ("look A"): download cards, release notes, page frame, optional
// product pictures and the brand folder in the build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_V, allPage, atomFeed, statsJson, fileRows, indexPage, listFilters, notesHtml, notFoundPage, releasePage, releaseSlug, splitNotes, verifyPage } from '../src/site.mjs';
import { byPlatform, mainFile } from '../src/data/kinds.mjs';
import { build, findShots } from '../src/build.mjs';

const BRAND = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/brand');
const f = (name, sha = null) => ({ name, size: 1000, url: `https://x/${name}`, sha256: sha });
const rel = (files, extra = {}) => ({ tag: 'v1.0.0', name: 'ONEOFFICEAUTOMATION 1.0.0', version: '1.0.0', published: '2026-11-20T09:00:00Z',
  preview: false, notes: '', page: 'https://x/rel', signedManifest: true, files, ...extra });

test('download cards: each file on the card for its kind of system, none added, none lost', () => {
  const files = [f('ooa-customer-1.0.0.zip'), f('ooa-1.0.0.manifest.json'), f('ooa-setup-1.0.0.zip'), f('ooa-1.0.0.msi'),
    f('ooa-1.0.0-sbom.cdx.json'), f('ooa-helm-chart-1.0.0.tgz'), f('docflow-3.0.0.zip'), f('mystery.bin')];
  const cards = byPlatform(files);
  assert.deepEqual(cards.map((c) => c.platform.id), ['windows', 'anyos', 'containers', 'addons', 'check', 'other']);
  assert.deepEqual(cards[0].files.map((x) => x.name), ['ooa-setup-1.0.0.zip', 'ooa-1.0.0.msi']);
  assert.equal(cards.flatMap((c) => c.files).length, files.length);
  assert.equal(mainFile(files).name, 'ooa-setup-1.0.0.zip');
  assert.equal(mainFile([f('ooa-customer-1.0.0.zip'), f('x.manifest.json')]).name, 'ooa-customer-1.0.0.zip');
  assert.equal(mainFile([f('ooa-1.0.0.manifest.json')]), null);
  assert.equal(byPlatform([]).length, 0);
});

test('home: hero with the facts and the main download, document cards, one downloads table, what\'s new beside 3 steps', () => {
  const r = rel([f('ooa-setup-1.0.0.zip', 'c'.repeat(64)), f('ooa-customer-1.0.0.zip'), f('ooa-1.0.0.manifest.json'), f('release-notes-1.0.0.pdf')],
    { notes: 'First.\n\n- one\n- two\n\n**Install:** download it.\n\nBuilt from x@1.' });
  r.documents = [{ id: 'notes', title: 'Release notes', desc: 'd', formats: [{ fmt: 'pdf', label: 'PDF', href: '/documents/v1.0.0/ooa-1.0.0-release-notes.pdf', size: 3000, pages: 2, team: false }] }];
  const html = indexPage([r]);
  assert.match(html, /<p class="eyebrow">Latest release<\/p>/);
  assert.match(html, /<h1>.*<span class="hero-version">1\.0\.0<\/span><\/h1>/);
  for (const k of ['Version', 'Released', 'Channel', 'Checksums']) assert.match(html, new RegExp(`<dt>${k}</dt>`), k);
  assert.match(html, /<a class="btn big light" id="main-download" href="https:\/\/x\/ooa-setup-1\.0\.0\.zip" data-alt-href="https:\/\/x\/ooa-customer-1\.0\.0\.zip"/);
  assert.match(html, /Download for Windows/);
  assert.match(html, /href="#downloads">Other systems/);
  assert.match(html, /<aside class="docs-box"[\s\S]*href="\/documents\/v1\.0\.0\/ooa-1\.0\.0-release-notes\.pdf"/);
  assert.match(html, /<section class="card doc-card"[\s\S]*2 pages · 3 KB/);
  assert.ok(!html.match(/<section class="hero dl-hero">[\s\S]*?<\/section>/)[0].includes('All releases'), 'no list link in the hero');
  const table = html.match(/<table class="dl-table">[\s\S]*?<\/table>/)[0];
  assert.match(table, /Setup package<\/strong><span class="badge ok">Recommended<\/span>/);
  assert.match(table, /<code class="sha-value" title="c{64}">c{64}<\/code><button type="button" class="copy" data-copy="c{64}" hidden>/);
  assert.match(table, /Not in the signed manifest/);
  assert.ok(!table.includes('manifest.json') && !table.includes('release-notes'), 'check files fold away; team documents are cards');
  assert.match(html, /<details class="checks"><summary>Check files: signed manifest \(1\)<\/summary>/);
  assert.match(html, /<span class="dl-count" data-count="ooa-setup-1.0.0.zip" hidden><\/span>/, 'counts wait for dl.js (admins only)');
  assert.match(html, /href="verify.html">Verify a download/);
  assert.equal(html.match(/<ol class="steps-list">[\s\S]*?<\/ol>/)[0].match(/<li>/g).length, 3);
  assert.match(html, /60-day evaluation/);
  assert.match(html, /<li>one<\/li><li>two<\/li>/);
  assert.ok(!html.match(/id="changed"[\s\S]*?<\/section>/)[0].includes('download it.'), 'the install paragraph shows as steps, not as a change');
  assert.match(html, /<div class="pair section"><section class="card notes"/);
  assert.match(html, /href="releases.xml">release feed/);
  assert.deepEqual([...html.matchAll(/<script[^>]*>/g)].map((m) => m[0]), [`<script src="frame/frame.js?v=${ASSET_V}">`, `<script src="dl.js?v=${ASSET_V}" defer>`]);
  assert.ok(!/style=/.test(html), 'no inline styles');
});

test('what\'s new: the release text in sections when it has them', () => {
  const html = indexPage([rel([f('ooa-setup-1.0.0.zip')], { notes: '**What\'s new**\n- a\n\n**Fixed**\n- b\n\n**Known issues**\n- c' })]);
  const card = html.match(/id="changed"[\s\S]*?<\/section>/)[0];
  assert.match(card, /<ul><li>a<\/li><\/ul><h3>Fixed<\/h3><ul><li>b<\/li><\/ul><h3>Known issues<\/h3><ul><li>c<\/li><\/ul>/);
});
test('a release without a valid signed manifest says so and shows no checksum', () => {
  const r = [rel([f('ooa-setup-1.0.0.zip')], { signedManifest: false })];
  const html = indexPage(r);
  assert.match(html, /No valid signed manifest for this release/);
  assert.ok(!html.includes('sha-value'));
  assert.match(allPage(r), /No SHA-256: no valid signed manifest/);
  const page = releasePage(r[0]);
  assert.match(page, /No valid signed manifest for this release/);
  assert.match(page, /None: no valid signed manifest/);
  assert.ok(!page.includes('sha-value'));
});

test('no releases: the pages still render', () => {
  assert.match(indexPage([]), /No releases are published yet/);
  assert.match(allPage([]), /No releases are published yet/);
});

const many = (count) => Array.from({ length: count }, (_, i) => rel([f(`ooa-setup-1.${i}.0.zip`, 'e'.repeat(64)), f(`docflow-1.${i}.0.zip`)],
  { tag: `v1.${i}.0`, name: `ONEOFFICEAUTOMATION 1.${i}.0`, version: `1.${i}.0`, published: `2026-${String(12 - (i % 12)).padStart(2, '0')}-01T09:00:00Z`, preview: i === 0 }));
const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('all releases: the page kit (look A) with counts, filters, products on the left and a numbered table', () => {
  const html = allPage([rel([f('ooa-setup-1.0.0.zip', 'd'.repeat(64)), f('ooa-1.0.0.manifest.json'), f('docflow-3.0.0.zip')])]);
  assert.match(html, /<div class="ok-page-kit">/, 'the kit draws the page');
  assert.match(html, /<h1 class="ok-title">All releases<\/h1>/);
  assert.match(html, /<span class="ok-badge">1 release<\/span><span class="ok-badge">3 files<\/span>/);
  for (const name of ['product', 'channel', 'line', 'platform']) assert.match(html, new RegExp(`<select name="${name}">`), name);
  assert.match(html, /<form class="ok-filters" method="get" action="\/releases\/"/);
  assert.match(html, /<nav class="ok-groups" aria-label="Products">/);
  assert.match(html, /<span>ONEOFFICEAUTOMATION<\/span><span class="ok-n">2<\/span><\/summary>/);
  assert.match(html, /<span>DocFlow<\/span><span class="ok-n">1<\/span><\/summary>/);
  assert.match(html, /href="\/releases\/\?product=ONEOFFICEAUTOMATION&amp;line=1.0"><span>1.0.x<\/span>/);
  const head = html.match(/<thead>[\s\S]*?<\/thead>/)[0];
  assert.deepEqual([...head.matchAll(/<th [^>]*>([^<]+)<\/th>/g)].map((m) => m[1]),
    ['No.', 'Release', 'File and SHA-256', 'Version', 'Date', 'Platform', 'Size', 'Download']);
  assert.match(html, /<td class="ok-num">1<\/td><td><span class="dl-cell"><a href="\/releases\/v1.0.0\/" title="ONEOFFICEAUTOMATION 1.0.0">v1.0.0<\/a>/);
  assert.match(html, /<time datetime="2026-11-20">20 Nov 2026<\/time>/);
  assert.match(html, /<code class="sha-value"[^>]*>d{64}<\/code>/, 'every checksum stays');
  assert.match(html, /href="https:\/\/x\/ooa-setup-1.0.0.zip">.*?Download<span class="sr-only"> ooa-setup-1.0.0.zip<\/span>/, 'every download link stays');
  assert.match(html, /href="https:\/\/x\/ooa-1.0.0.manifest.json"/, 'the signed manifest stays');
  assert.match(html, /Showing 1–3 of 3/);
  assert.ok(!/style=/.test(html), 'no inline styles');
});

test('all releases: the first page is built; every row waits in a template for releases.js, numbered on across pages', () => {
  const html = allPage(many(15)); // 30 files: two pages of 25
  const shown = html.match(/<table class="ok-table">[\s\S]*?<\/table>/)[0];
  assert.equal((shown.match(/<tr>/g) || []).length - 1, 25, 'the first 25 rows (plus the head row)');
  assert.match(html, /Showing 1–25 of 30/);
  assert.match(html, /<a class="ok-page" href="\/releases\/\?page=2">2<\/a>/);
  const tpl = html.match(/<template id="dl-rows">([\s\S]*?)<\/template>/)[1];
  const rows = [...tpl.matchAll(/<tr data-product="([^"]+)" data-channel="([^"]+)" data-line="([^"]+)" data-platform="([^"]+)" data-find="([^"]*)">/g)];
  assert.equal(rows.length, 30);
  assert.match(tpl, /<td class="ok-num">30<\/td>/, 'numbers count on past the first page');
  assert.deepEqual(rows[0].slice(1, 4), ['ONEOFFICEAUTOMATION', 'preview', '1.0']);
  assert.ok(rows.some((m) => m[1] === 'DocFlow' && m[4] === 'addons'));
  const box = html.match(/<div class="dl-list" data-base="\/releases\/" data-filters="([^"]+)" data-words="([^"]+)">/);
  const filters = JSON.parse(unesc(box[1]));
  assert.deepEqual(filters.map((x) => x.name), ['product', 'channel', 'line', 'platform']);
  assert.deepEqual(filters[1].options.map((o) => o.value), ['general', 'preview']);
  assert.equal(JSON.parse(unesc(box[2]))['kit.showing'], 'Showing {from}–{to} of {total}', 'the script gets its words from the page');
  assert.deepEqual([...html.matchAll(/<script[^>]*>/g)].map((m) => m[0]), [`<script src="../frame/frame.js?v=${ASSET_V}">`, `<script src="../releases.js?v=${ASSET_V}" defer>`]);
});

test('the list filters offer only what the releases have; tags never climb out of /releases/', () => {
  const filters = listFilters(fileRows([rel([f('ooa-setup-2.1.0.zip'), f('studio-2.1.0.zip')], { version: '2.1.0' }),
    rel([f('x.msi')], { tag: 'v1.9.0', version: '1.9.0', preview: true })]));
  assert.deepEqual(filters[0].options.map((o) => o.value), ['ONEOFFICEAUTOMATION', 'Studio']);
  assert.deepEqual(filters[2].options.map((o) => o.label), ['2.1.x', '1.9.x']);
  assert.deepEqual(filters[3].options.map((o) => o.value), ['windows', 'addons', 'other']);
  assert.equal(releaseSlug('v1.0.0'), 'v1.0.0');
  assert.equal(releaseSlug('../../etc'), 'etc');
  assert.equal(releaseSlug('a/b c'), 'a-b-c');
  assert.equal(releaseSlug('..'), 'release');
});

test('a release page: the same design as the home page; newer and older release with history on', () => {
  const [newer, r, older] = many(3);
  const html = releasePage(r, { newer, older });
  assert.match(html, /<p class="eyebrow">Release<\/p>/);
  assert.match(html, /<span class="hero-version">1.1.0<\/span>/);
  for (const k of ['Version', 'Released', 'Channel', 'Checksums']) assert.match(html, new RegExp(`<dt>${k}</dt>`), k);
  assert.match(html, /<h2 id="dl-title">Downloads<\/h2>/);
  assert.match(html, /<h2 id="changed">What's new in 1.1.0<\/h2>/);
  assert.match(html, /<code class="sha-value"[^>]*>e{64}<\/code>/);
  assert.match(html, /href="https:\/\/x\/ooa-setup-1.1.0.zip"/);
  assert.match(html, /<nav class="prevnext" aria-label="Other releases"><a href="\/releases\/v1.0.0\/"><span>Newer release<\/span>ONEOFFICEAUTOMATION 1.0.0<\/a><a class="older" href="\/releases\/v1.2.0\/"><span>Older release<\/span>/);
  assert.match(html, /href="\.\.\/\.\.\/verify.html">Verify a download/);
  assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  assert.ok(!/style=/.test(html));
  assert.deepEqual([...html.matchAll(/<script[^>]*>/g)].map((m) => m[0]), [`<script src="../../frame/frame.js?v=${ASSET_V}">`, `<script src="../../dl.js?v=${ASSET_V}" defer>`]);
  assert.ok(!releasePage(r, { newer, older, history: false }).includes('prevnext'), 'until 1.0: no newer or older');
  assert.match(indexPage(many(4)), /href="\/releases\/v1.2.0\/"/, 'earlier versions on the home page open their own page');
});
test('product pictures are optional: Inside the product only with pictures there', () => {
  const r = [rel([f('ooa-setup-1.0.0.zip')])];
  assert.ok(!indexPage(r).includes('brand/shots/'));
  const withShot = indexPage(r, { shots: new Set(['console-overview', 'studio']) });
  assert.match(withShot, /<img src="brand\/shots\/console-overview.png" width="1440" height="900" loading="lazy" alt="[^"]+">/);
  assert.match(withShot, /<img src="brand\/shots\/studio.png" width="1440" height="900" loading="lazy" alt="[^"]+">/);
});
test('release notes: a safe subset of Markdown', () => {
  const n = splitNotes('Intro\r\n\r\n**Install:** x\r\n\r\nBuilt from abc.');
  assert.equal(n.changes, 'Intro');
  assert.match(n.install, /^\*\*Install/);
  assert.equal(n.built, 'Built from abc.');
  const h = notesHtml('## Head\n- **bold** `c`\n- [ok](https://a.b/) [bad](javascript:x)\n\n<img src=x>', { level: 3 });
  assert.match(h, /<h4>Head<\/h4>/);
  assert.match(h, /<li><strong>bold<\/strong> <code>c<\/code><\/li>/);
  assert.match(h, /<a href="https:\/\/a.b\/">ok<\/a>/);
  assert.ok(!h.includes('href="javascript'));
  assert.ok(!h.includes('<img'));
});

test('the shared frame: the person from the sign-in service, the tree with icons, More sites, language, one heading 1', () => {
  const pages = [[indexPage([rel([f('ooa-setup-1.0.0.zip')])]), 'Home'], [allPage([]), 'All releases'], [allPage(many(2)), 'All releases'],
    [releasePage(rel([f('ooa-setup-1.0.0.zip')])), 'All releases'], [verifyPage(), 'Verify a download'], [notFoundPage(), null]];
  const icons = { Home: 'M3 11l9-7', 'All releases': 'M8 6h12', 'Verify a download': 'M12 3l8 3' };
  for (const [html, current] of pages) {
    assert.match(html, /<a class="of-skip" href="#main">/);
    assert.match(html, /<details class="of-user" data-me="\/_sso\/me">/);
    assert.match(html, /href="\/_sso\/signout"/);
    for (const [t, d] of Object.entries(icons)) {
      assert.match(html, new RegExp(`<a class="of-item" href="[^"]+" title="${t}"[^>]*><svg [^>]+><path d="${d}[^"]*"></path></svg><span class="of-label">${t}</span></a>`), `${t} with its icon`);
    }
    if (current) assert.match(html, new RegExp(`aria-current="page"><svg[^>]*>(?:(?!</a>).)*<span class="of-label">${current}</span></a>`));
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
    assert.match(html, /<main id="main" class="wrap page of-content">/);
    // More sites: the only links to another portal; downloads ticked, the others in a new tab
    const sites = html.match(/<details class="of-pop of-sites">[\s\S]*?<\/details>/)[0];
    assert.match(sites, /<a role="menuitem" href="\/" aria-current="page">Downloads<svg/);
    for (const h of ['docs', 'support', 'store', 'partners', 'licenses']) {
      assert.match(sites, new RegExp(`href="https://${h}\\.oneofficeautomation\\.com/" target="_blank" rel="noopener"`), h);
    }
    const hosts = new Set([...html.replace(sites, '').matchAll(/href="https:\/\/([^/"]+)/g)].map((m) => m[1]));
    for (const h of hosts) assert.ok(!h.endsWith('.oneofficeautomation.com'), `no link to another portal outside More sites: ${h}`);
    assert.ok(html.includes('href="https://oneofficeautomation.com/privacy"') && html.includes('href="https://oneofficeautomation.com/terms"'));
    // the language menu (English only today), the rail drawn open (frame.js applies the ooa_rail cookie)
    assert.match(html, /<a role="menuitemradio" aria-checked="true" href="\?lang=en" lang="en" data-lang="en">English<svg/);
    assert.match(html, /<div class="ooa-frame" data-rail="open">/);
    for (const css of ['frame/frame.css', 'frame/kit.css']) assert.match(html, new RegExp(`<link rel="stylesheet" href="[./]*${css}[?]v=${ASSET_V}">`), css);
    // only scripts from this site, no inline styles or scripts
    assert.ok(!/style=|<style|<script>/.test(html), 'no inline styles or scripts');
    for (const m of html.matchAll(/<script([^>]*)>/g)) assert.match(m[1], /^ src="[./]*(frame\/frame|releases|dl)\.js(\?v=[0-9a-f]{10})?"( defer)?$/, 'scripts only from this site');
  }
  assert.match(notFoundPage(), /href="\/brand.css\?v=/, '404 is served at any address, so its links start at the root');
  assert.match(allPage([]), /href="\.\.\/brand.css\?v=/);
  assert.match(allPage([]), /src="\.\.\/frame\/frame.js\?v=/);
});

test('frame.js shows the rail the way the ooa_rail cookie says (static pages are drawn open)', async () => {
  const js = await readFile(join(dirname(fileURLToPath(import.meta.url)), '../../../packages/portal-frame/frame.js'), 'utf8');
  assert.match(js, /ooa_rail=\(open\|folded\|hidden\)/);
  assert.match(js, /showRail\(saved\[1\]\)/);
});

test('the build copies brand.css with its brand folder, and shows product pictures only when they are there', async () => {
  const out = await mkdtemp(join(tmpdir(), 'ooa-dl-'));
  const brand = await mkdtemp(join(tmpdir(), 'ooa-brand-'));
  try {
    assert.equal((await findShots(join(brand, 'nothing-here'))).size, 0, 'a missing folder is fine');
    await build({ out, sample: true, history: true });
    for (const p of ['brand.css', 'downloads.css', 'brand/logo.svg', 'brand/favicon.svg', 'brand/apple-touch-icon.png',
      'brand/fonts/inter-latin-wght-normal.woff2', 'brand/fonts/poppins-latin-700-normal.woff2'])
      assert.ok((await stat(join(out, p))).size > 0, p);
    assert.match(await readFile(join(out, 'brand.css'), 'utf8'), /url\("brand\/fonts\//);
    for (const p of ['frame/frame.css', 'frame/frame.js', 'frame/kit.css', 'releases.js', 'releases/index.html', 'releases/v0.2.0/index.html',
      'releases/v0.3.0-preview/index.html', 'releases/v0.1.1/index.html'])
      assert.ok((await stat(join(out, p))).size > 0, p);

    await copyFile(join(BRAND, 'brand.css'), join(brand, 'brand.css'));
    await mkdir(join(brand, 'brand', 'shots'), { recursive: true });
    await writeFile(join(brand, 'brand', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    await writeFile(join(brand, 'brand', 'shots', 'console-overview.png'), 'png');
    assert.deepEqual([...await findShots(brand)], ['console-overview']);
    await build({ out, sample: true, brandDir: brand });
    assert.ok((await stat(join(out, 'brand', 'shots', 'console-overview.png'))).isFile());
    assert.match(await readFile(join(out, 'index.html'), 'utf8'), /brand\/shots\/console-overview.png/);
  } finally {
    await rm(out, { recursive: true, force: true });
    await rm(brand, { recursive: true, force: true });
  }
});

test('verify page: macOS command, and the browser check with the signed checksums of the releases shown', () => {
  const r = rel([f('ooa-setup-1.0.0.zip', 'a'.repeat(64)), f('ooa-1.0.0.msi')]);
  const html = verifyPage({ releases: [r] });
  assert.match(html, /shasum -a 256 /);
  assert.match(html, /certutil -hashfile /);
  assert.match(html, /sha256sum /);
  const box = html.match(/<section class="card check-here" id="check-here" aria-labelledby="v-browser" data-known="([^"]+)" hidden>/);
  assert.deepEqual(JSON.parse(unesc(box[1])), [{ name: 'ooa-setup-1.0.0.zip', sha256: 'a'.repeat(64), version: '1.0.0' }], 'only files with a checksum');
  assert.match(html, /<script src="dl.js\?v=[0-9a-f]{10}" defer>/);
  assert.ok(!verifyPage().includes('check-here'), 'no checksums: no browser check');
});

test('the Atom feed and the download counts', () => {
  const rs = [rel([{ ...f('ooa-setup-1.0.0.zip'), downloads: 7 }], { notes: 'One <b>&</b> two.' })];
  const xml = atomFeed(rs);
  assert.match(xml, /^<\?xml version="1.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www.w3.org\/2005\/Atom">/);
  assert.match(xml, /<id>https:\/\/downloads.oneofficeautomation.com\/releases\/v1.0.0\/<\/id>/);
  assert.match(xml, /<updated>2026-11-20T09:00:00Z<\/updated>/, 'the newest release date, not the build time');
  assert.match(xml, /<summary>One &lt;b&gt;&amp;&lt;\/b&gt; two.<\/summary>/);
  assert.deepEqual(JSON.parse(statsJson(rs)), { 'v1.0.0': { 'ooa-setup-1.0.0.zip': 7 } });
});
