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

  it('takes the first key when there are several', () => {
    expect(workItemKeyOf('SHOP-3-and-SHOP-4')).toBe('SHOP-3');
  });
});
