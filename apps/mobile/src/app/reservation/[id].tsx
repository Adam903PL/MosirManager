import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { palette, type Database } from '@mosir/shared';
import { IsoModel } from '@/components/IsoModel';

import { Badge, Banner, Button, Card, LoadingState, type BadgeTone } from '@/components/ui';
import { MonoFont, Radius, Spacing, useAppTheme } from '@/constants/theme';
import {
  accessModeLabel,
  deviceKindLabel,
  entryStatusLabel,
  facilityTypeLabel,
  formatDurationUntil,
  formatPinDisplay,
  formatPln,
  formatWarsawDateHeader,
  formatWarsawDateRange,
  formatWarsawTime,
  parsePgTimestamp,
  parseTstzrange,
} from '@/lib/format';
import { supabase } from '@/lib/supabase';

type EntryStatus = Database['public']['Enums']['entry_status'];
type FacilityType = Database['public']['Enums']['facility_type'];
type AccessMode = Database['public']['Enums']['access_mode'];
type DeviceKind = Database['public']['Enums']['device_kind'];

type RescheduleOption = {
  slotStart: string;
  startDate: Date;
  endDate: Date;
  dayLabel: string;
};

type TicketData = {
  id: string;
  status: EntryStatus;
  startDate: Date | null;
  endDate: Date | null;
  durationHours: number;
  peopleCount: number;
  facility: {
    id: string;
    name: string;
    type: FacilityType;
    accessMode: AccessMode;
    hasLockerRoom: boolean;
    schoolName: string | null;
    schoolAddress: string | null;
  } | null;
  amountPln: number | null;
  walletRefund: number | null;
  credential: {
    id: string;
    pin: string;
    qrToken: string;
    validFrom: Date;
    validTo: Date;
    revokedAt: Date | null;
  } | null;
  accessPath: {
    position: number;
    id: string;
    name: string;
    kind: DeviceKind;
    online: boolean;
  }[];
  rescheduleOptions: RescheduleOption[];
  appNowMs: number;
};

type LoadedTicketResult = {
  ticket: TicketData | null;
  error: string | null;
};

async function fetchRescheduleOptions(
  facilityId: string,
  durationHours: number,
  appNowDate: Date,
): Promise<{ options: RescheduleOption[]; error: string | null }> {
  const fromIso = appNowDate.toISOString();
  const toIso = new Date(appNowDate.getTime() + 14 * 24 * 3600 * 1000).toISOString();
  const { data, error } = await supabase.rpc('get_availability', {
    p_facility_id: facilityId,
    p_from: fromIso,
    p_to: toIso,
  });

  if (error || !data)
    return { options: [], error: error?.message ?? 'Nie udało się pobrać wolnych terminów.' };

  const parsedSlots = data.map((s) => ({
    slotStart: s.slot_start,
    startDate: parsePgTimestamp(s.slot_start),
  }));
  const startSet = new Set(parsedSlots.map((s) => s.startDate.getTime()));

  const options: RescheduleOption[] = [];
  for (const slot of parsedSlots) {
    const t0 = slot.startDate.getTime();
    let fits = true;
    for (let h = 1; h < durationHours; h++) {
      if (!startSet.has(t0 + h * 3600 * 1000)) {
        fits = false;
        break;
      }
    }
    if (!fits) continue;
    options.push({
      slotStart: slot.slotStart,
      startDate: slot.startDate,
      endDate: new Date(t0 + durationHours * 3600 * 1000),
      dayLabel: formatWarsawDateHeader(slot.startDate, appNowDate),
    });
    if (options.length >= 16) break;
  }
  return { options, error: null };
}

async function fetchTicketData(entryId: string): Promise<LoadedTicketResult> {
  const expired = await supabase.rpc('expire_pending');
  if (expired.error) return { ticket: null, error: expired.error.message };

  const [entryRes, nowRes] = await Promise.all([
    supabase
      .from('calendar_entries')
      .select(
        'id, status, period, people_count, facilities(id, name, type, access_mode, has_locker_room, schools(name, address)), payments(amount_pln, wallet_transactions(kind, amount_pln)), access_credentials(id, pin, qr_token, valid_from, valid_to, revoked_at)',
      )
      .eq('id', entryId)
      .maybeSingle(),
    supabase.rpc('app_now'),
  ]);

  if (entryRes.error) {
    return { ticket: null, error: entryRes.error.message };
  }
  if (!entryRes.data) {
    return { ticket: null, error: 'Nie znaleziono rezerwacji.' };
  }

  const row = entryRes.data as {
    id: string;
    status: EntryStatus;
    period: unknown;
    people_count: number | null;
    facilities: {
      id: string;
      name: string;
      type: FacilityType;
      access_mode: AccessMode;
      has_locker_room: boolean;
      schools: { name: string; address: string | null } | null;
    } | null;
    payments:
      { amount_pln: number; wallet_transactions: { kind: string; amount_pln: number }[] }[] | null;
    access_credentials:
      | {
          id: string;
          pin: string;
          qr_token: string;
          valid_from: string;
          valid_to: string;
          revoked_at: string | null;
        }[]
      | null;
  };

  const parsedPeriod = parseTstzrange(row.period);
  const durationHours = parsedPeriod
    ? Math.max(
        1,
        Math.round((parsedPeriod.end.getTime() - parsedPeriod.start.getTime()) / 3600_000),
      )
    : 1;

  if (nowRes.error || !nowRes.data || !Number.isFinite(parsePgTimestamp(nowRes.data).getTime())) {
    return {
      ticket: null,
      error: nowRes.error?.message ?? 'Nie udało się pobrać czasu serwera. Ponów pobieranie.',
    };
  }
  const appNowDate = parsePgTimestamp(nowRes.data);
  const appNowMs = appNowDate.getTime();

  let accessPath: TicketData['accessPath'] = [];
  let rescheduleOptions: RescheduleOption[] = [];

  if (row.facilities) {
    const [pathRes, options] = await Promise.all([
      supabase
        .from('access_paths')
        .select('position, devices(id, name, kind, online)')
        .eq('facility_id', row.facilities.id)
        .order('position', { ascending: true }),
      row.status === 'TO_RESCHEDULE'
        ? fetchRescheduleOptions(row.facilities.id, durationHours, appNowDate)
        : Promise.resolve({ options: [], error: null }),
    ]);

    if (pathRes.error || options.error)
      return { ticket: null, error: pathRes.error?.message ?? options.error };

    const rawPaths = (pathRes.data ?? []) as {
      position: number;
      devices: { id: string; name: string; kind: DeviceKind; online: boolean } | null;
    }[];
    accessPath = rawPaths
      .filter(
        (p): p is { position: number; devices: NonNullable<typeof p.devices> } =>
          p.devices !== null,
      )
      .map((p) => ({
        position: p.position,
        id: p.devices.id,
        name: p.devices.name,
        kind: p.devices.kind,
        online: p.devices.online,
      }));
    rescheduleOptions = options.options;
  }

  const rawCred =
    row.access_credentials?.find((c) => c.revoked_at === null) ??
    row.access_credentials?.[0] ??
    null;

  return {
    ticket: {
      id: row.id,
      status: row.status,
      startDate: parsedPeriod?.start ?? null,
      endDate: parsedPeriod?.end ?? null,
      durationHours,
      peopleCount: row.people_count ?? 1,
      facility: row.facilities
        ? {
            id: row.facilities.id,
            name: row.facilities.name,
            type: row.facilities.type,
            accessMode: row.facilities.access_mode,
            hasLockerRoom: row.facilities.has_locker_room,
            schoolName: row.facilities.schools?.name ?? null,
            schoolAddress: row.facilities.schools?.address ?? null,
          }
        : null,
      walletRefund:
        row.payments?.[0]?.wallet_transactions.find((tx) => tx.kind === 'REFUND')?.amount_pln ??
        null,
      amountPln: row.payments?.[0]?.amount_pln ?? null,
      credential: rawCred
        ? {
            id: rawCred.id,
            pin: rawCred.pin,
            qrToken: rawCred.qr_token,
            validFrom: parsePgTimestamp(rawCred.valid_from),
            validTo: parsePgTimestamp(rawCred.valid_to),
            revokedAt: rawCred.revoked_at ? parsePgTimestamp(rawCred.revoked_at) : null,
          }
        : null,
      accessPath,
      rescheduleOptions,
      appNowMs,
    },
    error: null,
  };
}

function getValidityState(ticket: TicketData): {
  label: string;
  detail: string;
  tone: BadgeTone;
} {
  if (ticket.status !== 'PAID') {
    return {
      label: entryStatusLabel(ticket.status),
      detail:
        ticket.status === 'TO_RESCHEDULE'
          ? 'Szkoła zajęła ten termin. Wybierz nowy termin poniżej albo zwrot pieniędzy.'
          : 'Rezerwacja nie jest aktywna – kod dostępu nie obowiązuje.',
      tone:
        ticket.status === 'PENDING'
          ? 'warning'
          : ticket.status === 'REFUNDED'
            ? 'neutral'
            : 'danger',
    };
  }
  const cred = ticket.credential;
  if (!cred || cred.revokedAt !== null) {
    return {
      label: 'Kod unieważniony',
      detail: 'Brak aktywnego kodu dostępu dla tej rezerwacji.',
      tone: 'danger',
    };
  }

  const nowMs = ticket.appNowMs;
  const fromMs = cred.validFrom.getTime();
  const toMs = cred.validTo.getTime();

  if (nowMs < fromMs) {
    return {
      label: `aktywny za ${formatDurationUntil(fromMs - nowMs)}`,
      detail: `Kod działa od ${formatWarsawTime(cred.validFrom)} (10 min przed startem) do ${formatWarsawTime(cred.validTo)}.`,
      tone: 'primary',
    };
  }
  if (nowMs < toMs) {
    return {
      label: 'aktywny',
      detail: `Kod działa teraz – ważny jeszcze ${formatDurationUntil(toMs - nowMs)} (do ${formatWarsawTime(cred.validTo)}).`,
      tone: 'success',
    };
  }
  return {
    label: 'wygasł',
    detail: `Ważność kodu zakończyła się o ${formatWarsawTime(cred.validTo)}.`,
    tone: 'neutral',
  };
}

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
    Alert.alert(
      'Zwrócić płatność?',
      'Rezerwacja otrzyma status „Zwrócona”, a opłata zostanie zwrócona.',
      [
        { text: 'Anuluj', style: 'cancel' },
        {
          text: 'Tak, chcę zwrot',
          style: 'destructive',
          onPress: () => {
            void (async () => {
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
            })();
          },
        },
      ],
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
    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n${message}`)) void cancel();
      return;
    }
    Alert.alert(title, message, [
      { text: 'Nie', style: 'cancel' },
      { text: 'Tak, anuluj', style: 'destructive', onPress: cancel },
    ]);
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

  const validity = getValidityState(ticket);
  const activeCode =
    ticket.status === 'PAID' && ticket.credential && ticket.credential.revokedAt === null
      ? ticket.credential
      : null;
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

      {ticket.walletRefund !== null && (
        <Banner message={`Zwrot ${formatPln(ticket.walletRefund)} na saldo`} tone="success" />
      )}

      {ticket.status === 'TO_RESCHEDULE' ? (
        <Card>
          <Banner
            message="Kolizja z blokadą szkoły – dotychczasowy kod został unieważniony. Wybierz nowy termin na tym obiekcie lub zwrot pieniędzy."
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
                      <Text style={[styles.optionDay, { color: theme.text }]}>
                        {opt.dayLabel}
                        {idx === 0 ? ' (najbliższy wolny)' : ''}
                      </Text>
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
              Brak wolnych terminów o tej długości w najbliższych 14 dniach.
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
      ) : null}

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
              <Banner
                message="Obiekt z obsługą – na miejscu obecny jest pracownik lub ratownik."
                tone="info"
              />
            ) : null}

            <Button title="Udostępnij kod" onPress={() => void handleShare()} />
          </View>
        ) : ticket.status === 'PENDING' ? (
          <Button
            title="Przejdź do płatności"
            onPress={() =>
              router.replace({
                pathname: '/reservation/summary',
                params: { entryId: ticket.id },
              })
            }
          />
        ) : null}
      </Card>

      <Card>
        <View
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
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
            {ticket.facility?.accessMode === 'STAFFED'
              ? 'Wejście odbywa się z udziałem pracownika obiektu.'
              : 'Brak urządzeń na ścieżce wejścia.'}
          </Text>
        )}
      </Card>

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

const styles = StyleSheet.create({
  ticketCard: { borderRadius: 18, overflow: 'hidden' },
  stub: {
    borderTopWidth: 2,
    borderStyle: 'dashed',
    paddingTop: 16,
    marginTop: 8,
    position: 'relative',
  },
  notch: {
    position: 'absolute',
    top: -11,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
  },
  emptyWrap: {
    flex: 1,
    padding: Spacing.lg,
    gap: Spacing.lg,
    justifyContent: 'center',
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  title: {
    fontSize: 23,
    fontWeight: '800',
  },
  secondary: {
    fontSize: 14,
    lineHeight: 20,
  },
  termText: {
    fontSize: 16,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  price: {
    fontSize: 18,
    fontWeight: '800',
  },
  validityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  optionsList: {
    gap: Spacing.sm,
  },
  optionRow: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  optionInfo: {
    gap: 2,
  },
  optionDay: {
    fontSize: 14,
    fontWeight: '600',
  },
  optionHours: {
    fontSize: 15,
    fontWeight: '800',
  },
  optionRadio: {
    fontSize: 18,
    fontWeight: '700',
  },
  conflictActions: {
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  codeSection: {
    gap: Spacing.md,
    marginTop: Spacing.xs,
  },
  pinBox: {
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  pinCaption: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  pinDigits: {
    fontSize: 38,
    fontWeight: '800',
    letterSpacing: 4,
  },
  qrWrapper: {
    alignSelf: 'center',
    backgroundColor: palette.card,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
  },
  pathList: {
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  pathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: {
    fontSize: 13,
    fontWeight: '800',
  },
  pathInfo: {
    flex: 1,
  },
  deviceName: {
    fontSize: 15,
    fontWeight: '600',
  },
  deviceMeta: {
    fontSize: 13,
  },
  footerActions: {
    gap: Spacing.sm,
  },
});
