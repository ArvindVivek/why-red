// The open questions of SC1, each as a switch. The page saves them in KVS; a web trigger call can override any
// of them with a query parameter of the same name (for example `?principal=EVERYONE`).

export const SWITCH_OPTIONS = {
  // VERIFY in SC1: the setObjects docs use ATLASSIAN_WORKSPACE; Atlassian's reference connector uses EVERYONE.
  principal: ['ATLASSIAN_WORKSPACE', 'EVERYONE'],
  // VERIFY in SC1: the installed typings say `associations.set` is an array; the docs page shows one object.
  associations: ['array', 'object'],
  // VERIFY in SC1: the typings list upper-case categories ('DOCUMENT'); design 6.3 wrote 'document'.
  category: ['DOCUMENT', 'document'],
  // VERIFY in SC1: which delete works. Both SDK functions exist in @forge/teamwork-graph 5.4.1;
  // upsertRemoved is the fallback from design 6.4 (rewrite the Document with "removed" text).
  deleteFn: ['byExternalId', 'byProperties', 'upsertRemoved'],
  // VERIFY in SC1 (design 6.7, NOT CHECKED): the read query. `custom` runs the text pasted on the page.
  graphQuery: ['teamworkGraph', 'aggGraphStore', 'custom'],
} as const;

export type Switches = { [K in keyof typeof SWITCH_OPTIONS]: (typeof SWITCH_OPTIONS)[K][number] };

export const DEFAULT_SWITCHES: Switches = {
  principal: 'ATLASSIAN_WORKSPACE',
  associations: 'array',
  category: 'DOCUMENT',
  deleteFn: 'byExternalId',
  graphQuery: 'teamworkGraph',
};

/** Keeps only known values, so a typo in a query string falls back to the saved switch instead of failing. */
export function mergeSwitches(base: Switches, overrides: Record<string, unknown>): Switches {
  const out: Switches = { ...base };
  for (const name of Object.keys(SWITCH_OPTIONS) as (keyof Switches)[]) {
    const value = overrides[name];
    if (typeof value === 'string' && (SWITCH_OPTIONS[name] as readonly string[]).includes(value)) {
      (out as Record<string, string>)[name] = value;
    }
  }
  return out;
}
