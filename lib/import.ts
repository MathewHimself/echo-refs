import { parse } from 'node-html-parser';
import { FetchError, get, robotsAllow } from './net';

export type Found = { url: string; thumb: string; page: string; width?: number; height?: number };
export type Look = { kind: 'arena' | 'page'; title: string; images: Found[]; more: boolean };

const MAX = 300;
const IMAGE = 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8';
const ARENA = () => process.env.ARENA_API || 'https://api.are.na';

export function toUrl(text: string): URL {
  const s = text.trim();
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) && !/^[\w.-]+:\d/.test(s) ? s : `https://${s}`);
    if (u.hostname.includes('.') || process.env.IMPORT_TRUST_HOSTS) return u;
  } catch { /* ниже общая ошибка */ }
  throw new FetchError('Это не похоже на ссылку');
}

const on = (u: URL, host: string) => u.hostname === host || u.hostname.endsWith(`.${host}`);

/** Сервисы, где автоматический сбор запрещён правилами. Не обходим, а подсказываем, как взять картинку руками. */
export function forbidden(u: URL): string | null {
  const name = on(u, 'cosmos.so') ? 'Cosmos' : /(^|\.)pinterest\.[a-z.]+$|(^|\.)pinimg\.com$|^pin\.it$/.test(u.hostname) ? 'Pinterest' : null;
  return name && `${name} запрещает забирать картинки программами. Скопируй нужную в браузере и вставь сюда через Ctrl+V.`;
}

export async function look(text: string): Promise<Look> {
  const u = toUrl(text);
  const no = forbidden(u);
  if (no) throw new FetchError(no);
  return on(u, 'are.na') ? arena(u) : page(u);
}

type Block = { id: number; type: string; state?: string; source: { url?: string } | null; image: { src: string; width: number; height: number; small?: { src: string }; large?: { src: string } } | null };
type Contents = { meta: { total_pages: number; has_more_pages: boolean }; data: Block[] };

export function arenaSlug(u: URL): string {
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length < 2 || ['block', 'blocks', 'editorial', 'about', 'developers', 'explore', 'search'].includes(parts[0])) throw new FetchError('Нужна ссылка на канал или блок: are.na/имя/канал или are.na/block/123');
  return parts[1] === 'channels' && parts[2] ? parts[2] : parts[1];
}

/** Номер блока из ссылок вида are.na/block/123. */
export function arenaBlock(u: URL): string | null {
  const [a, id] = u.pathname.split('/').filter(Boolean);
  return /^blocks?$/.test(a ?? '') && /^\d+$/.test(id ?? '') ? id : null;
}

/** Из канала берём только картинки, а у блока, который человек выбрал сам, подойдёт и превью ссылки или файла. */
export const arenaImages = (blocks: Block[], previews = false): Found[] =>
  blocks.flatMap((b) => ((previews || b.type === 'Image') && b.image ? [{ url: b.image.large?.src ?? b.image.src, thumb: b.image.small?.src ?? b.image.src, page: b.source?.url || `https://www.are.na/block/${b.id}`, width: b.image.width, height: b.image.height }] : []));

async function arena(u: URL): Promise<Look> {
  const id = arenaBlock(u);
  const slug = id ? '' : arenaSlug(u);
  const root = id ? `/v3/blocks/${id}` : `/v3/channels/${encodeURIComponent(slug)}`;
  const ask = async <T>(path: string): Promise<T> => {
    try {
      return JSON.parse((await get(`${ARENA()}${root}${path}`, { max: 8_000_000, accept: 'application/json' })).body.toString()) as T;
    } catch (e) {
      if (e instanceof FetchError && [401, 403, 404].includes(e.status)) throw new FetchError(id ? 'Блок закрытый или не существует.' : 'Канал закрытый или не существует. Подойдёт любой открытый.');
      if (e instanceof FetchError && e.status === 429) throw new FetchError('Are.na просит подождать. Попробуй через минуту.');
      throw e instanceof FetchError ? e : new FetchError('Are.na ответила непонятно. Попробуй позже.');
    }
  };
  if (id) {
    const block = await ask<Block>('');
    const images = arenaImages([block], true);
    if (!images.length) throw new FetchError(block.state === 'processing' ? 'Are.na ещё обрабатывает этот блок. Попробуй через минуту.' : 'В этом блоке нет картинки');
    // Отдельные блоки собираем в одну папку, иначе у каждой картинки была бы своя.
    return { kind: 'arena', title: 'Are.na', images, more: false };
  }
  const channel = await ask<{ title?: string }>('');
  const images: Found[] = [];
  let more = false;
  // Без входа Are.na разрешает 30 запросов в минуту, поэтому за раз берём не больше пяти страниц.
  for (let n = 1; n <= 5; n++) {
    const r = await ask<Contents>(`/contents?per=100&page=${n}`);
    images.push(...arenaImages(r.data));
    more = r.meta.has_more_pages;
    if (!more || images.length >= MAX) break;
  }
  if (!images.length) throw new FetchError('В этом канале нет картинок');
  return { kind: 'arena', title: channel.title || slug, images: images.slice(0, MAX), more: more || images.length > MAX };
}

async function page(u: URL): Promise<Look> {
  const robots = await get(new URL('/robots.txt', u).href, { max: 500_000, accept: 'text/plain', timeoutMs: 8000 }).then((r) => (r.type.includes('html') ? '' : r.body.toString()), () => '');
  if (!robotsAllow(robots, u.pathname + u.search)) throw new FetchError('Владелец сайта закрыл эту страницу от программ. Скопируй картинку в браузере и вставь через Ctrl+V.');
  const got = await get(u.href, { max: 8_000_000, accept: 'text/html,application/xhtml+xml,image/*;q=0.9' });
  const no = forbidden(got.url);
  if (no) throw new FetchError(no);
  if (got.type.startsWith('image/')) return { kind: 'page', title: got.url.hostname, images: [{ url: got.url.href, thumb: got.url.href, page: got.url.href }], more: false };
  if (!got.type.includes('html')) throw new FetchError('По этой ссылке не страница и не картинка');
  const { title, images } = pageImages(got.body.toString(), got.url);
  if (!images.length) throw new FetchError('Картинок в коде страницы нет: сайт рисует их сам уже в браузере. Скопируй нужные и вставь через Ctrl+V.');
  return { kind: 'page', title, images: images.slice(0, MAX), more: images.length > MAX };
}

const EXT = /\.(jpe?g|png|webp|avif)(?=$|[?#])/i;
const JUNK = /(^|[/_.-])(logo|icon|favicon|sprite|avatar|pixel|badge|emoji|flag|cursor|placeholder|blank|spacer)s?([/_.-]|\d|$)/i;

/** Самый крупный вариант из srcset: «a.jpg 400w, b.jpg 1600w» или «a.jpg, b.jpg 2x». */
export function largest(srcset: string): string | null {
  let best: [string, number] | null = null;
  for (const m of srcset.matchAll(/\s*,?\s*(\S*[^\s,])(?:\s+([\d.]+)([wx]))?\s*(?=,|$)/g)) {
    const size = m[2] ? Number(m[2]) * (m[3] === 'x' ? 1000 : 1) : 1000;
    if (!best || size > best[1]) best = [m[1], size];
  }
  return best && best[0];
}

/** Одна и та же картинка в разных размерах: обрезаем параметры и суффиксы вроде -800x600. */
const same = (u: URL) => u.host + decodeURI(u.pathname).replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, '').replace(/@[23]x(?=\.\w+$)/, '').toLowerCase();

export function pageImages(html: string, base: URL): { title: string; images: Found[] } {
  const doc = parse(html, { blockTextElements: { script: true, style: true, noscript: false } });
  const root = (() => { try { return new URL(doc.querySelector('base')?.getAttribute('href') ?? '', base); } catch { return base; } })();
  const out = new Map<string, Found>();
  const add = (raw: string | null | undefined, w = 0, h = 0) => {
    if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return;
    let u: URL;
    try {
      u = new URL(raw.trim(), root);
      // Next.js отдаёт уменьшенную копию, а адрес оригинала лежит в параметре.
      if (u.pathname.endsWith('/_next/image') && u.searchParams.get('url')) u = new URL(u.searchParams.get('url')!, root);
      if (!/^https?:$/.test(u.protocol) || /\.(svg|gif|ico)$/i.test(u.pathname) || JUNK.test(u.pathname) || forbidden(u)) return;
      if ((w && w < 200) || (h && h < 200)) return;
      const key = same(u);
      if (!out.has(key)) out.set(key, { url: u.href, thumb: u.href, page: base.href });
    } catch { /* кривой адрес пропускаем */ }
  };
  const css = (s: string) => { for (const m of s.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) if (EXT.test(m[2])) add(m[2]); };

  for (const el of doc.querySelectorAll('img, source, video, [style], [data-src], [data-bg]')) {
    const a = (n: string) => el.getAttribute(n);
    const tag = el.rawTagName?.toLowerCase();
    if (a('style')) css(a('style')!);
    add(a('data-bg'));
    if (tag === 'video') add(a('poster'));
    if (tag === 'source' && !(a('srcset') || a('data-srcset'))) continue;
    if (tag !== 'img' && tag !== 'source' && !a('data-src')) continue;
    const px = (n: string) => (/^\d+$/.test(a(n) ?? '') ? Number(a(n)) : 0);
    const set = a('srcset') || a('data-srcset');
    const big = set ? largest(set) : null;
    add(big || a('data-src') || a('data-lazy-src') || a('data-original') || a('src'), px('width'), px('height'));
  }
  doc.querySelectorAll('style').forEach((s) => css(s.text));
  // Сайты на React часто держат данные страницы в скрипте. Смотрим туда, только если в разметке почти пусто.
  if (out.size < 4) for (const s of doc.querySelectorAll('script')) for (const m of s.text.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').matchAll(/["'(]((?:https?:)?\/\/?[^"'()\s\\<>]+?\.(?:jpe?g|png|webp|avif)(?:\?[^"'()\s\\<>]*)?)["')]/gi)) add(m[1]);
  // Картинка для соцсетей часто повторяет обложку, берём её, если больше ничего нет.
  if (!out.size) add(doc.querySelector('meta[property="og:image"]')?.getAttribute('content'));
  const title = (doc.querySelector('meta[property="og:site_name"]')?.getAttribute('content') || doc.querySelector('title')?.text || base.hostname).replace(/\s+/g, ' ').trim().slice(0, 60);
  return { title, images: [...out.values()] };
}

export async function download(url: string, page: string): Promise<Buffer> {
  const no = forbidden(toUrl(url));
  if (no) throw new FetchError(no);
  return (await get(url, { max: 20 * 1024 * 1024, accept: IMAGE, referer: page })).body;
}
