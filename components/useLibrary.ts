'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client';
import type { Library } from '@/lib/store';

const REST = 2500; // чаще этого библиотеку не перечитываем, даже если картинки сыплются пачкой

/** Оставляет прежние объекты там, где ничего не изменилось: тогда и перерисовывать нечего. */
function merge(old: Library, next: Library): Library {
  const was = new Map(old.refs.map((r) => [r.id, r]));
  return { ...next, refs: next.refs.map((r) => { const o = was.get(r.id); return o && JSON.stringify(o) === JSON.stringify(r) ? o : r; }) };
}

export function useLibrary(first: Library, active: boolean, watching: boolean) {
  const [lib, setLib] = useState(first);
  const seen = useRef('');
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(async () => {
    // Два запроса сразу не нужны, но после действия человека ответ должен быть свежим.
    if (flight.current) await flight.current.catch(() => {});
    last.current = Date.now();
    const run = api<Library>('/api/library').then((next) => { seen.current = `${next.refs.length}/${next.refs.filter((r) => r.status === 'ready').length}`; setLib((old) => merge(old, next)); });
    flight.current = run;
    try { await run; } finally { if (flight.current === run) flight.current = null; }
  }, []);
  /** Для потока мелких изменений: сколько бы раз ни позвали, запрос уйдёт один. */
  const refreshSoon = useCallback(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => { timer.current = null; void refresh().catch(() => {}); }, Math.max(200, last.current + REST - Date.now()));
  }, [refresh]);

  const pending = lib.refs.filter((r) => r.status !== 'ready').length;
  const started = active || lib.tags.length > 0;
  useEffect(() => {
    if (!started) return;
    const look = async () => {
      if (document.hidden) return;
      const p = await api<{ total: number; ready: number }>('/api/progress').catch(() => null);
      if (p && `${p.total}/${p.ready}` !== seen.current) refreshSoon();
    };
    const back = () => refreshSoon();
    const t = setInterval(watching ? back : look, watching ? 3000 : pending ? 2000 : 10_000);
    window.addEventListener('focus', back);
    return () => { clearInterval(t); window.removeEventListener('focus', back); };
  }, [started, pending > 0, watching, refreshSoon]); // eslint-disable-line
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return { lib, refresh, refreshSoon, pending };
}
