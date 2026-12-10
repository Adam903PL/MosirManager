import { minFontSize, palette, statusColors, TIME_ZONE } from '@mosir/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInUp, useReducedMotion } from 'react-native-reanimated';

import { Banner, Button, Card } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { formatPln, parsePgTimestamp } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useDemoPayments } from '@/lib/useDemoPayments';

const labels = { TOP_UP: 'Doładowanie', PAYMENT: 'Płatność', REFUND: 'Zwrot' } as const;
const dateFormat = new Intl.DateTimeFormat('pl-PL', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function fetchHistory(userId: string) {
  return supabase
    .from('wallet_transactions')
    .select('id, kind, amount_pln, created_at, payments(calendar_entries(facilities(name)))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });
}

export default function WalletScreen() {
  const { user } = useAuth();
  const reducedMotion = useReducedMotion();
  const demoPayments = useDemoPayments();
  const [balance, setBalance] = useState<number | null>(null);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof fetchHistory>>['data']>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('100');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    if (!user) return;
    const request = ++generation.current;
    setRefreshing(true);
    const [wallet, ledger] = await Promise.all([
      supabase.rpc('wallet_balance'),
      fetchHistory(user.id),
    ]);
    if (request !== generation.current) return;
    if (!wallet.error) setBalance(wallet.data);
    if (!ledger.error) setHistory(ledger.data);
    setError(wallet.error?.message ?? ledger.error?.message ?? '');
    setRefreshing(false);
  }, [user]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
      return () => {
        generation.current++;
      };
    }, [refresh]),
  );

  const parsed = Number(amount.trim().replace(',', '.'));
  const valid = /^\d+(?:[.,]\d{1,2})?$/.test(amount.trim()) && parsed >= 10 && parsed <= 2000;
  async function topUp() {
    if (!demoPayments.enabled || !valid || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError('');
    try {
      const result = await supabase.rpc('top_up_wallet', { p_amount_pln: parsed });
      if (result.error) {
        setError(result.error.message);
        return;
      }
      setBalance(result.data);
      setSuccess(`Doładowano ${formatPln(parsed)}`);
      setOpen(false);
      await refresh();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
    >
      <View style={styles.hero}>
        <Text style={styles.caption}>Dostępne środki</Text>
        <Text accessibilityLiveRegion="polite" style={styles.balance}>
          {balance === null ? '—' : formatPln(balance)}
        </Text>
        {demoPayments.enabled && !open && (
          <Button
            title="Doładuj"
            variant="secondary"
            onPress={() => {
              setOpen(true);
              setSuccess('');
              setError('');
            }}
          />
        )}
      </View>
      {!!success && (
        <Animated.View
          entering={reducedMotion ? undefined : FadeInUp.duration(320)}
          accessibilityLiveRegion="polite"
        >
          <Banner message={`✓  ${success}`} tone="success" />
        </Animated.View>
      )}
      {demoPayments.error && <Banner message={demoPayments.error} tone="danger" />}
      {demoPayments.enabled && open && (
        <Card>
          <Text accessibilityRole="header" style={styles.heading}>
            Doładowanie
          </Text>
          <View style={styles.presets}>
            {[100, 200, 500, 1000].map((value) => (
              <Button
                key={value}
                style={styles.preset}
                title={formatPln(value)}
                disabled={submitting}
                variant={parsed === value ? 'primary' : 'secondary'}
                aria-pressed={parsed === value}
                accessibilityState={{ selected: parsed === value, disabled: submitting }}
                onPress={() => setAmount(String(value))}
              />
            ))}
          </View>
          <Text style={styles.body}>Kwota w złotych (10–2000 zł)</Text>
          <TextInput
            accessibilityLabel="Kwota doładowania w złotych"
            inputMode="decimal"
            editable={!submitting}
            value={amount}
            onChangeText={setAmount}
            style={styles.input}
          />
          <Text style={styles.note}>Wpłata demonstracyjna – bez prawdziwej bramki</Text>
          <Button
            title={valid ? `Doładuj ${formatPln(parsed)}` : 'Doładuj'}
            disabled={!valid}
            loading={submitting}
            onPress={topUp}
          />
        </Card>
      )}
      {!!error && (
        <View accessibilityRole="alert">
          <Banner message={error} />
        </View>
      )}
      <Card>
        <Text accessibilityRole="header" style={styles.heading}>
          Historia operacji
        </Text>
        {history?.length === 0 && <Text style={styles.body}>Brak operacji na saldzie.</Text>}
        {history?.map((tx) => {
          const facility = tx.payments?.calendar_entries?.facilities?.name;
          return (
            <View key={tx.id} style={styles.transaction}>
              <View style={styles.line}>
                <Text style={styles.type}>{labels[tx.kind]}</Text>
                <Text
                  style={[
                    styles.value,
                    { color: tx.amount_pln > 0 ? statusColors.free.fg : statusColors.alert.fg },
                  ]}
                >
                  {tx.amount_pln > 0 ? '+' : '−'}
                  {formatPln(Math.abs(tx.amount_pln))}
                </Text>
              </View>
              {facility && <Text style={styles.body}>{facility}</Text>}
              <Text style={styles.note}>{dateFormat.format(parsePgTimestamp(tx.created_at))}</Text>
            </View>
          );
        })}
        <Button
          title="Odśwież saldo i historię"
          variant="ghost"
          loading={refreshing}
          onPress={refresh}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: palette.canvas },
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl },
  hero: {
    backgroundColor: palette.night,
    padding: Spacing.xl,
    borderRadius: Radius.lg,
    gap: Spacing.sm,
  },
  caption: { color: palette.onPrimary, fontSize: 16 },
  balance: { color: palette.accent, fontSize: 44, fontWeight: '800', marginBottom: Spacing.sm },
  heading: { color: palette.ink, fontSize: 20, fontWeight: '700' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  preset: { flexGrow: 1, flexBasis: '42%' },
  body: { color: palette.ink, fontSize: 15 },
  input: {
    borderWidth: 1,
    borderColor: palette.inkMuted,
    color: palette.ink,
    borderRadius: Radius.sm,
    minHeight: 48,
    padding: Spacing.md,
    fontSize: 18,
  },
  note: { color: palette.inkMuted, fontSize: minFontSize + 1 },
  transaction: {
    borderTopWidth: 1,
    borderColor: palette.borderSoft,
    paddingTop: Spacing.md,
    gap: Spacing.xs,
  },
  line: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  type: { color: palette.ink, fontWeight: '600', fontSize: 16 },
  value: { fontWeight: '700', fontSize: 16 },
});
