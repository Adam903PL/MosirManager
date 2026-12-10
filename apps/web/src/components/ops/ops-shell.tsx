import Link from 'next/link';
import type { ReactNode } from 'react';

/** Nagłówek stron operacyjnych MOSiR (pulpit dyspozytora, symulator) wewnątrz głównego layoutu. */
export function OpsShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6 text-zinc-900">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-zinc-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-sm text-zinc-500">{subtitle}</p>
        </div>
        <nav aria-label="Narzędzia MOSiR" className="flex flex-wrap gap-4 text-sm font-medium">
          <Link href="/admin" className="hover:underline">
            Pulpit dyspozytora
          </Link>
          <Link href="/admin/admins" className="hover:underline">
            Administratorzy
          </Link>
          <Link href="/admin/reservations" className="hover:underline">
            Rezerwacje
          </Link>
          <Link href="/simulator" className="hover:underline">
            Symulator urządzeń
          </Link>
        </nav>
      </div>
      {children}
    </div>
  );
}
