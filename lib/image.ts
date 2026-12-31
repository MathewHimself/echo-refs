import { q } from './db';
import { HttpError, uuid } from './http';
import type { User } from './store';

export async function image(req: Request, user: User, id: string): Promise<Response> {
  const col = new URL(req.url).searchParams.has('full') ? 'image' : 'thumb';
  const [r] = await q<{ bytes: Buffer }>(`select i.${col} as bytes from ref_images i join refs r on r.id = i.ref_id where r.id = $1 and r.user_id = $2`, [uuid(id), user.id]);
  if (!r) throw new HttpError(404, 'Картинка не нашлась');
  return new Response(new Uint8Array(r.bytes), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
}
