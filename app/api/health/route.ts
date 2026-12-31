import { NextResponse } from 'next/server';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const [r] = await q<{ queued: number }>(`select count(*)::int queued from refs where status <> 'ready'`);
    return NextResponse.json({ ok: true, queued: r.queued });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
