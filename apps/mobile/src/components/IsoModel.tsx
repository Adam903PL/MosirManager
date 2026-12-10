import { memo } from 'react';
import { Platform } from 'react-native';
import Svg, { Circle, Path, Polygon, Rect, Text } from 'react-native-svg';
import { isoModel, type IsoModelKind } from '@mosir/shared';

/** Decorative models: the adjacent facility/device labels carry their meaning. */
export const IsoModel = memo(function IsoModel({
  kind,
  height = 140,
  width = '100%',
  batteryPercent = 18,
}: {
  kind: IsoModelKind;
  height?: number;
  width?: number | `${number}%`;
  batteryPercent?: number;
}) {
  const { viewBox, shapes } = isoModel(kind, batteryPercent);
  return (
    <Svg
      viewBox={viewBox}
      width={width}
      height={height}
      {...(Platform.OS === 'web'
        ? { 'aria-hidden': true as const }
        : {
            accessible: false,
            accessibilityElementsHidden: true,
            importantForAccessibility: 'no-hide-descendants' as const,
          })}
    >
      {shapes.map(({ type, children, ...attrs }, index) => {
        switch (type) {
          case 'polygon':
            return <Polygon key={index} {...attrs} />;
          case 'path':
            return <Path key={index} {...attrs} />;
          case 'rect':
            return <Rect key={index} {...attrs} />;
          case 'circle':
            return <Circle key={index} {...attrs} />;
          case 'text':
            return (
              <Text key={index} {...attrs}>
                {children}
              </Text>
            );
        }
      })}
    </Svg>
  );
});
