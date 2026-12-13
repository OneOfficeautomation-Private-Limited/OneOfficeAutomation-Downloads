// PowerPoint writer for the what's-new deck (16:9): a navy title slide, then one slide per highlight or group of
// changes, with the logo on each. Arial, so it looks the same on any computer. Re-packed with the release date.
import { fileURLToPath } from 'node:url';
import pptxgen from 'pptxgenjs';
import { stableZip } from './stable.mjs';

const LOGO = fileURLToPath(new URL('../../../../packages/brand/brand/apple-touch-icon.png', import.meta.url));
const NAVY = '1F2A5C', SKY = '8FB8FF', INK = '1B2350', MUTED = '4A5175', WHITE = 'FFFFFF';
const FONT = 'Arial';

/** The deck (content.mjs deckOutline) as a PowerPoint file. */
export async function deckPptx(d) {
  const p = new pptxgen();
  p.layout = 'LAYOUT_16x9'; // 10 x 5.625 in
  p.author = 'ONEOFFICEAUTOMATION';
  p.company = 'ONEOFFICEAUTOMATION';
  p.title = `${d.title} · ${d.subtitle}`;
  p.subject = "What's new";

  const logo = (s, x, y, w) => {
    s.addShape(p.ShapeType.roundRect, { x, y, w, h: w, fill: { color: WHITE }, line: { color: WHITE }, rectRadius: 0.08 });
    s.addImage({ path: LOGO, x: x + w * 0.1, y: y + w * 0.1, w: w * 0.8, h: w * 0.8 });
  };

  const t = p.addSlide();
  t.background = { color: NAVY };
  logo(t, 0.6, 0.6, 0.55);
  t.addText('ONEOFFICEAUTOMATION', { x: 1.3, y: 0.62, w: 6, h: 0.5, fontFace: FONT, fontSize: 14, bold: true, color: WHITE, charSpacing: 1 });
  t.addText("WHAT'S NEW", { x: 0.6, y: 2.4, w: 8.8, h: 0.4, fontFace: FONT, fontSize: 16, bold: true, color: SKY, charSpacing: 2 });
  t.addText(d.title, { x: 0.6, y: 2.8, w: 8.8, h: 0.9, fontFace: FONT, fontSize: 40, bold: true, color: WHITE, fit: 'shrink' });
  t.addText(d.subtitle, { x: 0.6, y: 3.7, w: 8.8, h: 0.5, fontFace: FONT, fontSize: 18, color: 'DFE6F5' });

  d.slides.forEach((sl, i) => {
    const s = p.addSlide();
    s.background = { color: WHITE };
    s.addShape(p.ShapeType.rect, { x: 0, y: 0, w: 10, h: 1, fill: { color: NAVY }, line: { color: NAVY } });
    s.addText(sl.title, { x: 0.6, y: 0.2, w: 8, h: 0.6, fontFace: FONT, fontSize: 26, bold: true, color: WHITE, fit: 'shrink' });
    logo(s, 9.0, 0.25, 0.5);
    s.addText(sl.bullets.map((b) => ({ text: b, options: { bullet: { indent: 18 }, breakLine: true } })),
      { x: 0.6, y: 1.35, w: 8.8, h: 3.6, fontFace: FONT, fontSize: 20, color: INK, valign: 'top', paraSpaceAfter: 10, fit: 'shrink',
        bullet: { characterCode: '25CF' } });
    s.addText(`${d.title} · ${i + 2}`, { x: 0.6, y: 5.1, w: 8.8, h: 0.3, fontFace: FONT, fontSize: 10, color: MUTED, align: 'right' });
  });
  return stableZip(await p.write({ outputType: 'nodebuffer' }), new Date(d.date || '2026-01-01T00:00:00Z'));
}
