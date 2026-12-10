import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { Database } from '@mosir/shared';

import { Badge, Banner, Card, LoadingState, type BadgeTone } from '@/components/ui';
import { Radius, Spacing, useAppTheme } from '@/constants/theme';
import {
  accessModeLabel,
  deviceKindLabel,
  facilityTypeLabel,
  formatPln,
  formatWarsawDateHeader,
  formatWarsawTime,
  parsePgTimestamp,
  toWarsawDateKey,
} from '@/lib/format';
import { supabase } from '@/lib/supabase';

type FacilityDetail = Database['public']['Tables']['facilities']['Row'] & {
  schools: { name: string; address: string | null } | null;
};

type AccessPathItem = {
  position: number;
  device: Pick<
    Database['public']['Tables']['devices']['Row'],
    'id' | 'name' | 'kind' | 'online' | 'battery_pct'
  >;
};

type SlotItem = {
  slotStart: string;
  slotEnd: string;
  startDate: Date;
  endDate: Date;
};

type DayGroup = {
  dateKey: string;
  label: string;
  slots: SlotItem[];
};

type LoadedFacilityData = {
  facility: FacilityDetail | null;
  accessPath: AccessPathItem[];
  dayGroups: DayGroup[];
  error: string | null;
};

function accessTone(mode: FacilityDetail['access_mode']): BadgeTone {
  switch (mode) {
    case 'SELF_SERVICE':
      return 'success';
    case 'SELF_SERVICE_PATH':
      return 'primary';
    case 'STAFFED':
      return 'warning';
  }
}

async function fetchFacilityScreenData(facilityId: string): Promise<LoadedFacilityData> {
  const [facilityRes, pathRes, nowRes] = await Promise.all([
    supabase
      .from('facilities')
      .select('*, schools(name, address)')
      .eq('id', facilityId)
      .maybeSingle(),
    supabase
      .from('access_paths')
      .select('position, devices(id, name, kind, online, battery_pct)')
      .eq('facility_id', facilityId)
      .order('position', { ascending: true }),
    supabase.rpc('app_now'),
  ]);

  if (facilityRes.error) {
    return { facility: null, accessPath: [], dayGroups: [], error: facilityRes.error.message };
  }
  if (!facilityRes.data) {
    return { facility: null, accessPath: [], dayGroups: [], error: 'Nie znaleziono obiektu.' };
  }

  const serverNow =
    nowRes.data && typeof nowRes.data === 'string'
      ? parsePgTimestamp(nowRes.data)
      : new Date();
  const fromIso = serverNow.toISOString();
  const toIso = new Date(serverNow.getTime() + 7 * 24 * 3600 * 1000).toISOString();

  const availRes = await supabase.rpc('get_availability', {
    p_facility_id: facilityId,
    p_from: fromIso,
    p_to: toIso,
  });

  if (availRes.error) {
    return {
      facility: facilityRes.data as FacilityDetail,
      accessPath: [],
      dayGroups: [],
      error: availRes.error.message,
    };
  }

  const rawPaths = (pathRes.data ?? []) as {
    position: number;
    devices: AccessPathItem['device'] | null;
  }[];
  const accessPath: AccessPathItem[] = rawPaths
    .filter((row): row is { position: number; devices: AccessPathItem['device'] } => row.devices !== null)
    .map((row) => ({ position: row.position, device: row.devices }));

  const groupsMap = new Map<string, DayGroup>();
  for (const row of availRes.data ?? []) {
    const startDate = parsePgTimestamp(row.slot_start);
    const endDate = parsePgTimestamp(row.slot_end);
    const dateKey = toWarsawDateKey(startDate);
    let group = groupsMap.get(dateKey);
    if (!group) {
      group = {
        dateKey,
        label: formatWarsawDateHeader(startDate, serverNow),
        slots: [],
      };
      groupsMap.set(dateKey, group);
    }
    group.slots.push({
      slotStart: row.slot_start,
      slotEnd: row.slot_end,
      startDate,
      endDate,
    });
  }

  return {
    facility: facilityRes.data as FacilityDetail,
    accessPath,
    dayGroups: Array.from(groupsMap.values()),
    error: null,
  };
}

export default function FacilityDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useAppTheme();

  const [facility, setFacility] = useState<FacilityDetail | null>(null);
  const [accessPath, setAccessPath] = useState<AccessPathItem[]>([]);
  const [dayGroups, setDayGroups] = useState<DayGroup[]>([]);
  const [selectedSlotStart, setSelectedSlotStart] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyLoaded = useCallback((res: LoadedFacilityData) => {
    setFacility(res.facility);
    setAccessPath(res.accessPath);
    setDayGroups(res.dayGroups);
    setError(res.error);
  }, []);

  useEffect(() => {
    if (!id) return;
    let active = true;
    void fetchFacilityScreenData(id).then((res) => {
      if (!active) return;
      applyLoaded(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [id, applyLoaded]);

  const handleRefresh = useCallback(async () => {
    if (!id) return;
    setRefreshing(true);
    const res = await fetchFacilityScreenData(id);
    applyLoaded(res);
    setRefreshing(false);
  }, [id, applyLoaded]);

  if (loading) {
    return <LoadingState label="Wczytywanie obiektu i dostępności…" />;
  }

  return (
    <>
      <Stack.Screen options={{ title: facility?.name ?? 'Obiekt' }} />
      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
        }>
        {error ? <Banner message={error} tone="danger" /> : null}

        {facility ? (
          <>
            <Card>
              <View style={styles.badgesRow}>
                <Badge label={facilityTypeLabel(facility.type)} tone="primary" />
                <Badge
                  label={accessModeLabel(facility.access_mode)}
                  tone={accessTone(facility.access_mode)}
                />
                {!facility.has_locker_room ? <Badge label="bez szatni" tone="neutral" /> : null}
              </View>

              <Text style={[styles.title, { color: theme.text }]}>{facility.name}</Text>

              {facility.schools ? (
                <Text style={[styles.schoolText, { color: theme.textSecondary }]}>
                  {facility.schools.name}
                  {facility.schools.address ? ` · ${facility.schools.address}` : ''}
                </Text>
              ) : null}

              {facility.description ? (
                <Text style={[styles.description, { color: theme.text }]}>
                  {facility.description}
                </Text>
              ) : null}

              <View style={[styles.factsRow, { borderTopColor: theme.border }]}>
                <View style={styles.factBox}>
                  <Text style={[styles.factLabel, { color: theme.textMuted }]}>Cena</Text>
                  <Text style={[styles.factValue, { color: theme.primary }]}>
                    {formatPln(facility.price_per_hour_pln)} / godz.
                  </Text>
                </View>
                <View style={styles.factBox}>
                  <Text style={[styles.factLabel, { color: theme.textMuted }]}>Pojemność</Text>
                  <Text style={[styles.factValue, { color: theme.text }]}>
                    do {facility.capacity} osób
                  </Text>
                </View>
              </View>
            </Card>

            <Card>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Ścieżka wejścia</Text>
              {accessPath.length > 0 ? (
                <View style={styles.pathList}>
                  {accessPath.map((step) => (
                    <View key={step.device.id} style={styles.pathRow}>
                      <View style={[styles.stepCircle, { backgroundColor: theme.primarySoft }]}>
                        <Text style={[styles.stepNumber, { color: theme.primary }]}>
                          {step.position}
                        </Text>
                      </View>
                      <View style={styles.pathInfo}>
                        <Text style={[styles.pathDeviceName, { color: theme.text }]}>
                          {step.device.name}
                        </Text>
                        <Text style={[styles.pathDeviceMeta, { color: theme.textMuted }]}>
                          {deviceKindLabel(step.device.kind)}
                          {!step.device.online ? ' · chwilowo offline' : ''}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={[styles.mutedText, { color: theme.textSecondary }]}>
                  {facility.access_mode === 'STAFFED'
                    ? 'Obiekt obsługiwany przez pracownika – kod do zamków nie jest wymagany.'
                    : 'Brak zdefiniowanych urządzeń na ścieżce wejścia.'}
                </Text>
              )}
            </Card>

            <View style={styles.slotsSection}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Wolne terminy (najbliższe 7 dni)
              </Text>
              <Text style={[styles.mutedText, { color: theme.textSecondary }]}>
                Godziny w strefie czasowej Lublin (Europe/Warsaw). Wybierz godzinę rozpoczęcia:
              </Text>

              {dayGroups.length === 0 ? (
                <Card>
                  <Text style={[styles.mutedText, { color: theme.textSecondary }]}>
                    Brak wolnych terminów w najbliższych 7 dniach.
                  </Text>
                </Card>
              ) : (
                dayGroups.map((group) => (
                  <Card key={group.dateKey}>
                    <Text style={[styles.dayHeader, { color: theme.text }]}>{group.label}</Text>
                    <View style={styles.slotsGrid}>
                      {group.slots.map((slot) => {
                        const isSelected = selectedSlotStart === slot.slotStart;
                        return (
                          <Pressable
                            key={slot.slotStart}
                            onPress={() => setSelectedSlotStart(slot.slotStart)}
                            style={({ pressed }) => [
                              styles.slotPill,
                              {
                                backgroundColor: isSelected ? theme.primary : theme.surfaceMuted,
                                borderColor: isSelected ? theme.primary : theme.border,
                                opacity: pressed ? 0.8 : 1,
                              },
                            ]}>
                            <Text
                              style={[
                                styles.slotText,
                                { color: isSelected ? theme.primaryText : theme.text },
                              ]}>
                              {formatWarsawTime(slot.startDate)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </Card>
                ))
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
  },
  schoolText: {
    fontSize: 14,
  },
  description: {
    fontSize: 15,
    lineHeight: 22,
  },
  factsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: Spacing.md,
    marginTop: Spacing.xs,
    gap: Spacing.lg,
  },
  factBox: {
    flex: 1,
    gap: 2,
  },
  factLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  factValue: {
    fontSize: 17,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  mutedText: {
    fontSize: 14,
    lineHeight: 20,
  },
  pathList: {
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  pathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumber: {
    fontSize: 13,
    fontWeight: '800',
  },
  pathInfo: {
    flex: 1,
  },
  pathDeviceName: {
    fontSize: 15,
    fontWeight: '600',
  },
  pathDeviceMeta: {
    fontSize: 13,
  },
  slotsSection: {
    gap: Spacing.md,
  },
  dayHeader: {
    fontSize: 15,
    fontWeight: '700',
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  slotPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    minWidth: 74,
    alignItems: 'center',
  },
  slotText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
