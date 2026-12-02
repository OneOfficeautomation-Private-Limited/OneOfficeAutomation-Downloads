// The downloads site in the portals' shared look ("look A"): download cards, release notes, page frame, optional
// product pictures and the brand folder in the build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allPage, indexPage, notesHtml, notFoundPage, splitNotes, verifyPage } from '../src/render.mjs';
import { byPlatform, mainFile } from '../src/kinds.mjs';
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

test('home: hero with the version and the main file, cards with checksums, 3 steps, what you need', () => {
  const html = indexPage([rel([f('ooa-setup-1.0.0.zip', 'c'.repeat(64)), f('ooa-customer-1.0.0.zip'), f('ooa-1.0.0.manifest.json')],
    { notes: 'First.\n\n- one\n- two\n\n**Install:** download it.\n\nBuilt from x@1.' })]);
  assert.match(html, /<p class="eyebrow">Downloads<\/p>/);
  assert.match(html, /<h1>.*1\.0\.0<\/h1>/);
  assert.match(html, /class="btn big" href="https:\/\/x\/ooa-setup-1\.0\.0\.zip"/);
  assert.match(html, /href="releases\/index.html">All releases/);
  assert.match(html, /id="files-windows"/);
  assert.match(html, /id="files-anyos"/);
  assert.match(html, /<code class="sha-value"[^>]*>c{64}<\/code>/);
  assert.match(html, /not in the signed manifest/);
  assert.match(html, /href="verify.html">Verify a download/);
  const steps = html.match(/<ol class="steps">[\s\S]*?<\/ol>/)[0];
  assert.equal(steps.match(/<li>/g).length, 3);
  assert.match(html, /What you need/);
  assert.match(html, /60-day evaluation/);
  assert.match(html, /<li>one<\/li><li>two<\/li>/);
  assert.ok(!html.match(/id="changed"[\s\S]*?<\/section>/)[0].includes('download it.'), 'the install paragraph shows as steps, not as a change');
  assert.ok(!html.includes('<script'), 'no scripts: the CSP allows none');
});

test('a release without a valid signed manifest says so and shows no checksum', () => {
  const r = [rel([f('ooa-setup-1.0.0.zip')], { signedManifest: false })];
  const html = indexPage(r);
  assert.match(html, /No valid signed manifest for this release/);
  assert.ok(!html.includes('sha-value'));
  assert.match(allPage(r), /No valid signed manifest for this release/);
});

test('no releases: the pages still render', () => {
  assert.match(indexPage([]), /No releases are published yet/);
  assert.match(allPage([]), /No releases are published yet/);
});

test('all releases: a timeline entry per release with its date, tag badge and files', () => {
  const html = allPage([rel([f('ooa-setup-1.0.0.zip', 'd'.repeat(64))], { notes: '- fixed a thing' })]);
  assert.match(html, /<ul class="timeline releases">/);
  assert.match(html, /<li id="v1.0.0">/);
  assert.match(html, /<time datetime="2026-11-20">20 Nov 2026<\/time>/);
  assert.match(html, /<span class="badge navy">v1.0.0<\/span>/);
  assert.match(html, /<li>fixed a thing<\/li>/);
  assert.match(html, /d{64}/);
});

test('product pictures are optional: the at-a-glance panel stands in for a missing hero picture', () => {
  const r = [rel([f('ooa-setup-1.0.0.zip')])];
  const without = indexPage(r);
  assert.ok(!without.includes('brand/shots/'));
  assert.match(without, /This release at a glance/);
  const withShot = indexPage(r, { shots: new Set(['console-overview', 'studio']) });
  assert.match(withShot, /<figure class="shot">[\s\S]*<img src="brand\/shots\/console-overview.png" width="1440" height="900" alt="[^"]+">/);
  assert.match(withShot, /<img src="brand\/shots\/studio.png" width="1440" height="900" loading="lazy" alt="[^"]+">/);
  assert.ok(!withShot.includes('This release at a glance'));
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

test('the page frame: logo, nav, one heading 1, footer with the shared links', () => {
  const pages = [[indexPage([rel([f('ooa-setup-1.0.0.zip')])]), 'Downloads'], [allPage([]), 'All releases'], [verifyPage(), 'Verify a download'], [notFoundPage(), null]];
  for (const [html, current] of pages) {
    assert.match(html, /<a class="skip" href="#main">/);
    assert.match(html, /<img src="[^"]*brand\/logo.svg" alt="ONEOFFICEAUTOMATION" width="64" height="40">/);
    for (const t of ['Downloads', 'All releases', 'Verify a download', 'Docs', 'Support', 'Store']) assert.match(html, new RegExp(`<a href="[^"]+"[^>]*>${t}</a>`), t);
    if (current) assert.match(html, new RegExp(`aria-current="page">${current}</a>`));
    assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
    assert.match(html, /<main id="main" class="wrap page">/);
    for (const u of ['https://downloads.oneofficeautomation.com/', 'https://docs.oneofficeautomation.com/', 'https://store.oneofficeautomation.com/',
      'https://support.oneofficeautomation.com/', 'https://oneofficeautomation.com/contact', 'https://oneofficeautomation.com/resources/faqs',
      'https://oneofficeautomation.com/about', 'https://oneofficeautomation.com/partners', 'https://oneofficeautomation.com/trust',
      'https://oneofficeautomation.com/privacy', 'https://oneofficeautomation.com/terms']) assert.ok(html.includes(`href="${u}"`), u);
    assert.match(html, /Automation for every office\./);
  }
  assert.match(notFoundPage(), /href="\/brand.css"/, '404 is served at any address, so its links start at the root');
  assert.match(allPage([]), /href="\.\.\/brand.css"/);
  assert.match(verifyPage(), /<nav class="crumbs" aria-label="Breadcrumb">/);
});

test('the build copies brand.css with its brand folder, and shows product pictures only when they are there', async () => {
  const out = await mkdtemp(join(tmpdir(), 'ooa-dl-'));
  const brand = await mkdtemp(join(tmpdir(), 'ooa-brand-'));
  try {
    assert.equal((await findShots(join(brand, 'nothing-here'))).size, 0, 'a missing folder is fine');
    await build({ out, sample: true });
    for (const p of ['brand.css', 'downloads.css', 'brand/logo.svg', 'brand/favicon.svg', 'brand/apple-touch-icon.png',
      'brand/fonts/inter-latin-wght-normal.woff2', 'brand/fonts/poppins-latin-700-normal.woff2'])
      assert.ok((await stat(join(out, p))).size > 0, p);
    assert.match(await readFile(join(out, 'brand.css'), 'utf8'), /url\("brand\/fonts\//);

    await copyFile(join(BRAND, 'brand.css'), join(brand, 'brand.css'));
    await mkdir(join(brand, 'brand', 'shots'), { recursive: true });
    await writeFile(join(brand, 'brand', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    await writeFile(join(brand, 'brand', 'shots', 'console-overview.png'), 'png');
    assert.deepEqual([...await findShots(brand)], ['console-overview']);
    await build({ out, sample: true, brandDir: brand });
    assert.ok((await stat(join(out, 'brand', 'shots', 'console-overview.png'))).isFile());
    assert.match(await readFile(join(out, 'index.html'), 'utf8'), /<figure class="shot">/);
  } finally {
    await rm(out, { recursive: true, force: true });
    await rm(brand, { recursive: true, force: true });
  }
});
