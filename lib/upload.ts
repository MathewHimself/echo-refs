import { HttpError } from './http';
import { addRef, type NewRef, type User } from './store';

const MAX = 20 * 1024 * 1024;
/** Одна картинка за запрос: сбой одного файла не трогает остальные, и прогресс виден по каждому. */
export async function receive(req: Request, user: User, source: 'site' | 'figma') {
  if (Number(req.headers.get('content-length') ?? 0) > MAX + 100_000) throw new HttpError(413, 'Файл больше 20 МБ');
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof Blob) || !file.size) throw new HttpError(400, 'Файл пустой');
  if (file.size > MAX) throw new HttpError(413, 'Файл больше 20 МБ');
  const bytes = Buffer.from(await file.arrayBuffer());
  return save(user, bytes, { source, folder: String(form!.get('folder') ?? ''), keepDuplicates: form!.get('duplicates') === 'keep' });
}

export async function save(user: User, bytes: Buffer, how: NewRef) {
  try {
    return await addRef(user, bytes, how);
  } catch (e) {
    if (e instanceof Error && /unsupported image|Input buffer|corrupt|pixel limit|premature|Vips/i.test(e.message)) throw new HttpError(415, 'Не открылся. Подойдут JPG, PNG, WebP, GIF и AVIF.');
    throw e;
  }
}
