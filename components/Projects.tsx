'use client';
import { useMemo, useState } from 'react';
import { api, imagesWord } from '@/lib/client';
import type { Collection, Library, Ref } from '@/lib/store';
import { recommend } from '@/lib/vibe';
import { Masonry, src } from './bits';
import { Pen } from './Tags';
import { Tile } from './Tile';

type Props = {
  lib: Library; ready: Ref[]; count: Map<string, number>; act: (run: () => Promise<unknown>) => Promise<boolean>;
  say: (text: string) => void; onPlugin: () => void; onAdd: () => void; top: () => void;
};
const NEW = 'new';

export function Projects(p: Props) {
  const [open, setOpen] = useState('');
  const go = (id: string) => { setOpen(id); p.top(); };
  const project = p.lib.collections.find((c) => c.id === open);
  if (open === NEW) return <Create {...p} onDone={go} />;
  if (project) return <Folder key={project.id} {...p} project={project} onBack={() => go('')} />;

  const list = p.lib.collections;
  return (
    <>
      <div className="top" style={{ marginBottom: 0 }}>
        <div>
          <h1>{list.length ? 'Проекты' : 'Собери референсы под проект'}</h1>
          <p className="lead">{list.length ? 'Папки видны и в плагине Figma, на вкладке «Выложить».' : 'Назови проект и выбери теги. Я подберу подходящее из библиотеки, а ты оставишь нужное.'}</p>
        </div>
        <button className="btn" onClick={() => go(NEW)}>Новый проект</button>
      </div>
      <div className="folders">
        {list.map((c) => (
          <button key={c.id} className="folder" onClick={() => go(c.id)}>
            <span className="four">{[0, 1, 2, 3].map((i) => (c.refs[i] ? <img key={i} src={src(c.refs[i])} alt="" loading="lazy" /> : <span key={i} />))}</span>
            <b>{c.name}</b>
            <small>{c.refs.length ? imagesWord(c.refs.length) : 'Пока пусто'}</small>
          </button>
        ))}
      </div>
    </>
  );
}

function TagPicker({ lib, count, value, onChange }: { lib: Library; count: Map<string, number>; value: string[]; onChange: (tags: string[]) => void }) {
  // Выбранный тег не прячем, даже если картинок с ним уже не осталось.
  const list = lib.tags.filter((t) => count.has(t.name) || value.includes(t.name)).sort((a, b) => (count.get(b.name) ?? 0) - (count.get(a.name) ?? 0));
  return (
    <div className="wrap">
      {list.map((t) => { const on = value.includes(t.name); return <button key={t.name} className={`pill${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== t.name) : [...value, t.name])}>{t.name}<span>{count.get(t.name) ?? 0}</span></button>; })}
    </div>
  );
}

function Create({ lib, ready, count, act, say, onAdd, onDone }: Props & { onDone: (id: string) => void }) {
  const [name, setName] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const found = useMemo(() => recommend(ready, tags), [ready, tags]);
  const chosen = found.filter((r) => !off.includes(r.id));

  const create = async () => {
    setBusy(true);
    let id = '';
    const done = await act(async () => { id = (await api<{ id: string }>('/api/collections', { name, tags, refs: chosen.map((r) => r.id) })).id; });
    setBusy(false);
    if (done) { say(`Папка «${name.trim()}» готова`); onDone(id); }
  };

  return (
    <>
      <button className="link" onClick={() => onDone('')}>Назад к проектам</button>
      <h1>Новый проект</h1>
      {!ready.length ? (
        <>
          <p className="lead" style={{ marginBottom: 24 }}>Подбирать пока не из чего: в библиотеке нет картинок.</p>
          <button className="btn" onClick={onAdd}>Добавить картинки</button>
        </>
      ) : (
        <>
          <div className="form">
            <input className="field" autoFocus aria-label="Название проекта" placeholder="Название проекта" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            <div>
              <h2>Какое ощущение нужно</h2>
              <TagPicker lib={lib} count={count} value={tags} onChange={(t) => { setTags(t); setOff([]); }} />
            </div>
          </div>
          {tags.length > 0 && (
            <>
              <div className="part">
                <h2>Подходит: {found.length}</h2>
                <p className="soft small" style={{ marginBottom: 16 }}>Сними то, что не нужно.</p>
                <Masonry items={found} target={210}>{(r) => <Tile r={r} on={!off.includes(r.id)} onPick={(id) => setOff((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]))} />}</Masonry>
              </div>
              <div className="bar">
                <button className="btn big" disabled={busy || !name.trim() || !chosen.length} onClick={create}>{busy ? 'Создаю' : 'Создать папку'}</button>
                <span className="soft" role="status">{!name.trim() ? 'Осталось назвать проект' : chosen.length ? `Войдёт ${imagesWord(chosen.length)}` : 'Оставь хотя бы одну картинку'}</span>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}

function Folder({ lib, ready, count, act, project, onPlugin, onBack }: Props & { project: Collection; onBack: () => void }) {
  const [edit, setEdit] = useState(false);
  const [sure, setSure] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const by = useMemo(() => new Map(lib.refs.map((r) => [r.id, r])), [lib.refs]);
  const inside = project.refs.flatMap((id) => by.get(id) ?? []);
  const more = useMemo(() => recommend(ready.filter((r) => !project.refs.includes(r.id)), project.tags, 18), [ready, project]);
  const change = (data: { name?: string; tags?: string[]; refs?: string[] }) => act(() => api(`/api/collections/${project.id}`, data, 'PATCH'));
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <>
      <button className="link" onClick={onBack}>Назад к проектам</button>
      <div className="title">
        {edit ? (
          <input autoFocus aria-label="Название проекта" maxLength={80} defaultValue={project.name} onFocus={(e) => e.target.select()}
            onBlur={(e) => { const name = e.target.value.trim(); setEdit(false); if (name && name !== project.name) void change({ name }); }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = project.name; e.currentTarget.blur(); } }} />
        ) : (
          <><h1>{project.name}</h1><button className="pen" aria-label="Переименовать проект" onClick={() => setEdit(true)}><Pen /></button></>
        )}
      </div>
      <p className="lead">{inside.length ? `${imagesWord(inside.length)}. ` : 'Папка пустая. '}{lib.plugin ? 'Выложить на холст можно из плагина.' : <button className="link" style={{ minHeight: 0, fontSize: 'inherit' }} onClick={onPlugin}>Подключить плагин Figma</button>}</p>

      {inside.length > 0 && (
        <div className="part">
          <Masonry items={inside} target={210}>{(r) => <Tile r={r} on={sel.includes(r.id)} onPick={toggle} />}</Masonry>
        </div>
      )}
      <div className="part">
        <h2>Теги проекта</h2>
        <TagPicker lib={lib} count={count} value={project.tags} onChange={(tags) => change({ tags })} />
      </div>
      {more.length > 0 && (
        <div className="part">
          <h2>Ещё подходит</h2>
          <p className="soft small" style={{ marginBottom: 16 }}>Нажми на картинку, и она переедет в папку.</p>
          <Masonry items={more} target={150}>{(r) => <Tile r={r} on={false} onPick={(id) => void change({ refs: [...project.refs, id] })} />}</Masonry>
        </div>
      )}
      <div className="part">
        {sure ? (
          <div className="row" role="alertdialog" aria-label="Подтверждение удаления">
            <span style={{ flexBasis: '100%' }}>Удалить проект? Картинки останутся в библиотеке.</span>
            <button className="btn black" onClick={async () => { if (await act(() => api(`/api/collections/${project.id}`, undefined, 'DELETE'))) onBack(); }}>Удалить</button>
            <button className="btn grey" onClick={() => setSure(false)}>Оставить</button>
          </div>
        ) : <button className="link" onClick={() => setSure(true)}>Удалить проект</button>}
      </div>
      {sel.length > 0 && (
        <div className="bar">
          <button className="btn black" onClick={async () => { if (await change({ refs: project.refs.filter((id) => !sel.includes(id)) })) setSel([]); }}>Убрать из проекта</button>
          <span className="soft" role="status">{imagesWord(sel.length)}, в библиотеке останутся</span>
        </div>
      )}
    </>
  );
}
