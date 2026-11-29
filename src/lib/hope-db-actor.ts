export interface PgClientLike {
  query(sql: string, params?: any[]): Promise<{ rows: any[]; rowCount?: number | null }>;
}

/**
 * Executes a callback inside a PostgreSQL transaction with transaction-local
 * `app.username` set so audit triggers (audit_user(), trg_audit_app_users())
 * attribute rows to the signed-in actor instead of falling back to session_user.
 */
export async function executeWithActorOnPgClient<T>(
  client: PgClientLike,
  actor: string,
  fn: (runQuery: (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>) => Promise<T>
): Promise<T> {
  const cleanActor = String(actor || 'system').trim() || 'system';
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.username', $1, true)", [cleanActor]);
    const result = await fn((sql: string, params?: any[]) => client.query(sql, params));
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // ignore rollback errors when preserving original error
    }
    throw err;
  }
}
