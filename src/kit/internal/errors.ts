// KitUserError (contract C10): a step that throws `new KitUserError('A plain sentence')` gets
// that sentence as the failed job's message. Any other error gets the generic message.
export class KitUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KitUserError';
  }
}

/**
 * v0.2.8. A failed Jira, Confluence or JSM REST call made by the kit (the seeder): `status` is the
 * HTTP status as a number, so apps branch on it instead of parsing "(status N)" out of the message.
 * The message is unchanged from earlier versions.
 */
export class KitHttpError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'KitHttpError';
    this.status = status;
  }
}

export function isKitUserError(e: unknown): e is KitUserError {
  return e instanceof KitUserError || (e instanceof Error && e.name === 'KitUserError');
}
