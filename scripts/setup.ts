import { readFile } from 'node:fs/promises';
import { pool, q, tx } from '../lib/db';
import { colorsOf } from '../lib/pixels';
import { DEFAULT_TAGS } from '../lib/vibe';

/** Ждём базу и создаём таблицы. Можно запускать сколько угодно раз. */
async function main() {
  for (let i = 0; ; i++) {
    try {
      await q('select 1');
      break;
    } catch (e) {
      if (i >= 30) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  await tx(async (c) => {
    await c.query('select pg_advisory_xact_lock(4022)');
    await c.query(schema);
    await c.query('update tags set base = name where base is null and name = any($1)', [DEFAULT_TAGS]);
  });
  // Картинкам из прежних версий считаем цвета один раз.
  for (;;) {
    const rows = await q<{ id: string; thumb: Buffer }>('select r.id, i.thumb from refs r join ref_images i on i.ref_id = r.id where r.palette is null limit 50');
    if (!rows.length) break;
    for (const r of rows) await q('update refs set palette = $2 where id = $1', [r.id, JSON.stringify(await colorsOf(r.thumb).catch(() => []))]);
  }
  await pool().end();
}
main().catch((e) => {
  console.error('Не получилось подготовить базу:', e.message);
  process.exit(1);
});
