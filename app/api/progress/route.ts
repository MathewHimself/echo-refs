import { q } from '@/lib/db';
import { route } from '@/lib/http';

/** Лёгкий запрос для слежения за разметкой: страница перечитывает библиотеку, только когда числа изменились. */
export const GET = route(async (_, user) => {
  const [r] = await q<{ total: number; ready: number }>(`select count(*)::int total, count(*) filter (where status = 'ready')::int ready from refs where user_id = $1`, [user.id]);
  return r;
});
