import { q } from '@/lib/db';
import { pluginRoute, preflight, uuid } from '@/lib/http';

export const OPTIONS = preflight;
export const POST = pluginRoute<{ id: string }>(async (_, user, { id }) => {
  await q('update collections set placed_at = now() where id = $1 and user_id = $2', [uuid(id), user.id]);
});
