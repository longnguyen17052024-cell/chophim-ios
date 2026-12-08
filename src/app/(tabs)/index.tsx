import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getHomeForSource } from '@/api/source';
import { brandLogo, hentaizetLogo } from '@/assets';
import { Chip } from '@/components/chip';
import { HeroCarousel } from '@/components/hero-carousel';
import { MovieRail } from '@/components/movie-rail';
import { SourceBadge } from '@/components/source-badge';
import { ErrorView, LoadingView } from '@/components/state-views';
import { useAccent, useSource } from '@/context/source';
import { theme } from '@/theme';
import type { HomeResponse } from '@/types/models';

type BrowseTarget = {
  title: string;
  list?: string;
  category?: string;
  tag?: string;
  country?: string;
  genres?: string;
  type?: string;
};

const SECTION_TARGETS: Record<string, BrowseTarget> = {
  latest: { title: 'Phim mới cập nhật' },
  korean: { title: 'Phim Hàn Quốc', country: 'han-quoc' },
  chinese: { title: 'Phim Trung Quốc', country: 'trung-quoc' },
  'us-uk': { title: 'Phim Âu Mỹ', country: 'au-my' },
  'top10-series': { title: 'Top phim bộ', type: 'series' },
  series: { title: 'Phim bộ mới', list: 'phim-bo' },
  cinema: { title: 'Phim chiếu rạp', list: 'phim-chieu-rap' },
  'hentaizet-series': { title: 'Phim bộ Hentaizet', category: '2' },
  'hentaizet-single': { title: 'Phim lẻ Hentaizet', category: '3' },
  'hentaizet-classic': { title: 'Hentaizet kinh điển', category: '158' },
};

const QUICK_LINKS: BrowseTarget[] = [
  { title: 'Phim lẻ', list: 'phim-le' },
  { title: 'Phim bộ', list: 'phim-bo' },
  { title: 'Chiếu rạp', list: 'phim-chieu-rap' },
  { title: 'Hoạt hình', genres: 'hoat-hinh' },
  { title: 'Hàn Quốc', country: 'han-quoc' },
  { title: 'Âu Mỹ', country: 'au-my' },
];

const HENTAIZET_QUICK_LINKS: BrowseTarget[] = [
  { title: 'Thịnh hành', category: '1' },
  { title: 'Phim bộ', category: '2' },
  { title: 'Phim lẻ', category: '3' },
  { title: 'Preview', category: '27' },
  { title: 'Classic', category: '158' },
];

function openBrowse(target: BrowseTarget) {
  const params: Record<string, string> = { title: target.title };
  if (target.list) params.list = target.list;
  if (target.category) params.category = target.category;
  if (target.tag) params.tag = target.tag;
  if (target.country) params.country = target.country;
  if (target.genres) params.genres = target.genres;
  if (target.type) params.type = target.type;
  router.navigate({ pathname: '/browse', params });
}

export default function HomeScreen() {
  const { source } = useSource();
  const { accent } = useAccent();
  const hentaizet = source === 'hentaizet';
  const [data, setData] = useState<HomeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const response = await getHomeForSource(source);
        setData(response);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : hentaizet
              ? 'Không thể tải Hentaizet.'
              : 'Không thể tải trang chủ.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [hentaizet, source]
  );

  useEffect(() => {
    load();
  }, [load]);

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <View style={styles.topBar}>
        <View style={styles.brandRow}>
          {hentaizet ? (
            <View style={styles.hentaiBrand}>
              <Image
                source={hentaizetLogo}
                style={styles.hentaiLogoTile}
                contentFit="contain"
                accessibilityLabel="Hentaizet"
              />
              <Text style={[styles.hentaiWordmark, { color: accent }]}>HENTAIZET</Text>
              <View style={styles.adultBadge}>
                <Text style={styles.adultText}>18+</Text>
              </View>
            </View>
          ) : (
            <Image
              source={brandLogo}
              style={styles.brandLogo}
              contentFit="contain"
              accessibilityLabel="Chophim"
            />
          )}
        </View>
        <View style={styles.topActions}>
          <SourceBadge />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tìm kiếm"
            hitSlop={10}
            onPress={() => router.navigate('/search')}
            style={({ pressed }) => [styles.searchButton, pressed && styles.pressed]}>
            <Text style={styles.searchGlyph}>⌕</Text>
          </Pressable>
        </View>
      </View>

      {loading && !data ? (
        <LoadingView label={hentaizet ? 'Đang tải Hentaizet…' : 'Đang tải phim…'} />
      ) : error && !data ? (
        <ErrorView message={error} onRetry={() => load()} />
      ) : data ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load('refresh')}
              tintColor={accent}
            />
          }>
          <HeroCarousel movies={data.hero} />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickLinks}>
            {(hentaizet ? HENTAIZET_QUICK_LINKS : QUICK_LINKS).map((target) => (
              <Chip key={target.title} label={target.title} onPress={() => openBrowse(target)} />
            ))}
          </ScrollView>

          {data.sections.map((section) => (
            <MovieRail
              key={section.id}
              title={section.title}
              movies={section.movies}
              layout={section.layout}
              onSeeAll={() => openBrowse(SECTION_TARGETS[section.id] ?? { title: section.title })}
            />
          ))}
        </ScrollView>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.xs,
    paddingBottom: theme.spacing.sm,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandLogo: {
    width: 112,
    height: 36,
  },
  hentaiBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  hentaiLogoTile: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 75, 43, 0.45)',
    overflow: 'hidden',
  },
  hentaiWordmark: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 2,
  },
  adultBadge: {
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.errorBorder,
    backgroundColor: theme.colors.errorSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  adultText: {
    color: theme.colors.error,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  searchButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceAlt,
  },
  searchGlyph: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '700',
    marginTop: -2,
  },
  content: {
    paddingBottom: theme.spacing.xxl,
  },
  quickLinks: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  pressed: {
    opacity: 0.65,
  },
});
