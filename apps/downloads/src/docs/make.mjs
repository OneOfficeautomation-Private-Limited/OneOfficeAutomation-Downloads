// Makes a release's four documents in their formats into the site (documents/<tag>/), and says what it made, for the
// pages: Map "doc.fmt" → {size, pages}. A format the team attached to the release itself is not made.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DOCUMENTS, documentsDir, madeName, teamDocument } from '../data/documents.mjs';
import { deckOutline, installOutline, notesOutline, upgradeOutline } from './content.mjs';
import { deckPdf, outlinePdf } from './pdf.mjs';
import { outlineDocx } from './docx.mjs';
import { deckPptx } from './pptx.mjs';

const OUTLINES = { notes: notesOutline, install: installOutline, upgrade: upgradeOutline, deck: deckOutline };

async function render(docId, fmt, outline) {
  if (docId === 'deck') return fmt === 'pptx' ? { buffer: await deckPptx(outline) } : deckPdf(outline);
  return fmt === 'pdf' ? outlinePdf(outline) : { buffer: await outlineDocx(outline) };
}

export async function makeDocuments(r, out) {
  const made = new Map();
  const team = new Set(r.files.map((f) => teamDocument(f.name)).filter(Boolean).map((t) => `${t.doc}.${t.fmt}`));
  const dir = join(out, documentsDir(r));
  await mkdir(dir, { recursive: true });
  for (const doc of DOCUMENTS) {
    const outline = OUTLINES[doc.id](r);
    for (const fmt of doc.formats) {
      if (team.has(`${doc.id}.${fmt}`)) continue;
      const { buffer, pages } = await render(doc.id, fmt, outline);
      await writeFile(join(dir, madeName(r, doc, fmt)), buffer);
      made.set(`${doc.id}.${fmt}`, { size: buffer.length, pages: pages ?? null });
    }
  }
  return made;
}
