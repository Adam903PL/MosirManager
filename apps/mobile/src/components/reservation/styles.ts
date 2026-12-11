import { StyleSheet } from 'react-native';
import { palette } from '@mosir/shared';
import { Radius, Spacing } from '@/constants/theme';

export const styles = StyleSheet.create({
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
    gap: Spacing.sm,
  },
  optionInfo: {
    flex: 1,
    gap: 2,
  },
  optionHint: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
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
