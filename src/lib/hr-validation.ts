/**
 * Pure validation helper for HR job history chronology rules (S3-DBA-02).
 * Enforced in app layer so existing historical seed/test duplicates remain intact.
 */
export function normalizeIsoDate(val: string | Date | null | undefined): string {
  if (!val) return '';
  if (val instanceof Date) {
    return val.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  }
  return String(val).trim().slice(0, 10);
}

export function validateUniqueEffDate(
  existingActiveDates: Array<string | Date | null | undefined>,
  targetEffDate: string
): { valid: boolean; error?: string } {
  const cleanTarget = normalizeIsoDate(targetEffDate);
  if (!cleanTarget) {
    return { valid: false, error: 'Effective date is required.' };
  }

  const normalizedSet = new Set(existingActiveDates.map(normalizeIsoDate).filter(Boolean));
  if (normalizedSet.has(cleanTarget)) {
    return {
      valid: false,
      error: `Employee already has an active job history record on ${cleanTarget}. Choose a different effective date.`,
    };
  }

  return { valid: true };
}
