import { redirect } from 'next/navigation';
import { getViewer } from '@/lib/viewer';
export default async function Reservations() {
  if (!(await getViewer())) redirect('/login');
  return (
    <section className="mx-auto max-w-xl py-12">
      <h1 className="text-3xl font-semibold">Rezerwujesz i płacisz w aplikacji mobilnej</h1>
      <p className="mt-4 text-muted-foreground">
        Otwórz aplikację MosirManager, aby wybrać obiekt, opłacić rezerwację i odebrać kod wejścia.
      </p>
    </section>
  );
}
