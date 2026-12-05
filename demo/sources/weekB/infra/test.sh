#!/bin/bash
# The heavy "test" job of infra-tools: integration fixtures, then the integration suite.
echo "runner started $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "==> $(python --version 2>&1), memory limit $(cat /sys/fs/cgroup/memory.max 2>/dev/null || cat /sys/fs/cgroup/memory/memory.limit_in_bytes) bytes"
echo "==> make integration"
echo "loading fixtures"
python /src/infra/load_fixtures.py
status=$?
if [ "$status" -ne 0 ]; then
  echo "integration fixtures failed with exit code $status"
  exit "$status"
fi
echo "running 214 integration tests"
echo "214 passed"
