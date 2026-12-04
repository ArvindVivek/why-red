import { describe, expect, it, vi } from 'vitest';
import type { Store, Verdict } from '../../src/contracts';
import { dynamicPropertiesFor, SECTION_LABEL } from '../../src/resolvers/verdictDynamic';

const KEY = 'SHOP-142';

function verdict(v: Verdict['verdict']): Verdict {
  return {
    runId: 'run-1', workItemKey: KEY, verdict: v, evidenceType: null, evidenceRunId: null, evidenceText: 'text',
    nextStep: '', causeIds: [], computedAt: '2026-11-24T10:12:00.000Z',
  };
}

function storeWith(v: Verdict | null) {
  const latestVerdict = vi.fn(async () => v);
  return { store: { latestVerdict } as unknown as Store, latestVerdict };
}

const payload = { extension: { issue: { key: KEY } } };

describe('verdictDynamic (design 1.1 option A, SC2 shape)', () => {
  it.each([
    ['not_yours', 'Not your change', 'success'],
    ['possibly_yours', 'Possibly yours', 'moved'],
    ['passing', 'Passing', 'success'],
  ] as const)('shows the %s lozenge', async (v, label, type) => {
    const { store } = storeWith(verdict(v));
    const props = await dynamicPropertiesFor(payload, { canBrowse: async () => true, getStore: async () => store });
    expect(props).toEqual({ label: SECTION_LABEL, status: { type: 'lozenge', value: { label, type } } });
  });

  it('shows no lozenge when the work item has no builds', async () => {
    const { store } = storeWith(null);
    expect(await dynamicPropertiesFor(payload, { canBrowse: async () => true, getStore: async () => store }))
      .toEqual({ label: 'Build check' });
  });

  it('shows no lozenge and reads nothing for a user who cannot browse the work item', async () => {
    const { store, latestVerdict } = storeWith(verdict('not_yours'));
    const props = await dynamicPropertiesFor(payload, { canBrowse: async () => false, getStore: async () => store });
    expect(props).toEqual({ label: SECTION_LABEL });
    expect(latestVerdict).not.toHaveBeenCalled();
  });

  it('falls back to the plain label on any error and logs it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const props = await dynamicPropertiesFor(payload, {
      canBrowse: async () => true, getStore: async () => { throw new Error('boom'); },
    });
    expect(props).toEqual({ label: SECTION_LABEL });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('reads the key from context.extension too, and ignores a payload with no key', async () => {
    const { store } = storeWith(verdict('passing'));
    const canBrowse = vi.fn(async () => true);
    await dynamicPropertiesFor({ context: payload }, { canBrowse, getStore: async () => store });
    expect(canBrowse).toHaveBeenCalledWith(KEY);
    expect(await dynamicPropertiesFor({}, { canBrowse, getStore: async () => store })).toEqual({ label: SECTION_LABEL });
    expect(canBrowse).toHaveBeenCalledTimes(1);
  });
});
