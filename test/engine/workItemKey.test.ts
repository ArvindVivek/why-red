import { describe, expect, it } from 'vitest';
import { workItemKeyOf } from '../../src/engine/workItemKey';

describe('workItemKeyOf', () => {
  it('reads the key from a feature branch', () => {
    expect(workItemKeyOf('feature/SHOP-142-coupon-field')).toBe('SHOP-142');
  });

  it('reads a bare key branch and keys with digits in the project', () => {
    expect(workItemKeyOf('SHOP-7')).toBe('SHOP-7');
    expect(workItemKeyOf('bugfix/A2B-99_fix')).toBe('A2B-99');
  });

  it('prefers the branch over the PR title', () => {
    expect(workItemKeyOf('fix/SHOP-1-login', 'OPS-2 rotate keys')).toBe('SHOP-1');
  });

  it('falls back to the PR title', () => {
    expect(workItemKeyOf('coupon-field', 'SHOP-142: add the coupon field')).toBe('SHOP-142');
  });

  it('returns null when neither has a key', () => {
    expect(workItemKeyOf('main')).toBeNull();
    expect(workItemKeyOf('main', 'Bump lodash')).toBeNull();
  });

  it('ignores lowercase keys and single-letter projects', () => {
    expect(workItemKeyOf('feature/shop-142-coupon')).toBeNull();
    expect(workItemKeyOf('feature/A-1')).toBeNull();
  });

  it('never reads an encoding, hash or standard name as a key', () => {
    for (const name of ['UTF-8', 'UTF-16', 'ISO-8859', 'ISO-8601', 'SHA-256', 'SHA-1', 'CVE-2024', 'AES-256', 'RFC-3339']) {
      expect(workItemKeyOf(`fix/${name}-handling`)).toBeNull();
    }
    expect(workItemKeyOf('fix/read-utf8', 'Read UTF-8 files')).toBeNull();
  });

  it('skips a non-key token and keeps looking for the real key', () => {
    expect(workItemKeyOf('fix/UTF-8-in-SHOP-12')).toBe('SHOP-12');
    expect(workItemKeyOf('fix/CVE-2024-1234', 'OPS-9: patch CVE-2024-1234')).toBe('OPS-9');
  });

  it('takes the first key when there are several', () => {
    expect(workItemKeyOf('SHOP-3-and-SHOP-4')).toBe('SHOP-3');
  });
});
