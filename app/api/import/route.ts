import { z } from 'zod';
import { body, HttpError, route } from '@/lib/http';
import { look } from '@/lib/import';
import { FetchError } from '@/lib/net';

/** Показывает, какие картинки есть по ссылке. Ничего не сохраняет: выбирает человек. */
export const POST = route(async (req) => {
  const { url } = await body(req, z.object({ url: z.string().min(1).max(2000) }));
  try {
    return await look(url);
  } catch (e) {
    if (e instanceof FetchError) throw new HttpError(422, e.message);
    throw e;
  }
});
