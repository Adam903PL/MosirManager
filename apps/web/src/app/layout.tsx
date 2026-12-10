import type { CSSProperties } from 'react';
import { palette, statusColors, minFontSize } from '@mosir/shared';
import { RouteLabel } from '@/components/route-label';
import { Activity } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { getViewer } from '@/lib/viewer';
import { homeByRole } from '@/lib/auth-profile';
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
      <Link
        href={homeByRole[viewer.role]}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-accent-foreground"
      >
        Przejdź do panelu
      </Link>
      <div className="hidden text-right text-sm sm:block">
        <p className="font-semibold">
          {viewer.role === 'super_admin'
            ? 'MOSiR / Operator'
            : viewer.role === 'school_admin'
              ? 'Administrator szkoły'
              : 'Mieszkaniec'}
        </p>
        <p>{viewer.display_name || viewer.email}</p>
      </div>
      <form action={signOut}>
        <Button className="text-foreground" variant="outline" type="submit">
          Wyloguj
        </Button>
      </form>
    </div>
  ) : (
    <Link
      href="/login"
      className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-accent-foreground"
    >
      Zaloguj się
    </Link>
  );
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="pl"
      style={
        {
          ...Object.fromEntries(
            Object.entries(palette).map(([key, value]) => [`--mm-${key}`, value]),
          ),
          ...Object.fromEntries(
            Object.entries(statusColors).flatMap(([status, colors]) =>
              Object.entries(colors).map(([key, value]) => [`--status-${status}-${key}`, value]),
            ),
          ),
          fontSize: Math.max(16, minFontSize),
        } as CSSProperties
      }
    >
      <body className="min-h-screen bg-background font-sans text-foreground">
        <header className="deskhead">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
            <div className="flex flex-wrap items-center gap-5">
              <Link
                href="/"
                className="flex items-center gap-2 text-xl font-extrabold tracking-tight"
              >
                <span className="brand-mark">
                  <Activity aria-hidden="true" size={24} />
                </span>
                MosirManager
              </Link>
              <Suspense fallback={null}>
                <RouteLabel />
              </Suspense>
            </div>
            <Suspense fallback={null}>
              <SessionMenu />
            </Suspense>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
          <Suspense fallback={<p>Ładowanie…</p>}>{children}</Suspense>
        </main>
      </body>
    </html>
  );
}
