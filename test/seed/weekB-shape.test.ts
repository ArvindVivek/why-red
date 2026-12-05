// Pins the shape of the Week B (hold-out) seed: its size, its five causes, its real captures and the
// one cause that is a branch's own change. Reads only seed files and demo/raw/weekB, never the engine.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { IngestPayload } from '../../src/contracts';
import type { CaptureMeta, Truth } from '../../demo/build-seed';
import { loadWeek } from '../../src/seed/weeks';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = <T>(rel: string): T => JSON.parse(readFileSync(path.join(ROOT, rel), 'utf8')) as T;

const FREEZE = '2026-12-05T01:31:32Z';
const CAUSES = ['py314-pin', 'port-collision', 'dns-dead-host', 'oom-kill', 'go-regression'];

const payloads = readJson<IngestPayload[]>('seed/weekB/payloads.json');
const truth = readJson<Truth>('seed/weekB.truth.json');
const schedule = readJson<{
  runs: { runId: string; branch: string; status: string; cause: string | null; introducedByBranch?: boolean; startedAt: string }[];
}>('demo/raw/weekB/schedule.json');

const failed = payloads.filter((p) => p.status === 'failed');
const causeOf = (p: IngestPayload): string => truth.failures[p.runId];
const dayOf = (iso: string): string => iso.slice(0, 10);

describe('Week B seed shape', () => {
  it('has at least 70 failed runs, at most 200 runs in all, and five days', () => {
    expect(failed.length).toBeGreaterThanOrEqual(70);
    expect(payloads.length).toBeLessThanOrEqual(200);
    expect(payloads.length - failed.length).toBeGreaterThanOrEqual(60);
    expect(new Set(payloads.map((p) => dayOf(p.startedAt))).size).toBe(5);
  });

  it('has exactly the five causes, and states what it should produce', () => {
    expect([...new Set(Object.values(truth.failures))].sort()).toEqual([...CAUSES].sort());
    expect(truth.expected).toEqual({ causes: 5, issues: 4, banners: 1 });
  });

  it('gives every failed run a log and a true cause, and no passing run a log', () => {
    for (const p of failed) {
      expect(p.logTail, `run ${p.runId}`).toBeTruthy();
      expect(CAUSES).toContain(causeOf(p));
    }
    for (const p of payloads.filter((x) => x.status === 'passed')) expect(p.logTail).toBeUndefined();
  });

  it('marks only go-regression branch runs as introduced by the branch', () => {
    const flagged = schedule.runs.filter((r) => r.introducedByBranch === true);
    expect(flagged.length).toBeGreaterThan(0);
    for (const r of schedule.runs) {
      if (r.status !== 'failed' || r.branch === 'main') expect(r.introducedByBranch).toBeUndefined();
      else expect(r.introducedByBranch).toBe(r.cause === 'go-regression');
    }
    for (const [id, v] of Object.entries(truth.runs)) {
      for (const [cause, flag] of Object.entries(v.introducedByBranch)) expect(flag, `${id} ${cause}`).toBe(cause === 'go-regression');
    }
    for (const p of failed.filter((x) => causeOf(x) === 'go-regression')) expect(p.branch).not.toBe('main');
  });

  it('keeps each cause to its story: one-day outage, repeats elsewhere, one repo for the memory kill', () => {
    const daysOf = (cause: string) => new Set(failed.filter((p) => causeOf(p) === cause).map((p) => dayOf(p.startedAt)));
    expect(daysOf('dns-dead-host').size).toBe(1);
    expect(daysOf('port-collision').size).toBeGreaterThanOrEqual(2);
    expect(daysOf('oom-kill').size).toBeGreaterThanOrEqual(2);
    expect(daysOf('py314-pin').size).toBeGreaterThanOrEqual(2);
    expect(failed.filter((p) => causeOf(p) === 'oom-kill').length).toBeGreaterThanOrEqual(3);
    expect(failed.filter((p) => causeOf(p) === 'py314-pin').every((p) => p.runnerImage === 'ubuntu-26.04')).toBe(true);
    expect(new Set(failed.filter((p) => causeOf(p) === 'go-regression').map((p) => p.repo))).toEqual(new Set(['infra-tools']));
  });

  it('uses new work item keys and real-looking shas', () => {
    for (const p of payloads) {
      expect(p.sha).toMatch(/^[0-9a-f]{40}$/);
      if (p.branch !== 'main') {
        const key = Number(/^feature\/SHOP-(\d+)-/.exec(p.branch)?.[1]);
        expect(key).toBeGreaterThanOrEqual(161);
        expect(key).toBeLessThanOrEqual(175);
      }
    }
  });
});

describe('Week B captures', () => {
  const rawDir = path.join(ROOT, 'demo/raw/weekB');
  const metas = readdirSync(rawDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => readdirSync(path.join(rawDir, d.name)).filter((f) => f.endsWith('.meta.json'))
      .map((f) => ({ dir: d.name, file: f, meta: JSON.parse(readFileSync(path.join(rawDir, d.name, f), 'utf8')) as CaptureMeta })));

  it('was captured after the rules were frozen, and never simulated', () => {
    expect(metas.length).toBeGreaterThan(0);
    for (const m of metas) {
      expect(m.meta.capturedAt > FREEZE, `${m.dir}/${m.file}`).toBe(true);
      expect(m.meta.simulated).toBeUndefined();
    }
  });

  it('has a log next to every failed capture and none next to a passing stub', () => {
    for (const m of metas) {
      const log = path.join(rawDir, m.dir, m.file.replace('.meta.json', '.log'));
      expect(existsSync(log), `${m.dir}/${m.file}`).toBe(m.dir !== 'passing');
    }
  });

  it('is bundled, so "Load hold-out week" loads it instead of failing', () => {
    const week = loadWeek('B');
    expect(week?.source).toBe('weekB');
    expect(week?.payloads).toHaveLength(payloads.length);
    expect(week?.truth.expected).toEqual({ causes: 5, issues: 4, banners: 1 });
  });

  it('ships a score made with the frozen rules', () => {
    const frozen = readJson<{ rulesHash: string }>('seed/FROZEN.json');
    const result = readJson<{ week: string; rulesHash: string; frozen: boolean }>('eval/results/weekB.rules.json');
    expect(result).toMatchObject({ week: 'B', rulesHash: frozen.rulesHash });
  });
});
