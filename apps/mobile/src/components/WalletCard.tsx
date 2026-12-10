import { palette } from '@mosir/shared';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { formatPln } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useDemoPayments } from '@/lib/useDemoPayments';

/** Saldo na widoku głównym: aktualna kwota i szybkie przejście do doładowania. */
export function WalletCard() {
  const router = useRouter();
  const demoPayments = useDemoPayments();
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const request = ++generation.current;
    const { data, error: rpcError } = await supabase.rpc('wallet_balance');
    if (request !== generation.current) return;
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setError(null);
    setBalance(Number(data));
  }, []);

  // Po powrocie z doładowania, płatności albo biletu saldo jest świeże.
  // Odświeżenie listy obiektów montuje kartę od nowa (prop `key`).
  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        generation.current++;
      };
    }, [load]),
  );

  const label =
    error !== null
      ? `Saldo niedostępne: ${error}. Dotknij, aby otworzyć saldo`
      : balance === null
        ? 'Wczytywanie salda'
        : `Twoje saldo: ${formatPln(balance)}. Otwórz saldo${demoPayments.enabled ? ' i doładuj' : ''}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push('/wallet')}
      style={({ pressed }) => [styles.card, { opacity: pressed ? 0.9 : 1 }]}
    >
      <View style={styles.texts}>
        <Text style={styles.caption}>Twoje saldo</Text>
        {error !== null ? (
          <Text style={styles.error}>Nie udało się pobrać salda – dotknij, aby spróbować</Text>
        ) : balance === null ? (
          <ActivityIndicator color={palette.accent} style={styles.spinner} />
        ) : (
          <Text style={styles.amount}>{formatPln(balance)}</Text>
        )}
      </View>
      <View style={styles.topUp}>
        <Text style={styles.topUpText}>{demoPayments.enabled ? '+ Doładuj' : 'Historia'}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    backgroundColor: palette.night,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
  },
  texts: { flexShrink: 1, gap: 2 },
  caption: { color: palette.onPrimary, fontSize: 14, fontWeight: '600' },
  amount: { color: palette.accent, fontSize: 30, fontWeight: '800' },
  spinner: { alignSelf: 'flex-start', marginVertical: Spacing.sm },
  error: { color: palette.onPrimary, fontSize: 14 },
  topUp: {
    backgroundColor: palette.accent,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  topUpText: { color: palette.onAccent, fontSize: 15, fontWeight: '800' },
});
