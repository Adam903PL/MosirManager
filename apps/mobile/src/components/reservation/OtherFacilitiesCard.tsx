import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Banner, Button, Card } from '@/components/ui';
import { Radius, Spacing, useAppTheme } from '@/constants/theme';
import { pickAlternatives, type Alternative, type AlternativeFacility } from '@/lib/alternatives';
import {
  facilityTypeLabel,
  formatPln,
  formatWarsawDateRange,
  parsePgTimestamp,
} from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { TicketData } from '@/lib/ticket';

const DAY_MS = 24 * 3600 * 1000;

type Wanted = {
  facilityId: string;
  facilityType: AlternativeFacility['type'];
  startMs: number;
  durationHours: number;
  peopleCount: number;
  fromMs: number;
};

async function fetchAlternatives(
  wanted: Wanted,
): Promise<{ items: Alternative[]; error: string | null }> {
  const facilitiesRes = await supabase
    .from('facilities')
    .select('id, name, type, capacity, price_per_hour_pln, schools(name)')
    .neq('id', wanted.facilityId);
  if (facilitiesRes.error) return { items: [], error: facilitiesRes.error.message };

  const facilities: AlternativeFacility[] = (facilitiesRes.data ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    type: f.type,
    capacity: f.capacity,
    pricePerHour: Number(f.price_per_hour_pln),
    schoolName: f.schools?.name ?? null,
  }));
  const from = new Date(wanted.fromMs).toISOString();
  const to = new Date(wanted.fromMs + 21 * DAY_MS).toISOString();
  const results = await Promise.all(
    facilities.map((f) =>
      supabase.rpc('get_availability', { p_facility_id: f.id, p_from: from, p_to: to }),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { items: [], error: failed.error.message };

  const slots = new Map(
    facilities.map((f, i) => [
      f.id,
      (results[i].data ?? []).map((s) => ({
        slotStart: s.slot_start,
        startDate: parsePgTimestamp(s.slot_start),
      })),
    ]),
  );
  return {
    items: pickAlternatives(facilities, slots, {
      originalStart: new Date(wanted.startMs),
      durationHours: wanted.durationHours,
      peopleCount: wanted.peopleCount,
      facilityType: wanted.facilityType,
    }),
    error: null,
  };
}

type Props = {
  ticket: TicketData;
  busy: boolean;
  onPick: (alternative: Alternative) => void;
};

/**
 * „Nie pasuje? Inny obiekt”: terminy w innych obiektach o tej samej długości. Wybór = zwrot za odwołany termin
 * i nowa rezerwacja w wybranym obiekcie po jego cenie (płatność jak zwykle, w 15 minut).
 * Gdy w odwołanym obiekcie nie ma żadnego wolnego terminu, lista ładuje się od razu.
 */
export function OtherFacilitiesCard({ ticket, busy, onPick }: Props) {
  const theme = useAppTheme();
  // Czas serwera z chwili prośby: bilet odświeża się co kilka sekund, a lista ma się pobrać raz.
  const [requestedAtMs, setRequestedAtMs] = useState<number | null>(() =>
    ticket.rescheduleOptions.length === 0 ? ticket.appNowMs : null,
  );
  const [result, setResult] = useState<{ items: Alternative[]; error: string | null } | null>(null);
  const requested = requestedAtMs !== null;
  const facilityId = ticket.facility?.id ?? null;
  const facilityType = ticket.facility?.type ?? null;
  const startMs = ticket.startDate?.getTime() ?? null;
  const { durationHours, peopleCount } = ticket;

  useEffect(() => {
    if (requestedAtMs === null || !facilityId || !facilityType || startMs === null) return;
    let active = true;
    void fetchAlternatives({
      facilityId,
      facilityType,
      startMs,
      durationHours,
      peopleCount,
      fromMs: requestedAtMs,
    }).then((res) => {
      if (active) setResult(res);
    });
    return () => {
      active = false;
    };
  }, [requestedAtMs, facilityId, facilityType, startMs, durationHours, peopleCount]);

  return (
    <Card>
      <Text style={[styles.title, { color: theme.text }]}>Nie pasuje? Inny obiekt</Text>
      <Text style={[styles.lead, { color: theme.textSecondary }]}>
        Za odwołany termin dostaniesz zwrot, a nowy termin w innym obiekcie opłacisz po jego cenie.
      </Text>

      {!requested ? (
        <Button
          title="Pokaż terminy w innych obiektach"
          variant="secondary"
          onPress={() => setRequestedAtMs(ticket.appNowMs)}
        />
      ) : result === null ? (
        <Text style={[styles.lead, { color: theme.textMuted }]}>Szukam wolnych terminów…</Text>
      ) : result.error ? (
        <Banner message={`Nie udało się pobrać terminów: ${result.error}`} tone="danger" />
      ) : result.items.length === 0 ? (
        <Text style={[styles.lead, { color: theme.textSecondary }]}>
          Brak wolnych terminów tej długości w innych obiektach w najbliższych 21 dniach.
        </Text>
      ) : (
        <View style={styles.list}>
          {result.items.map((alt) => (
            <Pressable
              key={`${alt.facilityId}-${alt.slotStart}`}
              accessibilityRole="button"
              accessibilityLabel={`${alt.facilityName}, ${formatWarsawDateRange(alt.startDate, alt.endDate)}, ${formatPln(alt.amountPln)}`}
              disabled={busy}
              onPress={() => onPick(alt)}
              style={({ pressed }) => [
                styles.row,
                {
                  backgroundColor: theme.surfaceMuted,
                  borderColor: theme.border,
                  opacity: pressed || busy ? 0.7 : 1,
                },
              ]}
            >
              <View style={styles.info}>
                <Text style={[styles.facility, { color: theme.text }]}>{alt.facilityName}</Text>
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  {facilityTypeLabel(alt.facilityType)}
                  {alt.schoolName ? ` · ${alt.schoolName}` : ''}
                </Text>
                <Text style={[styles.term, { color: theme.primary }]}>
                  {formatWarsawDateRange(alt.startDate, alt.endDate)}
                </Text>
              </View>
              <Text style={[styles.price, { color: theme.text }]}>{formatPln(alt.amountPln)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 17, fontWeight: '800' },
  lead: { fontSize: 14, lineHeight: 20 },
  list: { gap: Spacing.sm },
  row: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  info: { flex: 1, gap: 2 },
  facility: { fontSize: 15, fontWeight: '700' },
  meta: { fontSize: 13 },
  term: { fontSize: 14, fontWeight: '700' },
  price: { fontSize: 15, fontWeight: '800' },
});
