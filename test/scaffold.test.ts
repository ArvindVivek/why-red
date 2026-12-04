import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

// The real kit loads @forge/llm, which throws outside Forge ("Forge runtime not found"), so the handler map is
// checked against a stand-in kit with the three C10 handlers, and a runtime that records job types.
const defined = vi.hoisted(() => [] as string[]);
vi.mock('../src/kitRuntime', async () => {
  const { setKitRuntime } = await import('../src/kitAdapter');
  setKitRuntime({ defineJob: (type: string) => { defined.push(type); }, registerKitResolvers: () => undefined });
  return {};
});
vi.mock('../src/kit', () => ({
  jobConsumer: async () => undefined, reaperTrigger: async () => undefined, installTrigger: async () => undefined,
  makePersonalDataHandler: () => async () => undefined,
}));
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
    const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8')) as {
      modules: { function: { handler: string }[] };
    };
    const named = manifest.modules.function.map((f) => f.handler.replace(/^index\./, ''));
    expect(named).toContain('fiveMinute');
    expect(named).toContain('personalData');
    for (const name of [...named, 'flushComments', 'verdictResolver', 'verdictDynamic', 'onConnectionChange',
      'whyRed', 'kitReaper']) {
      expect(typeof (handlers as Record<string, unknown>)[name]).toBe('function');
    }
  });
  it('declares at most one fiveMinute trigger (forge lint rejects two)', () => {
    const text = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
    expect(text.match(/interval: fiveMinute/g)).toHaveLength(1);
  });
  it('lets the app page apply inline styles (Atlaskit and the kit UI style inline; Forge CSP blocks it otherwise)', () => {
    const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8')) as {
      permissions: { content?: { styles?: string[] } };
    };
    expect(manifest.permissions.content?.styles).toContain('unsafe-inline');
  });
  it('asks for the scope Jira needs to create and delete the sample project (POST and DELETE /rest/api/3/project)', () => {
    const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8')) as {
      permissions: { scopes: string[] };
    };
    // manage:jira-project is not enough: the live seed got "401 Unauthorized; scope does not match" (2026-12-04).
    expect(manifest.permissions.scopes).toContain('manage:jira-configuration');
  });
  it('wires the weekly personal data report (kit C20): its scope, a week trigger, and a trigger key apart from its function', () => {
    const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8')) as {
      permissions: { scopes: string[] };
      modules: { scheduledTrigger: { key: string; function: string; interval: string }[]; function: { key: string; handler: string }[] };
    };
    // forge lint never asks for this scope; the report API refuses without it.
    expect(manifest.permissions.scopes).toContain('report:personal-data');
    const fn = manifest.modules.function.find((f) => f.handler === 'index.personalData');
    const trigger = manifest.modules.scheduledTrigger.find((t) => t.function === fn?.key);
    expect(trigger?.interval).toBe('week');
    expect(trigger?.key).not.toBe(fn?.key);
  });
  it('registers the built job types at load', () => {
    expect(defined).toEqual(['sc.processRun', 'sc.seed', 'sc.unseed', 'sc.graphSync', 'sc.evalOnSite']);
  });
  it('exports every function the manifest names', () => {
    const manifest = parse(readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8')) as {
      modules: { function: { key: string; handler: string }[] };
    };
    const exported = handlers as unknown as Record<string, unknown>;
    for (const { handler } of manifest.modules.function) {
      expect(typeof exported[handler.replace(/^index\./, '')], handler).toBe('function');
    }
  });
});
