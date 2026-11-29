import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeDbDate, formatDate } from '@/lib/utils';
import { adaptSqlForPostgres } from '@/lib/hope-db';

describe('QA Regression Fixes', () => {
  it('normalizes Postgres Date objects, Date.toString() strings, and ISO timestamps cleanly', () => {
    const pgMidnightManila = new Date('2011-04-14T16:00:00.000Z');
    expect(normalizeDbDate(pgMidnightManila)).toBe('2011-04-15');
    expect(normalizeDbDate('2010-12-01')).toBe('2010-12-01');
    expect(normalizeDbDate('Wed Feb 20 1985 00:00:00 GMT+0800 (Philippine Standard Time)')).toBe('1985-02-20');
    expect(normalizeDbDate(null)).toBe('');

    expect(formatDate(pgMidnightManila)).toBe('Apr 15, 2011');
    expect(formatDate('Wed Feb 20 1985 00:00:00 GMT+0800 (Philippine Standard Time)')).toBe('Feb 20, 1985');
  });

  it('uses c.payterm (not c.payTerms) in sales and search queries', () => {
    const salesSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/data/sales.ts'),
      'utf-8'
    );
    const searchSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/data/search.ts'),
      'utf-8'
    );

    expect(salesSrc).not.toMatch(/\bc\.payTerms\b/);
    expect(salesSrc).toContain('c.payterm AS payTerms');
    expect(searchSrc).not.toMatch(/select\([^)]*\bpayTerms\b/i);
    expect(searchSrc).toContain('payterm AS payTerms');
  });

  it('keeps audit table_name filter lowercase-compatible with adaptSqlForPostgres', () => {
    const auditSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/audit.ts'),
      'utf-8'
    );

    expect(auditSrc).toContain("whereClauses.push('LOWER(table_name) = ?')");
    expect(auditSrc).toContain('params.push(filters.table.toLowerCase())');

    const adapted = adaptSqlForPostgres('SELECT * FROM audit_log WHERE LOWER(table_name) = ? AND UPPER(action) = ?');
    expect(adapted).toBe('SELECT * FROM audit_log WHERE LOWER(table_name) = $1 AND UPPER(action) = $2');
  });
});
