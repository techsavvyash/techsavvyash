#!/usr/bin/env bash
# Vercel clones only the last 10 commits; post dates come from git history,
# so fetch all of it, and refuse to build (keeping the live deploy) if we can't.
set -euo pipefail

if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  git fetch --unshallow --quiet origin ||
    git fetch --unshallow --quiet https://github.com/techsavvyash/techsavvyash.git
fi
if [ "$(git rev-parse --is-shallow-repository)" != false ]; then
  echo "Shallow clone: refusing to build with wrong post dates" >&2
  exit 1
fi

npx quartz plugin install
# Vercel builds in UTC; show dates as they were in IST, where the posts were written.
TZ=Asia/Kolkata npx quartz build
