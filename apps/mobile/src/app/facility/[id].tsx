import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MAX_RESERVATION_HOURS, type Database } from '@mosir/shared';

import { IsoModel } from '@/components/IsoModel';
import { Badge, Banner, Button, Card, LoadingState, type BadgeTone } from '@/components/ui';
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

async function fetchFacilityScreenData(
  facilityId: string,
  weekIndex: number,
): Promise<LoadedFacilityData> {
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

  if (
    pathRes.error ||
    nowRes.error ||
    !nowRes.data ||
    !Number.isFinite(parsePgTimestamp(nowRes.data).getTime())
  ) {
    return {
      facility: null,
      accessPath: [],
      dayGroups: [],
      error:
        pathRes.error?.message ??
        nowRes.error?.message ??
        'Nie udało się pobrać czasu serwera. Ponów pobieranie.',
    };
  }
  const serverNow = parsePgTimestamp(nowRes.data);
  const fromIso = new Date(serverNow.getTime() + weekIndex * 7 * 24 * 3600 * 1000).toISOString();
  const toIso = new Date(
    serverNow.getTime() + (weekIndex + 1) * 7 * 24 * 3600 * 1000,
  ).toISOString();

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
    .filter(
      (row): row is { position: number; devices: AccessPathItem['device'] } => row.devices !== null,
    )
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
  const router = useRouter();
  const theme = useAppTheme();

  const [facility, setFacility] = useState<FacilityDetail | null>(null);
  const [accessPath, setAccessPath] = useState<AccessPathItem[]>([]);
  const [dayGroups, setDayGroups] = useState<DayGroup[]>([]);
  const [weekIndex, setWeekIndex] = useState(0);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);
  const [hours, setHours] = useState(1);
  const [people, setPeople] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);

  const applyLoaded = useCallback((res: LoadedFacilityData) => {
    setFacility(res.facility);
    setAccessPath(res.accessPath);
    setDayGroups(res.dayGroups);
    setError(res.error);
    if (res.facility) {
      setPeople((prev) => Math.min(Math.max(prev, 1), res.facility!.capacity));
    }
  }, []);

  useEffect(() => {
    if (!id) return;
    let active = true;
    void fetchFacilityScreenData(id, weekIndex).then((res) => {
      if (!active) return;
      applyLoaded(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [id, weekIndex, applyLoaded]);

  const selectWeek = (week: number) => {
    setLoading(true);
    setSelectedDay(null);
    setSelectedSlot(null);
    setWeekIndex(week);
  };

  const handleRefresh = useCallback(async () => {
    if (!id) return;
    setRefreshing(true);
    const res = await fetchFacilityScreenData(id, weekIndex);
    applyLoaded(res);
    setRefreshing(false);
  }, [id, weekIndex, applyLoaded]);

  // Zbiór startów wolnych slotów w ms – pozwala sprawdzić ciągłość 2h i 3h (nawet przy zmianie czasu DST).
  const availableStartSet = new Set<number>();
  for (const group of dayGroups) {
    for (const slot of group.slots) {
      availableStartSet.add(slot.startDate.getTime());
    }
  }

  const getMaxConsecutiveHours = (slot: SlotItem | null): number => {
    if (!slot) return 1;
    const t0 = slot.startDate.getTime();
    let maxH = 1;
    for (let h = 2; h <= MAX_RESERVATION_HOURS; h++) {
      if (availableStartSet.has(t0 + (h - 1) * 3600 * 1000)) {
        maxH = h;
      } else {
        break;
      }
    }
    return maxH;
  };

  const maxHoursForSelected = getMaxConsecutiveHours(selectedSlot);

  const handleSelectSlot = (slot: SlotItem) => {
    setBookingError(null);
    setSelectedSlot(slot);
    const maxH = getMaxConsecutiveHours(slot);
    setHours((prev) => Math.min(prev, maxH));
  };

  const handleReserve = async () => {
    if (!id || !facility || !selectedSlot) return;
    setBookingError(null);
    setBooking(true);

    const { data, error: rpcError } = await supabase.rpc('create_reservation', {
      p_facility_id: id,
      p_start: selectedSlot.slotStart,
      p_hours: hours,
      p_people: people,
    });

    setBooking(false);

    if (rpcError) {
      setBookingError(rpcError.message);
      // Odśwież wolne sloty, bo termin mógł zostać właśnie zajęty przez kogoś innego.
      const fresh = await fetchFacilityScreenData(id, weekIndex);
      applyLoaded(fresh);
      setSelectedSlot(null);
      return;
    }

    const row = data?.[0];
    if (!row) {
      setBookingError('Nie udało się utworzyć rezerwacji.');
      return;
    }

    const endIso = new Date(selectedSlot.startDate.getTime() + hours * 3600 * 1000).toISOString();

    router.push({
      pathname: '/reservation/summary',
      params: {
        entryId: row.entry_id,
        paymentId: row.payment_id,
        facilityId: facility.id,
        facilityName: facility.name,
        startIso: selectedSlot.slotStart,
        endIso,
        hours: String(hours),
        people: String(people),
        amountPln: String(row.amount_pln),
        expiresAt: row.expires_at,
        serverNow: row.server_now,
      },
    });
  };

  if (loading) {
    return <LoadingState label="Wczytywanie obiektu i dostępności…" />;
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ title: facility?.name ?? 'Obiekt' }} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          selectedSlot ? styles.contentWithDrawer : undefined,
        ]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
        }
      >
        {error ? <Banner message={error} tone="danger" /> : null}
        {error ? <Button title="Ponów" onPress={() => void handleRefresh()} /> : null}
        {bookingError ? <Banner message={bookingError} tone="danger" /> : null}

        {facility ? (
          <>
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              <IsoModel kind={facility.type} height={160} />
              <View style={{ padding: Spacing.lg, gap: Spacing.sm }}>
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
              </View>
            </Card>

            <Card>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  {facility.access_mode === 'STAFFED' ? 'Wejście z obsługą' : 'Ścieżka wejścia'}
                </Text>
                <IsoModel kind="entry" width={90} height={65} />
              </View>
              {facility.access_mode === 'STAFFED' ? (
                <Text style={[styles.mutedText, { color: theme.textSecondary }]}>
                  Wejście z obsługą – pokaż kod z biletu obsłudze.
                </Text>
              ) : accessPath.length > 0 ? (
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
                  Brak zdefiniowanych urządzeń na ścieżce wejścia.
                </Text>
              )}
            </Card>

            <View style={styles.slotsSection}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Wybierz termin</Text>
              <Text style={[styles.mutedText, { color: theme.textSecondary }]}>
                Pokazujemy wyłącznie wolne godziny. Czas lokalny: Lublin.
              </Text>

              <View style={styles.badgesRow}>
                <Button
                  title="Poprzedni tydzień"
                  variant="secondary"
                  disabled={weekIndex === 0}
                  onPress={() => selectWeek(weekIndex - 1)}
                />
                <Button
                  title="Następny tydzień"
                  variant="secondary"
                  disabled={weekIndex === 2}
                  onPress={() => selectWeek(weekIndex + 1)}
                />
              </View>
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.mutedText, { color: theme.textSecondary }]}
              >
                Tydzień {weekIndex + 1} z 3 · rezerwacje do 21 dni do przodu
              </Text>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {dayGroups.map((group) => {
                  const active = (selectedDay ?? dayGroups[0]?.dateKey) === group.dateKey;
                  return (
                    <Pressable
                      key={group.dateKey}
                      accessibilityRole="button"
                      accessibilityLabel={group.label}
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        setSelectedDay(group.dateKey);
                        if (!active) setSelectedSlot(null);
                      }}
                      style={[
                        styles.dayButton,
                        {
                          backgroundColor: active ? theme.primary : theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? theme.primaryText : theme.text,
                          fontSize: 12,
                          fontWeight: '600',
                        }}
                      >
                        {group.slots[0].startDate.toLocaleDateString('pl-PL', {
                          timeZone: 'Europe/Warsaw',
                          weekday: 'short',
                        })}
                      </Text>
                      <Text
                        style={{
                          color: active ? theme.primaryText : theme.text,
                          fontSize: 20,
                          fontWeight: '800',
                        }}
                      >
                        {Number(group.dateKey.slice(8))}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
              <View style={styles.legend}>
                <View
                  style={[
                    styles.legendDot,
                    { backgroundColor: theme.successSoft, borderColor: theme.success },
                  ]}
                />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>Wolne</Text>
                <View style={[styles.legendDot, { backgroundColor: theme.primary }]} />
                <Text style={{ fontSize: 12, color: theme.textSecondary }}>Wybrane</Text>
              </View>
              {dayGroups.length === 0 ? (
                <Card>
                  <Text style={[styles.mutedText, { color: theme.textSecondary }]}>
                    Brak wolnych terminów w wybranym tygodniu.
                  </Text>
                </Card>
              ) : (
                dayGroups
                  .filter((group) => group.dateKey === (selectedDay ?? dayGroups[0]?.dateKey))
                  .map((group) => (
                    <Card key={group.dateKey}>
                      <Text style={[styles.dayHeader, { color: theme.text }]}>{group.label}</Text>
                      <View style={styles.slotsGrid}>
                        {group.slots.map((slot) => {
                          const isSelected = selectedSlot?.slotStart === slot.slotStart;
                          return (
                            <Pressable
                              key={slot.slotStart}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isSelected }}
                              accessibilityLabel={`${formatWarsawTime(slot.startDate)}, wolny termin`}
                              onPress={() => handleSelectSlot(slot)}
                              style={({ pressed }) => [
                                styles.slotPill,
                                {
                                  backgroundColor: isSelected ? theme.primary : theme.successSoft,
                                  borderColor: isSelected ? theme.primary : theme.border,
                                  opacity: pressed ? 0.8 : 1,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.slotText,
                                  { color: isSelected ? theme.primaryText : theme.success },
                                ]}
                              >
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

      {facility && selectedSlot ? (
        <View
          style={[
            styles.bookingBar,
            { backgroundColor: theme.surface, borderTopColor: theme.border },
          ]}
        >
          <View style={styles.bookingHeader}>
            <Text style={[styles.bookingTitle, { color: theme.text }]}>
              Start: {formatWarsawTime(selectedSlot.startDate)}–
              {formatWarsawTime(new Date(selectedSlot.startDate.getTime() + hours * 3600 * 1000))}
            </Text>
            <Text style={[styles.bookingPrice, { color: theme.primary }]}>
              {formatPln(facility.price_per_hour_pln * hours)}
            </Text>
          </View>

          <View style={styles.controlsRow}>
            <View style={styles.controlGroup}>
              <Text style={[styles.controlLabel, { color: theme.textMuted }]}>Czas gry</Text>
              <View style={styles.hoursRow}>
                {[1, 2, 3].map((h) => {
                  const allowed = h <= maxHoursForSelected;
                  const active = hours === h;
                  return (
                    <Pressable
                      key={h}
                      accessibilityRole="button"
                      accessibilityLabel={`${h} ${h === 1 ? 'godzina' : 'godziny'}`}
                      accessibilityState={{ selected: active, disabled: !allowed }}
                      disabled={!allowed}
                      onPress={() => setHours(h)}
                      style={[
                        styles.hourBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceMuted,
                          borderColor: active ? theme.primary : theme.border,
                          opacity: allowed ? 1 : 0.35,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.hourBtnText,
                          { color: active ? theme.primaryText : theme.text },
                        ]}
                      >
                        {h}h
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.controlGroup}>
              <Text style={[styles.controlLabel, { color: theme.textMuted }]}>
                Osoby (1–{facility.capacity})
              </Text>
              <View style={styles.stepperRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Zmniejsz liczbę osób"
                  disabled={people <= 1}
                  onPress={() => setPeople((p) => Math.max(1, p - 1))}
                  style={[
                    styles.stepBtn,
                    {
                      backgroundColor: theme.surfaceMuted,
                      borderColor: theme.border,
                      opacity: people <= 1 ? 0.4 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.stepBtnText, { color: theme.text }]}>−</Text>
                </Pressable>
                <Text style={[styles.peopleCount, { color: theme.text }]}>{people}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Zwiększ liczbę osób"
                  disabled={people >= facility.capacity}
                  onPress={() => setPeople((p) => Math.min(facility.capacity, p + 1))}
                  style={[
                    styles.stepBtn,
                    {
                      backgroundColor: theme.surfaceMuted,
                      borderColor: theme.border,
                      opacity: people >= facility.capacity ? 0.4 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.stepBtnText, { color: theme.text }]}>+</Text>
                </Pressable>
              </View>
            </View>
          </View>

          <Button
            title={`Rezerwuj (${formatPln(facility.price_per_hour_pln * hours)})`}
            loading={booking}
            onPress={() => void handleReserve()}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dayButton: {
    borderWidth: 1,
    borderRadius: 9,
    minWidth: 44,
    paddingHorizontal: 6,
    minHeight: 58,
    justifyContent: 'center',
    alignItems: 'center',
  },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendDot: { width: 13, height: 13, borderRadius: 3, borderWidth: 1 },
  screen: {
    flex: 1,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  contentWithDrawer: {
    paddingBottom: 220,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  title: {
    fontSize: 29,
    letterSpacing: -1,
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
    minHeight: 44,
    justifyContent: 'center',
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
  bookingBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  bookingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bookingTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  bookingPrice: {
    fontSize: 20,
    fontWeight: '800',
  },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  controlGroup: {
    gap: Spacing.xs,
  },
  controlLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  hoursRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  hourBtn: {
    minWidth: 44,
    height: 44,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 18,
    fontWeight: '700',
  },
  peopleCount: {
    fontSize: 16,
    fontWeight: '700',
    minWidth: 28,
    textAlign: 'center',
  },
});
