import { q } from '@/lib/db';
import { HttpError, route } from '@/lib/http';
import { llmReady } from '@/lib/llm';

/** Большую модель подключили позже: отдаём ей всё, что размечено быстро. Правки человека не трогаем. */
export const POST = route(async (_, user) => {
  if (!llmReady()) throw new HttpError(409, 'Большая модель не подключена');
  const r = await q(`update refs set status = 'queued', attempts = 0, run_after = now() where user_id = $1 and status = 'ready' and method in ('local', 'pixels') returning id`, [user.id]);
  return { queued: r.length };
});
