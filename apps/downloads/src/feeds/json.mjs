// releases.json and latest.json for scripts.

/** Same shape as the product's releases.json (ooa release page), so scripts written for one read the other. */
export function releasesJson(releases) {
  return `${JSON.stringify(releases.map((r) => ({
    tag: r.tag, name: r.name, published: r.published, preview: r.preview, signed_manifest: r.signedManifest, page: r.page,
    files: r.files.map((f) => ({ name: f.name, size: f.size, url: f.url ?? null, ...(f.sha256 ? { sha256: f.sha256 } : {}), requires: f.requires, ...(f.get ? { get: f.get } : {}) })),
  })), null, 2)}\n`;
}

export function latestJson(releases, generatedAt) {
  const pick = (r) => (r ? { tag: r.tag, version: r.version, published: r.published, signed_manifest: r.signedManifest } : null);
  return `${JSON.stringify({ generated: generatedAt, latest: pick(releases.find((r) => !r.preview)), preview: pick(releases.find((r) => r.preview)) }, null, 2)}\n`;
}

/** stats.json: how often each file was downloaded, as GitHub counts it. static/dl.js shows the counts to admins only. */
export function statsJson(releases) {
  return `${JSON.stringify(Object.fromEntries(releases.map((r) => [r.tag, Object.fromEntries(r.files.map((f) => [f.name, f.downloads ?? 0]))])), null, 2)}\n`;
}
