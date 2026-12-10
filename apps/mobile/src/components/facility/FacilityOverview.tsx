import { styles } from './styles';
import { Text, View } from 'react-native';
import type { FacilityDetail } from '@/lib/facility';
import { IsoModel } from '@/components/IsoModel';
import { Badge, Card, type BadgeTone } from '@/components/ui';
import { Spacing, useAppTheme } from '@/constants/theme';
import { accessModeLabel, facilityTypeLabel, formatPln } from '@/lib/format';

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

type Props = { facility: FacilityDetail };

export function FacilityOverview({ facility }: Props) {
  const theme = useAppTheme();
  return (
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
          <Text style={[styles.description, { color: theme.text }]}>{facility.description}</Text>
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
  );
}
