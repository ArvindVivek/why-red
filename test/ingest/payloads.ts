import type { IngestPayload } from '../../src/contracts';

export const TSC_LOG = 'npm run build\n> tsc -p .\nsh: 1: tsc: command not found\nError: Process completed with exit code 127.';

export function livePayload(over: Partial<IngestPayload> = {}): IngestPayload {
  return {
    ci: 'github', repo: 'shop-web', branch: 'feature/SHOP-12-cart', defaultBranch: 'main', sha: 'abcdef1234567',
    branchShas: ['abcdef1234567'], prNumber: 7, prTarget: 'main', prState: 'open',
    prOpenedAt: '2026-12-08T09:00:00.000Z', job: 'build', attempt: 1, runId: '1001',
    runUrl: 'https://github.com/acme/shop-web/actions/runs/1001', runnerImage: 'ubuntu-24.04', status: 'failed',
    startedAt: '2026-12-08T09:30:00.000Z', logTail: TSC_LOG, ...over,
  };
}
