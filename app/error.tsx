'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="alone">
      <h1>Библиотека не открылась</h1>
      <p className="soft">Картинки на месте, не ответил сервер.</p>
      <button className="btn" onClick={reset}>Открыть ещё раз</button>
    </main>
  );
}
