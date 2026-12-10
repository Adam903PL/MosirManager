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
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="eyebrow mb-2">MOSiR Lublin / Operator</p>
          <h1 className="text-3xl font-bold sm:text-4xl">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <nav
          aria-label="Narzędzia MOSiR"
          className="flex flex-wrap gap-4 text-sm font-medium print:hidden"
        >
          <Link
            href="/admin"
            className="rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Pulpit dyspozytora
          </Link>
          <Link
            href="/admin/admins"
            className="rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Administratorzy
          </Link>
          <Link
            href="/admin/reservations"
            className="rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Rezerwacje
          </Link>
          <Link href="/admin/raport" className="ops-button">
            Raport pilotażu
          </Link>
          <Link href="/admin/salda" className="ops-button">
            Salda mieszkańców
          </Link>
          <Link
            href="/simulator"
            className="rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Symulator urządzeń
          </Link>
        </nav>
      </div>
      {children}
    </div>
  );
}
