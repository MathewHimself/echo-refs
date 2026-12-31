/** Правила вайба. Чистые функции без базы и сети: ими пользуются и сервер, и браузер, и тесты. */
export const SCALES = [
  { key: 'temperature', low: 'холодный', high: 'тёплый', tooLow: 'слишком холодно', tooHigh: 'слишком тепло', up: 'теплее', down: 'холоднее' },
  { key: 'loudness', low: 'тихий', high: 'громкий', tooLow: 'слишком тихо', tooHigh: 'слишком громко', up: 'громче', down: 'тише' },
  { key: 'roughness', low: 'чистый', high: 'шероховатый', tooLow: 'слишком чисто', tooHigh: 'слишком грязно', up: 'грубее', down: 'чище' },
  { key: 'playfulness', low: 'строгий', high: 'игривый', tooLow: 'слишком строго', tooHigh: 'слишком игриво', up: 'игривее', down: 'строже' },
  { key: 'era', low: 'ретро', high: 'футуристичный', tooLow: 'слишком старое', tooHigh: 'слишком цифровое', up: 'современнее', down: 'старше' },
  { key: 'density', low: 'воздушный', high: 'плотный', tooLow: 'слишком пусто', tooHigh: 'слишком плотно', up: 'плотнее', down: 'воздушнее' },
] as const;

export const TYPES = ['постер', 'экран', 'упаковка', 'предмет', 'фото', 'рисунок', 'печать', 'узор', 'обложка', 'айдентика', 'интерьер', 'архитектура'] as const;

/** С этого словаря начинает каждый. Дальше человек меняет его сам, и модель выбирает слова уже из его списка. */
export const DEFAULT_TAGS = [
  'архивный', 'воздушный', 'глянцевый', 'гравюра', 'дерзкий', 'каменный', 'кислотный', 'контрастный', 'наивный', 'природный',
  'расплывчатый', 'рейв', 'ритуальный', 'спокойный', 'странный', 'телесный', 'тёмный', 'уютный', 'цифровой',
];

export const clamp = (n: number) => Math.max(-2, Math.min(2, n));

export type Candidate = { id: string; type: string | null; scales: number[]; tags: string[] };
export type Query = { sources: string[]; scales: number[]; words: string[]; dropped: string[]; bannedTypes: string[] };

export function mean(list: number[][]): number[] {
  return SCALES.map((_, k) => (list.length ? list.reduce((s, v) => s + v[k], 0) / list.length : 0));
}

/** Самые частые слова выбранных картинок. */
export function commonWords(list: string[][], max = 5): string[] {
  const n = new Map<string, number>();
  list.flat().forEach((t) => n.set(t, (n.get(t) ?? 0) + 1));
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(([t]) => t);
}

/** Дальше этого среднего расхождения по шкале картинка уже не «то же ощущение», лучше показать меньше. */
const MAX_GAP = 1.3;
const LIMIT = 12;
const PER_TYPE = 3;

/**
 * Близость: 70% шкалы, 30% общие слова. Из одной области берём не больше трёх, чтобы рядом с сайтом оказались пластинка и кадр.
 * Если других областей не хватает, добираем ближайшими.
 */
export function search(all: Candidate[], query: Query): Candidate[] {
  const skip = new Set([...query.sources, ...query.dropped]);
  const scored = all
    .filter((c) => !skip.has(c.id) && !(c.type && query.bannedTypes.includes(c.type)))
    .map((c) => {
      const gap = Math.sqrt(c.scales.reduce((s, x, k) => s + (x - query.scales[k]) ** 2, 0) / SCALES.length);
      const shared = query.words.length ? c.tags.filter((t) => query.words.includes(t)).length / query.words.length : 0;
      return { c, gap, score: 0.7 * (gap / MAX_GAP) + 0.3 * (1 - shared) };
    })
    .filter((x) => x.gap <= MAX_GAP)
    .sort((a, b) => a.score - b.score);
  const n = new Map<string, number>();
  const first: typeof scored = [], rest: typeof scored = [];
  for (const x of scored) {
    const seen = x.c.type ? (n.get(x.c.type) ?? 0) : 0;
    if (x.c.type) n.set(x.c.type, seen + 1);
    (seen < PER_TYPE ? first : rest).push(x);
  }
  return [...first, ...rest].slice(0, LIMIT).map((x) => x.c);
}

/**
 * Рекомендации для проекта по выбранным тегам. Сначала картинки, где совпало больше тегов, среди равных ближе к общему настроению.
 * Если с тегами набралось мало, добираем похожие по шкалам.
 */
export function recommend<T extends Candidate>(all: T[], tags: string[], max = 24): T[] {
  if (!tags.length) return [];
  const hits = (c: T) => tags.filter((t) => c.tags.includes(t)).length;
  const marked = all.filter((c) => hits(c) > 0);
  if (!marked.length) return [];
  const best = Math.max(...marked.map(hits)), mood = mean(marked.filter((c) => hits(c) === best).map((c) => c.scales));
  const gap = (c: T) => Math.sqrt(c.scales.reduce((s, x, k) => s + (x - mood[k]) ** 2, 0) / SCALES.length);
  const first = marked.sort((a, b) => hits(b) - hits(a) || gap(a) - gap(b));
  const near = first.length >= 12 ? [] : all.filter((c) => !hits(c) && gap(c) <= 0.9).sort((a, b) => gap(a) - gap(b)).slice(0, 12 - first.length);
  return [...first, ...near].slice(0, max);
}

export type Reason = { label: string; scales: number[]; note: string };
/** Почему «не то»: предлагаем две шкалы, где картинка дальше всего от запроса, и сдвигаем запрос в обратную сторону. */
export function reasons(scales: number[], query: number[]): Reason[] {
  return SCALES.map((s, k) => ({ s, k, d: scales[k] - query[k] }))
    .filter((x) => Math.abs(x.d) >= 0.4)
    .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
    .slice(0, 2)
    .map(({ s, k, d }) => ({
      label: d > 0 ? s.tooHigh : s.tooLow,
      scales: query.map((x, i) => (i === k ? clamp(x - Math.sign(d) * 0.5) : x)),
      note: `Понял, беру ${d > 0 ? s.down : s.up}.`,
    }));
}

/** «Шероховатый, тихий, холодный»: до трёх самых выраженных шкал. */
export function vibeName(scales: number[]): string {
  const words = SCALES.map((s, k) => ({ w: scales[k] > 0 ? s.high : s.low, a: Math.abs(scales[k]) })).filter((x) => x.a >= 0.75).sort((a, b) => b.a - a.a).slice(0, 3).map((x) => x.w);
  return words.length ? capital(words.join(', ')) : 'Ровный, без крайностей';
}

export const capital = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const cleanTag = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 40);
