import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Database } from '@mosir/shared';

import { CountdownRing } from '@/components/CountdownRing';
import { PaymentSheet } from '@/components/PaymentSheet';
import { Badge, Banner, Button, Card, LoadingState } from '@/components/ui';
import { Spacing, useAppTheme } from '@/constants/theme';
import {
  entryStatusLabel,
  formatPln,
  formatWarsawDateRange,
  parsePgTimestamp,
  parseTstzrange,
} from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { reservationRemainingMs, serverClockOffset } from '@/lib/booking';
import { confirmAction } from '@/lib/confirm';

type EntryStatus = Database['public']['Enums']['entry_status'];

type SummaryParams = {
  entryId: string;
  paymentId?: string;
  facilityName?: string;
  startIso?: string;
  endIso?: string;
  people?: string;
  amountPln?: string;
  expiresAt?: string;
  serverNow?: string;
};

type SummaryState = {
  entryId: string;
  paymentId: string | null;
  facilityName: string;
  startDate: Date | null;
  endDate: Date | null;
  people: number;
  amountPln: number;
  status: EntryStatus;
  expiresAtMs: number | null;
  clockOffsetMs: number;
};

function buildInitialSummary(params: SummaryParams): SummaryState | null {
  if (
    !params.entryId ||
    !params.paymentId ||
    !params.facilityName ||
    !params.startIso ||
    !params.endIso ||
    !params.amountPln ||
    !params.expiresAt ||
    !params.serverNow
  ) {
    return null;
  }
  const serverMs = parsePgTimestamp(params.serverNow).getTime();
  const expiresAtMs = parsePgTimestamp(params.expiresAt).getTime();
  if (!Number.isFinite(serverMs) || !Number.isFinite(expiresAtMs)) return null;
  return {
    entryId: params.entryId,
    paymentId: params.paymentId,
    facilityName: params.facilityName,
    startDate: parsePgTimestamp(params.startIso),
    endDate: parsePgTimestamp(params.endIso),
    people: Number(params.people ?? '1') || 1,
    amountPln: Number(params.amountPln) || 0,
    status: 'PENDING',
    expiresAtMs: Number.isNaN(expiresAtMs) ? null : expiresAtMs,
    clockOffsetMs: serverClockOffset(serverMs, Date.now()),
  };
}

async function fetchSummaryFromServer(
  entryId: string,
): Promise<{ data: SummaryState | null; error: string | null }> {
  const expired = await supabase.rpc('expire_pending');
  if (expired.error) return { data: null, error: expired.error.message };

  const [entryRes, nowRes] = await Promise.all([
    supabase
      .from('calendar_entries')
      .select(
        'id, status, period, people_count, expires_at, facilities(name), payments(id, amount_pln, status)',
      )
      .eq('id', entryId)
      .maybeSingle(),
    supabase.rpc('app_now'),
  ]);

  if (entryRes.error) {
    return { data: null, error: entryRes.error.message };
  }
  if (!entryRes.data) {
    return { data: null, error: 'Nie znaleziono rezerwacji.' };
  }

  const row = entryRes.data as {
    id: string;
    status: EntryStatus;
    period: unknown;
    people_count: number | null;
    expires_at: string | null;
    facilities: { name: string } | null;
    payments: { id: string; amount_pln: number; status: string }[] | null;
  };

  const parsedPeriod = parseTstzrange(row.period);
  const payment = row.payments?.[0] ?? null;
  if (nowRes.error || !nowRes.data || !Number.isFinite(parsePgTimestamp(nowRes.data).getTime())) {
    return {
      data: null,
      error: nowRes.error?.message ?? 'Nie udało się pobrać czasu serwera. Ponów pobieranie.',
    };
  }
  const serverNowMs = parsePgTimestamp(nowRes.data).getTime();
  const expiresAtMs = row.expires_at ? parsePgTimestamp(row.expires_at).getTime() : null;

  return {
    data: {
      entryId: row.id,
      paymentId: payment?.id ?? null,
      facilityName: row.facilities?.name ?? 'Obiekt',
      startDate: parsedPeriod?.start ?? null,
      endDate: parsedPeriod?.end ?? null,
      people: row.people_count ?? 1,
      amountPln: payment?.amount_pln ?? 0,
      status: row.status,
      expiresAtMs,
      clockOffsetMs: serverClockOffset(serverNowMs, Date.now()),
    },
    error: null,
  };
}

export default function ReservationSummaryScreen() {
  const params = useLocalSearchParams<SummaryParams>();
  const router = useRouter();
  const theme = useAppTheme();

  const [summary, setSummary] = useState<SummaryState | null>(() => buildInitialSummary(params));
  const [loading, setLoading] = useState(() => buildInitialSummary(params) === null);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const expiredCheckedRef = useRef(false);

  const syncFromServer = useCallback(
    async (entryId: string) => {
      const res = await fetchSummaryFromServer(entryId);
      if (res.error) {
        setError(res.error);
        return null;
      }
      if (res.data) {
        setError(null);
        setSummary(res.data);
        setNowTickMs(Date.now());
        expiredCheckedRef.current = res.data.status !== 'PENDING';
        if (res.data.status === 'PAID') {
          router.replace({ pathname: '/reservation/[id]', params: { id: res.data.entryId } });
        }
      }
      return res.data;
    },
    [router],
  );

  useEffect(() => {
    if (!params.entryId) return;
    let active = true;
    void fetchSummaryFromServer(params.entryId).then((res) => {
      if (!active) return;
      if (res.error) {
        setError(res.error);
      } else if (res.data) {
        setSummary(res.data);
        if (res.data.status === 'PAID') {
          router.replace({ pathname: '/reservation/[id]', params: { id: res.data.entryId } });
        }
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [params, router]);

  useEffect(() => {
    if (!params.entryId) return;
    const interval = setInterval(() => void syncFromServer(params.entryId), 15_000);
    return () => clearInterval(interval);
  }, [params.entryId, syncFromServer]);

  const handleRefresh = useCallback(async () => {
    if (!params.entryId) return;
    setRefreshing(true);
    try {
      await syncFromServer(params.entryId);
    } finally {
      setRefreshing(false);
    }
  }, [params.entryId, syncFromServer]);

  useEffect(() => {
    if (!summary || summary.status !== 'PENDING') return;
    const id = setInterval(() => {
      setNowTickMs(Date.now());
    }, 500);
    return () => clearInterval(id);
  }, [summary]);

  const remainingMs =
    summary && summary.status === 'PENDING' && summary.expiresAtMs !== null
      ? reservationRemainingMs(summary.expiresAtMs, summary.clockOffsetMs, nowTickMs)
      : 0;

  useEffect(() => {
    if (!summary || summary.status !== 'PENDING' || summary.expiresAtMs === null) return;
    if (remainingMs === 0 && !expiredCheckedRef.current) {
      expiredCheckedRef.current = true;
      void syncFromServer(summary.entryId);
    }
  }, [remainingMs, summary, syncFromServer]);

  const showPaidTicket = useCallback(() => {
    router.replace({ pathname: '/reservation/[id]', params: { id: params.entryId } });
  }, [router, params.entryId]);

  const handlePay = () => {
    if (!summary?.paymentId) {
      setError('Brak identyfikatora płatności.');
      return;
    }
    setError(null);
    setPaying(true);
  };

  const handlePaymentClosed = () => {
    setPaying(false);
    if (summary) void syncFromServer(summary.entryId);
  };

  const handleCancel = () => {
    if (!summary) return;
    confirmAction(
      'Anulować rezerwację?',
      'Termin natychmiast wróci do puli wolnych godzin.',
      'Tak, anuluj',
      async () => {
        setCancelling(true);
        const { error: cancelError } = await supabase.rpc('cancel_reservation', {
          p_entry_id: summary.entryId,
        });
        setCancelling(false);
        if (cancelError) {
          setError(cancelError.message);
          return;
        }
        router.replace('/(tabs)/reservations');
      },
    );
  };

  if (loading) {
    return <LoadingState label="Wczytywanie podsumowania…" />;
  }

  if (!summary) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: theme.background }]}>
        <Stack.Screen options={{ title: 'Podsumowanie' }} />
        {error ? <Banner message={error} tone="danger" /> : null}
        <Button title="Ponów" onPress={() => void syncFromServer(params.entryId)} />
        <Button title="Wróć do obiektów" onPress={() => router.replace('/')} />
      </View>
    );
  }

  const isExpired = summary.status === 'EXPIRED';
  const isPending = summary.status === 'PENDING';

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
    >
      <Stack.Screen options={{ title: 'Podsumowanie rezerwacji' }} />

      {error ? <Banner message={error} tone="danger" /> : null}

      <Button
        title="Odśwież status"
        variant="secondary"
        loading={refreshing}
        onPress={handleRefresh}
      />

      <Card>
        <View style={styles.topRow}>
          <Badge
            label={entryStatusLabel(summary.status)}
            tone={isPending ? 'warning' : isExpired ? 'danger' : 'neutral'}
          />
          <Text style={[styles.price, { color: theme.primary }]}>
            {formatPln(summary.amountPln)}
          </Text>
        </View>

        <Text style={[styles.facilityName, { color: theme.text }]}>{summary.facilityName}</Text>

        {summary.startDate && summary.endDate ? (
          <Text style={[styles.detailText, { color: theme.textSecondary }]}>
            Termin: {formatWarsawDateRange(summary.startDate, summary.endDate)}
          </Text>
        ) : null}

        <Text style={[styles.detailText, { color: theme.textSecondary }]}>
          Liczba osób: {summary.people}
        </Text>
      </Card>

      {isPending ? (
        <Card style={{ backgroundColor: theme.primarySoft }}>
          <Text style={[styles.timerLabel, { color: theme.textMuted }]}>
            Termin zablokowany dla Ciebie
          </Text>
          <CountdownRing remainingMs={remainingMs} />
          <Text style={[styles.timerHint, { color: theme.textSecondary }]}>
            Slot jest zablokowany dla Ciebie na 15 minut (według zegara serwera). Po tym czasie
            wróci do puli.
          </Text>

          <View style={styles.actions}>
            <Button title={`Zapłać ${formatPln(summary.amountPln)}`} onPress={handlePay} />
            <Button
              title="Anuluj rezerwację"
              variant="ghost"
              loading={cancelling}
              onPress={handleCancel}
            />
          </View>
        </Card>
      ) : null}

      {isExpired ? (
        <Card>
          <Banner
            message="Rezerwacja wygasła – płatność nie została zakończona w wyznaczonym czasie. Termin wrócił do puli i nie wydano kodu dostępu."
            tone="danger"
          />
          <Button title="Wybierz inny termin" onPress={() => router.replace('/')} />
        </Card>
      ) : null}

      {!isPending && !isExpired ? (
        <Card>
          <Text style={[styles.detailText, { color: theme.textSecondary }]}>
            Status rezerwacji: {entryStatusLabel(summary.status)}.
          </Text>
          <Button
            title="Przejdź do moich rezerwacji"
            onPress={() => router.replace('/(tabs)/reservations')}
          />
        </Card>
      ) : null}

      {paying && summary.paymentId ? (
        <PaymentSheet
          paymentId={summary.paymentId}
          entryId={summary.entryId}
          amountPln={summary.amountPln}
          onTopUp={() => {
            setPaying(false);
            router.push('/wallet');
          }}
          facility={summary.facilityName}
          period={
            summary.startDate && summary.endDate
              ? formatWarsawDateRange(summary.startDate, summary.endDate)
              : ''
          }
          remainingMs={remainingMs}
          onClose={handlePaymentClosed}
          onChooseSlot={() => router.replace('/')}
          onPaid={showPaidTicket}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  emptyContainer: {
    flex: 1,
    padding: Spacing.lg,
    gap: Spacing.lg,
    justifyContent: 'center',
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  price: {
    fontSize: 22,
    fontWeight: '800',
  },
  facilityName: {
    fontSize: 22,
    fontWeight: '800',
  },
  detailText: {
    fontSize: 15,
    lineHeight: 22,
  },
  timerLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  timerValue: {
    fontSize: 44,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 2,
    marginVertical: Spacing.xs,
  },
  timerHint: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  actions: {
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
});
