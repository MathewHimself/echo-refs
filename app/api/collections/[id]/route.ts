import { q } from '@/lib/db';
import { route, uuid } from '@/lib/http';

export const DELETE = route<{ id: string }>(async (_, user, { id }) => {
  await q('delete from collections where id = $1 and user_id = $2', [uuid(id), user.id]);
});
