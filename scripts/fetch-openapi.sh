#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 AInvirion - Xpertians

# Replace openapi/v1.json with oaf-api's document at a pinned ref, record the ref in openapi/SOURCE and
# regenerate the client (ADR 0011 points 1-2). <ref> is a commit sha, or a release tag once oaf-api
# publishes one (the version the glue release.yaml pins for the UI):
#   scripts/fetch-openapi.sh <sha-or-tag> && pnpm typecheck
# `scripts/fetch-openapi.sh --check` fails if openapi/v1.json differs from oaf-api at the recorded ref,
# so the seed cannot silently come back.
set -euo pipefail
repo=OpenAgenticFramework/oaf-api
cd "$(dirname "$0")/.."
fetch() { gh api -H "Accept: application/vnd.github.raw" "repos/$repo/contents/openapi/v1.json?ref=$1"; }
if [ "${1:-}" = "--check" ]; then
  ref="$(tr -d '[:space:]' < openapi/SOURCE)"
  fetch "$ref" | diff -q - openapi/v1.json >/dev/null \
    || { echo "openapi/v1.json differs from $repo@$ref" >&2; exit 1; }
  echo "openapi/v1.json matches $repo@$ref"
  exit 0
fi
ref="${1:?usage: scripts/fetch-openapi.sh <oaf-api sha or release tag> | --check}"
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
fetch "$ref" > "$tmp"
cp "$tmp" openapi/v1.json
if [[ "$ref" =~ ^[0-9a-f]{40}$ ]]; then echo "$ref" > openapi/SOURCE
else gh api "repos/$repo/commits/$ref" -q .sha > openapi/SOURCE; fi
pnpm gen:api
echo "openapi/v1.json is now $repo@$(cat openapi/SOURCE); commit it with src/api/schema.d.ts"
