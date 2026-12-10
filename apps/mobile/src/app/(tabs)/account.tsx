import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Badge, Button, Card } from '@/components/ui';
import { Spacing, useAppTheme } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { roleLabel } from '@/lib/format';

export default function AccountScreen() {
  const { user, profile, signOut } = useAuth();
  const router = useRouter();
  const theme = useAppTheme();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    await signOut();
    setSigningOut(false);
  };

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
    >
      <Card>
        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>Zalogowane konto</Text>
        <Text style={[styles.name, { color: theme.text }]}>
          {profile?.display_name || user?.email || 'Użytkownik'}
        </Text>
        {user?.email ? (
          <Text style={[styles.email, { color: theme.textSecondary }]}>{user.email}</Text>
        ) : null}
        {profile ? (
          <View style={styles.badgeWrap}>
            <Badge label={roleLabel(profile.role)} tone="primary" />
          </View>
        ) : null}
      </Card>

      <Button title="Saldo" onPress={() => router.push('/wallet')} />

      <Card>
        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>Informacje</Text>
        <Text style={[styles.infoText, { color: theme.textSecondary }]}>
          Rezerwujesz cały obiekt na wyłączność na wybrane godziny. Po opłaceniu rezerwacji
          otrzymasz 6-cyfrowy PIN oraz kod QR, który możesz udostępnić znajomym.
        </Text>
      </Card>

      <Button
        title="Wyloguj się"
        variant="secondary"
        loading={signingOut}
        onPress={() => void handleSignOut()}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  name: {
    fontSize: 22,
    fontWeight: '700',
  },
  email: {
    fontSize: 15,
  },
  badgeWrap: {
    marginTop: Spacing.xs,
  },
  infoText: {
    fontSize: 14,
    lineHeight: 21,
  },
});
