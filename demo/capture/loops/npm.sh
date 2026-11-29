#!/usr/bin/env bash
# A ts-shop job ("npm ci", then "npm run ${SCRIPT}") while the package mirror does not answer.
# npm_config_registry points at the mirror (a tarpit, see ../tarpit.mjs); the cache is cleared before
# each run so every run really fetches. Short fetch timeout and no retries keep each run near a minute.
# Mounts: /src (ts-shop, read-only), /out (one <i>.log, <i>.exit and <i>.time per run).
set -u
export npm_config_update_notifier=false
export npm_config_registry="${REGISTRY:?}"
for i in $(seq 1 "${RUNS:?}"); do
  rm -rf /ci/ts-shop /root/.npm
  mkdir -p /ci
  cp -r /src /ci/ts-shop
  cd /ci/ts-shop || exit 2
  date -u +%Y-%m-%dT%H:%M:%SZ > "/out/${i}.time"
  { npm ci --no-audit --no-fund --fetch-timeout=3000 --fetch-retries=0 && npm run "${SCRIPT:?}"; } \
    > "/out/${i}.log" 2>&1
  echo "$?" > "/out/${i}.exit"
  cd / || exit 2
done
