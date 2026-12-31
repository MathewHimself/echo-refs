'use client';
import { useState } from 'react';
import type { Found } from '@/lib/import';
import { Dialog } from './bits';
import { LinkImport } from './LinkImport';

type Props = { rough: boolean; onFiles: (f: File[]) => void; onTake: (title: string, list: Found[]) => void; onStart: () => Promise<unknown>; onPlugin: () => void; onClose: () => void };

export function AddDialog({ rough, onFiles, onTake, onStart, onPlugin, onClose }: Props) {
  const [picking, setPicking] = useState(false);
  return (
    <Dialog title="Добавить референсы" onClose={onClose}>
      {!picking && <label className="drop">
        <input type="file" multiple accept="image/*,.zip" onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <b>Перетащи картинки или ZIP-архив</b>
        <span className="soft small">или вставь через Ctrl+V, или нажми и выбери</span>
      </label>}
      <LinkImport onStart={onStart} onTake={onTake} onOpen={setPicking} />
      {!picking && (
        <>
          {rough && <p className="soft small">Модель не скачалась, поэтому разметка будет черновой: по цвету и фактуре. Попробую ещё раз сам.</p>}
          <button className="link" onClick={onPlugin}>Собрать прямо из Figma плагином</button>
        </>
      )}
    </Dialog>
  );
}
