import type { PoolClient } from 'pg';

/** Кладёт картинки в папку в заданном порядке. Чужие отсекает условие по владельцу. */
export async function fill(c: PoolClient, id: string, userId: string, refs: string[]): Promise<number> {
  const r = await c.query(
    `insert into collection_refs (collection_id, ref_id, position)
     select $1, r.id, x.n from unnest($3::uuid[]) with ordinality x(id, n) join refs r on r.id = x.id and r.user_id = $2 on conflict do nothing`, [id, userId, refs]);
  return r.rowCount ?? 0;
}
