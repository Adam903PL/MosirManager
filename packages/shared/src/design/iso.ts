import { isoColors } from './tokens';

/** Projection and SVG geometry shared by the DOM and native renderers. */
export const isoBasis = [1.05, -0.29, 0.72, 0.65] as const;
export type IsoPoint = readonly [number, number, number];
export type IsoShape = {
  type: 'polygon' | 'path' | 'rect' | 'circle' | 'text';
  points?: string; d?: string; fill?: string; stroke?: string;
  strokeWidth?: string | number; strokeDasharray?: string;
  transform?: string; opacity?: string | number;
  x?: string | number; y?: string | number;
  width?: string | number; height?: string | number; rx?: string | number;
  cx?: string | number; cy?: string | number; r?: string | number;
  textAnchor?: 'middle' | 'start' | 'end'; fontFamily?: string;
  fontWeight?: string | number; fontSize?: string | number; children?: string;
};
export type IsoScene = { viewBox: string; shapes: IsoShape[] };
export type IsoModelKind = 'orlik' | 'hall' | 'pool' | 'entry' | 'battery' | 'school';

export function project([x, y, z]: IsoPoint): readonly [number, number] {
  const [a, b, c, d] = isoBasis;
  return [a * x + c * y, b * x + d * y - z];
}
export function face(points: readonly IsoPoint[], fill: string): IsoShape {
  return { type: 'polygon', points: points.map(p => project(p).join(',')).join(' '), fill };
}
export function box(x: number, y: number, z: number, w: number, l: number, h: number,
  top: string, front: string, side: string): IsoShape[] {
  const X = x + w, Y = y + l, Z = z + h;
  return [face([[X,y,z],[X,Y,z],[X,Y,Z],[X,y,Z]],side),
    face([[x,Y,z],[X,Y,z],[X,Y,Z],[x,Y,Z]],front),
    face([[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]],top)];
}

// Flattened from the approved mockup; transforms retain its exact projection.
const models: Record<IsoModelKind, IsoScene> = {
  "orlik": {
    "viewBox": "0 0 320 110",
    "shapes": [
      {
        "type": "rect",
        "width": "320",
        "height": "110",
        "fill": isoColors.grassLight
      },
      {
        "type": "path",
        "opacity": ".17",
        "stroke": isoColors.base,
        "fill": "none",
        "d": "m-20 62 100-59m-88 82 122-72m118 97 123-72m-112 84 124-72"
      },
      {
        "type": "circle",
        "opacity": ".17",
        "stroke": isoColors.base,
        "fill": "none",
        "cx": "23",
        "cy": "27",
        "r": "14"
      },
      {
        "type": "circle",
        "opacity": ".17",
        "stroke": isoColors.base,
        "fill": "none",
        "cx": "302",
        "cy": "96",
        "r": "21"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.shadow,
        "opacity": ".18",
        "d": "M5 12h154v86H5z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.base,
        "d": "M0 0h150v91H0z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.grass,
        "d": "M0 0h150v85H0z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "stroke": isoColors.grassStripe,
        "strokeWidth": "17",
        "d": "M12 0v85m32-85v85m32-85v85m32-85v85m32-85v85"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": "none",
        "stroke": isoColors.lineLight,
        "strokeWidth": "1.7",
        "d": "M5 5h140v75H5zM75 5v75M5 24h21v36H5m140-36h-21v36h21"
      },
      {
        "type": "circle",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": "none",
        "stroke": isoColors.lineLight,
        "strokeWidth": "1.7",
        "cx": "75",
        "cy": "42",
        "r": "13"
      },
      {
        "type": "path",
        "stroke": isoColors.baseDark,
        "strokeWidth": "2.2",
        "d": "M51 50V26m-5 1 11-3m154-17v-18M112 105V79m-5 1 11-3m150-15V37m-6 2 12-4"
      }
    ]
  },
  "hall": {
    "viewBox": "0 0 320 110",
    "shapes": [
      {
        "type": "rect",
        "width": "320",
        "height": "110",
        "fill": isoColors.sand
      },
      {
        "type": "path",
        "opacity": ".17",
        "stroke": isoColors.base,
        "fill": "none",
        "d": "m-20 62 100-59m-88 82 122-72m118 97 123-72m-112 84 124-72"
      },
      {
        "type": "circle",
        "opacity": ".17",
        "stroke": isoColors.base,
        "fill": "none",
        "cx": "23",
        "cy": "27",
        "r": "14"
      },
      {
        "type": "circle",
        "opacity": ".17",
        "stroke": isoColors.base,
        "fill": "none",
        "cx": "302",
        "cy": "96",
        "r": "21"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.shadow,
        "opacity": ".18",
        "d": "M5 12h154v86H5z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.base,
        "d": "M0 0h150v91H0z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.woodDark,
        "d": "M0 0h150v85H0z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.wood,
        "d": "M4 4h142v77H4z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": "none",
        "stroke": isoColors.sand,
        "strokeWidth": "1.7",
        "d": "M8 8h134v69H8zM75 8v69M8 24h22v36H8m134-36h-22v36h22"
      },
      {
        "type": "circle",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": "none",
        "stroke": isoColors.sand,
        "strokeWidth": "1.7",
        "cx": "75",
        "cy": "42",
        "r": "12"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": "none",
        "stroke": isoColors.sand,
        "strokeWidth": "1.7",
        "d": "M8 13a30 30 0 0 1 0 58m134-58a30 30 0 0 0 0 58"
      }
    ]
  },
  "pool": {
    "viewBox": "0 0 320 110",
    "shapes": [
      {
        "type": "rect",
        "width": "320",
        "height": "110",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "opacity": ".17",
        "stroke": isoColors.base,
        "fill": "none",
        "d": "m-20 62 100-59m-88 82 122-72m118 97 123-72m-112 84 124-72"
      },
      {
        "type": "circle",
        "opacity": ".17",
        "stroke": isoColors.base,
        "fill": "none",
        "cx": "23",
        "cy": "27",
        "r": "14"
      },
      {
        "type": "circle",
        "opacity": ".17",
        "stroke": isoColors.base,
        "fill": "none",
        "cx": "302",
        "cy": "96",
        "r": "21"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.shadow,
        "opacity": ".18",
        "d": "M5 12h154v86H5z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.base,
        "d": "M0 0h150v91H0z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.waterDeep,
        "d": "M0 0h150v85H0z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "fill": isoColors.water,
        "d": "M6 5h138v74H6z"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 50 50)",
        "stroke": isoColors.laneLine,
        "strokeWidth": "2.2",
        "strokeDasharray": "5 3",
        "d": "M8 19h133M8 34h133M8 49h133M8 64h133"
      }
    ]
  },
  "entry": {
    "viewBox": "-4 -46 104 70",
    "shapes": [
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 0 0)",
        "d": "M3 5h68v27H3z",
        "fill": isoColors.shadow,
        "opacity": ".18"
      },
      {
        "type": "polygon",
        "points": "71.4,-19.72 90.84,-2.169999999999998 90.84,-4.169999999999998 71.4,-21.72",
        "fill": isoColors.base
      },
      {
        "type": "polygon",
        "points": "19.439999999999998,17.55 90.84,-2.169999999999998 90.84,-4.169999999999998 19.439999999999998,15.55",
        "fill": isoColors.sage
      },
      {
        "type": "polygon",
        "points": "0,-2 71.4,-21.72 90.84,-4.169999999999998 19.439999999999998,15.55",
        "fill": isoColors.grassLight
      },
      {
        "type": "polygon",
        "points": "66.54,-18.68 78.78,-7.630000000000001 78.78,-24.630000000000003 66.54,-35.68",
        "fill": isoColors.woodDark
      },
      {
        "type": "polygon",
        "points": "53.58,-0.6699999999999999 78.78,-7.630000000000001 78.78,-24.630000000000003 53.58,-17.67",
        "fill": isoColors.wood
      },
      {
        "type": "polygon",
        "points": "41.339999999999996,-28.72 66.54,-35.68 78.78,-24.630000000000003 53.58,-17.67",
        "fill": isoColors.sand
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 59.88 -15.41)",
        "d": "M0 0h8v13H0z",
        "fill": isoColors.base
      },
      {
        "type": "circle",
        "transform": "matrix(1.05 -0.29 0 1 59.88 -15.41)",
        "cx": "6",
        "cy": "7",
        "r": ".9",
        "fill": isoColors.sand
      },
      {
        "type": "polygon",
        "points": "67.2,-37.56 82.32000000000001,-23.909999999999997 82.32000000000001,-25.909999999999997 67.2,-39.56",
        "fill": isoColors.shadow
      },
      {
        "type": "polygon",
        "points": "52.92,-15.79 82.32000000000001,-23.909999999999997 82.32000000000001,-25.909999999999997 52.92,-17.79",
        "fill": isoColors.baseDark
      },
      {
        "type": "polygon",
        "points": "37.800000000000004,-31.439999999999998 67.2,-39.56 82.32000000000001,-25.909999999999997 52.92,-17.79",
        "fill": isoColors.base
      },
      {
        "type": "polygon",
        "points": "18.54,7.3100000000000005 20.7,9.26 20.7,-13.74 18.54,-15.69",
        "fill": isoColors.baseDark
      },
      {
        "type": "polygon",
        "points": "18.599999999999998,9.84 20.7,9.26 20.7,-13.74 18.599999999999998,-13.16",
        "fill": isoColors.base
      },
      {
        "type": "polygon",
        "points": "16.44,-15.11 18.54,-15.69 20.7,-13.74 18.599999999999998,-13.16",
        "fill": isoColors.sage
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 19.98 -11.39)",
        "d": "M0 0h29v19H0zM6 0v19m6-19v19m6-19v19m6-19v19",
        "fill": "none",
        "stroke": isoColors.baseDark,
        "strokeWidth": "1.7"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 19.98 -11.39)",
        "d": "M21 11V8a2 2 0 0 1 4 0v3",
        "fill": "none",
        "stroke": isoColors.baseDark,
        "strokeWidth": "1.7"
      },
      {
        "type": "rect",
        "transform": "matrix(1.05 -0.29 0 1 19.98 -11.39)",
        "x": "20",
        "y": "10",
        "width": "6",
        "height": "6",
        "rx": "1",
        "fill": isoColors.sand,
        "stroke": isoColors.baseDark
      },
      {
        "type": "polygon",
        "points": "51.09,-1.679999999999998 53.25,0.27000000000000135 53.25,-22.729999999999997 51.09,-24.68",
        "fill": isoColors.baseDark
      },
      {
        "type": "polygon",
        "points": "51.15,0.8500000000000014 53.25,0.27000000000000135 53.25,-22.729999999999997 51.15,-22.15",
        "fill": isoColors.base
      },
      {
        "type": "polygon",
        "points": "48.99,-24.099999999999998 51.09,-24.68 53.25,-22.729999999999997 51.15,-22.15",
        "fill": isoColors.sage
      }
    ]
  },
  "battery": {
    "viewBox": "-2 -46 54 62",
    "shapes": [
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 0 0)",
        "d": "M3 4h33v13H3z",
        "fill": isoColors.shadow,
        "opacity": ".18"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 3.5999999999999996 -17.75)",
        "d": "M6 0v-8a9 9 0 0 1 18 0v8",
        "fill": "none",
        "stroke": isoColors.baseDark,
        "strokeWidth": "5"
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 3.5999999999999996 -17.75)",
        "d": "M6 -2v-6a9 9 0 0 1 15-7",
        "fill": "none",
        "stroke": isoColors.sage,
        "strokeWidth": "1.7"
      },
      {
        "type": "polygon",
        "points": "33.6,-9.28 42.24,-1.4799999999999986 42.24,-23.479999999999997 33.6,-31.28",
        "fill": isoColors.baseDark
      },
      {
        "type": "polygon",
        "points": "8.64,7.800000000000001 42.24,-1.4799999999999986 42.24,-23.479999999999997 8.64,-14.2",
        "fill": isoColors.base
      },
      {
        "type": "polygon",
        "points": "0,-22 33.6,-31.28 42.24,-23.479999999999997 8.64,-14.2",
        "fill": isoColors.sage
      },
      {
        "type": "rect",
        "transform": "matrix(1.05 -0.29 0 1 11.790000000000001 -10.07)",
        "width": "25",
        "height": "12",
        "rx": "2",
        "fill": isoColors.shadow
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 11.790000000000001 -10.07)",
        "d": "M2 3h3v6H2z",
        "fill": isoColors.sand
      },
      {
        "type": "text",
        "transform": "matrix(1.05 -0.29 0 1 11.790000000000001 -10.07)",
        "x": "15",
        "y": "9",
        "textAnchor": "middle",
        "fill": isoColors.sand,
        "fontFamily": "system-ui",
        "fontWeight": "700",
        "fontSize": "7.5",
        "children": "18%"
      }
    ]
  },
  "school": {
    "viewBox": "-4 -47 104 72",
    "shapes": [
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0.72 0.65 0 0)",
        "d": "M3 5h68v27H3z",
        "fill": isoColors.shadow,
        "opacity": ".18"
      },
      {
        "type": "polygon",
        "points": "71.4,-19.72 90.84,-2.169999999999998 90.84,-4.169999999999998 71.4,-21.72",
        "fill": isoColors.base
      },
      {
        "type": "polygon",
        "points": "19.439999999999998,17.55 90.84,-2.169999999999998 90.84,-4.169999999999998 19.439999999999998,15.55",
        "fill": isoColors.sage
      },
      {
        "type": "polygon",
        "points": "0,-2 71.4,-21.72 90.84,-4.169999999999998 19.439999999999998,15.55",
        "fill": isoColors.grassLight
      },
      {
        "type": "polygon",
        "points": "65.88,-16.799999999999997 78.84,-5.099999999999998 78.84,-27.099999999999998 65.88,-38.8",
        "fill": isoColors.woodDark
      },
      {
        "type": "polygon",
        "points": "22.14,10.56 78.84,-5.099999999999998 78.84,-27.099999999999998 22.14,-11.44",
        "fill": isoColors.wood
      },
      {
        "type": "polygon",
        "points": "9.18,-23.14 65.88,-38.8 78.84,-27.099999999999998 22.14,-11.44",
        "fill": isoColors.sand
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 -7.4399999999999995)",
        "d": "M3 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 -7.4399999999999995)",
        "d": "M11 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 -7.4399999999999995)",
        "d": "M19 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 -7.4399999999999995)",
        "d": "M27 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 -7.4399999999999995)",
        "d": "M35 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 -7.4399999999999995)",
        "d": "M43 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 1.5600000000000005)",
        "d": "M3 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 1.5600000000000005)",
        "d": "M11 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 1.5600000000000005)",
        "d": "M19 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 1.5600000000000005)",
        "d": "M27 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 1.5600000000000005)",
        "d": "M35 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 22.14 1.5600000000000005)",
        "d": "M43 0h5v5h-5z",
        "fill": isoColors.sky
      },
      {
        "type": "polygon",
        "points": "66.54,-40.68 82.38000000000001,-26.38 82.38000000000001,-28.38 66.54,-42.68",
        "fill": isoColors.shadow
      },
      {
        "type": "polygon",
        "points": "21.48,-9.559999999999999 82.38000000000001,-26.38 82.38000000000001,-28.38 21.48,-11.559999999999999",
        "fill": isoColors.baseDark
      },
      {
        "type": "polygon",
        "points": "5.640000000000001,-25.86 66.54,-42.68 82.38000000000001,-28.38 21.48,-11.559999999999999",
        "fill": isoColors.base
      },
      {
        "type": "polygon",
        "points": "56.34,-3.129999999999999 62.1,2.0700000000000003 62.1,-10.93 56.34,-16.13",
        "fill": isoColors.woodDark
      },
      {
        "type": "polygon",
        "points": "46.35,6.420000000000002 62.1,2.0700000000000003 62.1,-10.93 46.35,-6.579999999999998",
        "fill": isoColors.sand
      },
      {
        "type": "polygon",
        "points": "40.59,-11.779999999999998 56.34,-16.13 62.1,-10.93 46.35,-6.579999999999998",
        "fill": isoColors.sand
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 48.45 -4.16)",
        "d": "M0 0h10v10H0z",
        "fill": isoColors.baseDark
      },
      {
        "type": "path",
        "transform": "matrix(1.05 -0.29 0 1 48.45 -4.16)",
        "d": "M5 0v10",
        "stroke": isoColors.sage
      },
      {
        "type": "polygon",
        "points": "58.11,-15.769999999999998 64.59,-9.919999999999998 64.59,-11.919999999999998 58.11,-17.769999999999996",
        "fill": isoColors.baseDark
      },
      {
        "type": "polygon",
        "points": "46.739999999999995,-4.989999999999998 64.59,-9.919999999999998 64.59,-11.919999999999998 46.739999999999995,-6.989999999999998",
        "fill": isoColors.base
      },
      {
        "type": "polygon",
        "points": "40.26,-12.839999999999998 58.11,-17.769999999999996 64.59,-11.919999999999998 46.739999999999995,-6.989999999999998",
        "fill": isoColors.sage
      }
    ]
  }
};

/** New shape objects on every call so renderers cannot mutate another consumer. */
export function isoModel(kind: IsoModelKind, batteryPercent = 18): IsoScene {
  const model = models[kind];
  const percent = Number.isFinite(batteryPercent) ? Math.min(100, Math.max(0, Math.round(batteryPercent))) : 0;
  return { viewBox: model.viewBox, shapes: model.shapes.map(shape =>
    kind === 'battery' && shape.type === 'text'
      ? { ...shape, children: `${percent}%`, fontSize: 12 }
      : { ...shape }) };
}
export function scene(kind: 'orlik' | 'hall' | 'pool'): IsoScene { return isoModel(kind); }
export function miniature(kind: 'entry' | 'battery' | 'school', batteryPercent = 18): IsoScene {
  return isoModel(kind, batteryPercent);
}
