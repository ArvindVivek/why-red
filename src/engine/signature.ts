// Failure signature (design 4.2). The test name is never hashed, so every test broken by one shared cause
// (a locked fixture database, a missing tool) shares one signature.
import { createHash } from 'node:crypto';
import { SIGNATURE_HEX_LEN } from './constants';

export function signatureOf(errorLine: string, frames: string[]): string {
  return createHash('sha256').update(`${errorLine}\n${frames.join('\n')}`, 'utf8').digest('hex')
    .slice(0, SIGNATURE_HEX_LEN);
}
