'use client';
import { useEffect, useState } from 'react';
import { imagesWord } from '@/lib/client';
import type { Ref } from '@/lib/store';
import { capital, SCALES, vibeName } from '@/lib/vibe';
import { src } from './bits';

type Props = {
  picked: Ref[]; scales: number[]; moved: boolean; words: string[]; off: string[]; ai: boolean; finding: boolean;
  onScales: (s: number[]) => void; onWord: (w: string) => void; onDrop: (id: string) => void; onClear: () => void;
  onFind: () => void; onReset: () => void; onSave: () => void; onReread: () => void; onDelete: () => void;
};

const SHOWN = 4;

export function Panel(p: Props) {
  const [sure, setSure] = useState(false);
  const n = p.picked.length;
  // Выбор поменялся: прежнее «удалить» уже не про эти картинки.
  useEffect(() => setSure(false), [p.picked]);
  const one = p.picked.length === 1 ? p.picked[0] : null;
  const track = (x: number) => { const at = ((x + 2) / 4) * 100, a = Math.min(50, at), b = Math.max(50, at); return `linear-gradient(90deg, #d6d6d6 ${a}%, var(--go) ${a}% ${b}%, #d6d6d6 ${b}%) center / 100% 4px no-repeat`; };
  return (
    <aside className="panel" aria-label="Считанный вайб">
      <div className="row" style={{ flexWrap: 'nowrap', gap: 8 }}>
        {p.picked.slice(0, n > SHOWN ? SHOWN - 1 : SHOWN).map((r) => <button key={r.id} className="mini" aria-label={`Убрать из выбранных: ${r.why}`} onClick={() => p.onDrop(r.id)}><img src={src(r.id)} alt="" /></button>)}
        {n > SHOWN && <span className="mini more">+{n - SHOWN + 1}</span>}
        <button className="link" style={{ marginLeft: 'auto' }} onClick={p.onClear}>Сбросить</button>
      </div>
      <div>
        <h2>{vibeName(p.scales)}</h2>
        <p className="soft small">{p.moved ? 'Ты поправил ощущение, ищу по новым значениям.' : capital(p.picked.slice(0, 2).map((r) => r.why).join('; ')) + '.'}</p>
        {one?.method === 'pixels' && !p.moved && <p className="soft small">Это черновик по цвету и фактуре. Игривость и эпоху поставь сам.</p>}
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        {SCALES.map((s, k) => (
          <label className="scale" key={s.key}>
            <span><b className={p.scales[k] < -0.4 ? 'on' : ''}>{s.low}</b><b className={p.scales[k] > 0.4 ? 'on' : ''}>{s.high}</b></span>
            <input type="range" min={-2} max={2} step={0.25} value={Math.round(p.scales[k] * 4) / 4} aria-label={`${s.low} или ${s.high}`} style={{ background: track(p.scales[k]) }} onChange={(e) => p.onScales(p.scales.map((x, i) => (i === k ? Number(e.target.value) : x)))} />
          </label>
        ))}
      </div>
      {p.words.length > 0 && <div className="row" style={{ gap: 6 }}>{p.words.map((w) => { const on = !p.off.includes(w); return <button key={w} className={`pill low ${on ? 'on' : 'off'}`} aria-pressed={on} onClick={() => p.onWord(w)}>{w}</button>; })}</div>}
      {p.finding ? <button className="btn white" onClick={p.onReset}>Вернуть как считал</button> : <button className="btn big" onClick={p.onFind}>Найти похожее</button>}
      {one && (
        <div style={{ display: 'grid', marginTop: -8 }}>
          {one.page && <a className="link" style={{ display: 'flex', alignItems: 'center' }} href={one.page} target="_blank" rel="noreferrer">Открыть источник</a>}
          {p.moved && <button className="link" onClick={p.onSave}>Запомнить эти шкалы для картинки</button>}
          {p.ai && (one.method === 'pixels' || one.method === 'local') && <button className="link" onClick={p.onReread}>Перечитать большой моделью</button>}
        </div>
      )}
      {!p.finding && (sure ? (
        <div className="row" role="alertdialog" aria-label="Подтверждение удаления" ref={(el) => el?.scrollIntoView({ block: 'end' })}>
          <span style={{ flexBasis: '100%', fontSize: 15 }}>Удалить {n === 1 ? 'картинку' : imagesWord(n)} насовсем?</span>
          <button className="btn black" onClick={p.onDelete}>Удалить</button>
          <button className="btn white" onClick={() => setSure(false)}>Оставить</button>
        </div>
      ) : <button className="link" style={{ marginTop: one ? -20 : -8 }} onClick={() => setSure(true)}>{n === 1 ? 'Удалить картинку' : `Удалить ${imagesWord(n)}`}</button>)}
    </aside>
  );
}
