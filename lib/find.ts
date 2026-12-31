import { COLORS, colorShare, hasColor } from './color';
import type { Ref } from './store';
import { SCALES } from './vibe';

export type Find = { text: string; tags: string[]; color: string };
export const NOTHING: Find = { text: '', tags: [], color: '' };
export const isFinding = (f: Find) => Boolean(f.text.trim() || f.tags.length || f.color);

export const wordsOf = (s: string) => s.toLowerCase().replaceAll('ё', 'е').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** «Кислотные» находит «кислотный»: сравниваем без окончания. */
export function sameWord(typed: string, word: string): boolean {
  if (word.startsWith(typed)) return true;
  let n = 0;
  while (n < typed.length && typed[n] === word[n]) n++;
  return n >= Math.max(4, typed.length - 2) && word.length - n <= 3;
}

/** Насколько картинка подходит под слово. Тег важнее папки, папка важнее описания. */
function weight(r: Ref, typed: string): number {
  const hit = (s: string | null) => Boolean(s) && wordsOf(s!).some((w) => sameWord(typed, w));
  if (r.tags.some(hit)) return 4;
  if (hit(r.folder) || hit(r.type)) return 3;
  const color = typed.length > 2 && COLORS.find(([name]) => sameWord(typed, wordsOf(name)[0]));
  if (color && hasColor(r.palette, color[1])) return 2 + colorShare(r.palette, color[1]);
  if (hit(r.why) || SCALES.some((s, k) => (r.scales[k] >= 1 && hit(s.high)) || (r.scales[k] <= -1 && hit(s.low)))) return 2;
  return r.page && URL.canParse(r.page) && hit(new URL(r.page).hostname) ? 1 : 0;
}

/** Каждое слово, каждый тег и цвет должны подойти. Первыми идут самые точные, при равенстве порядок прежний. */
export function findRefs(refs: Ref[], f: Find): Ref[] {
  if (!isFinding(f)) return refs;
  const words = wordsOf(f.text);
  return refs.flatMap((r) => {
    if (!f.tags.every((t) => r.tags.includes(t)) || (f.color && !hasColor(r.palette, f.color))) return [];
    let score = f.color ? colorShare(r.palette, f.color) * 4 : 0;
    for (const w of words) { const s = weight(r, w); if (!s) return []; score += s; }
    return [{ r, score }];
  }).sort((a, b) => b.score - a.score).map((x) => x.r);
}
