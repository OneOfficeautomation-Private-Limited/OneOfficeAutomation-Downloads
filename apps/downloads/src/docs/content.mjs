// What each release document says, as an outline the format writers (pdf.mjs, docx.mjs, pptx.mjs) lay out. Every
// fact comes from the release: its version, date, files, checksums and release text. Nothing here is made up per
// release; the installation guide's fixed text is content/install-guide.md.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { kindOf, mainFile } from '../data/kinds.mjs';
import { teamDocument } from '../data/documents.mjs';
import { versionOf } from '../data/model.mjs';
import { longDay, size } from '../lib/html.mjs';
import { noteSections, plain } from '../lib/notes.mjs';

export const PRODUCT_NAME = 'ONEOFFICEAUTOMATION';
export const SITE_ADDRESS = 'downloads.oneofficeautomation.com';

/**
 * An outline: {title, subtitle, date (ISO), meta: [[label, value]], blocks}. A block is one of
 *   {h: 'Heading'}, {p: 'Text'}, {ul: ['…']}, {ol: ['…']}, {code: 'lines'}, {table: {head: [...], rows: [[...]], mono: [colIndex]}}
 * Text is plain (no Markdown).
 */
const H = (h) => ({ h });
const P = (p) => ({ p });

/** The files people install or check, in download-card order; the release documents themselves are left out. */
function filesOf(r) {
  return r.files.filter((f) => !teamDocument(f.name)).map((f) => ({ ...f, kind: kindOf(f.name) }));
}

/** "oneofficeautomation@cb808c7" from "Built from oneofficeautomation@cb808c7." */
const buildOf = (built) => (/Built from\s+(\S+?)\.?$/i.exec(built || '') || [])[1] || '';

export function releaseMeta(r) {
  const n = noteSections(r.notes);
  return [
    ['Version', versionOf(r)],
    ['Released', longDay(r.published) || 'Date not given'],
    ['Channel', r.preview ? 'Sandbox preview' : 'General release'],
    ...(buildOf(n.built) ? [['Build', buildOf(n.built)]] : []),
    ['Checksums', r.signedManifest ? 'From the signed manifest' : 'None: no valid signed manifest'],
  ];
}

const items = (list) => list.map(plain);

export function notesOutline(r) {
  const n = noteSections(r.notes);
  const v = versionOf(r);
  const files = filesOf(r);
  const blocks = [];
  if (n.intro.length) blocks.push(H('Summary'), ...items(n.intro).map(P));
  if (n.highlights.length) blocks.push(H('Highlights'), { ul: items(n.highlights) });
  blocks.push(H(`What's new in ${v}`), n.whatsNew.length ? { ul: items(n.whatsNew) } : P('The summary above describes this release.'));
  blocks.push(H('Fixed'), n.fixed.length ? { ul: items(n.fixed) } : P('No fixes are listed for this release.'));
  blocks.push(H('Known issues'), n.knownIssues.length ? { ul: items(n.knownIssues) } : P('None known.'));
  blocks.push(H('Upgrading'), P(n.upgrade.length ? `This release has upgrade steps: see the upgrade notes for ${v}.` : 'No special steps: see the upgrade notes for the usual way to move to this version.'));
  blocks.push(H('Files'), P(`Each file with its size and SHA-256. To check a file, work out its SHA-256 and compare the two, or see Verify a download on ${SITE_ADDRESS}.`));
  blocks.push(files.length ? {
    table: { head: ['File', 'What it is', 'Size', 'SHA-256'], mono: [0, 3],
      rows: files.map((f) => [f.name, f.kind.label || 'Other file', size(f.size), f.sha256 || (r.signedManifest ? 'Not in the signed manifest' : 'No signed manifest')]) },
  } : P('No files are attached to this release.'));
  return { title: 'Release notes', subtitle: `${PRODUCT_NAME} ${v}`, date: r.published, meta: releaseMeta(r), blocks };
}

const TEMPLATE = fileURLToPath(new URL('../../content/install-guide.md', import.meta.url));

/** The installation guide: the fixed text of content/install-guide.md with this release's files put in. */
export function installOutline(r, template = readFileSync(TEMPLATE, 'utf8')) {
  const files = filesOf(r);
  const setup = files.find((f) => /^ooa-setup-.+\.zip$/i.test(f.name));
  const noJava = files.find((f) => /^ooa-customer-.+\.zip$/i.test(f.name));
  const main = mainFile(files) || setup || noJava;
  const when = { setup: Boolean(setup), nojava: Boolean(noJava), 'nojava-only': Boolean(noJava) && !setup };
  const text = template
    .replace(/<!-- if ([a-z-]+) -->([\s\S]*?)<!-- end -->/g, (_, k, body) => (when[k] ? body : ''))
    .replace(/\{\{(\w+)\}\}/g, (_, k) => ({
      version: versionOf(r), mainFile: main?.name || 'FILE', setupFile: setup?.name || '', setupSize: setup ? size(setup.size) : '',
      noJavaFile: noJava?.name || '', noJavaSize: noJava ? size(noJava.size) : '',
    })[k] ?? '');
  const n = noteSections(r.notes);
  const blocks = [];
  if (n.install) blocks.push(H('In short'), P(plain(n.install).replace(/^Install:?\s*/i, '').replace(/^./, (x) => x.toUpperCase())));
  blocks.push(...markdownBlocks(text));
  return { title: 'Installation guide', subtitle: `${PRODUCT_NAME} ${versionOf(r)}`, date: r.published, meta: releaseMeta(r), blocks };
}

export function upgradeOutline(r) {
  const n = noteSections(r.notes);
  const v = versionOf(r);
  const blocks = [H(`Moving to ${v}`)];
  if (n.upgrade.length) blocks.push({ ol: items(n.upgrade) });
  else blocks.push(P(`This release lists no special upgrade steps. Install ${v} as the installation guide describes.`));
  blocks.push(H('Before you start'), { ul: [
    'Back up the database and the installation folder.',
    `Read the release notes for ${v}, and for any version you skip.`,
    `Check the download's SHA-256 against the value on ${SITE_ADDRESS}.`,
  ] });
  if (n.knownIssues.length) blocks.push(H('Known issues'), { ul: items(n.knownIssues) });
  return { title: 'Upgrade notes', subtitle: `${PRODUCT_NAME} ${v}`, date: r.published, meta: releaseMeta(r), blocks };
}

/**
 * The what's-new deck: {title, subtitle, date, slides: [{title, bullets, note}]}. A title slide, one slide per
 * highlight (or the changes, five to a slide), the fixes, and how to get it.
 */
export function deckOutline(r) {
  const n = noteSections(r.notes);
  const v = versionOf(r);
  const main = mainFile(filesOf(r));
  const slides = [];
  const chunk = (list, title) => { for (let i = 0; i < list.length; i += 5) slides.push({ title: list.length > 5 ? `${title} (${i / 5 + 1})` : title, bullets: items(list.slice(i, i + 5)) }); };
  if (n.highlights.length) for (const h of items(n.highlights)) {
    const [head, ...rest] = h.split(/:\s+/);
    slides.push(rest.length ? { title: head, bullets: [rest.join(': ')] } : { title: 'Highlight', bullets: [h] });
  }
  if (n.whatsNew.length) chunk(n.whatsNew, `What's new in ${v}`);
  if (!n.highlights.length && !n.whatsNew.length && n.intro.length) chunk(n.intro, `About ${v}`);
  if (n.fixed.length) chunk(n.fixed, 'Fixed');
  if (n.upgrade.length) slides.push({ title: 'Upgrading', bullets: [`This release has upgrade steps: read the upgrade notes for ${v} first.`] });
  slides.push({ title: 'Get it', bullets: [
    SITE_ADDRESS,
    ...(main ? [`${main.name} · ${size(main.size)}`] : []),
    r.signedManifest ? 'Each file has a SHA-256 from the signed manifest.' : 'Check each file on the Verify a download page.',
    'Release notes, installation guide and upgrade notes are on the same page.',
  ] });
  return { title: `${PRODUCT_NAME} ${v}`, subtitle: `What's new · ${longDay(r.published)}`, date: r.published, slides };
}

/** The template's Markdown: "# Heading", paragraphs, "- " and "1. " lists, ``` code. */
export function markdownBlocks(md) {
  const blocks = [];
  const parts = md.replace(/\r\n/g, '\n').split(/^```[^\n]*\n([\s\S]*?)^```\s*$/m);
  parts.forEach((part, i) => {
    if (i % 2) { blocks.push({ code: part.replace(/\n$/, '') }); return; }
    for (const chunk of part.split(/\n\s*\n/)) {
      const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.length) continue;
      let ul = [], ol = [], para = [];
      const flush = () => {
        if (para.length) blocks.push(P(para.join(' ')));
        if (ul.length) blocks.push({ ul });
        if (ol.length) blocks.push({ ol });
        para = []; ul = []; ol = [];
      };
      for (const l of lines) {
        let m;
        if ((m = /^#{1,6}\s+(.*)$/.exec(l))) { flush(); blocks.push(H(m[1])); }
        else if ((m = /^[-*]\s+(.*)$/.exec(l))) { if (para.length || ol.length) flush(); ul.push(m[1]); }
        else if ((m = /^\d+\.\s+(.*)$/.exec(l))) { if (para.length || ul.length) flush(); ol.push(m[1]); }
        else { if (ul.length || ol.length) flush(); para.push(l); }
      }
      flush();
    }
  });
  return blocks;
}
