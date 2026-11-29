// Fake @forge/api: getAppContext, asApp()/asUser() product requests, fetch, and the real route.
//
//   vi.mock('@forge/api', async () => (await import('../testing/api')).apiModule());
//   import { fakeApi } from '../testing/api';
//   beforeEach(() => fakeApi.reset());
//
//   fakeApi.installId = 'install-2';                        // what getAppContext() reports
//   fakeApi.on('POST', '/rest/api/3/issue', (req) => ({ status: 201, body: { id: '10001' } }));
//   fakeApi.on('GET', /^\/rest\/api\/3\/issue\/(\w+)$/, (req, m) => ({ status: 404 }));
//   fakeApi.requests                                        // every product request, in order
//   fakeApi.fetchHandler = async (url, init) => fakeResponse(200, {...});   // api.fetch and fetch
//
// Routes match on method plus path (query string included in `path`, matched against the
// pathname for string patterns). Later registrations win. An unmatched request returns
// status 501 with body { fake: 'no route' }, so a missing fake is loud, never a silent 404.
import { vi } from 'vitest';
import type * as ForgeApi from '@forge/api';

export interface FakeRequest {
  as: 'app' | 'user';
  product: 'jira' | 'confluence';
  method: string;
  path: string;                 // pathname plus query string, as the kit sent it
  pathname: string;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: unknown;                // parsed JSON when the body was JSON, else the raw string
}

export interface FakeReply { status: number; body?: unknown; headers?: Record<string, string> }

type Handler = (req: FakeRequest, match: RegExpMatchArray | null) => FakeReply | Promise<FakeReply>;

export interface FakeResponse {
  ok: boolean;
  status: number;
  statusText: string;
  headers: { get(name: string): string | null; has(name: string): boolean; forEach(cb: (v: string, k: string) => void): void };
  json(): Promise<unknown>;
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** Build a fetch-style response. A string body is sent as is; anything else as JSON. */
export function fakeResponse(status: number, body?: unknown, headers: Record<string, string> = {}): FakeResponse {
  const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: String(status),
    headers: {
      get: (n) => lower[n.toLowerCase()] ?? null,
      has: (n) => n.toLowerCase() in lower,
      forEach: (cb) => Object.entries(lower).forEach(([k, v]) => cb(v, k)),
    },
    json: async () => JSON.parse(text),
    text: async () => text,
    arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer,
  };
}

type RouteLike = { value: string } | string;
type Init = { method?: string; headers?: Record<string, string>; body?: unknown };

export class FakeProductApi {
  installId = 'install-test-1';
  requests: FakeRequest[] = [];
  fetchCalls: { url: string; init?: Init }[] = [];
  fetchHandler: ((url: string, init?: Init) => Promise<FakeResponse>) | null = null;
  private routes: { method: string; pattern: string | RegExp; handler: Handler }[] = [];

  reset(): void {
    this.installId = 'install-test-1';
    this.requests = [];
    this.fetchCalls = [];
    this.fetchHandler = null;
    this.routes = [];
  }

  on(method: string, pattern: string | RegExp, handler: Handler): void {
    this.routes.unshift({ method: method.toUpperCase(), pattern, handler });
  }

  /** Requests whose method and pathname match. */
  find(method: string, pattern: string | RegExp): FakeRequest[] {
    return this.requests.filter(
      (r) => r.method === method.toUpperCase() && (typeof pattern === 'string' ? r.pathname === pattern : pattern.test(r.path)),
    );
  }

  async request(as: 'app' | 'user', product: 'jira' | 'confluence', route: RouteLike, init: Init = {}): Promise<FakeResponse> {
    const path = typeof route === 'string' ? route : route.value;
    const url = new URL(path, 'https://fake.atlassian.net');
    let body: unknown = init.body;
    if (typeof init.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    const req: FakeRequest = {
      as,
      product,
      method: (init.method ?? 'GET').toUpperCase(),
      path,
      pathname: url.pathname,
      query: url.searchParams,
      headers: init.headers ?? {},
      body,
    };
    this.requests.push(req);
    for (const r of this.routes) {
      if (r.method !== req.method) continue;
      const match = typeof r.pattern === 'string' ? (r.pattern === req.pathname ? null : undefined) : req.path.match(r.pattern);
      if (match === undefined || (typeof r.pattern !== 'string' && match === null)) continue;
      const reply = await r.handler(req, match);
      return fakeResponse(reply.status, reply.body, reply.headers);
    }
    return fakeResponse(501, { fake: 'no route' });
  }

  async fetch(url: string, init?: Init): Promise<FakeResponse> {
    this.fetchCalls.push({ url, init });
    if (!this.fetchHandler) return fakeResponse(501, { fake: 'no fetch handler' });
    return this.fetchHandler(url, init);
  }

  productMethods(as: 'app' | 'user') {
    return {
      requestJira: (route: RouteLike, init?: Init) => this.request(as, 'jira', route, init),
      requestConfluence: (route: RouteLike, init?: Init) => this.request(as, 'confluence', route, init),
    };
  }
}

export const fakeApi = new FakeProductApi();

/** The object to return from a vi.mock('@forge/api') factory. */
export async function apiModule() {
  const actual = await vi.importActual<typeof ForgeApi>('@forge/api');
  const getAppContext = () => ({
    installationAri: { installationId: fakeApi.installId, toString: () => `ari:cloud:ecosystem::installation/${fakeApi.installId}` },
    appVersion: '1.0.0',
    environmentType: 'DEVELOPMENT',
    invocationId: 'invocation-test',
    invocationRemainingTimeInMillis: () => 25_000,
    moduleKey: 'test-module',
  });
  const asApp = () => fakeApi.productMethods('app');
  const asUser = () => fakeApi.productMethods('user');
  const fetch = (url: string, init?: Init) => fakeApi.fetch(url, init);
  const api = { asApp, asUser, fetch, ...fakeApi.productMethods('app') };
  return {
    ...actual,
    default: api,
    asApp,
    asUser,
    fetch,
    getAppContext,
    route: actual.route,
    assumeTrustedRoute: actual.assumeTrustedRoute,
  };
}
