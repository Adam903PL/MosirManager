import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { Database } from '@mosir/shared';

import { Badge, Banner, Button, Card, LoadingState } from '@/components/ui';
import { Radius, Spacing, useAppTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { formatWarsawDateRange, parsePgTimestamp, parseTstzrange } from '@/lib/format';
import {
  emitUnreadChanged,
  formatNotificationTime,
  presentNotification,
} from '@/lib/notifications';
import { supabase } from '@/lib/supabase';

type EntryStatus = Database['public']['Enums']['entry_status'];

type NotificationItem = {
  id: string;
  title: string;
  body: string;
  entry_id: string | null;
  read_at: string | null;
  created_at: string;
  calendar_entries: {
    status: EntryStatus;
    period: unknown;
    facilities: { name: string } | null;
  } | null;
};

async function fetchNotifications(
  userId: string,
): Promise<{ items: NotificationItem[]; nowMs: number; error: string | null }> {
  // Ten sam krok co na liście biletów: zaległe zwroty i wygaśnięcia muszą być widoczne w statusie.
  const expired = await supabase.rpc('expire_pending');
  if (expired.error) return { items: [], nowMs: 0, error: expired.error.message };

  const [res, nowRes] = await Promise.all([
    supabase
      .from('notifications')
      .select(
        'id, title, body, entry_id, read_at, created_at, calendar_entries(status, period, facilities(name))',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50),
    supabase.rpc('app_now'),
  ]);
  if (res.error) return { items: [], nowMs: 0, error: res.error.message };
  if (nowRes.error || !nowRes.data) {
    return {
      items: [],
      nowMs: 0,
      error: nowRes.error?.message ?? 'Nie udało się pobrać czasu serwera. Ponów pobieranie.',
    };
  }
  return {
    items: (res.data ?? []) as NotificationItem[],
    nowMs: parsePgTimestamp(nowRes.data).getTime(),
    error: null,
  };
}

export default function NotificationsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const theme = useAppTheme();

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [nowMs, setNowMs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = (res: Awaited<ReturnType<typeof fetchNotifications>>) => {
    setItems(res.items);
    setNowMs(res.nowMs);
    setError(res.error);
  };

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let active = true;
      void fetchNotifications(user.id).then((res) => {
        if (!active) return;
        apply(res);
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
    apply(await fetchNotifications(user.id));
    setRefreshing(false);
    emitUnreadChanged();
  }, [user]);

  const markRead = async (ids: string[]): Promise<boolean> => {
    if (ids.length === 0) return true;
    const readAt = new Date().toISOString();
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ read_at: readAt })
      .in('id', ids);
    if (updateError) {
      setError(`Nie udało się oznaczyć powiadomień jako przeczytane: ${updateError.message}`);
      return false;
    }
    setItems((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, read_at: readAt } : n)));
    emitUnreadChanged();
    return true;
  };

  const handleOpen = async (item: NotificationItem) => {
    if (!item.read_at && !(await markRead([item.id]))) return;
    if (item.entry_id) {
      router.push({ pathname: '/reservation/[id]', params: { id: item.entry_id } });
    }
  };

  if (loading) return <LoadingState label="Wczytywanie powiadomień…" />;

  const unreadIds = items.filter((n) => !n.read_at).map((n) => n.id);

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.listContent}
      data={items}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
      }
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>
            ZMIANY TWOICH REZERWACJI
          </Text>
          <Text style={[styles.heading, { color: theme.text }]}>Powiadomienia</Text>
          <Text style={[styles.intro, { color: theme.textSecondary }]}>
            Gdy szkoła zajmie obiekt w Twoim terminie, dostaniesz tu wiadomość i wybierzesz nowy
            termin albo zwrot.
          </Text>
          {error ? <Banner message={error} tone="danger" /> : null}
          {error ? <Button title="Ponów" onPress={() => void handleRefresh()} /> : null}
          {unreadIds.length > 0 ? (
            <Button
              title={`Oznacz wszystkie jako przeczytane (${unreadIds.length})`}
              variant="secondary"
              onPress={() => void markRead(unreadIds)}
            />
          ) : null}
        </View>
      }
      ListEmptyComponent={
        !error ? (
          <Card>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>Brak powiadomień</Text>
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              Wszystkie Twoje terminy są aktualne.
            </Text>
          </Card>
        ) : undefined
      }
      renderItem={({ item }) => {
        const unread = !item.read_at;
        const entry = item.calendar_entries;
        const p = presentNotification(entry?.status ?? null);
        const range = entry ? parseTstzrange(entry.period) : null;
        const accent =
          p.tone === 'danger' ? theme.danger : p.tone === 'success' ? theme.primary : theme.border;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${unread ? 'Nowe. ' : ''}${p.kindLabel}. ${item.title}. ${item.body}`}
            onPress={() => void handleOpen(item)}
            disabled={!item.entry_id && !unread}
            style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
          >
            <Card
              style={[
                styles.item,
                { borderLeftColor: unread ? accent : theme.border },
                unread ? { backgroundColor: theme.surface } : { opacity: 0.8 },
              ]}
            >
              <View style={styles.itemTop}>
                <View style={styles.kindRow}>
                  {unread ? <View style={[styles.dot, { backgroundColor: theme.danger }]} /> : null}
                  <Badge label={p.kindLabel} tone={p.tone} />
                </View>
                <Text style={[styles.time, { color: theme.textMuted }]}>
                  {formatNotificationTime(parsePgTimestamp(item.created_at), new Date(nowMs))}
                </Text>
              </View>

              <Text style={[styles.title, { color: theme.text }]}>{item.title}</Text>

              {entry?.facilities || range ? (
                <View style={[styles.entryBox, { backgroundColor: theme.surfaceMuted }]}>
                  {entry?.facilities ? (
                    <Text style={[styles.facility, { color: theme.text }]}>
                      {entry.facilities.name}
                    </Text>
                  ) : null}
                  {range ? (
                    <Text style={[styles.term, { color: theme.textSecondary }]}>
                      {formatWarsawDateRange(range.start, range.end)}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              <Text style={[styles.body, { color: theme.textSecondary }]}>{item.body}</Text>

              {p.cta && item.entry_id ? (
                <Text style={[styles.cta, { color: theme.primary }]}>{p.cta}</Text>
              ) : null}
            </Card>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  listContent: { padding: Spacing.lg, gap: Spacing.md },
  header: { gap: Spacing.md },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 1.4, marginTop: 12 },
  heading: { fontSize: 32, fontWeight: '800', letterSpacing: -1.3 },
  intro: { fontSize: 14, lineHeight: 21 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 14, lineHeight: 20 },
  item: { borderLeftWidth: 4, gap: Spacing.sm },
  itemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flexShrink: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  time: { fontSize: 12, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '800' },
  entryBox: { borderRadius: Radius.md, padding: Spacing.md, gap: 2 },
  facility: { fontSize: 15, fontWeight: '700' },
  term: { fontSize: 14 },
  body: { fontSize: 14, lineHeight: 20 },
  cta: { fontSize: 14, fontWeight: '700' },
});
