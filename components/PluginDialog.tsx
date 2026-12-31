'use client';
import { useState } from 'react';
import { api } from '@/lib/client';
import { Dialog } from './bits';

export function PluginDialog({ linked, onClose }: { linked: boolean; onClose: () => void }) {
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const get = async () => { setError(''); try { setKey((await api<{ key: string }>('/api/plugin-key', {})).key); } catch (e) { setError((e as Error).message); } };
  const copy = async (what: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(what); } catch { setError('Не скопировалось. Выдели текст и нажми Ctrl+C.'); } };
  const field = (what: string, label: string, value: string) => (
    <div className="key"><input className="field" readOnly aria-label={label} value={value} onFocus={(e) => e.target.select()} /><button className="btn grey" onClick={() => copy(what, value)}>{copied === what ? 'Скопировал' : 'Копировать'}</button></div>
  );
  return (
    <Dialog title="Плагин для Figma" onClose={onClose}>
      {linked && !key ? (
        <>
          <p>Плагин подключён. Выдели картинки на холсте и запусти его через меню Plugins, Development, Echo refs.</p>
          <button className="link" onClick={get}>Взять новый ключ, старый перестанет работать</button>
        </>
      ) : linked ? <p role="status">Готово, плагин на связи. Это окно можно закрыть.</p> : (
        <ol className="steps">
          <li>Скачай проект с <a href="https://github.com/MathewHimself/echo-refs" target="_blank" rel="noreferrer">GitHub</a>. Нужна папка plugin.</li>
          <li>В приложении Figma для компьютера открой меню Plugins, Development, Import plugin from manifest и выбери plugin/manifest.json.</li>
          <li>Запусти Echo refs и вставь адрес и ключ.{key ? <>{field('url', 'Адрес сервиса', window.location.origin)}{field('key', 'Ключ', key)}</> : <div style={{ marginTop: 10 }}><button className="btn" onClick={get}>Получить ключ</button></div>}</li>
        </ol>
      )}
      {error && <p className="bad small" role="alert">{error}</p>}
    </Dialog>
  );
}
