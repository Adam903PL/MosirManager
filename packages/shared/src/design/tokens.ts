/**
 * Design tokens for the MosirManager UI (web + mobile).
 * Source of truth: docs/design/makieta-ui.html (mockup chosen on 10.12.2026).
 * Colors are hex strings so both Tailwind CSS variables and React Native styles can use them.
 */
export const palette = {
  ink: '#142e2c',
  inkMuted: '#496059',
  canvas: '#f2f1e9',
  surface: '#fcfcf7',
  card: '#ffffff',
  border: '#c9d2c7',
  borderSoft: '#d5dccf',
  night: '#092d2b',
  nightPanel: '#102e36',
  primary: '#15573e',
  primaryStrong: '#124d3b',
  onPrimary: '#ffffff',
  accent: '#d9f36a',
  onAccent: '#153832',
  focus: '#c96500',
} as const;

/** Calendar / reservation status colors: background + readable text on it. */
export const statusColors = {
  free: { bg: '#dcefd7', fg: '#235a32' },
  school: { bg: '#e1e4dc', stripe: '#f3f4ef', fg: '#445148' },
  paid: { bg: '#dce9ff', fg: '#244a78' },
  pending: { bg: '#ffedc1', fg: '#755014' },
  alert: { bg: '#ffded7', fg: '#8f2d2b' },
  neutral: { bg: '#e9ede5', fg: '#465a50' },
} as const;

/** Colors of the isometric facility and device models. */
export const isoColors = {
  grassLight: '#c5df9b',
  grass: '#377b4d',
  grassStripe: '#438956',
  lineLight: '#e0edb6',
  base: '#42705a',
  baseDark: '#315847',
  shadow: '#193e34',
  sage: '#85a779',
  sand: '#efd2a5',
  wood: '#d89e61',
  woodDark: '#aa7149',
  water: '#8bd4d6',
  waterDeep: '#4a9cac',
  sky: '#afd9df',
  laneLine: '#236a85',
} as const;

/** Minimum readable font size in px; the mockup used 9–10 px labels, which are too small. */
export const minFontSize = 12;
