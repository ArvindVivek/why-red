#!/usr/bin/env bash
# The py-billing "test" job, run RUNS times in one container.
# VERSION picks the code: empty for the good version, or a folder under versions/ whose files are laid
# over a fresh copy (9f3e1c2 = the tax rounding change, c4d5e6f = its fix). No git repo is involved.
# Mounts: /src (py-billing, read-only), /out (one <i>.log, <i>.exit and <i>.time per run).
set -u
pip install --quiet --disable-pip-version-check --root-user-action=ignore -r /src/requirements-dev.txt \
  > /out/install.log 2>&1 || exit 2
for i in $(seq 1 "${RUNS:?}"); do
  rm -rf /ci/billing
  mkdir -p /ci
  cp -r /src /ci/billing
  if [ -n "${VERSION:-}" ]; then cp -r "/src/versions/${VERSION}/." /ci/billing/; fi
  rm -rf /ci/billing/versions
  cd /ci/billing || exit 2
  date -u +%Y-%m-%dT%H:%M:%SZ > "/out/${i}.time"
  python -m pytest > "/out/${i}.log" 2>&1
  echo "$?" > "/out/${i}.exit"
  cd / || exit 2
done
