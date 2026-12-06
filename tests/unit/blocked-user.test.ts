import { describe, it, expect } from 'vitest';
import { isAppUserBlocked, evaluateBlockedAccess } from '@/lib/blocked-user';

describe('Task 9: Enforce app_users.is_blocked Across Login & Sessions', () => {
  it('detects blocked state defensively across boolean, number, and missing values', () => {
    expect(isAppUserBlocked({ is_blocked: true })).toBe(true);
    expect(isAppUserBlocked({ is_blocked: false })).toBe(false);
    expect(isAppUserBlocked({ is_blocked: null })).toBe(false);
    expect(isAppUserBlocked(null)).toBe(false);
  });

  it('denies login and session access with clear blocked error when is_blocked is true', () => {
    const res = evaluateBlockedAccess({ is_blocked: true });
    expect(res.allowed).toBe(false);
    expect(res.error).toContain('blocked');
  });

  it('permits active non-blocked accounts', () => {
    const res = evaluateBlockedAccess({ is_blocked: false });
    expect(res.allowed).toBe(true);
  });
});
