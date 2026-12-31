import { z } from 'zod';
import { fill } from '@/lib/collections';
import { q, tx } from '@/lib/db';
import { body, HttpError, route, uuid } from '@/lib/http';

type P = { id: string };
const Patch = z.object({ name: z.string().trim().min(1).max(80).optional(), refs: z.array(z.uuid()).max(200).optional(), tags: z.array(z.string().max(40)).max(40).optional() });

export const PATCH = route<P>(async (req, user, { id }) => {
  const p = await body(req, Patch);
  await tx(async (c) => {
    const { rowCount } = await c.query('update collections set name = coalesce($3, name), tags = coalesce($4, tags) where id = $1 and user_id = $2', [uuid(id), user.id, p.name ?? null, p.tags ?? null]);
    if (!rowCount) throw new HttpError(404, 'Такого проекта нет');
    if (p.refs) {
      await c.query('delete from collection_refs where collection_id = $1', [id]);
      await fill(c, id, user.id, p.refs);
    }
  });
});

/** Удаляет только папку, картинки остаются в библиотеке. */
export const DELETE = route<P>(async (_, user, { id }) => {
  await q('delete from collections where id = $1 and user_id = $2', [uuid(id), user.id]);
});
