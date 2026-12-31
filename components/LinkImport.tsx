'use client';
import { useState } from 'react';
import { api, imagesWord } from '@/lib/client';
import type { Found, Look } from '@/lib/import';
import { Tick } from './bits';

const SMALL = 200;

export function LinkImport({ onStart, onTake, onOpen }: { onStart: () => Promise<unknown>; onTake: (title: string, list: Found[]) => void; onOpen: (open: boolean) => void }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [found, setFound] = useState<Look | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [gone, setGone] = useState<Set<string>>(new Set());

  const look = async () => {
    if (!link.trim()) return;
    setBusy(true); setError('');
    try {
      await onStart();
      setFound(await api<Look>('/api/import', { url: link })); setOff(new Set()); setGone(new Set()); onOpen(true);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const toggle = (url: string) => setOff((s) => { const n = new Set(s); if (!n.delete(url)) n.add(url); return n; });
  const hide = (url: string) => setGone((s) => new Set(s).add(url));

  if (!found) return (
    <form onSubmit={(e) => { e.preventDefault(); void look(); }}>
      <label htmlFor="link" style={{ display: 'block', marginBottom: 8, fontSize: 15 }}>Канал Are.na или страница сайта</label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input id="link" className="field" placeholder="are.na/имя/канал или studio.com/case" value={link} onChange={(e) => { setLink(e.target.value); setError(''); }} />
        <button className="btn black" disabled={busy} type="submit">{busy ? 'Смотрю' : 'Найти'}</button>
      </div>
      {error && <p className="bad small" role="alert" style={{ marginTop: 8 }}>{error}</p>}
    </form>
  );

  const shown = found.images.filter((i) => !gone.has(i.url));
  const chosen = shown.filter((i) => !off.has(i.url));
  return (
    <>
      <div>
        <h3 style={{ fontSize: 17, fontWeight: 400, lineHeight: 1.3 }}>{found.title}</h3>
        <p className="soft small">{shown.length ? `${imagesWord(shown.length)}${found.more ? ', это первая часть' : ''}. Сними лишние.` : 'Крупных картинок здесь нет.'}</p>
      </div>
      <div className="picks">
        {shown.map((i) => {
          const on = !off.has(i.url);
          return (
            <button key={i.url} className={`square${on ? ' on' : ''}`} aria-pressed={on} aria-label="Картинка" onClick={() => toggle(i.url)}>
              <img src={i.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" onLoad={(e) => { const t = e.currentTarget; if (!i.width && Math.min(t.naturalWidth, t.naturalHeight) < SMALL) hide(i.url); }} />
              {on && <Tick s={14} />}
            </button>
          );
        })}
      </div>
      <div className="row">
        <button className="btn big" style={{ flex: 1 }} disabled={!chosen.length} onClick={() => { onTake(found.title, chosen); setFound(null); setLink(''); onOpen(false); }}>{chosen.length ? `Забрать ${chosen.length}` : 'Ничего не выбрано'}</button>
        <button className="btn big grey" onClick={() => { setFound(null); onOpen(false); }}>Другая ссылка</button>
      </div>
    </>
  );
}
