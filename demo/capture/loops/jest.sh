#!/usr/bin/env bash
# A ts-shop test job ("npm run ${SCRIPT}"), run RUNS times in one container after one `npm ci`.
# Mounts: /src (ts-shop, read-only), /out (one <i>.log, <i>.exit and <i>.time per run).
# Each run starts the way a fresh CI machine does: no shared SQLite file and an empty Jest cache.
# (With a warm cache Jest schedules the workers differently and the fixture race almost never shows.)
set -u
export npm_config_update_notifier=false
mkdir -p /ci
cp -r /src /ci/ts-shop
cd /ci/ts-shop || exit 2
npm ci --no-audit --no-fund > /out/install.log 2>&1 || exit 2
for i in $(seq 1 "${RUNS:?}"); do
  rm -f /tmp/ts-shop-fixture.db /tmp/ts-shop-fixture.db-wal /tmp/ts-shop-fixture.db-shm
  ./node_modules/.bin/jest --clearCache > /dev/null 2>&1
  date -u +%Y-%m-%dT%H:%M:%SZ > "/out/${i}.time"
  npm run "${SCRIPT:?}" > "/out/${i}.log" 2>&1
  echo "$?" > "/out/${i}.exit"
done
