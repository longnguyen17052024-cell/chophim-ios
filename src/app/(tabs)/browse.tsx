import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getFilter, getList } from '@/api/chophim';
import {
  getHentaizetList,
  getHentaizetTags,
  HENTAIZET_CATEGORIES,
} from '@/api/hentaizet';
import { Chip } from '@/components/chip';
import { MovieGrid } from '@/components/movie-grid';
import { SourceBadge } from '@/components/source-badge';
import { EmptyState, ErrorView } from '@/components/state-views';
import { useAccent, useSource } from '@/context/source';
import { theme } from '@/theme';
import type { Movie, Term } from '@/types/models';

interface BrowseFilters {
  list?: string;
  category?: string;
  tag?: string;
  country?: string;
  genres?: string;
  type?: string;
  year?: string;
}

interface Option {
  label: string;
  value?: string;
}

const TYPE_OPTIONS: Option[] = [
  { label: 'Tất cả' },
  { label: 'Phim lẻ', value: 'single' },
  { label: 'Phim bộ', value: 'series' },
  { label: 'TV Shows', value: 'tvshows' },
];

const COUNTRY_OPTIONS: Option[] = [
  { label: 'Tất cả' },
  { label: 'Việt Nam', value: 'viet-nam' },
  { label: 'Hàn Quốc', value: 'han-quoc' },
  { label: 'Trung Quốc', value: 'trung-quoc' },
  { label: 'Âu Mỹ', value: 'au-my' },
  { label: 'Nhật Bản', value: 'nhat-ban' },
  { label: 'Thái Lan', value: 'thai-lan' },
  { label: 'Hồng Kông', value: 'hong-kong' },
  { label: 'Đài Loan', value: 'dai-loan' },
  { label: 'Anh', value: 'anh' },
  { label: 'Pháp', value: 'phap' },
  { label: 'Ấn Độ', value: 'an-do' },
];

const GENRE_OPTIONS: Option[] = [
  { label: 'Tất cả' },
  { label: 'Hành Động', value: 'hanh-dong' },
  { label: 'Kinh Dị', value: 'kinh-di' },
  { label: 'Tình Cảm', value: 'tinh-cam' },
  { label: 'Hài Hước', value: 'hai-huoc' },
  { label: 'Khoa Học', value: 'khoa-hoc' },
  { label: 'Viễn Tưởng', value: 'vien-tuong' },
  { label: 'Hoạt Hình', value: 'hoat-hinh' },
  { label: 'Phiêu Lưu', value: 'phieu-luu' },
  { label: 'Chính Kịch', value: 'chinh-kich' },
  { label: 'Bí Ẩn', value: 'bi-an' },
  { label: 'Tâm Lý', value: 'tam-ly' },
  { label: 'Hình Sự', value: 'hinh-su' },
  { label: 'Gia Đình', value: 'gia-dinh' },
  { label: 'Cổ Trang', value: 'co-trang' },
  { label: 'Thần Thoại', value: 'than-thoai' },
  { label: 'Tài Liệu', value: 'tai-lieu' },
];

const YEAR_OPTIONS: Option[] = [
  { label: 'Tất cả' },
  ...Array.from({ length: 11 }, (_, index) => {
    const year = 2026 - index;
    return { label: String(year), value: String(year) };
  }),
];

const HENTAIZET_CATEGORY_OPTIONS: Option[] = [
  { label: 'Tất cả' },
  ...HENTAIZET_CATEGORIES.map((category) => ({
    label: category.name,
    value: category.id,
  })),
];

function FilterRow({
  label,
  options,
  value,
  onSelect,
}: {
  label: string;
  options: Option[];
  value?: string;
  onSelect: (value?: string) => void;
}) {
  return (
    <View style={styles.filterGroup}>
      <Text style={styles.groupLabel}>{label}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}>
        {options.map((option) => (
          <Chip
            key={option.label}
            label={option.label}
            active={value === option.value}
            onPress={() => onSelect(option.value)}
          />
        ))}
      </ScrollView>
    </View>
  );
}

export default function BrowseScreen() {
  const { source } = useSource();
  const { accent } = useAccent();
  const hentaizet = source === 'hentaizet';
  const params = useLocalSearchParams<{
    title?: string;
    list?: string;
    category?: string;
    tag?: string;
    country?: string;
    genres?: string;
    type?: string;
    year?: string;
  }>();

  const initialFilters: BrowseFilters = {
    list: params.list,
    category: params.category,
    tag: params.tag,
    country: params.country,
    genres: params.genres,
    type: params.type,
    year: params.year,
  };

  const [filters, setFilters] = useState<BrowseFilters>(initialFilters);
  const [heading, setHeading] = useState(params.title ?? 'Khám phá');
  const [hentaiTags, setHentaiTags] = useState<Term[]>([]);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingMoreRef = useRef(false);

  const paramKey = [
    params.title,
    params.list,
    params.category,
    params.tag,
    params.country,
    params.genres,
    params.type,
    params.year,
  ].join('|');

  useEffect(() => {
    setFilters({
      list: params.list,
      category: params.category,
      tag: params.tag,
      country: params.country,
      genres: params.genres,
      type: params.type,
      year: params.year,
    });
    setHeading(params.title ?? 'Khám phá');
  }, [
    paramKey,
    params.title,
    params.list,
    params.category,
    params.tag,
    params.country,
    params.genres,
    params.type,
    params.year,
  ]);

  useEffect(() => {
    if (!hentaizet) return;
    let active = true;
    getHentaizetTags()
      .then((tags) => {
        if (active) setHentaiTags(tags.slice(0, 36));
      })
      .catch(() => {
        // Tags are optional; categories still work if the REST route fails.
      });
    return () => {
      active = false;
    };
  }, [hentaizet]);

  const fetchPage = useCallback(
    (targetPage: number) => {
      if (hentaizet) {
        return getHentaizetList({
          category: filters.category,
          tag: filters.tag,
          page: targetPage,
        });
      }
      if (filters.list) return getList(filters.list, targetPage);
      return getFilter({
        country: filters.country,
        genres: filters.genres,
        type: filters.type,
        year: filters.year,
        page: targetPage,
        limit: 24,
      });
    },
    [filters, hentaizet]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setMovies([]);

    (async () => {
      try {
        const response = await fetchPage(1);
        if (cancelled) return;
        setMovies(response.items);
        setPage(1);
        setTotalPages(response.paginate?.total_page ?? 1);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách phim.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMoreRef.current || page >= totalPages) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const response = await fetchPage(page + 1);
      setMovies((previous) => {
        const seen = new Set(previous.map((movie) => movie.slug));
        return [...previous, ...response.items.filter((movie) => !seen.has(movie.slug))];
      });
      setPage(page + 1);
      setTotalPages(response.paginate?.total_page ?? totalPages);
    } catch {
      // Keep the already-loaded pages; the user can scroll to retry.
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [fetchPage, loading, page, totalPages]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const response = await fetchPage(1);
      setMovies(response.items);
      setPage(1);
      setTotalPages(response.paginate?.total_page ?? 1);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách phim.');
    } finally {
      setRefreshing(false);
    }
  }, [fetchPage]);

  const updateFilter = (
    key: 'category' | 'tag' | 'country' | 'genres' | 'type' | 'year',
    value?: string
  ) => {
    setHeading('Khám phá');
    setFilters((previous) => ({
      ...previous,
      list: undefined,
      [key]: previous[key] === value ? undefined : value,
    }));
  };

  const reset = () => {
    setHeading('Khám phá');
    setFilters({});
  };

  const hasFilters = Boolean(
    filters.list ||
      filters.category ||
      filters.tag ||
      filters.country ||
      filters.genres ||
      filters.type ||
      filters.year
  );

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <View style={styles.titleBlock}>
          <Text style={[styles.kicker, { color: accent }]}>
            {hentaizet ? 'KHÁM PHÁ · 18+' : 'KHÁM PHÁ'}
          </Text>
          <Text style={styles.title}>{heading}</Text>
        </View>
        <View style={styles.headerActions}>
          <SourceBadge />
          {hasFilters ? (
            <Pressable
              accessibilityRole="button"
              onPress={reset}
              style={({ pressed }) => [styles.resetButton, pressed && styles.pressed]}>
              <Text style={styles.resetText}>Đặt lại</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {hentaizet ? (
        <>
          <FilterRow
            label="Danh mục"
            options={HENTAIZET_CATEGORY_OPTIONS}
            value={filters.category}
            onSelect={(value) => updateFilter('category', value)}
          />
          {hentaiTags.length > 0 ? (
            <FilterRow
              label="Tag phổ biến"
              options={[{ label: 'Tất cả' }, ...hentaiTags.map((tag) => ({
                label: tag.name,
                value: tag.id,
              }))]}
              value={filters.tag}
              onSelect={(value) => updateFilter('tag', value)}
            />
          ) : null}
        </>
      ) : (
        <>
          <FilterRow
            label="Loại phim"
            options={TYPE_OPTIONS}
            value={filters.type}
            onSelect={(value) => updateFilter('type', value)}
          />
          <FilterRow
            label="Quốc gia"
            options={COUNTRY_OPTIONS}
            value={filters.country}
            onSelect={(value) => updateFilter('country', value)}
          />
          <FilterRow
            label="Thể loại"
            options={GENRE_OPTIONS}
            value={filters.genres}
            onSelect={(value) => updateFilter('genres', value)}
          />
          <FilterRow
            label="Năm"
            options={YEAR_OPTIONS}
            value={filters.year}
            onSelect={(value) => updateFilter('year', value)}
          />
        </>
      )}
    </View>
  );

  const empty = loading ? (
    <View style={styles.emptyLoading}>
      <ActivityIndicator color={accent} size="large" />
    </View>
  ) : (
    <EmptyState
      title="Không có phim phù hợp"
      message={
        hentaizet
          ? 'Thử bỏ bớt danh mục hoặc tag để xem thêm phim Hentaizet.'
          : 'Thử bỏ bớt bộ lọc để xem thêm phim.'
      }
      actionLabel="Xoá bộ lọc"
      onAction={reset}
    />
  );

  const footer =
    loadingMore ? (
      <ActivityIndicator color={accent} style={styles.footer} />
    ) : movies.length > 0 && page >= totalPages ? (
      <Text style={styles.end}>Đã hết phim</Text>
    ) : (
      <View style={styles.footerSpace} />
    );

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      {error && movies.length === 0 ? (
        <ErrorView message={error} onRetry={refresh} />
      ) : (
        <MovieGrid
          movies={movies}
          header={header}
          empty={empty}
          footer={footer}
          onEndReached={loadMore}
          refreshing={refreshing}
          onRefresh={refresh}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  header: {
    gap: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  titleBlock: {
    gap: 2,
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    flexShrink: 1,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
  },
  title: {
    color: theme.colors.text,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  resetButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  resetText: {
    color: theme.colors.textDim,
    fontSize: 12,
    fontWeight: '600',
  },
  filterGroup: {
    gap: theme.spacing.sm,
  },
  groupLabel: {
    color: theme.colors.textFaint,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    paddingHorizontal: theme.spacing.lg,
  },
  chipRow: {
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.lg,
  },
  pressed: {
    opacity: 0.65,
  },
  emptyLoading: {
    paddingVertical: 56,
    alignItems: 'center',
  },
  footer: {
    paddingVertical: theme.spacing.xl,
  },
  footerSpace: {
    height: theme.spacing.xl,
  },
  end: {
    color: theme.colors.textFaint,
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: theme.spacing.xl,
  },
});
