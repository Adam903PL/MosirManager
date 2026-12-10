import { Platform } from 'react-native';

import { palette, statusColors } from '@mosir/shared';

const light = {
  background: palette.canvas,
  surface: palette.card,
  surfaceMuted: palette.surface,
  border: palette.border,
  text: palette.ink,
  textSecondary: palette.inkMuted,
  textMuted: palette.inkMuted,
  primary: palette.primary,
  primaryText: palette.onPrimary,
  primarySoft: statusColors.free.bg,
  success: statusColors.free.fg,
  successSoft: statusColors.free.bg,
  warning: statusColors.pending.fg,
  warningSoft: statusColors.pending.bg,
  danger: statusColors.alert.fg,
  dangerSoft: statusColors.alert.bg,
  neutralSoft: statusColors.neutral.bg,
};
export const Palette = { light, dark: light } as const;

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
  return Palette.light;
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
