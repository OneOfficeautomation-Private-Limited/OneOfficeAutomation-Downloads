// Facts about a release that pages and feeds share: its version, version line and the address of its own page.

export const versionOf = (r) => r.version || r.tag.replace(/^v/, '').replace(/-preview$/, '');

/** The folder of a release's own page under /releases/: its tag, anything but letters, digits, dot, dash and underscore
 *  made a dash (so a tag can never climb out of the folder). */
export function releaseSlug(tag) {
  return String(tag).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '') || 'release';
}
export const releaseHref = (r) => `/releases/${releaseSlug(r.tag)}/`;

/** "0.3" from "0.3.0": the version line a release belongs to (the whole version when it is not numbered that way). */
export function versionLine(r) {
  const m = /^(\d+)\.(\d+)/.exec(versionOf(r));
  return m ? `${m[1]}.${m[2]}` : versionOf(r);
}
export const lineLabel = (l) => (/^\d+\.\d+$/.test(l) ? `${l}.x` : l);
