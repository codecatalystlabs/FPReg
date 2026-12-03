/**
 * FP Register theme "Bright", the same one the web app uses
 * (web/static/css/theme.css): Public Sans throughout, Facebook blue (#0866FF)
 * for actions and the current place, a cool grey canvas, white cards lifted by
 * one soft shadow, round icons and pill chips. No colour on navigation bars.
 *
 * Screens and components read these tokens; they never hard-code a colour,
 * a font or a size.
 */

/** Files loaded with expo-font in App.tsx. One family name per weight: never pair these with fontWeight. */
export const fontAssets = {
  'PublicSans-Regular': require('../../assets/fonts/PublicSans-Regular.ttf'),
  'PublicSans-Medium': require('../../assets/fonts/PublicSans-Medium.ttf'),
  'PublicSans-SemiBold': require('../../assets/fonts/PublicSans-SemiBold.ttf'),
  'PublicSans-Bold': require('../../assets/fonts/PublicSans-Bold.ttf'),
};

export const fonts = {
  regular: 'PublicSans-Regular',
  medium: 'PublicSans-Medium',
  semibold: 'PublicSans-SemiBold',
  bold: 'PublicSans-Bold',
} as const;

export const colors = {
  // Blue: #0866FF is the lightest step that holds white text at AA (4.8:1)
  primary: '#0866ff',
  primaryPressed: '#0556db',
  primaryDark: '#0645b0',
  primaryLight: '#ebf3ff',
  primaryLightPressed: '#dbe9ff',
  /** Blue for text and icons on white or on primaryLight (5.9:1 on white) */
  primaryText: '#0556db',

  // Canvas and surfaces
  bg: '#f0f2f5',
  surface: '#ffffff',
  card: '#ffffff',
  surfaceSubtle: '#f7f8fa',
  /** Grey fill for secondary buttons, icon discs and segmented tracks */
  fill: '#e4e6eb',
  fillPressed: '#dadde1',
  border: '#dadde1',
  borderStrong: '#ced0d4',
  divider: '#ebedf0',
  scrim: 'rgba(28,30,33,0.55)',

  // Text
  text: '#1c1e21',
  textStrong: '#3a3d42',
  textSecondary: '#4e5157',
  textMuted: '#65676b',
  textDisabled: '#7f8287',
  textInverse: '#ffffff',

  // Form controls
  inputBg: '#ffffff',
  inputBorder: '#7f8287',
  inputFocus: '#0866ff',
  inputDisabledBg: '#e4e6eb',

  // Status
  success: '#1b7f45',
  successLight: '#e3f4e9',
  successLightPressed: '#d0ebda',
  successText: '#166b3a',
  warning: '#e9a20b',
  warningLight: '#fdf1d3',
  warningLightPressed: '#fae5b3',
  warningText: '#7a4e00',
  danger: '#c81e3a',
  dangerLight: '#fde8ec',
  dangerLightPressed: '#fbd5dc',
  dangerText: '#a3152d',

  // The dashboard's Today card, the one place blue fills a surface
  todayRevisit: '#ffd166',

  // Calendar heat: one blue, light to dark, for "more entries that day". Each step is paired
  // with the ink that reads on it (all 4.8:1 or better).
  heat0: '#f7f8fa',
  heat1: '#dbe9ff',
  heat2: '#9cc2ff',
  heat3: '#0866ff',
  heat4: '#0645b0',
  heatInkDark: '#0a2a66',

  // Skeleton loader: the web app's --skeleton and --skeleton-shine (theme.css, "Bright")
  skeleton: '#e4e6eb',
  skeletonShine: '#f7f8fa',
  /** The same loader on the blue Today card */
  skeletonOnPrimary: 'rgba(255,255,255,0.2)',
  skeletonOnPrimaryShine: 'rgba(255,255,255,0.46)',

  // Sign-in screen: the colour under the photograph, the scrim over it, and text on the scrim
  signInBase: '#0a2a66',
  signInScrim: 'rgba(6,30,78,0.8)',
  onScrim: 'rgba(255,255,255,0.94)',
} as const;

/** 4pt grid */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  sm: 6,
  md: 8,
  lg: 12,
  sheet: 20,
  /** The floating tab bar */
  bar: 24,
  full: 9999,
} as const;

/** Sizes shared by controls. Every touch target reaches 48. */
export const sizes = {
  control: 48,
  controlSm: 40,
  controlLg: 52,
  iconDisc: 32,
  /** Forms and lists stop growing here on tablets instead of stretching */
  contentMax: 640,
} as const;

export const typography = {
  /** The Today count */
  display: { fontFamily: fonts.bold, fontSize: 56, lineHeight: 60, letterSpacing: -1.5 },
  h1: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  h2: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  /** Card and section titles */
  h3: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 24, letterSpacing: -0.2 },
  h4: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22 },
  bodyLarge: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22 },
  bodySmall: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  bodySmallMedium: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16 },
  /** Field labels */
  label: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  button: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  buttonLarge: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22 },
} as const;

/** Digits that line up in columns: client numbers, counts, dates. */
export const numeric = { fontVariant: ['tabular-nums' as const] };

/** One elevation per layer. Declared as shadows only, never border plus shadow. */
export const shadows = {
  card: { boxShadow: '0 1px 2px rgba(0,0,0,0.1)' },
  floating: { boxShadow: '0 2px 12px rgba(0,0,0,0.16)' },
  /** The tab bar's bead: a little of its own blue falls onto the bar below it */
  bead: { boxShadow: '0 3px 8px rgba(8,102,255,0.32)' },
  overlay: { boxShadow: '0 12px 28px rgba(0,0,0,0.14), 0 2px 4px rgba(0,0,0,0.08)' },
  today: { boxShadow: '0 1px 2px rgba(8,102,255,0.3), 0 8px 24px rgba(8,102,255,0.22)' },
  /** The seal's white disc on the sign-in photograph */
  mark: { boxShadow: '0 2px 4px rgba(0,0,0,0.2), 0 8px 20px rgba(0,0,0,0.24)' },
} as const;

/** Keeps scroll content readable on tablets: full width on phones, centred column beyond. */
export const contentColumn = {
  width: '100%' as const,
  maxWidth: sizes.contentMax,
  alignSelf: 'center' as const,
};

export * from './motion';
