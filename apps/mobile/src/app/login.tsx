import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { palette } from '@mosir/shared';
import { IsoModel } from '@/components/IsoModel';
import { Banner, Button, Card } from '@/components/ui';
import { Radius, Spacing, useAppTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

const DEMO_ACCOUNTS = [
  { label: 'Jan (mieszkaniec)', email: 'jan@demo.pl' },
  { label: 'Ola (mieszkanka)', email: 'ola@demo.pl' },
  { label: 'Klub Siatkarski', email: 'klub.siatka@demo.pl' },
] as const;

export default function LoginScreen() {
  const { signIn } = useAuth();
  const theme = useAppTheme();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (loginEmail = email, loginPassword = password) => {
    setError(null);
    setSubmitting(true);
    const err = await signIn(loginEmail, loginPassword);
    setSubmitting(false);
    if (err) {
      setError(err);
    }
  };

  const handleQuickDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('demo1234');
    void handleLogin(demoEmail, 'demo1234');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.header, { backgroundColor: palette.night }]}>
            <Text style={[styles.brandTag, { color: palette.accent }]}>MOSiR / Lublin</Text>
            <Text style={[styles.brandName, { color: palette.onPrimary }]}>MosirManager</Text>
            <Text style={[styles.title, { color: palette.onPrimary }]}>
              Sport po <Text style={{ color: palette.accent }}>dzwonku.</Text>
            </Text>
            <IsoModel kind="orlik" height={135} />
            <Text style={[styles.subtitle, { color: palette.onPrimary }]}>
              Rezerwuj szkolne Orliki, sale gimnastyczne i basen po lekcjach. Wejście kodem bez
              recepcji.
            </Text>
          </View>

          <Card>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Logowanie</Text>

            {error ? <Banner message={error} tone="danger" /> : null}

            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Adres e-mail</Text>
              <TextInput
                accessibilityLabel="Adres e-mail"
                value={email}
                onChangeText={setEmail}
                placeholder="jan@demo.pl"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surfaceMuted,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Hasło</Text>
              <TextInput
                accessibilityLabel="Hasło"
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                textContentType="password"
                onSubmitEditing={() => void handleLogin()}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.surfaceMuted,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
            </View>

            <Button
              title="Zaloguj się"
              loading={submitting}
              onPress={() => void handleLogin()}
              style={styles.submitBtn}
            />
          </Card>

          <Card>
            <Text style={[styles.demoTitle, { color: theme.text }]}>Szybkie konta demo</Text>
            <Text style={[styles.demoHint, { color: theme.textSecondary }]}>
              Hasło do wszystkich kont testowych: demo1234
            </Text>
            <View style={styles.demoList}>
              {DEMO_ACCOUNTS.map((acc) => (
                <Pressable
                  key={acc.email}
                  accessibilityRole="button"
                  accessibilityLabel={`Zaloguj jako ${acc.label}, konto demo`}
                  disabled={submitting}
                  onPress={() => handleQuickDemo(acc.email)}
                  style={({ pressed }) => [
                    styles.demoChip,
                    {
                      backgroundColor: theme.surfaceMuted,
                      borderColor: theme.border,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.demoChipName, { color: theme.text }]}>{acc.label}</Text>
                  <Text style={[styles.demoChipEmail, { color: theme.primary }]}>{acc.email}</Text>
                </Pressable>
              ))}
            </View>
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  brandName: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  safe: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    justifyContent: 'center',
    flexGrow: 1,
  },
  header: {
    gap: Spacing.xs,
    padding: Spacing.lg,
    borderRadius: 18,
    overflow: 'hidden',
  },
  brandTag: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 38,
    letterSpacing: -1.6,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: Spacing.xs,
  },
  field: {
    gap: Spacing.xs,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    minHeight: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    fontSize: 16,
  },
  submitBtn: {
    marginTop: Spacing.xs,
  },
  demoTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  demoHint: {
    fontSize: 13,
  },
  demoList: {
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  demoChip: {
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    minHeight: 48,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  demoChipName: {
    fontSize: 14,
    fontWeight: '600',
  },
  demoChipEmail: {
    fontSize: 13,
    fontWeight: '600',
  },
});
