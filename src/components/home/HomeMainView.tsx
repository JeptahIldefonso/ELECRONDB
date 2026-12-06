'use client';

import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { WelcomeStrip } from './WelcomeStrip';
import { DashboardHeader } from './DashboardHeader';
import { DashboardKpis } from './DashboardKpis';
import { QuickActions } from './QuickActions';
import { canViewHomeKpis } from '@/lib/permissions';
import type { HomeKPIData } from '@/lib/data/home';
import type { DisplayDbStatus } from './DbStatusPill';

interface HomeMainViewProps {
  fullName: string;
  userRole?: string | null;
  userRights?: string[];
  deniedNotice?: boolean;
  kpis?: HomeKPIData | null;
}

export function HomeMainView({
  fullName,
  userRole,
  userRights = [],
  deniedNotice = false,
  kpis,
}: HomeMainViewProps) {
  const [dbStatus, setDbStatus] = useState<DisplayDbStatus>('connected');
  const hasAnyModuleAccess = canViewHomeKpis(userRole, userRights);

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* 1. Welcome Strip & Access Denied Notification Banner */}
      <WelcomeStrip
        fullName={fullName}
        role={userRole}
        deniedNotice={deniedNotice}
      />

      {/* 2. Dashboard Header with Click-to-Verify Status Pill */}
      <DashboardHeader onDbStatusChange={setDbStatus} />

      {/* 3. Live KPI Monitoring Cards (gated on at least one module permission) */}
      {!hasAnyModuleAccess ? (
        <section aria-label="Permission Required" className="w-full">
          <div
            role="status"
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 dark:bg-amber-500/15 px-6 py-8 sm:px-8 sm:py-10 text-center space-y-3 shadow-xs"
          >
            <div className="w-12 h-12 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h2 className="font-mono text-lg sm:text-2xl font-bold uppercase tracking-wider text-amber-900 dark:text-amber-200">
              NEED PERMISSION FROM SUPERADMIN OR ADMIN
            </h2>
            <p className="font-sans text-xs sm:text-sm text-amber-900/80 dark:text-amber-100/80 max-w-xl mx-auto leading-relaxed">
              Your account does not have permission for any ERP modules yet. Contact a Superadmin or Admin to assign module rights before viewing live monitoring statistics.
            </p>
          </div>
        </section>
      ) : (
        kpis && (
          <section aria-label="Key Performance Indicators" className="w-full">
            <DashboardKpis
              kpis={kpis}
              layout="grid"
            />
          </section>
        )
      )}

      {/* 4. Role-Aware Quick Actions Bar (Greyed out & locked for ungranted modules) */}
      <section aria-label="Quick Navigation Shortcuts" className="w-full pt-1">
        <QuickActions userRole={userRole} userRights={userRights} />
      </section>
    </div>
  );
}
