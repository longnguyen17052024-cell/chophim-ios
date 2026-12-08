import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useSource } from '@/context/source';
import { theme } from '@/theme';

/**
 * Small source indicator used in tab headers. It doubles as the in-app switch
 * back to the launch chooser.
 */
export function SourceBadge({ style }: { style?: StyleProp<ViewStyle> }) {
  const { source, showChooser } = useSource();
  const adult = source === 'hentaizet';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        adult ? 'Đang xem Hentaizet. Đổi nguồn phim' : 'Đang xem Chophim. Đổi nguồn phim'
      }
      onPress={showChooser}
      hitSlop={8}
      style={({ pressed }) => [styles.badge, style, pressed && styles.pressed]}>
      <Text style={styles.wordmark}>{adult ? 'HENTAIZET' : 'CHOPHIM'}</Text>
      {adult ? (
        <View style={styles.adultBadge}>
          <Text style={styles.adultText}>18+</Text>
        </View>
      ) : null}
      <Text style={styles.switchText}>Đổi</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: theme.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    backgroundColor: 'rgba(19, 21, 29, 0.82)',
    paddingLeft: 10,
    paddingRight: 6,
    paddingVertical: 5,
  },
  wordmark: {
    color: theme.colors.gold,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  adultBadge: {
    borderRadius: 4,
    borderWidth: 1,
    borderColor: theme.colors.errorBorder,
    backgroundColor: theme.colors.errorSoft,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  adultText: {
    color: theme.colors.error,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  switchText: {
    color: theme.colors.textDim,
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  pressed: {
    opacity: 0.7,
  },
});
