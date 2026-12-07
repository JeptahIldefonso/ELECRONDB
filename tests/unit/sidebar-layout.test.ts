import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import * as permissions from '@/lib/permissions';
import * as utils from '@/lib/utils';

const nodeRequire = createRequire(import.meta.url);
const lucide = nodeRequire('lucide-react');

function loadTsxModule(relPath: string, mocks: Record<string, unknown>) {
  const fullPath = path.join(process.cwd(), relPath);
  const src = fs.readFileSync(fullPath, 'utf-8');
  const transpiled = ts.transpileModule(src, {
    fileName: fullPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
      target: ts.ScriptTarget.ES2020,
    },
  });

  const mod = { exports: {} as Record<string, unknown> };
  const fn = new Function('require', 'module', 'exports', transpiled.outputText);
  fn(
    (id: string) => {
      if (id in mocks) return mocks[id];
      return nodeRequire(id);
    },
    mod,
    mod.exports
  );
  return mod.exports;
}

const navMocks = {
  react: React,
  'next/navigation': {
    usePathname: () => '/sales',
    useRouter: () => ({ prefetch: vi.fn() }),
  },
  'next/link': {
    __esModule: true,
    default: ({
      href,
      prefetch: _prefetch,
      children,
      ...rest
    }: {
      href: string;
      prefetch?: boolean;
      children: React.ReactNode;
      [k: string]: unknown;
    }) => React.createElement('a', { href, ...rest }, children),
  },
  'next/image': {
    __esModule: true,
    default: ({
      src,
      alt,
      className,
    }: {
      src: string;
      alt: string;
      className?: string;
    }) => React.createElement('img', { src, alt, className }),
  },
  'lucide-react': lucide,
  '@/app/actions/auth': { logoutAction: vi.fn() },
  '@/lib/utils': utils,
  '@/lib/permissions': permissions,
};

const sidebarContextMod = loadTsxModule(
  'src/components/layout/SidebarContext.tsx',
  navMocks
) as {
  SidebarProvider: React.ComponentType<{ children: React.ReactNode }>;
};

const { SidebarProvider } = sidebarContextMod;

const { Sidebar } = loadTsxModule('src/components/layout/Sidebar.tsx', {
  ...navMocks,
  '@/components/layout/SidebarContext': sidebarContextMod,
}) as {
  Sidebar: React.ComponentType<{
    userRole?: string;
    userName?: string;
    userRights?: string[];
  }>;
};

function renderSidebarHtml(
  role: 'Superadmin' | 'Admin' | 'User',
  rights: string[] = []
): string {
  return renderToStaticMarkup(
    React.createElement(
      SidebarProvider,
      null,
      React.createElement(Sidebar, {
        userRole: role,
        userName: 'Test Account',
        userRights: rights,
      })
    )
  );
}

describe('Floating Hover-Expand Sidebar Structure, Rendering & Consistency', () => {
  const sidebarSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/layout/Sidebar.tsx'),
    'utf-8'
  );
  const contextSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/layout/SidebarContext.tsx'),
    'utf-8'
  );
  const headerSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/layout/Header.tsx'),
    'utf-8'
  );

  it('renders cleanly for Superadmin with all 8 routes, Pin button, Sign Out, and no search/switcher', () => {
    const html = renderSidebarHtml('Superadmin');

    for (const href of [
      'href="/"',
      'href="/sales"',
      'href="/customers"',
      'href="/products"',
      'href="/employees"',
      'href="/reports"',
      'href="/users"',
      'href="/audit"',
    ]) {
      expect(html).toContain(href);
    }

    // Active route marked cleanly via aria-current="page"
    expect(html).toContain('aria-current="page"');

    // Pin button & Sign Out exist cleanly without old PanelLeft arrows
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-label="Sign Out"');
    expect(sidebarSrc).toContain('Pin');
    expect(sidebarSrc).not.toContain('PanelLeftClose');
    expect(sidebarSrc).not.toContain('PanelLeftOpen');

    // No search box or user account switcher in rendered HTML or imports
    expect(html).not.toMatch(/<input\b/i);
    expect(html).not.toMatch(/Create new profile|Switch account/i);
    expect(sidebarSrc).not.toContain('GlobalSearchBar');
  });

  it('enforces role/right boundaries in rendered HTML for Admin and User', () => {
    const adminHtml = renderSidebarHtml('Admin');
    expect(adminHtml).toContain('href="/users"');
    expect(adminHtml).not.toContain('href="/audit"');
    expect(adminHtml).toContain('Administrator');

    const userRestrictedHtml = renderSidebarHtml('User', []);
    expect(userRestrictedHtml).toContain('href="/"');
    expect(userRestrictedHtml).not.toContain('href="/sales"');
    expect(userRestrictedHtml).not.toContain('href="/users"');
    expect(userRestrictedHtml).not.toContain('href="/audit"');
    expect(userRestrictedHtml).not.toContain('Administration');
  });

  it('prevents print margin leaks, mobile focus leaks, and sub-pixel rail misalignment', () => {
    const html = renderSidebarHtml('Superadmin');

    // Exact 66px collapsed rail: 2px border + 24px px-3 + 40px (w-10) icon column
    expect(sidebarSrc).toContain('w-[66px]');
    expect(sidebarSrc).toContain('w-[86px]');
    expect(sidebarSrc).toContain('w-[248px]');
    expect(sidebarSrc).toContain('w-10 h-10');
    expect(sidebarSrc).toContain('rounded-2xl');

    // Desktop wrapper & mobile drawer hide in @media print
    expect(html).toContain('print:hidden');

    // Closed mobile drawer remains hidden from focus and screen readers
    expect(html).toContain('aria-hidden="true"');
    expect(sidebarSrc).toContain('invisible pointer-events-none');
    expect(contextSrc).toContain("event.key === 'Escape'");
    expect(contextSrc).toContain('isDesktopPinned');
    expect(contextSrc).toContain('toggleDesktopPin');

    // Light + dark theme parity + zero CSS !important collisions on active/toggle elements
    expect(sidebarSrc).toContain('bg-surface-1');
    expect(sidebarSrc).toContain('dark:border-white/[0.10]');
    expect(sidebarSrc).toContain('dark:bg-white/[0.11]');
    expect(sidebarSrc).toContain('dark:bg-primary-bg dark:!text-primary-fg');
    expect(sidebarSrc).toContain('prefetchRoute');
    expect(sidebarSrc).toContain('pendingHref');
    expect(sidebarSrc).not.toContain('h-0 opacity-0');
    expect(sidebarSrc).toContain('w-0 border-0 opacity-0');
    expect(fs.existsSync(path.join(process.cwd(), 'src/app/(dashboard)/loading.tsx'))).toBe(true);
    expect(headerSrc).toContain('bg-bg border-b border-border');
    expect(headerSrc).not.toMatch(/bg-bg\/90|border-border\/70/);
  });
});
