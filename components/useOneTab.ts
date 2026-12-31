'use client';
import { useEffect, useRef, useState } from 'react';

type Message<T> = { type: 'take'; from: string } | { type: 'state'; to: string; state: T };
type Hooks<T> = { give: () => T | null; take: (state: T | null, folder: string) => void };

/**
 * Одна вкладка библиотеки. Плагин не может переключить браузер на открытую вкладку, он умеет только открыть новую.
 * Поэтому новая забирает у прежней состояние, а прежняя закрывается. Если браузер не дал закрыться, она уступает место.
 */
export function useOneTab<T>(hooks: Hooks<T>) {
  const [away, setAway] = useState(false);
  const now = useRef(hooks);
  const gone = useRef(false);
  const claim = useRef<() => void>(() => {});
  useEffect(() => { now.current = hooks; });

  useEffect(() => {
    const ch = new BroadcastChannel('echo-refs');
    const me = crypto.randomUUID();
    let got = false;
    ch.onmessage = ({ data }: MessageEvent<Message<T>>) => {
      if (data.type === 'state') {
        if (data.to === me && !got) { got = true; now.current.take(data.state, folder); folder = ''; }
        return;
      }
      if (gone.current) { window.close(); return; }
      const state = now.current.give();
      if (!state) return;
      ch.postMessage({ type: 'state', to: data.from, state } satisfies Message<T>);
      gone.current = true;
      setAway(true);
      setTimeout(() => window.close(), 150);
    };
    claim.current = () => { got = false; gone.current = false; setAway(false); ch.postMessage({ type: 'take', from: me } satisfies Message<T>); };

    const url = new URL(window.location.href);
    let folder = url.searchParams.get('folder') ?? '';
    if (url.searchParams.get('from') === 'figma') {
      window.history.replaceState(null, '', '/');
      if (folder) now.current.take(null, folder);
      claim.current();
    }
    return () => ch.close();
  }, []);

  return { away, comeBack: () => claim.current() };
}
