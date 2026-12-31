import { z } from 'zod';
import { body, HttpError, route } from '@/lib/http';
import { download } from '@/lib/import';
import { FetchError } from '@/lib/net';
import { save } from '@/lib/upload';

const Http = z.url({ protocol: /^https?$/ }).max(4000);
const Take = z.object({ url: Http, page: Http, folder: z.string().max(200) });

export const POST = route(async (req, user) => {
  const p = await body(req, Take);
  let bytes: Buffer;
  try {
    bytes = await download(p.url, p.page);
  } catch (e) {
    if (e instanceof FetchError) throw new HttpError(e.temporary ? 503 : 422, e.message);
    throw e;
  }
  return save(user, bytes, { source: 'web', folder: p.folder, page: p.page });
});
