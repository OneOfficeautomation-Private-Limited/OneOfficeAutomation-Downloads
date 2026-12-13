# Single sign-on for the static portals (docs, downloads)

People sign in with their oneofficeautomation.com account. Only people whose account has access to this portal
(admin → Portals on oneofficeautomation.com, the `ooa_portals` claim) see any page. Everyone else gets the
"Sign in to <portal>" page; people without access get "No access yet" with a **Request access** link.

Store and Support do the same inside their app (`packages/portal-core`, `SSO=on` and `SSO_PRIVATE=on`). The rules
are the identity contract (Platform repo, `docs/integration/identity-contract.md`, section 9).

## How it works

- A small Node service (`server.mjs`, no dependencies) runs under PM2 as `ooa-sso-<app>` on 127.0.0.1
  (docs 3111, downloads 3112).
- nginx asks it before every page (`auth_request /_sso/check`). A 401 shows its sign-in page instead of the page
  (200 at `/`, 401 elsewhere). The site's files stay plain files.
- Sign-in: authorization code with PKCE, `state` and `nonce`, bound to the browser by a short cookie. The ID token is
  checked (signature with .com's keys, issuer, audience, time, nonce, verified e-mail). The refresh token is sealed
  with `SSO_KEY` (AES-256-GCM) in the session file; the browser only gets a random session cookie
  (`ooa_sso_<app>`, HttpOnly, Secure, SameSite=Lax).
- Every 15 minutes (at the next page) the refresh token is used. Signed out on .com, switched off, or access removed:
  the session ends. .com unreachable: the session goes on for at most 60 minutes. A session not used for 14 days ends.
- Sign-out: `/_sso/signout` (a button) ends the session, revokes the token and goes on to .com's sign-out. .com signs
  people out here through `POST /api/sso/backchannel-logout` (by `sid` or `sub`, each token once).
- Open without signing in: `/_sso/*` (sign-in, callback, sign-out, the page's look), the sign-out call from .com, and
  `/robots.txt` (list nothing). Every answer carries `X-Robots-Tag: noindex, nofollow`.

## Files

| File | What it is |
|---|---|
| `server.mjs` | The service. Settings from the environment (the settings file). |
| `downloads.mjs` | Licence-checked downloads (downloads portal only, on with `DL_LICENSES_URL`): below. |
| `oidc.mjs` | Sealing, the .com client, the ID token check: a copy of the tested functions in portal-core's `modules/sso.mjs` (Store and Support repos). Keep them the same. |
| `assets/` | The page's look: logo, CSS, fonts (same look as the portals). |
| `nginx/sso.conf` | The nginx rules; `sso-gate.sh` writes `/etc/nginx/snippets/ooa-portal-sso-<app>.conf` from it. |
| `sso-gate.sh` | Root script: `on`, `off`, `status`. |
| `sync-sso-gate.sh` | Runs in the deploy workflow: brings the service files to the server and reloads it (once it is on). |
| `test.mjs` | The service against a fake oneofficeautomation.com (`node --test`). |
| `test-sso-gate.sh` | With a real nginx 1.24: gate on, then single sign-on on (gate out in the same change), signed out, signed in, path tricks, off. CI runs both. |

## Settings file

`/srv/portals/<app>/shared/sso.env`, owned by the deploy user, mode 600. Values only on the server. The static
portals have no `shared` folder at first: `install -d -o deploy -g deploy -m 750 /srv/portals/<app>/shared`.

```
SSO_PORTAL=docs
SSO_SITE_NAME=Docs
SSO_BASE_URL=https://docs.oneofficeautomation.com
SSO_ISSUER=https://oneofficeautomation.com
SSO_CLIENT_ID=docs
SSO_CLIENT_SECRET=<from: node scripts/identity-client.mjs secret docs, in the Website's folder; shown once>
SSO_KEY=<openssl rand -hex 32, made on the server>
SSO_PORT=3111
SSO_DATA=/srv/portals/docs/shared/sso-sessions.json
```

The registry entry on .com (admin → Portals → the portal): sign-in return address `https://<app>.oneofficeautomation.com/_sso/callback`,
after sign-out `https://<app>.oneofficeautomation.com/_sso/signed-out`, sign-out call
`https://<app>.oneofficeautomation.com/api/sso/backchannel-logout`. Then switch the entry on.

## Licence-checked downloads (downloads only)

With these lines in `/srv/portals/downloads/shared/sso.env` the service also answers `/get/<release>/<file>`:

```
DL_LICENSES_URL=https://licenses.oneofficeautomation.com
SERVICE_KEY_DOWNLOADS=<the same value as SERVICE_KEY_DOWNLOADS in the Licenses settings file; openssl rand -hex 32>
DL_FILES=/srv/portals/downloads/files
DL_RULES=/srv/portals/downloads/current/rules.json
DL_LOG=/srv/portals/downloads/shared/downloads.log
```

(`DL_REQUEST_URL`, the Request access link, is `<DL_LICENSES_URL>/requests/new` unless set.) Without
`DL_LICENSES_URL` nothing changes: `/get/` answers Not found, and Docs never needs these lines.

- The file's rule comes from `rules.json` of the live site (the build writes it from each signed manifest):
  `public`, `any-licence`, `edition:<Edition>` or `feature:<feature>`.
- Staff (`ooa_staff`) and this portal's admins pass every rule. Everyone else: the service asks the Licenses portal
  (`GET /api/service/entitlements?email=`, Bearer `SERVICE_KEY_DOWNLOADS`) and keeps the answer 10 minutes.
- Allowed: one JSON line in `DL_LOG` (a resumed download is not counted again), then nginx sends the file from
  `DL_FILES` through the internal `/_files/` location (`X-Accel-Redirect`; no browser can ask for `/_files/`).
- Not allowed: "Not in your licence" with **Request access**. Licenses cannot be reached, or answered without the
  partner side (`complete: false`) and the rule is not met: "try again" (503), never a wrong no.
- Each download is also sent to the Licenses portal (`POST /api/service/downloads`), which shows it on the
  customer's page and under Licences > Product downloads. When Licenses cannot be reached the line waits in
  `<DL_LOG>.unsent` and is sent again every 5 minutes.
- `/_sso/download-counts` (staff and this portal's admins): downloads per release and file from `DL_LOG`; the
  page shows them to admins instead of GitHub's counts.
- `/_sso/entitlements` tells the page's script what the person may download, so the buttons say Download or
  Request access. It is only a help: `/get/` checks every time.
- Download keys (for a customer's scripts; made and revoked on the customer's page in Licenses):
  `curl -fLO -H "Authorization: Bearer ooa_dl_…" https://downloads.oneofficeautomation.com/get/<release>/<file>`.
  No sign-in; the key is checked with Licenses (`POST /api/service/download-keys/check`, kept 10 minutes, an
  unknown key 1 minute), and the customer's licences decide. Answers are plain text. nginx's sign-in check lets a
  key through only for a plain `/get/<release>/<file>` address (no query, no `..`, no escaped `/` or `.`), so a key
  opens no page of the site. A revoked key stops within 10 minutes.
- After adding the lines: `sudo bash sso-gate.sh on downloads`. It writes the nginx rules for `/get/` and `/_files/`
  and reloads the service with the new settings.

## Switching

```
sudo bash sso-gate.sh on docs      # service + nginx; the owner-only gate of the site goes out in the same change
sudo bash sso-gate.sh status
sudo bash sso-gate.sh off docs     # the site is PUBLIC afterwards: run deploy/vps/gate/gate.sh on docs to close it
```

Undo after a bad change: `sso-gate.sh off <app>` and `gate.sh on <app>`; the site file as it was is in
`/etc/nginx/ooa-portal-backups/`.
