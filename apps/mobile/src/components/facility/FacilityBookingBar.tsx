import { styles } from './styles';
import type { Dispatch, SetStateAction } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { FacilityDetail, SlotItem } from '@/lib/facility';
import { Button } from '@/components/ui';
import { useAppTheme } from '@/constants/theme';
import { formatWarsawTime, formatPln } from '@/lib/format';

type Props = {
  facility: FacilityDetail;
  selectedSlot: SlotItem;
  hours: number;
  people: number;
  maxHoursForSelected: number;
  booking: boolean;
  setHours: (hours: number) => void;
  setPeople: Dispatch<SetStateAction<number>>;
  handleReserve: () => Promise<void>;
};

export function FacilityBookingBar({
  facility,
  selectedSlot,
  hours,
  people,
  maxHoursForSelected,
  booking,
  setHours,
  setPeople,
  handleReserve,
}: Props) {
  const theme = useAppTheme();
  return (
    <View
      style={[styles.bookingBar, { backgroundColor: theme.surface, borderTopColor: theme.border }]}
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
                    style={[styles.hourBtnText, { color: active ? theme.primaryText : theme.text }]}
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
  );
}
