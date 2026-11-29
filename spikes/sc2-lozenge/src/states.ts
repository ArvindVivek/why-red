// Shared by the backend and the panel, so it imports nothing from Forge.

// The four sidebar states of design 1.1 option A, with the lozenge each one shows.
export const STATES = {
  'not-yours': { label: 'Not your change', type: 'success' },
  possibly: { label: 'Possibly yours', type: 'moved' },
  passing: { label: 'Passing', type: 'success' },
  none: null,
} as const;
export type StateName = keyof typeof STATES;

export function isStateName(v: unknown): v is StateName {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(STATES, v);
}

export interface FieldWrite {
  method: 'appField' | 'issueEdit' | 'none';
  status: number;
  fieldId: string | null;
  detail?: string;
}

export interface IssueState {
  state: StateName;
  changedAt: string;
  via: 'panel' | 'webtrigger';
  field: FieldWrite | null;
}

export interface FetchEntry {
  at: string;
  state: StateName;
  msSinceChange: number | null;
}

export interface FetchLog {
  count: number;
  first: string;
  last: string;
  history: FetchEntry[];
}
