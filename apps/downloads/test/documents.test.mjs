// The release documents: what they say, where each comes from, and the same bytes every build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { documentsFor, teamDocument } from '../src/data/documents.mjs';
import { kindOf } from '../src/data/kinds.mjs';
import { noteSections } from '../src/lib/notes.mjs';
import { deckOutline, installOutline, notesOutline, upgradeOutline } from '../src/docs/content.mjs';
import { makeDocuments } from '../src/docs/make.mjs';

const f = (name, sha = null) => ({ name, size: 2048, url: `https://x/${name}`, sha256: sha });
const rel = (files, notes = '') => ({ tag: 'v1.0.0', name: 'ONEOFFICEAUTOMATION 1.0.0', version: '1.0.0', published: '2026-11-20T09:00:00Z',
  preview: false, notes, page: 'https://x/rel', signedManifest: true, files });
const NOTES = 'ONEOFFICEAUTOMATION 1.0.0 for customers.\n\n**Highlights**\n- Faster runs: up to twice as fast.\n\n**What\'s new in 1.0.0**\n- one `code`\n- two\n\n**Fixed**\n- a fix\n\n**Upgrade**\n- Run the database step.\n\n**Install:** download it.\n\nBuilt from oneofficeautomation@abc1234.';

test('release text in sections: headings in bold or with #, unknown text kept in the summary', () => {
  const n = noteSections(NOTES);
  assert.deepEqual([n.intro, n.highlights, n.whatsNew, n.fixed, n.upgrade], [['ONEOFFICEAUTOMATION 1.0.0 for customers.'], ['Faster runs: up to twice as fast.'], ['one `code`', 'two'], ['a fix'], ['Run the database step.']]);
  assert.equal(n.built, 'Built from oneofficeautomation@abc1234.');
  const real = noteSections('ONEOFFICEAUTOMATION 0.1.1 for customers.\n\nA licensed installation runs on SQL Server.\n\n**Install:** x\n\nBuilt from y.');
  assert.equal(real.intro.length, 2);
  assert.equal(real.whatsNew.length, 0);
});

test('outlines: facts from the release only, empty sections said plainly', () => {
  const r = rel([f('ooa-setup-1.0.0.zip', 'a'.repeat(64)), f('ooa-1.0.0.manifest.json')], NOTES);
  const notes = notesOutline(r);
  assert.deepEqual(notes.meta.map(([k]) => k), ['Version', 'Released', 'Channel', 'Build', 'Checksums']);
  assert.ok(notes.blocks.some((b) => b.table && b.table.rows[0][3] === 'a'.repeat(64)));
  assert.ok(JSON.stringify(notes).includes('one code'), 'Markdown made plain');
  const bare = notesOutline(rel([f('ooa-customer-1.0.0.zip')], 'Only a summary.'));
  assert.ok(JSON.stringify(bare).includes('None known.'));
  assert.ok(JSON.stringify(upgradeOutline(r)).includes('Run the database step.'));
  assert.ok(JSON.stringify(upgradeOutline(rel([], ''))).includes('no special upgrade steps'));
  const deck = deckOutline(r);
  assert.equal(deck.slides[0].title, 'Faster runs');
  assert.equal(deck.slides.at(-1).title, 'Get it');
});

test('the installation guide shows only the parts for the files the release has', () => {
  const tpl = '# A\n\n<!-- if setup -->setup {{setupFile}}<!-- end --><!-- if nojava -->nojava {{noJavaFile}}<!-- end --><!-- if nojava-only -->only<!-- end -->';
  const both = JSON.stringify(installOutline(rel([f('ooa-setup-1.0.0.zip'), f('ooa-customer-1.0.0.zip')]), tpl));
  assert.ok(both.includes('setup ooa-setup-1.0.0.zip') && both.includes('nojava ooa-customer-1.0.0.zip') && !both.includes('only'));
  const noJava = JSON.stringify(installOutline(rel([f('ooa-customer-1.0.0.zip')]), tpl));
  assert.ok(!noJava.includes('setup ') && noJava.includes('only'));
});

test('a document the team attached wins over the made one, format by format, and leaves the downloads list', () => {
  assert.deepEqual(teamDocument('OOA-1.0.0-Release-Notes.pdf'), { doc: 'notes', fmt: 'pdf' });
  assert.equal(teamDocument('release-notes.txt'), null);
  assert.equal(kindOf('ooa-1.0.0-release-notes.pdf').platform, 'reldocs');
  const r = rel([f('ooa-setup-1.0.0.zip'), f('release-notes-1.0.0.pdf')]);
  const made = new Map([['notes.pdf', { size: 1, pages: 2 }], ['notes.docx', { size: 3 }]]);
  const [notes] = documentsFor(r, made);
  assert.deepEqual(notes.formats.map((x) => [x.fmt, x.team, x.href]), [['pdf', true, 'https://x/release-notes-1.0.0.pdf'], ['docx', false, '/documents/v1.0.0/ooa-1.0.0-release-notes.docx']]);
});

test('every document is made, and made byte for byte the same twice', async () => {
  const r = rel([f('ooa-setup-1.0.0.zip', 'b'.repeat(64)), f('ooa-customer-1.0.0.zip')], NOTES);
  const a = await mkdtemp(join(tmpdir(), 'ooa-doc-'));
  const b = await mkdtemp(join(tmpdir(), 'ooa-doc-'));
  try {
    const made = await makeDocuments(r, a);
    await new Promise((res) => setTimeout(res, 1100));
    await makeDocuments(r, b);
    const names = (await readdir(join(a, 'documents/v1.0.0'))).sort();
    assert.equal(names.length, 8);
    assert.equal(made.size, 8);
    assert.ok(made.get('notes.pdf').pages >= 1);
    for (const n of names) assert.ok((await readFile(join(a, 'documents/v1.0.0', n))).equals(await readFile(join(b, 'documents/v1.0.0', n))), n);
    const pdf = await readFile(join(a, 'documents/v1.0.0/ooa-1.0.0-release-notes.pdf'));
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    const docx = await readFile(join(a, 'documents/v1.0.0/ooa-1.0.0-release-notes.docx'));
    assert.equal(docx.subarray(0, 2).toString(), 'PK');
  } finally { await rm(a, { recursive: true, force: true }); await rm(b, { recursive: true, force: true }); }
});
