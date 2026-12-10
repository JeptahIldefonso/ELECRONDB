import { createClient } from '@/lib/supabase/server';
import { getHopeDb } from '@/lib/hope-db';
import { toAuditJsonString } from '@/lib/audit-types';
import { computeSaleBalance, roundCurrency, suggestNextOrNo } from '@/lib/payment-balance';

export interface CustomerItem {
  custNo: string;
  custName: string;
  address: string;
  payterm: 'COD' | '30D' | '45D' | string;
  payTerms: string;
  isDeleted: boolean;
  status: 'Active' | 'Inactive';
  stamp: string | null;
}

export interface CustomerMetrics {
  totalCustomers: number;
  activeCount: number;
  inactiveCount: number;
  termCounts: Record<string, number>;
  nextSuggestedCustNo: string;
}

export interface CustomerAuditLogItem {
  auditId: number;
  action: 'ADD' | 'EDIT' | 'DELETE' | 'RESTORE';
  recordKey: string;
  oldValues: string | null;
  newValues: string | null;
  actionBy: string;
  actionAt: string;
}

// Backwards compatibility interfaces if referenced
export type CustomerOverviewItem = CustomerItem;

export interface CustomerDetailData {
  customer: {
    custNo: string | number;
    custName: string;
    address: string;
    payTerms: string;
  };
  summary: {
    ordersPlaced: number;
    totalBilled?: number;
    totalPaid: number;
    totalBalance?: number;
    paymentCount: number;
    unpaidOrders: number;
    lastPaymentDate: string | null;
    lastPaymentOrNo: string | number | null;
    customerSince: string | null;
  };
  paymentHistory: {
    orNo: string | number;
    payDate: string;
    amount: number;
    transNo: string | number;
  }[];
  eligibleTransactions: {
    transNo: string | number;
    salesDate: string;
    saleTotal?: number;
    paidAmount?: number;
    remainingBalance?: number;
  }[];
  nextSuggestedOrNo?: string;
}

export interface PaymentLedgerItem {

  orNo: string | number;
  payDate: string;
  amount: number;
  transNo: string | number;
  custNo: string | number | null;
  custName: string | null;
  salesDate: string | null;
  isUnlinked: boolean;
}
export interface CustomerSummaryMetrics {
  totalCustomers: number;
  totalTermsCount: number;
  totalPayments: number;
  totalCollected: number;
  unpaidOrdersCount: number;
  termCounts: Record<string, number>;
}
export interface CustomerSalesSummaryItem {
  transNo: string | number;
  custNo: string | number;
  salesDate: string;
}

function getSqliteDb() {
  return getHopeDb();
}

function isSupabaseLive(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('your-project') &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY.includes('your-anon')
  );
}

/**
 * Fetch Customer management list, metrics, and audit log.
 * Purely bound to CUSTOMER table (No PAYMENT table joins).
 */
export async function getCustomersPageData(): Promise<{
  customers: CustomerItem[];
  metrics: CustomerMetrics;
  recentAudits: CustomerAuditLogItem[];
}> {
  const db = getHopeDb();

  const rows = await db.query(`
    SELECT custNo, custName, address, payterm, is_deleted, stamp 
    FROM CUSTOMER 
    ORDER BY custNo ASC
  `);

  const customers: CustomerItem[] = rows.map((r: any) => {
    const isDeleted = Boolean(r.is_deleted === 1 || r.is_deleted === true || r.is_deleted === '1');
    const custNo = r.custNo ?? r.custno ?? '';
    const custName = r.custName ?? r.custname ?? '';
    const address = r.address ?? '';
    const payterm = r.payterm ?? 'COD';
    return {
      custNo: String(custNo),
      custName: String(custName),
      address: String(address),
      payterm: String(payterm),
      payTerms: String(payterm),
      isDeleted,
      status: isDeleted ? 'Inactive' : 'Active',
      stamp: r.stamp ? String(r.stamp) : null,
    };
  });

  let maxNum = 0;
  for (const c of customers) {
    const match = c.custNo.match(/^C(\d+)$/i);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  const nextSuggestedCustNo = `C${String(maxNum > 0 ? maxNum + 1 : customers.length + 1).padStart(4, '0')}`;

  const activeCount = customers.filter((c) => !c.isDeleted).length;
  const inactiveCount = customers.filter((c) => c.isDeleted).length;

  const termCounts: Record<string, number> = { ALL: customers.length, COD: 0, '30D': 0, '45D': 0 };
  for (const c of customers) {
    const t = c.payterm || 'COD';
    termCounts[t] = (termCounts[t] || 0) + 1;
  }

  let recentAudits: CustomerAuditLogItem[] = [];
  try {
    const auditRows = await db.query(`
      SELECT audit_id, table_name, action, record_key, old_values, new_values, action_by, action_at
      FROM audit_log
      WHERE UPPER(table_name) IN ('CUSTOMER', 'PAYMENT')
      ORDER BY audit_id DESC
      LIMIT 30
    `);

    recentAudits = auditRows.map((r: any) => ({
      auditId: Number(r.audit_id ?? r.auditid ?? 0),
      action: (r.action || 'EDIT') as any,
      recordKey: String(r.record_key ?? r.recordkey ?? ''),
      oldValues: toAuditJsonString(r.old_values ?? r.oldvalues),
      newValues: toAuditJsonString(r.new_values ?? r.newvalues),
      actionBy: String(r.action_by ?? r.actionby ?? 'system'),
      actionAt: (r.action_at ?? r.actionat) ? String(r.action_at ?? r.actionat) : '',
    }));
  } catch {}

  return {
    customers,
    metrics: {
      totalCustomers: customers.length,
      activeCount,
      inactiveCount,
      termCounts,
      nextSuggestedCustNo,
    },
    recentAudits,
  };
}

function toIsoDate(val: any): string {
  if (!val) return '';
  if (val instanceof Date) return val.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  return String(val).trim().slice(0, 10);
}

/**
 * Loads customer master info, itemized active PAYMENT ledger, billed vs paid totals,
 * and unpaid eligible SALES transactions for balance view and payment recording.
 */
export async function getCustomerDetailData(custNo: string): Promise<CustomerDetailData | null> {
  const cleanCustNo = String(custNo || '').trim().toUpperCase();
  if (!cleanCustNo) return null;

  const db = getHopeDb();
  const cust = await db.get<any>(
    `SELECT custNo, custName, address, payterm, is_deleted FROM CUSTOMER WHERE UPPER(custNo) = ?`,
    [cleanCustNo]
  );
  if (!cust) return null;

  const canonicalCustNo = String(cust.custNo ?? cust.custno ?? cleanCustNo);

  const [salesRows, paymentRows, allOrRows] = await Promise.all([
    db.query<any>(
      `
      SELECT 
        s.transNo,
        s.salesDate,
        (
          SELECT COALESCE(SUM(
            sd.quantity * COALESCE((
              SELECT ph.unitPrice
              FROM PRICEHIST ph
              WHERE ph.prodCode = sd.prodCode
                AND ph.effDate <= s.salesDate
                AND ph.is_deleted = 0
              ORDER BY ph.effDate DESC
              LIMIT 1
            ), 0)
          ), 0)
          FROM SALESDETAIL sd
          WHERE sd.transNo = s.transNo AND sd.is_deleted = 0
        ) AS saleTotal
      FROM SALES s
      WHERE s.custNo = ? AND s.is_deleted = 0
      ORDER BY s.salesDate DESC, s.transNo DESC
      `,
      [canonicalCustNo]
    ),
    db.query<any>(
      `
      SELECT p.ORNo, p.payDate, p.amount, p.transNo
      FROM PAYMENT p
      JOIN SALES s ON s.transNo = p.transNo
      WHERE s.custNo = ? AND p.is_deleted = 0 AND s.is_deleted = 0
      ORDER BY p.payDate DESC, p.ORNo DESC
      `,
      [canonicalCustNo]
    ),
    db.query<any>('SELECT ORNo FROM PAYMENT ORDER BY ORNo DESC LIMIT 50'),
  ]);

  const paidByTrans = new Map<string, number>();
  const paymentHistory = paymentRows.map((r: any) => {
    const transKey = String(r.transNo ?? r.transno ?? '');
    const amt = Number(r.amount || 0);
    paidByTrans.set(transKey, roundCurrency((paidByTrans.get(transKey) || 0) + amt));
    return {
      orNo: String(r.ORNo ?? r.orno ?? ''),
      payDate: toIsoDate(r.payDate ?? r.paydate),
      amount: amt,
      transNo: transKey,
    };
  });

  let totalBilled = 0;
  let totalPaid = 0;
  let unpaidOrders = 0;
  let earliestSaleDate: string | null = null;
  const eligibleTransactions: CustomerDetailData['eligibleTransactions'] = [];

  for (const s of salesRows) {
    const tNo = String(s.transNo ?? s.transno ?? '');
    const sDate = toIsoDate(s.salesDate ?? s.salesdate);
    const saleTotal = Number(s.saleTotal ?? s.saletotal ?? 0);
    const paidForSale = paidByTrans.get(tNo) || 0;
    const bal = computeSaleBalance(saleTotal, [{ amount: paidForSale }]);

    totalBilled = roundCurrency(totalBilled + bal.saleTotal);
    totalPaid = roundCurrency(totalPaid + bal.totalPaid);
    if (!bal.isPaidInFull && bal.saleTotal > 0) {
      unpaidOrders += 1;
      eligibleTransactions.push({
        transNo: tNo,
        salesDate: sDate,
        saleTotal: bal.saleTotal,
        paidAmount: bal.totalPaid,
        remainingBalance: bal.remainingBalance,
      });
    }
    if (sDate && (!earliestSaleDate || sDate < earliestSaleDate)) {
      earliestSaleDate = sDate;
    }
  }

  const allOrPaid = roundCurrency(paymentHistory.reduce((acc, p) => acc + p.amount, 0));
  const totalBalance = roundCurrency(Math.max(0, totalBilled - allOrPaid));

  return {
    customer: {
      custNo: canonicalCustNo,
      custName: String(cust.custName ?? cust.custname ?? ''),
      address: String(cust.address ?? ''),
      payTerms: String(cust.payterm ?? 'COD'),
    },
    summary: {
      ordersPlaced: salesRows.length,
      totalBilled,
      totalPaid: allOrPaid,
      totalBalance,
      paymentCount: paymentHistory.length,
      unpaidOrders,
      lastPaymentDate: paymentHistory[0]?.payDate || null,
      lastPaymentOrNo: paymentHistory[0]?.orNo || null,
      customerSince: earliestSaleDate,
    },
    paymentHistory,
    eligibleTransactions,
    nextSuggestedOrNo: suggestNextOrNo(allOrRows.map((r: any) => String(r.ORNo ?? r.orno ?? ''))),
  };
}


