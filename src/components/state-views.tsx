import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { brandMark } from '@/assets';
import { useAccent } from '@/context/source';
import { theme } from '@/theme';

export function LoadingView({ label }: { label?: string }) {
  const { accent } = useAccent();
  return (
    <View style={styles.center}>
      <ActivityIndicator color={accent} size="large" />
      {label ? <Text style={styles.dim}>{label}</Text> : null}
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { accent, onAccent } = useAccent();
  return (
    <View style={styles.center}>
      <Text style={styles.emoji}>⚠️</Text>
      <Text style={styles.title}>Không tải được dữ liệu</Text>
      <Text style={styles.dim}>{message ?? 'Vui lòng kiểm tra kết nối mạng và thử lại.'}</Text>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={({ pressed }) => [styles.button, { backgroundColor: accent }, pressed && styles.pressed]}>
          <Text style={[styles.buttonText, { color: onAccent }]}>Thử lại</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

interface EmptyStateProps {
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, message, actionLabel, onAction }: EmptyStateProps) {
  const { accent, onAccent } = useAccent();
  return (
    <View style={styles.center}>
      <Image source={brandMark} style={styles.mark} contentFit="contain" />
      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.dim}>{message}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          style={({ pressed }) => [styles.button, { backgroundColor: accent }, pressed && styles.pressed]}>
          <Text style={[styles.buttonText, { color: onAccent }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xxl,
    paddingVertical: theme.spacing.xxxl,
    gap: theme.spacing.md,
  },
  emoji: {
    fontSize: 34,
  },
  mark: {
    width: 84,
    height: 84,
    opacity: 0.9,
  },
  title: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  dim: {
    color: theme.colors.textDim,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  button: {
    marginTop: theme.spacing.sm,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.radius.pill,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.72,
  },
});
