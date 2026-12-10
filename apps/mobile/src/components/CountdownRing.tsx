import Svg, { Circle } from 'react-native-svg';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { MonoFont, useAppTheme } from '@/constants/theme';
import { formatCountdownMmSs } from '@/lib/format';

/** No motion interpolation: the server-based countdown remains readable with reduced motion. */
export function CountdownRing({ remainingMs }: { remainingMs: number }) {
  const theme = useAppTheme();
  const circumference = 2 * Math.PI * 53;
  const progress = Math.min(1, Math.max(0, remainingMs / 900_000));
  const color = remainingMs <= 60_000 ? theme.danger : theme.primary;
  return (
    <View
      style={styles.ring}
      accessible
      accessibilityLabel={`Czas na płatność: ${formatCountdownMmSs(remainingMs)}`}
    >
      <Svg
        width={124}
        height={124}
        viewBox="0 0 124 124"
        {...(Platform.OS === 'web'
          ? { 'aria-hidden': true as const }
          : { accessible: false, accessibilityElementsHidden: true })}
      >
        <Circle cx={62} cy={62} r={53} fill="none" stroke={theme.border} strokeWidth={5} />
        <Circle
          cx={62}
          cy={62}
          r={53}
          fill="none"
          stroke={color}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - progress)}
          transform="rotate(-90 62 62)"
        />
      </Svg>
      <Text style={[styles.value, { color, fontFamily: MonoFont }]}>
        {formatCountdownMmSs(remainingMs)}
      </Text>
    </View>
  );
}
const styles = StyleSheet.create({
  ring: {
    width: 124,
    height: 124,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: { position: 'absolute', fontSize: 24, fontWeight: '800' },
});
