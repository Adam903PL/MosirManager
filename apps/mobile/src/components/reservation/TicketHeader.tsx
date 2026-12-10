import type { TicketData } from '@/lib/ticket';
import { styles } from './styles';
import { Text, View } from 'react-native';
import { palette } from '@mosir/shared';
import { Badge, Card } from '@/components/ui';
import { accessModeLabel, facilityTypeLabel, formatPln, formatWarsawDateRange } from '@/lib/format';
import { getValidityState } from '@/lib/booking';

type Props = { ticket: TicketData };

export function TicketHeader({ ticket }: Props) {
  const validity = getValidityState(ticket);
  return (
    <Card style={{ backgroundColor: palette.night, borderColor: palette.night }}>
      <View style={{ marginBottom: 8 }}>
        <Badge label={validity.label} tone={validity.tone} />
      </View>
      <View style={styles.badgesRow}>
        {ticket.facility ? (
          <Badge label={facilityTypeLabel(ticket.facility.type)} tone="primary" />
        ) : null}
        {ticket.facility ? (
          <Badge label={accessModeLabel(ticket.facility.accessMode)} tone="neutral" />
        ) : null}
        {ticket.facility && !ticket.facility.hasLockerRoom ? (
          <Badge label="bez szatni" tone="neutral" />
        ) : null}
      </View>

      <Text style={[styles.title, { color: palette.onPrimary }]}>
        {ticket.facility?.name ?? 'Obiekt'}
      </Text>

      {ticket.facility?.schoolName ? (
        <Text style={[styles.secondary, { color: palette.onPrimary }]}>
          {ticket.facility.schoolName}
          {ticket.facility.schoolAddress ? ` · ${ticket.facility.schoolAddress}` : ''}
        </Text>
      ) : null}

      {ticket.startDate && ticket.endDate ? (
        <Text style={[styles.termText, { color: palette.onPrimary }]}>
          {formatWarsawDateRange(ticket.startDate, ticket.endDate)}
        </Text>
      ) : null}

      <View style={styles.metaRow}>
        <Text style={[styles.secondary, { color: palette.onPrimary }]}>
          Liczba osób: {ticket.peopleCount}
        </Text>
        {ticket.amountPln !== null ? (
          <Text style={[styles.price, { color: palette.accent }]}>
            {formatPln(ticket.amountPln)}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}
