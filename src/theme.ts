import type { AppSource } from '@/types/models';

// Design tokens lifted from the original Chophim TV APK.
// The TV app uses a deep navy background with an amber/gold accent, not red.
// Source palette: resources.arsc + the Compose palette in the original classes.dex.

export const theme = {
  colors: {
    bg: '#0C0E14',
    bgSoft: '#090B12',
    surface: '#13151D',
    surfaceAlt: '#1A1C29',
    surfaceHigh: '#222538',
    border: '#272A3A',
    borderSoft: '#1A1C29',
    text: '#F8FAFC',
    textDim: '#94A3B8',
    textFaint: '#5E6070',
    brand: '#FACC15',
    brandDark: '#FFCA28',
    brandSoft: 'rgba(250, 204, 21, 0.14)',
    onBrand: '#0C0E14',
    gold: '#FFCA28',
    goldSoft: '#FFF8E1',
    green: '#75F7A1',
    error: '#FFA8A8',
    errorSoft: 'rgba(255, 168, 168, 0.12)',
    errorBorder: 'rgba(255, 168, 168, 0.42)',
    tmdb: '#01B4E4',
    imdb: '#F5C518',
    white: '#FFFFFF',
    black: '#000000',
    overlay: 'rgba(0, 0, 0, 0.55)',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
    xxxl: 48,
  },
  radius: {
    sm: 6,
    md: 10,
    lg: 14,
    xl: 20,
    pill: 999,
  },
} as const;

export type Theme = typeof theme;

// Reusable gradients (expo-linear-gradient expects tuples with at least two stops).
export const heroGradient = [
  'rgba(12, 14, 20, 0.05)',
  'rgba(12, 14, 20, 0.34)',
  'rgba(12, 14, 20, 0.84)',
  '#0C0E14',
] as const;

export const cardGradient = ['transparent', 'rgba(9, 11, 18, 0.78)'] as const;

/**
 * Per-source accent palette. Chophim keeps the original gold. Hentaizet runs
 * in red — the vermilion stop of the site's own gold→red brand gradient — so
 * the whole app shell (tab bar, nav, chips, CTAs) flips when the source does.
 */
export interface AccentTokens {
  /** Primary accent: tab bar, CTAs, active chips, tick marks. */
  accent: string;
  /** Slightly shifted tone for gradients/pressed variants. */
  accentDark: string;
  /** Translucent wash for "selected" fills. */
  accentSoft: string;
  /** Outline tone for accented borders. */
  accentBorder: string;
  /** Text/icon color that sits on `accent` fills. */
  onAccent: string;
}

export const sourceAccents: Record<AppSource, AccentTokens> = {
  chophim: {
    accent: theme.colors.brand,
    accentDark: theme.colors.brandDark,
    accentSoft: theme.colors.brandSoft,
    accentBorder: 'rgba(250, 204, 21, 0.38)',
    onAccent: theme.colors.onBrand,
  },
  hentaizet: {
    accent: '#FF4B2B',
    accentDark: '#FF6A3D',
    accentSoft: 'rgba(255, 75, 43, 0.14)',
    accentBorder: 'rgba(255, 75, 43, 0.42)',
    onAccent: '#0C0E14',
  },
};
