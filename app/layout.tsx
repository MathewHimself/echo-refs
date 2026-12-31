import '@fontsource-variable/geologica';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Echo refs', description: 'Находит среди сохранённых референсов те, что дают то же ощущение, и возвращает их в Figma.' };
export const viewport: Viewport = { themeColor: '#ffffff', colorScheme: 'light' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
