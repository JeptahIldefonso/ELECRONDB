import { describe, it, expect, vi } from 'vitest';
import { executeWithActorOnPgClient } from '@/lib/hope-db-actor';

describe('Task 6: Transactional Postgres app.username Propagation (S1-DBA-06)', () => {
  it('wraps set_config and mutations inside a single BEGIN/COMMIT transaction', async () => {
    const queries: Array<{ sql: string; params?: any[] }> = [];
    const mockClient = {
      query: vi.fn(async (sql: string, params?: any[]) => {
        queries.push({ sql, params });
        return { rows: [], rowCount: 1 };
      }),
    };

    const result = await executeWithActorOnPgClient(
      mockClient,
      'admin@admin.local',
      async (runQuery) => {
        await runQuery('UPDATE public.app_users SET full_name = $1 WHERE id = $2', ['Test', 'u-1']);
        return 'ok';
      }
    );

    expect(result).toBe('ok');
    expect(queries.map((q) => q.sql)).toEqual([
      'BEGIN',
      "SELECT set_config('app.username', $1, true)",
      'UPDATE public.app_users SET full_name = $1 WHERE id = $2',
      'COMMIT',
    ]);
    expect(queries[1].params).toEqual(['admin@admin.local']);
  });

  it('rolls back the transaction when the inner mutation throws', async () => {
    const queries: string[] = [];
    const mockClient = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        return { rows: [], rowCount: 0 };
      }),
    };

    await expect(
      executeWithActorOnPgClient(mockClient, 'admin', async () => {
        throw new Error('DB error');
      })
    ).rejects.toThrow('DB error');

    expect(queries).toEqual([
      'BEGIN',
      "SELECT set_config('app.username', $1, true)",
      'ROLLBACK',
    ]);
  });
});
