import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import demo from '@/data/demo/demo.json';
import raw from '@/data/heads.json';
import { DIM, pack, see, unit, unpack } from '@/lib/eyes';
import { describe as read, learnTag } from '@/lib/heads';
import { DEFAULT_TAGS, SCALES, TYPES } from '@/lib/vibe';

const rnd = (seed: number) => { let s = seed; return unit(Array.from({ length: DIM }, () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5)); };
const near = (v: Float32Array, seed: number, k: number) => { const n = rnd(seed); return unit(v.map((x, i) => x + n[i] * k)); };

describe('встроенная модель', () => {
  it('знает те же теги и области, что и сервис', () => {
    expect([...raw.tags].sort()).toEqual([...DEFAULT_TAGS].sort());
    expect(raw.types).toEqual([...TYPES]);
    expect(raw.bias).toHaveLength(DEFAULT_TAGS.length + TYPES.length + SCALES.length);
  });
  it('всегда даёт допустимый ответ', () => {
    for (let i = 1; i < 30; i++) {
      const d = read(rnd(i));
      expect(d.scales).toHaveLength(6);
      d.scales.forEach((x) => { expect(Math.abs(x)).toBeLessThanOrEqual(2); expect(Number.isInteger(x * 2)).toBe(true); });
      expect(d.tags.length).toBeGreaterThan(0);
      expect(d.tags.length).toBeLessThanOrEqual(3);
      expect(d.why).toBeTruthy();
    }
  });
  it('числа не теряются при записи в базу', () => {
    const v = rnd(3);
    expect(unpack(Buffer.from(pack(v)))).toEqual(v);
  });
  it('учится тегу по трём примерам и не берётся за меньшее', () => {
    const cat = rnd(5), other = rnd(77);
    expect(learnTag([near(cat, 1, 0.2), near(cat, 2, 0.2)])).toBeNull();
    const fits = learnTag([1, 2, 3, 4].map((i) => near(cat, i, 0.4)))!;
    expect(fits(near(cat, 9, 0.2))).toBe(true);
    expect(fits(near(other, 9, 0.2))).toBe(false);
  });
});

// Сама модель весит 94 МБ, поэтому проверяем её, только если она уже скачана.
const dir = process.env.MODEL_DIR || 'data/models';
describe.skipIf(!existsSync(dir) || !readdirSync(dir).some((f) => f.endsWith('.onnx')))('на картинках из примера', () => {
  it('отличает тёплое от холодного, тихое от громкого и попадает в теги', async () => {
    const got = new Map<string, ReturnType<typeof read>>();
    for (const d of demo) got.set(d.file, read(await see(readFileSync(`data/demo/${d.file}`))));
    const s = (f: string) => got.get(f)!.scales;
    expect(s('sun.jpg')[0]).toBeGreaterThan(s('bottle.jpg')[0]);
    expect(s('party.jpg')[1]).toBeGreaterThan(s('snow.jpg')[1]);
    expect(s('chrome.jpg')[4]).toBeGreaterThan(s('match.jpg')[4]);
    const hit = demo.filter((d) => got.get(d.file)!.tags.some((t) => d.tags.includes(t))).length;
    expect(hit / demo.length).toBeGreaterThan(0.75);
  }, 90_000);
});
