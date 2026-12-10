import { minFontSize, palette, statusColors } from '@mosir/shared';
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  SlideInDown,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Button } from '@/components/ui';
import { MonoFont, Radius, Spacing } from '@/constants/theme';
import { formatCountdownMmSs, formatPln } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useDemoPayments } from '@/lib/useDemoPayments';

type PaymentSource = 'WALLET' | 'CARD';

type PaymentState =
  { phase: 'ready' | 'processing' | 'success' } | { phase: 'error' | 'expired'; message: string };

const AnimatedPath = Animated.createAnimatedComponent(Path);

function PaymentMark({
  phase,
  reducedMotion,
}: {
  phase: PaymentState['phase'];
  reducedMotion: boolean;
}) {
  const pulse = useSharedValue(0);
  const check = useSharedValue(reducedMotion ? 1 : 0);
  const swipe = useSharedValue(0);
  const scale = useSharedValue(1);
  useEffect(() => {
    const moving = !reducedMotion;
    pulse.set(
      phase === 'processing' && moving ? withRepeat(withTiming(1, { duration: 600 }), -1, true) : 0,
    );
    // Karta „przeciągana” przez terminal w trakcie płatności.
    const ease = Easing.inOut(Easing.quad);
    swipe.set(
      phase === 'processing' && moving
        ? withRepeat(
            withSequence(
              withTiming(1, { duration: 420, easing: ease }),
              withTiming(-1, { duration: 420, easing: ease }),
            ),
            -1,
            true,
          )
        : 0,
    );
    check.set(phase === 'success' && moving ? withTiming(1, { duration: 420 }) : 0);
    scale.set(
      phase === 'success' && moving
        ? withSequence(
            withTiming(1.18, { duration: 160 }),
            withSpring(1, { damping: 7, stiffness: 180 }),
          )
        : 1,
    );
  }, [phase, reducedMotion, pulse, check, swipe, scale]);
  const discStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateX: swipe.get() * 7 }] }));
  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + pulse.get() * 0.25 }],
    opacity: 0.5 - pulse.get() * 0.3,
  }));
  const checkProps = useAnimatedProps(() => ({
    strokeDashoffset: reducedMotion ? 0 : 48 * (1 - check.get()),
  }));
  const failed = phase === 'expired' || phase === 'error';
  return (
    <View style={styles.mark} aria-hidden>
      {phase === 'processing' && <Animated.View style={[styles.ring, ringStyle]} />}
      <Animated.View
        style={[styles.disc, failed && { backgroundColor: statusColors.alert.bg }, discStyle]}
      >
        <Animated.View style={iconStyle}>
          <Svg width={42} height={42} viewBox="0 0 42 42" fill="none">
            {phase === 'success' ? (
              <AnimatedPath
                d="M7 22l9 9L35 11"
                stroke={palette.onAccent}
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="48 48"
                animatedProps={checkProps}
              />
            ) : failed ? (
              <Path
                d="M21 10v14m0 7v1"
                stroke={statusColors.alert.fg}
                strokeWidth={4}
                strokeLinecap="round"
              />
            ) : (
              <Path
                d="M7 10h28q2 0 2 2v18q0 2-2 2H7q-2 0-2-2V12q0-2 2-2ZM5 17h32M11 26h6"
                stroke={palette.onAccent}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

type Props = {
  paymentId: string;
  entryId: string;
  amountPln: number;
  onTopUp: () => void;
  facility: string;
  period: string;
  remainingMs: number;
  onClose: () => void;
  onChooseSlot: () => void;
  onPaid: () => void;
};

export function PaymentSheet({
  paymentId,
  entryId,
  amountPln,
  onTopUp,
  facility,
  period,
  remainingMs,
  onClose,
  onChooseSlot,
  onPaid,
}: Props) {
  const reducedMotion = useReducedMotion();
  const demoPayments = useDemoPayments();
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<PaymentState>({ phase: 'ready' });
  const amount = formatPln(amountPln);
  const [balance, setBalance] = useState<number | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(true);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [selection, setSelection] = useState<PaymentSource | null>(null);
  const sufficient = balance !== null && balance >= amountPln;
  const source =
    selection === 'CARD' && !demoPayments.enabled
      ? null
      : (selection ?? (sufficient ? 'WALLET' : null));
  const [paidSource, setPaidSource] = useState<PaymentSource | null>(null);
  const submitting = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    let active = true;
    mounted.current = true;
    void supabase.rpc('wallet_balance').then(({ data, error }) => {
      if (active) {
        setBalance(error ? null : data);
        setBalanceError(error?.message ?? null);
        setBalanceLoading(false);
      }
    });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, []);
  const expiredByClock = remainingMs <= 0 && (state.phase === 'ready' || state.phase === 'error');
  const phase = expiredByClock ? 'expired' : state.phase;
  const message = expiredByClock
    ? 'Czas na płatność minął. Wybierz kolejny wolny termin.'
    : 'message' in state
      ? state.message
      : null;

  useEffect(() => {
    if (phase !== 'success') return;
    const timeout = setTimeout(onPaid, 2200);
    return () => clearTimeout(timeout);
  }, [phase, onPaid]);

  async function confirm() {
    if (submitting.current || remainingMs <= 0 || !source || (source === 'WALLET' && !sufficient))
      return;
    submitting.current = true;
    setState({ phase: 'processing' });
    try {
      const [{ data, error }] = await Promise.all([
        supabase.rpc('pay_reservation', { p_payment_id: paymentId, p_source: source }),
        new Promise<void>((resolve) => setTimeout(resolve, reducedMotion ? 0 : 1200)),
      ]);
      if (!mounted.current) return;
      if (error) {
        if (error.message.startsWith('Za mało środków')) {
          const refreshed = await supabase.rpc('wallet_balance');
          if (!mounted.current) return;
          setBalance(refreshed.data);
          setBalanceError(refreshed.error?.message ?? null);
          setSelection(null);
        }
        setState({
          phase: error.message.startsWith('Czas na płatność minął') ? 'expired' : 'error',
          message: error.message,
        });
      } else if (data?.[0]?.payment_status === 'PAID' && data[0].entry_id === entryId) {
        setPaidSource(source);
        if (source === 'WALLET') {
          const refreshed = await supabase.rpc('wallet_balance');
          if (!mounted.current) return;
          setBalance(refreshed.data);
          setBalanceError(refreshed.error?.message ?? null);
        }
        setState({ phase: 'success' });
      } else {
        setState({
          phase: 'error',
          message: 'Nie udało się potwierdzić płatności. Spróbuj ponownie.',
        });
      }
    } catch (error) {
      if (mounted.current)
        setState({
          phase: 'error',
          message: error instanceof Error ? error.message : 'Błąd połączenia. Spróbuj ponownie.',
        });
    } finally {
      submitting.current = false;
    }
  }

  const titles = {
    ready: 'Potwierdź płatność',
    processing: 'Przetwarzanie płatności…',
    success: 'Rezerwacja opłacona',
    expired: 'Czas na płatność minął',
    error: 'Płatność niepotwierdzona',
  };

  return (
    <Modal
      transparent
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={() => {
        if (phase === 'success') onPaid();
        else if (phase !== 'processing') onClose();
      }}
    >
      <View style={[styles.backdrop, { paddingTop: insets.top + Spacing.md }]}>
        <Animated.View
          entering={reducedMotion ? undefined : SlideInDown.springify().damping(20)}
          style={styles.sheetWrap}
        >
          <ScrollView
            accessibilityViewIsModal
            style={styles.sheet}
            bounces={false}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: Math.max(insets.bottom, Spacing.xl) },
            ]}
          >
            <View style={styles.hero}>
              <PaymentMark phase={phase} reducedMotion={reducedMotion} />
              <Text
                accessibilityRole="header"
                accessibilityLiveRegion="polite"
                style={styles.title}
              >
                {titles[phase]}
              </Text>
              <Text accessibilityLabel={`Kwota płatności: ${amount}`} style={styles.amount}>
                {amount}
              </Text>
            </View>
            <View style={styles.details}>
              <Text style={styles.facility}>{facility}</Text>
              <Text style={styles.period}>{period}</Text>
              <View style={styles.rule} />
              {phase === 'ready' || phase === 'error' ? (
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Źródło płatności"
                  style={styles.choices}
                >
                  <Text style={styles.value}>Źródło płatności</Text>
                  <Button
                    title={
                      balance === null
                        ? balanceLoading
                          ? 'Wczytywanie salda…'
                          : 'Saldo niedostępne'
                        : `Saldo (${formatPln(balance)})`
                    }
                    accessibilityRole="radio"
                    aria-checked={source === 'WALLET'}
                    aria-disabled={!sufficient}
                    disabled={!sufficient}
                    variant={source === 'WALLET' ? 'primary' : 'secondary'}
                    onPress={() => setSelection('WALLET')}
                  />
                  {balanceError && (
                    <Text accessibilityRole="alert" style={styles.error}>
                      Nie udało się pobrać salda: {balanceError}
                    </Text>
                  )}
                  {demoPayments.enabled && (
                    <Button
                      title="Karta demo"
                      accessibilityRole="radio"
                      aria-checked={source === 'CARD' && !balanceLoading}
                      variant={source === 'CARD' && !balanceLoading ? 'primary' : 'secondary'}
                      disabled={balanceLoading}
                      onPress={() => setSelection('CARD')}
                    />
                  )}
                  {balance !== null && !sufficient && (
                    <>
                      <Text style={styles.label}>
                        Do zapłaty z salda brakuje {formatPln(amountPln - balance)}.
                      </Text>
                      {demoPayments.enabled && (
                        <Button title="Doładuj" variant="secondary" onPress={onTopUp} />
                      )}
                    </>
                  )}
                </View>
              ) : (
                phase !== 'expired' && (
                  <View style={styles.row}>
                    <Text style={styles.label}>Źródło płatności</Text>
                    <Text style={styles.value}>
                      {(paidSource ?? source) === 'WALLET' ? 'Saldo' : 'Karta demo'}
                    </Text>
                  </View>
                )
              )}
              {phase === 'success' && paidSource === 'WALLET' && (
                <Text accessibilityLiveRegion="polite" style={styles.value}>
                  {balance === null
                    ? 'Nie udało się odświeżyć salda.'
                    : `Saldo po płatności: ${formatPln(balance)}`}
                </Text>
              )}
              {(phase === 'ready' || phase === 'error') && (
                <View style={styles.row}>
                  <Text style={styles.label}>Czas na płatność</Text>
                  <Text style={[styles.value, { fontFamily: MonoFont }]}>
                    {formatCountdownMmSs(remainingMs)}
                  </Text>
                </View>
              )}
            </View>
            {demoPayments.enabled && (
              <Text style={styles.demo}>Płatność demonstracyjna – bez prawdziwej bramki</Text>
            )}
            {demoPayments.error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {demoPayments.error}
              </Text>
            )}
            {message && (
              <Text accessibilityRole="alert" style={styles.error}>
                {message}
              </Text>
            )}
            {(phase === 'ready' || phase === 'error') && (
              <Button
                title={phase === 'error' ? 'Spróbuj ponownie' : `Potwierdź i zapłać ${amount}`}
                disabled={balanceLoading || !source || (source === 'WALLET' && !sufficient)}
                onPress={confirm}
              />
            )}
            {phase === 'expired' && <Button title="Wybierz inny termin" onPress={onChooseSlot} />}
            {phase === 'success' && <Button title="Pokaż bilet" onPress={onPaid} />}
            {(phase === 'ready' || phase === 'error') && (
              <Button title="Wróć do podsumowania" variant="ghost" onPress={onClose} />
            )}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: `${palette.night}99` },
  sheetWrap: { flexShrink: 1, width: '100%', maxWidth: 520, alignSelf: 'center' },
  sheet: {
    flexGrow: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: palette.surface,
  },
  content: { padding: Spacing.xl, gap: Spacing.md },
  hero: {
    borderRadius: Radius.lg,
    padding: Spacing.xl,
    gap: Spacing.sm,
    alignItems: 'center',
    backgroundColor: palette.night,
  },
  mark: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: palette.accent,
  },
  disc: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.accent,
  },
  title: { color: palette.onPrimary, fontSize: 18, fontWeight: '600', textAlign: 'center' },
  amount: { color: palette.onPrimary, fontSize: 40, fontWeight: '800', textAlign: 'center' },
  choices: { gap: Spacing.sm },
  details: { gap: Spacing.sm, paddingVertical: Spacing.md },
  facility: { color: palette.ink, fontSize: 19, fontWeight: '700' },
  period: { color: palette.inkMuted, fontSize: 15 },
  rule: { borderBottomWidth: 1, borderColor: palette.border, marginVertical: Spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.sm },
  label: { fontSize: 14, color: palette.inkMuted },
  value: { fontSize: 15, fontWeight: '700', color: palette.ink },
  demo: { fontSize: minFontSize, color: palette.inkMuted, textAlign: 'center' },
  error: {
    padding: Spacing.md,
    borderRadius: Radius.md,
    fontSize: 15,
    color: statusColors.alert.fg,
    backgroundColor: statusColors.alert.bg,
  },
});
