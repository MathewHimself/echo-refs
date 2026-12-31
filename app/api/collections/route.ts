import { z } from 'zod';
import { fill } from '@/lib/collections';
import { tx } from '@/lib/db';
import { body, HttpError, route } from '@/lib/http';
import { QuerySchema } from '@/lib/query';

const Save = z.object({ name: z.string().trim().min(1).max(80), refs: z.array(z.uuid()).min(1).max(200), tags: z.array(z.string().max(40)).max(40).default([]), query: QuerySchema.optional() });

export const POST = route(async (req, user) => {
  const p = await body(req, Save);
  return tx(async (c) => {
    const { rows } = await c.query('insert into collections (user_id, name, tags, query) values ($1,$2,$3,$4) returning id', [user.id, p.name, p.tags, p.query ?? {}]);
    if (!(await fill(c, rows[0].id, user.id, p.refs))) throw new HttpError(400, 'В папке нет картинок');
    return { id: rows[0].id as string };
  });
});
