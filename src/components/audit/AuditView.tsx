'use client';

import React, { useState, useTransition, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  Filter,
  Calendar,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Eye,
  X,
  ShieldCheck,
  Database,
} from 'lucide-react';
import {
  type AuditQueryResult,
  type AuditLogRecord,
  VALID_AUDIT_TABLES,
  VALID_AUDIT_ACTIONS,
  formatAuditTimestamp,
  formatAuditEntityLabel,
  formatAuditSummary,
} from '@/lib/audit-types';

interface AuditViewProps {
  initialData: AuditQueryResult;
  currentFilters: {
    table?: string;
    action?: string;
    dateFrom: string;
    dateTo: string;
    page: number;
    pageSize: number;
  };
}

export function AuditView({ initialData, currentFilters }: AuditViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  // Simplified 4-control filter bar (Date range, Section, Action)
  const [selectedTable, setSelectedTable] = useState(currentFilters.table || 'all');
  const [selectedAction, setSelectedAction] = useState(currentFilters.action || 'all');
  const [dateFrom, setDateFrom] = useState(currentFilters.dateFrom);
  const [dateTo, setDateTo] = useState(currentFilters.dateTo);

  useEffect(() => {
    setSelectedTable(currentFilters.table || 'all');
    setSelectedAction(currentFilters.action || 'all');
    setDateFrom(currentFilters.dateFrom);
    setDateTo(currentFilters.dateTo);
  }, [
    currentFilters.table,
    currentFilters.action,
    currentFilters.dateFrom,
    currentFilters.dateTo,
  ]);

  const [inspectedRecord, setInspectedRecord] = useState<AuditLogRecord | null>(null);

  const applyFilters = (newPage = 1) => {
    const params = new URLSearchParams();
    if (selectedTable && selectedTable !== 'all') params.set('table', selectedTable);
    if (selectedAction && selectedAction !== 'all') params.set('action', selectedAction);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (newPage > 1) params.set('page', String(newPage));

    const query = params.toString();
    startTransition(() => {
      router.push(query ? `${pathname}?${query}` : pathname);
    });
  };

  const handleReset = () => {
    setSelectedTable('all');
    setSelectedAction('all');
    const now = new Date();
    const toIso = now.toISOString().split('T')[0];
    const fromIso = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    setDateFrom(fromIso);
    setDateTo(toIso);

    startTransition(() => {
      router.push(pathname);
    });
  };

  const getActionBadgeClass = (action: string) => {
    switch (action.toUpperCase()) {
      case 'ADD':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800';
      case 'EDIT':
        return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800';
      case 'DELETE':
        return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800';
      case 'RESTORE':
        return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-400 dark:border-sky-800';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    }
  };

  const startIndex = (initialData.page - 1) * initialData.pageSize + 1;
  const endIndex = Math.min(initialData.page * initialData.pageSize, initialData.total);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-editorial text-2xl sm:text-3xl font-normal text-text tracking-tight">
              Audit Log
            </h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-medium bg-[#0284C7]/10 text-[#0284C7] dark:bg-[#0284C7]/20 border border-[#0284C7]/30">
              <ShieldCheck className="w-3 h-3" />
              Superadmin Only
            </span>
          </div>
          <p className="text-xs sm:text-sm text-text-muted mt-1">
            Recent additions, edits, archived deletions, restores, and account updates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-text-muted">
            Entries: <strong className="text-text">{initialData.total.toLocaleString()}</strong>
          </span>
        </div>
      </div>

      {/* Simplified Filter Toolbar */}
      <div className="bg-white dark:bg-surface-1 border border-border rounded-lg p-4 space-y-4 shadow-xs transition-colors duration-150">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Date From */}
          <div className="space-y-1">
            <label className="text-[11px] font-mono text-text-muted uppercase tracking-wider flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              From
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full text-xs font-mono bg-bg border border-border rounded px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary text-text"
            />
          </div>

          {/* Date To */}
          <div className="space-y-1">
            <label className="text-[11px] font-mono text-text-muted uppercase tracking-wider flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              To
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full text-xs font-mono bg-bg border border-border rounded px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary text-text"
            />
          </div>

          {/* Section Select */}
          <div className="space-y-1">
            <label className="text-[11px] font-mono text-text-muted uppercase tracking-wider flex items-center gap-1">
              <Database className="w-3 h-3" />
              Section
            </label>
            <select
              value={selectedTable}
              onChange={(e) => setSelectedTable(e.target.value)}
              className="w-full text-xs bg-bg border border-border rounded px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary text-text"
            >
              <option value="all">All Sections</option>
              {VALID_AUDIT_TABLES.map((t) => (
                <option key={t} value={t}>
                  {formatAuditEntityLabel(t)}
                </option>
              ))}
            </select>
          </div>

          {/* Action Select */}
          <div className="space-y-1">
            <label className="text-[11px] font-mono text-text-muted uppercase tracking-wider flex items-center gap-1">
              <Filter className="w-3 h-3" />
              Action
            </label>
            <select
              value={selectedAction}
              onChange={(e) => setSelectedAction(e.target.value)}
              className="w-full text-xs font-mono bg-bg border border-border rounded px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-primary text-text"
            >
              <option value="all">All Actions</option>
              {VALID_AUDIT_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-border/60">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text px-2 py-1 rounded transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>

          <button
            type="button"
            onClick={() => applyFilters(1)}
            disabled={isPending}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded text-xs font-medium bg-[#041a24] hover:bg-[#1c313b] text-white dark:bg-primary-bg dark:hover:bg-[#EFE2C4] dark:active:bg-[#E4D3AE] dark:text-primary-fg border border-transparent dark:border-[#E6D5B3] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isPending ? 'Filtering...' : 'Apply Filters'}
          </button>
        </div>
      </div>

      {/* Main Audit Records Table */}
      <div className="bg-white dark:bg-surface-1 border border-border rounded-lg overflow-hidden shadow-xs transition-colors duration-150">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-[#FBF9F5] dark:bg-surface-2 text-[11px] font-mono text-text-muted uppercase tracking-wider">
                <th className="py-3 px-4">Date &amp; Time</th>
                <th className="py-3 px-4">Section</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">By</th>
                <th className="py-3 px-4">Summary</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs">
              {initialData.records.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-text-muted">
                    <Database className="w-8 h-8 mx-auto mb-2 opacity-30" />
                    <p className="font-mono text-xs">No activity found for the selected filters.</p>
                  </td>
                </tr>
              ) : (
                initialData.records.map((r) => (
                  <tr
                    key={r.auditId}
                    className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-text-muted whitespace-nowrap">
                      {formatAuditTimestamp(r.actionAt) || r.actionAt}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-medium">
                        {formatAuditEntityLabel(r.tableName)}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-medium border ${getActionBadgeClass(
                          r.action
                        )}`}
                      >
                        {r.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-text-muted whitespace-nowrap">
                      {r.actionBy}
                    </td>
                    <td className="py-3 px-4 text-text-muted max-w-[320px] truncate">
                      {formatAuditSummary(r.newValues, r.oldValues, r.recordKey)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setInspectedRecord(r)}
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-[#0284C7] hover:underline cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Changes
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {initialData.total > 0 && (
          <div className="p-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-mono text-text-muted">
            <div>
              Showing <strong>{startIndex}</strong> to <strong>{endIndex}</strong> of{' '}
              <strong>{initialData.total}</strong> entries
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyFilters(initialData.page - 1)}
                disabled={initialData.page <= 1 || isPending}
                className="px-2.5 py-1.5 rounded border border-border bg-bg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>

              <span className="px-3 py-1 font-mono">
                Page {initialData.page} of {initialData.totalPages}
              </span>

              <button
                type="button"
                onClick={() => applyFilters(initialData.page + 1)}
                disabled={initialData.page >= initialData.totalPages || isPending}
                className="px-2.5 py-1.5 rounded border border-border bg-bg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Changes Inspector Modal */}
      {inspectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs font-sans">
          <div className="w-full max-w-3xl rounded-xl border border-border bg-white dark:bg-surface-1 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between shrink-0 bg-slate-50 dark:bg-surface-2">
              <div>
                <h3 className="font-editorial text-lg text-text">
                  Change Details
                </h3>
                <p className="text-xs font-mono text-text-muted mt-0.5">
                  {formatAuditEntityLabel(inspectedRecord.tableName)} &bull; {inspectedRecord.action} &bull;{' '}
                  {inspectedRecord.actionBy} &bull;{' '}
                  {formatAuditTimestamp(inspectedRecord.actionAt) || inspectedRecord.actionAt}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedRecord(null)}
                aria-label="Close change details"
                className="p-1 rounded text-text-muted hover:text-text hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
              {/* Side-by-side Before vs After comparison */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-mono font-medium text-rose-600 dark:text-rose-400">
                    Before
                  </div>
                  <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-[300px]">
                    {inspectedRecord.oldValues
                      ? JSON.stringify(inspectedRecord.oldValues, null, 2)
                      : 'None (New entry)'}
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-mono font-medium text-emerald-600 dark:text-emerald-400">
                    After
                  </div>
                  <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-[300px]">
                    {inspectedRecord.newValues
                      ? JSON.stringify(inspectedRecord.newValues, null, 2)
                      : 'None (Removed)'}
                  </pre>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-border flex justify-end bg-slate-50 dark:bg-surface-2">
              <button
                type="button"
                onClick={() => setInspectedRecord(null)}
                className="px-4 py-1.5 rounded text-xs font-medium border border-border bg-bg hover:bg-slate-100 dark:hover:bg-slate-800 text-text transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
