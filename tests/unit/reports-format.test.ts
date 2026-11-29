import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { formatPHP } from '@/lib/utils';
import * as utils from '@/lib/utils';

describe('Task 1: Reports PHP Currency Formatting', () => {
  it('formats standard report totals in PHP (₱) with 2 decimals', () => {
    expect(formatPHP(1234.5)).toBe('₱1,234.50');
    expect(formatPHP(0)).toBe('₱0.00');
  });

  it('exports formatSalaryPHP for whole-peso report salary columns', () => {
    const fn = (utils as Record<string, any>).formatSalaryPHP;
    expect(typeof fn).toBe('function');
    expect(fn(45000)).toBe('₱45,000');
    expect(fn(null)).toBe('₱0');
  });

  it('uses PHP formatting instead of USD in reports data and UI view', () => {
    const reportsDataSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/data/reports.ts'),
      'utf-8'
    );
    const reportsViewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/reports/ReportsMainView.tsx'),
      'utf-8'
    );

    expect(reportsDataSrc).not.toMatch(/currency:\s*['"]USD['"]/);
    expect(reportsViewSrc).not.toMatch(/currency:\s*['"]USD['"]/);
  });
});
