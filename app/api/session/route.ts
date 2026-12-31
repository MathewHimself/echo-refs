import { NextResponse } from 'next/server';
import { COOKIE, createUser, currentUser } from '@/lib/store';

/** Библиотека появляется при первом действии, без регистрации. Повторный вызов ничего не меняет. */
export async function POST(req: Request) {
  try {
    if (await currentUser()) return NextResponse.json({ ok: true });
    const res = NextResponse.json({ ok: true });
    const https = (req.headers.get('x-forwarded-proto') ?? new URL(req.url).protocol).startsWith('https');
    res.cookies.set(COOKIE, await createUser(), { httpOnly: true, sameSite: 'lax', secure: https, path: '/', maxAge: 60 * 60 * 24 * 365 });
    return res;
  } catch (e) {
    console.error('[api]', e);
    return NextResponse.json({ error: 'Не получилось создать библиотеку. Попробуй ещё раз.' }, { status: 500 });
  }
}
