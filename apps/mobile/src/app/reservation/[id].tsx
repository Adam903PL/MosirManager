import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Share, Text, View } from 'react-native';
import { Banner, Button, LoadingState } from '@/components/ui';
import { TicketHeader } from '@/components/reservation/TicketHeader';
import { TicketCode } from '@/components/reservation/TicketCode';
import { TicketAccess } from '@/components/reservation/TicketAccess';
import { RescheduleCard } from '@/components/reservation/RescheduleCard';
import { OtherFacilitiesCard } from '@/components/reservation/OtherFacilitiesCard';
import { styles } from '@/components/reservation/styles';
import { useAppTheme } from '@/constants/theme';
import { formatPln, formatWarsawDateRange } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { confirmAction } from '@/lib/confirm';
import { fetchTicketData, type TicketData } from '@/lib/ticket';
import type { Alternative } from '@/lib/alternatives';

export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useAppTheme();

  const [ticket, setTicket] = useState<TicketData | null>(null);
  const [selectedNewStart, setSelectedNewStart] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      let active = true;
      void fetchTicketData(id).then((res) => {
        if (!active) return;
        setTicket(res.ticket);
        setSelectedNewStart(res.ticket?.rescheduleOptions[0]?.slotStart ?? null);
        setError(res.error);
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }, [id]),
  );

  // Odświeżaj czas serwera (zegar demo) co 15 s, żeby status ważności reagował na zmianę zegara w demo.
  useEffect(() => {
    if (!id) return;
    const interval = setInterval(() => {
      void fetchTicketData(id).then((res) => {
        setTicket(res.ticket);
        setError(res.error);
      });
    }, 15_000);
    return () => clearInterval(interval);
  }, [id]);

  const handleRefresh = useCallback(async () => {
    if (!id) return;
    setRefreshing(true);
    const res = await fetchTicketData(id);
    setTicket(res.ticket);
    if (res.ticket?.rescheduleOptions.length) {
      setSelectedNewStart((prev) =>
        prev && res.ticket!.rescheduleOptions.some((o) => o.slotStart === prev)
          ? prev
          : res.ticket!.rescheduleOptions[0].slotStart,
      );
    }
    setError(res.error);
    setRefreshing(false);
  }, [id]);

  const markEntryNotificationsRead = async (entryId: string) => {
    const { error: notificationError } = await supabase
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('entry_id', entryId)
      .is('read_at', null);
    if (notificationError)
      setError(`Nie udało się oznaczyć powiadomień jako przeczytane: ${notificationError.message}`);
  };

  const handleReschedule = async () => {
    if (!ticket || !selectedNewStart) return;
    setError(null);
    setResolving(true);
    const { error: rpcError } = await supabase.rpc('resolve_conflict', {
      p_entry_id: ticket.id,
      p_new_start: selectedNewStart,
    });
    setResolving(false);

    if (rpcError) {
      setError(rpcError.message);
      await handleRefresh();
      return;
    }

    await markEntryNotificationsRead(ticket.id);
    await handleRefresh();
  };

  const handleRefundConflict = () => {
    if (!ticket) return;
    confirmAction(
      'Zwrócić płatność?',
      'Rezerwacja otrzyma status „Zwrócona”, a opłata zostanie zwrócona.',
      'Tak, chcę zwrot',
      async () => {
        setError(null);
        setResolving(true);
        const { error: rpcError } = await supabase.rpc('resolve_conflict', {
          p_entry_id: ticket.id,
        });
        setResolving(false);
        if (rpcError) {
          setError(rpcError.message);
          return;
        }
        await markEntryNotificationsRead(ticket.id);
        await handleRefresh();
      },
    );
  };

  // Inny obiekt: najpierw trzymamy nowy termin (PENDING, 15 min), dopiero potem zwrot za odwołany.
  // Gdy nowy termin jest już zajęty, odwołana rezerwacja zostaje nietknięta i można wybrać coś innego.
  const handleBookElsewhere = (alt: Alternative) => {
    if (!ticket) return;
    const refund = ticket.amountPln !== null ? ` (${formatPln(ticket.amountPln)})` : '';
    confirmAction(
      'Zarezerwować inny obiekt?',
      `${alt.facilityName}, ${formatWarsawDateRange(alt.startDate, alt.endDate)} – ${formatPln(alt.amountPln)}. Za odwołany termin dostaniesz zwrot${refund}, a nowy opłacisz w ciągu 15 minut.`,
      'Tak, rezerwuję',
      async () => {
        setError(null);
        setResolving(true);
        const created = await supabase.rpc('create_reservation', {
          p_facility_id: alt.facilityId,
          p_start: alt.slotStart,
          p_hours: ticket.durationHours,
          p_people: ticket.peopleCount,
        });
        const newEntry = created.data?.[0];
        if (created.error || !newEntry) {
          setResolving(false);
          setError(created.error?.message ?? 'Nie udało się zarezerwować nowego terminu.');
          return;
        }
        const refunded = await supabase.rpc('resolve_conflict', { p_entry_id: ticket.id });
        setResolving(false);
        if (refunded.error) {
          setError(
            `Nowy termin czeka na płatność w „Bilety”, ale zwrot za odwołany się nie udał: ${refunded.error.message}`,
          );
          return;
        }
        await markEntryNotificationsRead(ticket.id);
        router.replace({
          pathname: '/reservation/summary',
          params: { entryId: newEntry.entry_id },
        });
      },
    );
  };

  const handleShare = async () => {
    if (!ticket || !ticket.credential) return;
    const term =
      ticket.startDate && ticket.endDate
        ? formatWarsawDateRange(ticket.startDate, ticket.endDate)
        : '';
    const message = [
      `MosirManager – kod wstępu`,
      `Obiekt: ${ticket.facility?.name ?? 'Obiekt'}`,
      term ? `Termin: ${term}` : null,
      `PIN: ${ticket.credential.pin}`,
      `Kod działa od 10 min przed rozpoczęciem rezerwacji.`,
    ]
      .filter(Boolean)
      .join('\n');

    await Share.share({ message });
  };

  const handleCancel = () => {
    if (!ticket) return;
    const cancel = async () => {
      setCancelling(true);
      const { error: cancelError } = await supabase.rpc('cancel_reservation', {
        p_entry_id: ticket.id,
      });
      setCancelling(false);
      if (cancelError) {
        setError(cancelError.message);
        return;
      }
      await handleRefresh();
    };
    const title = 'Anulować rezerwację?';
    const message = 'Kod dostępu zostanie unieważniony, a płatność zwrócona.';
    confirmAction(title, message, 'Tak, anuluj', cancel);
  };

  if (loading) {
    return <LoadingState label="Wczytywanie biletu…" />;
  }

  if (!ticket) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: theme.background }]}>
        <Stack.Screen options={{ title: 'Bilet wstępu' }} />
        {error ? <Banner message={error} tone="danger" /> : null}
        <Button title="Ponów" onPress={() => void handleRefresh()} />
        <Button title="Wróć do rezerwacji" onPress={() => router.replace('/(tabs)/reservations')} />
      </View>
    );
  }

  const canCancel =
    (ticket.status === 'PAID' || ticket.status === 'PENDING') &&
    ticket.startDate !== null &&
    ticket.startDate.getTime() > ticket.appNowMs;

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
      }
    >
      <Stack.Screen options={{ title: ticket.facility?.name ?? 'Bilet wstępu' }} />

      {error ? <Banner message={error} tone="danger" /> : null}

      <TicketHeader ticket={ticket} />

      {ticket.walletRefund !== null && (
        <Banner message={`Zwrot ${formatPln(ticket.walletRefund)} na saldo`} tone="success" />
      )}

      {ticket.status === 'TO_RESCHEDULE' && (
        <RescheduleCard
          ticket={ticket}
          selectedNewStart={selectedNewStart}
          setSelectedNewStart={setSelectedNewStart}
          resolving={resolving}
          handleReschedule={handleReschedule}
          handleRefundConflict={handleRefundConflict}
        />
      )}

      {ticket.status === 'TO_RESCHEDULE' && (
        <OtherFacilitiesCard ticket={ticket} busy={resolving} onPick={handleBookElsewhere} />
      )}

      <TicketCode
        ticket={ticket}
        onShare={() => void handleShare()}
        onPay={() =>
          router.replace({ pathname: '/reservation/summary', params: { entryId: ticket.id } })
        }
      />

      <TicketAccess ticket={ticket} />

      <Text style={[styles.secondary, { color: theme.textSecondary }]}>
        Wyjście jest zawsze wolne. Kod udostępniaj tylko swojej grupie.
      </Text>
      <View style={styles.footerActions}>
        <Button
          title="Odśwież status i czas"
          variant="secondary"
          loading={refreshing}
          onPress={() => void handleRefresh()}
        />
        {canCancel ? (
          <Button
            title="Anuluj rezerwację"
            variant="ghost"
            loading={cancelling}
            onPress={handleCancel}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}
