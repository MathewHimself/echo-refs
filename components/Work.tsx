'use client';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { imagesWord } from '@/lib/client';
import type { Ref } from '@/lib/store';
import { capital } from '@/lib/vibe';
import { Dialog, src } from './bits';

export type FileRow = { key: string; name: string; state: 'wait' | 'send' | 'hold' | 'done' | 'bad'; id?: string; duplicate?: boolean; error?: string };
export const settled = (f: FileRow) => f.state === 'done' || f.state === 'bad';

const R = 18, LINE = 2 * Math.PI * R;
const ICONS = {
  load: <path d="M12 18.500v-13M6.500 11L12 5.500 17.500 11" />,
  read: <><path d="M4.500 5.500v6l8.500 8.500 6.500-6.500L11 5a1.500 1.500 0 0 0-1-.500H5.500a1 1 0 0 0-1 1z" /><circle cx="8.500" cy="8.500" r=".6" /></>,
};

/** Значок с кольцом прогресса, как у загрузок в браузере. */
export function Ring({ icon, name, done, total, held = false, onClick }: { icon: keyof typeof ICONS; name: string; done: number; total: number; held?: boolean; onClick: () => void }) {
  const label = `${name}: готово ${done} из ${total}${held ? ', связь прервалась, сейчас продолжу' : ''}`;
  return (
    <button className={`ring${held ? ' warn' : ''}`} aria-label={label} title={label} onClick={onClick}>
      <svg aria-hidden width="44" height="44" viewBox="0 0 44 44" fill="none" strokeWidth="3" strokeLinecap="round">
        <circle className="track" cx="22" cy="22" r={R} />
        {done > 0 && <circle className="fill" cx="22" cy="22" r={R} strokeDasharray={LINE} strokeDashoffset={LINE * (1 - done / total)} transform="rotate(-90 22 22)" />}
      </svg>
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round" strokeLinejoin="round">{ICONS[icon]}</svg>
    </button>
  );
}

const Row = ({ id, name, text, bad }: { id?: string; name: string; text: string; bad?: boolean }) => (
  <div className="file">
    <div className="mini">{id && <img src={src(id)} alt="" loading="lazy" />}</div>
    <div><div>{name}</div><div className={`small ${bad ? 'bad' : 'soft'}`}>{text}</div></div>
  </div>
);
const Part = ({ title, n, children }: { title: string; n: number; children: ReactNode }) => (n ? <section><h3>{title} <span className="soft">{n}</span></h3>{children}</section> : null);

export function LoadDialog({ files, onShow, onClose }: { files: FileRow[]; onShow: () => void; onClose: () => void }) {
  const bad = files.filter((f) => f.state === 'bad'), done = files.filter((f) => f.state === 'done');
  const now = [...files.filter((f) => f.state === 'hold'), ...files.filter((f) => f.state === 'send'), ...files.filter((f) => f.state === 'wait')];
  return (
    <Dialog title={now.length ? `Загружено ${done.length} из ${files.length}` : 'Загрузка закончена'} onClose={onClose}>
      <div className="files">
        <Part title="Не получилось" n={bad.length}>{bad.map((f) => <Row key={f.key} name={f.name} text={f.error ?? ''} bad />)}</Part>
        <Part title="В процессе" n={now.length}>{now.map((f) => <Row key={f.key} name={f.name} text={f.state === 'hold' ? 'Прервалось, сейчас попробую ещё раз' : f.state === 'send' ? 'Загружаю' : 'В очереди'} bad={f.state === 'hold'} />)}</Part>
        <Part title="Загружены" n={done.length}>{done.map((f) => <Row key={f.key} id={f.id} name={f.name} text={f.duplicate ? 'Уже была в библиотеке' : 'В библиотеке'} />)}</Part>
      </div>
      {now.length ? <button className="btn big grey" onClick={onClose}>Свернуть</button> : <button className="btn big" onClick={onShow}>{done.length ? 'Показать в библиотеке' : 'Понятно'}</button>}
    </Dialog>
  );
}

/** Помнит, что размечалось с начала пачки: сервер отдаёт только текущее состояние, а кольцу нужна доля. */
export function useReading(refs: Ref[], by: Map<string, Ref>, hold: boolean) {
  const [ids, setIds] = useState<string[]>([]);
  const add = useCallback((id: string) => setIds((old) => (old.includes(id) ? old : [...old, id])), []);
  useEffect(() => {
    const waiting = refs.filter((r) => r.status !== 'ready').map((r) => r.id);
    if (!waiting.length) return;
    setIds((old) => {
      const known = new Set(old), fresh = waiting.filter((id) => !known.has(id));
      if (!fresh.length) return old;
      // Прошлая пачка закончилась, начинаем счёт заново.
      const over = old.length > 0 && old.every((id) => !by.has(id) || by.get(id)!.status === 'ready') && fresh.length === waiting.length;
      return over ? fresh : [...old, ...fresh];
    });
  }, [refs, by]);
  const list = useMemo(() => ids.flatMap((id) => by.get(id) ?? []), [ids, by]);
  const done = list.filter((r) => r.status === 'ready');
  // Всё размечено: значок уходит сам. Если часть картинок ещё не дошла до страницы, ждём подольше.
  const over = ids.length > 0 && !hold && done.length === list.length;
  useEffect(() => {
    if (!over) return;
    const t = setTimeout(() => setIds([]), list.length === ids.length ? 1500 : 6000);
    return () => clearTimeout(t);
  }, [over, ids.length, list.length]);
  return { list, done, add, clear: () => { if (done.length === list.length) setIds([]); } };
}

export function ReadDialog({ list, done, onClose }: { list: Ref[]; done: Ref[]; onClose: () => void }) {
  const now = [...list.filter((r) => r.status === 'reading'), ...list.filter((r) => r.status === 'queued')];
  const from = (r: Ref) => r.folder;
  return (
    <Dialog title={now.length ? `Размечено ${done.length} из ${list.length}` : `${imagesWord(list.length)} с разметкой`} onClose={onClose}>
      <div className="files">
        <Part title="В процессе" n={now.length}>{now.map((r) => <Row key={r.id} id={r.id} name={r.status === 'reading' ? 'Считываю вайб' : 'В очереди'} text={from(r)} />)}</Part>
        <Part title="Готовы" n={done.length}>{done.map((r) => <Row key={r.id} id={r.id} name={capital(r.tags.join(', ') || r.why)} text={from(r)} />)}</Part>
      </div>
    </Dialog>
  );
}
