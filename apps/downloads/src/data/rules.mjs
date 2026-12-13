// Who may download a release file: the `requires` rule the signed manifest gives it (platform/cli ReleaseCommand,
// `ooa release sign --requires`). The same four words the Licenses portal's entitlements answer is read against
// (Licenses: src/modules/entitlements/contract.md):
//   public        everyone signed in (manifests, checksums, the software bill of materials)
//   any-licence   any licence in force (the default: a file the manifest gives no rule, or a release without a signed manifest)
//   edition:X     a licence of edition X (Community, Standard, Enterprise)
//   feature:Y     a licence that has feature Y
// Staff and the portal's admins pass every rule. The sign-in service checks the rule again on every download
// (deploy/vps/sso-gate/downloads.mjs): what the page shows is a help, never the check.

export const DEFAULT_RULE = 'any-licence';
const RULE_RE = /^(public|any-licence|edition:[A-Za-z][A-Za-z0-9_-]{0,39}|feature:[a-z][a-z0-9_.-]{0,39})$/;

/** The rule as written, or the default when it is missing or not one of the four words. */
export const ruleOf = (v) => (typeof v === 'string' && RULE_RE.test(v.trim()) ? v.trim() : DEFAULT_RULE);

/** The product's feature names, as people read them. */
const FEATURE_LABEL = {
  workflows: 'Workflows', ai_agents: 'AI agents', event_subscriptions: 'Event subscriptions', git_sync: 'Git sync',
  insights_business: 'Business insights', sso: 'Single sign-on',
};

/** A few words for the page: "Any licence", "Enterprise licence", "Licence with Workflows", "Everyone signed in". */
export function ruleLabel(rule) {
  const r = ruleOf(rule);
  if (r === 'public') return 'Everyone signed in';
  if (r === 'any-licence') return 'Any licence';
  const [kind, name] = r.split(':');
  if (kind === 'edition') return `${name.charAt(0).toUpperCase()}${name.slice(1)} licence`;
  return `Licence with ${FEATURE_LABEL[name] ?? name.replace(/_/g, ' ')}`;
}

/** The rule a release file carries (data/github.mjs sets it), or the one its name gives. */
export const ruleFor = (f) => (f.requires ? ruleOf(f.requires) : fileRule(f.name));

/** The rule of a release file: the signed manifest's entry when there is one; the manifest itself is open to all. */
export function fileRule(name, entry) {
  if (/\.manifest\.json$/i.test(name)) return 'public';
  return ruleOf(entry?.requires);
}
