import { describe, expect, it } from 'vitest';
import { classify, PATTERNS } from '../../src/engine/patterns';

const KB100 = 100 * 1024;

/** Repeats `unit` until the line is at least 100 KB. */
function longLine(unit: string, tail = ''): string {
  return unit.repeat(Math.ceil(KB100 / unit.length)) + tail;
}

function timed(line: string): { ms: number; id: string | undefined } {
  const start = performance.now();
  const hit = classify(line);
  return { ms: performance.now() - start, id: hit?.pattern.id };
}

describe('classify on hostile lines', () => {
  // Each line repeats the opening of a pattern that once used an unbounded ".*", so every start position
  // used to scan to the end of the line: quadratic work on a 100 KB log line.
  const hostile: [string, string][] = [
    ['repeated expect(', longLine('expect(')],
    ['repeated dial tcp', longLine('dial tcp ')],
    ['Expected with no end', `Expected ${longLine(' ')}`],
    ['one long word', longLine('A')],
    ['many short words', longLine('Ab ')],
    ['exit code runs', longLine('exit code ')],
  ];
  for (const [name, line] of hostile) {
    it(`classifies a 100 KB line (${name}) in under 50 ms`, () => {
      classify(line.slice(0, 1000)); // warm the regex engine so the timing measures matching only
      expect(line.length).toBeGreaterThanOrEqual(KB100);
      expect(timed(line).ms).toBeLessThan(50);
    });
  }

  it('keeps every pattern linear on its own, without the length cap', () => {
    for (const p of PATTERNS) {
      const re = new RegExp(p.source, p.flags);
      for (const [name, line] of hostile) {
        // Best of 3: on a busy machine one run can stall past 50 ms (seen at 70 ms under load average 21),
        // while a pattern with runaway backtracking takes seconds on every run, so it still fails.
        let best = Infinity;
        for (let run = 0; run < 3; run++) {
          const start = performance.now();
          re.test(line);
          best = Math.min(best, performance.now() - start);
        }
        expect(best, `${p.id} on ${name}`).toBeLessThan(50);
      }
    }
  });

  it('has no unbounded ".*" left in any pattern', () => {
    for (const p of PATTERNS) expect(p.source, p.id).not.toMatch(/\.\*|\.\+/);
  });
});

describe('classify keeps matching real error lines', () => {
  const cases: [string, string][] = [
    ['expect(received).toBe(expected) // Object.is equality', 'assertion-expect'],
    ['    expect(screen.getByText("Total")).not.toBeInTheDocument()', 'assertion-expect'],
    ['Expected: "cancelled"', 'assertion-expect'],
    ['dial tcp 10.255.255.1:443: i/o timeout', 'network-named'],
    ['Get "https://registry-1.docker.io/v2/": dial tcp [2600:1f18::1]:443: i/o timeout', 'network-named'],
    ['npm error network timeout at: http://npm-mirror.internal/yocto-queue/-/yocto-queue-0.1.0.tgz', 'network-named'],
    ['/home/runner/work/_temp/a.sh: line 1: tsc: command not found', 'missing-tool-not-found'],
    ['Error: Process completed with exit code 127.', 'missing-tool-exit-127'],
  ];
  for (const [line, id] of cases) {
    it(`classifies "${line.slice(0, 50)}" as ${id}`, () => {
      expect(classify(line)?.pattern.id).toBe(id);
    });
  }

  it('still finds an error near the start of a very long line', () => {
    expect(timed(`dial tcp 10.0.0.1:443: i/o timeout ${longLine('x')}`).id).toBe('network-named');
  });
});
