import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cookies } from 'next/headers';
import type { PoolClient } from 'pg';
import demo from '../data/demo/demo.json';
import { q, tx } from './db';
import { llmReady } from './llm';
import { normalizeImage, sameImage, type Print } from './pixels';
import { cleanTag, DEFAULT_TAGS } from './vibe';

export type User = { id: string };
export const COOKIE = 'echo_session';
export const MAX_REFS = Number(process.env.MAX_REFS || 2000);
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  return (await q<User>('select id from users where token_hash = $1', [hash(token)]))[0] ?? null;
}

export async function createUser(): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await tx(async (c) => {
    const { rows } = await c.query('insert into users (token_hash) values ($1) returning id', [hash(token)]);
    await c.query('insert into tags (user_id, name, base) select $1, t, t from unnest($2::text[]) t', [rows[0].id, DEFAULT_TAGS]);
  });
  return token;
}

/** Ключ для плагина. Храним только отпечаток, новый ключ отменяет прежний. */
export async function newPluginKey(user: User): Promise<string> {
  const key = `echo_${randomBytes(18).toString('base64url')}`;
  await q('update users set plugin_hash = $2, plugin_seen_at = null where id = $1', [user.id, hash(key)]);
  return key;
}
export async function pluginUser(req: Request): Promise<User | null> {
  const key = req.headers.get('authorization')?.match(/^Bearer (echo_[\w-]{10,60})$/)?.[1];
  if (!key) return null;
  return (await q<User>('update users set plugin_seen_at = now() where plugin_hash = $1 returning id', [hash(key)]))[0] ?? null;
}

export type Ref = {
  id: string; width: number; height: number; folder: string; source: string; type: string | null; scales: number[]; why: string; page: string | null;
  method: 'ai' | 'local' | 'pixels' | 'human' | 'demo' | null; status: 'queued' | 'reading' | 'ready'; tags: string[];
};
const REF = `r.id, r.width, r.height, r.folder, r.source, r.type, r.scales, r.why, r.page_url as page, r.method, r.status,
  coalesce((select array_agg(t.tag order by t.tag) from ref_tags t where t.ref_id = r.id), '{}') as tags`;

export const refsOf = (user: User) => q<Ref>(`select ${REF} from refs r where r.user_id = $1 order by r.created_at desc, r.id`, [user.id]);
export const oneRef = async (user: User, id: string) => (await q<Ref>(`select ${REF} from refs r where r.user_id = $1 and r.id = $2`, [user.id, id]))[0];

export type Collection = { id: string; name: string; placed: boolean; created_at: string; refs: string[] };
export const collectionsOf = (user: User) =>
  q<Collection>(
    `select c.id, c.name, c.placed_at is not null as placed, c.created_at,
       coalesce((select array_agg(cr.ref_id::text order by cr.position) from collection_refs cr where cr.collection_id = c.id), '{}') as refs
     from collections c where c.user_id = $1 order by c.created_at desc limit 50`, [user.id]);

export async function library(user: User) {
  const [refs, tags, collections, [u], [eyes]] = await Promise.all([
    refsOf(user),
    q<{ name: string; muted: boolean; examples: number; known: boolean }>('select g.name, g.muted, g.base is not null as known, (select count(*)::int from ref_tags t where t.user_id = g.user_id and t.tag = g.name and t.manual) as examples from tags g where g.user_id = $1 order by g.name', [user.id]),
    collectionsOf(user),
    q<{ linked: boolean }>('select plugin_seen_at is not null as linked from users where id = $1', [user.id]),
    q<{ value: Eyes }>(`select value from service_state where key = 'eyes'`),
  ]);
  return { refs, tags, collections, plugin: u?.linked ?? false, ai: llmReady(), eyes: eyes?.value ?? ('loading' as Eyes) };
}
export type Eyes = 'loading' | 'ready' | 'off';
export type Library = Awaited<ReturnType<typeof library>>;

export class FullError extends Error {}

export type NewRef = { source: 'site' | 'figma' | 'demo' | 'web'; folder: string; page?: string; keepDuplicates?: boolean };
/** Сохраняет картинку и ставит её в очередь на разметку. Повтор узнаёт, даже если картинку пережали. */
export async function addRef(user: User, input: Buffer, { source, folder, keepDuplicates, page }: NewRef): Promise<{ id: string; duplicate: boolean }> {
  const img = await normalizeImage(input);
  return tx(async (c) => {
    // Одна загрузка человека за раз: иначе две копии, отправленные вместе, не увидят друг друга.
    await c.query('select pg_advisory_xact_lock(hashtext($1))', [user.id]);
    const { rows } = await c.query<Print & { id: string; sha: string }>('select id, sha, print, width, height from refs where user_id = $1', [user.id]);
    const twin = rows.find((r) => r.sha === img.sha) ?? (keepDuplicates ? undefined : rows.find((r) => sameImage(r, img)));
    if (twin) return { id: twin.id, duplicate: true };
    if (rows.length >= MAX_REFS) throw new FullError(`В библиотеке уже ${MAX_REFS} картинок, это предел`);
    const id = await insertRef(c, user, img, source, folder, page);
    return { id, duplicate: false };
  });
}

type Img = Awaited<ReturnType<typeof normalizeImage>>;
async function insertRef(c: PoolClient, user: User, img: Img, source: string, folder: string, page: string | null = null): Promise<string> {
  const { rows } = await c.query('insert into refs (user_id, folder, source, width, height, sha, print, page_url) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', [user.id, folder.trim().slice(0, 60), source, img.width, img.height, img.sha, img.print, page]);
  await c.query('insert into ref_images (ref_id, thumb, image) values ($1,$2,$3)', [rows[0].id, img.thumb, img.image]);
  return rows[0].id;
}

/** Готовая библиотека для пробы: картинки нарисованы для проекта, разметка сделана вручную. */
export async function addDemo(user: User): Promise<number> {
  let added = 0;
  for (const d of [...demo].reverse()) {
    const img = await normalizeImage(await readFile(path.join(process.cwd(), 'data/demo', d.file)));
    await tx(async (c) => {
      await c.query('select pg_advisory_xact_lock(hashtext($1))', [user.id]);
      const { rowCount } = await c.query('select 1 from refs where user_id = $1 and sha = $2', [user.id, img.sha]);
      if (rowCount) return;
      const id = await insertRef(c, user, img, 'demo', 'Пример');
      await saveVibe(c, user.id, id, { type: d.type, scales: d.scales, tags: d.tags, why: d.why, method: 'demo' });
      added++;
    });
  }
  return added;
}

export type Vibe = { type: string | null; scales: number[]; tags: string[]; why: string; method: 'ai' | 'local' | 'pixels' | 'demo' };
/**
 * Сохраняет разметку, не трогая решений человека: его шкалы и отмеченные теги остаются, снятые теги не возвращаются.
 * Слова берём только из его словаря.
 */
export async function saveVibe(c: PoolClient, userId: string, id: string, v: Vibe, embedding: Buffer | null = null): Promise<void> {
  await c.query(
    `update refs set type = $2, why = $4, status = 'ready', locked_at = null, embedding = coalesce($6, embedding),
       scales = case when method = 'human' then scales else $3 end, method = case when method = 'human' then method else $5 end
     where id = $1`, [id, v.type, v.scales, v.why, v.method, embedding]);
  await c.query('delete from ref_tags where ref_id = $1 and not manual', [id]);
  await addTags(c, userId, [id], v.tags.map(cleanTag));
}

/** Автоматические теги для картинок, кроме тех, что человек с них снял. */
export async function addTags(c: PoolClient, userId: string, ids: string[], tags: string[]): Promise<number> {
  const r = await c.query(
    `insert into ref_tags (ref_id, user_id, tag) select i.id, $1, t.name from unnest($2::uuid[]) i(id) cross join tags t
     where t.user_id = $1 and t.name = any($3) and not exists (select 1 from tag_rejects x where x.ref_id = i.id and x.tag = t.name)
     on conflict do nothing`, [userId, ids, tags]);
  return r.rowCount ?? 0;
}
