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

// ---- Release notes in sections, for the pages and the made documents ----

/** Section titles the release text may use, as "**Title**" on its own line or as a "#" heading. */
const SECTIONS = [
  ['highlights', /^highlights?\b/i],
  ['whatsNew', /^(what'?s new|what changed|new|changes)\b/i],
  ['fixed', /^(fixed|fixes|bug ?fixes)\b/i],
  ['knownIssues', /^known issues?\b/i],
  ['upgrade', /^(upgrad(e|ing)|moving from)\b/i],
];

/** A heading line: "**Title**" alone, or "# Title". Its text, or null. */
function headingOf(line) {
  const m = /^\s*\*\*([^*]+?)\*\*:?\s*$/.exec(line) || /^\s*#{1,6}\s+(.+?)\s*$/.exec(line);
  return m ? m[1].replace(/:$/, '').trim() : null;
}

/**
 * The release text in sections. Every part is a list of items (a list line or a paragraph), Markdown kept:
 * intro (before any section), highlights, whatsNew, fixed, knownIssues, upgrade; plus the "**Install:**" paragraph and
 * the "Built from" line as they are. A section title the site does not know goes to intro with its items.
 */
export function noteSections(text) {
  const out = { intro: [], highlights: [], whatsNew: [], fixed: [], knownIssues: [], upgrade: [], install: '', built: '' };
  let cur = 'intro';
  for (const block of String(text || '').replace(/\r\n/g, '\n').split(/\n\s*\n/)) {
    const t = block.trim();
    if (!t) continue;
    if (/^\*\*Install:?\*\*/i.test(t)) { out.install = t; continue; }
    if (/^Built from /i.test(t)) { out.built = t; continue; }
    let para = [];
    const flush = () => { if (para.length) out[cur].push(para.join(' ')); para = []; };
    for (const line of t.split('\n')) {
      const head = headingOf(line);
      const li = /^\s*[-*+]\s+(.*)$/.exec(line);
      if (head !== null) {
        flush();
        const hit = SECTIONS.find(([, re]) => re.test(head));
        cur = hit ? hit[0] : 'intro';
        if (!hit) out.intro.push(`**${head}**`);
      } else if (li) { flush(); out[cur].push(li[1].trim()); }
      else para.push(line.trim());
    }
    flush();
  }
  return out;
}

/** Release-notes Markdown as plain text for the documents: no stars or backticks; a link becomes "text (address)". */
export function plain(s) {
  return String(s).replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '$1 ($2)');
}
