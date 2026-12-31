'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

export const src = (id: string) => `/api/images/${id}`;
export const Tick = () => (
  <span className="tick"><svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.500l4.500 4.500L19 7.500" /></svg></span>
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

/** Длительность и ход панели. Те же числа стоят в globals.css у .side. */
export const MOVE = 260;
const EASE = 'cubic-bezier(.4, 0, .2, 1)', GAP = 14;
/** Поля экрана вместе с открытой панелью: 40 слева и 412 справа. */
const TAKEN = 452;

/** Плавно показывает и прячет боковую панель: содержимое живёт, пока она не уехала. */
export function Side({ open, children }: { open: boolean; children: ReactNode }) {
  const last = useRef(children);
  const [alive, setAlive] = useState(open);
  if (open) last.current = children;
  if (open && !alive) setAlive(true);
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => setAlive(false), MOVE);
    return () => clearTimeout(t);
  }, [open]);
  if (!open && !alive) return null;
  return <div className={`side${open ? '' : ' out'}`} inert={!open}>{last.current}</div>;
}

type Item = { id: string; width: number; height: number };
/** beside: рядом бывает панель. Колонок сразу столько, сколько поместится с ней, и при её появлении сетка только сжимается. */
type Props<T> = { items: T[]; target: number; extra?: number; beside?: boolean; children: (item: T) => ReactNode };
type Spot = { x: number; y: number; w: number; h: number };

/** Раскладка по колонкам: каждая картинка идёт в самую короткую, порядок читается слева направо. */
function columns<T extends Item>(items: T[], n: number, extra: number) {
  const cols = Array.from({ length: n }, () => ({ h: 0, items: [] as T[] }));
  for (const i of items) {
    const c = cols.reduce((a, b) => (b.h < a.h - 0.01 ? b : a));
    c.h += i.height / i.width + extra;
    c.items.push(i);
  }
  return cols;
}
const fit = (width: number, target: number) => Math.max(2, Math.round(width / target));

export function Masonry<T extends Item>(p: Props<T>) {
  return p.extra ? <Captioned {...p} extra={p.extra} /> : <Wall {...p} />;
}

/** Картинки с подписями: высота подписи заранее неизвестна, поэтому колонки обычные. */
function Captioned<T extends Item>({ items, target, extra, children }: Props<T> & { extra: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(4);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setN(fit(el.clientWidth, target)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [target]);
  return <div className="cols" ref={ref}>{columns(items, n, extra).map((c, k) => <div className="col" key={k}>{c.items.map((i) => <div key={i.id}>{children(i)}</div>)}</div>)}</div>;
}

/** Только картинки: места считаем сами, поэтому при смене числа колонок они переезжают, а не создаются заново. */
function Wall<T extends Item>({ items, target, beside, children }: Props<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const [{ width, n }, setSize] = useState({ width: 0, n: 1 });
  const old = useRef<{ width: number; screen: number; top: number; spots: Map<string, Spot> }>({ width: 0, screen: 0, top: 0, spots: new Map() });
  const { spots, height } = useMemo(() => {
    const w = (width - GAP * (n - 1)) / n, map = new Map<string, Spot>();
    let tall = 0;
    if (width) columns(items, n, 0).forEach((c, k) => {
      let y = 0;
      for (const i of c.items) { const h = (w * i.height) / i.width; map.set(i.id, { x: k * (w + GAP), y, w, h }); y += h + GAP; }
      tall = Math.max(tall, y - GAP);
    });
    return { spots: map, height: tall };
  }, [items, width, n]);

  useLayoutEffect(() => {
    const el = ref.current!;
    const size = () => {
      const width = el.clientWidth, main = el.closest('main');
      const next = { width, n: fit(beside && main && window.innerWidth > 860 ? main.clientWidth - TAKEN : width, target) };
      setSize((s) => (s.width === next.width && s.n === next.n ? s : next));
    };
    size();
    // Перекладываем в том же кадре, в котором изменилась ширина, иначе мелькнёт старая раскладка.
    const ro = new ResizeObserver(() => flushSync(size));
    ro.observe(el);
    return () => ro.disconnect();
  }, [beside, target]);

  useLayoutEffect(() => {
    const was = old.current, el = ref.current!, main = el.closest('main');
    const now = el.getBoundingClientRect().top + (main?.scrollTop ?? 0);
    old.current = { width, screen: window.innerWidth, top: now, spots };
    // Двигаем плавно, только когда место заняла панель. Если тянут край окна, раскладка просто следует за ним.
    if (!main || !was.width || was.width === width || was.screen !== window.innerWidth) return;
    const box = main.getBoundingClientRect(), before = main.scrollTop, moved = now - was.top, top = was.top - before;
    // Картинка, на которую нажали, остаётся на своей высоте. Если нажали не на неё, держим первую видимую.
    if (before > 0) {
      const hit = document.activeElement?.closest<HTMLElement>('[data-spot]');
      const id = hit && el.contains(hit) ? hit.dataset.spot! : [...was.spots].find(([k, s]) => spots.has(k) && top + s.y + s.h > box.top)?.[0];
      const a = id && was.spots.get(id), b = id && spots.get(id);
      if (a && b) main.scrollTop = before + moved + b.y - a.y;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const shift = main.scrollTop - before;
    for (const node of el.children) {
      const id = (node as HTMLElement).dataset.spot!, a = was.spots.get(id), b = spots.get(id);
      node.getAnimations().forEach((x) => x.cancel());
      if (!a || !b) continue;
      const from = top + a.y, to = top + moved + b.y - shift;
      if ((from > box.bottom && to > box.bottom) || (from + a.h < box.top && to + b.h < box.top)) continue;
      node.animate([{ transform: `translate(${a.x - b.x}px, ${from - to}px) scale(${a.w / b.w})` }, { transform: 'none' }], { duration: MOVE, easing: EASE });
    }
  }, [spots, width]);

  return (
    <div className="wall" ref={ref} style={{ height }}>
      {width > 0 && items.map((i) => { const s = spots.get(i.id)!; return <div key={i.id} data-spot={i.id} style={{ left: s.x, top: s.y, width: s.w }}>{children(i)}</div>; })}
    </div>
  );
}
