# downloads.oneofficeautomation.com

Installation files for ONEOFFICEAUTOMATION releases (no licence or configuration inside), with the SHA-256 of each file from the release's signed manifest.

One of four ONEOFFICEAUTOMATION portals, each in its own repository: `OneOfficeAutomation-Docs`, `-Support`,
`-Downloads` and `-Store`. They run on the same Hostinger VPS as the main website, each with its own folder, nginx site and
HTTPS certificate, and change nothing of the main website (`OneOfficeAutomation-Website`).

## Layout

| Folder | What's in it |
|---|---|
| `apps/downloads` | Static site generator: reads the GitHub releases of `OneOfficeAutomation-Customer-Build`, checks each signed manifest with the vendor public key, writes plain HTML (no scripts) and `releases.json` / `latest.json`. |
| `packages/brand` | The portals' look (`brand.css`, light and dark), the same in all four portal repositories |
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

Setting it up on the server: [docs/SETUP.md](docs/SETUP.md).
