import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { paletteOf, type Palette } from './color';
import { clamp } from './vibe';

// Обработка картинок не должна отнимать процессор у страниц: одно ядро на файл.
sharp.concurrency(1);

/** Приводит любую картинку к JPEG без метаданных и считает отпечатки для поиска дублей. */
export async function normalizeImage(input: Buffer) {
  const base = sharp(input, { limitInputPixels: 80_000_000 }).rotate().flatten({ background: '#ffffff' });
  const { data: image, info } = await base.clone().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer({ resolveWithObject: true });
  const thumb = await sharp(image).resize(480, 1000, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
  return { image, thumb, width: info.width, height: info.height, sha: createHash('sha256').update(input).digest('hex'), print: await fingerprint(image), palette: await colorsOf(thumb) };
}

export async function colorsOf(img: Buffer): Promise<Palette> {
  return paletteOf(await sharp(img).resize(64, 64, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer());
}

/** Отпечаток: картинка, сжатая до 12×12 цветных точек. Пережатая копия даёт почти такие же точки. */
export async function fingerprint(img: Buffer): Promise<string> {
  return (await sharp(img).resize(12, 12, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer()).toString('hex');
}

export function printGap(a: string, b: string): number {
  const x = Buffer.from(a, 'hex'), y = Buffer.from(b, 'hex');
  return x.length === y.length ? x.reduce((s, v, i) => s + Math.abs(v - y[i]), 0) / x.length : 255;
}

export type Print = { print: string; width: number; height: number };
/** Та же картинка, даже если её пережали или уменьшили. На наших 79 картинках у разных расхождение было не меньше 14. */
export function sameImage(a: Print, b: Print): boolean {
  const ra = a.width / a.height, rb = b.width / b.height;
  return Math.abs(ra - rb) / Math.max(ra, rb) < 0.02 && printGap(a.print, b.print) <= 5;
}

/**
 * Запасная разметка без модели: тепло, громкость, фактуру и плотность видно по пикселям.
 * Игривость и эпоху так не определить, они остаются нулями, и человек может поправить сам.
 */
export async function pixelScales(img: Buffer): Promise<{ scales: number[]; why: string }> {
  const n = 160;
  const { data } = await sharp(img).resize(n, n, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const lum = new Float32Array(n * n);
  let warm = 0, sat = 0, sum = 0, sq = 0;
  for (let i = 0; i < n * n; i++) {
    const r = data[i * 3] / 255, g = data[i * 3 + 1] / 255, b = data[i * 3 + 2] / 255;
    warm += r - b;
    sat += Math.max(r, g, b) - Math.min(r, g, b);
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    lum[i] = l; sum += l; sq += l * l;
  }
  const N = n * n, mean = sum / N, contrast = Math.sqrt(Math.max(0, sq / N - mean * mean));
  warm /= N; sat /= N;
  let fine = 0, busy = 0;
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = y * n + x;
    const edge = Math.abs(lum[i + 1] - lum[i - 1]) + Math.abs(lum[i + n] - lum[i - n]);
    const lap = Math.abs(4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - n] - lum[i + n]);
    // Мелкая рябь: резкость без крупного края. Она похожа на зерно, ткань, камень.
    if (lap > 0.03 && lap < 0.5) fine++;
    if (edge > 0.08) busy++;
  }
  fine /= N; busy /= N;
  const half = (x: number) => Math.round(clamp(x) * 2) / 2;
  const scales = [half(warm * 9), half(sat * 5 + contrast * 2.4 - 0.9), half(fine * 5 - 1.2), 0, 0, half(busy * 5 - 1.2)];
  const words = [
    scales[1] >= 1 ? 'насыщенный цвет' : scales[1] <= -1 ? 'приглушённый цвет' : mean < 0.35 ? 'тёмный тон' : 'спокойный тон',
    scales[2] >= 1 ? 'заметная фактура' : scales[5] <= -1 ? 'много пустоты' : 'ровные формы',
  ];
  return { scales, why: words.join(' и ') };
}
