import { z } from 'zod';
import { q } from '@/lib/db';
import { body, HttpError, route } from '@/lib/http';

/** Папка это подпись на картинках, поэтому переименование в уже существующую объединяет их. */
export const PATCH = route(async (req, user) => {
  const p = await body(req, z.object({ name: z.string().min(1).max(200), to: z.string().trim().min(1).max(60) }));
  const r = await q('update refs set folder = $3 where user_id = $1 and folder = $2 returning id', [user.id, p.name, p.to]);
  if (!r.length) throw new HttpError(404, 'Такой папки уже нет');
  return { moved: r.length };
});
