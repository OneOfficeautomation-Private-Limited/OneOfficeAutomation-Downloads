// The four release documents every release offers, and where each one comes from. The build makes each one in each
// format (src/docs/); where the team attached its own file to the GitHub release (a name like release-notes*.pdf),
// that file is offered in place of the made one for that format.
import { releaseSlug, versionOf } from './model.mjs';

export const FORMATS = {
  pdf: { label: 'PDF', type: 'application/pdf' },
  docx: { label: 'Word', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  pptx: { label: 'PowerPoint', type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
};

export const DOCUMENTS = [
  { id: 'notes', title: 'Release notes', file: 'release-notes', formats: ['pdf', 'docx'], team: /release[-_ ]?notes/i,
    desc: "What's new, fixes, known issues, the files and their checksums." },
  { id: 'install', title: 'Installation guide', file: 'installation-guide', formats: ['pdf', 'docx'], team: /install(ation)?[-_ ]?guide/i,
    desc: 'What you need, the install steps, adding your licence.' },
  { id: 'deck', title: "What's new deck", file: 'whats-new', formats: ['pptx', 'pdf'], team: /whats?[-_ ]?new|deck/i,
    desc: 'The highlights of the release for partners and customers.' },
  { id: 'upgrade', title: 'Upgrade notes', file: 'upgrade-notes', formats: ['pdf', 'docx'], team: /upgrade[-_ ]?notes/i,
    desc: 'Moving from an earlier version: what changes and the steps.' },
];

const EXT = /\.(pdf|docx|pptx)$/i;

/** A release file that is one of the release documents, written by the team: {doc, fmt}, or null. */
export function teamDocument(name) {
  const m = EXT.exec(name);
  if (!m) return null;
  const doc = DOCUMENTS.find((d) => d.team.test(name));
  return doc && doc.formats.includes(m[1].toLowerCase()) ? { doc: doc.id, fmt: m[1].toLowerCase() } : null;
}

/** The folder of a release's made documents, under the site root. */
export const documentsDir = (r) => `documents/${releaseSlug(r.tag)}`;

/** The file name of a made document: ooa-0.2.0-release-notes.pdf. */
export const madeName = (r, doc, fmt) => `ooa-${versionOf(r).replace(/[^A-Za-z0-9._-]+/g, '-')}-${doc.file}.${fmt}`;

/**
 * The release's documents for the pages: [{id, title, desc, formats: [{fmt, label, href, size, pages, team}]}].
 * `made` holds what the build made: Map "doc.fmt" → {size, pages}. Team files win, format by format.
 */
export function documentsFor(r, made = new Map()) {
  const team = new Map();
  for (const f of r.files) {
    const t = teamDocument(f.name);
    if (t && !team.has(`${t.doc}.${t.fmt}`)) team.set(`${t.doc}.${t.fmt}`, f);
  }
  return DOCUMENTS.map((doc) => ({
    id: doc.id, title: doc.title, desc: doc.desc,
    formats: doc.formats.map((fmt) => {
      const own = team.get(`${doc.id}.${fmt}`);
      if (own) return { fmt, label: FORMATS[fmt].label, href: own.url, size: own.size, pages: null, team: true };
      const m = made.get(`${doc.id}.${fmt}`);
      return m ? { fmt, label: FORMATS[fmt].label, href: `/${documentsDir(r)}/${madeName(r, doc, fmt)}`, size: m.size, pages: m.pages ?? null, team: false } : null;
    }).filter(Boolean),
  })).filter((d) => d.formats.length);
}
