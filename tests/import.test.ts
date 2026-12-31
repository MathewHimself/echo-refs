import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { arenaBlock, arenaImages, arenaSlug, forbidden, largest, pageImages, toUrl } from '@/lib/import';
import { checkUrl, isPrivate, robotsAllow } from '@/lib/net';
import { isZip, unzipImages, wanted } from '@/lib/unzip';

const urls = (html: string, base = 'https://studio.com/work/case') => pageImages(html, new URL(base)).images.map((i) => i.url);

describe('картинки со страницы', () => {
  it('берёт крупный вариант, ленивую загрузку, фон и обложку видео', () => {
    expect(urls(`
      <img src="/a-small.jpg" srcset="/a-400.jpg 400w, /a-1600.jpg 1600w">
      <img src="data:image/gif;base64,R0" data-src="b.webp">
      <picture><source srcset="/c.avif 1x, /c-big.avif 2x"><img src="/c.avif"></picture>
      <div style="background-image: url('/d.png')"></div><video poster="//cdn.studio.com/e.jpg"></video>`)).toEqual([
      'https://studio.com/a-1600.jpg', 'https://studio.com/work/b.webp', 'https://studio.com/c-big.avif', 'https://studio.com/c.avif', 'https://studio.com/d.png', 'https://cdn.studio.com/e.jpg']);
  });
  it('пропускает логотипы, иконки, вектор, мелочь и повторы в другом размере', () => {
    expect(urls(`<img src="/logo.png"><img src="/img/play.svg"><img src="/icons/x.png"><img src="/s.jpg" width="40" height="40">
      <img src="/shot-800x600.jpg"><img src="/shot-1600x1200.jpg?v=2"><img src="/iconic-house.jpg">`)).toEqual(['https://studio.com/shot-800x600.jpg', 'https://studio.com/iconic-house.jpg']);
  });
  it('достаёт оригинал из Next.js и адреса из данных страницы', () => {
    expect(urls('<img src="/_next/image?url=%2Fmedia%2Fhero.jpg&w=640&q=75">')).toEqual(['https://studio.com/media/hero.jpg']);
    expect(urls('<script>{"cover":"https:\\/\\/cdn.site.com\\/x.jpg","name":"a.jpg"}</script>')).toEqual(['https://cdn.site.com/x.jpg']);
  });
  it('понимает srcset с запятыми внутри адреса', () => {
    expect(largest('https://cdn.x/w_400,h_300/a.jpg 400w, https://cdn.x/w_900,h_700/a.jpg 900w')).toBe('https://cdn.x/w_900,h_700/a.jpg');
  });
});

describe('ссылки', () => {
  it('понимает канал Are.na и не путает его с блоком', () => {
    expect(arenaSlug(toUrl('are.na/charles/arena-influences'))).toBe('arena-influences');
    expect(() => arenaSlug(toUrl('https://www.are.na/block/123'))).toThrow('канал');
    expect(arenaBlock(toUrl('https://www.are.na/block/123'))).toBe('123');
    expect(arenaBlock(toUrl('are.na/blocks/123/'))).toBe('123');
    expect(arenaBlock(toUrl('are.na/charles/arena-influences'))).toBeNull();
    const link = { id: 8, type: 'Link', source: { url: 'https://site.com/a' }, image: { src: 'o', width: 10, height: 20 } };
    expect(arenaImages([link])).toEqual([]);
    expect(arenaImages([link], true)[0]).toMatchObject({ url: 'o', page: 'https://site.com/a' });
    expect(arenaImages([{ id: 5, type: 'Text', source: null, image: null }, { id: 7, type: 'Image', source: null, image: { src: 'o', width: 10, height: 20, small: { src: 's' }, large: { src: 'l' } } }])).toEqual([{ url: 'l', thumb: 's', page: 'https://www.are.na/block/7', width: 10, height: 20 }]);
  });
  it('не собирает там, где это запрещено правилами', () => {
    for (const u of ['cosmos.so/a/b', 'https://www.cosmos.so/x', 'ru.pinterest.com/pin/1', 'https://i.pinimg.com/a.jpg', 'pin.it/x']) expect(forbidden(toUrl(u)), u).toMatch(/Ctrl\+V/);
    expect(forbidden(toUrl('https://notcosmos.so'))).toBeNull();
  });
  it('не ходит во внутреннюю сеть', () => {
    for (const ip of ['127.0.0.1', '10.1.1.1', '192.168.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1', 'мусор']) expect(isPrivate(ip), ip).toBe(true);
    for (const ip of ['8.8.8.8', '2606:4700::1111']) expect(isPrivate(ip), ip).toBe(false);
    for (const u of ['http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'http://a.com:5432/', 'file:///etc/passwd', 'http://u:p@a.com/']) expect(() => checkUrl(new URL(u)), u).toThrow();
    expect(() => checkUrl(new URL('https://halfof8.com/journal'))).not.toThrow();
  });
  it('слушается robots.txt', () => {
    const t = 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nAllow: /private/open\nDisallow: /*.pdf$';
    expect(robotsAllow(t, '/work')).toBe(true);
    expect(robotsAllow(t, '/private/x')).toBe(false);
    expect(robotsAllow(t, '/private/open/1')).toBe(true);
    expect(robotsAllow(t, '/a.pdf')).toBe(false);
    expect(robotsAllow(t + '\nUser-agent: EchoRefs\nDisallow: /', '/work')).toBe(false);
    expect(robotsAllow('', '/')).toBe(true);
  });
});

it('достаёт из архива только картинки', async () => {
  const b = new Uint8Array([1, 2, 3]);
  const zip = new File([zipSync({ 'рефы/а.jpg': b, 'рефы/.b.png': b, '__MACOSX/рефы/а.jpg': b, 'readme.txt': b, 'c.WEBP': b }) as BlobPart], 'Мои рефы.zip');
  expect(isZip(zip)).toBe(true);
  const r = await unzipImages(zip);
  expect(r.folder).toBe('Мои рефы');
  expect(r.files.map((f) => f.name).sort()).toEqual(['c.WEBP', 'а.jpg']);
  expect(wanted('big.jpg', 30 * 1024 * 1024)).toBe(false);
  await expect(unzipImages(new File([b as BlobPart], 'bad.zip'))).rejects.toThrow('не открылся');
});
