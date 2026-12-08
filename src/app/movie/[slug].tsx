import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getMovieDetailForSource } from '@/api/source';
import { Chip } from '@/components/chip';
import { RemoteImage } from '@/components/remote-image';
import { SourceBadge } from '@/components/source-badge';
import { EmptyState, ErrorView, LoadingView } from '@/components/state-views';
import { useSource } from '@/context/source';
import { formatCompactNumber, formatDuration, stripHtml } from '@/lib/format';
import { buildPlayerHref } from '@/lib/player-params';
import { toggleFavorite, useLibrary } from '@/store/library';
import { theme } from '@/theme';
import type {
  AppSource,
  Episode,
  MovieDetailResponse,
  ServerGroup,
} from '@/types/models';

const BACKDROP_GRADIENT = [
  'rgba(12,14,20,0.05)',
  'rgba(12,14,20,0.35)',
  'rgba(12,14,20,0.86)',
  '#0C0E14',
] as const;

function BackButton({ top }: { top: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Quay lại"
      onPress={() => router.back()}
      hitSlop={10}
      style={({ pressed }) => [styles.backButton, { top }, pressed && styles.pressed]}>
      <Text style={styles.backGlyph}>‹</Text>
    </Pressable>
  );
}

export default function MovieDetailScreen() {
  const params = useLocalSearchParams<{ slug?: string; source?: string }>();
  const { slug } = params;
  const { source: contextSource } = useSource();
  const source: AppSource =
    params.source === 'hentaizet' || params.source === 'chophim'
      ? params.source
      : contextSource;
  const hentaizet = source === 'hentaizet';
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const [data, setData] = useState<MovieDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverIndex, setServerIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const { favorites, history } = useLibrary(source);

  const load = useCallback(async () => {
    if (!slug) {
      setError('Không tìm thấy phim.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await getMovieDetailForSource(source, slug);
      setData(response);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải thông tin phim.');
    } finally {
      setLoading(false);
    }
  }, [slug, source]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  const movie = data?.movie;
  const servers = data?.episodes ?? [];

  useEffect(() => {
    if (!data) return;
    const playable = (group: ServerGroup) => group.server_data.some((item) => item.link_m3u8);
    const main = data.episodes.findIndex((group) => group.is_main_source && playable(group));
    const fallback = data.episodes.findIndex(playable);
    setServerIndex(main >= 0 ? main : Math.max(fallback, 0));
  }, [data]);

  const selectedServer = servers[serverIndex];
  const episodes = selectedServer?.server_data ?? [];
  const saved = movie ? favorites.some((item) => item.slug === movie.slug) : false;
  const resume = movie ? history.find((entry) => entry.movie.slug === movie.slug) : undefined;

  const firstPlayable = (() => {
    for (const group of servers) {
      const episode = group.server_data.find((item) => item.link_m3u8);
      if (episode) return { group, episode };
    }
    return null;
  })();

  const primaryPlayable = (() => {
    if (!selectedServer) return firstPlayable;
    const episode = selectedServer.server_data.find((item) => item.link_m3u8);
    return episode ? { group: selectedServer, episode } : firstPlayable;
  })();

  const play = (group: ServerGroup, episode: Episode) => {
    if (!movie) return;
    if (!episode.link_m3u8) {
      Alert.alert('Chưa có luồng phát', 'Tập phim này chưa có link phát. Hãy thử server khác.');
      return;
    }
    const subtitle = episode.subtitles?.[0];
    router.push(
      buildPlayerHref({
        url: episode.link_m3u8,
        movieName: movie.name,
        movieSlug: movie.slug,
        source,
        streamId: episode.stream_id,
        poster: movie.poster_url,
        serverName: group.ui_label || group.server_name,
        episodeName: episode.name,
        episodeSlug: episode.slug,
        subtitleUrl: subtitle?.url,
        subtitleLabel: subtitle?.label,
      })
    );
  };

  const playPrimary = () => {
    if (!primaryPlayable) {
      Alert.alert('Chưa có tập phim', 'Phim này hiện chưa có luồng phát.');
      return;
    }
    play(primaryPlayable.group, primaryPlayable.episode);
  };

  const resumePlayback = () => {
    if (!resume || !movie) return;
    router.push(
      buildPlayerHref({
        url: resume.linkM3u8,
        movieName: movie.name,
        movieSlug: movie.slug,
        source: resume.source ?? source,
        streamId: resume.streamId,
        poster: movie.poster_url,
        serverName: resume.serverName,
        episodeName: resume.episodeName,
        episodeSlug: resume.episodeSlug,
        subtitleUrl: resume.subtitleUrl,
        subtitleLabel: resume.subtitleLabel,
        position: resume.position,
      })
    );
  };

  if (loading && !data) {
    return (
      <View style={styles.screen}>
        <LoadingView label="Đang tải thông tin phim…" />
        <BackButton top={insets.top + 8} />
      </View>
    );
  }

  if (error && !data) {
    return (
      <View style={styles.screen}>
        <ErrorView message={error} onRetry={load} />
        <BackButton top={insets.top + 8} />
      </View>
    );
  }

  if (!movie) {
    return (
      <View style={styles.screen}>
        <EmptyState title="Không tìm thấy phim" message="Phim có thể đã được gỡ hoặc đổi đường dẫn." />
        <BackButton top={insets.top + 8} />
      </View>
    );
  }

  const description = stripHtml(movie.content);
  const backdropHeight = Math.min(width * 0.86, 460);
  const columns = width >= 700 ? 5 : 4;
  const gridWidth = Math.min(width, 900) - theme.spacing.lg * 2;
  const episodeWidth = Math.floor((gridWidth - 10 * (columns - 1)) / columns);

  const meta = hentaizet
    ? [
        movie.year,
        movie.studio?.[0]?.name,
        movie.type === 'series' ? 'Phim bộ' : 'Phim lẻ',
      ]
        .filter(Boolean)
        .join(' • ')
    : [movie.year, movie.time, movie.quality, movie.lang].filter(Boolean).join(' • ');

  const infoRows: [string, string | undefined][] = hentaizet
    ? [
        ['Studio', movie.studio?.map((item) => item.name).join(', ')],
        ['Năm', movie.year ? String(movie.year) : undefined],
        ['Tag', movie.category?.map((item) => item.name).join(', ')],
        ['Lượt xem', formatCompactNumber(movie.view)],
        ['Nguồn', 'Hentaizet · Loadvid'],
      ]
    : [
        ['Đạo diễn', movie.director?.filter(Boolean).join(', ')],
        ['Diễn viên', movie.actor?.slice(0, 8).filter(Boolean).join(', ')],
        ['Quốc gia', movie.country?.map((item) => item.name).join(', ')],
        ['Thể loại', movie.category?.map((item) => item.name).join(', ')],
        [
          'Trạng thái',
          movie.status === 'completed'
            ? 'Hoàn thành'
            : movie.status === 'ongoing'
              ? 'Đang chiếu'
              : movie.status,
        ],
        ['Lượt xem', formatCompactNumber(movie.view)],
      ];

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + theme.spacing.xxxl }}>
        <View style={{ height: backdropHeight }}>
          <RemoteImage
            uri={movie.thumb_url || movie.poster_url}
            fallbackUri={movie.poster_url}
            width={1400}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={250}
            cachePolicy="memory-disk"
            placeholder={<View style={StyleSheet.absoluteFill} />}
          />
          <LinearGradient
            colors={BACKDROP_GRADIENT}
            locations={[0, 0.4, 0.78, 1]}
            style={StyleSheet.absoluteFill}
          />
          <BackButton top={insets.top + 8} />
          <SourceBadge style={[styles.sourceBadge, { top: insets.top + 8 }]} />
        </View>

        <View style={styles.body}>
          <View style={styles.posterRow}>
            <View style={styles.posterWrap}>
              <RemoteImage
                uri={movie.poster_url}
                fallbackUri={movie.thumb_url}
                width={500}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={200}
              />
            </View>
            <View style={styles.headInfo}>
              <Text style={styles.movieName}>{movie.name}</Text>
              {movie.origin_name ? (
                <Text style={styles.originName} numberOfLines={2}>
                  {movie.origin_name}
                </Text>
              ) : null}
              <Text style={styles.meta}>{meta}</Text>

              <View style={styles.ratings}>
                {movie.tmdb?.vote_average ? (
                  <View style={styles.ratingPill}>
                    <Text style={[styles.ratingLabel, styles.ratingLabelTmdb]}>TMDB</Text>
                    <Text style={styles.ratingValue}>{movie.tmdb.vote_average.toFixed(1)}</Text>
                  </View>
                ) : null}
                {movie.imdb?.vote_average ? (
                  <View style={styles.ratingPill}>
                    <Text style={[styles.ratingLabel, styles.ratingLabelImdb]}>IMDb</Text>
                    <Text style={styles.ratingValue}>{movie.imdb.vote_average.toFixed(1)}</Text>
                  </View>
                ) : null}
                {movie.episode_current ? (
                  <View style={styles.episodePill}>
                    <Text style={styles.episodePillText} numberOfLines={1}>
                      {movie.episode_current}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={playPrimary}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
              <Text style={styles.primaryGlyph}>▶</Text>
              <Text style={styles.primaryText}>Phát</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={saved ? 'Bỏ yêu thích' : 'Yêu thích'}
              onPress={() => toggleFavorite(movie)}
              style={({ pressed }) => [
                styles.iconButton,
                saved && styles.iconButtonSaved,
                pressed && styles.pressed,
              ]}>
              <Text style={[styles.iconGlyph, saved && styles.iconGlyphSaved]}>
                {saved ? '♥' : '♡'}
              </Text>
            </Pressable>
          </View>

          {resume ? (
            <Pressable
              accessibilityRole="button"
              onPress={resumePlayback}
              style={({ pressed }) => [styles.resumeButton, pressed && styles.pressed]}>
              <View style={styles.resumeInfo}>
                <Text style={styles.resumeLabel}>Tiếp tục xem</Text>
                <Text style={styles.resumeMeta} numberOfLines={1}>
                  {[resume.serverName, resume.episodeName].filter(Boolean).join(' • ')} •{' '}
                  {formatDuration(resume.position)}
                </Text>
              </View>
              <Text style={styles.resumeGlyph}>▶</Text>
            </Pressable>
          ) : null}

          {description ? (
            <View style={styles.descriptionBlock}>
              <Text style={styles.sectionTitle}>Nội dung</Text>
              <Text style={styles.description} numberOfLines={expanded ? undefined : 4}>
                {description}
              </Text>
              {description.length > 220 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setExpanded((value) => !value)}
                  hitSlop={8}>
                  <Text style={styles.moreText}>{expanded ? 'Thu gọn' : 'Xem thêm'}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {movie.category && movie.category.length > 0 ? (
            <View style={styles.pills}>
              {movie.category.slice(0, 8).map((term) => (
                <View key={term.id} style={styles.pill}>
                  <Text style={styles.pillText}>{term.name}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {servers.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Server</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.serverRow}>
                {servers.map((group, index) => (
                  <Chip
                    key={`${group.server_name}-${index}`}
                    label={group.ui_label || group.server_name}
                    active={index === serverIndex}
                    onPress={() => setServerIndex(index)}
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Tập phim</Text>
              <Text style={styles.sectionCount}>{episodes.length} tập</Text>
            </View>

            {episodes.length > 0 ? (
              <View style={styles.episodeGrid}>
                {episodes.map((episode, index) => (
                  <Pressable
                    key={`${episode.slug}-${index}`}
                    accessibilityRole="button"
                    onPress={() => selectedServer && play(selectedServer, episode)}
                    style={({ pressed }) => [
                      styles.episodeButton,
                      { width: episodeWidth },
                      !episode.link_m3u8 && styles.episodeDisabled,
                      pressed && styles.pressed,
                    ]}>
                    <Text style={styles.episodeText} numberOfLines={1}>
                      {episode.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : (
              <Text style={styles.noEpisodes}>
                {hentaizet
                  ? 'Không tải được danh sách tập từ Hentaizet. Kéo xuống và thử lại sau.'
                  : 'Server này chưa có tập phim. Hãy chọn server khác.'}
              </Text>
            )}
          </View>

          {infoRows.some(([, value]) => Boolean(value)) ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Thông tin</Text>
              <View style={styles.infoTable}>
                {infoRows.map(([label, value]) =>
                  value ? (
                    <View key={label} style={styles.infoRow}>
                      <Text style={styles.infoLabel}>{label}</Text>
                      <Text style={styles.infoValue}>{value}</Text>
                    </View>
                  ) : null
                )}
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  backButton: {
    position: 'absolute',
    left: theme.spacing.lg,
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
    zIndex: 10,
  },
  backGlyph: {
    color: theme.colors.white,
    fontSize: 28,
    lineHeight: 30,
    marginTop: -2,
    marginLeft: -2,
  },
  sourceBadge: {
    position: 'absolute',
    right: theme.spacing.lg,
    zIndex: 10,
  },
  body: {
    paddingHorizontal: theme.spacing.lg,
    marginTop: -theme.spacing.xxxl,
  },
  posterRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
  },
  posterWrap: {
    width: 112,
    height: 168,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  headInfo: {
    flex: 1,
    gap: 6,
    paddingTop: theme.spacing.xxxl - 8,
  },
  movieName: {
    color: theme.colors.text,
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  originName: {
    color: theme.colors.textDim,
    fontSize: 13,
    lineHeight: 18,
  },
  meta: {
    color: theme.colors.textFaint,
    fontSize: 12,
    fontWeight: '600',
  },
  ratings: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  ratingLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  ratingLabelTmdb: {
    color: theme.colors.tmdb,
  },
  ratingLabelImdb: {
    color: theme.colors.imdb,
  },
  ratingValue: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '800',
  },
  episodePill: {
    backgroundColor: theme.colors.brandSoft,
    borderRadius: theme.radius.sm,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  episodePillText: {
    color: theme.colors.text,
    fontSize: 10,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xl,
  },
  primaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.brand,
    borderRadius: theme.radius.md,
    paddingVertical: 13,
  },
  primaryGlyph: {
    color: theme.colors.onBrand,
    fontSize: 12,
  },
  primaryText: {
    color: theme.colors.onBrand,
    fontSize: 15,
    fontWeight: '800',
  },
  iconButton: {
    width: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  iconButtonSaved: {
    backgroundColor: theme.colors.brandSoft,
    borderColor: theme.colors.brand,
  },
  iconGlyph: {
    color: theme.colors.text,
    fontSize: 22,
    lineHeight: 24,
  },
  iconGlyphSaved: {
    color: theme.colors.brand,
  },
  resumeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    marginTop: theme.spacing.sm,
    padding: theme.spacing.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderSoft,
  },
  resumeInfo: {
    flex: 1,
    gap: 2,
  },
  resumeLabel: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  resumeMeta: {
    color: theme.colors.textDim,
    fontSize: 11,
  },
  resumeGlyph: {
    color: theme.colors.brand,
    fontSize: 14,
  },
  descriptionBlock: {
    marginTop: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  sectionTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  description: {
    color: theme.colors.textDim,
    fontSize: 14,
    lineHeight: 21,
  },
  moreText: {
    color: theme.colors.brand,
    fontSize: 13,
    fontWeight: '700',
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.lg,
  },
  pill: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderSoft,
  },
  pillText: {
    color: theme.colors.textDim,
    fontSize: 11,
    fontWeight: '600',
  },
  section: {
    marginTop: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  sectionCount: {
    color: theme.colors.textFaint,
    fontSize: 12,
    fontWeight: '600',
  },
  serverRow: {
    gap: theme.spacing.sm,
    paddingRight: theme.spacing.lg,
  },
  episodeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  episodeButton: {
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    paddingHorizontal: 6,
  },
  episodeDisabled: {
    opacity: 0.4,
  },
  episodeText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  noEpisodes: {
    color: theme.colors.textDim,
    fontSize: 13,
    lineHeight: 19,
  },
  infoTable: {
    gap: theme.spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  infoLabel: {
    width: 84,
    color: theme.colors.textFaint,
    fontSize: 12,
    fontWeight: '600',
  },
  infoValue: {
    flex: 1,
    color: theme.colors.textDim,
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.7,
  },
});
