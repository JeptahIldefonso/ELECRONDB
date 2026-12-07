import React from 'react';
import { Skeleton } from '@/components/ui/Skeleton';

export default function DashboardLoading() {
  return (
    <div
      className="space-y-6 font-sans animate-in fade-in duration-150"
      aria-busy="true"
      aria-label="Loading page content"
    >
      {/* Top Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56 rounded-lg" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-8 w-24 rounded-md" />
          <Skeleton className="h-7 w-24 rounded-md" />
        </div>
      </div>

      {/* Main Split Body Skeleton (Table + Right KPI Rail) */}
      <div className="flex flex-col xl:flex-row gap-5 items-start">
        <div className="flex-1 min-w-0 w-full space-y-4">
          {/* Controls Bar Skeleton */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-surface-1 p-3 rounded-lg border border-border shadow-2xs">
            <div className="flex items-center gap-1.5">
              <Skeleton className="h-7 w-20 rounded-md" />
              <Skeleton className="h-7 w-20 rounded-md" />
              <Skeleton className="h-7 w-16 rounded-md" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-52 rounded-md" />
              <Skeleton className="h-8 w-28 rounded-md" />
            </div>
          </div>

          {/* Data Table Skeleton */}
          <div className="rounded-lg border border-border bg-surface-1 overflow-hidden shadow-2xs">
            <div className="border-b border-border bg-surface-2/60 px-4 py-3 flex items-center gap-6">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-3 w-28 hidden sm:block" />
              <Skeleton className="h-3 w-20 ml-auto" />
            </div>
            <div className="divide-y divide-border">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="px-4 py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    <Skeleton className="h-3.5 w-16 shrink-0" />
                    <Skeleton className="h-3.5 w-44 max-w-[45%]" />
                    <Skeleton className="h-3.5 w-28 hidden md:block" />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Skeleton className="h-6 w-14 rounded" />
                    <Skeleton className="h-6 w-12 rounded" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Side KPI Panel Skeleton */}
        <aside className="w-full xl:w-[248px] shrink-0 space-y-3">
          <Skeleton className="h-3 w-28" />
          <div className="rounded-lg border border-border bg-surface-1 p-4 space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-3 w-32" />
          </div>
          <div className="rounded-lg border border-border bg-surface-1 p-4 space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-32" />
            <Skeleton className="h-3 w-28" />
          </div>
        </aside>
      </div>
    </div>
  );
}
