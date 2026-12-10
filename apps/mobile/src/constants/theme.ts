import { Platform, useColorScheme } from 'react-native';

export const Palette = {
  light: {
    background: '#F4F7FA',
    surface: '#FFFFFF',
    surfaceMuted: '#EAF0F6',
    border: '#D8E2EC',
    text: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    primary: '#0369A1',
    primaryText: '#FFFFFF',
    primarySoft: '#E0F2FE',
    success: '#15803D',
    successSoft: '#DCFCE7',
    warning: '#B45309',
    warningSoft: '#FEF3C7',
    danger: '#B91C1C',
    dangerSoft: '#FEE2E2',
    neutralSoft: '#E2E8F0',
  },
  dark: {
    background: '#0B1220',
    surface: '#111C2E',
    surfaceMuted: '#1A2740',
    border: '#253552',
    text: '#F8FAFC',
    textSecondary: '#CBD5E1',
    textMuted: '#94A3B8',
    primary: '#38BDF8',
    primaryText: '#082F49',
    primarySoft: '#0C4A6E',
    success: '#4ADE80',
    successSoft: '#14532D',
    warning: '#FBBF24',
    warningSoft: '#451A03',
    danger: '#F87171',
    dangerSoft: '#450A0A',
    neutralSoft: '#1E293B',
  },
} as const;

export type AppTheme = {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryText: string;
  primarySoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  neutralSoft: string;
};

export function useAppTheme(): AppTheme {
  const scheme = useColorScheme();
  return scheme === 'dark' ? Palette.dark : Palette.light;
}

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;

export const MonoFont = Platform.select({
  ios: 'ui-monospace',
  android: 'monospace',
  default: 'monospace',
});
