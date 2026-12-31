'use client';
import { useEffect, useRef, useState } from 'react';
import { COLORS } from '@/lib/color';
import { isFinding, NOTHING, sameWord, wordsOf, type Find } from '@/lib/find';

type Props = { value: Find; tags: { name: string; n: number }[]; onChange: (f: Find) => void };
const X = ({ s = 14 }: { s?: number }) => <svg aria-hidden width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>;
const nameOf = (hex: string) => COLORS.find(([, h]) => h === hex)?.[0] ?? hex;

/** Строка поиска: слова, теги и цвет в одном поле. Библиотека сужается сразу, пока печатаешь. */
export function Search({ value, tags, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', out);
    return () => window.removeEventListener('pointerdown', out);
  }, [open]);

  const typed = wordsOf(value.text).at(-1) ?? '';
  const free = tags.filter((t) => !value.tags.includes(t.name) && (!typed || wordsOf(t.name).some((w) => sameWord(typed, w)))).slice(0, 12);
  const addTag = (name: string) => {
    // Набранное начало слова превращается в тег.
    onChange({ ...value, tags: [...value.tags, name], text: typed ? value.text.replace(/\S+\s*$/, '') : value.text });
    input.current?.focus();
  };
  return (
    <div className="search" ref={box} onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); input.current?.blur(); } }}>
      <div className="search-field" onClick={() => { input.current?.focus(); setOpen(true); }}>
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round"><circle cx="11" cy="11" r="6.500" /><path d="M16 16l4.500 4.500" /></svg>
        {value.color && <button className="token" aria-label={`Убрать цвет: ${nameOf(value.color)}`} onClick={() => onChange({ ...value, color: '' })}><i style={{ background: value.color }} /><X /></button>}
        {value.tags.map((t) => <button key={t} className="token" aria-label={`Убрать тег: ${t}`} onClick={() => onChange({ ...value, tags: value.tags.filter((x) => x !== t) })}>{t}<X /></button>)}
        <input ref={input} aria-label="Поиск по библиотеке" placeholder={isFinding(value) ? '' : 'Тег, цвет или описание'} value={value.text} maxLength={80}
          onFocus={() => setOpen(true)} onChange={(e) => { setOpen(true); onChange({ ...value, text: e.target.value }); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') setOpen(false);
            if (e.key === 'Backspace' && !value.text) onChange(value.tags.length ? { ...value, tags: value.tags.slice(0, -1) } : { ...value, color: '' });
          }} />
        {isFinding(value) && <button className="wipe" aria-label="Очистить поиск" onClick={(e) => { e.stopPropagation(); onChange(NOTHING); setOpen(false); }}><X s={18} /></button>}
      </div>
      {open && (
        <div className="search-drop">
          <div className="swatches" role="group" aria-label="Цвет">
            {COLORS.map(([name, hex]) => <button key={hex} style={{ background: hex }} title={name} aria-label={name} aria-pressed={value.color === hex} onClick={() => onChange({ ...value, color: value.color === hex ? '' : hex })} />)}
            <label title="Свой цвет" className={value.color && nameOf(value.color) === value.color ? 'on' : ''}><input type="color" aria-label="Свой цвет" value={value.color || '#4fe066'} onChange={(e) => onChange({ ...value, color: e.target.value })} /></label>
          </div>
          {free.length > 0 && <div className="wrap">{free.map((t) => <button key={t.name} className="pill low" onClick={() => addTag(t.name)}>{t.name}<span>{t.n}</span></button>)}</div>}
        </div>
      )}
    </div>
  );
}
