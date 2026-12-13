import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publicKey, readManifest, VENDOR_PUBLIC_KEY } from '../src/data/manifest.mjs';
import { fetchReleases } from '../src/data/github.mjs';
import { esc, href, indexPage, releasesJson } from '../src/site.mjs';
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
