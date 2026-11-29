import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BRAND } from '../../src/brand';
import type { IngestPayload } from '../../src/contracts';

const SCRIPT = resolve(__dirname, '../../ci/same-cause-post.sh');
const SECRET = 'sekret-Zm9vYmFyYmF6cXV4-never-print-me';
const MAX_BYTES = 65536;
const run = promisify(execFile);

const has = (cmd: string): boolean => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0;
const hasJq = has('jq');
const hasPython = has('python3');

let root: string; // scratch folder for everything below
let repo: string; // a git repo with a fake origin/main and three commits on a feature branch
let logDir: string;
let branchShas: string[]; // newest first, as `git rev-list` prints them

const git = (...args: string[]): string =>
  execFileSync('git', ['-C', repo, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com',
      GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
    },
  }).trim();

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'same-cause-ci-'));
  repo = join(root, 'repo');
  logDir = join(root, 'logs');
  mkdirSync(repo);
  mkdirSync(logDir);
  git('init', '--quiet', '--initial-branch=main');
  git('commit', '--quiet', '--allow-empty', '-m', 'base');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD'); // stands in for the fetched main branch
  git('checkout', '--quiet', '-b', 'feature/PAY-7');
  for (const n of [1, 2, 3]) git('commit', '--quiet', '--allow-empty', '-m', `change ${n}`);
  branchShas = git('rev-list', '--max-count=50', 'origin/main..HEAD').split('\n');
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

function writeLog(name: string, content: string | Buffer): string {
  const path = join(logDir, name);
  writeFileSync(path, content);
  return path;
}

// A clean environment: nothing from the machine running the tests (for example real GITHUB_* values).
function baseEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  return { PATH: process.env.PATH, HOME: root, LANG: 'C.UTF-8', ...extra };
}

function githubPr(extra: Record<string, string> = {}): Record<string, string> {
  return {
    GITHUB_ACTIONS: 'true',
    GITHUB_REPOSITORY: 'acme/web',
    GITHUB_EVENT_NAME: 'pull_request',
    GITHUB_REF: 'refs/pull/12/merge',
    GITHUB_REF_NAME: '12/merge',
    GITHUB_HEAD_REF: 'feature/PAY-7',
    GITHUB_BASE_REF: 'main',
    GITHUB_SHA: 'abcdef0123456789abcdef0123456789abcdef01',
    GITHUB_JOB: 'build',
    GITHUB_RUN_ID: '9001',
    GITHUB_RUN_ATTEMPT: '2',
    GITHUB_SERVER_URL: 'https://github.com',
    ImageOS: 'ubuntu22',
    ImageVersion: '20241111.1',
    SAME_CAUSE_STATUS: 'failure',
    SAME_CAUSE_PR_OPENED_AT: '2026-11-20T09:30:00Z',
    SAME_CAUSE_STARTED_AT: '2026-11-21T10:00:00Z',
    SAME_CAUSE_DEFAULT_BRANCH: 'main',
    ...extra,
  };
}

function bitbucketBranch(extra: Record<string, string> = {}): Record<string, string> {
  return {
    BITBUCKET_BUILD_NUMBER: '88',
    BITBUCKET_PIPELINE_UUID: '{1b2c3d4e-0000-1111-2222-333344445555}',
    BITBUCKET_REPO_FULL_NAME: 'acme/api',
    BITBUCKET_BRANCH: 'feature/PAY-7',
    BITBUCKET_COMMIT: '0123456789abcdef0123456789abcdef01234567',
    BITBUCKET_EXIT_CODE: '1',
    SAME_CAUSE_RUNNER_IMAGE: 'node:22',
    SAME_CAUSE_JOB: 'build',
    SAME_CAUSE_STARTED_AT: '2026-11-21T11:00:00Z',
    ...extra,
  };
}

interface Result { status: number | null; stdout: string; stderr: string }

function runScript(env: Record<string, string>, cwd: string = repo): Result {
  const r = spawnSync('bash', [SCRIPT], {
    cwd,
    env: baseEnv({ SAME_CAUSE_DRY_RUN: '1', SAME_CAUSE_SECRET: SECRET, ...env }),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

function payloadOf(env: Record<string, string>): Record<string, unknown> {
  const r = runScript(env);
  expect(r.status, r.stderr).toBe(0);
  expect(r.stderr).toBe('');
  return JSON.parse(r.stdout) as Record<string, unknown>;
}

const isString = (v: unknown): v is string => typeof v === 'string';
const isIso = (v: unknown): boolean => isString(v) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v);

// Checks every IngestPayload field and type (src/contracts.ts); `simulated` is for the seeder, never sent by CI.
function expectIngestPayload(p: Record<string, unknown>): asserts p is Record<string, unknown> & IngestPayload {
  const allowed = [
    'ci', 'repo', 'branch', 'defaultBranch', 'sha', 'branchShas', 'prNumber', 'prTarget', 'prState', 'prOpenedAt',
    'job', 'attempt', 'runId', 'runUrl', 'runnerImage', 'status', 'startedAt', 'logTail', 'junitXml',
  ];
  expect(Object.keys(p).filter((k) => !allowed.includes(k))).toEqual([]);
  expect(['github', 'bitbucket']).toContain(p.ci);
  for (const k of ['repo', 'branch', 'defaultBranch', 'job', 'runId', 'runUrl']) {
    expect(isString(p[k]) && (p[k] as string).length > 0, `${k} is a non-empty string`).toBe(true);
  }
  expect((p.repo as string).length).toBeLessThanOrEqual(200);
  expect((p.branch as string).length).toBeLessThanOrEqual(200);
  expect(p.sha).toMatch(/^[0-9a-f]{7,40}$/);
  expect(Array.isArray(p.branchShas)).toBe(true);
  expect((p.branchShas as unknown[]).length).toBeLessThanOrEqual(50);
  for (const s of p.branchShas as unknown[]) expect(s).toMatch(/^[0-9a-f]{7,40}$/);
  expect(p.prNumber === null || Number.isInteger(p.prNumber)).toBe(true);
  expect(p.prTarget === null || isString(p.prTarget)).toBe(true);
  expect(p.prState === null || ['open', 'closed', 'merged'].includes(p.prState as string)).toBe(true);
  expect(p.prOpenedAt === null || isIso(p.prOpenedAt)).toBe(true);
  expect(Number.isInteger(p.attempt) && (p.attempt as number) >= 1).toBe(true);
  expect(p.runnerImage === null || isString(p.runnerImage)).toBe(true);
  expect(['failed', 'passed']).toContain(p.status);
  expect(isIso(p.startedAt)).toBe(true);
  for (const k of ['logTail', 'junitXml']) {
    if (k in p) expect(Buffer.byteLength(p[k] as string)).toBeLessThanOrEqual(MAX_BYTES);
  }
}

describe('ci/same-cause-post.sh payload', () => {
  it('builds a valid payload for a failed GitHub pull request run', () => {
    const log = writeLog('gh.log', 'step 1\nError: connect ECONNREFUSED 127.0.0.1:5432\n');
    const p = payloadOf(githubPr({ SAME_CAUSE_LOG: log }));
    expectIngestPayload(p);
    expect(p).toMatchObject({
      ci: 'github', repo: 'acme/web', branch: 'feature/PAY-7', defaultBranch: 'main',
      sha: 'abcdef0123456789abcdef0123456789abcdef01', branchShas,
      prNumber: 12, prTarget: 'main', prState: 'open', prOpenedAt: '2026-11-20T09:30:00Z',
      job: 'build', attempt: 2, runId: '9001', runUrl: 'https://github.com/acme/web/actions/runs/9001',
      runnerImage: 'ubuntu22-20241111.1', status: 'failed', startedAt: '2026-11-21T10:00:00Z',
      logTail: 'step 1\nError: connect ECONNREFUSED 127.0.0.1:5432\n',
    });
    expect(branchShas).toHaveLength(3);
  });

  it('builds a valid payload for a failed Bitbucket branch run and sends no PR open time', () => {
    const log = writeLog('bb.log', 'npm ERR! code ELIFECYCLE\n');
    const p = payloadOf(bitbucketBranch({ SAME_CAUSE_LOG: log, SAME_CAUSE_PR_OPENED_AT: '2026-01-01T00:00:00Z' }));
    expectIngestPayload(p);
    expect(p).toMatchObject({
      ci: 'bitbucket', repo: 'acme/api', branch: 'feature/PAY-7', defaultBranch: 'main', branchShas,
      prNumber: null, prTarget: null, prState: null, prOpenedAt: null,
      job: 'build', attempt: 1, runId: '1b2c3d4e-0000-1111-2222-333344445555',
      runUrl: 'https://bitbucket.org/acme/api/pipelines/results/88',
      runnerImage: 'node:22', status: 'failed', logTail: 'npm ERR! code ELIFECYCLE\n',
    });
  });

  it('reads the Bitbucket pull request id and target, but still no open time', () => {
    const p = payloadOf(bitbucketBranch({ BITBUCKET_PR_ID: '31', BITBUCKET_PR_DESTINATION_BRANCH: 'main' }));
    expectIngestPayload(p);
    expect(p).toMatchObject({ prNumber: 31, prTarget: 'main', prState: 'open', prOpenedAt: null });
  });

  it('sends a passed run with no logTail and no junitXml, even when files exist', () => {
    const log = writeLog('pass.log', 'all green\n');
    const junit = writeLog('pass.xml', '<testsuites/>');
    const p = payloadOf(githubPr({ SAME_CAUSE_STATUS: 'success', SAME_CAUSE_LOG: log, SAME_CAUSE_JUNIT: junit }));
    expectIngestPayload(p);
    expect(p.status).toBe('passed');
    expect(p).not.toHaveProperty('logTail');
    expect(p).not.toHaveProperty('junitXml');
    const bb = payloadOf(bitbucketBranch({ BITBUCKET_EXIT_CODE: '0', SAME_CAUSE_LOG: log }));
    expect(bb.status).toBe('passed');
    expect(bb).not.toHaveProperty('logTail');
  });

  it('keeps only the last 64 KB of a long log and of the JUnit report', () => {
    const lines: string[] = [];
    for (let i = 0; i < 20000; i++) lines.push(`line ${String(i).padStart(6, '0')} some build output`);
    const big = `${lines.join('\n')}\n`;
    expect(Buffer.byteLength(big)).toBeGreaterThan(MAX_BYTES * 5);
    const expectedTail = big.slice(-MAX_BYTES); // ASCII only, so characters equal bytes
    const p = payloadOf(githubPr({
      SAME_CAUSE_LOG: writeLog('big.log', big),
      SAME_CAUSE_JUNIT: writeLog('big.xml', `<a>${'x'.repeat(200000)}</a>`),
    }));
    expectIngestPayload(p);
    expect(Buffer.byteLength(p.logTail as string)).toBe(MAX_BYTES);
    expect(p.logTail).toBe(expectedTail);
    expect(Buffer.byteLength(p.junitXml as string)).toBe(MAX_BYTES);
    expect((p.junitXml as string).endsWith('</a>')).toBe(true);
  });

  it('round-trips quotes, backslashes, newlines, tabs, control characters and Unicode exactly', () => {
    const tricky = 'say "hi"\\n C:\\temp\\file\nline2\ttabbed\r\nbell\u0007 esc\u001b[31mred\u001b[0m \u00e9\u4e2d\ud83d\ude00 {"a":[1,2]}\n';
    const p = payloadOf(githubPr({ SAME_CAUSE_LOG: writeLog('tricky.log', tricky) }));
    expect(p.logTail).toBe(tricky);
  });

  it('drops invalid UTF-8 and NUL bytes so the JSON stays valid', () => {
    const raw = Buffer.concat([Buffer.from('before '), Buffer.from([0xff, 0xfe, 0x00, 0xc3]), Buffer.from(' after\n')]);
    const p = payloadOf(githubPr({ SAME_CAUSE_LOG: writeLog('bad.log', raw) }));
    expectIngestPayload(p);
    expect(p.logTail).toBe('before  after\n');
  });

  it('sends an empty branchShas list when the history is not available (shallow clone)', () => {
    const bare = join(root, 'no-origin');
    mkdirSync(bare);
    execFileSync('git', ['-C', bare, 'init', '--quiet']);
    const r = runScript(githubPr(), bare);
    expect(r.status, r.stderr).toBe(0);
    const p = JSON.parse(r.stdout) as Record<string, unknown>;
    expectIngestPayload(p);
    expect(p.branchShas).toEqual([]);
  });

  it('uses the ISO time of now when no start time is given', () => {
    const p = payloadOf(githubPr({ SAME_CAUSE_STARTED_AT: '' }));
    expect(isIso(p.startedAt)).toBe(true);
  });

  it.skipIf(!hasJq || !hasPython)('builds the same JSON with jq and with python3', () => {
    const log = writeLog('both.log', 'a "quoted" \\ value\nsecond line\u0001\n');
    const env = githubPr({ SAME_CAUSE_LOG: log, SAME_CAUSE_JUNIT: writeLog('both.xml', '<x a="1"/>') });
    const viaJq = JSON.parse(runScript({ ...env, SAME_CAUSE_JSON_TOOL: 'jq' }).stdout) as unknown;
    const viaPy = JSON.parse(runScript({ ...env, SAME_CAUSE_JSON_TOOL: 'python3' }).stdout) as unknown;
    expect(viaPy).toEqual(viaJq);
  });

  it.skipIf(!hasPython)('works with python3 alone', () => {
    const tricky = 'q"uote \\ back\nnew\n';
    const p = payloadOf(githubPr({ SAME_CAUSE_JSON_TOOL: 'python3', SAME_CAUSE_LOG: writeLog('py.log', tricky) }));
    expectIngestPayload(p);
    expect(p.logTail).toBe(tricky);
  });

  it('prints one plain warning and exits 0 when no JSON tool is available', () => {
    const r = runScript(githubPr({ SAME_CAUSE_JSON_TOOL: 'nothing' }));
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(r.stderr.trim().split('\n')).toHaveLength(1);
    expect(r.stderr).toMatch(/warning/);
  });
});

describe('ci/same-cause-post.sh posting', () => {
  it('exits 0 with a warning when the URL is missing (not a dry run)', () => {
    const r = runScript(githubPr({ SAME_CAUSE_DRY_RUN: '0' }));
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/warning: SAME_CAUSE_URL or SAME_CAUSE_SECRET is not set/);
    expect(r.stderr.trim().split('\n')).toHaveLength(1);
  });

  it('exits 0 with a warning when the server cannot be reached, and never prints the secret', () => {
    const r = runScript(githubPr({ SAME_CAUSE_DRY_RUN: '0', SAME_CAUSE_URL: 'http://127.0.0.1:1/ingest' }));
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/warning: could not post/);
    expect(r.stdout + r.stderr).not.toContain(SECRET);
  });

  it('exits 0 outside a supported CI', () => {
    const r = runScript({ SAME_CAUSE_STATUS: 'failure' });
    expect(r.status).toBe(0);
    expect(r.stderr).toMatch(/no supported CI/);
  });

  it('never prints the secret in a dry run', () => {
    const r = runScript(githubPr({ SAME_CAUSE_LOG: writeLog('s.log', 'x\n') }));
    expect(r.status).toBe(0);
    expect(r.stdout + r.stderr).not.toContain(SECRET);
  });

  it('posts the JSON with the secret header and content type', async () => {
    const seen: { headers: IncomingHttpHeaders; body: string }[] = [];
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        seen.push({ headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
        res.writeHead(202).end();
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const { stdout, stderr } = await run('bash', [SCRIPT], {
        cwd: repo,
        env: baseEnv(githubPr({
          SAME_CAUSE_URL: `http://127.0.0.1:${port}/ingest`,
          SAME_CAUSE_SECRET: SECRET,
          SAME_CAUSE_LOG: writeLog('post.log', 'boom\n'),
        })),
      });
      expect(seen).toHaveLength(1);
      expect(seen[0].headers[BRAND.ingestSecretHeader.toLowerCase()]).toBe(SECRET);
      expect(seen[0].headers['content-type']).toBe('application/json');
      const body = JSON.parse(seen[0].body) as Record<string, unknown>;
      expectIngestPayload(body);
      expect(body.logTail).toBe('boom\n');
      expect(stdout + stderr).not.toContain(SECRET);
    } finally {
      server.close();
    }
  });
});
