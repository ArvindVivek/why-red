"""Loads the integration test fixtures into memory, one 16 MB shard at a time (infra-tools "test" job).

SHARDS is how many shards the run loads. The full suite loads 40 shards (640 MB), so on a runner
with a small memory limit the kernel kills the process.
"""
import os
import sys

shards = int(os.environ.get("SHARDS", "40"))
held = []
for i in range(1, shards + 1):
    held.append(bytearray(b"\x01") * (16 * 1024 * 1024))
    print(f"loaded fixture shard {i}/{shards} (16 MB each)", flush=True)
print(f"all {shards} shards loaded, {len(held) * 16} MB resident", flush=True)
sys.exit(0)
