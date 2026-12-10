import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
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
import { accessModeLabel, facilityTypeLabel, formatPln } from '@/lib/format';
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

  const [facilities, setFacilities] = useState<FacilityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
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
      data={facilities}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
      }
      ListHeaderComponent={
        error ? (
          <View style={styles.headerBanner}>
            <Banner message={error} tone="danger" />
          </View>
        ) : (
          <Text style={[styles.intro, { color: theme.textSecondary }]}>
            Wybierz szkolny obiekt sportowy, sprawdź wolne godziny i zarezerwuj wejście.
          </Text>
        )
      }
      ListEmptyComponent={
        !error ? (
          <Card>
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              Brak dostępnych obiektów.
            </Text>
          </Card>
        ) : undefined
      }
      renderItem={({ item }) => (
        <Pressable
          onPress={() => router.push({ pathname: '/facility/[id]', params: { id: item.id } })}
          style={({ pressed }) => [{ opacity: pressed ? 0.85 : 1 }]}>
          <Card>
            <View style={styles.cardTop}>
              <View style={styles.badgesRow}>
                <Badge label={facilityTypeLabel(item.type)} tone="primary" />
                <Badge label={accessModeLabel(item.access_mode)} tone={accessTone(item.access_mode)} />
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
              <Text style={[styles.actionLink, { color: theme.primary }]}>
                Sprawdź terminy →
              </Text>
            </View>
          </Card>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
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
