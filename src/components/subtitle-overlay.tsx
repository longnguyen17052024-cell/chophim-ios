import { StyleSheet, Text, View } from 'react-native';

import { subtitleTextStyle, type SubtitleStyle } from '@/lib/subtitle-style';

interface SubtitleOverlayProps {
  text: string | null;
  style: SubtitleStyle;
  /** Anchored to the top of the video container when provided. */
  top?: number;
  /** Anchored above the native controls when `top` is not provided. */
  bottom?: number;
}

/** Renders the currently active external WebVTT cue above the native video controls. */
export function SubtitleOverlay({
  text,
  style,
  top,
  bottom = 96,
}: SubtitleOverlayProps) {
  if (!text) return null;

  const horizontal = style.fontSize >= 24 ? 12 : 20;
  const vertical = top !== undefined ? { top } : { bottom };

  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { left: horizontal, right: horizontal }, vertical]}>
      <Text allowFontScaling={false} style={[styles.text, subtitleTextStyle(style)]}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    alignItems: 'center',
  },
  text: {
    maxWidth: '100%',
  },
});
