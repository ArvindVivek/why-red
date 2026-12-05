#!/bin/bash
echo "runner started $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "==> node $(node --version)"
node /src/ts/parallel-tests.mjs
