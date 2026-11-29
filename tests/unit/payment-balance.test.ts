import { describe, it, expect } from 'vitest';
import {
  computeSaleBalance,
  suggestNextOrNo,
  validatePaymentSubmission,
} from '@/lib/payment-balance';

describe('Task 11 & 12: Payment Balance Calculation & Validation (S4-DEV-03, S4-DEV-06)', () => {
  it('computes total paid and remaining balance while ignoring soft-deleted payments', () => {
    const res = computeSaleBalance(15000, [
      { amount: 5000, isDeleted: false },
      { amount: 3000, isDeleted: true },
      { amount: 2500, isDeleted: false },
    ]);

    expect(res.totalPaid).toBe(7500);
    expect(res.remainingBalance).toBe(7500);
    expect(res.isPaidInFull).toBe(false);
  });

  it('clamps remainingBalance at 0 and marks isPaidInFull when paid >= saleTotal', () => {
    const res = computeSaleBalance(5000, [{ amount: 5000, isDeleted: false }]);
    expect(res.totalPaid).toBe(5000);
    expect(res.remainingBalance).toBe(0);
    expect(res.isPaidInFull).toBe(true);
  });

  it('rejects overpayment, pre-sale dates, future dates, zero amounts, and soft-deleted sales', () => {
    const base = {
      amount: 1000,
      payDate: '2026-11-22',
      salesDate: '2026-11-20',
      todayManila: '2026-11-29',
      remainingBalance: 2500,
      saleIsDeleted: false,
    };

    expect(validatePaymentSubmission(base).valid).toBe(true);
    expect(validatePaymentSubmission({ ...base, amount: 0 }).valid).toBe(false);
    expect(validatePaymentSubmission({ ...base, amount: 2500.5 }).valid).toBe(false);
    expect(validatePaymentSubmission({ ...base, payDate: '2026-11-19' }).valid).toBe(false);
    expect(validatePaymentSubmission({ ...base, payDate: '2026-12-01' }).valid).toBe(false);
    expect(validatePaymentSubmission({ ...base, saleIsDeleted: true }).valid).toBe(false);
  });

  it('formats sequential OR numbers cleanly from existing max ORNo', () => {
    expect(suggestNextOrNo(['OR000165', 'OR000120'])).toBe('OR000166');
    expect(suggestNextOrNo([])).toBe('OR000001');
  });
});
