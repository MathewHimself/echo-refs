import { q } from '@/lib/db';
import { HttpError, route, uuid } from '@/lib/http';
import { llmReady } from '@/lib/llm';

/** Черновик по пикселям можно отдать модели ещё раз, когда она снова доступна. */
export const POST = route<{ id: string }>(async (_, user, { id }) => {
  if (!llmReady()) throw new HttpError(409, 'Модель не подключена');
  await q(`update refs set status = 'queued', attempts = 0, run_after = now() where id = $1 and user_id = $2 and status = 'ready'`, [uuid(id), user.id]);
});
