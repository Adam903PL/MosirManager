import { StyleSheet } from 'react-native';
import { Radius, Spacing } from '@/constants/theme';

export const styles = StyleSheet.create({
  dayButton: {
    borderWidth: 1,
    borderRadius: 9,
    minWidth: 44,
    paddingHorizontal: 6,
    minHeight: 58,
    justifyContent: 'center',
    alignItems: 'center',
  },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendDot: { width: 13, height: 13, borderRadius: 3, borderWidth: 1 },
  screen: {
    flex: 1,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  contentWithDrawer: {
    paddingBottom: 220,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  title: {
    fontSize: 29,
    letterSpacing: -1,
    fontWeight: '800',
  },
  schoolText: {
    fontSize: 14,
  },
  description: {
    fontSize: 15,
    lineHeight: 22,
  },
  factsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: Spacing.md,
    marginTop: Spacing.xs,
    gap: Spacing.lg,
  },
  factBox: {
    flex: 1,
    gap: 2,
  },
  factLabel: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  factValue: {
    fontSize: 17,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  mutedText: {
    fontSize: 14,
    lineHeight: 20,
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
  stepNumber: {
    fontSize: 13,
    fontWeight: '800',
  },
  pathInfo: {
    flex: 1,
  },
  pathDeviceName: {
    fontSize: 15,
    fontWeight: '600',
  },
  pathDeviceMeta: {
    fontSize: 13,
  },
  slotsSection: {
    gap: Spacing.md,
  },
  dayHeader: {
    fontSize: 15,
    fontWeight: '700',
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  slotPill: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    minWidth: 74,
    alignItems: 'center',
  },
  slotText: {
    fontSize: 15,
    fontWeight: '700',
  },
  bookingBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: 1,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  bookingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bookingTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  bookingPrice: {
    fontSize: 20,
    fontWeight: '800',
  },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  controlGroup: {
    gap: Spacing.xs,
  },
  controlLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  hoursRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  hourBtn: {
    minWidth: 44,
    height: 44,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 18,
    fontWeight: '700',
  },
  peopleCount: {
    fontSize: 16,
    fontWeight: '700',
    minWidth: 28,
    textAlign: 'center',
  },
});
