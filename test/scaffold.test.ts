import { describe, expect, it } from 'vitest';
import { BRAND } from '../src/brand';
import { kit, setKitRuntime } from '../src/kitAdapter';
import { SAME_CAUSE_PROMPT, NAME_CAUSE_PROMPT } from '../src/ai/prompts';
import * as handlers from '../src/index';

describe('brand', () => {
  it('keeps the plum accent and never teal (design 1.2)', () => {
    expect(BRAND.accent).toEqual({ light: '#8B3A7E', dark: '#D98CC9' });
  });
  it('derives every prefix from the slug', () => {
    expect(BRAND.issueLabel).toBe(BRAND.slug);
    expect(BRAND.causeLabelPrefix.startsWith('sc-')).toBe(true);
    expect(BRAND.documentIdPrefix).toBe(`${BRAND.slug}-`);
  });
});

describe('kit adapter', () => {
  it('fails plainly before the kit is synced', () => {
    setKitRuntime(null);
    expect(() => kit().getLlm).toThrow(/kit not synced/);
  });
  it('returns the installed fake', () => {
    const removeAll = async () => ({ removed: 3 });
    setKitRuntime({ removeAll });
    expect(kit().removeAll).toBe(removeAll);
    setKitRuntime(null);
  });
});

describe('prompts', () => {
  it('use strict schemas with every field required', () => {
    for (const p of [SAME_CAUSE_PROMPT, NAME_CAUSE_PROMPT]) {
      const props = Object.keys(p.schema.properties as object);
      expect(p.schema.additionalProperties).toBe(false);
      expect([...(p.schema.required as string[])].sort()).toEqual(props.sort());
    }
  });
});

describe('handler map', () => {
  it('exports every handler the manifest names', () => {
    for (const name of ['ingest', 'flushComments', 'retention', 'verdictResolver', 'verdictDynamic',
      'appResolver', 'onConnectionChange', 'whyRed']) {
      expect(typeof (handlers as Record<string, unknown>)[name]).toBe('function');
    }
  });
  it('answers a stub call with a plain message, not a raw error', async () => {
    const res = await handlers.ingest();
    expect(res.statusCode).toBe(503);
    expect(JSON.parse(res.body).message).toMatch(/still being set up/);
  });
});
