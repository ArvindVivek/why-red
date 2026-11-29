// Week B is sacred (design 8, CLAUDE.md rule 4): a hold-out score counts only when it was made with the frozen
// rules. Only result files and FROZEN.json are read here; Week B payloads are never opened.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const FROZEN = join(ROOT, 'seed', 'FROZEN.json');
const RESULTS = join(ROOT, 'eval', 'results');

function weekBResults(): string[] {
  if (!existsSync(RESULTS)) return [];
  return readdirSync(RESULTS).filter((f) => /^weekB\..+\.json$/.test(f)).sort();
}

describe('frozen rules', () => {
  it.runIf(existsSync(FROZEN))('every Week B result carries the frozen rules_hash', () => {
    const frozen = JSON.parse(readFileSync(FROZEN, 'utf8')) as { rulesHash: string };
    expect(frozen.rulesHash).toMatch(/^[0-9a-f]{16}$/);
    for (const file of weekBResults()) {
      const result = JSON.parse(readFileSync(join(RESULTS, file), 'utf8')) as { rulesHash?: string };
      expect({ file, rulesHash: result.rulesHash }).toEqual({ file, rulesHash: frozen.rulesHash });
    }
  });

  it.runIf(!existsSync(FROZEN))('no Week B result exists before the freeze', () => {
    expect(weekBResults()).toEqual([]);
  });
});
