import { z } from 'zod';
import { q } from '@/lib/db';
import { body, route } from '@/lib/http';
import { receive } from '@/lib/upload';

export const POST = route((req, user) => receive(req, user, 'site'));

/** Удаляет сразу несколько. Чужие картинки отсекает условие по владельцу. */
export const DELETE = route(async (req, user) => {
  const { ids } = await body(req, z.object({ ids: z.array(z.uuid()).min(1).max(2000) }));
  const r = await q('delete from refs where user_id = $1 and id = any($2::uuid[]) returning id', [user.id, ids]);
  return { deleted: r.length };
});
