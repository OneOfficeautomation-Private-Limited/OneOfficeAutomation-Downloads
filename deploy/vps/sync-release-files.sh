#!/usr/bin/env bash
# Runs in the deploy workflow (GitHub Actions), after the build and "Set up SSH" and before the new site goes live,
# when licence-checked downloads are on (repository variable DOWNLOADS_LICENSED=on). Copies every release file the
# site shows (LIST: the build's release-files.json) that the server does not have yet to
# /srv/portals/downloads/files/<release>/<file>: the private folder the sign-in service hands files out of after its
# licence check (deploy/vps/sso-gate/downloads.mjs). nginx never serves that folder directly.
#
# Each file is downloaded from GitHub, checked (the size, and the signed manifest's SHA-256 when it has one), sent
# under a hidden temporary name and then renamed, so a half-sent file is never handed out. Nothing is deleted: the
# folder of a release the site no longer shows stays, so an earlier build can still be rolled back to.
# Since L8 the installers are not on GitHub: the release script (Platform publish-customer-release.ps1) copies them
# to the same folder. For those (no GitHub address in the list) this only checks they are there.
# Needs: ~/.ssh/id_deploy and ~/.ssh/known_hosts, HOST, USER, PORT, LIST.
set -euo pipefail

LIST="${LIST:?LIST missing: the release-files.json the build wrote}"
DEST="${DEST:-/srv/portals/downloads/files}"
SSH=(ssh -i ~/.ssh/id_deploy -p "${PORT:-22}" -o BatchMode=yes -o StrictHostKeyChecking=yes "$USER@$HOST")
W="$(mktemp -d)"
trap 'rm -rf "$W"' EXIT

# what the server has: "<release>/<file> <size>" a line
"${SSH[@]}" "install -d -m 755 $DEST && cd $DEST && find . -mindepth 2 -maxdepth 2 -type f ! -name '.*' -printf '%P %s\n'" > "$W/have"

# what is missing or of another size: release, file, size, SHA-256 (or -), GitHub address; tab-separated
node -e '
const fs = require("fs");
const [list, have] = process.argv.slice(1);
const there = new Map(fs.readFileSync(have, "utf8").split("\n").filter(Boolean).map((l) => { const i = l.lastIndexOf(" "); return [l.slice(0, i), Number(l.slice(i + 1))]; }));
const NAME = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,199}$/;
for (const f of JSON.parse(fs.readFileSync(list, "utf8"))) {
  if (!NAME.test(f.release) || !NAME.test(f.name)) { console.error(`skipped, not a safe name: ${f.release}/${f.name}`); continue; }
  const have = there.get(`${f.release}/${f.name}`) === Number(f.size);
  // only on the server (the release script copied it there; GitHub does not hold it): check, never fetch
  if (f.url === null) { if (!have) console.log(`::warning::${f.release}/${f.name} is not on the server: run the upload of the release script again; until then its Download link answers Not on this server yet`); continue; }
  if (!/^https:\/\//.test(f.url)) { console.error(`skipped, no https address: ${f.release}/${f.name}`); continue; }
  if (have) continue;
  console.log([f.release, f.name, Number(f.size), /^[0-9a-f]{64}$/.test(f.sha256 ?? "") ? f.sha256 : "-", f.url].join("\t"));
}' "$LIST" "$W/have" > "$W/todo.all"
grep '^::warning::' "$W/todo.all" || true
grep -v '^::warning::' "$W/todo.all" > "$W/todo" || true

n=0
while IFS=$'\t' read -r rel name size sha url; do
  echo "==> $rel/$name ($size bytes)"
  curl -fsSL --retry 3 --retry-delay 5 -o "$W/file" "$url"
  got="$(stat -c %s "$W/file")"
  if [ "$got" != "$size" ]; then echo "::error::$rel/$name: GitHub gave $got bytes, the release says $size" >&2; exit 1; fi
  if [ "$sha" != - ] && [ "$(sha256sum "$W/file" | cut -d' ' -f1)" != "$sha" ]; then
    echo "::error::$rel/$name does not match the signed manifest's SHA-256: not copied" >&2; exit 1
  fi
  "${SSH[@]}" "set -e; install -d -m 755 '$DEST/$rel'; cat > '$DEST/$rel/.$name.part'; chmod 644 '$DEST/$rel/.$name.part'; mv -f '$DEST/$rel/.$name.part' '$DEST/$rel/$name'" < "$W/file"
  rm -f "$W/file"
  n=$((n + 1))
done < "$W/todo"
echo "Release files: $n copied; the others were already on the server."
