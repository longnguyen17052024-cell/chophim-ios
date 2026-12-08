import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { RemoteImage } from '@/components/remote-image';
import { useAccent } from '@/context/source';
import { movieMeta } from '@/lib/format';
import { toggleFavorite, useLibrary } from '@/store/library';
import { heroGradient, theme } from '@/theme';
import type { Movie } from '@/types/models';

export function HeroCarousel({ movies }: { movies: Movie[] }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const { favorites } = useLibrary();
  const { accent, onAccent } = useAccent();
  const listRef = useRef<FlatList<Movie>>(null);

  const height = Math.min(Math.max(width * 1.05, 440), 620);
  const items = movies.slice(0, 8);

  if (items.length === 0) return null;

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndex(Math.round(event.nativeEvent.contentOffset.x / width));
  };

  const openMovie = (movie: Movie) =>
    router.push({
      pathname: '/movie/[slug]',
      params: { slug: movie.slug, ...(movie.source ? { source: movie.source } : {}) },
    });

  return (
    <View style={{ height }}>
      <FlatList
        ref={listRef}
        key={width}
        horizontal
        pagingEnabled
        data={items}
        keyExtractor={(item) => item.slug}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onMomentumEnd}
        getItemLayout={(_, itemIndex) => ({
          length: width,
          offset: width * itemIndex,
          index: itemIndex,
        })}
        renderItem={({ item }) => {
          const saved = favorites.some(
            (movie) =>
              movie.slug === item.slug &&
              (movie.source ?? 'chophim') === (item.source ?? 'chophim')
          );

          return (
            <View style={{ width, height }}>
              <RemoteImage
                uri={item.thumb_url || item.poster_url}
                fallbackUri={item.poster_url}
                width={1400}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={300}
                cachePolicy="memory-disk"
                placeholder={<View style={StyleSheet.absoluteFill} />}
              />

              <LinearGradient colors={heroGradient} locations={[0, 0.42, 0.76, 1]} style={StyleSheet.absoluteFill} />

              <View style={styles.content}>
                <RemoteImage
                  uri={item.logo_url}
                  width={800}
                  style={styles.logo}
                  contentFit="contain"
                  contentPosition="left"
                  placeholder={
                    <Text style={styles.fallbackTitle} numberOfLines={2}>
                      {item.name}
                    </Text>
                  }
                />

                <Text style={styles.meta} numberOfLines={1}>
                  {movieMeta(item)}
                  {item.episode_current ? ` • ${item.episode_current}` : ''}
                </Text>

                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Xem ${item.name}`}
                    onPress={() => openMovie(item)}
                    style={({ pressed }) => [
                      styles.playButton,
                      { backgroundColor: accent },
                      pressed && styles.pressed,
                    ]}>
                    <Text style={[styles.playGlyph, { color: onAccent }]}>▶</Text>
                    <Text style={[styles.playText, { color: onAccent }]}>Phát</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={saved ? 'Bỏ lưu phim' : 'Lưu phim'}
                    onPress={() => toggleFavorite(item)}
                    style={({ pressed }) => [styles.saveButton, pressed && styles.pressed]}>
                    <Text style={styles.saveText}>{saved ? '✓ Đã lưu' : '+ Yêu thích'}</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          );
        }}
      />

      {items.length > 1 ? (
        <View style={styles.dots} pointerEvents="none">
          {items.map((movie, dotIndex) => (
            <View
              key={movie.slug}
              style={[styles.dot, dotIndex === index && [styles.dotActive, { backgroundColor: accent }]]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    position: 'absolute',
    left: theme.spacing.lg,
    right: theme.spacing.lg,
    bottom: 42,
    gap: 10,
  },
  logo: {
    width: 250,
    maxWidth: '82%',
    height: 68,
    alignSelf: 'flex-start',
  },
  fallbackTitle: {
    color: theme.colors.white,
    fontSize: 32,
    lineHeight: 36,
    fontWeight: '900',
    letterSpacing: -0.5,
    maxWidth: '90%',
  },
  meta: {
    color: theme.colors.textDim,
    fontSize: 13,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  playButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 22,
    paddingVertical: 11,
  },
  playGlyph: {
    fontSize: 13,
  },
  playText: {
    fontSize: 15,
    fontWeight: '800',
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.sm,
    paddingHorizontal: 18,
    paddingVertical: 11,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  saveText: {
    color: theme.colors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  dots: {
    position: 'absolute',
    bottom: 14,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.32)',
  },
  dotActive: {
    width: 18,
  },
  pressed: {
    opacity: 0.75,
  },
});
