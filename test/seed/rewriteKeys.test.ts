import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { IngestPayload } from '../../src/contracts';
import { idemKeyOf } from '../../src/engine/replay';
import { workItemKeyOf } from '../../src/engine/workItemKey';
import { rewriteKeys, sampleWorkItems } from '../../src/seed/rewriteKeys';
import { livePayload } from '../ingest/payloads';

const WEEK_A: IngestPayload[] = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../seed/weekA/payloads.json', import.meta.url)), 'utf8'),
);

describe('sampleWorkItems', () => {
  it('finds the 10 Week A work items, sorted by number, with seed keys and plain summaries (design 7)', () => {
    const items = sampleWorkItems(WEEK_A);
    expect(items).toHaveLength(10);
    expect(items.map((i) => i.sampleKey)).toEqual(['SHOP-142', 'SHOP-144', 'SHOP-147', 'SHOP-148', 'SHOP-150',
      'SHOP-151', 'SHOP-153', 'SHOP-155', 'SHOP-157', 'SHOP-160']);
    expect(items[0]).toEqual({ sampleKey: 'SHOP-142', externalKey: 'sc-wi-142', summary: 'Coupon field' });
  });

  it('ignores branches with no sample key', () => {
    expect(sampleWorkItems([livePayload({ branch: 'main' }), livePayload({ branch: 'fix/no-key' })])).toEqual([]);
  });
});

describe('rewriteKeys', () => {
  const keys = { 'SHOP-142': 'SHOP-7', 'SHOP-160': 'SHOP-3' };

  it('rewrites the branch key to the real key and keeps the rest of the branch', () => {
    const out = rewriteKeys(livePayload({ branch: 'feature/SHOP-142-coupon-field' }), keys);
    expect(out.branch).toBe('feature/SHOP-7-coupon-field');
    expect(workItemKeyOf(out.branch)).toBe('SHOP-7');
  });

  it('does not touch a key that only starts the same way (SHOP-1420 is not SHOP-142)', () => {
    const p = livePayload({ branch: 'feature/SHOP-1420-other' });
    expect(rewriteKeys(p, keys)).toBe(p);
  });

  it('leaves main and unmapped keys alone, and never changes the build identity', () => {
    const main = livePayload({ branch: 'main' });
    expect(rewriteKeys(main, keys)).toBe(main);
    const unmapped = livePayload({ branch: 'feature/SHOP-999-x' });
    expect(rewriteKeys(unmapped, keys)).toBe(unmapped);
    const p = livePayload({ branch: 'feature/SHOP-160-gift-cards' });
    expect(idemKeyOf(rewriteKeys(p, keys))).toBe(idemKeyOf(p));
  });

  it('maps every Week A feature branch once the 10 keys are known', () => {
    const real = Object.fromEntries(sampleWorkItems(WEEK_A).map((w, i) => [w.sampleKey, `SHOP-${i + 1}`]));
    const rewritten = WEEK_A.map((p) => rewriteKeys(p, real));
    const keysSeen = new Set(rewritten.map((p) => workItemKeyOf(p.branch)).filter((k) => k !== null));
    expect([...keysSeen].sort()).toEqual(Object.values(real).sort());
  });
});
