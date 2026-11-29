// In-memory stand-in for @forge/kvs, loaded only by the eval CLI (see register.mjs). The kit's LLM cache, caps and
// lock use get, set (with FAIL_IF_EXISTS), delete and, for the cap counters, transact().set().execute(); the data
// lives for one CLI run.
const data = new Map<string, unknown>();

interface Transaction {
  set(key: string, value: unknown, condition?: unknown, opts?: unknown): Transaction;
  delete(key: string): Transaction;
  execute(): Promise<void>;
}

function transact(): Transaction {
  const writes: (() => void)[] = [];
  const tx: Transaction = {
    set(key, value) {
      writes.push(() => data.set(key, value));
      return tx;
    },
    delete(key) {
      writes.push(() => data.delete(key));
      return tx;
    },
    async execute() {
      for (const w of writes) w();
    },
  };
  return tx;
}

export const kvs = {
  transact,
  async get<T>(key: string): Promise<T | undefined> {
    return data.get(key) as T | undefined;
  },
  async set(key: string, value: unknown, opts?: { keyPolicy?: string }): Promise<void> {
    if (opts?.keyPolicy === 'FAIL_IF_EXISTS' && data.has(key)) throw new Error('KEY_ALREADY_EXISTS');
    data.set(key, value);
  },
  async delete(key: string): Promise<void> {
    data.delete(key);
  },
};
