#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' 'Install Node.js 22.12+ or 24+.' >&2
  exit 1
fi
exec node scripts/serve.mjs
