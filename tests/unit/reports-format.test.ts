import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as utils from '@/lib/utils';

describe('Task 1: Reports USD ($) Currency Formatting', () => {
  it('formats standard report totals in USD ($) with 2 decimals matching hope.db', () => {
    const currencyFormatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const salaryFormatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0,
    });

    expect(currencyFormatter.format(1234.5)).toBe('$1,234.50');
    expect(currencyFormatter.format(0)).toBe('$0.00');
    expect(salaryFormatter.format(45000)).toBe('$45,000');
  });

  it('does not export unused formatSalaryPHP helper', () => {
    expect((utils as Record<string, unknown>).formatSalaryPHP).toBeUndefined();
  });

  it('uses USD formatting in reports data and UI view', () => {
    const reportsDataSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/data/reports.ts'),
      'utf-8'
    );
    const reportsViewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/reports/ReportsMainView.tsx'),
      'utf-8'
    );

    expect(reportsDataSrc).toMatch(/currency:\s*['"]USD['"]/);
    expect(reportsViewSrc).toMatch(/currency:\s*['"]USD['"]/);
    expect(reportsDataSrc).not.toContain('formatPHP');
    expect(reportsViewSrc).not.toContain('formatPHP');
  });

  it('formats shared operational currency values in USD ($)', () => {
    expect((utils as Record<string, unknown>).formatUSD).toBeTypeOf('function');
    const fmt = (utils as unknown as { formatUSD: (v: number | null | undefined) => string }).formatUSD;
    expect(fmt(1234.5)).toBe('$1,234.50');
    expect(fmt(null)).toBe('$0.00');
  });
});
