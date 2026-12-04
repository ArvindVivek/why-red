// In-memory fake of the parts of @forge/bridge the kit UI uses: `invoke` and `view` (theme.enable,
// getContext), plus (v0.1.1) `router` and `requestJira`, which app screens use. It does not
// import vitest and never loads @forge/bridge, so apps can use it in any test runner, in a
// preview page, or in Storybook.
//
// Use in a vitest file:
//   vi.mock('@forge/bridge', async () => (await import('../testing/bridge')).bridgeModule());
//   import { fakeBridge } from '../testing/bridge';
//   beforeEach(() => fakeBridge.reset());
//   fakeBridge.on('kit.limits', () => ({ aiOn: true, usedTokens: 10, dailyLimit: 100, resetsAt: '...' }));
//
// Behavior worth knowing:
// - `invoke(key, payload)` runs the handler registered for `key`. An unknown key rejects with an
//   error that names the key, so a missing handler fails loudly instead of returning undefined.
// - `kit.limits` and `kit.getJob` have default handlers, so a kit component renders with no setup.
//   `reset()` clears every handler you added and the call log, and brings the defaults back.
// - `fakeBridge.calls` records every `invoke` in order as { key, payload }, including failed ones.
// - `fakeBridge.latencyMs` waits that long before each `invoke` (the preview page uses it).
// - `view.theme.enable()` counts in `themeEnableCalls`; set `themeEnableError` to make it reject.
// - v0.1.1: `setInvoke(fn)` sends every `invoke` to `fn` instead of the handlers (for an app whose
//   tests already have one mock resolver function); `setInvoke(null)` goes back to the handlers.
//   Calls are still recorded in `calls`.
// - v0.1.1: `router.open(url)` and `router.navigate(location)` resolve and record in
//   `routerCalls`. `requestJira(path, init?)` records in `jiraRequests` and answers from
//   `onRequestJira(handler)`, or with a 404 `{}` by default.

// Local shapes, so this file needs no import from @forge/bridge or from the kit's types.
interface FakeLimitsInfo { aiOn: boolean; usedTokens: number; dailyLimit: number; resetsAt: string }
interface FakeJobStatus { status: 'queued' | 'running' | 'done' | 'failed'; step: number; total: number; message: string; state?: unknown }

/** A resolver stand-in. It may be async; a throw or rejection rejects the `invoke`. */
export type FakeBridgeHandler = (payload?: unknown) => unknown;

export interface FakeBridgeCall { key: string; payload?: unknown }

/** v0.1.1. Takes over every `invoke` while set (see `setInvoke`). */
export type FakeInvoke = (key: string, payload?: unknown) => unknown;

/** v0.1.1. One `router.open` or `router.navigate` call. */
export interface FakeRouterCall { method: 'open' | 'navigate'; target: unknown }

/** v0.1.1. One `requestJira` call. */
export interface FakeJiraRequest { path: string; init?: unknown }

/** v0.1.1. Answers `requestJira`. It may be async; a throw rejects the call. */
export type FakeRequestJiraHandler = (path: string, init?: unknown) => Response | Promise<Response>;

// What requestJira answers when a test set no handler: nothing found, like an unknown route.
const defaultRequestJira: FakeRequestJiraHandler = () => new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });

// 150,000 matches the kit's default daily limit; the fake never reads kit config.
const DEFAULT_DAILY_LIMIT = 150_000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** The next UTC midnight after `nowMs`, as an ISO string (what `kit.limits` returns as `resetsAt`). */
export function nextUtcMidnightIso(nowMs: number = Date.now()): string {
  return new Date((Math.floor(nowMs / MS_PER_DAY) + 1) * MS_PER_DAY).toISOString();
}

function defaultHandlers(): Map<string, FakeBridgeHandler> {
  return new Map<string, FakeBridgeHandler>([
    ['kit.limits', (): FakeLimitsInfo => ({ aiOn: true, usedTokens: 0, dailyLimit: DEFAULT_DAILY_LIMIT, resetsAt: nextUtcMidnightIso() })],
    ['kit.getJob', (): FakeJobStatus => ({ status: 'running', step: 1, total: 3, message: 'Working on it' })],
  ]);
}

export class FakeBridge {
  calls: FakeBridgeCall[] = [];
  latencyMs = 0;
  themeEnableCalls = 0;
  themeEnableError: unknown = undefined;
  /** What `view.getContext()` resolves with. */
  context: Record<string, unknown> = {};
  /** v0.1.1. Every `router.open` and `router.navigate`, in order. */
  routerCalls: FakeRouterCall[] = [];
  /** v0.1.1. Every `requestJira`, in order. */
  jiraRequests: FakeJiraRequest[] = [];

  private handlers = defaultHandlers();
  private invokeOverride: FakeInvoke | null = null;
  // Not named requestJira...: forge lint treats any call whose name contains requestJira as a REST call
  // and throws "Unknown product" for other names, which turns off its scope checks (v0.2.8).
  private jiraAnswer: FakeRequestJiraHandler = defaultRequestJira;

  /** v0.1.1. Sends every `invoke` to `fn` (null: back to the handlers). `reset()` clears it. */
  setInvoke(fn: FakeInvoke | null): this {
    this.invokeOverride = fn;
    return this;
  }

  /** v0.1.1. Sets what `requestJira` answers. `reset()` brings back the 404 default. */
  onRequestJira(handler: FakeRequestJiraHandler): this {
    this.jiraAnswer = handler;
    return this;
  }

  /** Registers (or replaces) the handler for a resolver key. A plain value is returned as it is. */
  on(key: string, handler: FakeBridgeHandler): this;
  on(key: string, value: unknown): this;
  on(key: string, handler: unknown): this {
    this.handlers.set(key, typeof handler === 'function' ? (handler as FakeBridgeHandler) : () => handler);
    return this;
  }

  /** The calls made with one key, in order. */
  callsTo(key: string): FakeBridgeCall[] {
    return this.calls.filter((c) => c.key === key);
  }

  /** Clears handlers, the call log and the settings, and restores the default handlers. */
  reset(): void {
    this.handlers = defaultHandlers();
    this.calls = [];
    this.latencyMs = 0;
    this.themeEnableCalls = 0;
    this.themeEnableError = undefined;
    this.context = {};
    this.routerCalls = [];
    this.jiraRequests = [];
    this.invokeOverride = null;
    this.jiraAnswer = defaultRequestJira;
  }

  // Arrow properties, so `bridgeModule()` can hand them out without losing `this`.
  invoke = async (key: string, payload?: unknown): Promise<unknown> => {
    this.calls.push(payload === undefined ? { key } : { key, payload });
    if (this.latencyMs > 0) await new Promise<void>((resolve) => setTimeout(resolve, this.latencyMs));
    if (this.invokeOverride) return this.invokeOverride(key, payload);
    const handler = this.handlers.get(key);
    if (!handler) {
      throw new Error(`fakeBridge has no handler for "${key}". Register one with fakeBridge.on("${key}", handler).`);
    }
    return handler(payload);
  };

  view = {
    theme: {
      enable: async (): Promise<void> => {
        this.themeEnableCalls += 1;
        if (this.themeEnableError !== undefined) throw this.themeEnableError;
      },
    },
    getContext: async (): Promise<Record<string, unknown>> => this.context,
  };

  /** v0.1.1. `router.open(url)` and `router.navigate(location)`: they resolve and record. */
  router = {
    open: async (url: unknown): Promise<void> => {
      this.routerCalls.push({ method: 'open', target: url });
    },
    navigate: async (location: unknown): Promise<void> => {
      this.routerCalls.push({ method: 'navigate', target: location });
    },
  };

  /** v0.1.1. `requestJira(path, init?)`: records the call and answers from `onRequestJira`. */
  requestJira = async (path: string, init?: unknown): Promise<Response> => {
    this.jiraRequests.push(init === undefined ? { path } : { path, init });
    return this.jiraAnswer(path, init);
  };
}

/** The shared instance. Tests and `bridgeModule()` both use it. */
export const fakeBridge = new FakeBridge();

/**
 * The module object for `vi.mock('@forge/bridge', ...)`, backed by `fakeBridge`:
 * `{ invoke, view, router, requestJira }` (router and requestJira since v0.1.1).
 */
export function bridgeModule(): {
  invoke: FakeBridge['invoke'];
  view: FakeBridge['view'];
  router: FakeBridge['router'];
  requestJira: FakeBridge['requestJira'];
} {
  return { invoke: fakeBridge.invoke, view: fakeBridge.view, router: fakeBridge.router, requestJira: fakeBridge.requestJira };
}
