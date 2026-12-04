// Why the loaded sample week shows no outage banner at the top (checked live 2026-12-04). By design 1.2 the banner
// shows only while an outside outage is going on: the cause's state is 'banner' (its last run raised a banner
// action) and it was active in the last 24 hours of event time (BANNER_WINDOW_HOURS). The sample's one banner
// cause, the simulated Docker Hub 429, ran on Nov 17 and went quiet on Nov 18; the week's newest build is Nov 20.
// So the page counts it ("+ 1 banner") and its card says "Banner only", but no top banner shows.
import { describe, expect, it } from 'vitest';
import { BANNER_WINDOW_HOURS } from '../../src/engine/constants';
import { overviewFrom, type OverviewCtx } from '../../src/resolvers/appResolver';
import { seedHarness } from './seedHarness';

const ctx = {
  jiraBase: 'https://acme.atlassian.net', connection: { connected: false, name: null, synced: 0, total: 0 },
  evals: { weekA: null, weekB: null }, ai: { mode: 'rules', calls: 0, costUsd: 0 },
} as unknown as OverviewCtx;

describe('the sample week and the outage banner', () => {
  it('counts the Docker Hub banner cause but shows no top banner: that outage ended days before the week did', async () => {
    const h = seedHarness();
    await h.seed('A');
    const causes = await h.store.causes();
    const outage = causes.filter((c) => c.kind === 'outside_outage' && c.jiraKey === null);
    expect(outage).toHaveLength(1);
    expect(outage[0].state).toBe('quiet');
    const newest = causes.map((c) => c.updatedAt).sort().at(-1)!;
    expect((Date.parse(newest) - Date.parse(outage[0].updatedAt)) / 3_600_000).toBeGreaterThan(BANNER_WINDOW_HOURS);

    const o = await overviewFrom(h.store, ctx);
    expect(o.counts.banners).toBe(1);
    expect(o.banner).toBeNull();
  });
});
