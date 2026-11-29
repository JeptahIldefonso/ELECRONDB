import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { resolveHistoricalUnitPrice } from '@/lib/sales-pricing';

describe('Task 2: Historical Price Lookup as of salesDate', () => {
  const samplePrices = [
    { effDate: '2010-01-01', unitPrice: 1000, isDeleted: false },
    { effDate: '2010-06-15', unitPrice: 1200, isDeleted: false },
    { effDate: '2011-01-01', unitPrice: 1500, isDeleted: true },
    { effDate: '2012-03-01', unitPrice: 1800, isDeleted: false },
  ];

  it('picks the latest active price on or before salesDate', () => {
    expect(resolveHistoricalUnitPrice(samplePrices, '2010-08-01')).toBe(1200);
    expect(resolveHistoricalUnitPrice(samplePrices, '2010-06-15')).toBe(1200);
  });

  it('ignores soft-deleted price records', () => {
    expect(resolveHistoricalUnitPrice(samplePrices, '2011-05-01')).toBe(1200);
  });

  it('ignores future price changes after salesDate', () => {
    expect(resolveHistoricalUnitPrice(samplePrices, '2010-02-01')).toBe(1000);
  });

  it('returns 0 when no price record exists on or before salesDate', () => {
    expect(resolveHistoricalUnitPrice(samplePrices, '2009-12-31')).toBe(0);
  });

  it('wires salesDate into AddLineItemModal instead of hardcoding currentPrice preview', () => {
    const modalSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/sales/AddLineItemModal.tsx'),
      'utf-8'
    );
    expect(modalSrc).toContain('getPriceForProductDateAction');
    expect(modalSrc).toMatch(/salesDate[\s\S]*getPriceForProductDateAction|getPriceForProductDateAction\(.*salesDate/);
  });
});
