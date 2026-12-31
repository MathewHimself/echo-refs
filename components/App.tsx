'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, type ApiError, imagesWord, plural, refsWord } from '@/lib/client';
import { findRefs, isFinding, NOTHING, type Find } from '@/lib/find';
import type { Library, Ref } from '@/lib/store';
import { capital, commonWords, mean, reasons, vibeName } from '@/lib/vibe';
import { AddDialog } from './AddDialog';
import type { Batch } from './LinkImport';
import { Masonry, Side, src } from './bits';
import { EditPill } from './EditPill';
import { Panel } from './Panel';
import { PluginDialog } from './PluginDialog';
import { Projects } from './Projects';
import { Search } from './Search';
import { Tags } from './Tags';
import { Tile } from './Tile';
import { useLibrary } from './useLibrary';
import { useOneTab } from './useOneTab';
import { LoadDialog, ReadDialog, Ring, settled, useReading, type FileRow } from './Work';
import { isZip, unzipImages } from '@/lib/unzip';

type Tab = 'lib' | 'find' | 'tags' | 'projects';
type Dropped = { id: string; reason: string };
type Shared = { tab: Tab; chip: string; sel: string[]; scales: number[]; off: string[]; dropped: Dropped[]; banned: string[] };
type Sent = { id: string; duplicate: boolean };
const PAUSES = [3000, 6000, 12_000, 24_000, 40_000];
type Job = { name: string; run: () => Promise<Sent> };
const fileName = (url: string) => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || '').slice(0, 60).replace(/^eyJ.*/, '') || 'картинка по ссылке'; } catch { return 'картинка по ссылке'; } };
const EMPTY: Library = { refs: [], tags: [], collections: [], plugin: false, ai: false, eyes: 'loading' };

export function App({ initial, ai }: { initial: Library | null; ai: boolean }) {
  const [tab, setTab] = useState<Tab>('lib');
  const [chip, setChip] = useState('');
  const [find, setFind] = useState<Find>(NOTHING);
  const [sel, setSel] = useState<string[]>([]);
  const [scales, setScales] = useState<number[]>([0, 0, 0, 0, 0, 0]);
  const [off, setOff] = useState<string[]>([]);
  const [dropped, setDropped] = useState<Dropped[]>([]);
  const [banned, setBanned] = useState<string[]>([]);
  const [asking, setAsking] = useState('');
  const [note, setNote] = useState('');
  const [found, setFound] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [dialog, setDialog] = useState<'' | 'add' | 'plugin' | 'load' | 'read'>('');
  const [files, setFiles] = useState<FileRow[]>([]);
  const [over, setOver] = useState(false);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const main = useRef<HTMLElement>(null);
  const { lib, refresh, refreshSoon, pending } = useLibrary(initial ?? { ...EMPTY, ai }, Boolean(initial), dialog === 'plugin');

  const by = useMemo(() => new Map(lib.refs.map((r) => [r.id, r])), [lib.refs]);
  const reading = useReading(lib.refs, by, dialog === 'read' || files.some((f) => !settled(f)));
  const picked = useMemo(() => sel.flatMap((id) => by.get(id) ?? []), [sel, by]);
  const words = useMemo(() => commonWords(picked.map((r) => r.tags)), [picked]);
  const read = useMemo(() => mean(picked.map((r) => r.scales)), [picked]);
  const moved = read.some((x, k) => Math.abs(x - scales[k]) > 0.01);

  const fail = useCallback((e: unknown) => setToast((e as Error).message), []);
  /** Действие с сервером: показывает ошибку и в любом случае обновляет данные. */
  const act = useCallback(async (run: () => Promise<unknown>) => {
    try { await run(); return true; } catch (e) { fail(e); return false; } finally { await refresh().catch(() => {}); }
  }, [fail, refresh]);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 6000); return () => clearTimeout(t); }, [toast]);

  // Показываем только размеченные. Новые встают в конец, чтобы картинки не прыгали из-под курсора; порядок обновится с перезагрузкой.
  const line = useRef<string[]>([]);
  const [order, redraw] = useState(0);
  function reorder() { line.current = []; redraw((x) => x + 1); }
  const go = (t: Tab) => { if (t === 'lib' && !sel.length) reorder(); setTab(t); setAsking(''); main.current?.scrollTo(0, 0); };
  const choose = (ids: string[]) => {
    setSel(ids); setScales(mean(ids.flatMap((id) => by.get(id)?.scales ? [by.get(id)!.scales] : [])));
    setOff([]); setDropped([]); setBanned([]); setNote(''); setAsking(''); setSaved(false); setFound(null);
    if (!ids.length) setTab((t) => (t === 'find' ? 'lib' : t));
  };
  // Картинку удалили или она ещё размечалась, когда её выбрали.
  useEffect(() => { if (sel.some((id) => !by.has(id))) choose(sel.filter((id) => by.has(id))); }); // eslint-disable-line

  const busySending = files.some((f) => !settled(f));
  // Загрузка закончилась: даём кольцу замкнуться и убираем значок. Если окно открыто, список останется, пока его не закроют.
  useEffect(() => {
    if (!files.length || busySending || dialog === 'load') return;
    const t = setTimeout(() => {
      const bad = files.filter((f) => f.state === 'bad');
      if (bad.length) setToast(bad.length === 1 ? `${bad[0].name} не загрузилась. ${bad[0].error}` : `Не загрузилось ${imagesWord(bad.length)}. ${bad[0].error}`);
      setFiles([]);
    }, 1500);
    return () => clearTimeout(t);
  }, [files, busySending, dialog]);

  const { away, comeBack } = useOneTab<Shared>({
    // Пока идёт загрузка, вкладку не отдаём: вместе с ней пропали бы ещё не отправленные файлы.
    give: () => (busySending ? null : { tab, chip, sel, scales, off, dropped, banned }),
    take: (s, folder) => {
      if (s) { setTab(s.tab); setChip(s.chip); setSel(s.sel); setScales(s.scales); setOff(s.off); setDropped(s.dropped); setBanned(s.banned); }
      if (folder) { setTab('lib'); setChip('@' + folder); setFind(NOTHING); }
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
  }, [tab, queryKey, pending === 0]); // eslint-disable-line

  const start = () => api('/api/session', {});
  /** Общая очередь: файлы и картинки по ссылке идут по две сразу, сбой одной не мешает остальным. */
  const freshBatch = useRef(reading.clear);
  freshBatch.current = reading.clear;
  const { add: addReading } = reading;
  const enqueue = useCallback(async (list: Job[]) => {
    if (!list.length) return;
    setDialog('load');
    freshBatch.current();
    const rows: FileRow[] = list.map((f) => ({ key: crypto.randomUUID(), name: f.name, state: 'wait' }));
    setFiles((old) => [...(old.every(settled) ? [] : old), ...rows]);
    const set = (key: string, p: Partial<FileRow>) => setFiles((old) => old.map((r) => (r.key === key ? { ...r, ...p } : r)));
    let session: Promise<unknown> | null = null;
    const signIn = () => (session ??= start().catch((e) => { session = null; throw e; }));
    const todo = list.map((job, i) => ({ key: rows[i].key, run: job.run, tries: 0, at: 0 }));
    const line = async () => {
      while (todo.length) {
        const i = todo.findIndex((t) => t.at <= Date.now());
        if (i < 0) { await new Promise((r) => setTimeout(r, 300)); continue; }
        const [t] = todo.splice(i, 1);
        set(t.key, { state: 'send' });
        try {
          await signIn();
          const r = await t.run();
          set(t.key, { state: 'done', id: r.id, duplicate: r.duplicate });
          if (!r.duplicate) addReading(r.id);
        } catch (e) {
          // Временный сбой: ждём и пробуем снова. Пока интернета нет совсем, попытки не тратим.
          const pause = (e as ApiError).temporary ? PAUSES[t.tries] : undefined;
          if (pause) { todo.push({ ...t, tries: navigator.onLine ? t.tries + 1 : t.tries, at: Date.now() + pause }); set(t.key, { state: 'hold' }); }
          else set(t.key, { state: 'bad', error: (e as Error).message });
        }
        refreshSoon();
      }
    };
    // Двух линий хватает: сеть не простаивает, а сервер успевает отвечать страницам.
    await Promise.all([line(), line()]);
  }, [refreshSoon, addReading]);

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
  const take = (list: Batch[]) => enqueue(list.flatMap(({ title, images }) => images.map((i) => ({ name: fileName(i.url), run: () => api<Sent>('/api/import/take', { url: i.url, page: i.page, folder: title }) }))));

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

  const connect = async () => { try { await start(); setDialog('plugin'); } catch (e) { fail(e); } };
  const send = async () => {
    setBusy(true);
    if (await act(() => api('/api/collections', { name: vibeName(scales), refs: found, query: { ...query, dropped: dropped.map((d) => d.id) } }))) setSaved(true);
    setBusy(false);
  };

  const ready = useMemo(() => {
    const now = new Map(lib.refs.flatMap((r) => (r.status === 'ready' ? [[r.id, r] as const] : [])));
    const kept = line.current.filter((id) => now.has(id)), had = new Set(kept);
    line.current = [...kept, ...[...now.keys()].filter((id) => !had.has(id))];
    return line.current.map((id) => now.get(id)!);
  }, [lib.refs, order]);
  /** Новые наверх: когда человек сам открыл библиотеку или когда разметка закончилась, а выбирать ещё не начали. */
  useEffect(() => { if (pending === 0 && !sel.length) reorder(); }, [pending === 0]); // eslint-disable-line
  const folders = useMemo(() => { const m = new Map<string, number>(); ready.forEach((r) => r.folder && m.set(r.folder, (m.get(r.folder) ?? 0) + 1)); return [...m]; }, [ready]);
  const tagCount = useMemo(() => { const m = new Map<string, number>(); ready.forEach((r) => r.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1))); return m; }, [ready]);
  const allTags = lib.tags.filter((t) => tagCount.has(t.name)).sort((a, b) => tagCount.get(b.name)! - tagCount.get(a.name)!);
  const topTags = allTags.slice(0, 9);
  const inChip = chip[0] === '@' ? ready.filter((r) => r.folder === chip.slice(1)) : chip ? ready.filter((r) => r.tags.includes(chip)) : ready;
  const searching = isFinding(find);
  const shown = useMemo(() => findRefs(inChip, find), [ready, chip, find]); // eslint-disable-line
  const results = (found ?? []).flatMap((id) => by.get(id) ?? []);
  const types = [...new Set(results.flatMap((r) => r.type ?? []))].slice(0, 4);

  const ask = (r: Ref) => [
    ...reasons(r.scales, scales).map((x) => ({ label: x.label, run: () => { setScales(x.scales); setDropped([...dropped, { id: r.id, reason: x.label }]); setNote(x.note); } })),
    r.type ? { label: 'не та область', run: () => { setBanned([...banned, r.type!]); setNote(`Убрал область «${r.type}» из этой подборки.`); } }
      : { label: 'просто не то', run: () => { setDropped([...dropped, { id: r.id, reason: 'просто не то' }]); setNote('Убрал эту картинку.'); } },
  ];

  // Обработчик один на всю жизнь страницы, иначе каждая отметка перерисовывала бы все картинки.
  const pick = useRef<(id: string, range: boolean) => void>(() => {});
  const anchor = useRef('');
  pick.current = (id, range) => {
    const ids = shown.map((r) => r.id), from = ids.indexOf(anchor.current), to = ids.indexOf(id);
    if (range && from >= 0) choose([...new Set([...sel, ...ids.slice(Math.min(from, to), Math.max(from, to) + 1)])]);
    else choose(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
    anchor.current = id;
  };
  const onPick = useCallback((id: string, range: boolean) => pick.current(id, range), []);
  const allOn = shown.length > 0 && shown.every((r) => sel.includes(r.id));
  const quick = lib.refs.filter((r) => r.method === 'local' || r.method === 'pixels').length;

  const closeLoad = () => { setDialog(''); setFiles((f) => (f.every(settled) ? [] : f)); };

  const siding = picked.length > 0 && (tab === 'lib' || tab === 'find');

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
        <div className="brand"><b>Echo refs</b>
        <nav aria-label="Разделы">
          {([['lib', 'Библиотека'], ['tags', 'Теги'], ['projects', 'Проекты']] as const).map(([k, name]) => <button key={k} aria-current={tab === k || (k === 'lib' && tab === 'find') ? 'page' : undefined} onClick={() => go(k)}>{name}</button>)}
        </nav></div>
        {ready.length > 0 && <Search value={find} tags={allTags.map((t) => ({ name: t.name, n: tagCount.get(t.name)! }))} onChange={(f) => { setFind(f); if (tab !== 'lib') go('lib'); else main.current?.scrollTo(0, 0); }} />}
        <div className="tools">
          {reading.list.length > 0 && <Ring icon="read" name="Разметка" done={reading.done.length} total={reading.list.length} onClick={() => setDialog('read')} />}
          {files.length > 0 && <Ring icon="load" name="Загрузка" done={files.filter(settled).length} total={files.length} held={files.some((f) => f.state === 'hold')} onClick={() => setDialog('load')} />}
          <button className="btn grey" aria-label="Добавить" onClick={() => setDialog('add')}><span>Добавить</span><svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg></button>
        </div>
      </header>

      <div className={`body${siding ? ' siding' : ''}`}>
        <main className="main" ref={main}>
          {tab === 'lib' && (lib.refs.length ? (
            <>
              <h1>{searching ? (shown.length ? refsWord(shown.length) : 'Ничего не нашлось') : ready.length ? refsWord(ready.length) : 'Размечаю первые картинки'}</h1>
              <p className="lead">{ready.length ? 'Выбери две-три картинки с нужным ощущением, и я найду остальные.' : 'Появятся здесь сами, как только будут готовы.'}</p>
              {lib.eyes === 'loading' && !lib.ai && <p className="lead small" role="status">Скачиваю модель, 94 МБ. Пока размечаю по цвету и фактуре, потом перечитаю сам.</p>}
              {lib.ai && quick > 0 && pending === 0 && <p className="lead small">{imagesWord(quick)} {plural(quick, 'размечена', 'размечены', 'размечено')} быстрой моделью. <button className="link" style={{ minHeight: 0 }} onClick={() => act(() => api('/api/reread', {}))}>Перечитать большой</button></p>}
              {ready.length > 0 && <div className="chips">
                <button className={`pill${chip ? '' : ' on'}`} aria-pressed={!chip} onClick={() => setChip('')}>Все<span>{ready.length}</span></button>
                {folders.map(([f, n]) => <EditPill key={f} name={f} text={f} count={n} on={chip === '@' + f} onPick={() => setChip('@' + f)}
                  onRename={async (to) => { if (await act(() => api('/api/folders', { name: f, to }, 'PATCH')) && chip === '@' + f) setChip('@' + to); }} />)}
                {topTags.map((t) => <EditPill key={t.name} name={t.name} text={t.name} count={tagCount.get(t.name) ?? 0} on={chip === t.name} onPick={() => setChip(t.name)}
                  onRename={async (to) => { let name = ''; if (await act(async () => { name = (await api<{ name: string }>('/api/tags', { name: t.name, to }, 'PATCH')).name; }) && chip === t.name) setChip(name); }} />)}
              </div>}
              {shown.length > 1 && <button className="link" style={{ minHeight: 0, marginBottom: 14 }} onClick={() => choose(allOn ? [] : [...new Set([...sel, ...shown.map((r) => r.id)])])}>{allOn ? 'Снять выделение' : `Выделить все ${shown.length}`}</button>}
              {shown.length ? <Masonry items={shown} target={210} beside>{(r) => <Tile r={r} on={sel.includes(r.id)} onPick={onPick} />}</Masonry> : (chip || searching ? <p className="soft">{searching ? `Попробуй другое слово или цвет${chip ? ' либо поищи во всей библиотеке' : ''}. ` : 'Здесь пусто. '}<button className="link" onClick={() => { setChip(''); setFind(NOTHING); }}>Показать все</button></p> : null)}
            </>
          ) : (
            <div style={{ maxWidth: 620 }}>
              <h1>Собери референсы, и я найду те, что ощущаются одинаково</h1>
              <p className="lead">Считываю вайб картинки: тепло, громкость, фактуру, эпоху. Для сайта кофейни подойдёт и обложка пластинки, если ощущение то же.</p>
              <div className="row" style={{ marginTop: 28 }}>
                <button className="btn big" onClick={() => setDialog('add')}>Добавить картинки</button>
                <button className="btn big grey" onClick={connect}>Собрать из Figma</button>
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

          {tab === 'projects' && <Projects lib={lib} count={tagCount} ready={ready} act={act} say={setToast} onPlugin={connect} onAdd={() => setDialog('add')} top={() => main.current?.scrollTo(0, 0)} />}
          {tab === 'tags' && <Tags lib={lib} count={tagCount} act={act} start={start} onRename={(a, b) => { if (chip === a) setChip(b); }} />}
        </main>

        <Side open={siding}>
          <Panel picked={picked} scales={scales} moved={moved} words={words} off={off} ai={lib.ai} finding={tab === 'find'}
            onScales={(s) => { setScales(s); setNote(''); setSaved(false); }}
            onWord={(w) => { setOff(off.includes(w) ? off.filter((x) => x !== w) : [...off, w]); setSaved(false); }}
            onDrop={(id) => choose(sel.filter((x) => x !== id))} onClear={() => choose([])} onFind={() => { setFound(null); go('find'); }}
            onReset={() => { setScales(read); setOff([]); setDropped([]); setBanned([]); setNote(''); setSaved(false); }}
            onSave={() => act(() => api(`/api/refs/${picked[0].id}`, { scales }, 'PATCH'))}
            onReread={() => { const id = picked[0].id; choose([]); void act(() => api(`/api/refs/${id}/reread`, {})); }}
            onDelete={() => { const ids = sel; choose([]); void act(async () => { const { deleted } = await api<{ deleted: number }>('/api/refs', { ids }, 'DELETE'); setToast(`${plural(deleted, 'Удалена', 'Удалено', 'Удалено')} ${imagesWord(deleted)}`); }); }} />
        </Side>
      </div>

      {dialog === 'add' && <AddDialog rough={!lib.ai && lib.eyes === 'off'} onFiles={upload} onTake={take} onStart={start} onPlugin={connect} onClose={() => setDialog('')} />}
      {dialog === 'load' && <LoadDialog files={files} onClose={closeLoad} onShow={() => { closeLoad(); setChip(''); setFind(NOTHING); go('lib'); }} />}
      {dialog === 'read' && <ReadDialog list={reading.list} done={reading.done} onClose={() => { setDialog(''); reading.clear(); }} />}
      {dialog === 'plugin' && <PluginDialog linked={lib.plugin} onClose={() => setDialog('')} />}
      {over && <div className="over">Отпускай, заберу</div>}
      {toast && <div className="toast" role="alert">{toast}</div>}
    </div>
  );
}
