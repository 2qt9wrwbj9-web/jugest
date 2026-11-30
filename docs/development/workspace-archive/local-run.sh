#!/usr/bin/env bash
set -eu
export PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1
export LD_LIBRARY_PATH="$PWD/browserdeps/debian/root/usr/lib/x86_64-linux-gnu:${LD_LIBRARY_PATH:-}"
JUGEST_ACCESS_ENABLED=0 JUGEST_PIA_ACCESS_MODE=public node serve.mjs > /dev/null &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
for ((i=0;i<80;i++)); do
  if curl -s --noproxy '*' -o /dev/null http://127.0.0.1:4312/; then break; fi
  sleep .05
done
"$@"
