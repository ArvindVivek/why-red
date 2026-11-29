// `npm run eval -- --week A|B --ai rules|claude` (design 8): replay one sample week offline through the pure
// pipeline and an in-memory store, print the scores beside both baselines, and save them to eval/results/.
// This is a tool, not engine code, so reading the wall clock for `ranAt` is fine here.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { CauseAI, IngestPayload } from '../contracts';
import { budgetedLlm } from './budget';
import { rulesOnlyCauseAi } from '../ai/rulesOnlyCauseAi';
import { BRAND } from '../brand';
import { replay } from '../engine/replay';
import { rulesHash } from '../engine/rulesHash';
import { memoryStore } from '../store/memoryStore';
import { score, type EvalScore, type GroupingScore, type Truth } from './score';

// A script, not a module: importing it would run it, so nothing here is exported.
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

class CliError extends Error {}

const USAGE = 'Usage: npm run eval -- --week A|B --ai rules|claude [--max-usd 0.45]';
/** One Claude run of a week costs a few cents; this stops a runaway loop well under the $0.50 a run may spend. */
const DEFAULT_MAX_USD = 0.45;

/** Counts the answers that really came from AI; a rules answer costs nothing. */
function countingAi(ai: CauseAI): { ai: CauseAI; calls: () => number } {
  let calls = 0;
  return {
    ai: {
      async sameCause(a, b) {
        const res = await ai.sameCause(a, b);
        if (res.source === 'ai') calls += 1;
        return res;
      },
      async nameCause(c) {
        const res = await ai.nameCause(c);
        if (res.source === 'ai') calls += 1;
        return res;
      },
    },
    calls: () => calls,
  };
}

/**
 * Claude mode: the real kit getLlm(), run in plain Node through the kit's node runtime (C19: in-memory KVS and SQL
 * for its cache, caps and trace), wrapped so one run can never spend more than `maxUsd`. Past it every call answers
 * cap_reached, which claudeCauseAi turns into the rules answer.
 */
async function claudeAi(maxUsd: number): Promise<{ ai: CauseAI; spentUsd: () => number; calls: () => number }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new CliError('Claude mode needs ANTHROPIC_API_KEY in the environment.');
  // Loaded only here, so rules mode never touches the kit.
  const [{ getLlm }, { useNodeRuntime }, { setKitRuntime }, { claudeCauseAi }, { createCaps, memoryCounter }] =
    await Promise.all([
      import('../kit'), import('../kit/testing/node'), import('../kitAdapter'), import('../ai/claudeCauseAi'),
      import('../ai/caps'),
    ]);
  // Kept for the life of the process; the CLI exits when the run ends.
  useNodeRuntime();
  const budget = budgetedLlm(getLlm(), maxUsd);
  setKitRuntime({ getLlm: () => budget.llm });
  // The production caps (30 pair calls per hour), counted in memory instead of Forge SQL.
  return { ai: claudeCauseAi({ caps: createCaps(memoryCounter()) }), spentUsd: budget.spentUsd, calls: budget.calls };
}

function readJson<T>(path: string, what: string): T {
  if (!existsSync(path)) {
    throw new CliError(`The ${what} file is missing: ${path}. Build it first with npm run seed:build.`);
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch {
    throw new CliError(`The ${what} file is not valid JSON: ${path}.`);
  }
}

const pct = (n: number): string => n.toFixed(3);

function row(name: string, g: GroupingScore): string {
  return `${name.padEnd(22)}${pct(g.precision).padStart(10)}${pct(g.recall).padStart(8)}`
    + `${`${g.causesFound}/${g.causesTotal}`.padStart(8)}${String(g.groups).padStart(8)}`;
}

function formatTable(s: EvalScore, hash: string): string {
  const m = s.metrics;
  const wrongRuns = s.wrongNotYoursRuns.length > 0 ? ` (runs ${s.wrongNotYoursRuns.join(', ')})` : '';
  return [
    `Week ${s.week}  rules_hash ${hash}`,
    '',
    `${'Grouping'.padEnd(22)}${'precision'.padStart(10)}${'recall'.padStart(8)}${'found'.padStart(8)}`
      + `${'groups'.padStart(8)}`,
    row(`${BRAND.displayName} rules`, m),
    row('Exact signature only', s.baselines.exactSignature),
    row('One per test', s.baselines.perTest),
    '',
    `Red builds          ${m.redBuilds}`,
    `Issues filed        ${m.issues} (expected ${s.expected.issues})`,
    `Banners             ${m.banners} (expected ${s.expected.banners})`,
    `Causes found        ${m.causesFound} of ${m.causesTotal} (expected ${s.expected.causes})`,
    `Per-test issues     ${m.perTest}`,
    `Wrong "Not yours"   ${m.wrongNotYours}${wrongRuns}`,
    `"Not yours" found   ${pct(m.notYoursCoverage)}`,
    `AI                  ${m.aiCalls} calls, $${m.aiCostUsd.toFixed(4)}`,
    '',
    'True cause -> predicted cause (failures, purity)',
    ...s.perCause.map((r) => `  ${r.trueCause} -> ${r.predicted} (${r.failures}, ${pct(r.purity)})`),
  ].join('\n');
}

async function main(argv: string[]): Promise<void> {
  let values: { week?: string; ai?: string; root?: string; 'max-usd'?: string };
  try {
    // --root points the tool at another copy of seed/ and eval/ (used to try it on made-up data).
    ({ values } = parseArgs({
      args: argv,
      options: { week: { type: 'string' }, ai: { type: 'string' }, root: { type: 'string' }, 'max-usd': { type: 'string' } },
    }));
  } catch {
    throw new CliError(USAGE);
  }
  const week = (values.week ?? '').toUpperCase();
  const mode = values.ai ?? 'rules';
  if (week !== 'A' && week !== 'B') throw new CliError(USAGE);
  if (mode !== 'rules' && mode !== 'claude') throw new CliError(USAGE);
  const maxUsd = Number(values['max-usd'] ?? DEFAULT_MAX_USD);
  if (!Number.isFinite(maxUsd) || maxUsd <= 0) throw new CliError(USAGE);
  const root = values.root ?? REPO_ROOT;

  const payloads = readJson<IngestPayload[]>(join(root, 'seed', `week${week}`, 'payloads.json'),
    `Week ${week} payloads`);
  const truth = readJson<Truth>(join(root, 'seed', `week${week}.truth.json`), `Week ${week} truth`);

  const claude = mode === 'claude' ? await claudeAi(maxUsd) : null;
  const counter = countingAi(claude?.ai ?? rulesOnlyCauseAi());
  const store = memoryStore();
  const out = await replay(payloads, counter.ai, store, { source: week === 'A' ? 'weekA' : 'weekB' });
  const result = score({
    truth, runs: await store.runs({}), failures: await store.failures({}),
    causes: (await store.causes()).filter((c) => c.signatureHashes.length > 0),
    actions: out.actions, verdicts: out.verdicts, aiCalls: counter.calls(), aiCostUsd: claude?.spentUsd() ?? 0,
  });
  if (claude) console.log(`Model calls ${claude.calls()} (budget $${maxUsd.toFixed(2)})\n`);
  const hash = rulesHash();
  const frozenPath = join(root, 'seed', 'FROZEN.json');
  const frozen = existsSync(frozenPath)
    && (JSON.parse(readFileSync(frozenPath, 'utf8')) as { rulesHash?: string }).rulesHash === hash;
  const ranAt = new Date().toISOString();

  console.log(formatTable(result, hash));
  const dir = join(root, 'eval', 'results');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `week${week}.${mode}.json`);
  writeFileSync(file, `${JSON.stringify({ ...result, ai: mode, rulesHash: hash, frozen, ranAt }, null, 2)}\n`);
  console.log(`\nSaved ${file}`);
}

main(process.argv.slice(2)).catch((err: unknown) => {
  if (err instanceof CliError) console.error(err.message);
  else console.error('The eval stopped with an error:', err);
  process.exit(1);
});
