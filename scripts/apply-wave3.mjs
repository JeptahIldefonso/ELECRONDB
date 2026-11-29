// scripts/apply-wave3.mjs
import { Pool } from 'pg';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

if (!process.argv.includes('--confirm')) {
  console.error('Refusing to run: scripts/apply-wave3.mjs requires explicit --confirm flag.');
  process.exit(1);
}

const rawConn = (process.env.DATABASE_URL || '').trim();
const connStr = rawConn.replace(/[?&]sslmode=[^&]+/i, '');
const pool = new Pool({ connectionString: connStr, ssl: { rejectUnauthorized: false } });

async function applyWave3() {
  const client = await pool.connect();
  try {
    console.log('----------------------------------------------------');
    console.log(' APPLYING WAVE 3 MIGRATION (app_users.is_blocked)   ');
    console.log('----------------------------------------------------');

    await client.query('BEGIN;');

    await client.query('CREATE SCHEMA IF NOT EXISTS backup;');
    await client.query('DROP TABLE IF EXISTS backup.app_users_pre_wave3;');
    await client.query('CREATE TABLE backup.app_users_pre_wave3 AS TABLE public.app_users;');

    const sql = fs.readFileSync(path.resolve('database/migrations/27_app_users_is_blocked.sql'), 'utf-8');
    await client.query(sql);

    await client.query('COMMIT;');
    console.log('[OK] Transaction COMMITTED successfully.');

    const snap = await client.query('SELECT count(*) as count FROM backup.app_users_pre_wave3;');
    const col = await client.query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'app_users' AND column_name = 'is_blocked';
    `);
    const trg = await client.query(`
      SELECT tgname, pg_get_triggerdef(oid) as def
      FROM pg_trigger
      WHERE tgname = 'app_users_aiu_audit';
    `);

    console.log(`[VERIFY 1] backup.app_users_pre_wave3 rows: ${snap.rows[0].count}`);
    console.log('[VERIFY 2] Column:', col.rows[0]);
    console.log('[VERIFY 3] Trigger:', trg.rows[0].def);
  } catch (err) {
    await client.query('ROLLBACK;');
    console.error('[APPLY FAILED - ROLLED BACK]', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

applyWave3();
