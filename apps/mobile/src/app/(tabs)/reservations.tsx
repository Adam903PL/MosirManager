import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { Database } from '@mosir/shared';

import { Badge, Banner, Card, LoadingState, type BadgeTone } from '@/components/ui';
import { Spacing, useAppTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import {
  entryStatusLabel,
  facilityTypeLabel,
  formatDurationUntil,
  formatPln,
  formatWarsawDateRange,
  parsePgTimestamp,
  parseTstzrange,
} from '@/lib/format';
import { supabase } from '@/lib/supabase';

type EntryStatus = Database['public']['Enums']['entry_status'];
type FacilityType = Database['public']['Enums']['facility_type'];

type ReservationRow = {
  id: string;
  status: EntryStatus;
  period: unknown;
  people_count: number | null;
  expires_at: string | null;
  created_at: string;
  facilities: {
    id: string;
    name: string;
    type: FacilityType;
    schools: { name: string } | null;
  } | null;
  payments: { id: string; amount_pln: number; status: string }[] | null;
  access_credentials: {
    id: string;
    valid_from: string;
    valid_to: string;
    revoked_at: string | null;
  }[] | null;
};

function statusTone(status: EntryStatus): BadgeTone {
  switch (status) {
    case 'PAID':
    case 'ACTIVE':
      return 'success';
    case 'PENDING':
      return 'warning';
    case 'TO_RESCHEDULE':
    case 'EXPIRED':
    case 'CANCELLED':
      return 'danger';
    case 'REFUNDED':
      return 'neutral';
  }
}

function getValidityBadge(
  row: ReservationRow,
  appNowMs: number,
): { label: string; tone: BadgeTone } | null {
  if (row.status !== 'PAID') return null;
  const cred = row.access_credentials?.find((c) => c.revoked_at === null);
  if (!cred) return null;
  const validFromMs = parsePgTimestamp(cred.valid_from).getTime();
  const validToMs = parsePgTimestamp(cred.valid_to).getTime();
  if (appNowMs < validFromMs) {
    return {
      label: `Kod aktywny za ${formatDurationUntil(validFromMs - appNowMs)}`,
      tone: 'primary',
    };
  }
  if (appNowMs < validToMs) {
    return { label: 'Kod aktywny', tone: 'success' };
  }
  return { label: 'Kod wygasł', tone: 'neutral' };
}

async function fetchMyReservations(userId: string): Promise<{
  rows: ReservationRow[];
  appNowMs: number;
  error: string | null;
}> {
  await supabase.rpc('expire_pending');

  const [entriesRes, nowRes] = await Promise.all([
    supabase
      .from('calendar_entries')
      .select(
        'id, status, period, people_count, expires_at, created_at, facilities(id, name, type, schools(name)), payments(id, amount_pln, status), access_credentials(id, valid_from, valid_to, revoked_at)',
      )
      .eq('kind', 'RESERVATION')
      .eq('organizer_id', userId)
      .order('created_at', { ascending: false }),
    supabase.rpc('app_now'),
  ]);

  const appNowMs =
    nowRes.data && typeof nowRes.data === 'string'
      ? parsePgTimestamp(nowRes.data).getTime()
      : Date.now();

  if (entriesRes.error) {
    return { rows: [], appNowMs, error: entriesRes.error.message };
  }

  const rows = ((entriesRes.data ?? []) as ReservationRow[]).sort((a, b) => {
    const priority = (r: ReservationRow) => {
      if (r.status === 'PENDING') return 0;
      if (r.status === 'TO_RESCHEDULE') return 1;
      if (r.status === 'PAID') {
        const range = parseTstzrange(r.period);
        return range && range.end.getTime() > appNowMs ? 2 : 3;
      }
      return 4;
    };
    const diff = priority(a) - priority(b);
    if (diff !== 0) return diff;
    const rangeA = parseTstzrange(a.period);
    const rangeB = parseTstzrange(b.period);
    const startA = rangeA ? rangeA.start.getTime() : 0;
    const startB = rangeB ? rangeB.start.getTime() : 0;
    if (priority(a) <= 2) return startA - startB;
    return startB - startA;
  });

  return { rows, appNowMs, error: null };
}

export default function ReservationsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const theme = useAppTheme();

  const [rows, setRows] = useState<ReservationRow[]>([]);
  const [appNowMs, setAppNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let active = true;
      void fetchMyReservations(user.id).then((res) => {
        if (!active) return;
        setRows(res.rows);
        setAppNowMs(res.appNowMs);
        setError(res.error);
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }, [user]),
  );

  const handleRefresh = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    const res = await fetchMyReservations(user.id);
    setRows(res.rows);
    setAppNowMs(res.appNowMs);
    setError(res.error);
    setRefreshing(false);
  }, [user]);

  if (loading) {
    return <LoadingState label="Wczytywanie rezerwacji…" />;
  }

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.listContent}
      data={rows}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
      }
      ListHeaderComponent={
        error ? (
          <View style={styles.bannerWrap}>
            <Banner message={error} tone="danger" />
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        !error ? (
          <Card>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Brak rezerwacji</Text>
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              Wybierz obiekt w zakładce „Obiekty”, aby zarezerwować pierwszy termin.
            </Text>
          </Card>
        ) : undefined
      }
      renderItem={({ item }) => {
        const parsed = parseTstzrange(item.period);
        const payment = item.payments?.[0] ?? null;
        const validityBadge = getValidityBadge(item, appNowMs);

        const handleOpen = () => {
          if (item.status === 'PENDING') {
            router.push({ pathname: '/reservation/summary', params: { entryId: item.id } });
          } else {
            router.push({ pathname: '/reservation/[id]', params: { id: item.id } });
          }
        };

        return (
          <Pressable
            onPress={handleOpen}
            style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}>
            <Card>
              <View style={styles.topRow}>
                <View style={styles.badgesRow}>
                  <Badge label={entryStatusLabel(item.status)} tone={statusTone(item.status)} />
                  {validityBadge ? (
                    <Badge label={validityBadge.label} tone={validityBadge.tone} />
                  ) : null}
                </View>
                {payment ? (
                  <Text style={[styles.price, { color: theme.primary }]}>
                    {formatPln(payment.amount_pln)}
                  </Text>
                ) : null}
              </View>

              <Text style={[styles.facilityName, { color: theme.text }]}>
                {item.facilities?.name ?? 'Obiekt'}
              </Text>

              {item.facilities ? (
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  {facilityTypeLabel(item.facilities.type)}
                  {item.facilities.schools ? ` · ${item.facilities.schools.name}` : ''}
                </Text>
              ) : null}

              {parsed ? (
                <Text style={[styles.term, { color: theme.text }]}>
                  {formatWarsawDateRange(parsed.start, parsed.end)}
                </Text>
              ) : null}

              <View style={styles.bottomRow}>
                <Text style={[styles.meta, { color: theme.textMuted }]}>
                  Osoby: {item.people_count ?? 1}
                </Text>
                <Text style={[styles.linkText, { color: theme.primary }]}>
                  {item.status === 'PENDING'
                    ? 'Dokończ płatność →'
                    : item.status === 'PAID'
                      ? 'Otwórz bilet →'
                      : 'Szczegóły →'}
                </Text>
              </View>
            </Card>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  bannerWrap: {
    marginBottom: Spacing.xs,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    flex: 1,
  },
  price: {
    fontSize: 17,
    fontWeight: '800',
  },
  facilityName: {
    fontSize: 18,
    fontWeight: '700',
  },
  meta: {
    fontSize: 13,
  },
  term: {
    fontSize: 14,
    fontWeight: '600',
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  linkText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
