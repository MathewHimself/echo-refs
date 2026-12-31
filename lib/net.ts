import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import zlib from 'node:zlib';

/** Ошибка чужого сайта. Текст можно показать человеку. */
export class FetchError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
  }
  /** Сайт не ответил или просит подождать: позже может получиться. */
  get temporary() { return this.status === 429 || this.status >= 500; }
}

export const AGENT = 'EchoRefs/0.2 (+https://github.com/MathewHimself/echo-refs)';

// Адрес страницы присылает человек, поэтому сервер не должен ходить по внутренней сети.
// Адреса вида ::ffff:127.0.0.1 BlockList сам сверяет с правилами IPv4.
const closed = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) closed.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 96], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]] as const) closed.addSubnet(net, bits, 'ipv6');

export function isPrivate(ip: string): boolean {
  const kind = isIP(ip);
  return !kind || closed.check(ip, kind === 6 ? 'ipv6' : 'ipv4');
}

/** Исключения для тестов, в обычной жизни список пуст. */
const trusted = (u: URL) => (process.env.IMPORT_TRUST_HOSTS ?? '').split(',').filter(Boolean).includes(u.host);

/** Проверяем именно тот адрес, к которому подключимся: подменить DNS между проверкой и запросом нельзя. */
const guarded: LookupFunction = (host, options, done) => {
  dns.lookup(host, { all: true, family: options.family as number | undefined }, (err, list) => {
    if (err) return done(err, '', 4);
    if (!list.length || list.some((a) => isPrivate(a.address))) return done(new FetchError('Этот адрес недоступен'), '', 4);
    if (options.all) return (done as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, list);
    done(null, list[0].address, list[0].family);
  });
};

export function checkUrl(u: URL): void {
  if (trusted(u)) return;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!['http:', 'https:'].includes(u.protocol) || u.port || u.username || (isIP(host) && isPrivate(host))) throw new FetchError('Этот адрес недоступен');
}

export type Got = { url: URL; type: string; body: Buffer };
type Options = { max: number; accept: string; referer?: string; timeoutMs?: number };

export async function get(address: string, o: Options): Promise<Got> {
  let url: URL;
  try { url = new URL(address); } catch { throw new FetchError('Это не похоже на ссылку'); }
  const signal = AbortSignal.timeout(o.timeoutMs ?? 20_000);
  for (let hop = 0; hop < 6; hop++) {
    checkUrl(url);
    const r = await once(url, o, signal);
    if (!('next' in r)) return r;
    url = r.next;
  }
  throw new FetchError('Сайт переадресует по кругу');
}

function once(url: URL, o: Options, signal: AbortSignal): Promise<Got | { next: URL }> {
  return new Promise((ok, no) => {
    const fail = (e: unknown) => no(e instanceof FetchError ? e : new FetchError(signal.aborted ? 'Сайт отвечает слишком долго' : 'Сайт не открылся. Проверь ссылку.', 504));
    const req = (url.protocol === 'https:' ? https : http).get(url, {
      signal, lookup: trusted(url) ? undefined : guarded,
      headers: { 'user-agent': AGENT, accept: o.accept, 'accept-language': 'ru,en;q=0.8', 'accept-encoding': 'gzip, br', ...(o.referer ? { referer: o.referer } : {}) },
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.destroy();
        try { return ok({ next: new URL(res.headers.location, url) }); } catch { return fail(new FetchError('Сайт переадресует в никуда')); }
      }
      if (status !== 200) {
        res.destroy();
        return fail(new FetchError(status === 404 ? 'Такой страницы нет' : status === 429 ? 'Сайт просит подождать. Попробуй через минуту.' : [401, 403].includes(status) ? 'Сайт не пускает программы. Скопируй картинку и вставь через Ctrl+V.' : `Сайт ответил ошибкой ${status}`, status));
      }
      const enc = res.headers['content-encoding'];
      const stream = enc === 'gzip' ? res.pipe(zlib.createGunzip()) : enc === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
      res.on('error', fail);
      const parts: Buffer[] = [];
      let size = 0;
      stream.on('data', (d: Buffer) => {
        size += d.length;
        if (size > o.max) { req.destroy(); return fail(new FetchError('Файл слишком большой')); }
        parts.push(d);
      });
      stream.on('error', fail);
      stream.on('end', () => ok({ url, type: res.headers['content-type'] ?? '', body: Buffer.concat(parts) }));
    });
    req.on('error', fail);
  });
}

/** Разрешает ли robots.txt эту страницу. Берём самое длинное подходящее правило, как поисковики. */
export function robotsAllow(text: string, path: string): boolean {
  const groups: { agents: string[]; rules: [boolean, string][] }[] = [];
  let open = false;
  for (const line of text.split(/\r?\n/)) {
    const m = line.replace(/#.*/, '').match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(m[2].toLowerCase());
      open = true;
    } else if (key === 'allow' || key === 'disallow') {
      open = false;
      if (m[2]) groups.at(-1)?.rules.push([key === 'allow', m[2]]);
    }
  }
  const mine = groups.filter((g) => g.agents.includes('echorefs'));
  const rules = (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
  let best: [boolean, number] = [true, -1];
  for (const [allow, rule] of rules) {
    const re = new RegExp('^' + rule.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$'));
    if (re.test(path) && (rule.length > best[1] || (rule.length === best[1] && allow))) best = [allow, rule.length];
  }
  return best[0];
}
