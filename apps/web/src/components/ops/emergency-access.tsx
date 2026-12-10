'use client';

import { useState } from 'react';
import { AlertDialog } from '@base-ui/react/alert-dialog';

export type EmergencyAction = {
  label: string;
  execute: (reason: string) => Promise<void>;
};

export function EmergencyAccess({
  action,
  onClose,
}: {
  action: EmergencyAction;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <AlertDialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/50" />
        <AlertDialog.Popup className="fixed left-1/2 top-1/2 z-50 max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border bg-card p-6 text-foreground shadow-xl">
          <AlertDialog.Title className="text-xl font-semibold">
            Trwają zajęcia szkolne – otworzyć awaryjnie?
          </AlertDialog.Title>
          <AlertDialog.Description className="my-3 text-pretty text-sm text-muted-foreground">
            {action.label}. Awaryjny dostęp i podany powód będą widoczne w logu zdarzeń szkoły oraz
            MOSiR.
          </AlertDialog.Description>
          <form
            className="space-y-4"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!reason.trim()) {
                setError('Podaj powód awaryjnego dostępu.');
                return;
              }
              setBusy(true);
              setError(null);
              try {
                await action.execute(reason.trim());
                onClose();
              } catch (cause) {
                setError(cause instanceof Error ? cause.message : 'Nie udało się wykonać akcji.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="flex flex-col gap-2 text-sm font-medium">
              Powód
              <textarea
                className="ops-field min-h-24"
                required
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                disabled={busy}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <AlertDialog.Close className="ops-button" disabled={busy}>
                Anuluj
              </AlertDialog.Close>
              <button type="submit" className="ops-primary" disabled={busy || !reason.trim()}>
                {busy ? 'Wykonywanie…' : 'Potwierdź awaryjny dostęp'}
              </button>
            </div>
          </form>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
