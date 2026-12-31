'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export const src = (id: string) => `/api/images/${id}`;
export const Tick = ({ s = 18 }: { s?: number }) => (
  <span className="tick"><svg aria-hidden width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg></span>
);

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="sheet">
        <header>
          <h2>{title}</h2>
          <button className="close" aria-label="Закрыть" onClick={() => ref.current?.close()}><svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Раскладка по колонкам: каждая картинка идёт в самую короткую, порядок читается слева направо. */
export function Masonry<T extends { id: string; width: number; height: number }>({ items, target, extra = 0, children }: { items: T[]; target: number; extra?: number; children: (item: T) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(4);
  useEffect(() => {
    const el = ref.current!;
    const fit = () => setN(Math.max(2, Math.round(el.clientWidth / target)));
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [target]);
  const cols = Array.from({ length: n }, () => ({ h: 0, items: [] as T[] }));
  for (const i of items) {
    const c = cols.reduce((a, b) => (b.h < a.h - 0.01 ? b : a));
    c.h += i.height / i.width + extra;
    c.items.push(i);
  }
  return <div className="cols" ref={ref}>{cols.map((c, k) => <div className="col" key={k}>{c.items.map((i) => <div key={i.id}>{children(i)}</div>)}</div>)}</div>;
}
