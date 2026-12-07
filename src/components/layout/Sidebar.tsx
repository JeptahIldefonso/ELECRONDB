'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutGrid,
  ShoppingBag,
  Users,
  Package,
  Briefcase,
  FileBarChart2,
  ShieldCheck,
  History,
  ChevronRight,
  CheckCircle2,
  Loader2,
  LogOut,
  Pin,
  X,
} from 'lucide-react';
import type { UserRole } from '@/lib/types';
import { logoutAction } from '@/app/actions/auth';
import { useSidebar } from '@/components/layout/SidebarContext';
import { cn } from '@/lib/utils';
import { canAccess, normalizeRole } from '@/lib/permissions';

interface SidebarProps {
  userRole?: UserRole;
  userName?: string;
  userRights?: string[];
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_DISPLAY_LABELS: Record<string, string> = {
  superadmin: 'Superadmin',
  admin: 'Administrator',
  user: 'Staff User',
};

export function Sidebar({
  userRole = 'admin',
  userName = 'Jeptah Ashley Ildefonso',
  userRights = [],
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isHovered, setIsHovered] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const prefetchedRoutesRef = useRef<Set<string>>(new Set());
  const {
    isMobileOpen,
    closeMobileSidebar,
    isDesktopPinned,
    toggleDesktopPin,
  } = useSidebar();

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    if (!pendingHref) return;
    const timer = window.setTimeout(() => setPendingHref(null), 10000);
    return () => window.clearTimeout(timer);
  }, [pendingHref]);

  const prefetchRoute = (href: string) => {
    if (prefetchedRoutesRef.current.has(href)) return;
    prefetchedRoutesRef.current.add(href);
    try {
      router.prefetch(href);
    } catch {
      // Ignore prefetch errors
    }
  };

  const normRole = normalizeRole(userRole);
  const isSuperadmin = normRole === 'superadmin';
  const isAdmin = normRole === 'admin' || isSuperadmin;
  const roleDisplay = ROLE_DISPLAY_LABELS[normRole] || normRole.toUpperCase();

  // Desktop rail rests collapsed (66px: 2px border + 24px px-3 + 40px icon column) and expands smoothly on hover (248px), or locks open when pinned
  const isExpandedDesktop = isDesktopPinned || isHovered;

  // Single Source of Truth permission checker via canAccess()
  const isItemVisible = (href: string): boolean => {
    if (href === '/') return true;
    if (href === '/sales') return canAccess(userRole, 'sales', userRights);
    if (href === '/customers') return canAccess(userRole, 'customer', userRights);
    if (href === '/products') return canAccess(userRole, 'products', userRights);
    if (href === '/employees') return canAccess(userRole, 'human-resources', userRights);
    if (href === '/reports') return canAccess(userRole, 'reports', userRights);
    if (href === '/users') return canAccess(userRole, 'user-management', userRights);
    if (href === '/audit') return isSuperadmin;
    return false;
  };

  const primaryItems: NavItem[] = [
    { href: '/', label: 'Home', icon: LayoutGrid },
    { href: '/sales', label: 'Sales', icon: ShoppingBag },
    { href: '/customers', label: 'Customer', icon: Users },
    { href: '/products', label: 'Products', icon: Package },
    { href: '/employees', label: 'Human Resources', icon: Briefcase },
    { href: '/reports', label: 'Reports', icon: FileBarChart2 },
  ].filter((item) => isItemVisible(item.href));

  const adminItems: NavItem[] = isAdmin
    ? [
        { href: '/users', label: 'User Management', icon: ShieldCheck },
        ...(isSuperadmin ? [{ href: '/audit', label: 'Audit Log', icon: History }] : []),
      ].filter((item) => isItemVisible(item.href))
    : [];

  const isRouteActive = (href: string): boolean => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(href + '/');
  };

  const renderNavItem = (item: NavItem, showLabels: boolean, onClick?: () => void) => {
    const routeActive = isRouteActive(item.href);
    const isPending = pendingHref === item.href && !routeActive;
    const active = pendingHref ? pendingHref === item.href : routeActive;
    const Icon = item.icon;
    const hasChevron = item.href !== '/';

    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={true}
        onMouseEnter={() => prefetchRoute(item.href)}
        onFocus={() => prefetchRoute(item.href)}
        onClick={() => {
          if (!routeActive) {
            setPendingHref(item.href);
          }
          onClick?.();
        }}
        title={!showLabels ? item.label : undefined}
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group relative flex items-center h-10 rounded-xl transition-colors duration-150 select-none overflow-hidden',
          active
            ? 'bg-[#EFEEE9] text-[#041a24] font-semibold ring-1 ring-[#041a24]/10 dark:bg-white/[0.11] dark:!text-[#FFF8E7] dark:ring-white/[0.10]'
            : 'text-[#41555f] hover:text-[#041a24] hover:bg-[#F4F4F0]/90 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.06] font-medium'
        )}
      >
        {/* Fixed 40px icon column keeps icons centered at 66px collapsed rail (12px px-3 + 1px border each side) */}
        <span className="w-10 h-10 shrink-0 flex items-center justify-center">
          <Icon
            className={cn(
              'w-[18px] h-[18px] transition-colors',
              active
                ? 'text-[#041a24] dark:text-[#FFF8E7] stroke-[2]'
                : 'text-[#41555f] group-hover:text-[#041a24] dark:text-slate-400 dark:group-hover:text-white stroke-[1.65]'
            )}
          />
        </span>

        {/* Label & subtle chevron/spinner reveal horizontally without disturbing icon alignment */}
        <span
          className={cn(
            'flex flex-1 items-center justify-between pr-3 min-w-0 transition-opacity duration-150 whitespace-nowrap',
            showLabels ? 'opacity-100' : 'opacity-0 pointer-events-none'
          )}
        >
          <span className="text-[13.5px] tracking-tight truncate">{item.label}</span>
          {isPending ? (
            <Loader2 className="w-3.5 h-3.5 shrink-0 ml-2 animate-spin text-[#041a24] dark:text-[#FFF8E7]" />
          ) : (
            hasChevron && (
              <ChevronRight
                className={cn(
                  'w-3.5 h-3.5 shrink-0 ml-2 transition-all duration-150',
                  active
                    ? 'opacity-75 translate-x-0 text-[#041a24] dark:text-[#FFF8E7]'
                    : 'opacity-0 -translate-x-1 group-hover:opacity-60 group-hover:translate-x-0'
                )}
              />
            )
          )}
        </span>
      </Link>
    );
  };

  const renderPanelContent = (showLabels: boolean, isMobile: boolean) => (
    <div className="flex h-full flex-col justify-between py-3.5 px-3 overflow-y-auto overflow-x-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden font-sans select-none">
      {/* Top Section: Brand + Navigation (No Search Box) */}
      <div className="space-y-3.5">
        {/* Brand Header */}
        <div className="flex items-center justify-between min-h-10 pb-3 border-b border-[#041a24]/10 dark:border-white/[0.08]">
          <Link
            href="/"
            onClick={isMobile ? closeMobileSidebar : undefined}
            aria-label="ElectronDB Home"
            className="flex items-center min-w-0 flex-1 group"
          >
            <span className="w-10 h-10 shrink-0 flex items-center justify-center">
              <span className="relative w-8 h-8 rounded-xl overflow-hidden border border-[#041a24]/12 dark:border-white/15 bg-white keep-white shadow-2xs block">
                <Image
                  src="/logo.jpg"
                  alt="ElectronDB"
                  fill
                  sizes="32px"
                  className="object-cover"
                  priority
                />
              </span>
            </span>

            <span
              className={cn(
                'ml-1.5 flex flex-col leading-none transition-opacity duration-150 whitespace-nowrap min-w-0',
                showLabels ? 'opacity-100' : 'opacity-0 pointer-events-none'
              )}
            >
              <span className="font-editorial italic text-[20px] font-normal tracking-tight text-[#041a24] dark:!text-[#FFF8E7] group-hover:opacity-80 transition-opacity truncate">
                ElectronDB
              </span>
              <span className="font-mono text-[9px] tracking-[0.18em] text-[#41555f] dark:text-slate-400 uppercase mt-1 truncate">
                HOPE &bull; ERP
              </span>
            </span>
          </Link>

          {/* Pin / Auto-collapse Toggle (Desktop) or Close Button (Mobile) */}
          <button
            type="button"
            onClick={isMobile ? closeMobileSidebar : toggleDesktopPin}
            tabIndex={showLabels ? 0 : -1}
            title={
              isMobile
                ? 'Close navigation'
                : isDesktopPinned
                ? 'Unpin sidebar (auto-collapse on hover)'
                : 'Pin sidebar open'
            }
            aria-label={
              isMobile
                ? 'Close navigation'
                : isDesktopPinned
                ? 'Unpin sidebar'
                : 'Pin sidebar open'
            }
            aria-pressed={!isMobile ? isDesktopPinned : undefined}
            className={cn(
              'shrink-0 h-7 rounded-lg flex items-center justify-center transition-opacity duration-150 cursor-pointer overflow-hidden',
              !showLabels
                ? 'w-0 border-0 opacity-0 pointer-events-none'
                : !isMobile && isDesktopPinned
                ? 'w-7 border opacity-100 ml-1.5 bg-[#041a24] text-white border-[#041a24] hover:bg-[#1c313b] dark:bg-primary-bg dark:!text-primary-fg dark:border-[#E6D5B3] dark:hover:bg-[#EFE2C4] shadow-2xs'
                : 'w-7 border opacity-100 ml-1.5 bg-[#041a24]/[0.04] text-[#1c313b] border-[#041a24]/15 hover:bg-[#041a24]/[0.09] hover:border-[#041a24]/30 dark:bg-white/[0.07] dark:text-slate-200 dark:border-white/[0.14] dark:hover:bg-white/[0.14] dark:hover:text-white'
            )}
          >
            {isMobile ? (
              <X className="w-4 h-4 stroke-[2]" />
            ) : (
              <Pin
                className={cn(
                  'w-3.5 h-3.5 stroke-[2] transition-transform duration-150',
                  isDesktopPinned ? 'rotate-0 fill-current' : 'rotate-45'
                )}
              />
            )}
          </button>
        </div>

        {/* Navigation Stream */}
        <nav className="space-y-1" aria-label="Main Navigation">
          {primaryItems.map((item) =>
            renderNavItem(item, showLabels, isMobile ? closeMobileSidebar : undefined)
          )}

          {adminItems.length > 0 && (
            <div className="pt-2.5 mt-2.5 border-t border-[#041a24]/10 dark:border-white/[0.08] space-y-1">
              <div
                className={cn(
                  'px-3 h-5 mb-0.5 flex items-center overflow-hidden transition-opacity duration-150 whitespace-nowrap',
                  showLabels ? 'opacity-100' : 'opacity-0 pointer-events-none'
                )}
              >
                <span className="font-mono text-[9.5px] font-semibold uppercase tracking-[0.16em] text-[#8ca0aa] dark:text-slate-500">
                  Administration
                </span>
              </div>

              {adminItems.map((item) =>
                renderNavItem(item, showLabels, isMobile ? closeMobileSidebar : undefined)
              )}
            </div>
          )}
        </nav>
      </div>

      {/* Bottom Profile Footer (Single Signed-In Account, No User Switcher) */}
      <div className="pt-3 mt-4 border-t border-[#041a24]/10 dark:border-white/[0.08]">
        <div className="flex items-center h-11">
          {/* Fixed 40px Avatar Slot */}
          <div className="w-10 h-10 shrink-0 flex items-center justify-center">
            <div className="relative w-8 h-8 rounded-full ring-1 ring-[#041a24]/15 dark:ring-white/15 bg-neutral-200 dark:bg-slate-800">
              <Image
                src="/avatars/default-avatar.jpg"
                alt={userName}
                width={32}
                height={32}
                className="w-full h-full rounded-full object-cover select-none pointer-events-none"
              />
              <span
                className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-surface-1"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Account Name, Role & Sign Out */}
          <div
            className={cn(
              'ml-1.5 flex flex-1 items-center justify-between min-w-0 gap-2 transition-opacity duration-150',
              showLabels ? 'opacity-100' : 'opacity-0 pointer-events-none'
            )}
          >
            <div className="flex flex-col text-left min-w-0">
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-[13px] font-semibold text-[#041a24] dark:text-white leading-tight truncate">
                  {userName}
                </span>
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 fill-sky-500/15 shrink-0" />
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#41555f] dark:text-slate-400 leading-tight truncate mt-0.5">
                {roleDisplay}
              </span>
            </div>

            <form action={logoutAction} className="shrink-0">
              <button
                type="submit"
                tabIndex={showLabels ? 0 : -1}
                title="Sign Out"
                aria-label="Sign Out"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#41555f] hover:text-rose-600 hover:bg-rose-500/10 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 stroke-[1.75]" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* 1. Desktop Floating Rounded Rail (Collapses to 66px, expands smoothly to 248px on hover or pin) */}
      <div
        className={cn(
          'hidden lg:block print:hidden relative shrink-0 h-screen transition-[width] duration-150 ease-out z-40',
          isDesktopPinned ? 'w-[264px]' : 'w-[86px]'
        )}
      >
        <aside
          aria-label="Primary Navigation"
          onMouseEnter={() => {
            setIsHovered(true);
            for (const item of primaryItems) prefetchRoute(item.href);
            for (const item of adminItems) prefetchRoute(item.href);
          }}
          onMouseLeave={() => setIsHovered(false)}
          className={cn(
            'absolute top-3 bottom-3 left-3 flex flex-col rounded-2xl border overflow-hidden transition-[width] duration-150 ease-out',
            'bg-surface-1 border-[#041a24]/12 dark:border-white/[0.10]',
            isExpandedDesktop ? 'w-[248px]' : 'w-[66px]',
            isHovered && !isDesktopPinned
              ? 'shadow-[0_18px_45px_rgba(4,26,36,0.14)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.75)]'
              : 'shadow-[0_4px_20px_rgba(4,26,36,0.06)] dark:shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
          )}
        >
          {renderPanelContent(isExpandedDesktop, false)}
        </aside>
      </div>

      {/* 2. Mobile Drawer Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 lg:hidden print:hidden transition-opacity"
          onClick={closeMobileSidebar}
          aria-hidden="true"
        />
      )}

      {/* 3. Mobile Responsive Floating Drawer */}
      <aside
        aria-hidden={!isMobileOpen}
        className={cn(
          'fixed top-3 bottom-3 left-3 z-50 w-[260px] rounded-2xl border flex flex-col lg:hidden print:hidden transition-all duration-200 ease-out overflow-hidden',
          'bg-surface-1 border-[#041a24]/12 shadow-2xl',
          'dark:border-white/[0.10] dark:shadow-[0_20px_50px_rgba(0,0,0,0.75)]',
          isMobileOpen
            ? 'translate-x-0 visible'
            : '-translate-x-[calc(100%+24px)] invisible pointer-events-none'
        )}
        aria-label="Mobile Navigation"
      >
        {renderPanelContent(true, true)}
      </aside>
    </>
  );
}
