import { z } from 'zod';
import { q, tx } from '@/lib/db';
import { body, HttpError, route, uuid } from '@/lib/http';
import { oneRef } from '@/lib/store';

type P = { id: string };
const Patch = z.object({ scales: z.array(z.number().min(-2).max(2)).length(6).optional(), tags: z.array(z.string().max(40)).max(40).optional() });

/** Человек поправил разметку. Его слово важнее модели, поэтому помечаем картинку как размеченную вручную. */
export const PATCH = route<P>(async (req, user, { id }) => {
  const p = await body(req, Patch);
  const ref = await oneRef(user, uuid(id));
  if (!ref) throw new HttpError(404, 'Картинка не нашлась');
  if (ref.status !== 'ready') throw new HttpError(409, 'Картинка ещё размечается, подожди немного');
  await tx(async (c) => {
    if (p.scales) await c.query(`update refs set scales = $2, method = 'human' where id = $1`, [ref.id, p.scales]);
    if (p.tags) {
      await c.query('delete from ref_tags where ref_id = $1', [ref.id]);
      await c.query('insert into ref_tags (ref_id, user_id, tag) select $1, $2, name from tags where user_id = $2 and name = any($3)', [ref.id, user.id, p.tags]);
    }
  });
  return oneRef(user, ref.id);
});

export const DELETE = route<P>(async (_, user, { id }) => {
  await q('delete from refs where id = $1 and user_id = $2', [uuid(id), user.id]);
});
