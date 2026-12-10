import { styles } from './styles';
import { Text, View } from 'react-native';
import type { FacilityDetail, AccessPathItem } from '@/lib/facility';
import { IsoModel } from '@/components/IsoModel';
import { Card } from '@/components/ui';
import { useAppTheme } from '@/constants/theme';
import { deviceKindLabel } from '@/lib/format';

type Props = { facility: FacilityDetail; accessPath: AccessPathItem[] };

export function FacilityAccess({ facility, accessPath }: Props) {
  const theme = useAppTheme();
  return (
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
                <Text style={[styles.stepNumber, { color: theme.primary }]}>{step.position}</Text>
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
  );
}
