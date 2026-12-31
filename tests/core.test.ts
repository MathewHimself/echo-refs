import { paletteOf } from '@/lib/color';
import { findRefs, NOTHING, sameWord } from '@/lib/find';
import type { Ref } from '@/lib/store';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { normalizeImage, pixelScales, sameImage } from '@/lib/pixels';
import { toVibe, vibeSchema } from '@/lib/reading';
import { cleanTag, commonWords, mean, reasons, recommend, search, TYPES, vibeName, type Candidate } from '@/lib/vibe';
import { pictures } from './pictures';

const card = (id: string, type: string, scales: number[], ...tags: string[]): Candidate => ({ id, type, scales, tags });
const all = [
  card('чашка', 'предмет', [2, -2, 0, -1, -1, -1], 'уютный', 'спокойный'),
  card('стена', 'интерьер', [2, -2, 1, -1, -1, -1], 'уютный', 'спокойный'),
  card('пачка', 'упаковка', [2, -2, 0, -1, -1, -1], 'уютный', 'спокойный'),
  card('туман', 'фото', [2, -2, 1, -1, -1, -1], 'природный', 'спокойный'),
  card('праздник', 'постер', [1, 2, -2, 2, 0, 2], 'дерзкий'),
  card('снег', 'фото', [-2, -2, -1, -1, 0, -2], 'природный', 'спокойный'),
];
const ask = (sources: string[], more = {}) => {
  const src = all.filter((c) => sources.includes(c.id));
  return { sources, scales: mean(src.map((s) => s.scales)), words: commonWords(src.map((s) => s.tags)), dropped: [], bannedTypes: [], ...more };
};

describe('поиск по вайбу', () => {
  it('находит то же ощущение в других областях и не возвращает сами образцы', () => {
    const got = search(all, ask(['чашка', 'стена'])).map((c) => c.id);
    expect(got.slice(0, 5)).toEqual(expect.arrayContaining(['пачка', 'туман']));
    expect(got).not.toContain('чашка');
    expect(got).not.toContain('праздник');
  });
  it('берёт из одной области не больше трёх, пока хватает других', () => {
    const many = Array.from({ length: 9 }, (_, i): Candidate => ({ id: `p${i}`, type: 'постер', scales: [0, 0, 0, 0, 0, 0], tags: [] }));
    const other = Array.from({ length: 9 }, (_, i): Candidate => ({ id: `o${i}`, type: TYPES[1 + (i % 3)], scales: [1, 0, 0, 0, 0, 0], tags: [] }));
    const got = search([...many, ...other], { sources: [], scales: [0, 0, 0, 0, 0, 0], words: [], dropped: [], bannedTypes: [] });
    expect(got).toHaveLength(12);
    expect(got.filter((c) => c.type === 'постер')).toHaveLength(3);
  });
  it('далёкие картинки не подсовывает, даже если подборка выйдет короче', () => {
    const got = search([{ id: 'x', type: null, scales: [2, 2, 2, 2, 2, 2], tags: ['тёмный'] }], { sources: [], scales: [-2, -2, -2, -2, -2, -2], words: ['тёмный'], dropped: [], bannedTypes: [] });
    expect(got).toEqual([]);
  });
  it('учитывает отвергнутые картинки и области', () => {
    const base = search(all, ask(['чашка']));
    const got = search(all, ask(['чашка'], { dropped: [base[0].id], bannedTypes: ['фото'] }));
    expect(got.map((c) => c.id)).not.toContain(base[0].id);
    expect(got.some((c) => c.type === 'фото')).toBe(false);
  });
  it('причина «не то» сдвигает запрос в обратную сторону и не выходит за шкалу', () => {
    const [r] = reasons([2, 0, 0, 0, 0, 0], [-1.75, 0, 0, 0, 0, 0]);
    expect(r.label).toBe('слишком тепло');
    expect(r.scales[0]).toBe(-2);
    expect(reasons([0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0])).toEqual([]);
  });
  it('называет вайб по самым выраженным шкалам', () => {
    expect(vibeName([-1, -2, 1.5, 0, 0, 0])).toBe('Тихий, шероховатый, холодный');
    expect(vibeName([0, 0, 0, 0, 0, 0])).toBe('Ровный, без крайностей');
  });
});

describe('картинки', () => {
  it('узнаёт пережатую и уменьшенную копию, но не путает разные', async () => {
    const loud = await pictures.loud();
    const a = await normalizeImage(loud);
    const b = await normalizeImage(await sharp(loud).resize(300).jpeg({ quality: 45 }).toBuffer());
    expect(a.sha).not.toBe(b.sha);
    expect(sameImage(a, b)).toBe(true);
    const prints = await Promise.all(Object.values(pictures).map(async (p) => normalizeImage(await p())));
    prints.forEach((x, i) => prints.slice(i + 1).forEach((y, k) => expect(sameImage(x, y), `${i} и ${i + 1 + k}`).toBe(false)));
  });
  it('запасная разметка отличает тёплое от холодного и шум от гладкого', async () => {
    const [warm, cold, rough] = await Promise.all([pictures.warm, pictures.cold, pictures.rough].map(async (p) => (await pixelScales(await p())).scales));
    expect(warm[0]).toBeGreaterThan(cold[0]);
    expect(rough[2]).toBeGreaterThan(cold[2]);
    [warm, cold, rough].flat().forEach((x) => expect(Math.abs(x)).toBeLessThanOrEqual(2));
  });
  it('не картинку отклоняет', async () => {
    await expect(normalizeImage(Buffer.from('это текст'))).rejects.toThrow();
  });
});

describe('ответ модели', () => {
  const good = { temperature: 1, loudness: -2, roughness: 0, playfulness: 0, era: -1, density: 2, type: 'постер', tags: ['тёмный', 'тёмный'], why: ' Один свет.  ' };
  it('принимает только слова из словаря и целые оценки', () => {
    const schema = vibeSchema(['тёмный']);
    expect(schema.safeParse(good).success).toBe(true);
    expect(schema.safeParse({ ...good, tags: ['выдуманный'] }).success).toBe(false);
    expect(schema.safeParse({ ...good, loudness: 5 }).success).toBe(false);
    expect(vibeSchema([]).safeParse({ ...good, tags: [] }).success).toBe(true);
  });
  it('раскладывает оценки по порядку шкал и чистит текст', () => {
    expect(toVibe(good as never)).toMatchObject({ scales: [1, -2, 0, 0, -1, 2], tags: ['тёмный'], why: 'Один свет', method: 'ai' });
    expect(() => toVibe({ ...good, why: ' ' } as never)).toThrow();
  });
});

it('приводит названия тегов к одному виду', () => {
  expect(cleanTag('  Для   ДИПЛОМА ')).toBe('для диплома');
});

describe('рекомендации для проекта', () => {
  it('ставит вперёд картинки, где совпало больше тегов', () => {
    const got = recommend(all, ['уютный', 'спокойный']).map((c) => c.id);
    expect(new Set(got.slice(0, 3))).toEqual(new Set(['чашка', 'стена', 'пачка']));
    expect(got).toContain('снег');
    expect(got).not.toContain('праздник');
  });
  it('добирает похожие по настроению, если с тегом нашлось мало', () => {
    const extra = [...all, card('плед', 'фото', [2, -2, 0, -1, -1, -1])];
    expect(recommend(extra, ['уютный']).map((c) => c.id)).toContain('плед');
  });
  it('без тегов или без совпадений ничего не выдумывает', () => {
    expect(recommend(all, [])).toEqual([]);
    expect(recommend(all, ['рейв'])).toEqual([]);
  });
});

describe('поиск по словам и цвету', () => {
  const ref = (id: string, p: Partial<Ref>): Ref => ({ id, width: 1, height: 1, folder: '', source: 'site', type: null, scales: [0, 0, 0, 0, 0, 0], why: '', page: null, method: 'local', status: 'ready', tags: [], palette: [], ...p });
  const list = [
    ref('why', { why: 'кислотный цвет' }), ref('tag', { tags: ['кислотный'], palette: [['#d8342c', 0.5], ['#ffffff', 0.5]] }),
    ref('grey', { folder: 'Кернунн', palette: [['#808080', 0.9], ['#e0322b', 0.02]] }), ref('warm', { scales: [2, 0, 0, 0, 0, 0], type: 'фото', palette: [['#ffffff', 1]] }),
  ];
  const ids = (p: Partial<typeof NOTHING>) => findRefs(list, { ...NOTHING, ...p }).map((r) => r.id);
  it('находит слово в другой форме, тег ставит выше описания', () => {
    expect(ids({ text: 'кислотные' })).toEqual(['tag', 'why']);
    expect(ids({ text: 'керн' })).toEqual(['grey']);
    expect(ids({ text: 'тёплое фото' })).toEqual(['warm']);
    expect(sameWord('красивый', 'красный')).toBe(false);
  });
  it('цвет ищет и кружком, и словом, мелкую деталь не считает', () => {
    expect(ids({ color: '#e0322b' })).toEqual(['tag']);
    expect(ids({ text: 'красный' })).toEqual(['tag']);
    expect(ids({ tags: ['кислотный'], color: '#2b55d9' })).toEqual([]);
    expect(ids({})).toHaveLength(4);
  });
  it('палитра складывает близкие точки и хранит доли', () => {
    const p = paletteOf(Buffer.from([...Array(30).fill([255, 0, 0]), ...Array(30).fill([250, 4, 4]), ...Array(40).fill([255, 255, 255])].flat()));
    expect(p.map(([, s]) => s)).toEqual([0.6, 0.4]);
  });
});
