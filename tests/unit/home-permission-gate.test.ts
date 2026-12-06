import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { canViewHomeKpis } from '@/lib/permissions';

describe('Home Dashboard Permission Gate (canViewHomeKpis)', () => {
  it('denies Home KPI stats for newly made User accounts with no module rights', () => {
    expect(canViewHomeKpis('User', [])).toBe(false);
    expect(canViewHomeKpis('user', [])).toBe(false);
    expect(canViewHomeKpis(null, [])).toBe(false);
    expect(canViewHomeKpis('User', ['unknown_right'])).toBe(false);
  });

  it('allows Home KPI stats once User is granted at least one valid module right', () => {
    expect(canViewHomeKpis('User', ['add_sale'])).toBe(true);
    expect(canViewHomeKpis('User', ['report_top_customers'])).toBe(true);
    expect(canViewHomeKpis('User', ['add_customer'])).toBe(true);
  });

  it('always allows Home KPI stats for Admin and Superadmin', () => {
    expect(canViewHomeKpis('Admin', [])).toBe(true);
    expect(canViewHomeKpis('Superadmin', [])).toBe(true);
  });

  it('wires server-side KPI suppression in HomePage and displays permission notice in HomeMainView', () => {
    const pageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(dashboard)/page.tsx'),
      'utf-8'
    );
    const viewSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/home/HomeMainView.tsx'),
      'utf-8'
    );

    expect(pageSrc).toContain('canViewHomeKpis');
    expect(pageSrc).toMatch(/hasAnyModuleAccess\s*\?\s*\(await getHomeSummary/);
    expect(viewSrc).toContain('canViewHomeKpis');
    expect(viewSrc).toContain('NEED PERMISSION FROM SUPERADMIN OR ADMIN');
  });
});
