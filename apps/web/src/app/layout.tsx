import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { getViewer } from '@/lib/viewer';
import { signOut } from './auth-actions';
import { Button } from '@/components/ui/button';
import './globals.css';
export const metadata: Metadata = {
  title: 'MosirManager',
  description: 'Sport po dzwonku – szkolne obiekty dla mieszkańców Lublina',
};
async function SessionMenu() {
  const viewer = await getViewer();
  return viewer ? (
    <div className="flex items-center gap-4">
      <span className="text-sm text-muted-foreground">{viewer.display_name || viewer.email}</span>
      <form action={signOut}>
        <Button variant="outline" type="submit">
          Wyloguj
        </Button>
      </form>
    </div>
  ) : null;
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl">
      <body className="min-h-screen bg-background font-sans text-foreground">
        <header className="border-b bg-card">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
            <Link href="/" className="text-xl font-bold tracking-tight">
              MosirManager
            </Link>
            <Suspense fallback={null}>
              <SessionMenu />
            </Suspense>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-6 py-8">
          <Suspense fallback={<p>Ładowanie…</p>}>{children}</Suspense>
        </main>
      </body>
    </html>
  );
}
