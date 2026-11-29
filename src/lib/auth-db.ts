
export function mapUserAccountRow(u: any, rights: string[] = []): UserAccount {
  const firstName = u.firstName ?? u.firstname ?? '';
  const lastName = u.lastName ?? u.lastname ?? '';
  const rawFullName = u.fullName ?? u.fullname;
  const fullName = rawFullName && rawFullName.trim().length > 0
    ? rawFullName.trim()
    : `${firstName} ${lastName}`.trim() || u.email?.split('@')[0] || 'User';

  const userId = u.userId ?? u.userid ?? '';
  const email = u.email ?? '';
  const passwordHash = u.passwordHash ?? u.passwordhash ?? '';
  const role = u.role ?? 'User';
  const isBlocked = Boolean(u.isBlocked ?? u.isblocked);
  const status = u.status ?? 'Active';
  const stamp = u.stamp ?? '';
  const createdAt = u.createdAt ?? u.createdat ?? '';
  const mustChangePassword = Boolean(u.mustChangePassword ?? u.mustchangepassword);
  const sessionVersion = u.sessionVersion ?? u.sessionversion ?? 1;

  return {
    userId,
    firstName: firstName || 'User',
    lastName: lastName || 'User',
    fullName,
    email,
    passwordHash,
    role,
    isBlocked,
    status,
    stamp,
    createdAt,
    rights,
    mustChangePassword,
    sessionVersion,
  };
}

import bcrypt from 'bcryptjs';
import type { UserRole, UserAccount } from '@/lib/types';
import { CANONICAL_RIGHTS } from '@/lib/types';
import { getHopeDb, type HopeDatabase } from '@/lib/hope-db';
import { calculateRightsDiff, insertAuditLog } from '@/lib/audit';
import { validateEmpnoLink } from '@/lib/empno-validation';
import { validateUserManagementMutation } from '@/lib/user-safety';
import { isAppUserBlocked } from '@/lib/blocked-user';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

let tablesInitialized = false;

export function getStampString(action: 'CREATED' | 'EDITED' | 'DELETED' | 'RESTORED' | 'BLOCKED' | 'UNBLOCKED' | 'REGISTERED' | 'VERIFIED', byUser = 'system'): string {
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const timeStr = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Manila' });
  return `${action} ${byUser} ${dateStr} ${timeStr}`;
}

/**
 * Initializes USERS, RIGHTS, USERRIGHTS tables (Student Guide §2.4)
 * and provisions initial administrator credentials from environment variables.
 * 
 * Works identically across local SQLite (hope.work.db) and production Turso cloud libSQL.
 */
/**
 * Safely parses DEV_ADMIN_PASSWORD_HASH from environment variables.
 * Supports:
 * - base64:<string> or standard base64 (bypasses Next.js $ variable expansion in .env files)
 * - Raw bcrypt strings ($2a$, $2b$, $2y$)
 */
export function getAdminPasswordHash(): string | undefined {
  const raw = process.env.DEV_ADMIN_PASSWORD_HASH?.trim();
  if (!raw) return undefined;
  if (raw.startsWith('base64:')) {
    try {
      return Buffer.from(raw.slice(7), 'base64').toString('utf8').trim();
    } catch {
      return undefined;
    }
  }
  if (raw.startsWith('$2')) {
    return raw;
  }
  try {
    const decoded = Buffer.from(raw, 'base64').toString('utf8').trim();
    if (decoded.startsWith('$2')) {
      return decoded;
    }
  } catch {
    // Not base64
  }
  return raw;
}

export async function ensureAuthDb(): Promise<void> {
  if (tablesInitialized) return;
  const db = getHopeDb();

  try {
    if (db.engine === 'postgres') {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS USERS (
          userId TEXT PRIMARY KEY,
          firstName TEXT NOT NULL,
          lastName TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          passwordHash TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('Superadmin', 'Admin', 'User')),
          isBlocked INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
          stamp TEXT NOT NULL,
          createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          mustChangePassword INTEGER NOT NULL DEFAULT 0,
          sessionVersion INTEGER NOT NULL DEFAULT 1
        );
      `);

      await db.exec(`
        CREATE TABLE IF NOT EXISTS RIGHTS (
          rightCode TEXT PRIMARY KEY,
          module TEXT NOT NULL,
          description TEXT NOT NULL
        );
      `);

      await db.exec(`
        CREATE TABLE IF NOT EXISTS USERRIGHTS (
          userId TEXT NOT NULL REFERENCES USERS(userId) ON DELETE CASCADE,
          rightCode TEXT NOT NULL REFERENCES RIGHTS(rightCode) ON DELETE CASCADE,
          PRIMARY KEY (userId, rightCode)
        );
      `);

      await db.exec(`
        CREATE TABLE IF NOT EXISTS staff_accounts (
          id SERIAL PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          passwordHash TEXT NOT NULL,
          fullName TEXT NOT NULL,
          role TEXT NOT NULL,
          createdAt TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      try {
        await db.exec(`
          ALTER TABLE USERS ADD COLUMN IF NOT EXISTS mustChangePassword INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE USERS ADD COLUMN IF NOT EXISTS sessionVersion INTEGER NOT NULL DEFAULT 1;
        `);
      } catch (colErr: any) {
        console.warn('[auth-db] Postgres column check note:', colErr?.message);
      }
    } else {
      await db.exec(`
        CREATE TABLE IF NOT EXISTS USERS (
          userId TEXT PRIMARY KEY,
          firstName TEXT NOT NULL,
          lastName TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          passwordHash TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('Superadmin', 'Admin', 'User')),
          isBlocked INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
          stamp TEXT NOT NULL,
          createdAt TEXT NOT NULL DEFAULT (datetime('now')),
          mustChangePassword INTEGER NOT NULL DEFAULT 0,
          sessionVersion INTEGER NOT NULL DEFAULT 1
        );
      `);

      await db.exec(`
        CREATE TABLE IF NOT EXISTS RIGHTS (
          rightCode TEXT PRIMARY KEY,
          module TEXT NOT NULL,
          description TEXT NOT NULL
        );
      `);

      await db.exec(`
        CREATE TABLE IF NOT EXISTS USERRIGHTS (
          userId TEXT NOT NULL,
          rightCode TEXT NOT NULL,
          PRIMARY KEY (userId, rightCode),
          FOREIGN KEY (userId) REFERENCES USERS(userId) ON DELETE CASCADE,
          FOREIGN KEY (rightCode) REFERENCES RIGHTS(rightCode) ON DELETE CASCADE
        );
      `);

      await db.exec(`
        CREATE TABLE IF NOT EXISTS staff_accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          passwordHash TEXT NOT NULL,
          fullName TEXT NOT NULL,
          role TEXT NOT NULL,
          createdAt TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);

      try {
        const userColumns = await db.query<any>('PRAGMA table_info(USERS)');
        const colNames = userColumns.map((c: any) => c.name);
        if (!colNames.includes('mustChangePassword')) {
          await db.exec('ALTER TABLE USERS ADD COLUMN mustChangePassword INTEGER NOT NULL DEFAULT 0;');
        }
        if (!colNames.includes('sessionVersion')) {
          await db.exec('ALTER TABLE USERS ADD COLUMN sessionVersion INTEGER NOT NULL DEFAULT 1;');
        }
      } catch (migErr: any) {
        console.warn('[auth-db] Column migration note:', migErr?.message);
      }
    }

    // Populate RIGHTS table with the 36 canonical rights
    for (const r of CANONICAL_RIGHTS) {
      await db.run(`
        INSERT OR IGNORE INTO RIGHTS (rightCode, module, description)
        VALUES (?, ?, ?)
      `, [r.rightCode, r.module, r.label]);
    }

    // Provision canonical accounts:
    // 1. User: admin1@gmail.com / useradmin
    // 2. Admin: admin2@gmail.com / useradmin
    // 3. Superadmin: superadmin@hope.com / useradmin
    // 4. Developer Superadmin: ildefonsojeptahashleyr@gmail.com / usersuperadmin (or DEV_ADMIN_PASSWORD_HASH)
    const envAdminHash = getAdminPasswordHash();
    const devEmail = (process.env.DEV_ADMIN_EMAIL || 'ildefonsojeptahashleyr@gmail.com').toLowerCase().trim();

    const canonicalAccounts: Array<{
      userId: string;
      firstName: string;
      lastName: string;
      email: string;
      defaultPassword?: string;
      explicitHash?: string;
      role: 'Superadmin' | 'Admin' | 'User';
      rights: string[];
    }> = [
      {
        userId: 'usr-admin1',
        firstName: 'Admin',
        lastName: 'One',
        email: 'admin1@gmail.com',
        defaultPassword: 'useradmin',
        role: 'User',
        rights: [
          'add_customer', 'edit_customer',
          'add_product', 'edit_product', 'add_price', 'edit_price',
          'add_sale', 'edit_sale', 'view_sale_details', 'add_sale_detail', 'edit_sale_detail',
          'add_employee', 'edit_employee', 'view_job_history',
          'report_top_customers', 'report_product_master', 'report_top_products',
          'report_active_employees', 'report_all_employees', 'report_employee_job_history', 'report_top_sales'
        ],
      },
      {
        userId: 'usr-admin2',
        firstName: 'Admin',
        lastName: 'Two',
        email: 'admin2@gmail.com',
        defaultPassword: 'useradmin',
        role: 'Admin',
        rights: CANONICAL_RIGHTS.map((r) => r.rightCode),
      },
      {
        userId: 'usr-superadmin',
        firstName: 'Hope',
        lastName: 'Superadmin',
        email: 'superadmin@hope.com',
        defaultPassword: 'useradmin',
        role: 'Superadmin',
        rights: CANONICAL_RIGHTS.map((r) => r.rightCode),
      },
      {
        userId: 'usr-dev-jeptah',
        firstName: 'Jeptah Ashley',
        lastName: 'Ildefonso',
        email: devEmail,
        defaultPassword: 'usersuperadmin',
        explicitHash: envAdminHash,
        role: 'Superadmin',
        rights: CANONICAL_RIGHTS.map((r) => r.rightCode),
      },
      {
        userId: 'usr-user1',
        firstName: 'Standard',
        lastName: 'User',
        email: 'user1@gmail.com',
        defaultPassword: 'useruser',
        role: 'User',
        rights: [
          'add_customer', 'edit_customer',
          'add_product', 'edit_product',
          'add_sale', 'view_sale_details',
          'report_top_customers', 'report_product_master', 'report_top_products', 'report_top_sales'
        ],
      },
    ];

    // Supabase Email Auth is active: Skip seeding unverified legacy accounts into USERS table
    const shouldSeedLegacy = process.env.SEED_LEGACY_USERS === 'true';
    if (shouldSeedLegacy) {
      for (const acc of canonicalAccounts) {
        const existing = await db.get<any>(
          'SELECT userId, passwordHash FROM USERS WHERE LOWER(email) = ?',
          [acc.email.toLowerCase()]
        );
        const activeUserId = existing?.userId || existing?.userid || acc.userId;
        const existingHash = existing?.passwordHash || existing?.passwordhash;

        if (!existing) {
          const hashToUse = acc.explicitHash || (acc.defaultPassword ? bcrypt.hashSync(acc.defaultPassword, 10) : '');
          await db.run(
            `
            INSERT INTO USERS (userId, firstName, lastName, email, passwordHash, role, isBlocked, status, stamp, mustChangePassword, sessionVersion)
            VALUES (?, ?, ?, ?, ?, ?, 0, 'Active', ?, 0, 1)
          `,
            [
              activeUserId,
              acc.firstName,
              acc.lastName,
              acc.email.toLowerCase(),
              hashToUse,
              acc.role,
              getStampString('CREATED', 'system'),
            ]
          );

          for (const rightCode of acc.rights) {
            await db.run(
              `
              INSERT OR IGNORE INTO USERRIGHTS (userId, rightCode)
              VALUES (?, ?)
            `,
              [activeUserId, rightCode]
            );
          }
        }
      }
    }  } catch (err: any) {
    console.warn('[auth-db] Database initialization note (e.g. read-only environment):', err?.message);
  }

  tablesInitialized = true;
}

/**
 * Finds user in USERS table (falls back to staff_accounts if migrating)
 */
export async function findAccountByEmail(email: string): Promise<(UserAccount & { id?: number }) | undefined> {
  try {
    await ensureAuthDb();
    const db = getHopeDb();
    
    const user = await db.get<any>(`
      SELECT userId, firstName, lastName, email, passwordHash, role, isBlocked, status, stamp, createdAt, mustChangePassword, sessionVersion
      FROM USERS
      WHERE LOWER(email) = ?
    `, [email.trim().toLowerCase()]);

    if (user) {
      let rights: string[] = [];
      try {
        const rightsRows = await db.query<any>(`
          SELECT rightCode FROM USERRIGHTS WHERE userId = ?
        `, [user.userId]);
        rights = rightsRows.map((r: any) => r.rightCode ?? r.rightcode);
      } catch (rErr: any) {
        console.warn('[auth-db] Rights lookup warning:', rErr?.message);
      }

      return mapUserAccountRow(user, rights);
    }

    // Legacy staff_accounts lookup fallback
    try {
      const staff = await db.get<any>(`
        SELECT id, email, passwordHash, fullName, role, createdAt
        FROM staff_accounts
        WHERE LOWER(email) = ?
      `, [email.trim().toLowerCase()]);

      if (staff) {
        const roleMap: Record<string, 'Superadmin' | 'Admin' | 'User'> = {
          admin: 'Admin',
          sales: 'User',
          cashier: 'User',
        };
        const mappedRole = roleMap[staff.role] || 'User';
        const names = staff.fullName.split(' ');
        return {
          userId: `usr-${staff.id}`,
          id: staff.id,
          firstName: names[0] || 'Staff',
          lastName: names.slice(1).join(' ') || 'Member',
          fullName: staff.fullName,
          email: staff.email,
          passwordHash: staff.passwordHash,
          role: mappedRole,
          isBlocked: false,
          status: 'Active',
          stamp: 'CREATED system',
          createdAt: staff.createdAt,
          rights: ['add_customer', 'edit_customer', 'add_sale', 'view_sale_details'],
        };
      }
    } catch {}

    return undefined;
  } catch (err: any) {
    console.warn('[auth-db] findAccountByEmail warning:', err?.message);
    return undefined;
  }
}

export async function emailExists(email: string): Promise<boolean> {
  try {
    await ensureAuthDb();
    const db = getHopeDb();
    const clean = email.trim().toLowerCase();
    try {
      const inAppUsers = await db.get('SELECT 1 FROM app_users WHERE LOWER(email) = ?', [clean]);
      if (inAppUsers) return true;
    } catch {}
    const inUsers = await db.get('SELECT 1 FROM USERS WHERE LOWER(email) = ?', [clean]);
    if (inUsers) return true;
    try {
      const inStaff = await db.get('SELECT 1 FROM staff_accounts WHERE LOWER(email) = ?', [clean]);
      return Boolean(inStaff);
    } catch {
      return false;
    }
  } catch (err: any) {
    console.warn('[auth-db] emailExists warning:', err?.message);
    return false;
  }
}

export async function insertAccount(
  email: string,
  passwordHash: string,
  fullName: string,
  role: UserRole = 'User'
): Promise<{ id: number; email: string; fullName: string; role: UserRole }> {
  await ensureAuthDb();
  const db = getHopeDb();
  const names = fullName.trim().split(' ');
  const firstName = names[0] || 'User';
  const lastName = names.slice(1).join(' ') || 'User';
  const userId = `usr-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
  const stamp = getStampString('CREATED', 'system');
  
  const mappedRole: 'Superadmin' | 'Admin' | 'User' = 
    role === 'Superadmin' ? 'Superadmin' : role === 'Admin' || role === 'admin' ? 'Admin' : 'User';

  await db.run(`
    INSERT INTO USERS (userId, firstName, lastName, email, passwordHash, role, isBlocked, status, stamp)
    VALUES (?, ?, ?, ?, ?, ?, 0, 'Active', ?)
  `, [userId, firstName, lastName, email.trim().toLowerCase(), passwordHash, mappedRole, stamp]);

  return {
    id: Date.now(),
    email: email.trim().toLowerCase(),
    fullName,
    role: mappedRole,
  };
}

export async function verifyPassword(plainPassword: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plainPassword, hash);
}

export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, 10);
}

export async function getAllUsers(actingRole: UserRole = 'Admin'): Promise<UserAccount[]> {
  await ensureAuthDb();
  const db = getHopeDb();
  const results: UserAccount[] = [];

  try {
    // Single Source of Truth: Query all authenticated accounts from public.app_users
    const appUsers = await db.query<any>(`
      SELECT 
        au.id, au.email, au.username, au.full_name, au.role, au.empno, au.is_blocked, au.created_at,
        e.lastname as emp_lastname, e.firstname as emp_firstname, e.is_deleted as emp_is_deleted
      FROM app_users au
      LEFT JOIN employee e ON e.empno = au.empno
      ORDER BY 
        CASE 
          WHEN LOWER(au.role) = 'superadmin' THEN 1 
          WHEN LOWER(au.role) = 'admin' THEN 2 
          ELSE 3 
        END,
        au.email ASC
    `);

    for (const au of appUsers) {
      const email = String(au.email ?? '').toLowerCase();
      if (!email) continue;

      const fullName = au.full_name || au.username || email.split('@')[0] || 'User';
      const parts = fullName.trim().split(' ');
      const firstName = parts[0] || 'User';
      const lastName = parts.slice(1).join(' ') || '';
      const r = String(au.role ?? 'user').toLowerCase();
      const role: UserRole = r === 'superadmin' ? 'Superadmin' : r === 'admin' ? 'Admin' : 'User';

      // Admin role cannot see or manage Superadmin accounts (Principle of least privilege)
      if (actingRole !== 'Superadmin' && role === 'Superadmin') {
        continue;
      }

      // Check rights from USERRIGHTS
      let rights: string[] = [];
      try {
        const rightsRows = await db.query<any>(
          'SELECT rightCode FROM USERRIGHTS WHERE userId = ?',
          [au.id]
        );
        rights = rightsRows.map((row: any) => row.rightCode ?? row.rightcode);
      } catch {}

      let employeeName: string | null = null;
      if (au.empno) {
        if (au.emp_lastname || au.emp_firstname) {
          const rawName = `${au.emp_lastname || ''}, ${au.emp_firstname || ''}`.trim().replace(/^,\s*|,\s*$/g, '');
          employeeName = au.emp_is_deleted ? `${rawName} (removed)` : rawName;
        } else {
          employeeName = au.empno;
        }
      }

      const isBlocked = isAppUserBlocked(au);

      results.push({
        userId: au.id,
        firstName,
        lastName,
        fullName,
        email,
        passwordHash: '',
        role,
        isBlocked,
        status: isBlocked ? 'Inactive' : 'Active',
        stamp: isBlocked ? 'BLOCKED' : 'VERIFIED',
        createdAt: au.created_at ? new Date(au.created_at).toISOString() : new Date().toISOString(),
        rights,
        empno: au.empno || null,
        employeeName,
      });
    }
  } catch (err: any) {
    console.error('[auth-db] Failed to load app_users for User Management:', err?.message);
  }

  return results;
}

async function getActiveSuperadminCount(db: HopeDatabase): Promise<number> {
  try {
    const row = await db.get<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM app_users WHERE LOWER(role) = 'superadmin'"
    );
    if (row && Number(row.cnt) >= 0) return Number(row.cnt);
  } catch {}
  try {
    const row = await db.get<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM USERS WHERE role = 'Superadmin'"
    );
    return Number(row?.cnt ?? 0);
  } catch {
    return 0;
  }
}

export async function toggleBlockUser(
  userId: string,
  updatedBy = 'Admin',
  actorRole: string = 'Admin',
  actorId: string = ''
): Promise<{ success: boolean; isBlocked?: boolean; error?: string }> {
  await ensureAuthDb();
  const db = getHopeDb();

  let targetRole: UserRole = 'User';

  const appUser = await db.get<any>('SELECT role, is_blocked FROM app_users WHERE id::text = ?', [userId]);
  if (appUser) {
    const r = String(appUser.role).toLowerCase();
    targetRole = r === 'superadmin' ? 'Superadmin' : r === 'admin' ? 'Admin' : 'User';
  } else {
    const user = await db.get<any>('SELECT isBlocked, role FROM USERS WHERE userId = ?', [userId]);
    if (!user) return { success: false, error: 'User not found' };
    targetRole = user.role;
  }

  const activeSuperadminCount = await getActiveSuperadminCount(db);
  const check = validateUserManagementMutation({
    actorId,
    actorRole,
    targetUserId: userId,
    targetCurrentRole: targetRole,
    action: 'block',
    activeSuperadminCount,
  });
  if (!check.allowed) {
    return { success: false, error: check.error || 'Action not permitted.' };
  }

  if (appUser) {
    const currentlyBlocked = isAppUserBlocked(appUser);
    const nextBlocked = !currentlyBlocked;
    await db.withActor(updatedBy, async (tx) => {
      await tx.run('UPDATE app_users SET is_blocked = ? WHERE id::text = ?', [nextBlocked, userId]);
      try {
        const stamp = getStampString(nextBlocked ? 'BLOCKED' : 'UNBLOCKED', updatedBy);
        await tx.run('UPDATE USERS SET isBlocked = ?, stamp = ? WHERE userId = ?', [
          nextBlocked ? 1 : 0,
          stamp,
          userId,
        ]);
      } catch {}
    });
    return { success: true, isBlocked: nextBlocked };
  }

  try {
    const user = await db.get<any>('SELECT isBlocked FROM USERS WHERE userId = ?', [userId]);
    if (user) {
      const currentBlocked = user.isBlocked ?? user.isblocked;
      const newBlocked = currentBlocked ? 0 : 1;
      const stamp = getStampString(newBlocked ? 'BLOCKED' : 'UNBLOCKED', updatedBy);
      await db.run('UPDATE USERS SET isBlocked = ?, stamp = ? WHERE userId = ?', [newBlocked, stamp, userId]);
      return { success: true, isBlocked: Boolean(newBlocked) };
    }
  } catch {}

  return { success: false, error: 'User not found' };
}

export async function updateUserRights(
  userId: string,
  rightCodes: string[],
  updatedBy = 'Admin',
  actorRole: string = 'Admin',
  actorId: string = ''
): Promise<{ success: boolean; error?: string }> {
  await ensureAuthDb();
  const db = getHopeDb();

  let role: UserRole = 'User';
  const appUser = await db.get<any>('SELECT role, email, full_name, username FROM app_users WHERE id::text = ?', [userId]);
  if (appUser) {
    const r = String(appUser.role).toLowerCase();
    role = r === 'superadmin' ? 'Superadmin' : r === 'admin' ? 'Admin' : 'User';
    // Ensure USERS record exists to satisfy foreign key constraint on USERRIGHTS in Postgres
    try {
      const fullName = appUser.full_name || appUser.username || appUser.email?.split('@')[0] || 'User';
      const parts = fullName.trim().split(' ');
      const firstName = parts[0] || 'User';
      const lastName = parts.slice(1).join(' ') || 'User';
      await db.run(
        `INSERT INTO USERS (userId, firstName, lastName, email, passwordHash, role, stamp)
         VALUES (?, ?, ?, ?, 'AUTH_SYNCED', ?, 'SYNCED')
         ON CONFLICT (userId) DO NOTHING`,
        [userId, firstName, lastName, appUser.email || `${userId}@hope.local`, role]
      );
    } catch {}
  } else {
    const user = await db.get<any>('SELECT role FROM USERS WHERE userId = ?', [userId]);
    if (user) role = user.role;
  }

  if (role === 'Superadmin') return { success: false, error: 'Superadmin rights cannot be modified.' };

  const check = validateUserManagementMutation({
    actorId,
    actorRole,
    targetUserId: userId,
    targetCurrentRole: role,
    action: 'rights',
    activeSuperadminCount: 1,
  });
  if (!check.allowed) {
    return { success: false, error: check.error || 'Action not permitted.' };
  }

  // Fetch current rights to calculate diff
  const oldRights = await getUserRights(userId);
  const diff = calculateRightsDiff(oldRights, rightCodes);

  // If no change occurred, do not rewrite or insert audit row (Stage 2 Verification 2)
  if (!diff.hasChanged) {
    return { success: true };
  }

  // Clear existing rights
  await db.run('DELETE FROM USERRIGHTS WHERE userId = ?', [userId]);

  // Insert updated rights
  for (const code of diff.newSorted) {
    await db.run('INSERT INTO USERRIGHTS (userId, rightCode) VALUES (?, ?)', [userId, code]);
  }

  // Record audit row (Stage 2 Verification 1)
  await insertAuditLog({
    tableName: 'app_users',
    action: 'EDIT',
    recordKey: userId,
    oldValues: { rights: diff.oldSorted },
    newValues: { rights: diff.newSorted },
    actionBy: updatedBy,
  });

  return { success: true };
}

export async function getUserRights(userId: string): Promise<string[]> {
  await ensureAuthDb();
  const db = getHopeDb();
  const rows = await db.query<any>('SELECT rightCode FROM USERRIGHTS WHERE userId = ?', [userId]);
  return rows.map((r: any) => r.rightCode ?? r.rightcode);
}

export async function adminCreateUser(
  firstName: string,
  lastName: string,
  email: string,
  passwordHash: string,
  role: 'Admin' | 'User',
  updatedBy = 'Admin',
  actorRole: string = 'Admin',
  actorId: string = '',
  rawPassword?: string
): Promise<{ success: boolean; userId?: string; error?: string }> {
  await ensureAuthDb();
  const db = getHopeDb();
  const cleanEmail = email.trim().toLowerCase();
  const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

  const check = validateUserManagementMutation({
    actorId,
    actorRole,
    targetUserId: 'new-user',
    targetCurrentRole: role,
    nextRole: role,
    action: 'create',
    activeSuperadminCount: 1,
  });
  if (!check.allowed) {
    return { success: false, error: check.error || 'Action not permitted.' };
  }

  if (await emailExists(cleanEmail)) {
    return { success: false, error: 'An account with this email address already exists.' };
  }

  const defaultUserRights = [
    'add_customer', 'edit_customer',
    'add_product', 'edit_product',
    'view_sale_details', 'edit_sale_detail',
    'report_top_customers', 'report_product_master', 'report_top_products',
  ];

  // Primary path: Provision real Supabase Auth + app_users account when PostgreSQL is configured
  if (db.isPostgres) {
    const adminClient = createSupabaseAdminClient();
    if (!adminClient || !rawPassword) {
      return {
        success: false,
        error: 'Server configuration missing SUPABASE_SERVICE_ROLE_KEY for creating new Supabase user accounts.',
      };
    }

    const { data: createdAuth, error: authErr } = await adminClient.auth.admin.createUser({
      email: cleanEmail,
      password: rawPassword,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (authErr || !createdAuth?.user?.id) {
      return { success: false, error: authErr?.message || 'Failed to provision Supabase user.' };
    }

    const newUserId = createdAuth.user.id;
    const appRole = role === 'Admin' ? 'admin' : 'user';
    const stamp = getStampString('CREATED', updatedBy);

    try {
      await db.withActor(updatedBy, async (tx) => {
        const existingAppRow = await tx.get('SELECT id FROM app_users WHERE id::text = ?', [newUserId]);
        if (existingAppRow) {
          await tx.run(
            'UPDATE app_users SET full_name = ?, role = ?, is_blocked = false WHERE id::text = ?',
            [fullName, appRole, newUserId]
          );
        } else {
          await tx.run(
            'INSERT INTO app_users (id, email, full_name, role, is_blocked) VALUES (?::uuid, ?, ?, ?, false)',
            [newUserId, cleanEmail, fullName, appRole]
          );
        }

        await tx.run(
          `INSERT INTO USERS (userId, firstName, lastName, email, passwordHash, role, isBlocked, status, stamp)
           VALUES (?, ?, ?, ?, ?, ?, 0, 'Active', ?)
           ON CONFLICT (userId) DO NOTHING`,
          [newUserId, firstName.trim(), lastName.trim(), cleanEmail, passwordHash, role, stamp]
        );

        if (role === 'User') {
          for (const rc of defaultUserRights) {
            await tx.run(
              'INSERT INTO USERRIGHTS (userId, rightCode) VALUES (?, ?) ON CONFLICT DO NOTHING',
              [newUserId, rc]
            );
          }
        }
      });

      return { success: true, userId: newUserId };
    } catch (err: any) {
      try {
        await adminClient.auth.admin.deleteUser(newUserId);
      } catch {}
      return { success: false, error: err?.message || 'Failed to finalize user profile in database.' };
    }
  }

  const userId = `usr-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
  const stamp = getStampString('CREATED', updatedBy);

  try {
    await db.run(`
      INSERT INTO USERS (userId, firstName, lastName, email, passwordHash, role, isBlocked, status, stamp)
      VALUES (?, ?, ?, ?, ?, ?, 0, 'Active', ?)
    `, [userId, firstName.trim(), lastName.trim(), cleanEmail, passwordHash, role, stamp]);

    if (role === 'User') {
      for (const rc of defaultUserRights) {
        await db.run('INSERT OR IGNORE INTO USERRIGHTS (userId, rightCode) VALUES (?, ?)', [userId, rc]);
      }
    }

    return { success: true, userId };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to create user in database.' };
  }
}

export async function getAssignableEmployees(forUserId?: string): Promise<{ empno: string; label: string }[]> {
  await ensureAuthDb();
  const db = getHopeDb();
  const rows = await db.query<any>(`
    SELECT e.empno, e.lastname, e.firstname, au.id as linked_user_id
    FROM employee e
    LEFT JOIN app_users au ON au.empno = e.empno
    WHERE e.is_deleted = false
    ORDER BY e.lastname ASC, e.firstname ASC
  `);

  return rows
    .filter((r: any) => !r.linked_user_id || (forUserId && String(r.linked_user_id) === String(forUserId)))
    .map((r: any) => ({
      empno: r.empno,
      label: `${r.empno}: ${r.lastname || ''}, ${r.firstname || ''}`,
    }));
}

export async function updateUserProfile(
  userId: string,
  firstName: string,
  lastName: string,
  email: string,
  role?: UserRole,
  passwordHash?: string,
  updatedBy = 'Admin',
  empno?: string | null,
  actorRole: string = 'Admin',
  actorId: string = ''
): Promise<{ success: boolean; error?: string }> {
  await ensureAuthDb();
  const db = getHopeDb();
  const cleanEmail = email.trim().toLowerCase();

  let targetCurrentRole: UserRole = 'User';

  const appUser = await db.get<any>('SELECT id, role, email FROM app_users WHERE id::text = ? OR LOWER(email) = ?', [userId, cleanEmail]);
  if (appUser) {
    const r = String(appUser.role).toLowerCase();
    targetCurrentRole = r === 'superadmin' ? 'Superadmin' : r === 'admin' ? 'Admin' : 'User';
  } else {
    const user = await db.get<any>('SELECT userId, role, email FROM USERS WHERE userId = ?', [userId]);
    if (!user) return { success: false, error: 'User not found' };
    targetCurrentRole = user.role;
  }

  const activeSuperadminCount = await getActiveSuperadminCount(db);
  const check = validateUserManagementMutation({
    actorId,
    actorRole,
    targetUserId: userId,
    targetCurrentRole,
    nextRole: role,
    action: 'edit',
    activeSuperadminCount,
  });
  if (!check.allowed) {
    return { success: false, error: check.error || 'Action not permitted.' };
  }

  // Validate empno if provided
  let validatedEmpno: string | null = null;
  if (empno !== undefined) {
    if (empno === null || empno === '' || empno === 'none' || empno === 'None') {
      validatedEmpno = null;
    } else {
      const cleanEmpno = String(empno).trim();
      const emp = await db.get<any>(
        'SELECT empno, is_deleted FROM employee WHERE empno = ?',
        [cleanEmpno]
      );
      const existingLink = await db.get<any>(
        'SELECT id, email FROM app_users WHERE empno = ? AND id::text != ? AND LOWER(email) != ?',
        [cleanEmpno, userId, cleanEmail]
      );

      const check = validateEmpnoLink(cleanEmpno, {
        employeeExists: Boolean(emp),
        isDeleted: Boolean(emp?.is_deleted),
        alreadyLinkedToUserId: existingLink?.id ? String(existingLink.id) : null,
        currentUserId: userId,
      });

      if (!check.valid) {
        return { success: false, error: check.error || 'Invalid employee link.' };
      }
      validatedEmpno = check.normalizedEmpno;
    }
  }

  const stamp = getStampString('EDITED', updatedBy);
  const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
  const appRole = role ? role.toLowerCase() : undefined;

  try {
    if (appUser) {
      await db.withActor(updatedBy, async (tx) => {
        if (empno !== undefined) {
          if (appRole) {
            await tx.run(
              `UPDATE app_users SET full_name = ?, role = ?, empno = ? WHERE id::text = ? OR LOWER(email) = ?`,
              [fullName, appRole, validatedEmpno, userId, cleanEmail]
            );
          } else {
            await tx.run(
              `UPDATE app_users SET full_name = ?, empno = ? WHERE id::text = ? OR LOWER(email) = ?`,
              [fullName, validatedEmpno, userId, cleanEmail]
            );
          }
        } else {
          if (appRole) {
            await tx.run(
              `UPDATE app_users SET full_name = ?, role = ? WHERE id::text = ? OR LOWER(email) = ?`,
              [fullName, appRole, userId, cleanEmail]
            );
          } else {
            await tx.run(
              `UPDATE app_users SET full_name = ? WHERE id::text = ? OR LOWER(email) = ?`,
              [fullName, userId, cleanEmail]
            );
          }
        }
      });
    }

    try {
      if (role) {
        await db.run(`
          UPDATE USERS 
          SET firstName = ?, lastName = ?, email = ?, role = ?, stamp = ?
          WHERE userId = ?
        `, [firstName.trim(), lastName.trim(), cleanEmail, role, stamp, userId]);
      } else {
        await db.run(`
          UPDATE USERS 
          SET firstName = ?, lastName = ?, email = ?, stamp = ?
          WHERE userId = ?
        `, [firstName.trim(), lastName.trim(), cleanEmail, stamp, userId]);
      }
    } catch {}

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update user profile.' };
  }
}

export async function findAccountById(userId: string): Promise<UserAccount | undefined> {
  try {
    await ensureAuthDb();
    const db = getHopeDb();
    const user = await db.get<any>(`
      SELECT userId, firstName, lastName, email, passwordHash, role, isBlocked, status, stamp, createdAt, mustChangePassword, sessionVersion
      FROM USERS
      WHERE userId = ?
    `, [userId]);

    if (user) {
      let rights: string[] = [];
      try {
        const rightsRows = await db.query<any>('SELECT rightCode FROM USERRIGHTS WHERE userId = ?', [user.userId]);
        rights = rightsRows.map((r: any) => r.rightCode ?? r.rightcode);
      } catch {}

      return mapUserAccountRow(user, rights);
    }

    // Fallback: Query app_users for Supabase Auth accounts
    const au = await db.get<any>(`
      SELECT id, email, username, full_name, role, is_blocked, created_at
      FROM app_users
      WHERE id::text = ?
    `, [userId]);

    if (au) {
      const email = String(au.email ?? '').toLowerCase();
      const fullName = au.full_name || au.username || email.split('@')[0] || 'User';
      const parts = fullName.trim().split(' ');
      const firstName = parts[0] || 'User';
      const lastName = parts.slice(1).join(' ') || '';
      const r = String(au.role ?? 'user').toLowerCase();
      const role: UserRole = r === 'superadmin' ? 'Superadmin' : r === 'admin' ? 'Admin' : 'User';
      const blocked = isAppUserBlocked(au);

      let rights: string[] = [];
      try {
        const rightsRows = await db.query<any>('SELECT rightCode FROM USERRIGHTS WHERE userId = ?', [au.id]);
        rights = rightsRows.map((row: any) => row.rightCode ?? row.rightcode);
      } catch {}

      return {
        userId: au.id,
        firstName,
        lastName,
        fullName,
        email,
        passwordHash: '',
        role,
        isBlocked: blocked,
        status: blocked ? 'Inactive' : 'Active',
        stamp: blocked ? 'BLOCKED' : 'VERIFIED',
        createdAt: au.created_at ? new Date(au.created_at).toISOString() : new Date().toISOString(),
        rights,
      };
    }

    return undefined;
  } catch (err: any) {
    console.warn('[auth-db] findAccountById warning:', err?.message);
    return undefined;
  }
}

export async function adminResetUserPassword(
  userId: string,
  tempPasswordHash: string,
  updatedBy = 'Admin'
): Promise<{ success: boolean; error?: string }> {
  try {
    await ensureAuthDb();
    const db = getHopeDb();
    const stamp = getStampString('EDITED', updatedBy);
    const res = await db.run(`
      UPDATE USERS
      SET passwordHash = ?, mustChangePassword = 1, sessionVersion = COALESCE(sessionVersion, 1) + 1, stamp = ?
      WHERE userId = ?
    `, [tempPasswordHash, stamp, userId]);

    if (res.changes === 0) {
      return { success: false, error: 'User account not found.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to reset password.' };
  }
}

export async function updateUserPassword(
  userId: string,
  newPasswordHash: string,
  updatedBy = 'User'
): Promise<{ success: boolean; error?: string }> {
  try {
    await ensureAuthDb();
    const db = getHopeDb();
    const stamp = getStampString('EDITED', updatedBy);
    const res = await db.run(`
      UPDATE USERS
      SET passwordHash = ?, mustChangePassword = 0, sessionVersion = COALESCE(sessionVersion, 1) + 1, stamp = ?
      WHERE userId = ?
    `, [newPasswordHash, stamp, userId]);

    if (res.changes === 0) {
      return { success: false, error: 'User account not found.' };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update password.' };
  }
}
