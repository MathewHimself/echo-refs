import { z } from 'zod';
import { pool, q, tx } from './db';
import { askJson, LimitError, llmReady, LlmError, metered, prompt } from './llm';
import { eyesOff, openEyes, pack, see, unpack } from './eyes';
import { describe, learnTag, MIN_EXAMPLES } from './heads';
import { pixelScales } from './pixels';
import { saveVibe, type Vibe } from './store';
import { SCALES, TYPES } from './vibe';
import sharp from 'sharp';

export const MAX_ATTEMPTS = 3;
const step = z.union([z.literal(-2), z.literal(-1), z.literal(0), z.literal(1), z.literal(2)]);

/** Схема ответа. Слова ограничены словарём человека, поэтому модель не может придумать новый тег. */
export function vibeSchema(tags: string[]) {
  return z.object({
    ...(Object.fromEntries(SCALES.map((s) => [s.key, step])) as Record<(typeof SCALES)[number]['key'], typeof step>),
    type: z.enum(TYPES),
    tags: z.array(tags.length ? z.enum(tags as [string, ...string[]]) : z.never()),
    why: z.string(),
  });
}

export function toVibe(out: z.infer<ReturnType<typeof vibeSchema>>): Vibe {
  const why = out.why.replace(/\s+/g, ' ').trim().replace(/\.$/, '').slice(0, 90);
  if (!why) throw new LlmError('Модель не объяснила ощущение', true);
  return { type: out.type, scales: SCALES.map((s) => out[s.key]), tags: [...new Set(out.tags as string[])].slice(0, 4), why, method: 'ai' };
}

async function readWithModel(userId: string, image: Buffer): Promise<Vibe> {
  const tags = (await q<{ name: string }>('select name from tags where user_id = $1 order by name', [userId])).map((t) => t.name);
  // Для ощущения хватает 768 точек, а стоит такой запрос в несколько раз меньше.
  const small = await sharp(image).resize(768, 768, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  const out = await askJson({
    schema: vibeSchema(tags), name: 'vibe', system: await prompt('vibe'), timeoutMs: 60_000,
    user: [
      { type: 'text', text: `Разрешённые слова для tags: ${tags.join(', ') || 'нет, верни пустой список'}` },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${small.toString('base64')}` } },
    ],
  }, 1);
  return toVibe(out);
}

export type Job = { id: string; user_id: string; attempts: number };

/** Берём одну картинку. skip locked не даёт двум воркерам взять одну и ту же, а зависшие дольше 3 минут возвращаются. */
export async function claimJob(): Promise<Job | undefined> {
  const [job] = await q<Job>(
    `update refs set status = 'reading', locked_at = now(), attempts = attempts + 1
     where id = (select id from refs
       where (status = 'queued' and run_after <= now()) or (status = 'reading' and locked_at < now() - interval '3 minutes')
       order by run_after limit 1 for update skip locked)
     returning id, user_id, attempts`,
  );
  return job;
}

const tagsOf = (userId: string) => q<{ name: string; base: string | null }>('select name, base from tags where user_id = $1 order by name', [userId]);

/** Теги, которым человек научил сервис своими отметками. */
export async function learned(userId: string, only?: string): Promise<{ name: string; fits: (v: Float32Array) => boolean }[]> {
  const rows = await q<{ tag: string; list: Buffer[] }>(
    `select t.tag, array_agg(r.embedding) as list from ref_tags t join refs r on r.id = t.ref_id
     where t.user_id = $1 and t.manual and r.embedding is not null and ($3::text is null or t.tag = $3) group by t.tag having count(*) >= $2`, [userId, MIN_EXAMPLES, only ?? null]);
  return rows.flatMap((r) => { const fits = learnTag(r.list.map(unpack)); return fits ? [{ name: r.tag, fits }] : []; });
}

/** Встроенная модель. Теги приводим к словарю человека: переименованный узнаём, удалённый не возвращаем. */
async function readLocal(userId: string, v: Float32Array): Promise<Vibe> {
  const d = describe(v), names = new Map((await tagsOf(userId)).flatMap((t) => (t.base ? [[t.base, t.name] as const] : [])));
  return { ...d, tags: d.tags.flatMap((t) => names.get(t) ?? []), method: 'local' };
}

/** Порядок: большая модель, если есть ключ, потом встроенная, потом разбор по пикселям. */
export async function processJob(job: Job): Promise<void> {
  const [img] = await q<{ image: Buffer; embedding: Buffer | null }>('select i.image, r.embedding from ref_images i join refs r on r.id = i.ref_id where r.id = $1', [job.id]);
  if (!img) return;
  let v: Float32Array | null = img.embedding && unpack(img.embedding);
  if (!v) v = await see(img.image).catch(() => null);
  const save = async (vibe: Vibe) => {
    const extra = v ? (await learned(job.user_id)).filter((t) => t.fits(v)).map((t) => t.name) : [];
    await tx((c) => saveVibe(c, job.user_id, job.id, { ...vibe, tags: [...new Set([...vibe.tags, ...extra])] }, v && pack(v)));
  };
  try {
    if (!llmReady()) throw new LimitError('Большая модель не подключена');
    if (job.attempts > MAX_ATTEMPTS) throw new LlmError('Разметка зависла', false);
    await save(await metered(job.user_id, 'vibe', () => readWithModel(job.user_id, img.image)));
  } catch (e) {
    if (llmReady()) console.warn(`[reading] ${job.id}: ${(e as Error).message}`);
    const again = !(e instanceof LimitError) && !(e instanceof LlmError && !e.retryable) && job.attempts < MAX_ATTEMPTS;
    if (again) {
      await q(`update refs set status = 'queued', locked_at = null, embedding = coalesce($3, embedding), run_after = now() + make_interval(secs => $2) where id = $1`, [job.id, 4 * 3 ** (job.attempts - 1), v && pack(v)]);
    } else await save(v ? await readLocal(job.user_id, v) : { type: null, tags: [], method: 'pixels', ...(await pixelScales(img.image)) });
  }
}

/** Картинки, добавленные до появления модели: черновики перечитываем, остальным досчитываем только числа для обучения на примерах. */
async function catchUp(): Promise<void> {
  // Попытки не обнуляем: картинка, которую модель не осилила, не должна крутиться по кругу.
  await q(`update refs set status = 'queued', run_after = now() where method = 'pixels' and status = 'ready' and attempts <= $1`, [MAX_ATTEMPTS]);
  for (;;) {
    const list = await q<{ id: string; user_id: string; method: string; image: Buffer; tagged: boolean }>(
      `select r.id, r.user_id, r.method, i.image, exists (select 1 from ref_tags t where t.ref_id = r.id) as tagged
       from refs r join ref_images i on i.ref_id = r.id where r.embedding is null and r.status = 'ready' order by r.created_at limit 8`);
    if (!list.length) return;
    for (const r of list) {
      const v = await see(r.image);
      // Шкалы человек уже поставил сам, а теги без модели остались пустыми.
      if (r.method === 'human' && !r.tagged) { const vibe = await readLocal(r.user_id, v); await tx((c) => saveVibe(c, r.user_id, r.id, vibe, pack(v))); }
      else await q('update refs set embedding = $2 where id = $1', [r.id, pack(v)]);
    }
  }
}

const setEyes = (value: string) => q(`insert into service_state (key, value) values ('eyes', $1) on conflict (key) do update set value = $1, updated_at = now()`, [value]);
/** Готовит встроенную модель в фоне. Пока она скачивается, картинки получают черновую разметку и не ждут. */
async function wakeEyes(): Promise<void> {
  if (eyesOff()) return void (await setEyes('off'));
  for (let first = true; ; first = false) {
    try {
      if (first) await setEyes('loading');
      await openEyes();
      await setEyes('ready');
      console.log('[eyes] модель готова');
      break;
    } catch (e) {
      console.warn(`[eyes] ${(e as Error).message}`);
      await setEyes('off').catch(() => {});
      await new Promise((r) => setTimeout(r, 5 * 60_000 + 1000));
    }
  }
  // Повторяем: пример добавляет картинки сразу готовыми, без чисел модели.
  for (;;) {
    await catchUp().catch((e) => console.error('[eyes]', (e as Error).message));
    await new Promise((r) => setTimeout(r, 10_000));
  }
}

const loop = globalThis as unknown as { echoWorker?: boolean };
export function startWorker(everyMs = 1000, parallel = Number(process.env.WORKER_PARALLEL || 3)): void {
  if (loop.echoWorker) return;
  loop.echoWorker = true;
  const tick = async () => {
    try {
      for (let job = await claimJob(); job; job = await claimJob()) await processJob(job);
    } catch (e) {
      console.error('[worker]', (e as Error).message);
    }
    setTimeout(tick, everyMs);
  };
  pool();
  void wakeEyes().catch((e) => console.error('[eyes]', (e as Error).message));
  for (let i = 0; i < parallel; i++) void tick();
  console.log('[worker] запущен');
}
