// What each release file is, from its name. Unknown names still show, under "Other files", so a new kind of file is
// never hidden; add a rule here to give it a proper label.
const RULES = [
  { re: /^ooa-setup-.+\.zip$/i, group: 'install', order: 1, label: 'Setup package for Windows, Java 21 included (recommended)' },
  { re: /^ooa-.+\.msi$/i, group: 'install', order: 2, label: 'Windows installer (MSI)' },
  { re: /^ooa-customer-.+\.zip$/i, group: 'install', order: 3, label: 'Product without Java, for Linux or any OS (needs Java 21 installed)' },
  { re: /studio/i, group: 'install', order: 4, label: 'Studio (desktop designer)' },
  { re: /(extension|\.crx$|\.xpi$)/i, group: 'install', order: 5, label: 'Browser extension' },
  { re: /docflow/i, group: 'install', order: 6, label: 'DocFlow document service' },
  { re: /onechat/i, group: 'install', order: 7, label: 'OneChat assistant service' },
  { re: /(helm|chart).*\.tgz$/i, group: 'install', order: 8, label: 'Helm chart (Kubernetes)' },
  { re: /docs.*\.(zip|tgz)$/i, group: 'install', order: 9, label: 'Offline documentation' },
  { re: /\.manifest\.json$/i, group: 'check', order: 1, label: 'Signed manifest (for ooa release verify)' },
  { re: /sbom.*\.json$/i, group: 'check', order: 2, label: 'Software bill of materials (CycloneDX)' },
];

export const GROUPS = [
  { id: 'install', title: 'Install' },
  { id: 'check', title: 'Check the download' },
  { id: 'other', title: 'Other files' },
];

export function kindOf(name) {
  for (const r of RULES) if (r.re.test(name)) return { group: r.group, order: r.order, label: r.label };
  return { group: 'other', order: 99, label: '' };
}
