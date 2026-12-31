import { q } from '@/lib/db';
import { body, route } from '@/lib/http';
import { QuerySchema } from '@/lib/query';
import { refsOf } from '@/lib/store';
import { search } from '@/lib/vibe';

export const POST = route(async (req, user) => {
  const query = await body(req, QuerySchema);
  const muted = new Set((await q<{ name: string }>('select name from tags where user_id = $1 and muted', [user.id])).map((t) => t.name));
  const ready = (await refsOf(user)).filter((r) => r.status === 'ready');
  return { ids: search(ready, { ...query, words: query.words.filter((w) => !muted.has(w)) }).map((r) => r.id) };
});
