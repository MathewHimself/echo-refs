import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { q } from './db';

export class LlmError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}
/** Сутки исчерпаны: повторять бесполезно, нужен запасной путь. */
export class LimitError extends Error {}

export const llmReady = () => Boolean(process.env.LLM_BASE_URL && process.env.LLM_API_KEY && process.env.LLM_MODEL);

export type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
type Ask<T> = { schema: z.ZodType<T>; name: string; system: string; user: Part[]; timeoutMs?: number };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Один вызов модели: таймаут, повтор при временных сбоях, проверка ответа по схеме и одна просьба исправить формат. */
export async function askJson<T>({ schema, name, system, user, timeoutMs = 60_000 }: Ask<T>, tries = 3): Promise<T> {
  const messages: { role: string; content: string | Part[] }[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
  let last = new LlmError('Модель не ответила', true);
  for (let i = 0; i < tries; i++) {
    if (i) await wait(500 * 2 ** (i - 1));
    let res: Response;
    try {
      res = await fetch(`${process.env.LLM_BASE_URL!.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.LLM_API_KEY}`, ...(process.env.LLM_PROJECT ? { 'openai-project': process.env.LLM_PROJECT } : {}) },
        body: JSON.stringify({
          model: process.env.LLM_MODEL,
          messages,
          response_format: { type: 'json_schema', json_schema: { name, strict: true, schema: z.toJSONSchema(schema) } },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      last = new LlmError(`Нет связи с моделью: ${(e as Error).name}`, true);
      continue;
    }
    if (!res.ok) {
      last = new LlmError(`Модель вернула ${res.status}`, res.status === 429 || res.status >= 500);
      if (!last.retryable) throw last;
      continue;
    }
    const body = await res.json().catch(() => null);
    const text: unknown = body?.choices?.[0]?.message?.content;
    const parsed = schema.safeParse(safeJson(text));
    if (parsed.success) return parsed.data;
    last = new LlmError('Ответ модели не подошёл по формату', true);
    messages.splice(2);
    messages.push(
      { role: 'assistant', content: String(text ?? '').slice(0, 4000) || '(пусто)' },
      { role: 'user', content: 'Ответ не подошёл по схеме. Верни только JSON строго по схеме.' },
    );
  }
  throw last;
}

function safeJson(text: unknown): unknown {
  if (typeof text !== 'string') return null;
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return null;
  }
}

export const prompt = (name: 'vibe') =>
  readFile(path.join(process.cwd(), 'prompts', `${name}.md`), 'utf8');

/** Лимиты на человека и на весь сервис плюс журнал вызовов. */
export async function metered<T>(userId: string | null, kind: string, run: () => Promise<T>): Promise<T> {
  const [n] = await q<{ mine: number; total: number }>(
    `select count(*) filter (where user_id = $1)::int mine, count(*)::int total from llm_calls where created_at > now() - interval '1 day'`,
    [userId],
  );
  if ((userId && n.mine >= Number(process.env.LLM_USER_DAILY_LIMIT || 200)) || n.total >= Number(process.env.LLM_TOTAL_DAILY_LIMIT || 2000)) {
    throw new LimitError('Лимит разметки на сегодня закончился');
  }
  const t = Date.now();
  const log = (ok: boolean) => q('insert into llm_calls (user_id, kind, ok, ms) values ($1,$2,$3,$4)', [userId, kind, ok, Date.now() - t]);
  try {
    const out = await run();
    await log(true);
    return out;
  } catch (e) {
    await log(false);
    throw e;
  }
}
