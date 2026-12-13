// What each release file is, from its name. Unknown names still show, under "Other files", so a new kind of file is
// never hidden; add a rule here to give it a proper label.
//   group:    install / check / other (the older three-way split)
//   platform: which download card on the home page the file goes on (see PLATFORMS)
//   main:     the file the big "Download" button points at when the release has it
//   product:  the product the file belongs to (the releases list groups by it); the main product when not given
const RULES = [
  { re: /(release[-_ ]?notes|install(ation)?[-_ ]?guide|whats?[-_ ]?new|upgrade[-_ ]?notes).*\.(pdf|docx|pptx)$/i, group: 'docs', platform: 'reldocs', order: 1, label: 'Release document' },
  { re: /^ooa-setup-.+\.zip$/i, group: 'install', platform: 'windows', order: 1, main: true, label: 'Setup package for Windows, Java 21 included', short: 'Setup package', for: 'Windows, Java 21 included' },
  { re: /^ooa-.+\.msi$/i, group: 'install', platform: 'windows', order: 2, label: 'Windows installer (MSI)', short: 'Windows installer (MSI)', for: 'Windows; not in the signed manifest' },
  { re: /^ooa-customer-.+\.zip$/i, group: 'install', platform: 'anyos', order: 1, label: 'Product without Java, for Linux or any OS (needs Java 21 installed)', short: 'Product without Java', for: 'Linux or any OS (Java 21 needed)' },
  { re: /studio/i, group: 'install', platform: 'addons', order: 1, label: 'Studio (desktop designer)', product: 'Studio' },
  { re: /(extension|\.crx$|\.xpi$)/i, group: 'install', platform: 'addons', order: 2, label: 'Browser extension', product: 'Browser extension' },
  { re: /docflow/i, group: 'install', platform: 'addons', order: 3, label: 'DocFlow document service', product: 'DocFlow' },
  { re: /onechat/i, group: 'install', platform: 'addons', order: 4, label: 'OneChat assistant service', product: 'OneChat' },
  { re: /(helm|chart).*\.tgz$/i, group: 'install', platform: 'containers', order: 1, label: 'Helm chart (Kubernetes)' },
  { re: /(docker|container|oci).*\.(tar|tar\.gz|tgz)$/i, group: 'install', platform: 'containers', order: 2, label: 'Container image (Docker)' },
  { re: /docs.*\.(zip|tgz)$/i, group: 'install', platform: 'docs', order: 1, label: 'Offline documentation' },
  { re: /\.manifest\.json$/i, group: 'check', platform: 'check', order: 1, label: 'Signed manifest (for ooa release verify)' },
  { re: /sbom.*\.json$/i, group: 'check', platform: 'check', order: 2, label: 'Software bill of materials (CycloneDX)' },
];

/** The main product: every file that names no other product. */
export const PRODUCT = 'ONEOFFICEAUTOMATION';

export const GROUPS = [
  { id: 'install', title: 'Install' },
  { id: 'check', title: 'Check the download' },
  { id: 'other', title: 'Other files' },
];

/** The download cards, in page order. `icon` names a drawing in render.mjs. */
export const PLATFORMS = [
  { id: 'windows', title: 'Windows', icon: 'windows', desc: 'For Windows computers and servers.' },
  { id: 'anyos', title: 'Linux or any OS', icon: 'terminal', desc: 'For any system that has Java 21.' },
  { id: 'containers', title: 'Docker and Kubernetes', icon: 'box', desc: 'For container platforms.' },
  { id: 'addons', title: 'Add-ons and services', icon: 'plug', desc: 'Installed next to the product.' },
  { id: 'reldocs', title: 'Release documents', icon: 'book', desc: 'Notes, guides and slides for this release.' },
  { id: 'docs', title: 'Documentation', icon: 'book', desc: 'To read without an internet connection.' },
  { id: 'check', title: 'Check the download', icon: 'shield', desc: 'Proves a file is the one we published.' },
  { id: 'other', title: 'Other files', icon: 'file', desc: 'Also attached to this release.' },
];

const INSTALLABLE = new Set(['windows', 'anyos', 'containers', 'addons']);

export function kindOf(name) {
  for (const r of RULES) if (r.re.test(name)) return { group: r.group, platform: r.platform, order: r.order, main: Boolean(r.main), label: r.label, short: r.short || r.label, for: r.for || PLATFORMS.find((p) => p.id === r.platform).title, product: r.product || PRODUCT };
  return { group: 'other', platform: 'other', order: 99, main: false, label: '', short: '', for: 'Other files', product: PRODUCT };
}

/** The release's files on their cards, [{platform, files}], in PLATFORMS order. Empty cards are left out; no file is ever added. */
export function byPlatform(files) {
  const withKind = files.map((f) => ({ ...f, kind: kindOf(f.name) }));
  return PLATFORMS.map((platform) => ({
    platform,
    files: withKind.filter((f) => f.kind.platform === platform.id).sort((a, b) => a.kind.order - b.kind.order || a.name.localeCompare(b.name)),
  })).filter((c) => c.files.length);
}

/** The file the big button downloads: the setup package when the release has one, else its first installable file, else null. */
export function mainFile(files) {
  const install = byPlatform(files).filter((c) => INSTALLABLE.has(c.platform.id)).flatMap((c) => c.files);
  return install.find((f) => f.kind.main) || install[0] || null;
}
