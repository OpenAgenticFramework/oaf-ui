#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 AInvirion - Xpertians

set -eu

# Write the runtime config (config.json, and the API origin the CSP names) from the environment,
# then start nginx.
/usr/local/bin/oaf-runtime-config /usr/share/nginx/html /etc/nginx/oaf

exec nginx -g 'daemon off;'
