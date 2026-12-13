// Word and PowerPoint files are zip files that carry the time they were made: in each entry's date and in
// docProps/core.xml. The deploy compares a fingerprint of the whole site every hour, so a made document must come
// out byte for byte the same from the same release. This re-packs one with the release date everywhere instead.
import JSZip from 'jszip';

const XML_TIME = /(<dcterms:(?:created|modified)[^>]*>)[^<]*(<\/dcterms:(?:created|modified)>)/g;

/** The same document with every date set to `date`, the entries in name order, packed the same way each time. */
export async function stableZip(buffer, date) {
  const zip = await JSZip.loadAsync(buffer);
  const out = new JSZip();
  const iso = date.toISOString().replace(/\.\d{3}Z$/, 'Z');
  for (const name of Object.keys(zip.files).sort()) {
    const entry = zip.files[name];
    if (entry.dir) continue;
    let data = await entry.async('nodebuffer');
    if (name === 'docProps/core.xml') data = Buffer.from(data.toString('utf8').replace(XML_TIME, `$1${iso}$2`), 'utf8');
    out.file(name, data, { date, createFolders: false });
  }
  return out.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 }, platform: 'UNIX' });
}
