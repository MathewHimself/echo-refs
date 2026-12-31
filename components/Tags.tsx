'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, imagesWord, plural } from '@/lib/client';
import type { Library } from '@/lib/store';
import { capital, cleanTag } from '@/lib/vibe';
import { src, Tick } from './bits';

export const Pen = () => <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19z" /></svg>;

type Props = { lib: Library; count: Map<string, number>; act: (run: () => Promise<unknown>) => Promise<boolean>; start: () => Promise<unknown>; onRename: (from: string, to: string) => void };

export function Tags({ lib, count, act, start, onRename }: Props) {
  const [name, setName] = useState('');
  const [draft, setDraft] = useState('');
  const tag = lib.tags.find((t) => t.name === name) ?? [...lib.tags].sort((a, b) => (count.get(b.name) ?? 0) - (count.get(a.name) ?? 0))[0];
  const [edit, setEdit] = useState(tag?.name ?? '');
  useEffect(() => { setEdit(tag?.name ?? ''); setSaid(''); setChoosing(false); }, [tag?.name]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [row, setRow] = useState('');
  const [choosing, setChoosing] = useState(false);
  // Видны только картинки с тегом. Список держим, пока открыт тег: случайно снятую отметку можно вернуть тут же, она лишь побледнеет.
  const has = (r: Library['refs'][number]) => r.tags.includes(tag?.name ?? '');
  const opened = useMemo(() => new Set(lib.refs.filter(has).map((r) => r.id)), [tag?.name, choosing]); // eslint-disable-line
  const visible = useMemo(() => {
    const mine = lib.refs.filter((r) => r.status === 'ready' && (opened.has(r.id) || has(r)));
    return choosing ? [...mine, ...lib.refs.filter((r) => r.status === 'ready' && !opened.has(r.id) && !has(r))] : mine;
  }, [lib.refs, opened, choosing]); // eslint-disable-line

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
  const rename = async (from: string, text: string) => {
    const to = cleanTag(text);
    if (!to || to === from) return setEdit(tag?.name ?? '');
    if (await act(() => api('/api/tags', { name: from, to }, 'PATCH'))) { onRename(from, to); setName(to); } else setEdit(tag?.name ?? '');
  };
  const n = tag ? count.get(tag.name) ?? 0 : 0;

  return (
    <>
      <h1>Теги</h1>
      <p className="lead">Их расставляю я, но только из этого списка. Любой можно переименовать карандашом, я продолжу его узнавать. Свой тег покажи на трёх картинках, дальше он будет ставиться сам.</p>
      <div className="tags">
        <div>
          <form onSubmit={(e) => { e.preventDefault(); void create(); }}>
            <input className="field" aria-label="Новый тег" placeholder="Новый тег" maxLength={40} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <button className="btn black" type="submit">Создать</button>
          </form>
          {lib.tags.map((t) => (
            <div key={t.name} className={`tag${t === tag ? ' on' : ''}`}>
              {row === t.name ? (
                <input autoFocus aria-label={`Новое название тега «${t.name}»`} maxLength={40} defaultValue={t.name} onFocus={(e) => e.target.select()}
                  onBlur={(e) => { setRow(''); void rename(t.name, e.target.value); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = t.name; e.currentTarget.blur(); } }} />
              ) : (
                <>
                  <button className="name" aria-pressed={t === tag} onClick={() => setName(t.name)} onDoubleClick={() => setRow(t.name)}>{t.name}<span>{t.muted ? 'не в поиске' : count.get(t.name) ?? 0}</span></button>
                  <button className="pen" aria-label={`Переименовать тег «${t.name}»`} onClick={() => { setName(t.name); setRow(t.name); }}><Pen /></button>
                </>
              )}
            </div>
          ))}
        </div>
        <div>
          {tag && (
            <>
              <div className="row" style={{ gap: '10px 20px' }}>
                <input className="tagname" aria-label="Название тега" maxLength={40} value={edit} onChange={(e) => setEdit(e.target.value)} onBlur={() => tag && rename(tag.name, edit)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
                <label className="check"><input type="checkbox" checked={!tag.muted} onChange={() => act(() => api('/api/tags', { name: tag.name, muted: !tag.muted }, 'PATCH'))} />Учитывать в поиске</label>
                <button className="link" onClick={() => act(() => api('/api/tags', { name: tag.name }, 'DELETE'))}>Удалить тег</button>
              </div>
              {lib.refs.length > 0 && (tag.examples >= 3
                ? <div className="row" style={{ marginTop: 10 }}><button className="btn" disabled={busy} onClick={spread}>{busy ? 'Ищу' : 'Найти похожие'}</button><span className="soft small" role="status">{said || 'Поставлю тег картинкам, похожим на твои отметки.'}</span></div>
                : !tag.known && <p className="small" style={{ marginTop: 10 }}>Покажи пример: добавь {3 - tag.examples} {plural(3 - tag.examples, 'картинку', 'картинки', 'картинок')}{tag.examples ? ' ещё' : ''}, и я найду остальные.</p>)}
              <p className="soft small" style={{ marginTop: 14 }}>{!lib.refs.length ? 'Картинок пока нет. Добавь их, и я расставлю теги.' : choosing ? 'Отметь картинки, которым подходит этот тег.' : n ? `${imagesWord(n)} с этим тегом. Нажми на картинку, чтобы снять его.` : 'Пока ни одной картинки с этим тегом.'}</p>
              {lib.refs.length > 0 && <button className={choosing ? 'btn' : 'btn grey'} style={{ marginTop: 12 }} onClick={() => setChoosing(!choosing)}>{choosing ? 'Готово' : 'Добавить картинки'}</button>}
              <div className={`squares${choosing ? ' pickable' : ''}`}>
                {visible.map((r) => {
                  const on = r.tags.includes(tag.name);
                  return <button key={r.id} className={`square${on ? ' on' : ''}`} aria-pressed={on} aria-label={capital(r.why)} onClick={() => act(() => api(`/api/refs/${r.id}`, { tags: on ? r.tags.filter((t) => t !== tag.name) : [...r.tags, tag.name] }, 'PATCH'))}><img src={src(r.id)} alt="" loading="lazy" />{on && choosing && <Tick />}</button>;
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
