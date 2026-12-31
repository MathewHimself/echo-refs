import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { InferenceSession } from 'onnxruntime-node';
import sharp from 'sharp';

/**
 * Встроенная модель SigLIP 2 (Google, Apache 2.0): превращает картинку в 768 чисел, по которым видно ощущение.
 * Работает на процессоре без ключа и сети. Скачивается один раз, 94 МБ, подлинность проверяем по отпечатку.
 */
const REPO = 'onnx-community/siglip2-base-patch16-256-ONNX/resolve/d1114256522a37ffa257a0a58017348ab0058db2/onnx/vision_model_quantized.onnx';
const SHA = 'f2eb8ccfa3dc0b3761d9ea9a39554fe0f2be71b247ad7f68a80720ec88895650';
const SOURCES = process.env.MODEL_URL ? [process.env.MODEL_URL] : [`https://huggingface.co/${REPO}`, `https://hf-mirror.com/${REPO}`];
const SIDE = 256;
export const DIM = 768;

const file = () => path.join(process.env.MODEL_DIR || path.join(process.cwd(), 'data/models'), `siglip2-base-256-${SHA.slice(0, 8)}.onnx`);

async function fingerprint(p: string): Promise<string> {
  const h = createHash('sha256');
  await pipeline(createReadStream(p), h);
  return h.digest('hex');
}

async function fetchModel(): Promise<string> {
  const to = file();
  if (existsSync(to)) return to;
  await mkdir(path.dirname(to), { recursive: true });
  let last: Error = new Error('нет источника');
  for (const url of SOURCES) {
    const part = `${to}.${process.pid}.part`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20 * 60_000) });
      if (!res.ok || !res.body) throw new Error(`ответ ${res.status}`);
      await pipeline(Readable.fromWeb(res.body as never), createWriteStream(part));
      if ((await fingerprint(part)) !== SHA) throw new Error('файл повреждён или подменён');
      await rename(part, to);
      return to;
    } catch (e) {
      last = e as Error;
      console.warn(`[eyes] ${new URL(url).host}: ${last.message}`);
      await rm(part, { force: true });
    }
  }
  throw last;
}

// Движок onnxruntime по умолчанию шлёт статистику в Microsoft. Выключаем до загрузки, позже уже не действует.
process.env.ORT_DISABLE_TELEMETRY = '1';

let session: Promise<InferenceSession> | null = null;
let failedAt = 0;
export const eyesOff = () => process.env.LOCAL_MODEL === '0';

/** Загружает модель. После неудачи пробуем снова не раньше чем через пять минут. */
export function openEyes(): Promise<InferenceSession> {
  if (eyesOff()) return Promise.reject(new Error('встроенная модель выключена'));
  if (!session) {
    if (Date.now() - failedAt < 5 * 60_000) return Promise.reject(new Error('модель пока недоступна'));
    session = (async () => {
      const ort = await import('onnxruntime-node');
      // Одно ядро и без ожидания вхолостую: картинка считается полсекунды, а компьютер остаётся отзывчивым.
      return ort.InferenceSession.create(await fetchModel(), { intraOpNumThreads: 1, interOpNumThreads: 1, extra: { session: { intra_op: { allow_spinning: '0' } } } });
    })();
    session.catch(() => { session = null; failedAt = Date.now(); });
  }
  return session;
}

// Картинки идут по одной, чтобы не занимать весь процессор.
let turn: Promise<unknown> = Promise.resolve();
export function see(image: Buffer): Promise<Float32Array> {
  const mine = turn.then(async () => {
    const s = await openEyes();
    const { Tensor } = await import('onnxruntime-node');
    const { data } = await sharp(image).resize(SIDE, SIDE, { fit: 'fill', kernel: 'linear' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    const n = SIDE * SIDE, x = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = data[i * 3 + c] / 127.5 - 1;
    const out = await s.run({ pixel_values: new Tensor('float32', x, [1, 3, SIDE, SIDE]) });
    return unit(out.pooler_output.data as Float32Array);
  });
  turn = mine.catch(() => {});
  return mine;
}

export function unit(v: ArrayLike<number>): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  const k = 1 / (Math.sqrt(s) || 1), out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] * k;
  return out;
}
export const pack = (v: Float32Array) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
export const unpack = (b: Buffer) => new Float32Array(new Uint8Array(b).buffer);
