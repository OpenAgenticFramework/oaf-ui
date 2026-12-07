#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 AInvirion - Xpertians

# Writes what the container needs at start from OAF_API_BASE_URL (docker-entrypoint.sh runs it;
# scripts/check-nginx.sh runs it too, so the served headers are tested with the files this writes):
#   <html-dir>/config.json             { "apiBaseUrl": "<OAF_API_BASE_URL>" }, read by the app
#   <nginx-dir>/api-origin.conf        set $oaf_api_origin "<scheme://host[:port]>"; for the CSP
# Usage: scripts/runtime-config.sh <html-dir> <nginx-dir>
set -eu

HTML_DIR=$1
NGINX_DIR=$2
API_BASE_URL="${OAF_API_BASE_URL:-http://localhost:8000}"

# Escape characters that would break the JSON string.
ESCAPED=$(printf '%s' "$API_BASE_URL" | sed 's/\\/\\\\/g; s/"/\\"/g')
printf '{ "apiBaseUrl": "%s" }\n' "$ESCAPED" > "$HTML_DIR/config.json"

# The API's origin for the CSP's connect-src (oaf-ui#188), parsed the way a URL's authority ends: at
# the first "/", "?" or "#" after the host. Only a value of exactly this shape is written into nginx's
# configuration -- a host of letters, digits, dots and hyphens or a bracketed IPv6 address, and an
# optional port -- so nothing from the variable can become nginx syntax:
#   http(s)://host[:port][/?#...]  ->  http(s)://host[:port]   (the scheme in any case, as a browser takes it)
#   //host[:port][/?#...]          ->  host[:port]             (protocol-relative: a scheme-less CSP
#                                                                host source, which takes the page's scheme)
# Anything else -- a relative path (this page's own origin, already 'self'), userinfo, another scheme,
# a malformed value -- writes an empty origin. Only the first line of the value is read.
HOST='([A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])'
ORIGIN=$(printf '%s\n' "$API_BASE_URL" | head -n1 | sed -nE \
  -e "s@^([Hh][Tt][Tt][Pp][Ss]?://)$HOST(:[0-9]{1,5})?([/?#].*)?\$@\\1\\2\\3@p" \
  -e "s@^//$HOST(:[0-9]{1,5})?([/?#].*)?\$@\\1\\2@p")
printf 'set $oaf_api_origin "%s";\n' "$ORIGIN" > "$NGINX_DIR/api-origin.conf"
