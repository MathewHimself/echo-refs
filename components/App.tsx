'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, imagesWord, plural, refsWord } from '@/lib/client';
import type { Found } from '@/lib/import';
import type { Library, Ref } from '@/lib/store';
import { capital, commonWords, mean, reasons, vibeName } from '@/lib/vibe';
import { AddDialog, type FileRow } from './AddDialog';
import { Masonry, src, Tick } from './bits';
import { Panel } from './Panel';
import { PluginDialog } from './PluginDialog';
import { Tags } from './Tags';
import { useOneTab } from './useOneTab';
import { isZip, unzipImages } from '@/lib/unzip';

type Tab = 'lib' | 'find' | 'tags';
/** Сколько картинок показываем в группе, пока её не раскрыли. */
const GROUP = 12;
type Dropped = { id: string; reason: string };
type Shared = { tab: Tab; chip: string; sel: string[]; scales: number[]; off: string[]; dropped: Dropped[]; banned: string[] };
type Sent = { id: string; duplicate: boolean };
type Job = { name: string; run: () => Promise<Sent> };
const fileName = (url: string) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || '').slice(0, 60).replace(/^eyJ.*/, '') || 'картинка по ссылке'; } catch { return 'картинка по ссылке'; } };
const EMPTY: Library = { refs: [], tags: [], collections: [], plugin: false, ai: false, eyes: 'loading' };

export function App({ initial, ai }: { initial: Library | null; ai: boolean }) {
  const [lib, setLib] = useState(initial ?? { ...EMPTY, ai });
  const [tab, setTab] = useState<Tab>('lib');
  const [chip, setChip] = useState('');
  const [sorted, setSorted] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [scales, setScales] = useState<number[]>([0, 0, 0, 0, 0, 0]);
  const [off, setOff] = useState<string[]>([]);
  const [dropped, setDropped] = useState<Dropped[]>([]);
  const [banned, setBanned] = useState<string[]>([]);
  const [asking, setAsking] = useState('');
  const [note, setNote] = useState('');
  const [found, setFound] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [dialog, setDialog] = useState<'' | 'add' | 'plugin'>('');
  const [files, setFiles] = useState<FileRow[]>([]);
  const [over, setOver] = useState(false);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const main = useRef<HTMLElement>(null);

  const by = useMemo(() => new Map(lib.refs.map((r) => [r.id, r])), [lib.refs]);
  const picked = useMemo(() => sel.flatMap((id) => by.get(id) ?? []), [sel, by]);
  const words = useMemo(() => commonWords(picked.map((r) => r.tags)), [picked]);
  const read = useMemo(() => mean(picked.map((r) => r.scales)), [picked]);
  const moved = read.some((x, k) => Math.abs(x - scales[k]) > 0.01);
  const pending = lib.refs.some((r) => r.status !== 'ready');

  const fail = useCallback((e: unknown) => setToast((e as Error).message), []);
  const refresh = useCallback(async () => setLib(await api<Library>('/api/library')), []);
  /** Действие с сервером: показывает ошибку и в любом случае обновляет данные. */
  const act = useCallback(async (run: () => Promise<unknown>) => {
    try { await run(); return true; } catch (e) { fail(e); return false; } finally { await refresh().catch(() => {}); }
  }, [fail, refresh]);

  // Плагин добавляет картинки сам, поэтому обновляемся и при возвращении на вкладку.
  useEffect(() => {
    if (!initial && !lib.tags.length) return;
    const onFocus = () => void refresh().catch(() => {});
    window.addEventListener('focus', onFocus);
    const t = setInterval(onFocus, pending ? 1500 : dialog === 'plugin' ? 3000 : 20000);
    return () => { window.removeEventListener('focus', onFocus); clearInterval(t); };
  }, [pending, dialog, refresh, initial, lib.tags.length]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 6000); return () => clearTimeout(t); }, [toast]);

  const go = (t: Tab) => { setTab(t); setAsking(''); main.current?.scrollTo(0, 0); };
  const choose = (ids: string[]) => {
    setSel(ids); setScales(mean(ids.flatMap((id) => by.get(id)?.scales ? [by.get(id)!.scales] : [])));
    setOff([]); setDropped([]); setBanned([]); setNote(''); setAsking(''); setSaved(false); setFound(null);
    if (!ids.length) setTab((t) => (t === 'find' ? 'lib' : t));
  };
  // Картинку удалили или она ещё размечалась, когда её выбрали.
  useEffect(() => { if (sel.some((id) => !by.has(id))) choose(sel.filter((id) => by.has(id))); }); // eslint-disable-line

  const busySending = files.some((f) => f.state === 'wait' || f.state === 'send');
  const { away, comeBack } = useOneTab<Shared>({
    // Пока идёт загрузка, вкладку не отдаём: вместе с ней пропали бы ещё не отправленные файлы.
    give: () => (busySending ? null : { tab, chip, sel, scales, off, dropped, banned }),
    take: (s, folder) => {
      if (s) { setTab(s.tab); setChip(s.chip); setSel(s.sel); setScales(s.scales); setOff(s.off); setDropped(s.dropped); setBanned(s.banned); }
      if (folder) { setTab('lib'); setChip('@' + folder); }
      void refresh().catch(() => {});
    },
  });

  const query = useMemo(() => ({ sources: sel, scales, words: words.filter((w) => !off.includes(w)), dropped: dropped.map((d) => d.id), bannedTypes: banned }), [sel, scales, words, off, dropped, banned]);
  const queryKey = JSON.stringify([query, lib.tags]);
  useEffect(() => {
    if (tab !== 'find' || !sel.length) return;
    let live = true;
    const t = setTimeout(() => {
      api<{ ids: string[] }>('/api/search', query).then((r) => live && setFound(r.ids)).catch((e) => { if (live) { fail(e); setFound((f) => f ?? []); } });
    }, found ? 180 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [tab, queryKey, pending]); // eslint-disable-line

  const start = () => api('/api/session', {});
  /** Общая очередь: файлы и картинки по ссылке идут по три сразу, сбой одной не мешает остальным. */
  const enqueue = useCallback(async (list: Job[]) => {
    if (!list.length) return;
    setDialog('add');
    const rows: FileRow[] = list.map((f) => ({ key: crypto.randomUUID(), name: f.name, state: 'wait' }));
    setFiles((old) => [...old.filter((r) => r.state !== 'done'), ...rows]);
    const set = (key: string, p: Partial<FileRow>) => setFiles((old) => old.map((r) => (r.key === key ? { ...r, ...p } : r)));
    try { await start(); } catch (e) { rows.forEach((r) => set(r.key, { state: 'bad', error: (e as Error).message })); return; }
    let next = 0;
    const line = async () => {
      while (next < list.length) {
        const i = next++, { key } = rows[i];
        set(key, { state: 'send' });
        try {
          const r = await list[i].run();
          set(key, { state: 'done', id: r.id, duplicate: r.duplicate });
        } catch (e) { set(key, { state: 'bad', error: (e as Error).message }); }
        void refresh().catch(() => {});
      }
    };
    await Promise.all([line(), line(), line()]);
  }, [refresh]);

  const upload = useCallback(async (list: File[]) => {
    const jobs: Job[] = [];
    for (const file of list) {
      const send = (f: File, folder = '') => () => { const form = new FormData(); form.append('file', f); form.append('folder', folder); return api<Sent>('/api/refs', form); };
      if (!isZip(file)) { jobs.push({ name: file.name || 'картинка из буфера', run: send(file) }); continue; }
      setToast(`Распаковываю ${file.name}`);
      try {
        const { files: inside, folder } = await unzipImages(file);
        setToast(inside.length ? '' : `В архиве ${file.name} нет картинок`);
        inside.forEach((f) => jobs.push({ name: f.name, run: send(f, folder) }));
      } catch (e) { fail(e); }
    }
    await enqueue(jobs);
  }, [enqueue, fail]);
  const take = (title: string, list: Found[]) => enqueue(list.map((i) => ({ name: fileName(i.url), run: () => api<Sent>('/api/import/take', { url: i.url, page: i.page, folder: title }) })));

  useEffect(() => {
    let depth = 0;
    const has = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => { if (has(e)) { depth++; setOver(true); } };
    const leave = (e: DragEvent) => { if (has(e) && --depth <= 0) { depth = 0; setOver(false); } };
    const hold = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth = 0; setOver(false); void upload([...e.dataTransfer!.files]); };
    const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); void upload(f); } };
    window.addEventListener('dragenter', enter); window.addEventListener('dragleave', leave); window.addEventListener('dragover', hold); window.addEventListener('drop', drop); window.addEventListener('paste', paste);
    return () => { window.removeEventListener('dragenter', enter); window.removeEventListener('dragleave', leave); window.removeEventListener('dragover', hold); window.removeEventListener('drop', drop); window.removeEventListener('paste', paste); };
  }, [upload]);

  const demo = async () => { setBusy(true); await act(async () => { await start(); await api('/api/demo', {}); }); setBusy(false); };
  const connect = async () => { try { await start(); setDialog('plugin'); } catch (e) { fail(e); } };
  const send = async () => {
    setBusy(true);
    if (await act(() => api('/api/collections', { name: vibeName(scales), refs: found, query: { ...query, dropped: dropped.map((d) => d.id) } }))) setSaved(true);
    setBusy(false);
  };

  const folders = useMemo(() => { const m = new Map<string, number>(); lib.refs.forEach((r) => r.folder && m.set(r.folder, (m.get(r.folder) ?? 0) + 1)); return [...m]; }, [lib.refs]);
  const tagCount = useMemo(() => { const m = new Map<string, number>(); lib.refs.forEach((r) => r.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1))); return m; }, [lib.refs]);
  const topTags = lib.tags.filter((t) => tagCount.has(t.name)).sort((a, b) => tagCount.get(b.name)! - tagCount.get(a.name)!).slice(0, 9);
  const shown = chip[0] === '@' ? lib.refs.filter((r) => r.folder === chip.slice(1)) : chip ? lib.refs.filter((r) => r.tags.includes(chip)) : lib.refs;
  const results = (found ?? []).flatMap((id) => by.get(id) ?? []);
  const types = [...new Set(results.flatMap((r) => r.type ?? []))].slice(0, 4);

  const ask = (r: Ref) => [
    ...reasons(r.scales, scales).map((x) => ({ label: x.label, run: () => { setScales(x.scales); setDropped([...dropped, { id: r.id, reason: x.label }]); setNote(x.note); } })),
    r.type ? { label: 'не та область', run: () => { setBanned([...banned, r.type!]); setNote(`Убрал область «${r.type}» из этой подборки.`); } }
      : { label: 'просто не то', run: () => { setDropped([...dropped, { id: r.id, reason: 'просто не то' }]); setNote('Убрал эту картинку.'); } },
  ];

  const tile = (r: Ref) => {
    const on = sel.includes(r.id), ready = r.status === 'ready';
    return (
      <button className={`tile${on ? ' on' : ''}`} aria-pressed={on} disabled={!ready} aria-label={r.why ? `${capital(r.type ?? 'картинка')}: ${r.why}` : 'Картинка размечается'} onClick={() => choose(on ? sel.filter((x) => x !== r.id) : [...sel, r.id].slice(-4))}>
        <img src={src(r.id)} width={r.width} height={r.height} alt="" loading="lazy" />
        {on && <Tick />}
        {!ready && <span className="state">Считываю вайб</span>}
      </button>
    );
  };
  const quick = lib.refs.filter((r) => r.method === 'local' || r.method === 'pixels').length;
  // Картинка стоит в каждой группе, тег которой носит: у неё их обычно два-три.
  const groups = sorted ? [...lib.tags.map((t) => ({ name: t.name, items: lib.refs.filter((r) => r.tags.includes(t.name)) })), { name: '', items: lib.refs.filter((r) => !r.tags.length) }].filter((g) => g.items.length).sort((a, b) => Number(!a.name) - Number(!b.name) || b.items.length - a.items.length) : [];

  if (away) return (
    <main className="alone">
      <h1>Библиотека открыта в другой вкладке</h1>
      <p className="soft">Выбор и шкалы переехали туда. Эту вкладку можно закрыть.</p>
      <button className="btn" onClick={comeBack}>Продолжить здесь</button>
    </main>
  );

  return (
    <div className="app">
      <header className="head">
        <b>Echo refs</b>
        <nav aria-label="Разделы">
          {([['lib', 'Библиотека'], ['tags', 'Теги']] as const).map(([k, name]) => <button key={k} aria-current={tab === k || (k === 'lib' && tab === 'find') ? 'page' : undefined} onClick={() => go(k)}>{name}</button>)}
        </nav>
        <button className="btn grey" onClick={() => setDialog('add')}>Добавить</button>
      </header>

      <div className="body">
        <main className="main" ref={main}>
          {tab === 'lib' && (lib.refs.length ? (
            <>
              <div className="top" style={{ marginBottom: 0 }}>
                <div>
                  <h1>{refsWord(lib.refs.length)}</h1>
                  <p className="lead">Выбери две-три картинки с нужным ощущением, и я найду остальные.</p>
                </div>
                <div className="row" role="group" aria-label="Вид библиотеки">
                  <button className={`pill${sorted ? '' : ' on'}`} aria-pressed={!sorted} onClick={() => setSorted(false)}>Все вместе</button>
                  <button className={`pill${sorted ? ' on' : ''}`} aria-pressed={sorted} onClick={() => setSorted(true)}>По тегам</button>
                </div>
              </div>
              {lib.eyes === 'loading' && !lib.ai && <p className="lead small" role="status">Скачиваю модель, 94 МБ. Пока размечаю по цвету и фактуре, потом перечитаю сам.</p>}
              {lib.ai && quick > 0 && !pending && <p className="lead small">{imagesWord(quick)} {plural(quick, 'размечена', 'размечены', 'размечено')} быстрой моделью. <button className="link" style={{ minHeight: 0 }} onClick={() => act(() => api('/api/reread', {}))}>Перечитать большой</button></p>}
              <div className="chips">
                <button className={`pill${chip ? '' : ' on'}`} aria-pressed={!chip} onClick={() => setChip('')}>Все<span>{lib.refs.length}</span></button>
                {folders.map(([f, n]) => <button key={f} className={`pill${chip === '@' + f ? ' on' : ''}`} aria-pressed={chip === '@' + f} onClick={() => setChip('@' + f)}>Папка «{f}»<span>{n}</span></button>)}
                {topTags.map((t) => <button key={t.name} className={`pill${chip === t.name ? ' on' : ''}`} aria-pressed={chip === t.name} onClick={() => setChip(t.name)}>{t.name}<span>{tagCount.get(t.name)}</span></button>)}
              </div>
              {sorted && !chip ? groups.map((g) => (
                <section key={g.name} className="group">
                  <h2>{g.name ? capital(g.name) : 'Без тега'} <span className="soft">{g.items.length}</span></h2>
                  <Masonry items={g.items.slice(0, GROUP)} target={210}>{tile}</Masonry>
                  {g.items.length > GROUP && g.name && <button className="link" onClick={() => { setChip(g.name); main.current?.scrollTo(0, 0); }}>Показать все {g.items.length}</button>}
                </section>
              )) : shown.length ? <Masonry items={shown} target={210}>{tile}</Masonry> : <p className="soft">Здесь пусто. <button className="link" onClick={() => setChip('')}>Показать все</button></p>}
            </>
          ) : (
            <div style={{ maxWidth: 620 }}>
              <h1>Собери референсы, и я найду те, что ощущаются одинаково</h1>
              <p className="lead">Считываю вайб картинки: тепло, громкость, фактуру, эпоху. Для сайта кофейни подойдёт и обложка пластинки, если ощущение то же.</p>
              <div className="row" style={{ marginTop: 28 }}>
                <button className="btn big" onClick={() => setDialog('add')}>Добавить картинки</button>
                <button className="btn big grey" disabled={busy} onClick={demo}>{busy ? 'Готовлю пример' : 'Посмотреть на примере'}</button>
              </div>
            </div>
          ))}

          {tab === 'find' && (
            <>
              <button className="link" onClick={() => go('lib')}>Назад в библиотеку</button>
              <div className="top">
                <div>
                  <h1>{found === null ? 'Ищу похожие' : results.length ? `${refsWord(results.length)} с тем же ощущением` : 'Похожих не нашлось'}</h1>
                  <p className="lead" role="status">{found === null ? 'Сравниваю с твоей библиотекой.' : !results.length ? 'Сдвинь шкалы справа или добавь картинок: пока ни одна не близка.' : note || (types.length > 1 ? `Из разных областей: ${types.join(', ')}.` : 'Чем ближе к началу, тем ближе ощущение.')}</p>
                </div>
                {results.length > 0 && (saved
                  ? (lib.plugin ? <p role="status">Сохранил, подборка ждёт в плагине</p> : <button className="btn grey" onClick={connect}>Сохранил. Подключить плагин</button>)
                  : <button className="btn" disabled={busy} onClick={send}>Отправить в Figma</button>)}
              </div>
              <Masonry items={results} target={250} extra={0.42}>
                {(r) => (
                  <>
                    <button className="tile" aria-label={`Искать похожее на это: ${r.why}`} onClick={() => choose([r.id])}><img src={src(r.id)} width={r.width} height={r.height} alt="" /></button>
                    <p className="cap">{r.type && <b>{capital(r.type)}. </b>}<span className="soft">{capital(r.why)}</span></p>
                    {asking === r.id
                      ? <div className="why">{ask(r).map((x) => <button key={x.label} className="pill low" onClick={() => { x.run(); setAsking(''); setSaved(false); }}>{x.label}</button>)}</div>
                      : <button className="link" onClick={() => setAsking(r.id)}>Не то</button>}
                  </>
                )}
              </Masonry>
            </>
          )}

          {tab === 'tags' && <Tags lib={lib} count={tagCount} act={act} start={start} onRename={(a, b) => { if (chip === a) setChip(b); }} />}
        </main>

        {picked.length > 0 && tab !== 'tags' && (
          <Panel picked={picked} scales={scales} moved={moved} words={words} off={off} ai={lib.ai} finding={tab === 'find'}
            onScales={(s) => { setScales(s); setNote(''); setSaved(false); }}
            onWord={(w) => { setOff(off.includes(w) ? off.filter((x) => x !== w) : [...off, w]); setSaved(false); }}
            onDrop={(id) => choose(sel.filter((x) => x !== id))} onClear={() => choose([])} onFind={() => { setFound(null); go('find'); }}
            onReset={() => { setScales(read); setOff([]); setDropped([]); setBanned([]); setNote(''); setSaved(false); }}
            onSave={() => act(() => api(`/api/refs/${picked[0].id}`, { scales }, 'PATCH'))}
            onReread={() => { const id = picked[0].id; choose([]); void act(() => api(`/api/refs/${id}/reread`, {})); }}
            onDelete={() => { const id = picked[0].id; choose([]); void act(() => api(`/api/refs/${id}`, undefined, 'DELETE')); }} />
        )}
      </div>

      {dialog === 'add' && <AddDialog files={files} by={by} rough={!lib.ai && lib.eyes === 'off'} onFiles={upload} onTake={take} onStart={start} onPlugin={connect} onClose={() => { setDialog(''); setFiles((f) => f.filter((r) => r.state === 'wait' || r.state === 'send')); if (files.some((f) => f.id)) { setChip(''); go('lib'); } }} />}
      {dialog === 'plugin' && <PluginDialog linked={lib.plugin} onClose={() => setDialog('')} />}
      {over && <div className="over">Отпускай, заберу</div>}
      {toast && <div className="toast" role="alert">{toast}</div>}
    </div>
  );
}
