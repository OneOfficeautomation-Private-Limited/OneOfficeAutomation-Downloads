// Release notes: a small, safe subset of Markdown (paragraphs, lists, headings, bold, code, https links).
import { esc } from './html.mjs';

/** Splits a release's text: what changed, the "**Install:**" paragraph (shown as steps instead) and the "Built from" line. */
export function splitNotes(text) {
  const out = { changes: [], install: '', built: '' };
  for (const p of String(text || '').replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const t = p.trim();
    if (!t) continue;
    if (/^\*\*Install:?\*\*/i.test(t)) out.install = t;
    else if (/^Built from /i.test(t)) out.built = t;
    else out.changes.push(t);
  }
  return { ...out, changes: out.changes.join('\n\n') };
}

export function inline(s) {
  return esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>');
}

/** Release notes as HTML. `level` is the heading level a "#" line becomes (deeper ones go one further, up to h6). */
export function notesHtml(text, { level = 3 } = {}) {
  let html = '';
  for (const block of String(text || '').replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim());
    let para = [];
    let list = [];
    const flushPara = () => { if (para.length) html += `<p>${para.map(inline).join('<br>')}</p>\n`; para = []; };
    const flushList = () => { if (list.length) html += `<ul>${list.map((l) => `<li>${inline(l)}</li>`).join('')}</ul>\n`; list = []; };
    for (const line of lines) {
      const h = /^\s*(#{1,6})\s+(.*)$/.exec(line);
      const li = /^\s*[-*+]\s+(.*)$/.exec(line);
      if (h) { flushPara(); flushList(); const n = Math.min(6, level + h[1].length - 1); html += `<h${n}>${inline(h[2])}</h${n}>\n`; }
      else if (li) { flushPara(); list.push(li[1]); }
      else { flushList(); para.push(line.trim()); }
    }
    flushPara(); flushList();
  }
  return html;
}
