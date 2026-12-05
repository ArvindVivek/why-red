#!/bin/bash
# The "go-test" job of infra-tools. BRANCH=1 checks out the SHOP-168 branch's change first (go-tools/_branch).
echo "runner started $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "==> $(go version)"
mkdir -p /tmp/work
cp -r /src/go-tools/. /tmp/work/
cd /tmp/work || exit 1
if [ "${BRANCH:-}" = "1" ]; then
  cp /tmp/work/_branch/retry/backoff.go /tmp/work/retry/backoff.go
fi
echo "==> go vet ./..."
go vet ./... || exit $?
echo "==> go test ./..."
go test ./...
