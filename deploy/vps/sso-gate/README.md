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

## Switching

```
sudo bash sso-gate.sh on docs      # service + nginx; the owner-only gate of the site goes out in the same change
sudo bash sso-gate.sh status
sudo bash sso-gate.sh off docs     # the site is PUBLIC afterwards: run deploy/vps/gate/gate.sh on docs to close it
```

Undo after a bad change: `sso-gate.sh off <app>` and `gate.sh on <app>`; the site file as it was is in
`/etc/nginx/ooa-portal-backups/`.
