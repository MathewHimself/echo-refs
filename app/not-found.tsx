import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="alone">
      <h1>Такой страницы нет</h1>
      <Link className="btn" href="/">В библиотеку</Link>
    </main>
  );
}
