// scripts/verify-wave3.mjs
import { Pool } from 'pg';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

if (!process.argv.includes('--confirm')) {
  console.error('Refusing to run: scripts/verify-wave3.mjs requires explicit --confirm flag.');
  process.exit(1);
}

const rawConn = (process.env.DATABASE_URL || '').trim();
const connStr = rawConn.replace(/[?&]sslmode=[^&]+/i, '');
const pool = new Pool({ connectionString: connStr, ssl: { rejectUnauthorized: false } });

async function main() {
  const client = await pool.connect();
  try {
    const snap = await client.query('SELECT count(*) as count FROM backup.app_users_pre_wave3;');
    console.log(`[OK] backup.app_users_pre_wave3 exists (${snap.rows[0].count} rows).`);

    const col = await client.query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'app_users' AND column_name = 'is_blocked';
    `);
    if (col.rows.length === 0) throw new Error('FAIL: app_users.is_blocked column missing');
    console.log('[OK] Column app_users.is_blocked:', col.rows[0]);

    const trg = await client.query(`
      SELECT tgname, pg_get_triggerdef(oid) as def
      FROM pg_trigger
      WHERE tgname = 'app_users_aiu_audit';
    `);
    const def = trg.rows[0]?.def || '';
    if (!def.includes('is_blocked')) throw new Error('FAIL: trigger missing is_blocked check');
    console.log('[OK] Trigger definition verified:', def);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error('[VERIFY WAVE 3 FAILED]', err);
  process.exit(1);
});
