'use client';
import { useRef, useState, type ClipboardEvent } from 'react';
import { api, imagesWord } from '@/lib/client';
import type { Found, Look } from '@/lib/import';
import { Tick } from './bits';

export type Batch = { title: string; images: Found[] };
type Row = { key: number; url: string; error: string };

const SMALL = 200, MAX_LINKS = 10;
const X = () => <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>;
const Plus = () => <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>;

/** Складывает находки с одним названием вместе и убирает картинки, которые встретились по двум ссылкам. */
function group(looks: Look[]): (Batch & { more: boolean })[] {
  const out = new Map<string, Batch & { more: boolean }>(), seen = new Set<string>();
  for (const l of looks) {
    const g = out.get(l.title) ?? { title: l.title, images: [], more: false };
    for (const i of l.images) if (!seen.has(i.url)) { seen.add(i.url); g.images.push(i); }
    g.more ||= l.more;
    if (g.images.length) out.set(l.title, g);
  }
  return [...out.values()];
}

export function LinkImport({ onStart, onTake, onOpen }: { onStart: () => Promise<unknown>; onTake: (list: Batch[]) => void; onOpen: (open: boolean) => void }) {
  const next = useRef(1);
  const row = (url = ''): Row => ({ key: next.current++, url, error: '' });
  const [rows, setRows] = useState<Row[]>([{ key: 0, url: '', error: '' }]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [found, setFound] = useState<(Batch & { more: boolean })[] | null>(null);
  const [failed, setFailed] = useState<Row[]>([]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [gone, setGone] = useState<Set<string>>(new Set());

  const full = rows.filter((r) => r.url.trim());
  const edit = (key: number, url: string) => { setError(''); setRows((old) => old.map((r) => (r.key === key ? { ...r, url, error: '' } : r))); };
  /** Вставили сразу список ссылок: раскладываем по строкам. */
  const paste = (e: ClipboardEvent, key: number) => {
    const list = e.clipboardData.getData('text').split(/[\s,;]+/).filter((s) => /[^.]\.[^.]/.test(s));
    if (list.length < 2) return;
    e.preventDefault();
    const fresh = list.map((u) => row(u));
    setRows((old) => old.flatMap((r) => (r.key === key ? (r.url.trim() ? [r, ...fresh] : fresh) : [r])).slice(0, MAX_LINKS));
  };

  const look = async () => {
    if (!full.length || busy) return;
    setError('');
    const looks: Look[] = [], bad: Row[] = [];
    try {
      setBusy('Смотрю');
      await onStart();
      // По очереди, чтобы не упираться в лимит запросов Are.na. Сбой одной ссылки не мешает остальным.
      for (const [i, r] of full.entries()) {
        if (full.length > 1) setBusy(`Смотрю ${i + 1} из ${full.length}`);
        try { looks.push(await api<Look>('/api/import', { url: r.url })); } catch (e) { bad.push({ ...r, error: (e as Error).message }); }
      }
      setRows(full.map((r) => bad.find((b) => b.key === r.key) ?? { ...r, error: '' }));
      if (looks.length) { setFound(group(looks)); setFailed(bad); setOff(new Set()); setGone(new Set()); onOpen(true); }
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };
  const toggle = (url: string) => setOff((s) => { const n = new Set(s); if (!n.delete(url)) n.add(url); return n; });
  const hide = (url: string) => setGone((s) => new Set(s).add(url));

  if (!found) return (
    <form className="links" onSubmit={(e) => { e.preventDefault(); void look(); }}>
      <p>Канал или блок Are.na, страница сайта</p>
      {rows.map((r, i) => (
        <div key={r.key}>
          <div className="link-row">
            <input id={i ? undefined : 'link'} aria-label={`Ссылка ${i + 1}`} aria-invalid={Boolean(r.error)} autoFocus={i > 0} disabled={Boolean(busy)} placeholder={i ? 'Ещё ссылка' : 'are.na/имя/канал или studio.com/case'} value={r.url} onChange={(e) => edit(r.key, e.target.value)} onPaste={(e) => paste(e, r.key)} />
            {rows.length > 1 && <button type="button" disabled={Boolean(busy)} aria-label={`Убрать ссылку ${i + 1}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><X /></button>}
          </div>
          {r.error && <p className="bad small" role="alert">{r.error}</p>}
        </div>
      ))}
      {error && <p className="bad small" role="alert">{error}</p>}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="plus" aria-label="Добавить ещё ссылку" title="Добавить ещё ссылку" disabled={Boolean(busy) || rows.length >= MAX_LINKS} onClick={() => setRows([...rows, row()])}><Plus /></button>
        <button className="btn black" disabled={Boolean(busy) || !full.length} type="submit">{busy || 'Найти'}</button>
      </div>
    </form>
  );

  const parts = found.map((g) => ({ ...g, images: g.images.filter((i) => !gone.has(i.url)) })).filter((g) => g.images.length);
  const total = parts.reduce((n, g) => n + g.images.length, 0);
  const chosen = parts.map((g) => ({ title: g.title, images: g.images.filter((i) => !off.has(i.url)) })).filter((g) => g.images.length);
  const count = chosen.reduce((n, g) => n + g.images.length, 0);
  return (
    <>
      <p className="soft small">{total ? `${imagesWord(total)}. Сними лишние.` : 'Крупных картинок здесь нет.'}</p>
      {failed.map((r) => <p key={r.key} className="bad small" role="alert" style={{ overflowWrap: 'anywhere' }}>{r.url}: {r.error}</p>)}
      <div className="found">
        {parts.map((g) => (
          <section key={g.title}>
            <h3>{g.title} <span className="soft">{g.images.length}{g.more ? ', это первая часть' : ''}</span></h3>
            <div className="picks pickable">
              {g.images.map((i) => {
                const on = !off.has(i.url);
                return (
                  <button key={i.url} className={`square${on ? ' on' : ''}`} aria-pressed={on} aria-label="Картинка" onClick={() => toggle(i.url)}>
                    <img src={i.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" onLoad={(e) => { const t = e.currentTarget; if (!i.width && Math.min(t.naturalWidth, t.naturalHeight) < SMALL) hide(i.url); }} />
                    {on && <Tick />}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <div className="row">
        <button className="btn big" style={{ flex: 1 }} disabled={!count} onClick={() => { onTake(chosen); setFound(null); onOpen(false); }}>{count ? `Забрать ${count}` : 'Ничего не выбрано'}</button>
        <button className="btn big grey" onClick={() => { setFound(null); onOpen(false); }}>К ссылкам</button>
      </div>
    </>
  );
}
