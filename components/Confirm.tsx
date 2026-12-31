'use client';
import { useState } from 'react';
import { Dialog } from './bits';

type Props = { title: string; text: string; onYes: () => Promise<unknown> | void; onClose: () => void };

/** Переспрашивает перед удалением. */
export function Confirm({ title, text, onYes, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={title} onClose={onClose}>
      <p className="soft">{text}</p>
      <div className="row">
        <button className="btn black" disabled={busy} onClick={async () => { setBusy(true); await onYes(); onClose(); }}>{busy ? 'Удаляю' : 'Удалить'}</button>
        <button className="btn grey" disabled={busy} onClick={onClose}>Оставить</button>
      </div>
    </Dialog>
  );
}
