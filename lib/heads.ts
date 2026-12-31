import raw from '../data/heads.json';
import { DIM, unit } from './eyes';
import { clamp, SCALES } from './vibe';

/**
 * Перевод 768 чисел модели в шкалы, область и теги. Веса получены на 79 картинках с ручной разметкой:
 * теги и смысл шкал заданы словами, а точные масштабы подобраны по примерам. Как именно, см. docs/model.md.
 */
const floats = (s: string) => new Float32Array(new Uint8Array(Buffer.from(s, 'base64')).buffer);
const W = floats(raw.weights), MEAN = floats(raw.mean);
const TAGS = raw.tags, TYPES = raw.types;

/** За счёт чего возникает ощущение: объяснение для самых заметных тегов. */
const BY: Record<string, string> = {
  архивный: 'вид старой печати', воздушный: 'много пустоты', глянцевый: 'глянец и блики', гравюра: 'чёрная линия', дерзкий: 'крупные яркие формы',
  каменный: 'фактура камня', кислотный: 'неоновый цвет', контрастный: 'резкий контраст', наивный: 'простые милые формы', природный: 'природные материалы',
  расплывчатый: 'размытые края', рейв: 'клубная графика', ритуальный: 'знаки и ритуальные мотивы', спокойный: 'мало деталей', странный: 'неожиданное сочетание',
  телесный: 'живая ткань', тёмный: 'тёмный фон', уютный: 'мягкие тёплые тона', цифровой: 'экранная графика',
};

const dot = (row: number, v: Float32Array) => { let s = 0; for (let i = 0; i < DIM; i++) s += W[row * DIM + i] * v[i]; return s; };

export function describe(v: Float32Array): { type: string; scales: number[]; tags: string[]; why: string } {
  const all = raw.bias.map((b, row) => dot(row, v) + b);
  const tagScores = TAGS.map((t, i) => [t, all[i]] as const).sort((a, b) => b[1] - a[1]);
  // Самый заметный тег есть всегда, остальные только если выделяются на фоне других картинок.
  const tags = tagScores.filter(([, s], i) => i === 0 || (i < 3 && s > 1.1)).map(([t]) => t);
  const typeScores = all.slice(TAGS.length, TAGS.length + TYPES.length);
  const scales = SCALES.map((_, k) => Math.round(clamp(all[TAGS.length + TYPES.length + k]) * 2) / 2 + 0);
  return { type: TYPES[typeScores.indexOf(Math.max(...typeScores))], scales, tags, why: tags.slice(0, 2).map((t) => BY[t]).join(' и ') };
}

const centered = (v: Float32Array) => unit(v.map((x, i) => x - MEAN[i]));
const cos = (a: Float32Array, b: Float32Array) => { let s = 0; for (let i = 0; i < DIM; i++) s += a[i] * b[i]; return s; };
const middle = (list: Float32Array[]) => unit(list[0].map((_, i) => list.reduce((s, v) => s + v[i], 0)));

/** Тег по примерам человека: достаточно трёх картинок. Порог строим по тому, насколько похожи сами примеры. */
export const MIN_EXAMPLES = 3;
export function learnTag(examples: Float32Array[]): ((v: Float32Array) => boolean) | null {
  if (examples.length < MIN_EXAMPLES) return null;
  const ex = examples.slice(0, 40).map(centered);
  const own = ex.map((e, i) => cos(e, middle(ex.filter((_, j) => j !== i))));
  const limit = Math.max(0.2, own.reduce((s, x) => s + x, 0) / own.length);
  const c = middle(ex);
  return (v) => cos(centered(v), c) >= limit;
}
