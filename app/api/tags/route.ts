import { z } from 'zod';
import { q } from '@/lib/db';
import { body, HttpError, route } from '@/lib/http';
import { cleanTag, DEFAULT_TAGS } from '@/lib/vibe';

const Name = z.string().max(200).transform(cleanTag).pipe(z.string().min(1));

export const POST = route(async (req, user) => {
  const { name } = await body(req, z.object({ name: Name }));
  const [n] = await q<{ n: number }>('select count(*)::int n from tags where user_id = $1', [user.id]);
  if (n.n >= 100) throw new HttpError(409, 'Тегов уже 100. Удали лишние, иначе разметка расплывётся.');
  await q('insert into tags (user_id, name, base) values ($1,$2,$3) on conflict do nothing', [user.id, name, DEFAULT_TAGS.includes(name) ? name : null]);
  return { name };
});

export const PATCH = route(async (req, user) => {
  const p = await body(req, z.object({ name: z.string(), to: Name.optional(), muted: z.boolean().optional() }));
  if (p.to && p.to !== p.name) {
    const taken = await q('select 1 from tags where user_id = $1 and name = $2', [user.id, p.to]);
    if (taken.length) throw new HttpError(409, `Тег «${p.to}» уже есть`);
    await q('update tags set name = $3 where user_id = $1 and name = $2', [user.id, p.name, p.to]);
    await q('update collections set tags = array_replace(tags, $2, $3) where user_id = $1 and $2 = any(tags)', [user.id, p.name, p.to]);
  }
  if (p.muted !== undefined) await q('update tags set muted = $3 where user_id = $1 and name = $2', [user.id, p.to ?? p.name, p.muted]);
  return { name: p.to ?? p.name };
});

export const DELETE = route(async (req, user) => {
  const { name } = await body(req, z.object({ name: z.string() }));
  await q('delete from tags where user_id = $1 and name = $2', [user.id, name]);
  await q('update collections set tags = array_remove(tags, $2) where user_id = $1 and $2 = any(tags)', [user.id, name]);
});
