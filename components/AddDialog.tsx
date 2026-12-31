'use client';
import { useState } from 'react';
import type { Found } from '@/lib/import';
import type { Ref } from '@/lib/store';
import { capital } from '@/lib/vibe';
import { Dialog, src } from './bits';
import { LinkImport } from './LinkImport';

export type FileRow = { key: string; name: string; state: 'wait' | 'send' | 'done' | 'bad'; id?: string; duplicate?: boolean; error?: string };
type Props = { files: FileRow[]; by: Map<string, Ref>; rough: boolean; onFiles: (f: File[]) => void; onTake: (title: string, list: Found[]) => void; onStart: () => Promise<unknown>; onPlugin: () => void; onClose: () => void };

export function AddDialog({ files, by, rough, onFiles, onTake, onStart, onPlugin, onClose }: Props) {
  const [picking, setPicking] = useState(false);
  const text = (f: FileRow) => {
    if (f.state === 'bad') return f.error;
    if (f.state === 'wait') return 'В очереди';
    if (f.state === 'send') return 'Загружаю';
    if (f.duplicate) return 'Уже есть в библиотеке';
    const r = f.id ? by.get(f.id) : undefined;
    return !r || r.status !== 'ready' ? 'Считываю вайб' : capital(r.tags.join(', ') || r.why);
  };
  const loading = files.some((f) => f.state === 'wait' || f.state === 'send');
  return (
    <Dialog title="Добавить референсы" onClose={onClose}>
      {!picking && <label className="drop" style={files.length ? { minHeight: 84 } : undefined}>
        <input type="file" multiple accept="image/*,.zip" onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <b>{files.length ? 'Добавить ещё' : 'Перетащи картинки или ZIP-архив'}</b>
        {!files.length && <span className="soft small">или вставь через Ctrl+V, или нажми и выбери</span>}
      </label>}
      {(!files.length || picking) && <LinkImport onStart={onStart} onTake={onTake} onOpen={setPicking} />}
      {picking ? null : files.length > 0 ? (
        <>
          <div className="files" role="status">
            {files.map((f) => (
              <div className="file" key={f.key}>
                <div className="mini">{f.id && <img src={src(f.id)} alt="" />}</div>
                <div><div>{f.name}</div><div className={`small ${f.state === 'bad' ? 'bad' : 'soft'}`}>{text(f)}</div></div>
              </div>
            ))}
          </div>
          <button className="btn big" disabled={loading} onClick={onClose}>{loading ? 'Загружаю' : 'Показать в библиотеке'}</button>
        </>
      ) : (
        <>
          {rough && <p className="soft small">Модель не скачалась, поэтому разметка будет черновой: по цвету и фактуре. Попробую ещё раз сам.</p>}
          <button className="link" onClick={onPlugin}>Собрать прямо из Figma плагином</button>
        </>
      )}
    </Dialog>
  );
}
