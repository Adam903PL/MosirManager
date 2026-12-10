import { styles } from './styles';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { DayGroup, SlotItem } from '@/lib/facility';
import { Button, Card } from '@/components/ui';
import { useAppTheme } from '@/constants/theme';
import { formatWarsawTime } from '@/lib/format';

type Props = {
  dayGroups: DayGroup[];
  weekIndex: number;
  selectedDay: string | null;
  selectedSlot: SlotItem | null;
  selectWeek: (week: number) => void;
  setSelectedDay: (day: string) => void;
  setSelectedSlot: (slot: SlotItem | null) => void;
  handleSelectSlot: (slot: SlotItem) => void;
};

export function FacilityAvailability({
  dayGroups,
  weekIndex,
  selectedDay,
  selectedSlot,
  selectWeek,
  setSelectedDay,
  setSelectedSlot,
  handleSelectSlot,
}: Props) {
  const theme = useAppTheme();
  return (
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
  );
}
