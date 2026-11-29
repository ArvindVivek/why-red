#!/usr/bin/env bash
# The ts-shop "build" job, run RUNS times in one container: a fresh checkout, `npm ci`, `npm run build`.
# Mounts: /src (ts-shop, read-only), /out (one <i>.log, <i>.exit and <i>.time per run).
# On ubuntu:26.04 there is no global tsc, so the build step fails; GLOBAL_TSC=1 installs one first
# (the way the older runner image shipped it) to capture passing builds.
set -u
export npm_config_update_notifier=false
if [ -d /opt/node/bin ]; then export PATH="/opt/node/bin:${PATH}"; fi
if [ "${GLOBAL_TSC:-0}" = "1" ]; then
  npm install --global --prefix /usr/local typescript@5.9.3 > /dev/null 2>&1 || exit 2
  export PATH="/usr/local/bin:${PATH}"
fi
for i in $(seq 1 "${RUNS:?}"); do
  rm -rf /ci/ts-shop
  mkdir -p /ci
  cp -r /src /ci/ts-shop
  cd /ci/ts-shop || exit 2
  date -u +%Y-%m-%dT%H:%M:%SZ > "/out/${i}.time"
  { npm ci --no-audit --no-fund && npm run build; } > "/out/${i}.log" 2>&1
  echo "$?" > "/out/${i}.exit"
  cd / || exit 2
done
