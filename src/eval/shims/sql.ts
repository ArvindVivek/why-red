// Stand-in for @forge/sql in the eval CLI. The CLI keeps its data in memoryStore; the only SQL that runs is the
// kit's kit_ai_call trace insert, which this accepts and drops (the CLI prints its own totals).
interface Statement {
  bindParams(...params: unknown[]): Statement;
  execute(): Promise<{ rows: unknown[] }>;
}

const statement: Statement = {
  bindParams: () => statement,
  execute: async () => ({ rows: [] }),
};

export const sql = { prepare: (_query: string): Statement => statement };
export const migrationRunner = {
  enqueue: () => migrationRunner,
  run: async (): Promise<void> => undefined,
};
export default sql;
