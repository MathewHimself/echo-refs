import { unzip } from 'fflate';

const IMAGE = /\.(jpe?g|png|webp|gif|avif)$/i;
const MAX_FILES = 500;
const MAX_ZIP = 1024 ** 3;

export const isZip = (f: { name: string; type: string }) => /\.zip$/i.test(f.name) || /^application\/(x-)?zip/.test(f.type);

/** Берём только картинки: без служебных папок macOS, скрытых файлов и слишком больших. */
export function wanted(path: string, size: number): boolean {
  const name = path.split('/').pop() ?? '';
  return IMAGE.test(name) && !name.startsWith('.') && !path.startsWith('__MACOSX/') && size > 0 && size <= 20 * 1024 * 1024;
}

/** Распаковка идёт в браузере: на сервер уходят уже отдельные картинки, и видно прогресс по каждой. */
export async function unzipImages(file: File): Promise<{ files: File[]; folder: string }> {
  if (file.size > MAX_ZIP) throw new Error(`Архив ${file.name} больше 1 ГБ. Раздели его на части.`);
  const data = new Uint8Array(await file.arrayBuffer());
  let n = 0;
  const out = await new Promise<Record<string, Uint8Array>>((ok, no) =>
    unzip(data, { filter: (f) => wanted(f.name, f.originalSize) && ++n <= MAX_FILES }, (e, r) => (e ? no(new Error(`Архив ${file.name} не открылся. Подойдёт обычный ZIP без пароля.`)) : ok(r))),
  );
  return { folder: file.name.replace(/\.zip$/i, '').slice(0, 60), files: Object.entries(out).map(([path, bytes]) => new File([bytes as BlobPart], path.split('/').pop()!)) };
}
