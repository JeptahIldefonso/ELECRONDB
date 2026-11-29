import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format numeric value to Philippine Peso (PHP) with 2 decimal places.
 */
export function formatPHP(value: number | null | undefined): string {
  if (value === null || value === undefined || isNaN(value)) {
    return '₱0.00';
  }
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}


/**
 * Normalize a DB date (JS Date object, ISO timestamp, YYYY-MM-DD, or Date.toString())
 * into a canonical YYYY-MM-DD string in Asia/Manila timezone.
 */
export function normalizeDbDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return '';
    return value.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  }
  const s = String(value).trim();
  if (!s || s === 'null') return '';
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  }
  return s;
}

/**
 * Format Date string (YYYY-MM-DD) or Date object to friendly format: "Oct 27, 2026"
 */
export function formatDate(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return '—';
  const normalized = normalizeDbDate(dateInput);
  if (!normalized) return '—';
  try {
    const [year, month, day] = normalized.split('-').map(Number);
    if (!year || !month || !day) return String(dateInput);

    const date = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return String(dateInput);
  }
}

/**
 * Formats raw payment terms code to display string.
 */
export function formatPayTerms(terms: string | null | undefined): string {
  if (!terms) return 'Net 30';
  return terms.trim();
}

export function formatTenure(days: number | null | undefined): string {
  if (days === null || days === undefined || days < 0) return '0 days';
  const years = Math.floor(days / 365);
  const remainingDays = days % 365;
  const months = Math.floor(remainingDays / 30);
  const leftoverDays = remainingDays % 30;

  if (years > 0) {
    return `${years} yr${years > 1 ? 's' : ''}${months > 0 ? `, ${months} mo${months > 1 ? 's' : ''}` : ''}`;
  }
  if (months > 0) {
    return `${months} mo${months > 1 ? 's' : ''}${leftoverDays > 0 ? `, ${leftoverDays} d` : ''}`;
  }
  return `${days} day${days !== 1 ? 's' : ''}`;
}
