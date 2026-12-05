#!/bin/bash
# The install step of the "unit" and "build" jobs. REGISTRY is the package mirror the runner is pointed at.
echo "runner started $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "==> node $(node --version), npm $(npm --version)"
mkdir -p /tmp/app
cp /src/ts/package.json /tmp/app/package.json
cd /tmp/app || exit 1
echo "==> npm install   (registry ${REGISTRY})"
npm install --registry "${REGISTRY}" --no-audit --no-fund
