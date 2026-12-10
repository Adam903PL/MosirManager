import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { Database } from '@mosir/shared';

import { IsoModel } from '@/components/IsoModel';
import { Badge, Banner, Button, Card, LoadingState, type BadgeTone } from '@/components/ui';
import { Radius, Spacing, useAppTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import {
  entryStatusLabel,
  facilityTypeLabel,
  formatDurationUntil,
  formatPln,
  formatWarsawDateRange,
  formatWarsawTime,
  parsePgTimestamp,
  parseTstzrange,
} from '@/lib/format';
import { supabase } from '@/lib/supabase';

type EntryStatus = Database['public']['Enums']['entry_status'];
type FacilityType = Database['public']['Enums']['facility_type'];
type NotificationRow = Database['public']['Tables']['notifications']['Row'];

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
  access_credentials:
    | {
        id: string;
        valid_from: string;
        valid_to: string;
        revoked_at: string | null;
      }[]
    | null;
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
  notifications: NotificationRow[];
  appNowMs: number;
  error: string | null;
}> {
  const expired = await supabase.rpc('expire_pending');
  if (expired.error)
    return { rows: [], notifications: [], appNowMs: 0, error: expired.error.message };

  const [entriesRes, notifRes, nowRes] = await Promise.all([
    supabase
      .from('calendar_entries')
      .select(
        'id, status, period, people_count, expires_at, created_at, facilities(id, name, type, schools(name)), payments(id, amount_pln, status), access_credentials(id, valid_from, valid_to, revoked_at)',
      )
      .eq('kind', 'RESERVATION')
      .eq('organizer_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase.rpc('app_now'),
  ]);

  if (
    notifRes.error ||
    nowRes.error ||
    !nowRes.data ||
    !Number.isFinite(parsePgTimestamp(nowRes.data).getTime())
  ) {
    return {
      rows: [],
      notifications: [],
      appNowMs: 0,
      error:
        notifRes.error?.message ??
        nowRes.error?.message ??
        'Nie udało się pobrać czasu serwera. Ponów pobieranie.',
    };
  }
  const appNowMs = parsePgTimestamp(nowRes.data).getTime();

  if (entriesRes.error) {
    return {
      rows: [],
      notifications: (notifRes.data ?? []) as NotificationRow[],
      appNowMs,
      error: entriesRes.error.message,
    };
  }

  const rows = ((entriesRes.data ?? []) as ReservationRow[]).sort((a, b) => {
    const priority = (r: ReservationRow) => {
      if (r.status === 'TO_RESCHEDULE') return 0;
      if (r.status === 'PENDING') return 1;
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

  return {
    rows,
    notifications: (notifRes.data ?? []) as NotificationRow[],
    appNowMs,
    error: null,
  };
}

export default function ReservationsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const theme = useAppTheme();

  const [rows, setRows] = useState<ReservationRow[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [appNowMs, setAppNowMs] = useState(0);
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
        setNotifications(res.notifications);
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
    setNotifications(res.notifications);
    setAppNowMs(res.appNowMs);
    setError(res.error);
    setRefreshing(false);
  }, [user]);

  const handleNotificationPress = async (notif: NotificationRow) => {
    if (!notif.read_at) {
      const readAt = new Date().toISOString();
      const { error: notificationError } = await supabase
        .from('notifications')
        .update({ read_at: readAt })
        .eq('id', notif.id);
      if (notificationError) {
        setError(
          `Nie udało się oznaczyć powiadomienia jako przeczytane: ${notificationError.message}`,
        );
        return;
      }
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read_at: readAt } : n)),
      );
    }
    if (notif.entry_id) {
      router.push({ pathname: '/reservation/[id]', params: { id: notif.entry_id } });
    }
  };

  const handleMarkAllRead = async () => {
    if (!user) return;
    const unreadIds = notifications.filter((n) => !n.read_at).map((n) => n.id);
    if (unreadIds.length === 0) return;
    const readAt = new Date().toISOString();
    const { error: notificationError } = await supabase
      .from('notifications')
      .update({ read_at: readAt })
      .in('id', unreadIds);
    if (notificationError) {
      setError(`Nie udało się oznaczyć powiadomień jako przeczytane: ${notificationError.message}`);
      return;
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at ?? readAt })));
  };

  if (loading) {
    return <LoadingState label="Wczytywanie rezerwacji…" />;
  }

  const unreadCount = notifications.filter((n) => !n.read_at).length;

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
        <View style={styles.headerContainer}>
          <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>
            TWOJA EKIPA / TWÓJ CZAS
          </Text>
          <Text style={[styles.heading, { color: theme.text }]}>Moje rezerwacje</Text>
          <Text style={[styles.intro, { color: theme.textSecondary }]}>
            Bilety, płatności i wiadomości w jednym miejscu.
          </Text>
          {error ? <Banner message={error} tone="danger" /> : null}
          {error ? <Button title="Ponów" onPress={() => void handleRefresh()} /> : null}

          {notifications.length > 0 ? (
            <Card>
              <View style={styles.notifHeader}>
                <View style={styles.notifTitleRow}>
                  <Text style={[styles.notifSectionTitle, { color: theme.text }]}>
                    Powiadomienia
                  </Text>
                  {unreadCount > 0 ? <Badge label={`${unreadCount} nowe`} tone="danger" /> : null}
                </View>
                {unreadCount > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => void handleMarkAllRead()}
                  >
                    <Text style={[styles.markReadText, { color: theme.primary }]}>
                      Oznacz przeczytane
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.notifList}>
                {notifications.map((notif) => {
                  const isUnread = !notif.read_at;
                  const created = parsePgTimestamp(notif.created_at);
                  return (
                    <Pressable
                      key={notif.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${isUnread ? 'Nowe powiadomienie. ' : ''}${notif.title}. ${notif.body}`}
                      onPress={() => void handleNotificationPress(notif)}
                      style={({ pressed }) => [
                        styles.notifItem,
                        {
                          backgroundColor: isUnread ? theme.warningSoft : theme.surfaceMuted,
                          borderColor: isUnread ? theme.warning : theme.border,
                          opacity: pressed ? 0.82 : 1,
                        },
                      ]}
                    >
                      <View style={styles.notifItemTop}>
                        <Text style={[styles.notifTitle, { color: theme.text }]}>
                          {notif.title}
                        </Text>
                        <Text style={[styles.notifTime, { color: theme.textMuted }]}>
                          {formatWarsawTime(created)}
                        </Text>
                      </View>
                      <Text style={[styles.notifBody, { color: theme.textSecondary }]}>
                        {notif.body}
                      </Text>
                      {notif.entry_id ? (
                        <Text style={[styles.notifAction, { color: theme.primary }]}>
                          Wybierz nowy termin lub zwrot →
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          ) : null}
        </View>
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
            accessibilityRole="button"
            accessibilityLabel={`${item.facilities?.name ?? 'Obiekt'}, ${entryStatusLabel(item.status)}. Otwórz szczegóły`}
            onPress={handleOpen}
            style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
          >
            <Card
              style={{
                borderLeftWidth: 4,
                borderLeftColor:
                  item.status === 'TO_RESCHEDULE'
                    ? theme.warning
                    : item.status === 'PAID'
                      ? theme.primary
                      : theme.border,
              }}
            >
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

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {item.facilities ? (
                  <IsoModel kind={item.facilities.type} width={90} height={62} />
                ) : null}
                <Text style={[styles.facilityName, { color: theme.text, flex: 1 }]}>
                  {item.facilities?.name ?? 'Obiekt'}
                </Text>
              </View>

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
                    : item.status === 'TO_RESCHEDULE'
                      ? 'Przenieś lub zwrot →'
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
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 1.4, marginTop: 12 },
  heading: { fontSize: 32, fontWeight: '800', letterSpacing: -1.3 },
  intro: { fontSize: 14, lineHeight: 21, marginBottom: 8 },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  headerContainer: {
    gap: Spacing.md,
  },
  notifHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  notifTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  notifSectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  markReadText: {
    fontSize: 13,
    fontWeight: '600',
  },
  notifList: {
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  notifItem: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  notifItemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  notifTitle: {
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
  },
  notifTime: {
    fontSize: 12,
    fontWeight: '600',
  },
  notifBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  notifAction: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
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
