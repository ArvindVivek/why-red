// Week B is sacred (design 8, CLAUDE.md rule 4): a hold-out score counts only when it was made with the frozen
// rules. Only result files and FROZEN.json are read here; Week B payloads are never opened.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { rulesHash } from '../src/engine/rulesHash';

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

  // The hold-out proves the rules were not tuned on its answers, so the rules today must be the rules at the freeze.
  // A crash fix may change them only with --force and a note on the page and in eval/results/history.json (rule 4).
  it.runIf(existsSync(FROZEN))('the rules today are the frozen rules', () => {
    const frozen = JSON.parse(readFileSync(FROZEN, 'utf8')) as { rulesHash: string };
    expect(rulesHash()).toBe(frozen.rulesHash);
  });

  it.runIf(existsSync(FROZEN))('every Week B log was captured after the freeze', () => {
    const frozenAt = Date.parse((JSON.parse(readFileSync(FROZEN, 'utf8')) as { frozenAt: string }).frozenAt);
    const metas = metaFiles(join(ROOT, 'demo', 'raw', 'weekB'));
    for (const file of metas) {
      const { capturedAt } = JSON.parse(readFileSync(file, 'utf8')) as { capturedAt: string };
      expect({ file, after: Date.parse(capturedAt) > frozenAt }).toEqual({ file, after: true });
    }
  });

  it('no rule, prompt or constant reads Week B', () => {
    const offenders = sourceFiles([join(ROOT, 'src', 'engine'), join(ROOT, 'src', 'ai')])
      .filter((f) => /weekB|demo\/raw|seed\/week/i.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});

/** Capture meta files only (timestamps), never the logs or payloads themselves. */
function metaFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.meta.json'))
    .map((f) => join(dir, f));
}

function sourceFiles(dirs: string[]): string[] {
  return dirs.flatMap((dir) => readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(dir, f)));
}
