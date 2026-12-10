import type { TicketData } from '@/lib/ticket';
import { styles } from './styles';
import { Text, View } from 'react-native';
import { IsoModel } from '@/components/IsoModel';
import { Card } from '@/components/ui';
import { useAppTheme } from '@/constants/theme';
import { deviceKindLabel } from '@/lib/format';

type Props = { ticket: TicketData };

export function TicketAccess({ ticket }: Props) {
  const theme = useAppTheme();
  return ticket.facility?.accessMode === 'STAFFED' ? (
    <Card>
      <Text style={[styles.sectionTitle, { color: theme.text }]}>Wejście z obsługą</Text>
      <Text style={[styles.secondary, { color: theme.textSecondary }]}>
        Pokaż ten kod obsłudze obiektu.
      </Text>
    </Card>
  ) : (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Ścieżka wejścia</Text>
        <IsoModel kind="entry" width={104} height={72} />
      </View>
      {ticket.accessPath.length > 0 ? (
        <View style={styles.pathList}>
          {ticket.accessPath.map((step) => (
            <View key={step.id} style={styles.pathRow}>
              <View style={[styles.stepCircle, { backgroundColor: theme.primarySoft }]}>
                <Text style={[styles.stepNum, { color: theme.primary }]}>{step.position}</Text>
              </View>
              <View style={styles.pathInfo}>
                <Text style={[styles.deviceName, { color: theme.text }]}>{step.name}</Text>
                <Text style={[styles.deviceMeta, { color: theme.textMuted }]}>
                  {deviceKindLabel(step.kind)}
                  {!step.online ? ' · chwilowo offline' : ''}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.secondary, { color: theme.textSecondary }]}>
          Brak urządzeń na ścieżce wejścia.
        </Text>
      )}
    </Card>
  );
}
