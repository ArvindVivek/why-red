// Set and text similarity for grouping (design 4.3). Pure helpers, no tuning here: thresholds live in constants.ts.

// A placeholder the normalizer wrote (for example `<port>`) stays one token with its brackets, so it never
// matches the plain word "port" in another line.
const TOKEN = /<[a-z0-9_]+>|[a-z0-9]+/g;

export function tokens(line: string): Set<string> {
  return new Set(line.toLowerCase().match(TOKEN) ?? []);
}

export function jaccard<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  for (const x of a) if (b.has(x)) shared += 1;
  return shared / (a.size + b.size - shared);
}

export function tokenJaccard(a: string, b: string): number {
  return jaccard(tokens(a), tokens(b));
}
