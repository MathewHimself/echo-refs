/** Главные цвета картинки: цвет и какую долю он занимает. */
export type Palette = [hex: string, share: number][];
type Lab = [number, number, number];

export const COLORS: [name: string, hex: string][] = [
  ['красный', '#e0322b'], ['оранжевый', '#f08a24'], ['жёлтый', '#f5d327'], ['зелёный', '#3fae4a'], ['голубой', '#5cc3ea'], ['синий', '#2b55d9'], ['фиолетовый', '#a474e2'],
  ['розовый', '#f285b8'], ['коричневый', '#7d4e2d'], ['бежевый', '#dcc9a8'], ['белый', '#ffffff'], ['серый', '#8f8f8f'], ['чёрный', '#0a0a0a'],
];

/** OKLab: расстояния в нём близки к тому, насколько разными цвета кажутся глазу. */
export function toLab(r: number, g: number, b: number): Lab {
  const f = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const R = f(r), G = f(g), B = f(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459085 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const known = new Map<string, Lab>();
const lab = (hex: string): Lab => {
  let v = known.get(hex);
  if (!v) known.set(hex, (v = toLab(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16))));
  return v;
};

const NEAR = 0.13;
const chroma = (v: Lab) => Math.hypot(v[1], v[2]);
/** У яркого цвета главное оттенок, светлые и тёмные варианты считаются своими. У бежевого и коричневого важна и светлота, у серых только она. */
function gap(a: Lab, b: Lab): number {
  const ca = chroma(a), cb = chroma(b), light = a[0] - b[0];
  if (ca < 0.03) return cb < 0.035 ? Math.abs(light) : 1;
  if (cb < Math.max(0.03, ca * 0.4)) return 1;
  const turn = Math.atan2(a[1] * b[2] - a[2] * b[1], a[1] * b[1] + a[2] * b[2]);
  return Math.hypot(light * (ca > 0.12 ? 0.35 : 0.8), (ca - cb) * 0.6, Math.sin(turn / 2) * 0.56);
}
/** Сколько в картинке этого цвета, 0…1. */
export function colorShare(palette: Palette | null, hex: string): number {
  const a = lab(hex);
  return (palette ?? []).reduce((sum, [h, share]) => { const g = gap(a, lab(h)); return g < NEAR ? sum + share * (1 - (g / NEAR) ** 2) : sum; }, 0);
}
/** Маленькая красная кнопка не делает картинку красной, а белое поле и чёрный текст есть почти везде, с них спрос выше. */
export const hasColor = (palette: Palette | null, hex: string) => colorShare(palette, hex) >= (chroma(lab(hex)) < 0.03 ? 0.2 : 0.04);

/** Собирает близкие точки в группы и оставляет до семи заметных. */
export function paletteOf(rgb: Uint8Array | Buffer): Palette {
  const cells = new Map<string, { n: number; rgb: number[]; lab: Lab }>();
  for (let i = 0; i + 2 < rgb.length; i += 3) {
    const v = toLab(rgb[i], rgb[i + 1], rgb[i + 2]), key = v.map((x) => Math.round(x / 0.05)).join();
    const c = cells.get(key);
    if (!c) cells.set(key, { n: 1, rgb: [rgb[i], rgb[i + 1], rgb[i + 2]], lab: v });
    else { c.n++; for (let k = 0; k < 3; k++) { c.rgb[k] += rgb[i + k]; c.lab[k] += (v[k] - c.lab[k]) / c.n; } }
  }
  const groups: { n: number; rgb: number[]; lab: Lab }[] = [];
  for (const c of [...cells.values()].sort((a, b) => b.n - a.n)) {
    const g = groups.find((x) => Math.hypot(x.lab[0] - c.lab[0], x.lab[1] - c.lab[1], x.lab[2] - c.lab[2]) < 0.08);
    if (g) { g.n += c.n; for (let k = 0; k < 3; k++) g.rgb[k] += c.rgb[k]; } else groups.push(c);
  }
  const total = rgb.length / 3;
  return groups.sort((a, b) => b.n - a.n).slice(0, 7).filter((g) => g.n / total >= 0.015)
    .map((g) => ['#' + g.rgb.map((v) => Math.round(v / g.n).toString(16).padStart(2, '0')).join(''), Math.round((g.n / total) * 1000) / 1000]);
}
