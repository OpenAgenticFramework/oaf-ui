#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 AInvirion - Xpertians

# Serves a tiny build through nginx.conf in the runtime image and checks what a browser gets back
# (oaf-ui#126): a missing chunk is a 404, a route is the page, and the page is never kept stale.
# And every answer, error answers included, carries the security headers (oaf-ui#188), with the API
# origin scripts/runtime-config.sh writes, and HSTS only when the request came over https.
# Usage: scripts/check-nginx.sh [container-name]   (needs docker and curl)
set -eu

NAME="${1:-oaf-probe-ui-nginx-$(date +%s)-$$}"
case "$NAME" in oaf-probe-ui-nginx-*) ;; *) echo "container name must start with oaf-probe-ui-nginx-" >&2; exit 2 ;; esac
HERE=$(cd "$(dirname "$0")/.." && pwd)
# The runtime stage of the Dockerfile, read FROM it rather than repeated here: a comment asking
# the next person to keep two copies in step is not a mechanism, and the direction this drifts
# is the quiet one -- the probe passing against the base we no longer ship.
IMAGE=$(sed -n 's/^FROM \(nginx:[^ ]*\).*/\1/p' "$HERE/Dockerfile" | head -n1)
[ -n "$IMAGE" ] || { echo "no nginx FROM line in Dockerfile: cannot tell which base to probe" >&2; exit 2; }
# On a CI runner that is itself a container, docker mounts a path from its own host: the job's work
# folders are the same on both sides, /tmp is not.
ROOT=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/oaf-nginx.XXXXXX")
trap 'rm -rf "$ROOT"' EXIT INT TERM

mkdir -p "$ROOT/assets" "$ROOT/nginx"
printf '<!doctype html><title>oaf</title>\n' > "$ROOT/index.html"
printf 'export default 1;\n' > "$ROOT/assets/index-AbC123.js"
printf '(function () {})();\n' > "$ROOT/theme-boot.js"
# The image's own start step writes config.json and the CSP's API origin.
OAF_API_BASE_URL=https://api.example.test:8443/base sh "$HERE/scripts/runtime-config.sh" "$ROOT" "$ROOT/nginx"
cp "$HERE/security-headers.conf" "$ROOT/nginx/security-headers.conf"
chmod -R a+rX "$ROOT"

docker run -d --name "$NAME" -p 127.0.0.1::80 \
  -v "$HERE/nginx.conf:/etc/nginx/conf.d/default.conf:ro" -v "$ROOT/nginx:/etc/nginx/oaf:ro" \
  -v "$ROOT:/usr/share/nginx/html:ro" "$IMAGE" >/dev/null
# Armed only now: had the name been taken, `docker run` failed above and the container is not ours.
cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf "$ROOT"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
PORT=$(docker port "$NAME" 80/tcp | head -n1 | sed 's/.*://')
IP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$NAME")
# The published port answers where docker runs on this machine; a runner inside Docker Desktop's VM
# reaches the container only at its own address. Whichever answers first is used.
BASE=

i=0
while :; do
  for base in ${PORT:+"http://127.0.0.1:$PORT"} ${IP:+"http://$IP"}; do
    curl -fsS --max-time 2 -o /dev/null "$base/index.html" 2>/dev/null && { BASE=$base; break 2; }
  done
  i=$((i + 1)); [ "$i" -ge 50 ] && { echo "nginx did not answer"; docker logs "$NAME"; exit 1; }
  sleep 0.2
done

fail=0
CSP="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://api.example.test:8443; object-src 'none'; base-uri 'none'; form-action 'self'; frame-src 'none'; frame-ancestors 'none'"
# header <curl output> <name>: the value of the first such header, or "-"
header() {
  v=$(printf '%s\n' "$1" | grep -i "^$2:" | head -n1 | cut -d' ' -f2-)
  [ -n "$v" ] && printf '%s' "$v" || printf '%s' "-"
}
# secured <path> <curl output> <hsts wanted or ->: the security headers of one answer
secured() {
  for pair in "content-security-policy|$CSP" "x-frame-options|DENY" "x-content-type-options|nosniff" \
    "referrer-policy|no-referrer" "strict-transport-security|$3"; do
    name=${pair%%|*}; want=${pair#*|}; got=$(header "$2" "$name")
    if [ "$got" != "$want" ]; then echo "FAIL $1 $name: [$got]; wanted [$want]"; fail=1; fi
  done
}
# expect <path> <status> <content-type prefix> <cache-control or -> 
expect() {
  out=$(curl -sS -o /dev/null -D - "$BASE$1" | tr -d '\r')
  secured "$1" "$out" "-"
  status=$(printf '%s\n' "$out" | head -n1 | cut -d' ' -f2)
  ctype=$(printf '%s\n' "$out" | grep -i '^content-type:' | head -n1 | cut -d' ' -f2- | cut -d';' -f1)
  cache=$(printf '%s\n' "$out" | grep -i '^cache-control:' | head -n1 | cut -d' ' -f2-)
  [ -n "$cache" ] || cache="-"
  if [ "$status" = "$2" ] && case "$ctype" in "$3"*) true ;; *) false ;; esac && [ "$cache" = "$4" ]; then
    echo "ok   $1 -> $status $ctype [$cache]"
  else
    echo "FAIL $1 -> $status $ctype [$cache]; wanted $2 $3 [$4]"; fail=1
  fi
}

expect /assets/index-AbC123.js 200 application/javascript "public, max-age=31536000, immutable"
expect /assets/WorkflowBuilder-gone.js 404 text/html "-"
expect /assets/nested/gone.css 404 text/html "-"
expect / 200 text/html no-cache
expect /index.html 200 text/html no-cache
expect /workflows/build 200 text/html no-cache
expect /config.json 200 application/json no-store
expect /theme-boot.js 200 application/javascript no-cache
expect /config.jsonx 200 text/html no-cache

# HSTS: only when the request came over https, which behind a proxy is X-Forwarded-Proto.
for proto in https "https,http"; do
  out=$(curl -sS -o /dev/null -D - -H "X-Forwarded-Proto: $proto" "$BASE/" | tr -d '\r')
  secured "/ (X-Forwarded-Proto: $proto)" "$out" "max-age=31536000"
done
out=$(curl -sS -o /dev/null -D - -H "X-Forwarded-Proto: http" "$BASE/" | tr -d '\r')
secured "/ (X-Forwarded-Proto: http)" "$out" "-"
[ "$fail" = 0 ] && echo "ok   security headers on every answer; HSTS only over https"
grep -q '"apiBaseUrl": "https://api.example.test:8443/base"' "$ROOT/config.json" \
  || { echo "FAIL config.json"; fail=1; }

exit "$fail"
