// src/lib/audit-types.ts
/**
 * Shared types, constants, and pure formatters for the Audit Log module.
 * Safe for use in both Server Components and Client Components.
 */

export const VALID_AUDIT_TABLES = [
  'CUSTOMER',
  'PRODUCT',
  'PRICEHIST',
  'EMPLOYEE',
  'JOB',
  'DEPARTMENT',
  'JOBHISTORY',
  'SALES',
  'SALESDETAIL',
  'PAYMENT',
  'app_users',
] as const;

export type ValidAuditTable = typeof VALID_AUDIT_TABLES[number];

export const VALID_AUDIT_ACTIONS = ['ADD', 'EDIT', 'DELETE', 'RESTORE'] as const;
export type ValidAuditAction = typeof VALID_AUDIT_ACTIONS[number];

export interface RightsDiffResult {
  hasChanged: boolean;
  added: string[];
  removed: string[];
  oldSorted: string[];
  newSorted: string[];
}

export interface AuditLogRecord {
  auditId: string;
  tableName: string;
  action: string;
  recordKey: string;
  oldValues: Record<string, any> | null;
  newValues: Record<string, any> | null;
  actionBy: string;
  actionAt: string;
}

export interface AuditQueryResult {
  records: AuditLogRecord[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface RawAuditFilterParams {
  table?: string | null;
  action?: string | null;
  actor?: string | null;
  recordKey?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  page?: string | number | null;
  pageSize?: string | number | null;
}

export interface ValidatedAuditFilters {
  table?: string;
  action?: string;
  actor?: string;
  recordKey?: string;
  dateFrom: Date;
  dateTo: Date;
  page: number;
  pageSize: number;
}

/**
 * Formats an ISO or Date string into Asia/Manila local time.
 */
export function formatAuditTimestamp(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(d);
}

const AUDIT_ENTITY_LABELS: Record<string, string> = {
  SALES: 'Order',
  SALESDETAIL: 'Line Item',
  CUSTOMER: 'Customer',
  PRODUCT: 'Product',
  PRICEHIST: 'Price',
  EMPLOYEE: 'Employee',
  JOB: 'Job',
  DEPARTMENT: 'Department',
  JOBHISTORY: 'Job History',
  PAYMENT: 'Payment',
  app_users: 'Account',
};

const AUDIT_HIDDEN_KEYS = new Set([
  'is_deleted',
  'isDeleted',
  'stamp',
  'created_at',
  'updated_at',
]);

/**
 * Safely normalizes database JSON/JSONB values (PG objects or SQLite strings) into JSON strings.
 */
export function toAuditJsonString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') return val;
  try {
    return JSON.stringify(val);
  } catch {
    return null;
  }
}

/**
 * Maps database table names to short user-friendly entity labels.
 */
export function formatAuditEntityLabel(tableName: string | null | undefined): string {
  if (!tableName) return 'Record';
  const trimmed = tableName.trim();
  return AUDIT_ENTITY_LABELS[trimmed] || AUDIT_ENTITY_LABELS[trimmed.toUpperCase()] || trimmed;
}

/**
 * Converts serialized audit JSON payloads into a compact, readable summary line.
 */
function formatAuditValue(val: unknown): string {
  if (Array.isArray(val)) {
    if (val.length === 0) return 'none';
    if (val.length <= 3 && val.every((v) => typeof v !== 'object' || v === null)) {
      return val.map((v) => String(v)).join(', ');
    }
    return `${val.length} items`;
  }
  if (val && typeof val === 'object') {
    const entries = Object.entries(val as Record<string, unknown>)
      .filter(([, inner]) => inner !== null && inner !== undefined && inner !== '')
      .slice(0, 3)
      .map(([k, inner]) => `${k}=${String(inner)}`);
    return entries.length > 0 ? entries.join(', ') : '{}';
  }
  return String(val);
}

export function formatAuditSummary(
  newValues: string | Record<string, unknown> | null | undefined,
  oldValues?: string | Record<string, unknown> | null | undefined,
  recordKey?: string | null
): string {
  const source = newValues || oldValues;
  if (!source) {
    const cleanKey = recordKey ? String(recordKey).trim() : '';
    return cleanKey ? cleanKey : '—';
  }

  let parsed: Record<string, unknown> | null = null;
  if (typeof source === 'string') {
    const trimmed = source.trim();
    if (!trimmed || trimmed === '[object Object]') {
      const cleanKey = recordKey ? String(recordKey).trim() : '';
      return cleanKey ? cleanKey : 'Updated record';
    }
    if (trimmed.startsWith('{')) {
      try {
        const candidate = JSON.parse(trimmed);
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          parsed = candidate as Record<string, unknown>;
        }
      } catch {
        return trimmed.length > 80 ? `${trimmed.slice(0, 77)}...` : trimmed;
      }
    } else {
      return trimmed.length > 80 ? `${trimmed.slice(0, 77)}...` : trimmed;
    }
  } else if (typeof source === 'object' && !Array.isArray(source)) {
    parsed = source;
  }

  if (!parsed) {
    const cleanKey = recordKey ? String(recordKey).trim() : '';
    return cleanKey ? cleanKey : '—';
  }

  const parts = Object.entries(parsed)
    .filter(([key, val]) => !AUDIT_HIDDEN_KEYS.has(key) && val !== null && val !== undefined && val !== '')
    .slice(0, 3)
    .map(([key, val]) => `${key}: ${formatAuditValue(val)}`);

  if (parts.length > 0) return parts.join(' · ');
  const cleanKey = recordKey ? String(recordKey).trim() : '';
  return cleanKey ? `Updated ${cleanKey}` : 'Updated record';
}
