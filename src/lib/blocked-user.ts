export function isAppUserBlocked(
  row: { is_blocked?: boolean | number | null } | null | undefined
): boolean {
  if (!row) return false;
  return Boolean(row.is_blocked === true || row.is_blocked === 1);
}

export function evaluateBlockedAccess(
  row: { is_blocked?: boolean | number | null } | null | undefined
): { allowed: boolean; error?: string } {
  if (isAppUserBlocked(row)) {
    return {
      allowed: false,
      error: 'Your account has been blocked by an administrator.',
    };
  }
  return { allowed: true };
}
