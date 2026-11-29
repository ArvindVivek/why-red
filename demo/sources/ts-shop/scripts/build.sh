#!/usr/bin/env bash
# Compiles src/ with the TypeScript compiler that the build machine provides globally.
# package.json has no local copy of typescript, so a machine without a global tsc cannot build.
set -euo pipefail
echo "build started $(date -u +%Y-%m-%dT%H:%M:%SZ) with node $(node --version)"
tsc -p tsconfig.json
echo "build finished: $(find dist -name '*.js' | wc -l) files in dist/"
