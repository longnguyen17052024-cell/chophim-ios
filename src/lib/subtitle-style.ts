import type { TextStyle } from 'react-native';

import { readStoredValue, writeStoredValue } from '@/store/storage';

export type SubtitleBox = 'none' | 'soft' | 'solid';
export type SubtitlePosition = 'low' | 'mid' | 'high';

export interface SubtitleStyle {
  fontSize: number;
  color: string;
  box: SubtitleBox;
  outline: boolean;
  position: SubtitlePosition;
  bold: boolean;
}

export const SUBTITLE_FONT_SIZES = [14, 17, 21, 26] as const;
export const SUBTITLE_BOXES = ['none', 'soft', 'solid'] as const;
export const SUBTITLE_POSITIONS = ['low', 'mid', 'high'] as const;

export const SUBTITLE_SIZE_LABELS: Record<number, string> = {
  14: 'Nhỏ',
  17: 'Vừa',
  21: 'Lớn',
  26: 'Rất lớn',
};

export const SUBTITLE_BOX_LABELS: Record<SubtitleBox, string> = {
  none: 'Không',
  soft: 'Mờ',
  solid: 'Đậm',
};

export const SUBTITLE_POSITION_LABELS: Record<SubtitlePosition, string> = {
  low: 'Thấp',
  mid: 'Giữa',
  high: 'Cao',
};

export const SUBTITLE_COLORS = [
  { value: '#FFFFFF', label: 'Trắng' },
  { value: '#FACC15', label: 'Vàng' },
  { value: '#75F7A1', label: 'Mint' },
  { value: '#7DD3FC', label: 'Xanh' },
  { value: '#F9A8D4', label: 'Hồng' },
] as const;

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  fontSize: 17,
  color: '#FFFFFF',
  box: 'soft',
  outline: true,
  position: 'low',
  bold: false,
};

const STORAGE_KEY = 'chophim.subtitleStyle.v1';
const MIN_FONT_SIZE = 12;
const MAX_FONT_SIZE = 32;

function clampFontSize(value: unknown): number {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(parsed)) return DEFAULT_SUBTITLE_STYLE.fontSize;
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(parsed)));
}

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function isBox(value: unknown): value is SubtitleBox {
  return value === 'none' || value === 'soft' || value === 'solid';
}

function isPosition(value: unknown): value is SubtitlePosition {
  return value === 'low' || value === 'mid' || value === 'high';
}

export function loadSubtitleStyle(): SubtitleStyle {
  try {
    const raw = readStoredValue(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SUBTITLE_STYLE };

    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SUBTITLE_STYLE };

    return {
      fontSize: clampFontSize(parsed.fontSize),
      color: isHexColor(parsed.color) ? parsed.color : DEFAULT_SUBTITLE_STYLE.color,
      box: isBox(parsed.box) ? parsed.box : DEFAULT_SUBTITLE_STYLE.box,
      outline:
        typeof parsed.outline === 'boolean'
          ? parsed.outline
          : DEFAULT_SUBTITLE_STYLE.outline,
      position: isPosition(parsed.position)
        ? parsed.position
        : DEFAULT_SUBTITLE_STYLE.position,
      bold:
        typeof parsed.bold === 'boolean' ? parsed.bold : DEFAULT_SUBTITLE_STYLE.bold,
    };
  } catch {
    return { ...DEFAULT_SUBTITLE_STYLE };
  }
}

export function saveSubtitleStyle(style: SubtitleStyle): void {
  try {
    writeStoredValue(STORAGE_KEY, JSON.stringify(style));
  } catch {
    // Storage is best-effort: the in-memory style still applies for this session.
  }
}

/**
 * Shared by the real overlay and the settings preview so both always match.
 * React Native Text has no real stroke, so the outline is a high-contrast
 * shadow/halo around the glyphs.
 */
export function subtitleTextStyle(style: SubtitleStyle): TextStyle {
  const lineHeight = Math.round(style.fontSize * 1.35);
  const base: TextStyle = {
    color: style.color,
    fontSize: style.fontSize,
    lineHeight,
    fontWeight: style.bold ? '800' : '600',
    textAlign: 'center',
    textShadowColor: style.outline ? 'rgba(0, 0, 0, 0.95)' : 'transparent',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: style.outline ? 3 : 0,
  };

  if (style.box === 'none') {
    return base;
  }

  return {
    ...base,
    backgroundColor: style.box === 'soft' ? 'rgba(0, 0, 0, 0.62)' : 'rgba(0, 0, 0, 0.8)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    overflow: 'hidden',
  };
}
