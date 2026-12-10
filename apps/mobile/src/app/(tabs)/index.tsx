import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  Text,
  View,
} from 'react-native';
import type { Database } from '@mosir/shared';

import { IsoModel } from '@/components/IsoModel';
import { Badge, Banner, Card, LoadingState, type BadgeTone } from '@/components/ui';
import { WalletCard } from '@/components/WalletCard';
import { Spacing, useAppTheme } from '@/constants/theme';
import { facilityTypeLabel, formatPln } from '@/lib/format';
import { supabase } from '@/lib/supabase';

type FacilityRow = Database['public']['Tables']['facilities']['Row'] & {
  schools: { name: string; address: string | null } | null;
};

function accessTone(mode: FacilityRow['access_mode']): BadgeTone {
  switch (mode) {
    case 'SELF_SERVICE':
      return 'success';
    case 'SELF_SERVICE_PATH':
      return 'primary';
    case 'STAFFED':
      return 'warning';
  }
}

export default function FacilitiesScreen() {
  const router = useRouter();
  const theme = useAppTheme();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [facilities, setFacilities] = useState<FacilityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const fetchFacilities = useCallback(async () => {
    const { data, error: queryError } = await supabase
      .from('facilities')
      .select('*, schools(name, address)')
      .order('name', { ascending: true });

    if (queryError) {
      setError(queryError.message);
    } else {
      setError(null);
      setFacilities((data ?? []) as FacilityRow[]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    supabase
      .from('facilities')
      .select('*, schools(name, address)')
      .order('name', { ascending: true })
      .then(({ data, error: queryError }) => {
        if (!active) return;
        if (queryError) {
          setError(queryError.message);
        } else {
          setError(null);
          setFacilities((data ?? []) as FacilityRow[]);
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshKey((key) => key + 1);
    await fetchFacilities();
    setRefreshing(false);
  }, [fetchFacilities]);

  if (loading) {
    return <LoadingState label="Wczytywanie obiektów…" />;
  }

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.listContent}
      data={facilities.filter(
        (item) =>
          (filter === 'all' || item.type === filter) &&
          `${item.name} ${item.schools?.address ?? ''}`
            .toLocaleLowerCase('pl')
            .includes(query.toLocaleLowerCase('pl')),
      )}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
      }
      ListHeaderComponent={
        <View style={styles.listHeader}>
          <Text style={[styles.brand, { color: theme.primary }]}>
            MosirManager <Text style={styles.city}>/ LUBLIN</Text>
          </Text>
          <Text style={[styles.kicker, { color: theme.textSecondary }]}>SPORT PO DZWONKU</Text>
          <Text style={[styles.heading, { color: theme.text }]}>Znajdź obiekt</Text>
          <Text style={[styles.intro, { color: theme.textSecondary }]}>
            Cały obiekt dla Twojej ekipy.
          </Text>
          <WalletCard key={refreshKey} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            accessibilityLabel="Szukaj obiektu"
            placeholder="Szukaj obiektu lub adresu"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.search,
              { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          />
          <View style={styles.filters}>
            {(
              [
                ['all', 'Wszystkie'],
                ['orlik', 'Orliki'],
                ['hall', 'Sale'],
                ['pool', 'Basen'],
              ] as const
            ).map(([value, label]) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: filter === value }}
                onPress={() => setFilter(value)}
                style={[
                  styles.filter,
                  {
                    backgroundColor: filter === value ? theme.primary : theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: filter === value ? theme.primaryText : theme.text,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          {error ? <Banner message={error} tone="danger" /> : null}
        </View>
      }
      ListEmptyComponent={
        !error ? (
          <Card>
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              Brak pasujących obiektów. Zmień wyszukiwanie lub filtr.
            </Text>
          </Card>
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.name}, ${formatPln(item.price_per_hour_pln)} za godzinę. Sprawdź terminy`}
          onPress={() => router.push({ pathname: '/facility/[id]', params: { id: item.id } })}
          style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}
        >
          <Card style={styles.facilityCard}>
            <IsoModel kind={item.type} height={145} />
            <View style={styles.facilityBody}>
              <View style={styles.cardTop}>
                <View style={styles.badgesRow}>
                  <Badge label={facilityTypeLabel(item.type)} tone="primary" />
                  <Badge
                    label={item.access_mode === 'STAFFED' ? 'Wejście z obsługą' : 'Wejście kodem'}
                    tone={accessTone(item.access_mode)}
                  />
                  {!item.has_locker_room ? <Badge label="bez szatni" tone="neutral" /> : null}
                </View>
                <Text style={[styles.price, { color: theme.primary }]}>
                  {formatPln(item.price_per_hour_pln)}/h
                </Text>
              </View>

              <Text style={[styles.name, { color: theme.text }]}>{item.name}</Text>

              {item.schools ? (
                <Text style={[styles.school, { color: theme.textSecondary }]}>
                  {item.schools.name}
                  {item.schools.address ? ` · ${item.schools.address}` : ''}
                </Text>
              ) : null}

              <View style={styles.metaRow}>
                <Text style={[styles.metaText, { color: theme.textMuted }]}>
                  Maks. {item.capacity} osób
                </Text>
                <Text style={[styles.actionLink, { color: theme.primary }]}>Sprawdź terminy →</Text>
              </View>
            </View>
          </Card>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  listHeader: { gap: 10, paddingVertical: 8 },
  brand: { fontSize: 21, fontWeight: '900', letterSpacing: -0.8 },
  city: { fontSize: 12, letterSpacing: 1 },
  kicker: { fontSize: 12, fontWeight: '700', letterSpacing: 1.5, marginTop: 16 },
  heading: { fontSize: 34, fontWeight: '800', letterSpacing: -1.5 },
  search: { borderWidth: 1, borderRadius: 10, padding: 14, fontSize: 16, minHeight: 48 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  filter: {
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 8,
  },
  facilityCard: { padding: 0, overflow: 'hidden', gap: 0 },
  facilityBody: { padding: 14, gap: 9 },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  headerBanner: {
    marginBottom: Spacing.sm,
  },
  intro: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: Spacing.xs,
  },
  cardTop: {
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
    fontSize: 18,
    fontWeight: '800',
  },
  name: {
    fontSize: 19,
    fontWeight: '700',
  },
  school: {
    fontSize: 14,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  metaText: {
    fontSize: 13,
    fontWeight: '500',
  },
  actionLink: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 15,
    textAlign: 'center',
  },
});
