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
      const added = p.tags.filter((t) => !ref.tags.includes(t)), removed = ref.tags.filter((t) => !p.tags!.includes(t));
      await c.query('delete from ref_tags where ref_id = $1 and tag = any($2)', [ref.id, removed]);
      await c.query('insert into tag_rejects (ref_id, user_id, tag) select $1, $2, unnest($3::text[]) on conflict do nothing', [ref.id, user.id, removed]);
      await c.query('delete from tag_rejects where ref_id = $1 and tag = any($2)', [ref.id, added]);
      await c.query('insert into ref_tags (ref_id, user_id, tag, manual) select $1, $2, name, true from tags where user_id = $2 and name = any($3) on conflict (ref_id, tag) do update set manual = true', [ref.id, user.id, added]);
    }
  });
  return oneRef(user, ref.id);
});

export const DELETE = route<P>(async (_, user, { id }) => {
  await q('delete from refs where id = $1 and user_id = $2', [uuid(id), user.id]);
});
