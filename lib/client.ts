/** Запрос к API. Ошибку сервера или сети превращает в текст, который можно показать. */
export async function api<T = unknown>(url: string, data?: unknown, method = data === undefined ? 'GET' : 'POST'): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      ...(data instanceof FormData ? { body: data } : data === undefined ? {} : { body: JSON.stringify(data), headers: { 'content-type': 'application/json' } }),
    });
  } catch {
    throw new Error('Нет связи с сервером. Проверь интернет и попробуй ещё раз.');
  }
  const out = await res.json().catch(() => null);
  if (!res.ok) throw new Error(out?.error ?? 'Что-то сломалось у нас. Попробуй ещё раз.');
  return out as T;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
}
export const count = (n: number, one: string, few: string, many: string) => `${n} ${plural(n, one, few, many)}`;
export const refsWord = (n: number) => count(n, 'референс', 'референса', 'референсов');
export const imagesWord = (n: number) => count(n, 'картинка', 'картинки', 'картинок');
