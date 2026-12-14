import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publicKey, readManifest, VENDOR_PUBLIC_KEY } from '../src/data/manifest.mjs';
import { fetchReleases } from '../src/data/github.mjs';
import { esc, href, indexPage, releaseMailForm, releasesJson } from '../src/site.mjs';
import { kindOf } from '../src/data/kinds.mjs';
import { sampleGitHub, signManifest } from '../src/data/sample.mjs';
import { build } from '../src/build.mjs';

const file = { name: 'ooa-setup-1.0.0.zip', size: 10, sha256: 'a'.repeat(64) };

test('the built-in vendor key loads as Ed25519', () => {
  assert.equal(publicKey(VENDOR_PUBLIC_KEY).asymmetricKeyType, 'ed25519');
});

test('a manifest signed with the key is read; a changed or foreign one is refused', () => {
  const { publicKey: pub, privateKey } = generateKeyPairSync('ed25519');
  const text = signManifest('1.0.0', [file], privateKey);
  assert.equal(readManifest(text, pub).files[0].name, file.name);

  const m = JSON.parse(text);
  const edited = JSON.parse(Buffer.from(m.payload, 'base64').toString());
  edited.files[0].sha256 = 'b'.repeat(64);
  m.payload = Buffer.from(JSON.stringify(edited)).toString('base64');
  assert.equal(readManifest(JSON.stringify(m), pub), null, 'edited payload');

  const other = generateKeyPairSync('ed25519');
  assert.equal(readManifest(text, other.publicKey), null, 'signed by someone else');
  assert.equal(readManifest('not json', pub), null);
  assert.equal(readManifest('{"format":"x"}', pub), null);
});

test('releases: drafts left out, newest first, checksums only from a valid manifest with matching size', async () => {
  const gh = sampleGitHub();
  const rs = await fetchReleases({ repo: 'x/y', key: gh.key, fetchImpl: gh.fetchImpl });
  assert.deepEqual(rs.map((r) => r.tag), ['v0.3.0-preview', 'v0.2.0', 'v0.1.1']);
  const signed = rs.find((r) => r.tag === 'v0.2.0');
  assert.equal(signed.signedManifest, true);
  assert.equal(signed.version, '0.2.0');
  assert.ok(signed.files.find((f) => f.name === 'ooa-setup-0.2.0.zip').sha256);
  assert.equal(signed.files.find((f) => f.name === 'notes-extra.txt').sha256, null, 'not in the manifest');
  const unsigned = rs.find((r) => r.tag === 'v0.1.1');
  assert.equal(unsigned.signedManifest, false);
  assert.ok(unsigned.files.every((f) => f.sha256 === null));
});

test('a size that differs from the manifest gets no checksum', async () => {
  const gh = sampleGitHub();
  const wrapped = async (url, o) => {
    const r = await gh.fetchImpl(url, o);
    if (!/per_page/.test(url)) return r;
    const list = JSON.parse(await r.text());
    list[0].assets[0].size += 1;
    return { ok: true, status: 200, text: async () => JSON.stringify(list) };
  };
  const rs = await fetchReleases({ repo: 'x/y', key: gh.key, fetchImpl: wrapped });
  const r = rs.find((x) => x.tag === 'v0.2.0');
  assert.equal(r.files[0].sha256, null);
  assert.ok(r.files[1].sha256);
});

test('a GitHub error fails the fetch instead of giving an empty list', async () => {
  const fetchImpl = async () => ({ ok: false, status: 403, text: async () => '' });
  await assert.rejects(fetchReleases({ repo: 'x/y', key: publicKey(VENDOR_PUBLIC_KEY), fetchImpl }), /403/);
});

test('names and links are escaped; only https becomes a link', () => {
  assert.equal(esc('<a href="x">&\''), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  assert.equal(href('javascript:alert(1)'), '#');
  assert.equal(href('http://plain'), '#');
  const html = indexPage([{ tag: 'v1', name: '<script>x</script>', version: '1', published: '2026-01-01', preview: false, notes: '',
    page: 'javascript:alert(1)', signedManifest: false, files: [{ name: '<img>', size: 1, url: 'data:x', sha256: null }] }]);
  assert.ok(!html.includes('<script>x'));
  assert.ok(!html.includes('<img>'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(!html.includes('data:x'));
});

test('the home page has the release e-mails sign-up, posting to the licences portal', () => {
  const html = indexPage([], {});
  assert.match(html, /<form class="signup" method="post" action="https:\/\/licenses\.oneofficeautomation\.com\/api\/releases\/subscribe">/);
  assert.match(html, /name="email" required/);
  // the bot trap is hidden from people and from the keyboard
  assert.match(html, /<span class="sr-only" aria-hidden="true">[^]*name="website" tabindex="-1"/);
  assert.match(releaseMailForm('https://lic.example.test'), /action="https:\/\/lic\.example\.test\/api\/releases\/subscribe"/);
});

test('file kinds: known files labelled, unknown ones kept under Other', () => {
  assert.equal(kindOf('ooa-setup-1.2.0.zip').group, 'install');
  assert.equal(kindOf('ooa-1.2.0.manifest.json').group, 'check');
  assert.equal(kindOf('ooa-1.2.0-sbom.cdx.json').group, 'check');
  assert.equal(kindOf('something.bin').group, 'other');
});

test('releases.json keeps the product page format', () => {
  const j = JSON.parse(releasesJson([{ tag: 'v1', name: 'n', published: 'p', preview: false, signedManifest: true, page: 'https://x',
    files: [{ name: 'a', size: 1, url: 'https://x/a', sha256: 'f'.repeat(64) }, { name: 'b', size: 2, url: 'https://x/b', sha256: null }] }]));
  assert.deepEqual(Object.keys(j[0]), ['tag', 'name', 'published', 'preview', 'signed_manifest', 'page', 'files']);
  assert.equal(j[0].files[1].sha256, undefined);
});

test('a sample build with history writes every page', async () => {
  const out = await mkdtemp(join(tmpdir(), 'ooa-dl-'));
  try {
    await build({ out, sample: true, history: true, now: new Date('2026-12-02T00:00:00Z') });
    for (const f of ['index.html', 'releases/index.html', 'verify.html', '404.html', 'releases.json', 'latest.json', 'brand.css', 'robots.txt'])
      assert.ok((await readFile(join(out, f), 'utf8')).length > 0, f);
    const latest = JSON.parse(await readFile(join(out, 'latest.json'), 'utf8'));
    assert.equal(latest.latest.tag, 'v0.2.0');
    assert.equal(latest.preview.tag, 'v0.3.0-preview');
    assert.match(await readFile(join(out, 'index.html'), 'utf8'), /Sample data/);
  } finally { await rm(out, { recursive: true, force: true }); }
});

test('until 1.0 (the default): the latest general release only, no preview, no list, no link to one', async () => {
  const out = await mkdtemp(join(tmpdir(), 'ooa-dl-'));
  try {
    await build({ out, sample: true, now: new Date('2026-12-02T00:00:00Z') });
    const { readdir } = await import('node:fs/promises');
    assert.deepEqual((await readdir(join(out, 'releases'))).sort(), ['v0.2.0'], 'only the latest general release gets a page');
    await assert.rejects(readFile(join(out, 'releases', 'index.html')), 'no releases list');
    await assert.rejects(readFile(join(out, 'releases.js')), 'no list script');
    const j = JSON.parse(await readFile(join(out, 'releases.json'), 'utf8'));
    assert.deepEqual(j.map((r) => r.tag), ['v0.2.0']);
    const latest = JSON.parse(await readFile(join(out, 'latest.json'), 'utf8'));
    assert.equal(latest.latest.tag, 'v0.2.0');
    assert.equal(latest.preview, null);
    for (const f of ['index.html', 'releases/v0.2.0/index.html', 'verify.html', '404.html']) {
      const html = await readFile(join(out, f), 'utf8');
      assert.ok(!/releases\/index\.html|href="\/releases\/"|All releases|Earlier versions|0\.3\.0|0\.1\.1/.test(html), f);
    }
  } finally { await rm(out, { recursive: true, force: true }); }
});

test('download rules: from the signed manifest, any licence without one, labelled on the page and in releases.json', async () => {
  const { ruleOf, ruleLabel, fileRule } = await import('../src/data/rules.mjs');
  assert.equal(ruleOf(undefined), 'any-licence');
  assert.equal(ruleOf('edition:Enterprise'), 'edition:Enterprise');
  assert.equal(ruleOf('feature:workflows'), 'feature:workflows');
  assert.equal(ruleOf('staff-only'), 'any-licence', 'an unknown word: the default');
  assert.equal(ruleOf('edition:<b>'), 'any-licence');
  assert.equal(ruleLabel('public'), 'Everyone signed in');
  assert.equal(ruleLabel('any-licence'), 'Any licence');
  assert.equal(ruleLabel('edition:Enterprise'), 'Enterprise licence');
  assert.equal(ruleLabel('feature:ai_agents'), 'Licence with AI agents');
  assert.equal(fileRule('ooa-0.2.0.manifest.json', null), 'public');

  const gh = sampleGitHub();
  const rs = await fetchReleases({ repo: 'x/y', key: gh.key, fetchImpl: gh.fetchImpl });
  const r = rs.find((x) => x.tag === 'v0.2.0');
  const rule = (n) => r.files.find((f) => f.name === n).requires;
  assert.equal(rule('ooa-setup-0.2.0.zip'), 'any-licence', 'no rule in the manifest');
  assert.equal(rule('ooa-customer-0.2.0.zip'), 'edition:Enterprise');
  assert.equal(rule('ooa-0.2.0-sbom.cdx.json'), 'public');
  assert.equal(rule('notes-extra.txt'), 'any-licence', 'not in the manifest');
  assert.ok(rs.find((x) => x.tag === 'v0.1.1').files.filter((f) => !f.name.endsWith('.manifest.json')).every((f) => f.requires === 'any-licence'), 'no valid manifest');
  assert.equal(JSON.parse(releasesJson(rs)).find((x) => x.tag === 'v0.2.0').files.find((f) => f.name === 'ooa-customer-0.2.0.zip').requires, 'edition:Enterprise');
  const html = indexPage([r], {});
  assert.match(html, /ooa-setup-0\.2\.0\.zip[^]*?<span class="rt-rule"[^>]*>Any licence</);
  assert.match(html, /<span class="rt-rule"[^>]*>Enterprise licence</);
});

test('licence-checked build: Download links go to /get/, rules.json and the file list for the deploy', async () => {
  const out = await mkdtemp(join(tmpdir(), 'dl-lic-'));
  try {
    const list = join(out, 'release-files.json');
    await build({ out: join(out, 'site'), sample: true, licensed: true, filesListFile: list });
    const home = await readFile(join(out, 'site', 'index.html'), 'utf8');
    assert.match(home, /id="main-download" href="\/get\/v0\.2\.0\/ooa-setup-0\.2\.0\.zip" data-alt-href="\/get\/v0\.2\.0\/ooa-customer-0\.2\.0\.zip"[^>]* data-alt-rule="edition:Enterprise" data-rule="any-licence">/);
    assert.doesNotMatch(home, /class="btn[^"]*rt-get"[^>]*href="https:\/\/github\.com/, 'no Download button goes to GitHub');
    const rules = JSON.parse(await readFile(join(out, 'site', 'rules.json'), 'utf8'));
    assert.equal(rules['v0.2.0']['ooa-customer-0.2.0.zip'], 'edition:Enterprise');
    assert.equal(rules['v0.2.0']['ooa-0.2.0.manifest.json'], 'public');
    const files = JSON.parse(await readFile(list, 'utf8'));
    const setup = files.find((f) => f.name === 'ooa-setup-0.2.0.zip');
    assert.deepEqual(Object.keys(setup), ['release', 'name', 'size', 'sha256', 'url']);
    assert.equal(setup.release, 'v0.2.0');
    assert.match(setup.sha256, /^[0-9a-f]{64}$/);
    assert.match(setup.url, /^https:\/\//);
    assert.equal(JSON.parse(await readFile(join(out, 'site', 'releases.json'), 'utf8'))[0].files.find((f) => f.name === 'ooa-setup-0.2.0.zip').get, '/get/v0.2.0/ooa-setup-0.2.0.zip');

    // off (the default): GitHub as before, rules.json still written
    await build({ out: join(out, 'plain'), sample: true });
    const plain = await readFile(join(out, 'plain', 'index.html'), 'utf8');
    assert.match(plain, /id="main-download" href="https:\/\/github\.com\/example\/releases\/download\/v0\.2\.0\/ooa-setup-0\.2\.0\.zip"/);
    assert.doesNotMatch(plain, /href="\/get\//);
    assert.ok(JSON.parse(await readFile(join(out, 'plain', 'rules.json'), 'utf8'))['v0.2.0']);
  } finally { await rm(out, { recursive: true, force: true }); }
});

test('L8: installers only in the signed manifest (not on GitHub) are listed and reached through /get/ only', async () => {
  const { publicKey: pub, privateKey } = generateKeyPairSync('ed25519');
  const files = [
    { name: 'ooa-setup-0.5.0.zip', size: 300, sha256: 'a'.repeat(64) },
    { name: 'ooa-customer-0.5.0.zip', size: 200, sha256: 'b'.repeat(64), requires: 'any-licence' },
    { name: 'ooa-0.5.0-sbom.cdx.json', size: 10, sha256: 'c'.repeat(64), requires: 'public' },
    { name: '../evil.zip', size: 1, sha256: 'd'.repeat(64) },
  ];
  const manifest = signManifest('0.5.0', files, privateKey);
  const rel = { tag_name: 'v0.5.0', name: 'ONEOFFICEAUTOMATION 0.5.0', draft: false, prerelease: false, published_at: '2026-12-20T09:00:00Z', body: 'x', html_url: 'https://github.com/x/y/releases/tag/v0.5.0',
    assets: [{ id: 7, name: 'ooa-0.5.0.manifest.json', size: 900, browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/ooa-0.5.0.manifest.json' },
      { id: 8, name: 'ooa-0.5.0-sbom.cdx.json', size: 10, browser_download_url: 'https://github.com/x/y/releases/download/v0.5.0/ooa-0.5.0-sbom.cdx.json' }] };
  const fetchImpl = async (url) => ({ ok: true, status: 200, text: async () => (/\/assets\/7$/.test(url) ? manifest : JSON.stringify([rel])) });
  const rs = await fetchReleases({ repo: 'x/y', key: pub, fetchImpl });
  const by = Object.fromEntries(rs[0].files.map((f) => [f.name, f]));
  assert.deepEqual(Object.keys(by).sort(), ['ooa-0.5.0-sbom.cdx.json', 'ooa-0.5.0.manifest.json', 'ooa-customer-0.5.0.zip', 'ooa-setup-0.5.0.zip'], 'an unsafe name is left out');
  assert.equal(by['ooa-setup-0.5.0.zip'].url, null);
  assert.equal(by['ooa-setup-0.5.0.zip'].size, 300);
  assert.equal(by['ooa-setup-0.5.0.zip'].sha256, 'a'.repeat(64));
  assert.equal(by['ooa-setup-0.5.0.zip'].serverOnly, true);
  assert.equal(by['ooa-0.5.0-sbom.cdx.json'].url.startsWith('https://'), true);

  const { getPath, filesList } = await import('../src/build.mjs');
  // the build gives a server-only file its /get/ address even when licence-checked links are off
  const r = rs[0];
  for (const f of r.files) { if (f.url) continue; f.get = getPath(r, f); }
  const html = indexPage([r], {});
  assert.match(html, /id="main-download" href="\/get\/v0\.5\.0\/ooa-setup-0\.5\.0\.zip"/);
  assert.doesNotMatch(html, /href="#"/, 'no dead Download button');
  const list = JSON.parse(filesList([r]));
  assert.equal(list.find((f) => f.name === 'ooa-setup-0.5.0.zip').url, null, 'the deploy only checks it is on the server');
});
