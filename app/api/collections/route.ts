import { z } from 'zod';
import { tx } from '@/lib/db';
import { body, HttpError, route } from '@/lib/http';
import { QuerySchema } from '@/lib/query';

const Save = z.object({ name: z.string().trim().min(1).max(80), refs: z.array(z.uuid()).min(1).max(24), query: QuerySchema });

export const POST = route(async (req, user) => {
  const p = await body(req, Save);
  return tx(async (c) => {
    const { rows } = await c.query('insert into collections (user_id, name, query) values ($1,$2,$3) returning id', [user.id, p.name, p.query]);
    // Порядок задаёт список, а чужие картинки отсекает условие по владельцу.
    const { rowCount } = await c.query(
      `insert into collection_refs (collection_id, ref_id, position)
       select $1, r.id, x.n from unnest($3::uuid[]) with ordinality x(id, n) join refs r on r.id = x.id and r.user_id = $2 on conflict do nothing`, [rows[0].id, user.id, p.refs]);
    if (!rowCount) throw new HttpError(400, 'В подборке нет картинок');
    return { id: rows[0].id };
  });
});
