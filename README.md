# downloads.oneofficeautomation.com

Installation files for ONEOFFICEAUTOMATION releases (no licence or configuration inside), with the SHA-256 of each file from the release's signed manifest.

One of four ONEOFFICEAUTOMATION portals, each in its own repository: `OneOfficeAutomation-Docs`, `-Support`,
`-Downloads` and `-Store`. They run on the same Hostinger VPS as the main website, each with its own folder, nginx site and
HTTPS certificate, and change nothing of the main website (`OneOfficeAutomation-Website`).

## Layout

| Folder | What's in it |
|---|---|
| `apps/downloads` | Static site generator: reads the GitHub releases of `OneOfficeAutomation-Customer-Build`, checks each signed manifest with the vendor public key, writes the HTML pages and `releases.json` / `latest.json`. |
| `packages/brand` | The portals' shared look A (`brand.css` plus `brand/`: logo, icons, fonts, product pictures), the same in all four portal repositories |
| `apps/downloads/static` | `downloads.css`: the parts only this site has (download cards, SHA-256 boxes, release timeline); `releases.js`: filters and pages the releases list |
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

## Pages and product pictures

The build copies `brand.css` and the `brand/` folder side by side into `dist/` (the fonts load from `brand/fonts/`).
Product pictures go in `packages/brand/brand/shots/` (1440 x 900 PNG). Each one is optional: the build checks which are
there and leaves out the ones that are missing. Without `console-overview.png` the home page's hero shows the release at a
glance (version, date, files, checksum state) instead of the picture; `studio.png`, `runs.png`, `documents.png`, `agents.png`
and `templates-store.png` add an "Inside the product" row (up to three, loaded lazily).

The site runs only its own two scripts, served from the site itself (the Content-Security-Policy allows nothing else):
`frame/frame.js` on every page (the menu, the account box, the language) and `releases.js` on the releases list. A
SHA-256 value is a box that selects whole on one click, ready to copy.

## Sign-in

Since 11 Dec 2026 people sign in with their oneofficeautomation.com account, and only those with access to this portal
see any page. A small sign-in service in front of the site does this (`deploy/vps/sso-gate/`, switched on with
`sso-gate.sh on downloads`); how it works: [deploy/vps/sso-gate/README.md](deploy/vps/sso-gate/README.md).

It replaced the owner-only sign-in gate that was on from 8 to 11 Dec. The gate's files stay in `deploy/vps/gate/` as
the fallback; how to put it back: [docs/SIGN-IN-GATE.md](docs/SIGN-IN-GATE.md).

Setting it up on the server: [docs/SETUP.md](docs/SETUP.md).
