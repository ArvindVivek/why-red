// In-memory fake of @forge/kvs (the parts the kit uses): get, set with keyPolicy and ttl,
// delete, and transact(). Time comes from the kit clock, so installFakeClock() drives TTLs.
//
// Use in a test file:
//   vi.mock('@forge/kvs', async () => (await import('../testing/kvs')).kvsModule());
//   import { fakeKvs } from '../testing/kvs';
//   beforeEach(() => fakeKvs.reset());
//
// Behavior worth knowing:
// - A key past its TTL reads as undefined and no longer blocks FAIL_IF_EXISTS, unless
//   `fakeKvs.staleUnswept = true`: then expired keys behave as if the sweeper has not run yet
//   (get still returns them and FAIL_IF_EXISTS still fails), which is what real KVS can do.
// - FAIL_IF_EXISTS on a live key throws KvsKeyExistsError (code 'KEY_ALREADY_EXISTS').
// - `fakeKvs.beforeOp` is awaited before every operation; use it to inject latency or to
//   interleave two callers.
// - `fakeKvs.ops` records every operation in order, e.g. { op: 'set', key, keyPolicy, ttlSeconds }.
import { now } from '../internal/clock';

export interface FakeKvsEntry { value: unknown; expiresAt?: number }

export interface FakeKvsOp {
  op: 'get' | 'set' | 'delete' | 'transact';
  key: string;
  keyPolicy?: 'OVERRIDE' | 'FAIL_IF_EXISTS';
  ttlSeconds?: number;
}

export class KvsKeyExistsError extends Error {
  code = 'KEY_ALREADY_EXISTS';
  constructor(key: string) {
    super(`The key already exists: ${key}`);
    this.name = 'ForgeKvsAPIError';
  }
}

type Ttl = { value: number; unit: 'SECONDS' | 'MINUTES' | 'HOURS' | 'DAYS' };
type SetOptions = { ttl?: Ttl; keyPolicy?: 'OVERRIDE' | 'FAIL_IF_EXISTS' };

const UNIT_SECONDS = { SECONDS: 1, MINUTES: 60, HOURS: 3600, DAYS: 86400 } as const;

export function ttlToSeconds(ttl: Ttl): number {
  return ttl.value * UNIT_SECONDS[ttl.unit];
}

export class FakeKvs {
  store = new Map<string, FakeKvsEntry>();
  ops: FakeKvsOp[] = [];
  staleUnswept = false;
  beforeOp: ((op: FakeKvsOp['op'], key: string) => Promise<void> | void) | null = null;
  /** When set, the next set() or transact().execute() throws this error once. */
  failNextWrite: Error | null = null;

  reset(): void {
    this.store.clear();
    this.ops = [];
    this.staleUnswept = false;
    this.beforeOp = null;
    this.failNextWrite = null;
  }

  private live(key: string): FakeKvsEntry | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt !== undefined && entry.expiresAt <= now() && !this.staleUnswept) {
      this.store.delete(key);
      return undefined;
    }
    return entry;
  }

  /** Test helper: the raw entry, including its expiresAt, without recording an op. */
  peek(key: string): FakeKvsEntry | undefined {
    return this.store.get(key);
  }

  async get<T>(key: string): Promise<T | undefined> {
    await this.beforeOp?.('get', key);
    this.ops.push({ op: 'get', key });
    const entry = this.live(key);
    return entry ? (structuredClone(entry.value) as T) : undefined;
  }

  async set<T>(key: string, value: T, options?: SetOptions): Promise<void> {
    await this.beforeOp?.('set', key);
    const ttlSeconds = options?.ttl ? ttlToSeconds(options.ttl) : undefined;
    this.ops.push({ op: 'set', key, keyPolicy: options?.keyPolicy, ttlSeconds });
    if (this.failNextWrite) {
      const e = this.failNextWrite;
      this.failNextWrite = null;
      throw e;
    }
    if (options?.keyPolicy === 'FAIL_IF_EXISTS' && this.live(key)) throw new KvsKeyExistsError(key);
    this.store.set(key, {
      value: structuredClone(value),
      expiresAt: ttlSeconds !== undefined ? now() + ttlSeconds * 1000 : undefined,
    });
  }

  async delete(key: string): Promise<void> {
    await this.beforeOp?.('delete', key);
    this.ops.push({ op: 'delete', key });
    this.store.delete(key);
  }

  transact(): FakeTransaction {
    return new FakeTransaction(this);
  }

  /** Used by FakeTransaction.execute(): applies all writes at once, or none. */
  async applyTransaction(writes: { kind: 'set' | 'delete'; key: string; value?: unknown; ttl?: Ttl }[]): Promise<void> {
    await this.beforeOp?.('transact', writes.map((w) => w.key).join(','));
    this.ops.push({ op: 'transact', key: writes.map((w) => w.key).join(',') });
    if (this.failNextWrite) {
      const e = this.failNextWrite;
      this.failNextWrite = null;
      throw e;
    }
    for (const w of writes) {
      if (w.kind === 'delete') this.store.delete(w.key);
      else {
        const ttlSeconds = w.ttl ? ttlToSeconds(w.ttl) : undefined;
        this.store.set(w.key, {
          value: structuredClone(w.value),
          expiresAt: ttlSeconds !== undefined ? now() + ttlSeconds * 1000 : undefined,
        });
      }
    }
  }
}

export class FakeTransaction {
  private writes: { kind: 'set' | 'delete'; key: string; value?: unknown; ttl?: Ttl }[] = [];
  constructor(private readonly kvs: FakeKvs) {}

  set<T>(key: string, value: T, _entity?: unknown, options?: { ttl?: Ttl }): this {
    this.writes.push({ kind: 'set', key, value, ttl: options?.ttl });
    return this;
  }

  delete(key: string): this {
    this.writes.push({ kind: 'delete', key });
    return this;
  }

  check(): this {
    return this;
  }

  execute(): Promise<void> {
    return this.kvs.applyTransaction(this.writes);
  }
}

export const fakeKvs = new FakeKvs();

/** The object to return from a vi.mock('@forge/kvs') factory. */
export function kvsModule() {
  return { kvs: fakeKvs, default: fakeKvs };
}
