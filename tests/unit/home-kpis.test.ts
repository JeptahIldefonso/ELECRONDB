import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Task 3: Home KPI Modals Use Live Metrics Instead of Static Placeholders', () => {
  it('removes hardcoded demo strings from DashboardKpis.tsx', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/home/DashboardKpis.tsx'),
      'utf-8'
    );

    expect(src).not.toContain('15 orders');
    expect(src).not.toContain('480,480.00');
    expect(src).not.toContain('10 Total Staff');
    expect(src).not.toContain('8 Active');
  });
});
