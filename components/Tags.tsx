'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, imagesWord, plural } from '@/lib/client';
import type { Library } from '@/lib/store';
import { capital, cleanTag } from '@/lib/vibe';
import { src, Tick } from './bits';

type Props = { lib: Library; count: Map<string, number>; act: (run: () => Promise<unknown>) => Promise<boolean>; start: () => Promise<unknown>; onRename: (from: string, to: string) => void };

export function Tags({ lib, count, act, start, onRename }: Props) {
  const [name, setName] = useState('');
  const [draft, setDraft] = useState('');
  const tag = lib.tags.find((t) => t.name === name) ?? [...lib.tags].sort((a, b) => (count.get(b.name) ?? 0) - (count.get(a.name) ?? 0))[0];
  const [edit, setEdit] = useState(tag?.name ?? '');
  useEffect(() => { setEdit(tag?.name ?? ''); setSaid(''); }, [tag?.name]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  // Порядок держим, пока открыт один тег: картинка не должна прыгать из-под пальца после отметки.
  const order = useMemo(() => [...lib.refs].sort((a, b) => Number(b.tags.includes(tag?.name ?? '')) - Number(a.tags.includes(tag?.name ?? ''))).map((r) => r.id), [tag?.name, lib.refs.length]); // eslint-disable-line
  const by = new Map(lib.refs.map((r) => [r.id, r]));

  const create = async () => {
    const t = cleanTag(draft);
    if (t && await act(async () => { await start(); await api('/api/tags', { name: t }); })) { setName(t); setDraft(''); }
  };
  const spread = async () => {
    if (!tag) return;
    setBusy(true);
    await act(async () => { const { added } = await api<{ added: number }>('/api/tags/spread', { name: tag.name }); setSaid(added ? `Добавил ${imagesWord(added)}. Лишние сними.` : 'Больше похожих не нашлось.'); });
    setBusy(false);
  };
  const rename = async () => {
    const to = cleanTag(edit);
    if (!tag || !to || to === tag.name) return setEdit(tag?.name ?? '');
    if (await act(() => api('/api/tags', { name: tag.name, to }, 'PATCH'))) { onRename(tag.name, to); setName(to); } else setEdit(tag.name);
  };
  const n = tag ? count.get(tag.name) ?? 0 : 0;

  return (
    <>
      <h1>Теги</h1>
      <p className="lead">Их расставляю я, но только из этого списка. Свой тег покажи на трёх картинках, дальше он будет ставиться сам.</p>
      <div className="tags">
        <div>
          <form onSubmit={(e) => { e.preventDefault(); void create(); }}>
            <input className="field" aria-label="Новый тег" placeholder="Новый тег" maxLength={40} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button className="btn black" type="submit">Создать</button>
          </form>
          {lib.tags.map((t) => <button key={t.name} className={`tag${t === tag ? ' on' : ''}`} aria-pressed={t === tag} onClick={() => setName(t.name)}>{t.name}<span>{t.muted ? 'не в поиске' : count.get(t.name) ?? 0}</span></button>)}
        </div>
        <div>
          {tag && (
            <>
              <div className="row" style={{ gap: '10px 20px' }}>
                <input className="tagname" aria-label="Название тега" maxLength={40} value={edit} onChange={(e) => setEdit(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                <label className="check"><input type="checkbox" checked={!tag.muted} onChange={() => act(() => api('/api/tags', { name: tag.name, muted: !tag.muted }, 'PATCH'))} />Учитывать в поиске</label>
                <button className="link" onClick={() => act(() => api('/api/tags', { name: tag.name }, 'DELETE'))}>Удалить тег</button>
              </div>
              {lib.refs.length > 0 && (tag.examples >= 3
                ? <div className="row" style={{ marginTop: 10 }}><button className="btn" disabled={busy} onClick={spread}>{busy ? 'Ищу' : 'Найти похожие'}</button><span className="soft small" role="status">{said || 'Поставлю тег картинкам, похожим на твои отметки.'}</span></div>
                : !tag.known && <p className="small" style={{ marginTop: 10 }}>Покажи пример: отметь {3 - tag.examples} {plural(3 - tag.examples, 'картинку', 'картинки', 'картинок')}{tag.examples ? ' ещё' : ''}, и я найду остальные.</p>)}
              <p className="soft small" style={{ marginTop: 14 }}>{!lib.refs.length ? 'Картинок пока нет. Добавь их, и я расставлю теги.' : n ? `${imagesWord(n)} с этим тегом. Нажми на картинку, чтобы добавить или снять тег.` : 'Пока ни одной картинки. Отметь подходящие ниже.'}</p>
              <div className="squares">
                {order.flatMap((id) => by.get(id) ?? []).filter((r) => r.status === 'ready').map((r) => {
                  const on = r.tags.includes(tag.name);
                  return <button key={r.id} className={`square${on ? ' on' : ''}`} aria-pressed={on} aria-label={capital(r.why)} onClick={() => act(() => api(`/api/refs/${r.id}`, { tags: on ? r.tags.filter((t) => t !== tag.name) : [...r.tags, tag.name] }, 'PATCH'))}><img src={src(r.id)} alt="" loading="lazy" />{on && <Tick s={14} />}</button>;
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
