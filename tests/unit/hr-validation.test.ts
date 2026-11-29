import { describe, it, expect } from 'vitest';
import { validateUniqueEffDate } from '@/lib/hr-validation';

describe('Task 5: Job History Duplicate Effective Date Validation (S3-DBA-02)', () => {
  it('blocks creating a second active job history row on the same effective date', () => {
    const res = validateUniqueEffDate(['2025-01-15', '2026-03-01'], '2026-03-01');
    expect(res.valid).toBe(false);
    expect(res.error).toContain('2026-03-01');
  });

  it('allows creating a job history row on a distinct effective date', () => {
    const res = validateUniqueEffDate(['2025-01-15', '2026-03-01'], '2026-04-01');
    expect(res.valid).toBe(true);
  });

  it('normalizes ISO timestamp strings before comparing dates', () => {
    const res = validateUniqueEffDate(['2026-03-01T00:00:00.000Z'], '2026-03-01');
    expect(res.valid).toBe(false);
  });
});
