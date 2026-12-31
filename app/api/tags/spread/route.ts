import { z } from 'zod';
import { q, tx } from '@/lib/db';
import { body, HttpError, route } from '@/lib/http';
import { unpack } from '@/lib/eyes';
import { MIN_EXAMPLES } from '@/lib/heads';
import { learned } from '@/lib/reading';
import { addTags } from '@/lib/store';

/** Находит похожие на примеры человека и ставит им тот же тег. */
export const POST = route(async (req, user) => {
  const { name } = await body(req, z.object({ name: z.string().max(40) }));
  const [tag] = await learned(user.id, name);
  if (!tag) throw new HttpError(409, `Отметь хотя бы ${MIN_EXAMPLES} картинки, чтобы я понял, что искать`);
  const rows = await q<{ id: string; embedding: Buffer }>(
    `select id, embedding from refs r where user_id = $1 and embedding is not null and status = 'ready' and not exists (select 1 from ref_tags t where t.ref_id = r.id and t.tag = $2)`, [user.id, name]);
  const ids = rows.filter((r) => tag.fits(unpack(r.embedding))).map((r) => r.id);
  return { added: await tx((c) => addTags(c, user.id, ids, [name])) };
});
