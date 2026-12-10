import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatAuditEntityLabel,
  formatAuditSummary,
  formatAuditTimestamp,
} from '@/lib/audit-types';

describe('Task 3: Home KPI Modals & Simplified Module Stats / Audits', () => {
  const root = process.cwd();

  it('removes hardcoded demo strings and raw SQL formula clutter from DashboardKpis.tsx', () => {
    const src = fs.readFileSync(
      path.resolve(root, 'src/components/home/DashboardKpis.tsx'),
      'utf-8'
    );

    expect(src).not.toContain('15 orders');
    expect(src).not.toContain('480,480.00');
    expect(src).not.toContain('10 Total Staff');
    expect(src).not.toContain('8 Active');
    expect(src).not.toContain('Formula Applied:');
    expect(src).not.toContain('SELECT unitPrice FROM PriceHist');
  });

  it('removes redundant LINE ITEMS / TOTAL JOBS / DEPARTMENTS stats cards and schema jargon', () => {
    const salesSrc = fs.readFileSync(
      path.resolve(root, 'src/components/sales/SalesMainView.tsx'),
      'utf-8'
    );
    const hrSrc = fs.readFileSync(
      path.resolve(root, 'src/components/employees/EmployeesListView.tsx'),
      'utf-8'
    );
    const salesAuditSrc = fs.readFileSync(
      path.resolve(root, 'src/components/sales/SalesAuditModal.tsx'),
      'utf-8'
    );
    const hrAuditSrc = fs.readFileSync(
      path.resolve(root, 'src/components/employees/HumanResourcesAuditModal.tsx'),
      'utf-8'
    );

    expect(salesSrc).not.toContain("'total-lines'");
    expect(salesSrc).not.toContain('VARCHAR(8)');
    expect(hrSrc).not.toContain("'total-jobs'");
    expect(hrSrc).not.toContain("'total-departments'");
    expect(hrSrc).not.toContain('VARCHAR(5)');

    expect(salesAuditSrc).not.toContain('MASTER-DETAIL 3NF LOG');
    expect(salesAuditSrc).not.toContain('sqlite hope.db audit_log');
    expect(hrAuditSrc).not.toContain('3NF Security Log');
    expect(hrAuditSrc).not.toContain('Idempotent mutation history');
  });

  it('formats audit timestamps, entity labels, and JSON summaries cleanly', () => {
    expect(formatAuditEntityLabel('SALESDETAIL')).toBe('Line Item');
    expect(formatAuditEntityLabel('JOBHISTORY')).toBe('Job History');
    expect(
      formatAuditSummary(
        JSON.stringify({ prodCode: 'P001', quantity: 4, is_deleted: 0, stamp: 'ADD' })
      )
    ).toBe('prodCode: P001 · quantity: 4');
    expect(
      formatAuditSummary({ jobCode: 'J015', jobDesc: 'Job Tester' }, null, 'J015')
    ).toBe('jobCode: J015 · jobDesc: Job Tester');
    expect(formatAuditSummary(null, null, 'PS0001')).toBe('PS0001');
    expect(formatAuditSummary('[object Object]', null, '00068')).toBe('00068');
    expect(
      formatAuditSummary({ rights: ['view_sale', 'add_sale'] })
    ).toBe('rights: view_sale, add_sale');

    const ts = formatAuditTimestamp('Sun Nov 29 2026 21:59:24 GMT+0800 (Philippine Standard Time)');
    expect(ts).toContain('Nov');
    expect(ts).not.toContain('Philippine Standard Time');
  });

  it('removes Running Total columns and formats breakdown dates in DashboardKpis.tsx', () => {
    const src = fs.readFileSync(
      path.resolve(root, 'src/components/home/DashboardKpis.tsx'),
      'utf-8'
    );
    expect(src).not.toContain('Running Total');
    expect(src).toContain('formatDate(s.salesDate)');
    expect(src).toContain('formatDate(p.payDate)');
    expect(src).toContain('formatDate(e.sepDate)');
  });
});
