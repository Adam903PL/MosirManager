import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { MAX_RESERVATION_HOURS } from '@mosir/shared';
import { Banner, Button, LoadingState } from '@/components/ui';
import { FacilityOverview } from '@/components/facility/FacilityOverview';
import { FacilityAccess } from '@/components/facility/FacilityAccess';
import { FacilityAvailability } from '@/components/facility/FacilityAvailability';
import { FacilityBookingBar } from '@/components/facility/FacilityBookingBar';
import { styles } from '@/components/facility/styles';
import { useAppTheme } from '@/constants/theme';
import { supabase } from '@/lib/supabase';
import {
  fetchFacilityScreenData,
  type FacilityDetail,
  type AccessPathItem,
  type DayGroup,
  type SlotItem,
  type LoadedFacilityData,
} from '@/lib/facility';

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
            <FacilityOverview facility={facility} />

            <FacilityAccess facility={facility} accessPath={accessPath} />

            <FacilityAvailability
              dayGroups={dayGroups}
              weekIndex={weekIndex}
              selectedDay={selectedDay}
              selectedSlot={selectedSlot}
              selectWeek={selectWeek}
              setSelectedDay={setSelectedDay}
              setSelectedSlot={setSelectedSlot}
              handleSelectSlot={handleSelectSlot}
            />
          </>
        ) : null}
      </ScrollView>

      {facility && selectedSlot && (
        <FacilityBookingBar
          facility={facility}
          selectedSlot={selectedSlot}
          hours={hours}
          people={people}
          maxHoursForSelected={maxHoursForSelected}
          booking={booking}
          setHours={setHours}
          setPeople={setPeople}
          handleReserve={handleReserve}
        />
      )}
    </View>
  );
}
