import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const channel = (v: number) => {
    const srgb = v / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexToRgb(hexA));
  const l2 = relativeLuminance(hexToRgb(hexB));
  const [bright, dark] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (bright + 0.05) / (dark + 0.05);
}

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkSourceFiles(full));
    else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('Dark-mode Cosmic Latte primary button contrast', () => {
  const rootDir = process.cwd();
  const globalsCss = fs.readFileSync(path.join(rootDir, 'src/app/globals.css'), 'utf-8');
  const buttonTsx = fs.readFileSync(path.join(rootDir, 'src/components/ui/Button.tsx'), 'utf-8');

  it('defines Cosmic Latte (--primary-bg) and dark ink (--primary-fg) in dark mode with WCAG AAA contrast', () => {
    const darkBlockMatch = globalsCss.match(/:root\[data-theme="dark"\]\s*\{([\s\S]*?)\}/);
    expect(darkBlockMatch).toBeTruthy();
    const darkBlock = darkBlockMatch![1];

    const bgMatch = darkBlock.match(/--primary-bg:\s*(#[0-9a-fA-F]{6})/);
    const fgMatch = darkBlock.match(/--primary-fg:\s*(#[0-9a-fA-F]{6})/);

    expect(bgMatch?.[1].toUpperCase()).toBe('#FFF8E7');
    expect(fgMatch?.[1].toUpperCase()).toBe('#041A24');
    expect(contrastRatio(bgMatch![1], fgMatch![1])).toBeGreaterThanOrEqual(15);
  });

  it('uses Cosmic Latte dark primary tokens without white-text trap in Button.tsx', () => {
    expect(buttonTsx).toContain('dark:bg-primary-bg');
    expect(buttonTsx).toContain('dark:text-primary-fg');
    expect(buttonTsx).toContain('dark:hover:bg-[#EFE2C4]');
    expect(buttonTsx).not.toContain('dark:text-[#041a24]');
    expect(buttonTsx).not.toContain('dark:bg-primary-bg/90');
  });

  it('ensures every dark navy button/tab in src/ has a Cosmic Latte dark-mode override', () => {
    const srcFiles = walkSourceFiles(path.join(rootDir, 'src'));
    const offenders: string[] = [];

    for (const file of srcFiles) {
      const rel = path.relative(rootDir, file).replace(/\\/g, '/');
      const lines = fs.readFileSync(file, 'utf-8').split(/\r?\n/);

      lines.forEach((line, idx) => {
        if (/\bbg-\[#001A2B\]/.test(line) && !line.includes('dark:bg-primary-bg')) {
          offenders.push(`${rel}:${idx + 1} missing dark:bg-primary-bg`);
        }
        if (/dark:text-\[#041a24\]/.test(line)) {
          offenders.push(`${rel}:${idx + 1} collides with dark !important white text override`);
        }
        if (/dark:bg-primary(?![-\w])/.test(line)) {
          offenders.push(`${rel}:${idx + 1} undefined Tailwind class dark:bg-primary`);
        }
        if (/slate-750/.test(line)) {
          offenders.push(`${rel}:${idx + 1} undefined Tailwind class slate-750`);
        }
        if (/bg-primary-bg\//.test(line)) {
          offenders.push(`${rel}:${idx + 1} alpha modifier on hex CSS variable bg-primary-bg/`);
        }
      });
    }

    expect(offenders).toEqual([]);
  });
});
