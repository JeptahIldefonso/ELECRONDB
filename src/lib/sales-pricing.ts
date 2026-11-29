export interface PriceEntryLike {
  effDate: string;
  unitPrice: number;
  isDeleted?: boolean;
}

/**
 * Resolves the effective unit price on or before salesDate, ignoring soft-deleted rows.
 */
export function resolveHistoricalUnitPrice(
  prices: PriceEntryLike[],
  salesDate: string
): number {
  const targetDate = String(salesDate || '').trim().slice(0, 10);
  if (!targetDate) return 0;

  let bestDate = '';
  let bestPrice = 0;

  for (const row of prices) {
    if (row.isDeleted) continue;
    const eff = String(row.effDate || '').trim().slice(0, 10);
    if (!eff || eff > targetDate) continue;
    if (!bestDate || eff >= bestDate) {
      bestDate = eff;
      bestPrice = Number(row.unitPrice || 0);
    }
  }

  return bestPrice;
}
