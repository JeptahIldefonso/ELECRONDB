import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeDbDate, formatDate } from '@/lib/utils';
import { adaptSqlForPostgres, type HopeDatabase } from '@/lib/hope-db';
import { recordFallbackAuditLog } from '@/lib/audit';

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

  it('skips redundant manual audit inserts on Postgres and logs cleanly on non-Postgres', async () => {
    const calls: string[] = [];
    const makeMockDb = (isPostgres: boolean) =>
      ({
        isPostgres,
        isTurso: false,
        isReadOnly: false,
        engine: isPostgres ? 'postgres' : 'sqlite-local',
        async run(sql: string) {
          calls.push(sql);
          return { changes: 1, lastInsertRowid: 1 };
        },
      }) as unknown as HopeDatabase;

    await recordFallbackAuditLog(makeMockDb(true), {
      tableName: 'JOB',
      action: 'EDIT',
      recordKey: 'J015',
      actionBy: 'admin',
    });
    expect(calls).toHaveLength(0);

    await recordFallbackAuditLog(makeMockDb(false), {
      tableName: 'JOB',
      action: 'EDIT',
      recordKey: 'J015',
      newValues: { jobDesc: 'Job Tester' },
      actionBy: 'admin',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('INSERT INTO audit_log');
  });

  it('enforces AuditView By column, HR sepDate/status separation, Customer drawer cleanup, and Staffing card removal', () => {
    const root = process.cwd();
    const auditViewSrc = fs.readFileSync(path.join(root, 'src/components/audit/AuditView.tsx'), 'utf-8');
    const editEmpSrc = fs.readFileSync(path.join(root, 'src/components/employees/EditEmployeeModal.tsx'), 'utf-8');
    const hrListSrc = fs.readFileSync(path.join(root, 'src/components/employees/EmployeesListView.tsx'), 'utf-8');
    const hrDataSrc = fs.readFileSync(path.join(root, 'src/lib/data/employees.ts'), 'utf-8');
    const empActionsSrc = fs.readFileSync(path.join(root, 'src/app/actions/employees.ts'), 'utf-8');
    const custPanelSrc = fs.readFileSync(path.join(root, 'src/components/customers/CustomerDetailPanel.tsx'), 'utf-8');

    expect(auditViewSrc).toContain('>By</th>');
    expect(auditViewSrc).toContain('r.actionBy');
    expect(editEmpSrc).not.toContain('transition this employee status to Inactive');
    expect(hrListSrc).not.toContain('Staffing Distribution');
    expect(hrDataSrc).toContain("status: isDeleted ? 'Inactive' : 'Active'");
    expect(hrDataSrc).toContain("WHERE e.is_deleted = 0");
    expect(empActionsSrc).not.toContain('sepDate = COALESCE(sepDate');
    expect(custPanelSrc).not.toContain('Last payment');
    expect(custPanelSrc).not.toContain('Customer since');
    expect(custPanelSrc).not.toContain('Only PAYMENT columns are entered here');
  });
});
