'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { warsawDate } from '@/lib/booking-format';
import { removeSchoolBlock } from './actions';
import type { SchoolBlock } from './school-blocks';

function Periods({ block }: { block: SchoolBlock }) {
  return (
    <ul className="space-y-1 text-sm tabular-nums">
      {block.periods.map((period) => (
        <li key={period.start}>
          {warsawDate(period.start)} – {warsawDate(period.end)}
        </li>
      ))}
    </ul>
  );
}

export function BlockList({
  blocks,
  facilityName,
}: {
  blocks: SchoolBlock[];
  facilityName: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const section = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [selected, setSelected] = useState<SchoolBlock | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, startTransition] = useTransition();
  const titleId = useId();
  const descriptionId = useId();

  function close() {
    dialog.current?.close();
  }

  function remove() {
    if (!selected) return;
    setError('');
    startTransition(async () => {
      try {
        const result = await removeSchoolBlock(selected.id);
        if (result.error) {
          setError(result.error);
          return;
        }
        setMessage('Zdjęto blokadę. Kalendarz został odświeżony.');
        close();
      } catch {
        setError('Nie udało się zdjąć blokady. Sprawdź połączenie i spróbuj ponownie.');
      }
    });
  }

  return (
    <section
      ref={section}
      tabIndex={-1}
      className="panel space-y-4"
      aria-label="Dodane blokady szkoły"
    >
      <h2 className="text-lg font-semibold">Dodane blokady szkoły · {facilityName}</h2>
      <p className="text-sm text-muted-foreground">
        Aktywne blokady z końcem w przyszłości, ze wszystkich tygodni. Stały plan lekcji pozostaje w
        kalendarzu.
      </p>
      <p role="status" className="text-sm">
        {message}
      </p>
      {blocks.length ? (
        <ul className="space-y-3">
          {blocks.map((block) => (
            <li
              key={block.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div className="min-w-0 space-y-2">
                <p className="break-words text-sm font-semibold">
                  {block.reason || 'Blokada szkoły'}
                </p>
                <Periods block={block} />
              </div>
              <Button
                variant="outline"
                onClick={(event) => {
                  trigger.current = event.currentTarget;
                  setSelected(block);
                  setError('');
                  setMessage('');
                  dialog.current?.showModal();
                }}
              >
                Zdejmij blokadę
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Brak blokad do zdjęcia.</p>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={pending}
        className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border bg-card p-6 text-foreground shadow-xl backdrop:bg-black/50"
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
        onClose={() => {
          if (trigger.current?.isConnected) trigger.current.focus();
          else section.current?.focus();
        }}
      >
        <h2 id={titleId} className="text-xl font-semibold">
          Zdjąć blokadę?
        </h2>
        <div className="my-4 space-y-3">
          <p className="text-sm font-semibold">
            {facilityName} · {selected?.reason || 'Blokada szkoły'}
          </p>
          {selected && <Periods block={selected} />}
          <p id={descriptionId} className="text-sm text-muted-foreground">
            Zdejmiesz wszystkie powyższe części tej blokady. Stały plan lekcji pozostanie bez zmian.
            Przesunięte rezerwacje i ich kody nie zostaną przywrócone.
          </p>
          {error && (
            <p role="alert" className="status-alert rounded-lg p-3 text-sm">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-3">
          <Button autoFocus variant="outline" disabled={pending} onClick={close}>
            Anuluj
          </Button>
          <Button disabled={pending} onClick={remove}>
            {pending ? 'Zdejmowanie…' : 'Potwierdź zdjęcie blokady'}
          </Button>
        </div>
      </dialog>
    </section>
  );
}
