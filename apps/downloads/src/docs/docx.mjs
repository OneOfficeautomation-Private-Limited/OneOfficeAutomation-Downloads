// Word writer for the release documents: the same outline as the PDF, in fonts every computer has (Arial, Courier
// New), the portals' navy and blue, the logo in the heading. Re-packed with the release date (stable.mjs).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AlignmentType, BorderStyle, Document, Footer, ImageRun, LevelFormat, Packer, PageNumber, Paragraph, ShadingType,
  Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { stableZip } from './stable.mjs';

const LOGO = readFileSync(fileURLToPath(new URL('../../../../packages/brand/brand/apple-touch-icon.png', import.meta.url)));
const NAVY = '1F2A5C', BLUE = '1F74C9', INK = '1B2350', MUTED = '4A5175', LINE = 'DFE4F3', SOFT = 'F4F6FD';
const FONT = 'Arial', MONO = 'Courier New';

const run = (text, o = {}) => new TextRun({ text, font: o.mono ? MONO : FONT, size: o.size ?? 21, bold: o.bold, color: o.color ?? INK, characterSpacing: o.spacing });
const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: LINE };

function table(t) {
  const widths = t.head.length === 4 ? [27, 27, 10, 36] : t.head.map(() => Math.floor(100 / t.head.length));
  const cell = (text, i, head) => new TableCell({
    width: { size: widths[i], type: WidthType.PERCENTAGE },
    shading: head ? { type: ShadingType.CLEAR, color: 'auto', fill: SOFT } : undefined,
    margins: { top: 80, bottom: 80, left: 100, right: 100 },
    borders: { top: cellBorder, bottom: cellBorder, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } },
    children: [new Paragraph({ children: [run(String(text), head ? { size: 16, bold: true, color: MUTED } : { size: (t.mono || []).includes(i) ? 15 : 18, mono: (t.mono || []).includes(i) })] })],
  });
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({ tableHeader: true, children: t.head.map((h, i) => cell(h, i, true)) }), ...t.rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, i, false)) }))] });
}

/** A document outline (content.mjs) as a Word file. */
export async function outlineDocx(o) {
  const children = [
    new Paragraph({ children: [new ImageRun({ type: 'png', data: LOGO, transformation: { width: 40, height: 40 } }), run('  ONEOFFICEAUTOMATION', { bold: true, color: NAVY, size: 22, spacing: 12 })], spacing: { after: 240 } }),
    new Paragraph({ children: [run(o.title.toUpperCase(), { bold: true, color: BLUE, size: 20, spacing: 20 })] }),
    new Paragraph({ children: [run(o.subtitle, { bold: true, color: NAVY, size: 44 })], spacing: { after: 200 } }),
    ...o.meta.map(([k, v]) => new Paragraph({ children: [run(`${k}: `, { color: MUTED, size: 19 }), run(v, { bold: true, size: 19 })], spacing: { after: 40 } })),
    new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 8 } }, spacing: { after: 200 } }),
  ];
  let list = 0;
  for (const b of o.blocks) {
    if (b.h) children.push(new Paragraph({ children: [run(b.h, { bold: true, color: NAVY, size: 28 })], spacing: { before: 240, after: 100 }, keepNext: true }));
    else if (b.p) children.push(new Paragraph({ children: [run(b.p)], spacing: { after: 120, line: 300 } }));
    else if (b.ul) b.ul.forEach((t) => children.push(new Paragraph({ children: [run(t)], bullet: { level: 0 }, spacing: { after: 60, line: 290 } })));
    else if (b.ol) { list += 1; b.ol.forEach((t) => children.push(new Paragraph({ children: [run(t)], numbering: { reference: 'steps', level: 0, instance: list }, spacing: { after: 60, line: 290 } }))); }
    else if (b.code) b.code.split('\n').forEach((l, i, all) => children.push(new Paragraph({ children: [run(l || ' ', { mono: true, size: 18 })],
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'EEF2FC' }, spacing: { before: i ? 0 : 80, after: i === all.length - 1 ? 160 : 0 } })));
    else if (b.table) { children.push(table(b.table)); children.push(new Paragraph({ spacing: { after: 120 } })); }
  }
  const doc = new Document({
    creator: 'ONEOFFICEAUTOMATION', title: `${o.title} · ${o.subtitle}`, description: o.title,
    numbering: { config: [{ reference: 'steps', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.START, style: { paragraph: { indent: { left: 400, hanging: 300 } } } }] }] },
    styles: { default: { document: { run: { font: FONT, size: 21, color: INK } } } },
    sections: [{
      properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [
        run(`${o.subtitle} · ${o.title} · Page `, { size: 16, color: MUTED }),
        new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: MUTED }),
      ] })] }) },
      children,
    }],
  });
  return stableZip(await Packer.toBuffer(doc), new Date(o.date || '2026-01-01T00:00:00Z'));
}
