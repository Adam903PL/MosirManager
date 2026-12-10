import type { TicketData } from '@/lib/ticket';
import { styles } from './styles';
import { Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { palette } from '@mosir/shared';
import { Badge, Banner, Button, Card } from '@/components/ui';
import { MonoFont, useAppTheme } from '@/constants/theme';
import { formatPinDisplay, formatWarsawTime } from '@/lib/format';
import { getValidityState } from '@/lib/booking';

type Props = { ticket: TicketData; onShare: () => void; onPay: () => void };

export function TicketCode({ ticket, onShare, onPay }: Props) {
  const theme = useAppTheme();
  const validity = getValidityState(ticket);
  const activeCode =
    ticket.status === 'PAID' && ticket.credential?.revokedAt === null ? ticket.credential : null;
  return (
    <Card style={styles.ticketCard}>
      <View style={styles.validityHeader}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Kod dostępu</Text>
        <Badge label={validity.label} tone={validity.tone} />
      </View>

      <Text style={[styles.secondary, { color: theme.textSecondary }]}>{validity.detail}</Text>

      {activeCode ? (
        <View style={styles.codeSection}>
          <View style={styles.qrWrapper}>
            <QRCode
              value={activeCode.qrToken}
              size={188}
              color={palette.ink}
              backgroundColor={palette.card}
            />
          </View>
          <View style={[styles.pinBox, { backgroundColor: theme.surface }]}>
            <Text style={[styles.pinCaption, { color: theme.textMuted }]}>PIN dostępu</Text>
            <Text
              selectable
              style={[styles.pinDigits, { color: theme.text, fontFamily: MonoFont }]}
            >
              {formatPinDisplay(activeCode.pin)}
            </Text>
          </View>
          <View style={[styles.stub, { borderTopColor: theme.border }]}>
            <View
              style={[
                styles.notch,
                { left: -25, backgroundColor: theme.background, borderColor: theme.border },
              ]}
            />
            <View
              style={[
                styles.notch,
                { right: -25, backgroundColor: theme.background, borderColor: theme.border },
              ]}
            />
            <Text style={{ color: theme.textSecondary, fontSize: 13, textAlign: 'center' }}>
              Ważność kodu {formatWarsawTime(activeCode.validFrom)}–
              {formatWarsawTime(activeCode.validTo)}
            </Text>
          </View>

          {ticket.facility?.accessMode === 'STAFFED' ? (
            <Banner message="Wejście z obsługą – pokaż ten kod obsłudze." tone="info" />
          ) : null}

          <Button title="Udostępnij kod" onPress={onShare} />
        </View>
      ) : ticket.status === 'PENDING' ? (
        <Button title="Przejdź do płatności" onPress={onPay} />
      ) : null}
    </Card>
  );
}
