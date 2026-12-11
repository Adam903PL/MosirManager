import type { TicketData } from '@/lib/ticket';
import { styles } from './styles';
import { Pressable, Text, View } from 'react-native';
import { Banner, Button, Card } from '@/components/ui';
import { useAppTheme } from '@/constants/theme';
import { formatWarsawTime } from '@/lib/format';

type Props = {
  ticket: TicketData;
  selectedNewStart: string | null;
  setSelectedNewStart: (value: string) => void;
  resolving: boolean;
  handleReschedule: () => Promise<void>;
  handleRefundConflict: () => void;
};

export function RescheduleCard({
  ticket,
  selectedNewStart,
  setSelectedNewStart,
  resolving,
  handleReschedule,
  handleRefundConflict,
}: Props) {
  const theme = useAppTheme();
  return (
    <Card>
      <Banner
        message="Kolizja z blokadą szkoły – dotychczasowy kod został unieważniony. Wybierz nowy termin na tym obiekcie, inny obiekt poniżej albo zwrot pieniędzy."
        tone="warning"
      />
      <Text style={[styles.sectionTitle, { color: theme.text }]}>
        Proponowane terminy ({ticket.durationHours} godz.)
      </Text>

      {ticket.rescheduleOptions.length > 0 ? (
        <View style={styles.optionsList}>
          {ticket.rescheduleOptions.map((opt, idx) => {
            const isSelected = selectedNewStart === opt.slotStart;
            return (
              <Pressable
                key={opt.slotStart}
                onPress={() => setSelectedNewStart(opt.slotStart)}
                style={({ pressed }) => [
                  styles.optionRow,
                  {
                    backgroundColor: isSelected ? theme.primarySoft : theme.surfaceMuted,
                    borderColor: isSelected ? theme.primary : theme.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={styles.optionInfo}>
                  {idx === 0 ? (
                    <Text style={[styles.optionHint, { color: theme.primary }]}>
                      Najbliżej pierwotnego terminu
                    </Text>
                  ) : null}
                  <Text style={[styles.optionDay, { color: theme.text }]}>{opt.dayLabel}</Text>
                  <Text style={[styles.optionHours, { color: theme.primary }]}>
                    {formatWarsawTime(opt.startDate)}–{formatWarsawTime(opt.endDate)}
                  </Text>
                </View>
                <Text style={[styles.optionRadio, { color: theme.primary }]}>
                  {isSelected ? '●' : '○'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text style={[styles.secondary, { color: theme.textSecondary }]}>
          Brak wolnych terminów o tej długości w najbliższych 21 dniach.
        </Text>
      )}

      <View style={styles.conflictActions}>
        {ticket.rescheduleOptions.length > 0 ? (
          <Button
            title="Przenieś na wybrany termin"
            loading={resolving}
            disabled={!selectedNewStart}
            onPress={() => void handleReschedule()}
          />
        ) : null}
        <Button
          title="Chcę zwrot pieniędzy"
          variant="secondary"
          loading={resolving}
          onPress={handleRefundConflict}
        />
      </View>
    </Card>
  );
}
