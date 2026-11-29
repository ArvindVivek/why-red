// KitUserError (contract C10): a step that throws `new KitUserError('A plain sentence')` gets
// that sentence as the failed job's message. Any other error gets the generic message.
export class KitUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'KitUserError';
  }
}

export function isKitUserError(e: unknown): e is KitUserError {
  return e instanceof KitUserError || (e instanceof Error && e.name === 'KitUserError');
}
