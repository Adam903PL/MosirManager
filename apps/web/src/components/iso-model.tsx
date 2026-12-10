import { createElement } from 'react';
import { isoModel, type IsoModelKind } from '@mosir/shared';
import { cn } from '@/lib/utils';

/** DOM renderer for the same geometry used by the mobile app. */
export function IsoModel({
  kind,
  className,
  batteryPercent,
  label,
}: {
  kind: IsoModelKind;
  className?: string;
  batteryPercent?: number;
  label?: string;
}) {
  const { viewBox, shapes } = isoModel(kind, batteryPercent);
  return (
    <svg
      viewBox={viewBox}
      className={cn('block h-auto', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {shapes.map(({ type, ...attributes }, index) =>
        createElement(type, { ...attributes, key: index }),
      )}
    </svg>
  );
}
