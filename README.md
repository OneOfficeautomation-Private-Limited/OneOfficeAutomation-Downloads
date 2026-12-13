# downloads.oneofficeautomation.com

Installation files for ONEOFFICEAUTOMATION releases (no licence or configuration inside), with the SHA-256 of each file from the release's signed manifest.

One of four ONEOFFICEAUTOMATION portals, each in its own repository: `OneOfficeAutomation-Docs`, `-Support`,
`-Downloads` and `-Store`. They run on the same Hostinger VPS as the main website, each with its own folder, nginx site and
HTTPS certificate, and change nothing of the main website (`OneOfficeAutomation-Website`).

## Layout

| Folder | What's in it |
|---|---|
| `apps/downloads` | Static site generator: reads the GitHub releases of `OneOfficeAutomation-Customer-Build`, checks each signed manifest with the vendor public key, makes the release documents, writes the HTML pages, `releases.json`, `latest.json`, `releases.xml` (Atom) and `stats.json`. Code by job: `src/data` (where the facts come from), `src/lib` (helpers), `src/components` (parts of a page), `src/pages` (one file per page), `src/docs` (PDF, Word, PowerPoint), `src/feeds` (files for scripts). |
| `packages/brand` | The portals' shared look A (`brand.css` plus `brand/`: logo, icons, fonts, product pictures), the same in all four portal repositories |
| `apps/downloads/static` | `downloads.css`: the parts only this site has (the releases table, its phone cards, the Verify page); `dl.js`: Copy buttons, the download for the visitor's system, the browser check, counts for admins; `releases.js`: filters and pages the releases list |
| `apps/downloads/content` | `install-guide.md`: the text of the installation guide, filled in per release |
| `packages/portal-frame` | The shared frame (side menu, account, More sites, footer: `frame.*`) and page kit (lists and detail pages: `kit.*`), the same copy in every portal repository |
| `deploy/vps` | `setup-portals.sh` (one-time, root), the deploy and rollback scripts run by GitHub Actions, the nginx site |
| `.github/workflows` | `ci.yml` (tests on every pull request), `deploy-downloads.yml` |
| `docs/SETUP.md` | Hostinger DNS, VPS and GitHub steps |

## Work on it

Node 22 or later. Run `npm install` once at the root.

```
npm test
npm run build:sample    # apps/downloads/dist from made-up releases (no GitHub calls)
npm run build           # apps/downloads/dist from the real releases
```

## Latest release only, until 1.0

Until every release is 1.0 or later the site shows the latest general release only: no preview, no earlier versions, no
releases list (and no link to one). To show every release again, build with `--history` or set `DOWNLOADS_HISTORY=on`
(for the deploy: a repository variable passed to the build step).

## Downloads by licence

Each release file has a rule in its signed manifest (`ooa release sign --requires`, Platform): `public` (everyone
signed in), `any-licence` (the default), `edition:<Edition>` or `feature:<feature>`. The table shows it under the file.

With licence-checked downloads on, the Download buttons go to this site's `/get/<release>/<file>`. The sign-in
service asks the Licenses portal what the person's licences allow and hands the file out of a private folder on the
server, or shows "Not in your licence" with Request access (`deploy/vps/sso-gate/README.md`). To switch it on:

1. Put the `DL_*` lines and `SERVICE_KEY_DOWNLOADS` in the server's `sso.env`, and the same key in the Licenses
   settings file, then run `sso-gate.sh on downloads`.
2. Set the repository variable `DOWNLOADS_LICENSED` to `on`. The next deploy copies the release files to
   `/srv/portals/downloads/files` (`deploy/vps/sync-release-files.sh`, checked against the signed manifest) before
   the new site goes live.

Off (the default), the buttons go to GitHub as before. The build always writes `rules.json`, which the sign-in service reads.

Since L8 the installers are not attached to the public GitHub releases: the release script (Platform
`publish-customer-release.ps1`) copies them to the server's private folder, and GitHub keeps the signed manifest and
the software bill of materials. The site lists every file of the signed manifest; one that GitHub does not hold
always gets its `/get/` link, and the deploy only checks that it is on the server.

## The home page

One table, a row per version: version, release date, the product installation file (a small Download button, its
SHA-256 with Copy, the other files folded under "+N more files") and the four release documents as PDF / DOC / PPT
buttons. On a phone each row becomes a card. Until 1.0 the table has one row, the latest general release.

## Release documents

Every release shown gets four documents, made at build time from the release text and its files: release notes (PDF,
Word), installation guide (PDF, Word), what's new deck (PowerPoint, PDF) and upgrade notes (PDF, Word). They are served
from `documents/<tag>/`. Where the team attaches its own file to the GitHub release (a name with `release-notes`,
`installation-guide`, `whats-new` or `upgrade-notes` and the same format), that file is offered instead of the made one.
The documents read the release text's sections when it has them: `**What's new**`, `**Fixed**`, `**Known issues**`,
`**Upgrade**`, `**Highlights**` (the Platform's `scripts/publish-customer-release.ps1` writes them). Two builds of the
same release make the same bytes, so the documents never cause a redeploy on their own.

## Pages and product pictures

The build copies `brand.css` and the `brand/` folder side by side into `dist/` (the fonts load from `brand/fonts/`).
Product pictures go in `packages/brand/brand/shots/` (1440 x 900 PNG). Each one is optional: the build checks which are
there and leaves out the ones that are missing; those found make an "Inside the product" row (up to three, loaded
lazily).

The site runs only its own scripts, served from the site itself (the Content-Security-Policy allows nothing else):
`frame/frame.js` on every page (the menu, the account box, the language), `dl.js` on the home, release and Verify pages,
and `releases.js` on the releases list. Every page works without them: a SHA-256 value selects whole on one click.
`dl.js` adds the Copy buttons; on a computer that is not Windows it offers the file for other systems in the hero; on the
Verify page it checks a chosen file in the browser (nothing is uploaded); and for admins of this portal (the sign-in
service's `/_sso/me` ends in "Admin") it shows how often each file was downloaded, from `stats.json`. The counts are
public on GitHub too. `stats.json` is left out of the deploy fingerprint; a daily run refreshes it.

## Sign-in

Since 11 Dec 2026 people sign in with their oneofficeautomation.com account, and only those with access to this portal
see any page. A small sign-in service in front of the site does this (`deploy/vps/sso-gate/`, switched on with
`sso-gate.sh on downloads`); how it works: [deploy/vps/sso-gate/README.md](deploy/vps/sso-gate/README.md).

It replaced the owner-only sign-in gate that was on from 8 to 11 Dec. The gate's files stay in `deploy/vps/gate/` as
the fallback; how to put it back: [docs/SIGN-IN-GATE.md](docs/SIGN-IN-GATE.md).

Setting it up on the server: [docs/SETUP.md](docs/SETUP.md).
