#!/usr/bin/env bash
# Runs in the deploy workflow (GitHub Actions), after "Set up SSH": brings the sign-in service (server.mjs, oidc.mjs,
# downloads.mjs, assets/) to /srv/portals/<app>/sso-gate on the VPS and reloads it, as the deploy user. Until sso-gate.sh has switched
# single sign-on on for the portal (the folder exists) it does nothing.
# Needs: ~/.ssh/id_deploy and ~/.ssh/known_hosts, HOST, USER, PORT, APP (docs or downloads).
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
case "${APP:-}" in docs|downloads) ;; *) echo "::error::APP must be docs or downloads" >&2; exit 2 ;; esac
W="$(mktemp -d)"
trap 'rm -rf "$W"' EXIT
mkdir -p "$W/pack"
cp -r "$HERE/server.mjs" "$HERE/oidc.mjs" "$HERE/downloads.mjs" "$HERE/assets" "$W/pack/"
# the shared portal frame, so the sign-in page has the portals' side rail (server.mjs reads ./frame)
FRAME_SRC="$HERE/../../../packages/portal-frame"
mkdir -p "$W/pack/frame"
cp -r "$FRAME_SRC/package.json" "$FRAME_SRC"/*.mjs "$FRAME_SRC"/*.css "$FRAME_SRC"/*.js "$FRAME_SRC/text" "$W/pack/frame/"
tar -czf "$W/sso.tgz" -C "$W/pack" .

REMOTE="set -eu
D=/srv/portals/$APP/sso-gate
if [ ! -d \"\$D\" ]; then echo 'Single sign-on is not on for $APP yet: nothing to update.'; cat >/dev/null; exit 0; fi
T=\"\$(mktemp -d)\"
trap 'rm -rf \"\$T\"' EXIT
tar -xzf - -C \"\$T\" --no-same-owner
rm -rf \"\$D/assets.new\"
cp -r \"\$T/assets\" \"\$D/assets.new\"
cp \"\$T/oidc.mjs\" \"\$D/oidc.mjs.new\"; cp \"\$T/downloads.mjs\" \"\$D/downloads.mjs.new\"; cp \"\$T/server.mjs\" \"\$D/server.mjs.new\"
mv -f \"\$D/oidc.mjs.new\" \"\$D/oidc.mjs\"; mv -f \"\$D/downloads.mjs.new\" \"\$D/downloads.mjs\"; mv -f \"\$D/server.mjs.new\" \"\$D/server.mjs\"
rm -rf \"\$D/assets\"; mv \"\$D/assets.new\" \"\$D/assets\"
rm -rf \"\$D/frame.new\"; cp -r \"\$T/frame\" \"\$D/frame.new\"
rm -rf \"\$D/frame\"; mv \"\$D/frame.new\" \"\$D/frame\"
pm2 reload ooa-sso-$APP --update-env >/dev/null
for i in \$(seq 1 20); do
  P=\"\$(sed -n 's/^SSO_PORT=//p' /srv/portals/$APP/shared/sso.env)\"
  if [ \"\$(curl -s --max-time 2 http://127.0.0.1:\$P/_sso/healthz || true)\" = ok ]; then echo 'Sign-in service updated and answering.'; exit 0; fi
  sleep 0.5
done
echo 'The sign-in service does not answer after the update: pm2 logs ooa-sso-$APP' >&2
exit 1"

ssh -i ~/.ssh/id_deploy -p "${PORT:-22}" -o BatchMode=yes -o StrictHostKeyChecking=yes "$USER@$HOST" "$REMOTE" < "$W/sso.tgz"
