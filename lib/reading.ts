import { z } from 'zod';
import { pool, q, tx } from './db';
import { askJson, LimitError, llmReady, LlmError, metered, prompt } from './llm';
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

export async function processJob(job: Job): Promise<void> {
  const [img] = await q<{ image: Buffer }>('select image from ref_images where ref_id = $1', [job.id]);
  if (!img) return;
  const save = (v: Vibe) => tx((c) => saveVibe(c, job.user_id, job.id, v));
  try {
    if (!llmReady()) throw new LimitError('Модель не подключена');
    if (job.attempts > MAX_ATTEMPTS) throw new LlmError('Разметка зависла', false);
    await save(await metered(job.user_id, 'vibe', () => readWithModel(job.user_id, img.image)));
  } catch (e) {
    if (llmReady()) console.warn(`[reading] ${job.id}: ${(e as Error).message}`);
    const again = !(e instanceof LimitError) && !(e instanceof LlmError && !e.retryable) && job.attempts < MAX_ATTEMPTS;
    if (again) await q(`update refs set status = 'queued', locked_at = null, run_after = now() + make_interval(secs => $2) where id = $1`, [job.id, 4 * 3 ** (job.attempts - 1)]);
    // Модель не справилась: черновик по пикселям лучше, чем картинка, которую не найти.
    else await save({ type: null, tags: [], method: 'pixels', ...(await pixelScales(img.image)) });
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
  for (let i = 0; i < parallel; i++) void tick();
  console.log('[worker] запущен');
}
