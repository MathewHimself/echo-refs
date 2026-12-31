'use client';
import { memo } from 'react';
import type { Ref } from '@/lib/store';
import { capital } from '@/lib/vibe';
import { src, Tick } from './bits';

/** Перерисовывается, только если изменилась сама картинка или её отметка: в библиотеке их сотни. */
export const Tile = memo(function Tile({ r, on, onPick }: { r: Ref; on: boolean; onPick: (id: string, range: boolean) => void }) {
  return (
    <button className={`tile${on ? ' on' : ''}`} aria-pressed={on} aria-label={`${capital(r.type ?? 'картинка')}: ${r.why}`} onClick={(e) => onPick(r.id, e.shiftKey)}>
      <img src={src(r.id)} width={r.width} height={r.height} alt="" loading="lazy" decoding="async" />
      {on && <Tick />}
    </button>
  );
});
