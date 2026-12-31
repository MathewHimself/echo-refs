import { readFile } from 'node:fs/promises';
import { pool, q, tx } from '../lib/db';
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
  await pool().end();
}
main().catch((e) => {
  console.error('Не получилось подготовить базу:', e.message);
  process.exit(1);
});
