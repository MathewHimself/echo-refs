import { NextResponse } from 'next/server';
import type { z } from 'zod';
import { currentUser, FullError, pluginUser, type User } from './store';

/** Ошибка, текст которой можно показать человеку. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function body<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, 'Проверь данные');
  return parsed.data;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function uuid(s: string): string {
  if (!UUID.test(s)) throw new HttpError(404, 'Не нашёл');
  return s;
}

/** Окно плагина живёт в чужом домене без cookie, поэтому доступ открыт всем адресам, но только по ключу. */
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-max-age': '86400' };
export const preflight = () => new Response(null, { status: 204, headers: CORS });

type Handler<P> = (req: Request, user: User, params: P) => Promise<unknown>;
function wrap<P>(fn: Handler<P>, who: (req: Request) => Promise<User | null>, denied: string, headers: Record<string, string>) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers });
    try {
      const user = await who(req);
      if (!user) return fail(401, denied);
      const out = await fn(req, user, await ctx.params);
      if (!(out instanceof Response)) return NextResponse.json(out ?? { ok: true }, { headers });
      Object.entries(headers).forEach(([k, v]) => out.headers.set(k, v));
      return out;
    } catch (e) {
      if (e instanceof HttpError) return fail(e.status, e.message);
      if (e instanceof FullError) return fail(409, e.message);
      console.error('[api]', e);
      return fail(500, 'Что-то сломалось у нас. Попробуй ещё раз.');
    }
  };
}
/** Запросы сайта: вход по cookie. */
export const route = <P>(fn: Handler<P>) => wrap(fn, () => currentUser(), 'Сессия закончилась. Обнови страницу.', {});
/** Запросы плагина: вход по ключу. */
export const pluginRoute = <P>(fn: Handler<P>) => wrap(fn, pluginUser, 'Ключ не подошёл. Возьми новый на сайте.', CORS);
