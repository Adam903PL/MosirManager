import Link from 'next/link';
import type { ReactNode } from 'react';

/** Wspólna rama stron operacyjnych MOSiR (pulpit dyspozytora, symulator). */
export function OpsShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="min-h-full flex-1 bg-zinc-50 text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div>
            <h1 className="text-xl font-bold">{title}</h1>
            <p className="text-sm text-zinc-500">{subtitle}</p>
          </div>
          <nav className="flex gap-4 text-sm font-medium">
            <Link href="/admin" className="hover:underline">
              Pulpit dyspozytora
            </Link>
            <Link href="/simulator" className="hover:underline">
              Symulator urządzeń
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-6">{children}</main>
    </div>
  );
}
