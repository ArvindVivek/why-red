#!/usr/bin/env bash
# CI step "image": pulls the base images the tool images are built from.
# REGISTRY points at the registry to pull from (for the demo capture, the simulated 429 stub).
set -euo pipefail
REGISTRY="${REGISTRY:?set REGISTRY}"
echo "pulling base images from ${REGISTRY} at $(date -u +%Y-%m-%dT%H:%M:%SZ)"
for image in library/python:3.13-slim library/alpine:3.22; do
  docker pull "${REGISTRY}/${image}"
done
echo "base images ready"
