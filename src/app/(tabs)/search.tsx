import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { searchForSource } from '@/api/source';
import { Chip } from '@/components/chip';
import { MovieGrid } from '@/components/movie-grid';
import { SourceBadge } from '@/components/source-badge';
import { EmptyState, ErrorView } from '@/components/state-views';
import { useAccent, useSource } from '@/context/source';
import {
  clearRecentSearches,
  pushRecentSearch,
  useLibrary,
} from '@/store/library';
import { theme } from '@/theme';
import type { Movie } from '@/types/models';

const POPULAR = ['Avatar', 'One Piece', 'Deadpool', 'Conan', 'Dune', 'Squid Game', 'Mai'];
const HENTAIZET_POPULAR = ['Shusaku', 'Otaku', 'Yuri', 'NTR', 'Milf', 'Học đường', 'Classic'];

export default function SearchScreen() {
  const { source } = useSource();
  const { accent } = useAccent();
  const hentaizet = source === 'hentaizet';
  const { recentSearches } = useLibrary();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) {
      setResults([]);
      setSearched(false);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const timer = setTimeout(async () => {
      try {
        const response = await searchForSource(source, trimmed);
        if (cancelled) return;
        setResults(response.items ?? []);
        setSearched(true);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Không thể tìm kiếm.');
        setResults([]);
        setSearched(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [source, trimmed]);

  const chooseSuggestion = (value: string) => {
    setQuery(value);
    pushRecentSearch(value);
  };

  const empty = loading ? (
    <ActivityIndicator color={accent} style={styles.loading} size="large" />
  ) : error ? (
    <ErrorView message={error} />
  ) : searched ? (
    <EmptyState
      title="Không tìm thấy phim"
      message={`Không có kết quả cho “${trimmed}”. Thử từ khoá khác nhé.`}
    />
  ) : null;

  const suggestions = (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.suggestions}
      showsVerticalScrollIndicator={false}>
      {recentSearches.length > 0 ? (
        <View style={styles.group}>
          <View style={styles.groupHeader}>
            <Text style={styles.groupTitle}>Tìm kiếm gần đây</Text>
            <Pressable
              accessibilityRole="button"
              onPress={clearRecentSearches}
              hitSlop={8}
              style={({ pressed }) => pressed && styles.pressed}>
              <Text style={styles.clearText}>Xoá</Text>
            </Pressable>
          </View>
          <View style={styles.chips}>
            {recentSearches.map((item) => (
              <Chip key={item} label={item} onPress={() => chooseSuggestion(item)} />
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.group}>
        <Text style={styles.groupTitle}>Được tìm nhiều</Text>
        <View style={styles.chips}>
          {(hentaizet ? HENTAIZET_POPULAR : POPULAR).map((item) => (
            <Chip key={item} label={item} onPress={() => chooseSuggestion(item)} />
          ))}
        </View>
      </View>

      <View style={styles.tipBox}>
        <Text style={[styles.tipTitle, { color: accent }]}>Mẹo nhỏ</Text>
        <Text style={styles.tipText}>
          {hentaizet
            ? 'Tìm theo tên phim hoặc thể loại. Kết quả 18+ được tách riêng khỏi thư viện Chophim.'
            : 'Bạn có thể tìm theo tên phim, tên gốc hoặc viết tắt. Ví dụ “avt”, “opp”, “dune”.'}
        </Text>
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={[styles.kicker, { color: accent }]}>
            {hentaizet ? 'TÌM KIẾM · 18+' : 'TÌM KIẾM'}
          </Text>
          <SourceBadge />
        </View>
        <Text style={styles.title}>
          {hentaizet ? 'Tìm phim Hentaizet' : 'Bạn muốn xem gì?'}
        </Text>

        <View style={styles.inputWrap}>
          <Text style={styles.searchGlyph}>⌕</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={hentaizet ? 'Tên phim 18+…' : 'Tên phim, tên gốc…'}
            placeholderTextColor={theme.colors.textFaint}
            style={styles.input}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            onSubmitEditing={() => trimmed && pushRecentSearch(trimmed)}
            clearButtonMode="never"
          />
          {query.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Xoá từ khoá"
              hitSlop={10}
              onPress={() => setQuery('')}
              style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}>
              <Text style={styles.clearGlyph}>×</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {trimmed.length === 0 ? (
        suggestions
      ) : (
        <MovieGrid
          movies={results}
          empty={empty}
          footer={<View style={styles.footerSpace} />}
          contentContainerStyle={styles.gridContent}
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
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    height: 48,
  },
  searchGlyph: {
    color: theme.colors.textDim,
    fontSize: 20,
    fontWeight: '700',
    marginTop: -2,
  },
  input: {
    flex: 1,
    color: theme.colors.text,
    fontSize: 16,
    paddingVertical: 0,
  },
  clearButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.border,
  },
  clearGlyph: {
    color: theme.colors.text,
    fontSize: 16,
    lineHeight: 18,
    fontWeight: '700',
  },
  suggestions: {
    padding: theme.spacing.lg,
    gap: theme.spacing.xl,
  },
  group: {
    gap: theme.spacing.md,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  clearText: {
    color: theme.colors.textDim,
    fontSize: 13,
    fontWeight: '600',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
  },
  tipBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.lg,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderSoft,
  },
  tipTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  tipText: {
    color: theme.colors.textDim,
    fontSize: 13,
    lineHeight: 19,
  },
  loading: {
    paddingVertical: 48,
  },
  gridContent: {
    paddingTop: theme.spacing.lg,
  },
  footerSpace: {
    height: theme.spacing.xl,
  },
  pressed: {
    opacity: 0.65,
  },
});
