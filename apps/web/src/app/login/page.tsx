import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getViewer } from '@/lib/viewer';
import { homeByRole } from '@/lib/auth-profile';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { IsoModel } from '@/components/iso-model';
import { LoginForm } from './login-form';
export default function Login() {
  return (
    <Suspense fallback={<p role="status">Ładowanie logowania…</p>}>
      <LoginContent />
    </Suspense>
  );
}

async function LoginContent() {
  const viewer = await getViewer();
  if (viewer) redirect(homeByRole[viewer.role]);
  return (
    <section className="mx-auto my-6 grid max-w-5xl overflow-hidden rounded-3xl border bg-card shadow-sm md:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col justify-between gap-10 bg-[var(--mm-night)] p-8 text-primary-foreground sm:p-10">
        <div>
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-accent">
            Sport po dzwonku / Lublin
          </p>
          <h1 className="mt-5 text-4xl font-extrabold leading-tight sm:text-5xl">
            Szkolne obiekty.
            <br />
            <span className="text-accent">Otwarte po lekcjach.</span>
          </h1>
          <p className="mt-6 max-w-sm text-base leading-relaxed">
            Wspólna przestrzeń dla szkoły, mieszkańców i sportu. Zarządzaj czasem obiektów i miej
            ich dostępność pod kontrolą.
          </p>
        </div>
        <IsoModel kind="orlik" className="w-full rounded-xl" />
        <div className="space-y-3 border-t border-current/20 pt-6 text-sm">
          <p>
            <span className="mr-3 font-mono text-accent">01</span>Szkoła ustala swój czas
          </p>
          <p>
            <span className="mr-3 font-mono text-accent">02</span>MOSiR zarządza po godzinach
          </p>
          <p>
            <span className="mr-3 font-mono text-accent">03</span>Mieszkańcy grają bez recepcji
          </p>
        </div>
      </div>
      <Card className="justify-center rounded-none p-4 shadow-none ring-0 sm:p-6">
        <CardHeader className="gap-3">
          <p className="eyebrow">Panel szkoły i operatora</p>
          <CardTitle className="text-3xl font-bold">Zaloguj się</CardTitle>
          <CardDescription>Wpisz dane konta, aby przejść do swojego panelu.</CardDescription>
        </CardHeader>
        <CardContent className="mt-3">
          <LoginForm />
        </CardContent>
      </Card>
    </section>
  );
}
