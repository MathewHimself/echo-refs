import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import demo from '@/data/demo/demo.json';
import { normalizeImage, pixelScales, sameImage } from '@/lib/pixels';
import { toVibe, vibeSchema } from '@/lib/reading';
import { cleanTag, commonWords, DEFAULT_TAGS, mean, reasons, search, TYPES, vibeName, type Candidate } from '@/lib/vibe';

const all: Candidate[] = demo.map((d) => ({ id: d.file, type: d.type, scales: d.scales, tags: d.tags }));
const ask = (sources: string[], more = {}) => {
  const src = all.filter((c) => sources.includes(c.id));
  return { sources, scales: mean(src.map((s) => s.scales)), words: commonWords(src.map((s) => s.tags)), dropped: [], bannedTypes: [], ...more };
};
const img = (f: string) => readFileSync(`data/demo/${f}`);

describe('поиск по вайбу', () => {
  it('находит то же ощущение в других областях и не возвращает сами образцы', () => {
    const got = search(all, ask(['cup.jpg', 'wall.jpg'])).map((c) => c.id);
    expect(got.slice(0, 5)).toEqual(expect.arrayContaining(['bag.jpg', 'fog.jpg']));
    expect(got).not.toContain('cup.jpg');
    expect(got).not.toContain('party.jpg');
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
    const base = search(all, ask(['cup.jpg']));
    const got = search(all, ask(['cup.jpg'], { dropped: [base[0].id], bannedTypes: ['фото'] }));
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
    const a = await normalizeImage(img('party.jpg'));
    const b = await normalizeImage(await sharp(img('party.jpg')).resize(420).jpeg({ quality: 45 }).toBuffer());
    expect(a.sha).not.toBe(b.sha);
    expect(sameImage(a, b)).toBe(true);
    const prints = await Promise.all(demo.map(async (d) => normalizeImage(img(d.file))));
    prints.forEach((x, i) => prints.slice(i + 1).forEach((y, k) => expect(sameImage(x, y), `${demo[i].file} и ${demo[i + 1 + k].file}`).toBe(false)));
  });
  it('запасная разметка отличает тёплое от холодного и шум от гладкого', async () => {
    const [warm, cold, rough] = await Promise.all(['sun.jpg', 'bottle.jpg', 'linen.jpg'].map(async (f) => (await pixelScales(img(f))).scales));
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

it('пример размечен словами и областями, которые знает сервис', () => {
  for (const d of demo) {
    expect(TYPES).toContain(d.type);
    d.tags.forEach((t) => expect(DEFAULT_TAGS).toContain(t));
  }
  expect(cleanTag('  Для   ДИПЛОМА ')).toBe('для диплома');
});
