export interface PaymentAmountLike {
  amount: number;
  isDeleted?: boolean;
}

export interface SaleBalanceResult {
  saleTotal: number;
  totalPaid: number;
  remainingBalance: number;
  isPaidInFull: boolean;
}

export function roundCurrency(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function computeSaleBalance(
  saleTotal: number,
  payments: PaymentAmountLike[]
): SaleBalanceResult {
  const billed = roundCurrency(saleTotal);
  const paid = roundCurrency(
    (payments || [])
      .filter((p) => !p.isDeleted)
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  );
  const remaining = roundCurrency(Math.max(0, billed - paid));
  return {
    saleTotal: billed,
    totalPaid: paid,
    remainingBalance: remaining,
    isPaidInFull: remaining <= 0.005,
  };
}

export function formatOrNumber(rawOr: string | number): string {
  const s = String(rawOr ?? '').trim().toUpperCase();
  if (!s) return '';
  if (s.startsWith('OR')) {
    const digits = s.slice(2).replace(/\D/g, '');
    return digits ? `OR${digits.padStart(6, '0')}` : s;
  }
  if (/^\d+$/.test(s)) {
    return `OR${s.padStart(6, '0')}`;
  }
  return s;
}

export function suggestNextOrNo(existingOrNos: Array<string | null | undefined>): string {
  let maxNum = 0;
  for (const raw of existingOrNos) {
    const match = String(raw || '').trim().match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `OR${String(maxNum + 1).padStart(6, '0')}`;
}

export interface ValidatePaymentInput {
  amount: number;
  payDate: string;
  salesDate: string;
  todayManila: string;
  remainingBalance: number;
  saleIsDeleted: boolean;
}

export function validatePaymentSubmission(
  input: ValidatePaymentInput
): { valid: boolean; error?: string } {
  if (input.saleIsDeleted) {
    return { valid: false, error: 'Cannot record a payment against a deleted sales transaction.' };
  }

  const amount = Number(input.amount);
  if (isNaN(amount) || amount <= 0) {
    return { valid: false, error: 'Payment amount must be greater than zero (R-07).' };
  }

  const remaining = roundCurrency(input.remainingBalance);
  if (remaining <= 0) {
    return { valid: false, error: 'This sales transaction is already paid in full.' };
  }

  if (amount > remaining + 0.005) {
    return {
      valid: false,
      error: `Payment amount exceeds remaining transaction balance ($${remaining.toFixed(2)}).`,
    };
  }

  const payDate = String(input.payDate || '').trim().slice(0, 10);
  const salesDate = String(input.salesDate || '').trim().slice(0, 10);
  const todayManila = String(input.todayManila || '').trim().slice(0, 10);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(payDate)) {
    return { valid: false, error: 'Valid payment date in YYYY-MM-DD format is required.' };
  }

  if (salesDate && payDate < salesDate) {
    return {
      valid: false,
      error: `Payment date (${payDate}) must be on or after the sale date (${salesDate}) (R-06).`,
    };
  }

  if (todayManila && payDate > todayManila) {
    return { valid: false, error: 'Payment date cannot be in the future (R-06).' };
  }

  return { valid: true };
}
