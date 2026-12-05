#!/bin/bash
# The "test" job of a py-billing-style repo: install the pinned dependency, then (on success) import it.
# PIN is the pinned requirement, PIP_ARGS is extra pip flags (the outage runs point pip at a dead mirror).
echo "runner started $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "==> $(python --version 2>&1) on $(uname -m)"
echo "==> pip install -r requirements.txt   (pinned: ${PIN})"
# shellcheck disable=SC2086
pip install --no-cache-dir ${PIP_ARGS:-} "${PIN}" || exit $?
echo "==> pytest"
python -c "import ${MODULE}; print('imported', '${MODULE}', ${MODULE}.__version__)"
