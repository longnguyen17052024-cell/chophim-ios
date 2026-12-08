import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { resolveMediaUrl } from '@/api/config';
import { Chip } from '@/components/chip';
import { useAccent } from '@/context/source';
import { theme } from '@/theme';
import type { Episode, ServerGroup } from '@/types/models';

const GRID_GAP = 10;

interface EpisodeListProps {
  groups: ServerGroup[];
  serverIndex: number;
  onServerChange: (index: number) => void;
  activeEpisodeSlug?: string;
  activeUrl?: string;
  onSelect: (group: ServerGroup, episode: Episode, groupIndex: number) => void;
  /** Width of the parent content column, used to fit the episode grid on iPad. */
  contentWidth?: number;
}

/**
 * Server switcher + episode grid used by the player. The same component is
 * rendered inline under the video and inside the fullscreen episode sheet.
 */
export function EpisodeList({
  groups,
  serverIndex,
  onServerChange,
  activeEpisodeSlug,
  activeUrl,
  onSelect,
  contentWidth,
}: EpisodeListProps) {
  const { width } = useWindowDimensions();
  const { accent, accentSoft } = useAccent();
  const resolvedServerIndex = groups[serverIndex] ? serverIndex : 0;
  const server = groups[resolvedServerIndex];
  const episodes = server?.server_data ?? [];
  const gridWidth = Math.max(
    0,
    contentWidth ?? (Math.min(width, 900) - theme.spacing.lg * 2)
  );
  const columns = gridWidth >= 900 ? 8 : gridWidth >= 620 ? 6 : 4;
  const episodeWidth = Math.max(
    56,
    Math.floor((gridWidth - GRID_GAP * (columns - 1)) / columns)
  );

  if (groups.length === 0) {
    return <Text style={styles.empty}>Phim này chưa có tập phim.</Text>;
  }

  return (
    <View style={styles.container}>
      {groups.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.serverRow}>
          {groups.map((group, index) => (
            <Chip
              key={`${group.server_name}-${index}`}
              label={group.ui_label || group.server_name}
              active={index === resolvedServerIndex}
              onPress={() => onServerChange(index)}
            />
          ))}
        </ScrollView>
      ) : null}

      {episodes.length > 0 ? (
        <View style={styles.grid}>
          {episodes.map((episode, index) => {
            const link = resolveMediaUrl(episode.link_m3u8);
            const active = activeUrl
              ? link === activeUrl
              : Boolean(activeEpisodeSlug && episode.slug === activeEpisodeSlug);
            const disabled = !link;

            return (
              <Pressable
                key={`${episode.slug}-${index}`}
                accessibilityRole="button"
                accessibilityLabel={`Tập ${episode.name}`}
                accessibilityState={{ disabled, selected: active }}
                disabled={disabled}
                onPress={() => onSelect(server, episode, resolvedServerIndex)}
                style={({ pressed }) => [
                  styles.episode,
                  { width: episodeWidth },
                  active && { backgroundColor: accentSoft, borderColor: accent },
                  disabled && styles.episodeDisabled,
                  pressed && styles.pressed,
                ]}>
                <Text
                  style={[styles.episodeText, active && { color: accent }]}
                  numberOfLines={1}>
                  {episode.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text style={styles.empty}>Server này chưa có tập phim. Hãy chọn server khác.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: theme.spacing.md,
  },
  serverRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    paddingRight: theme.spacing.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },
  episode: {
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  episodeDisabled: {
    opacity: 0.35,
  },
  episodeText: {
    color: theme.colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  empty: {
    color: theme.colors.textDim,
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.72,
  },
});
