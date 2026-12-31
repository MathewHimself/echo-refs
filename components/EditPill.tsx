'use client';
import { useState } from 'react';
import { Pen } from './Tags';

type Props = { name: string; text: string; count: number; on: boolean; onPick: () => void; onRename: (to: string) => void };

/** Плашка фильтра, которую можно переименовать: при наведении на месте числа появляется карандаш. */
export function EditPill({ name, text, count, on, onPick, onRename }: Props) {
  const [edit, setEdit] = useState(false);
  if (edit) return (
    <input className="pill edit" autoFocus aria-label={`Новое название: ${name}`} maxLength={40} defaultValue={name} size={Math.max(8, name.length + 2)} onFocus={(e) => e.target.select()}
      onBlur={(e) => { const to = e.target.value.trim(); setEdit(false); if (to && to !== name) onRename(to); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = name; e.currentTarget.blur(); } }} />
  );
  return (
    <span className={`pilled${on ? ' on' : ''}`}>
      <button className={`pill${on ? ' on' : ''}`} aria-pressed={on} onClick={onPick} onDoubleClick={() => setEdit(true)}>{text}<span>{count}</span></button>
      <button className="pen" aria-label={`Переименовать: ${name}`} onClick={() => setEdit(true)}><Pen /></button>
    </span>
  );
}
