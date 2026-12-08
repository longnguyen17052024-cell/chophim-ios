import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { RemoteImage } from '@/components/remote-image';
import { movieSubtitle } from '@/lib/format';
import { theme } from '@/theme';
import type { Movie } from '@/types/models';

interface MovieCardProps {
  movie: Movie;
  width: number;
  variant?: 'poster' | 'landscape';
  rank?: number;
}

export function MovieCard({ movie, width, variant = 'poster', rank }: MovieCardProps) {
  const landscape = variant === 'landscape';
  const primary = landscape
    ? movie.thumb_url || movie.poster_url
    : movie.poster_url || movie.thumb_url;
  const alternate = landscape ? movie.poster_url : movie.thumb_url;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={movie.name}
      onPress={() =>
        router.push({
          pathname: '/movie/[slug]',
          params: { slug: movie.slug, ...(movie.source ? { source: movie.source } : {}) },
        })
      }
      style={({ pressed }) => [styles.container, { width }, pressed && styles.pressed]}>
      <View style={[styles.imageWrap, landscape ? styles.landscape : styles.poster]}>
        <RemoteImage
          uri={primary}
          fallbackUri={alternate}
          width={landscape ? 700 : 400}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={220}
          cachePolicy="memory-disk"
        />

        {typeof rank === 'number' ? (
          <View style={styles.rankBadge}>
            <Text style={styles.rankText}>{rank}</Text>
          </View>
        ) : null}

        {movie.quality ? (
          <View style={styles.qualityBadge}>
            <Text style={styles.qualityText}>{movie.quality}</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.title} numberOfLines={2}>
        {movie.name}
      </Text>
      <Text style={styles.meta} numberOfLines={1}>
        {movieSubtitle(movie)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 6,
  },
  pressed: {
    opacity: 0.75,
  },
  imageWrap: {
    overflow: 'hidden',
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceAlt,
  },
  poster: {
    aspectRatio: 2 / 3,
  },
  landscape: {
    aspectRatio: 16 / 9,
  },
  rankBadge: {
    position: 'absolute',
    left: 6,
    top: 4,
  },
  rankText: {
    color: theme.colors.white,
    fontSize: 30,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  qualityBadge: {
    position: 'absolute',
    right: 6,
    top: 6,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  qualityText: {
    color: theme.colors.white,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  title: {
    color: theme.colors.text,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
  },
  meta: {
    color: theme.colors.textFaint,
    fontSize: 11,
    lineHeight: 14,
  },
});
