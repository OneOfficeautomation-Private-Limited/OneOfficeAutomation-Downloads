#!/usr/bin/env bash
# Single sign-on in front of a static portal (docs, downloads). Run as root on the VPS:
#
#   sudo bash sso-gate.sh on <app>       sign-in with oneofficeautomation.com in front of <app>.oneofficeautomation.com
#   sudo bash sso-gate.sh off <app>      take it away again (the site is then public, unless gate.sh is put on again)
#   sudo bash sso-gate.sh status         show which static portals have it
#
# The whole picture: README.md next to this. What "on" does, each part checked before it is kept:
#   - the settings file /srv/portals/<app>/shared/sso.env must exist (SSO_CLIENT_SECRET and SSO_KEY in it);
#   - the service (server.mjs, oidc.mjs, downloads.mjs, assets/) goes to /srv/portals/<app>/sso-gate and runs under PM2 as the
#     deploy user (ooa-sso-<app>), on 127.0.0.1:<port>; it must answer /_sso/healthz;
#   - /etc/nginx/snippets/ooa-portal-sso-<app>.conf from nginx/sso.conf;
#   - the portal's HTTPS server block gets one marked include line. The owner-only gate (gate.sh) of that site is
#     taken out in the same change, so there is no moment without a sign-in. A copy of the file as it was goes to
#     /etc/nginx/ooa-portal-backups/ first;
#   - nginx -t, reload, then the site is asked: front page and a content page give the sign-in page, robots.txt says
#     list nothing. If any answer is wrong, the file as it was is put back and nginx reloaded.
set -euo pipefail

ACTION="${1:-}"
APP="${2:-}"
HERE="$(cd "$(dirname "$0")" && pwd)"

SITES="${SSO_SITES_DIR:-/etc/nginx/sites-available}"
SNIPPETS="${SSO_SNIPPETS_DIR:-/etc/nginx/snippets}"
BACKUPS="${SSO_BACKUP_DIR:-/etc/nginx/ooa-portal-backups}"
PORTALS="${SSO_PORTALS_DIR:-/srv/portals}"
DOMAIN="${SSO_DOMAIN:-oneofficeautomation.com}"
HTTPS_PORT="${SSO_HTTPS_PORT:-443}"
APPUSER="${SSO_APPUSER:-deploy}"
TESTING="${SSO_TESTING:-0}"
read -r -a NGINX_CMD <<< "${SSO_NGINX:-nginx}"
read -r -a RELOAD_CMD <<< "${SSO_RELOAD:-systemctl reload nginx}"
read -r -a CURL_EXTRA <<< "${SSO_CURL_EXTRA:-}"
MARK=ooa-portal-sso
GATE_MARK=ooa-portal-gate

die() { echo "!! $*" >&2; exit 1; }
usage() { sed -n '2,7p' "$0" >&2; exit 2; }

BODY="$(mktemp)"; TMP="$(mktemp)"
trap 'rm -f "$BODY" "$TMP"' EXIT

app_info() {
  case "$1" in
    docs)      PORT=3111; PROBE=/latest/ ;;
    downloads) PORT=3112; PROBE=/index.html ;;
    *) echo "Unknown static portal: '$1' (docs or downloads; Store and Support sign in by themselves: SSO=on)" >&2; exit 2 ;;
  esac
  HOST="$1.$DOMAIN"
  SITE="$SITES/ooa-portal-$1"
  SNIP="$SNIPPETS/$MARK-$1.conf"
  INCLUDE="include $SNIP; # $MARK"
  DIR="$PORTALS/$1/sso-gate"
  ENVF="$PORTALS/$1/shared/sso.env"
  PM2NAME="ooa-sso-$1"
  FILES="$PORTALS/$1/files"
}

is_on() { grep -q "; # $MARK\$" "$1"; }
as_app() { if [ "$TESTING" = 1 ]; then bash -c "$1"; else su - "$APPUSER" -c "$1"; fi; }

ask() { curl -s -o "$BODY" -w '%{http_code}' --max-time 10 "${CURL_EXTRA[@]}" --resolve "$HOST:$HTTPS_PORT:127.0.0.1" "https://$HOST:$HTTPS_PORT$1" || true; }
expect() { # <what> <path> <status> [text]: tries for 5 s
  local i code=""
  for i in 1 2 3 4 5 6 7 8 9 10; do
    code="$(ask "$2")"
    if [ "$code" = "$3" ] && { [ -z "${4:-}" ] || grep -q -- "$4" "$BODY"; }; then echo "    ok    $1 ($2 answers $code)"; return 0; fi
    sleep 0.5
  done
  echo "    WRONG $1 ($2 answers $code, expected $3${4:+ with \"$4\"})" >&2
  return 1
}

nginx_test() { "${NGINX_CMD[@]}" -t -q; }
nginx_reload() { "${RELOAD_CMD[@]}"; sleep 1; }

backup() {
  install -d -m 700 "$BACKUPS"
  BACKUP="$BACKUPS/ooa-portal-$APP.$(date +%Y%m%d-%H%M%S)"
  cp -p "$SITE" "$BACKUP"
  echo "    The site file as it was: $BACKUP"
}
put_back() {
  echo "!! Putting back $SITE as it was ($BACKUP)." >&2
  cat "$BACKUP" > "$SITE"
  if nginx_test; then nginx_reload; else echo "!! nginx -t still fails: look at it by hand (nginx -t)." >&2; fi
}

# The site file with the sign-in include in the HTTPS block of this host, and the owner-only gate's lines taken out.
# Exit 3: not exactly one HTTPS block for the host.
add_sso() {
  sed -e "/; # $GATE_MARK\$/d" -e "s/^# $GATE_MARK (was) //" "$SITE" | awk -v host="$HOST" -v port="$HTTPS_PORT" -v inc="$INCLUDE" '
    function strip(s) { sub(/#.*/, "", s); return s }
    function opens(s,   t) { t = strip(s); return gsub(/\{/, "{", t) - gsub(/\}/, "}", t) }
    function emit(   i, j, t, w, nw, https, named, target, added) {
      https = 0; named = 0
      for (i = 1; i <= n; i++) {
        t = strip(buf[i])
        if (t ~ ("^[ \t]*listen[ \t]+([^ \t;]*:)?" port "[ \t;]")) https = 1
        if (t ~ /^[ \t]*server_name[ \t]/) { nw = split(t, w, /[ \t;]+/); for (j = 1; j <= nw; j++) if (w[j] == host) named = 1 }
      }
      target = https && named
      if (target) found++
      added = 0
      for (i = 1; i <= n; i++) {
        print buf[i]
        if (target && !added && strip(buf[i]) ~ /^[ \t]*server_name[ \t]/) { print "    " inc; added = 1 }
      }
      n = 0
    }
    {
      if (!inblock && depth == 0 && strip($0) ~ /^[ \t]*server[ \t]*\{/) { inblock = 1; n = 0 }
      if (inblock) buf[++n] = $0; else print
      depth += opens($0)
      if (inblock && depth == 0) { emit(); inblock = 0 }
    }
    END { if (found != 1) exit 3 }
  '
}

install_service() {
  [ -f "$ENVF" ] || die "No settings file $ENVF. Make it first (README.md, \"Settings file\")."
  local v
  for v in SSO_PORTAL SSO_BASE_URL SSO_CLIENT_ID SSO_CLIENT_SECRET SSO_KEY SSO_PORT SSO_DATA; do
    grep -q "^$v=." "$ENVF" || die "$ENVF has no $v. See README.md, \"Settings file\"."
  done
  grep -q "^SSO_PORT=$PORT\$" "$ENVF" || die "$ENVF must say SSO_PORT=$PORT (the nginx rules use that port)."
  echo "==> The sign-in service in $DIR"
  install -d -m 750 "$DIR"
  rm -rf "$DIR/assets"
  cp -r "$HERE/server.mjs" "$HERE/oidc.mjs" "$HERE/downloads.mjs" "$HERE/assets" "$DIR/"
  # the shared portal frame (the sign-in page's side rail), when the repository is there beside this folder
  if [ -f "$HERE/../../../packages/portal-frame/frame.mjs" ]; then
    install -d -m 750 "$DIR/frame"
    cp -r "$HERE/../../../packages/portal-frame/package.json" "$HERE/../../../packages/portal-frame/"*.mjs "$HERE/../../../packages/portal-frame/"*.css \
      "$HERE/../../../packages/portal-frame/"*.js "$HERE/../../../packages/portal-frame/text" "$DIR/frame/"
  fi
  if [ "$TESTING" != 1 ]; then chown -R "$APPUSER:$APPUSER" "$DIR" "$ENVF"; chmod 600 "$ENVF"; fi
  if as_app "pm2 describe $PM2NAME >/dev/null 2>&1"; then
    as_app "pm2 reload $PM2NAME --update-env >/dev/null"
  else
    as_app "pm2 start $DIR/server.mjs --name $PM2NAME --node-args='--env-file=$ENVF' --time >/dev/null && pm2 save >/dev/null"
  fi
  local i
  for i in $(seq 1 20); do
    if [ "$(curl -s --max-time 2 "http://127.0.0.1:$PORT/_sso/healthz" || true)" = ok ]; then echo "    ok    the service answers on port $PORT"; return 0; fi
    sleep 0.5
  done
  die "The service does not answer on port $PORT: pm2 logs $PM2NAME (as $APPUSER). nginx was not changed."
}

sso_on() {
  [ -f "$SITE" ] || die "No nginx site $SITE."
  install_service
  echo "==> Sign-in with oneofficeautomation.com in front of $HOST"
  install -d -m 755 "$SNIPPETS"
  { printf '# %s for %s, made by sso-gate.sh from deploy/vps/sso-gate/nginx/sso.conf: change it there, not here.\n' "$MARK" "$HOST"
    sed -e "s#@PORT@#$PORT#g" -e "s#@FILES@#$FILES#g" "$HERE/nginx/sso.conf"; } > "$SNIP"
  chmod 644 "$SNIP"
  backup
  if is_on "$SITE"; then
    echo "    The site already has the sign-in: rules refreshed."
  else
    local rc=0
    add_sso > "$TMP" || rc=$?
    [ "$rc" = 0 ] || die "$SITE has no single HTTPS ($HTTPS_PORT) server block for $HOST. Nothing changed."
    [ "$(grep -c "; # $MARK\$" "$TMP")" = 1 ] || die "The changed file does not have exactly one sign-in line. Nothing changed."
    if grep -q "$GATE_MARK" "$SITE"; then echo "    The owner-only gate of this site is taken out in the same change."; fi
    cat "$TMP" > "$SITE"
  fi
  if ! nginx_test; then put_back; die "nginx -t failed with the sign-in: nothing kept."; fi
  nginx_reload
  echo "==> Asking $HOST"
  if expect "signed out, a content page is the sign-in page" "$PROBE" 401 "data-ooa-sso" &&
     expect "robots.txt asks search engines to list nothing" /robots.txt 200 "Disallow: /" &&
     expect "the page's look" /_sso/assets/sso.css 200 &&
     expect "the sign-out call is open (a bad token is refused)" /api/sso/backchannel-logout 404; then
    echo "==> Done: $HOST asks everyone to sign in with oneofficeautomation.com."
  else
    put_back
    die "$HOST did not answer as expected: the sign-in is taken out again (the gate's lines too: run gate.sh on $APP if you need it)."
  fi
}

sso_off() {
  [ -f "$SITE" ] || die "No nginx site $SITE."
  echo "==> Taking the sign-in away from $HOST"
  if is_on "$SITE"; then
    backup
    sed "/; # $MARK\$/d" "$SITE" > "$TMP"
    cat "$TMP" > "$SITE"
    if ! nginx_test; then put_back; die "nginx -t failed without the sign-in: nothing changed."; fi
    nginx_reload
  else
    echo "    $SITE has no sign-in."
  fi
  rm -f "$SNIP"
  as_app "pm2 delete $PM2NAME >/dev/null 2>&1 && pm2 save >/dev/null" || true
  echo "==> Done. $HOST is PUBLIC now: run gate.sh on $APP to close it again."
}

sso_status() {
  local a state
  echo "Single sign-on in front of the static portals ($MARK):"
  for a in docs downloads; do
    app_info "$a"
    if [ ! -f "$SITE" ]; then state="no nginx site"; elif is_on "$SITE"; then state="ON"; else state="off"; fi
    printf '  %-10s %-14s service: %s\n' "$a" "$state" "$(curl -s --max-time 2 "http://127.0.0.1:$PORT/_sso/healthz" || echo 'not running')"
  done
}

case "$ACTION" in
  on|off)
    [ -n "$APP" ] || usage
    [ "$TESTING" = 1 ] || [ "$(id -u)" = 0 ] || die "Run as root (sudo)."
    app_info "$APP"
    if [ "$ACTION" = on ]; then sso_on; else sso_off; fi ;;
  status) sso_status ;;
  *) usage ;;
esac
