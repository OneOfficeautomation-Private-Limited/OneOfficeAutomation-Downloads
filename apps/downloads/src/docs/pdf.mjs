// PDF writer for the release documents (A4) and the deck (16:9), in the portals' look: navy band, Poppins headings,
// Inter text, the logo. The info dates are the release date, so the same release gives the same bytes every build.
import PDFDocument from 'pdfkit';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const BRAND = fileURLToPath(new URL('../../../../packages/brand/brand/', import.meta.url));
export const COLORS = { navy: '#1F2A5C', navyDeep: '#172048', blue: '#1F74C9', blueDark: '#174BA6', sky: '#8FB8FF',
  ink: '#1B2350', muted: '#4A5175', line: '#DFE4F3', soft: '#F4F6FD', white: '#FFFFFF' };
const LOGO = `${BRAND}apple-touch-icon.png`;
const FONTS = `${dirname(createRequire(import.meta.url).resolve('@fontsource/poppins/package.json'))}/../`;

function newDoc({ size, layout, title, subject, date }) {
  const d = new Date(date || '2026-01-01T00:00:00Z');
  const doc = new PDFDocument({ size, layout, margin: 0, bufferPages: true, autoFirstPage: true,
    info: { Title: title, Subject: subject, Author: 'ONEOFFICEAUTOMATION', Creator: 'downloads.oneofficeautomation.com', Producer: 'ONEOFFICEAUTOMATION', CreationDate: d, ModDate: d } });
  // static WOFF files from the @fontsource packages (OFL): PDFKit cannot embed the brand's WOFF2 files (a middle dot
  // breaks them) or its variable Inter
  doc.registerFont('body', `${FONTS}inter/files/inter-latin-400-normal.woff`);
  doc.registerFont('head', `${FONTS}poppins/files/poppins-latin-600-normal.woff`);
  doc.registerFont('bold', `${FONTS}poppins/files/poppins-latin-700-normal.woff`);
  doc.registerFont('label', `${FONTS}poppins/files/poppins-latin-500-normal.woff`);
  return doc;
}

const finish = (doc) => new Promise((resolve) => {
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => resolve(Buffer.concat(chunks)));
  doc.end();
});

/** A document outline (content.mjs) as an A4 PDF. Returns {buffer, pages}. */
export async function outlinePdf(o) {
  const doc = newDoc({ size: 'A4', title: `${o.title} · ${o.subtitle}`, subject: o.title, date: o.date });
  const W = doc.page.width, M = 56, CW = W - 2 * M, BOTTOM = doc.page.height - 64;
  // the band
  doc.rect(0, 0, W, 150).fill(COLORS.navy);
  doc.roundedRect(M, 34, 40, 40, 8).fill(COLORS.white);
  doc.image(LOGO, M + 4, 38, { width: 32 });
  doc.font('bold').fontSize(11).fillColor(COLORS.white).text('ONEOFFICEAUTOMATION', M + 52, 49, { characterSpacing: 0.6 });
  doc.font('label').fontSize(10).fillColor(COLORS.sky).text(o.title.toUpperCase(), M, 92, { characterSpacing: 1 });
  doc.font('bold').fontSize(22).fillColor(COLORS.white).text(o.subtitle, M, 106);
  // the facts
  let y = 172;
  const cols = Math.min(o.meta.length, 5);
  const cw = CW / cols;
  o.meta.slice(0, 5).forEach(([k, v], i) => {
    doc.font('label').fontSize(8).fillColor(COLORS.muted).text(k.toUpperCase(), M + i * cw, y, { width: cw - 8, characterSpacing: 0.5 });
    doc.font('head').fontSize(10.5).fillColor(COLORS.ink).text(v, M + i * cw, y + 13, { width: cw - 8 });
  });
  y += 44;
  doc.moveTo(M, y).lineTo(W - M, y).lineWidth(1).strokeColor(COLORS.line).stroke();
  y += 18;

  const room = (h) => { if (y + h > BOTTOM) { doc.addPage(); y = 56; } };
  const para = (text, opts = {}) => {
    doc.font(opts.font || 'body').fontSize(opts.size || 10.5).fillColor(opts.color || COLORS.ink);
    const h = doc.heightOfString(text, { width: opts.width || CW, lineGap: 3 });
    room(h);
    doc.text(text, opts.x || M, y, { width: opts.width || CW, lineGap: 3 });
    y += h + (opts.after ?? 8);
  };
  for (const b of o.blocks) {
    if (b.h) { room(40); y += 6; doc.font('head').fontSize(14).fillColor(COLORS.navy).text(b.h, M, y, { width: CW }); y += 24; }
    else if (b.p) para(b.p);
    else if (b.ul || b.ol) {
      (b.ul || b.ol).forEach((item, i) => {
        doc.font('body').fontSize(10.5);
        const h = doc.heightOfString(item, { width: CW - 18, lineGap: 3 });
        room(h);
        doc.fillColor(COLORS.blue).font(b.ol ? 'head' : 'body').text(b.ol ? `${i + 1}.` : '•', M, y, { width: 16 });
        doc.fillColor(COLORS.ink).font('body').text(item, M + 18, y, { width: CW - 18, lineGap: 3 });
        y += h + 5;
      });
      y += 4;
    } else if (b.code) {
      doc.font('Courier').fontSize(9);
      const h = doc.heightOfString(b.code, { width: CW - 24, lineGap: 2 }) + 20;
      room(h);
      doc.roundedRect(M, y, CW, h, 6).fill(COLORS.navyDeep);
      doc.fillColor('#E8ECF8').font('Courier').fontSize(9).text(b.code, M + 12, y + 10, { width: CW - 24, lineGap: 2 });
      y += h + 10;
    } else if (b.table) y = table(doc, b.table, { M, CW, y, BOTTOM, newPage: () => { doc.addPage(); return 56; } });
  }
  // the footer on every page
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i);
    const fy = doc.page.height - 40;
    doc.moveTo(M, fy - 8).lineTo(W - M, fy - 8).lineWidth(0.5).strokeColor(COLORS.line).stroke();
    doc.font('body').fontSize(8).fillColor(COLORS.muted)
      .text(`${o.subtitle} · ${o.title}`, M, fy, { width: CW / 2, lineBreak: false })
      .text(`Page ${i + 1} of ${range.count}`, M + CW / 2, fy, { width: CW / 2, align: 'right', lineBreak: false });
  }
  return { buffer: await finish(doc), pages: range.count };
}

function table(doc, t, { M, CW, y, BOTTOM, newPage }) {
  const widths = t.head.length === 4 ? [0.27, 0.27, 0.1, 0.36] : t.head.map(() => 1 / t.head.length);
  const xs = widths.reduce((a, w, i) => [...a, a[i] + w * CW], [M]);
  const pad = 6;
  const fontFor = (c, head) => (head ? ['label', 8] : (t.mono || []).includes(c) ? ['Courier', 7.5] : ['body', 9]);
  const rowH = (cells, head) => Math.max(...cells.map((c, i) => { const [f, s] = fontFor(i, head); doc.font(f).fontSize(s); return doc.heightOfString(String(c), { width: widths[i] * CW - 2 * pad }); })) + 2 * pad;
  const draw = (cells, head) => {
    const h = rowH(cells, head);
    if (y + h > BOTTOM) y = newPage();
    if (head) doc.rect(M, y, CW, h).fill(COLORS.soft);
    cells.forEach((c, i) => { const [f, s] = fontFor(i, head); doc.font(f).fontSize(s).fillColor(head ? COLORS.muted : COLORS.ink).text(String(c), xs[i] + pad, y + pad, { width: widths[i] * CW - 2 * pad }); });
    y += h;
    doc.moveTo(M, y).lineTo(M + CW, y).lineWidth(0.5).strokeColor(COLORS.line).stroke();
  };
  draw(t.head, true);
  for (const r of t.rows) draw(r, false);
  return y + 12;
}

/** The deck (content.mjs deckOutline) as a 16:9 PDF, one page per slide, the same layout as the PowerPoint. */
export async function deckPdf(d) {
  const doc = newDoc({ size: [960, 540], title: `${d.title} · ${d.subtitle}`, subject: "What's new", date: d.date });
  const W = 960, H = 540;
  // title slide
  doc.rect(0, 0, W, H).fill(COLORS.navy);
  doc.roundedRect(64, 64, 56, 56, 10).fill(COLORS.white);
  doc.image(LOGO, 70, 70, { width: 44 });
  doc.font('bold').fontSize(14).fillColor(COLORS.white).text('ONEOFFICEAUTOMATION', 136, 84, { characterSpacing: 0.8 });
  doc.font('label').fontSize(16).fillColor(COLORS.sky).text("WHAT'S NEW", 64, 250, { characterSpacing: 2 });
  doc.font('bold').fontSize(44).fillColor(COLORS.white).text(d.title, 64, 276, { width: W - 128 });
  doc.font('body').fontSize(18).fillColor('#DFE6F5').text(d.subtitle, 64, 340, { width: W - 128 });
  d.slides.forEach((s, i) => {
    doc.addPage({ size: [960, 540], margin: 0 });
    doc.rect(0, 0, W, 96).fill(COLORS.navy);
    doc.font('bold').fontSize(26).fillColor(COLORS.white).text(s.title, 64, 32, { width: W - 200, lineBreak: false, ellipsis: true });
    doc.roundedRect(W - 96, 28, 40, 40, 8).fill(COLORS.white);
    doc.image(LOGO, W - 92, 32, { width: 32 });
    let y = 136;
    for (const b of s.bullets) {
      doc.font('body').fontSize(20);
      const h = doc.heightOfString(b, { width: W - 168, lineGap: 4 });
      doc.circle(76, y + 12, 5).fill(COLORS.blue);
      doc.fillColor(COLORS.ink).text(b, 96, y, { width: W - 168, lineGap: 4 });
      y += h + 18;
    }
    doc.font('body').fontSize(11).fillColor(COLORS.muted).text(`${d.title} · ${i + 2}`, 64, H - 36, { width: W - 128, align: 'right', lineBreak: false });
  });
  const pages = doc.bufferedPageRange().count;
  return { buffer: await finish(doc), pages };
}
