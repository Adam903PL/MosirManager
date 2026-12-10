import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui';
import { Spacing, useAppTheme } from '@/constants/theme';

export default function ReservationsScreen() {
  const theme = useAppTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Card>
        <Text style={[styles.text, { color: theme.textSecondary }]}>
          Lista rezerwacji zostanie dodana w kolejnym kroku.
        </Text>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: Spacing.lg,
  },
  text: {
    fontSize: 15,
  },
});
