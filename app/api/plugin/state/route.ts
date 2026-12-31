import { pluginRoute, preflight } from '@/lib/http';
import { collectionsOf, refsOf } from '@/lib/store';

export const OPTIONS = preflight;
/** Всё, что нужно окну плагина: подборки и сколько картинок ещё размечается. */
export const GET = pluginRoute(async (_, user) => {
  const [refs, collections] = await Promise.all([refsOf(user), collectionsOf(user)]);
  const by = new Map(refs.map((r) => [r.id, r]));
  return {
    total: refs.length,
    pending: refs.filter((r) => r.status !== 'ready').map((r) => r.id),
    collections: collections.map((c) => ({
      id: c.id, name: c.name, placed: c.placed,
      items: c.refs.flatMap((id) => { const r = by.get(id); return r ? [{ id, type: r.type, why: r.why, width: r.width, height: r.height }] : []; }),
    })).filter((c) => c.items.length),
  };
});
