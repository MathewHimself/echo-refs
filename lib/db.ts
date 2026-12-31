import { Pool, type PoolClient, type QueryResultRow } from 'pg';

const store = globalThis as unknown as { echoPool?: Pool };

export function pool(): Pool {
  if (!store.echoPool) {
    if (!process.env.DATABASE_URL) throw new Error('Не задан DATABASE_URL. Скопируй .env.example в .env.');
    store.echoPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
    store.echoPool.on('error', (e) => console.error('[db]', e.message));
  }
  return store.echoPool;
}

export async function q<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query<T>(text, params)).rows;
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}
