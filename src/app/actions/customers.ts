'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getHopeDb, sanitizeDbError, isDatabaseReadOnly, type HopeDatabase } from '@/lib/hope-db';
import { getCurrentUser, checkUserPermission } from './auth';
import { canAccess, hasRight } from '@/lib/permissions';
import { getCustomerDetailData, type CustomerDetailData } from '@/lib/data/customers';
import {
  computeSaleBalance,
  formatOrNumber,
  validatePaymentSubmission,
} from '@/lib/payment-balance';

function getSqliteDb(): HopeDatabase {
  return getHopeDb();
}

function getStampString(action: 'CREATED' | 'EDITED' | 'DELETED' | 'RESTORED', byUser = 'system'): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Manila' });
  return `${action} ${byUser} ${dateStr} ${timeStr}`;
}

// ========================================================================
// SCHEMAS (Section 8, Section 9)
// ========================================================================

const addCustomerSchema = z.object({
  custNo: z.string().trim().min(1, 'Customer number is required.').max(5, 'Customer number cannot exceed 5 characters.'),
  custName: z.string().trim().min(1, 'Customer name is required (R-03).').max(20, 'Customer name cannot exceed 20 characters (Schema limit).'),
  address: z.string().trim().min(1, 'Customer address is required (R-03).').max(50, 'Address cannot exceed 50 characters (Schema limit).'),
  payTerms: z.enum(['COD', '30D', '45D'], {
    errorMap: () => ({ message: 'Choose an existing payment term: COD, 30D (Net 30) or 45D (Net 45) (R-04).' }),
  }),
});

const updateCustomerSchema = z.object({
  custNo: z.string().trim().min(1, 'Customer number is required.').max(5),
  custName: z.string().trim().min(1, 'Customer name is required (R-03).').max(20, 'Customer name cannot exceed 20 characters (Schema limit).'),
  address: z.string().trim().min(1, 'Customer address is required (R-03).').max(50, 'Address cannot exceed 50 characters (Schema limit).'),
  payTerms: z.enum(['COD', '30D', '45D'], {
    errorMap: () => ({ message: 'Choose an existing payment term: COD, 30D (Net 30) or 45D (Net 45) (R-04).' }),
  }),
});

const recordPaymentSchema = z.object({
  orNo: z.union([
    z.string().min(1, 'OR number is required (R-08).'),
    z.number().int().positive('OR number must be a positive integer (R-08).'),
  ]),
  payDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid payment date in YYYY-MM-DD format is required.'),
  amount: z
    .number()
    .positive('Payment amount must be greater than zero (R-07).')
    .refine((val) => Number(val.toFixed(2)) === val, {
      message: 'Payment amount cannot have more than 2 decimal places (R-07).',
    }),
  transNo: z.union([
    z.string().min(1, 'Sales transaction number is required (R-05).'),
    z.number().int().positive('Sales transaction number is required (R-05).'),
  ]),
  custNo: z.union([
    z.string().min(1, 'Customer number is required.'),
    z.number().int().positive('Customer number is required.'),
  ]),
});

export type AddCustomerInput = {
  custNo: string | number;
  custName: string;
  address: string;
  payTerms: 'COD' | '30D' | '45D';
};
export type UpdateCustomerInput = {
  custNo: string | number;
  custName: string;
  address: string;
  payTerms: 'COD' | '30D' | '45D';
};
export type RecordPaymentInput = {
  orNo: string | number;
  payDate: string;
  amount: number;
  transNo: string | number;
  custNo: string | number;
};

// ========================================================================
// ACTIONS
// ========================================================================

/**
 * Add a new customer (Admin & Sales only)
 */
export async function addCustomerAction(input: AddCustomerInput) {
  try {
    if (isDatabaseReadOnly()) {
      return { error: 'This deployed environment is in read-only mode to protect canonical data. Writes are available in local development or with Turso configured.' };
    }

    const auth = await checkUserPermission('add_customer');
    if (!auth.authorized) {
      return { error: auth.error || 'Access denied: Missing right add_customer.' };
    }
    const user = auth.user;
    const userName = user?.fullName || user?.email?.split('@')[0] || 'staff';

    // Normalize custNo string (e.g. 83 -> C0083, c0083 -> C0083)
    let rawCustNo = String(input.custNo).trim().toUpperCase();
    if (/^\d+$/.test(rawCustNo)) {
      rawCustNo = `C${rawCustNo.padStart(4, '0')}`;
    }

    const validated = addCustomerSchema.parse({
      ...input,
      custNo: rawCustNo,
    });

    const db = getSqliteDb();

    // R-02: Check unique custNo
    const existing = await db.get('SELECT 1 FROM CUSTOMER WHERE custNo = ?', [validated.custNo]);
    if (existing) {
      return { error: `Customer number ${validated.custNo} is already in use (R-02).` };
    }

    const stampStr = getStampString('CREATED', userName);

    await db.withActor(userName, async (tx) => {
      await tx.run(`
        INSERT INTO CUSTOMER (custNo, custName, address, payterm, is_deleted, stamp)
        VALUES (?, ?, ?, ?, false, ?)
      `, [validated.custNo, validated.custName, validated.address, validated.payTerms, stampStr]);

      try {
        await tx.run(`
          INSERT INTO audit_log (table_name, action, record_key, new_values, action_by)
          VALUES ('CUSTOMER', 'ADD', ?, ?, ?)
        `, [
          validated.custNo,
          JSON.stringify({ custName: validated.custName, address: validated.address, payterm: validated.payTerms }),
          userName
        ]);
      } catch {
        // Non-blocking if audit_log table does not exist
      }
    });

    revalidatePath('/customers');
    return { success: true, custNo: validated.custNo };
  } catch (err: any) {
    return { error: sanitizeDbError(err, 'Failed to add customer.') };
  }
}

/**
 * Edit an existing customer (Admin & Sales only, custNo is immutable)
 */
export async function updateCustomerAction(input: UpdateCustomerInput) {
  try {
    if (isDatabaseReadOnly()) {
      return { error: 'This deployed environment is in read-only mode to protect canonical data. Writes are available in local development or with Turso configured.' };
    }

    const auth = await checkUserPermission('edit_customer');
    if (!auth.authorized) {
      return { error: auth.error || 'Access denied: Missing right edit_customer.' };
    }
    const user = auth.user;
    const userName = user?.fullName || user?.email?.split('@')[0] || 'staff';

    let rawCustNo = String(input.custNo).trim().toUpperCase();
    if (/^\d+$/.test(rawCustNo)) {
      rawCustNo = `C${rawCustNo.padStart(4, '0')}`;
    }

    const validated = updateCustomerSchema.parse({
      ...input,
      custNo: rawCustNo,
    });

    const db = getSqliteDb();

    const existing = await db.get<any>('SELECT custName, address, payterm FROM CUSTOMER WHERE custNo = ?', [validated.custNo]);
    if (!existing) {
      return { error: `Customer #${validated.custNo} was not found.` };
    }

    const stampStr = getStampString('EDITED', userName);

    await db.withActor(userName, async (tx) => {
      await tx.run(`
        UPDATE CUSTOMER 
        SET custName = ?, address = ?, payterm = ?, stamp = ?
        WHERE custNo = ?
      `, [validated.custName, validated.address, validated.payTerms, stampStr, validated.custNo]);

      try {
        await tx.run(`
          INSERT INTO audit_log (table_name, action, record_key, old_values, new_values, action_by)
          VALUES ('CUSTOMER', 'EDIT', ?, ?, ?, ?)
        `, [
          validated.custNo,
          JSON.stringify(existing),
          JSON.stringify({ custName: validated.custName, address: validated.address, payterm: validated.payTerms }),
          userName
        ]);
      } catch {
        // Non-blocking
      }
    });

    revalidatePath('/customers');
    return { success: true };
  } catch (err: any) {
    return { error: sanitizeDbError(err, 'Failed to update customer.') };
  }
}

/**
 * Soft delete a customer (Admin & Sales only).
 * Sets is_deleted = 1 and records audit stamp.
 */
export async function deleteCustomerAction(custNo: string) {
  try {
    if (isDatabaseReadOnly()) {
      return { error: 'This deployed environment is in read-only mode to protect canonical data. Writes are available in local development or with Turso configured.' };
    }

    const auth = await checkUserPermission('delete_customer');
    if (!auth.authorized) {
      return { error: auth.error || 'Access denied: Missing right delete_customer.' };
    }
    const user = auth.user;
    const userName = user?.fullName || user?.email?.split('@')[0] || 'staff';
    const cleanCustNo = String(custNo).trim();

    const db = getSqliteDb();

    const existing = await db.get<any>('SELECT is_deleted FROM CUSTOMER WHERE custNo = ?', [cleanCustNo]);
    if (!existing) {
      return { error: `Customer #${cleanCustNo} was not found.` };
    }

    if (existing.is_deleted === 1 || existing.is_deleted === true) {
      return { error: `Customer #${cleanCustNo} is already marked inactive.` };
    }

    const stampStr = getStampString('DELETED', userName);

    await db.withActor(userName, async (tx) => {
      await tx.run(`
        UPDATE CUSTOMER 
        SET is_deleted = 1, stamp = ?
        WHERE custNo = ?
      `, [stampStr, cleanCustNo]);

      try {
        await tx.run(`
          INSERT INTO audit_log (table_name, action, record_key, action_by)
          VALUES ('CUSTOMER', 'DELETE', ?, ?)
        `, [cleanCustNo, userName]);
      } catch {
        // Non-blocking
      }
    });

    revalidatePath('/customers');
    return { success: true };
  } catch (err: any) {
    return { error: sanitizeDbError(err, 'Failed to soft-delete customer.') };
  }
}

/**
 * Restore an inactive customer (Admin & Sales only).
 * Sets is_deleted = 0 and records audit stamp.
 */
export async function restoreCustomerAction(custNo: string) {
  try {
    if (isDatabaseReadOnly()) {
      return { error: 'This deployed environment is in read-only mode to protect canonical data. Writes are available in local development or with Turso configured.' };
    }

    const user = await getCurrentUser();
    const role = (user?.role || '').toLowerCase();
    if (role !== 'admin' && role !== 'superadmin') {
      return { error: 'Access denied: Only administrators can restore soft-deleted records.' };
    }

    const userName = user?.fullName || user?.email?.split('@')[0] || role;
    const cleanCustNo = String(custNo).trim();

    const db = getSqliteDb();

    const existing = await db.get<any>('SELECT is_deleted FROM CUSTOMER WHERE custNo = ?', [cleanCustNo]);
    if (!existing) {
      return { error: `Customer #${cleanCustNo} was not found.` };
    }

    if (!existing.is_deleted) {
      return { error: `Customer #${cleanCustNo} is already active.` };
    }

    const stampStr = getStampString('RESTORED', userName);

    await db.withActor(userName, async (tx) => {
      await tx.run(`
        UPDATE CUSTOMER 
        SET is_deleted = 0, stamp = ?
        WHERE custNo = ?
      `, [stampStr, cleanCustNo]);

      try {
        await tx.run(`
          INSERT INTO audit_log (table_name, action, record_key, action_by)
          VALUES ('CUSTOMER', 'RESTORE', ?, ?)
        `, [cleanCustNo, userName]);
      } catch {
        // Non-blocking
      }
    });

    revalidatePath('/customers');
    return { success: true };
  } catch (err: any) {
    return { error: sanitizeDbError(err, 'Failed to restore customer.') };
  }
}

/**
 * Load detailed payment history, billed totals, and open balance for a customer drawer.
 */
export async function getCustomerDetailAction(
  custNo: string
): Promise<{ success: boolean; data?: CustomerDetailData; error?: string }> {
  try {
    const user = await getCurrentUser();
    if (!user || !canAccess(user.role, 'customer', user.rights || [])) {
      return { success: false, error: 'Access denied.' };
    }
    const detail = await getCustomerDetailData(custNo);
    if (!detail) {
      return { success: false, error: `Customer ${custNo} not found.` };
    }
    return { success: true, data: detail };
  } catch (err: any) {
    return { success: false, error: sanitizeDbError(err, 'Failed to load customer payment ledger.') };
  }
}

/**
 * Record payment against a sales transaction with balance & date integrity enforcement (S4-DEV-03).
 */
export async function recordCustomerPaymentAction(input: RecordPaymentInput) {
  try {
    if (isDatabaseReadOnly()) {
      return { error: 'This deployed environment is in read-only mode to protect canonical data. Writes are available in local development or with Turso configured.' };
    }

    const user = await getCurrentUser();
    if (!user) {
      return { error: 'Unauthorized: Please sign in first.' };
    }
    const role = (user.role || '').toLowerCase();
    const canRecord =
      ['admin', 'superadmin', 'cashier'].includes(role) ||
      hasRight(user.role, user.rights || [], 'add_sale') ||
      hasRight(user.role, user.rights || [], 'edit_sale');
    if (!canRecord) {
      return { error: 'Unauthorized: Insufficient permissions to record payments.' };
    }

    const actorName = user.fullName || user.email?.split('@')[0] || role;
    const validated = recordPaymentSchema.parse(input);
    const db = getSqliteDb();

    const formattedOrNo = formatOrNumber(validated.orNo);
    if (!formattedOrNo || formattedOrNo.length > 8) {
      return { error: 'OR number must be 1 to 8 characters (e.g. OR000166) (R-08).' };
    }

    const rawTrans = String(validated.transNo).trim().toUpperCase();
    const formattedTransNo = rawTrans.startsWith('TR')
      ? `TR${rawTrans.slice(2).padStart(6, '0')}`
      : `TR${rawTrans.padStart(6, '0')}`;

    const existingOr = await db.get(
      'SELECT 1 FROM PAYMENT WHERE UPPER(ORNo) = ? OR UPPER(ORNo) = ?',
      [formattedOrNo, String(validated.orNo).trim().toUpperCase()]
    );
    if (existingOr) {
      return { error: `That OR number (${formattedOrNo}) is already recorded (R-08).` };
    }

    const sale = await db.get<any>(
      'SELECT transNo, salesDate, custNo, is_deleted FROM SALES WHERE UPPER(transNo) = ? OR UPPER(transNo) = ?',
      [formattedTransNo, rawTrans]
    );
    if (!sale) {
      return { error: `Transaction #${formattedTransNo} does not exist in Sales records (R-05).` };
    }

    const canonicalTransNo = String(sale.transNo ?? sale.transno ?? formattedTransNo);
    const reqCust = String(validated.custNo || '').trim().toUpperCase();
    const saleCust = String(sale.custNo ?? sale.custno ?? '').trim().toUpperCase();
    if (reqCust && saleCust && reqCust !== saleCust) {
      return { error: `Transaction #${canonicalTransNo} does not belong to Customer #${reqCust}.` };
    }

    const [totalRow, paidRows] = await Promise.all([
      db.get<any>(
        `
        SELECT COALESCE(SUM(
          sd.quantity * COALESCE((
            SELECT ph.unitPrice
            FROM PRICEHIST ph
            WHERE ph.prodCode = sd.prodCode
              AND ph.effDate <= ?
              AND ph.is_deleted = 0
            ORDER BY ph.effDate DESC
            LIMIT 1
          ), 0)
        ), 0) AS saleTotal
        FROM SALESDETAIL sd
        WHERE sd.transNo = ? AND sd.is_deleted = 0
        `,
        [
          sale.salesDate instanceof Date
            ? sale.salesDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
            : String(sale.salesDate || '').slice(0, 10),
          canonicalTransNo,
        ]
      ),
      db.query<any>(
        'SELECT amount, is_deleted FROM PAYMENT WHERE transNo = ?',
        [canonicalTransNo]
      ),
    ]);

    const balanceInfo = computeSaleBalance(
      Number(totalRow?.saleTotal ?? totalRow?.saletotal ?? 0),
      paidRows.map((p: any) => ({
        amount: Number(p.amount || 0),
        isDeleted: Boolean(p.is_deleted === 1 || p.is_deleted === true),
      }))
    );

    const todayManila = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
    const saleDateStr =
      sale.salesDate instanceof Date
        ? sale.salesDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' })
        : String(sale.salesDate || '').slice(0, 10);

    const check = validatePaymentSubmission({
      amount: validated.amount,
      payDate: validated.payDate,
      salesDate: saleDateStr,
      todayManila,
      remainingBalance: balanceInfo.remainingBalance,
      saleIsDeleted: Boolean(sale.is_deleted === 1 || sale.is_deleted === true),
    });

    if (!check.valid) {
      return { error: check.error || 'Invalid payment submission.' };
    }

    const stampStr = getStampString('CREATED', actorName);
    await db.withActor(actorName, async (tx) => {
      await tx.run(
        `
        INSERT INTO PAYMENT (ORNo, payDate, amount, transNo, is_deleted, stamp)
        VALUES (?, ?, ?, ?, false, ?)
        `,
        [formattedOrNo, validated.payDate, validated.amount, canonicalTransNo, stampStr]
      );

      try {
        await tx.run(
          `
          INSERT INTO audit_log (table_name, action, record_key, new_values, action_by)
          VALUES ('PAYMENT', 'ADD', ?, ?, ?)
          `,
          [
            formattedOrNo,
            JSON.stringify({
              ORNo: formattedOrNo,
              payDate: validated.payDate,
              amount: validated.amount,
              transNo: canonicalTransNo,
            }),
            actorName,
          ]
        );
      } catch {
        // Non-blocking
      }
    });

    revalidatePath('/customers');
    revalidatePath('/sales');
    revalidatePath(`/sales/${canonicalTransNo}`);
    revalidatePath(`/receipts/${formattedOrNo}`);
    revalidatePath('/');
    return { success: true, orNo: formattedOrNo };
  } catch (err: any) {
    return { error: sanitizeDbError(err, 'Failed to record payment.') };
  }
}
