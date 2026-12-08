# downloads.oneofficeautomation.com

Installation files for ONEOFFICEAUTOMATION releases (no licence or configuration inside), with the SHA-256 of each file from the release's signed manifest.

One of four ONEOFFICEAUTOMATION portals, each in its own repository: `OneOfficeAutomation-Docs`, `-Support`,
`-Downloads` and `-Store`. They run on the same Hostinger VPS as the main website, each with its own folder, nginx site and
HTTPS certificate, and change nothing of the main website (`OneOfficeAutomation-Website`).

## Layout

| Folder | What's in it |
|---|---|
| `apps/downloads` | Static site generator: reads the GitHub releases of `OneOfficeAutomation-Customer-Build`, checks each signed manifest with the vendor public key, writes plain HTML (no scripts) and `releases.json` / `latest.json`. |
| `packages/brand` | The portals' shared look A (`brand.css` plus `brand/`: logo, icons, fonts, product pictures), the same in all four portal repositories |
| `apps/downloads/static` | `downloads.css`: the parts only this site has (download cards, SHA-256 boxes, release timeline) |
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

The site runs no scripts (the Content-Security-Policy allows none), so a SHA-256 value is a box that selects whole on one
click, ready to copy.

## Sign-in gate

While the portals are not open yet, downloads.oneofficeautomation.com can sit behind an owner-only sign-in: strangers see a "Coming soon" page
at `/` and the browser's sign-in box everywhere else. It is off until the owner runs `gate.sh on` as root on the VPS.
The files are in `deploy/vps/gate/`, the deploy workflow copies the page and the sign-in file to the server, and CI
tests it with a real nginx. How it works, how to switch it on or off and how to change the password:
[docs/SIGN-IN-GATE.md](docs/SIGN-IN-GATE.md).

Setting it up on the server: [docs/SETUP.md](docs/SETUP.md).
