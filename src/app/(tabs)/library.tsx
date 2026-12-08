import { router } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { MovieGrid } from '@/components/movie-grid';
import { RemoteImage } from '@/components/remote-image';
import { SourceBadge } from '@/components/source-badge';
import { EmptyState } from '@/components/state-views';
import { useAccent, useSource } from '@/context/source';
import { formatDuration } from '@/lib/format';
import { buildPlayerHref } from '@/lib/player-params';
import {
  clearHistory,
  removeHistory,
  useLibrary,
  type HistoryEntry,
} from '@/store/library';
import { theme } from '@/theme';
import type { AppSource } from '@/types/models';

type Tab = 'favorites' | 'history';

function HistoryRow({ entry, source }: { entry: HistoryEntry; source: AppSource }) {
  const { accent } = useAccent();
  const progress =
    entry.duration > 0 ? Math.min(Math.max(entry.position / entry.duration, 0), 1) : 0;
  const resumePosition = progress > 0.95 ? 0 : entry.position;

  return (
    <View style={styles.historyRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Xem tiếp ${entry.movie.name}`}
        onPress={() =>
          router.push(
            buildPlayerHref({
              url: entry.linkM3u8,
              movieName: entry.movie.name,
              movieSlug: entry.movie.slug,
              source: entry.source ?? entry.movie.source ?? source,
              streamId: entry.streamId,
              poster: entry.movie.poster_url,
              serverName: entry.serverName,
              episodeName: entry.episodeName,
              episodeSlug: entry.episodeSlug,
              subtitleUrl: entry.subtitleUrl,
              subtitleLabel: entry.subtitleLabel,
              position: resumePosition,
            })
          )
        }
        style={({ pressed }) => [styles.historyMain, pressed && styles.pressed]}>
        <View style={styles.thumbWrap}>
          <RemoteImage
            uri={entry.movie.thumb_url || entry.movie.poster_url}
            fallbackUri={entry.movie.poster_url}
            width={500}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={180}
          />
          <View style={styles.playBadge}>
            <Text style={styles.playGlyph}>▶</Text>
          </View>
        </View>

        <View style={styles.historyInfo}>
          <Text style={styles.historyTitle} numberOfLines={1}>
            {entry.movie.name}
          </Text>
          <Text style={styles.historyEpisode} numberOfLines={1}>
            {[entry.serverName, entry.episodeName].filter(Boolean).join(' • ')}
          </Text>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(progress * 100)}%`, backgroundColor: accent },
              ]}
            />
          </View>
          <Text style={styles.historyTime}>
            {progress > 0
              ? `${formatDuration(entry.position)} / ${formatDuration(entry.duration)}`
              : 'Bắt đầu xem'}
          </Text>
        </View>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Xoá ${entry.movie.name} khỏi lịch sử`}
        hitSlop={10}
        onPress={() => removeHistory(entry.movie.slug, source)}
        style={({ pressed }) => [styles.removeButton, pressed && styles.pressed]}>
        <Text style={styles.removeGlyph}>✕</Text>
      </Pressable>
    </View>
  );
}

export default function LibraryScreen() {
  const { source } = useSource();
  const { accent } = useAccent();
  const hentaizet = source === 'hentaizet';
  const { favorites, history } = useLibrary(source);
  const [tab, setTab] = useState<Tab>('favorites');
  const insets = useSafeAreaInsets();

  const confirmClearHistory = () => {
    Alert.alert(
      'Xoá lịch sử xem?',
      `Toàn bộ tiến trình xem ${hentaizet ? 'Hentaizet' : 'Chophim'} sẽ bị xoá trên thiết bị này.`,
      [
        { text: 'Huỷ', style: 'cancel' },
        { text: 'Xoá', style: 'destructive', onPress: () => clearHistory(source) },
      ]
    );
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Text style={[styles.kicker, { color: accent }]}>
            {hentaizet ? 'THƯ VIỆN · 18+' : 'THƯ VIỆN'}
          </Text>
          <SourceBadge />
        </View>
        <Text style={styles.title}>
          {hentaizet ? 'Thư viện Hentaizet' : 'Phim của bạn'}
        </Text>

        <View style={styles.segmented}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: tab === 'favorites' }}
            onPress={() => setTab('favorites')}
            style={[styles.segment, tab === 'favorites' && styles.segmentActive]}>
            <Text style={[styles.segmentText, tab === 'favorites' && styles.segmentTextActive]}>
              Yêu thích · {favorites.length}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: tab === 'history' }}
            onPress={() => setTab('history')}
            style={[styles.segment, tab === 'history' && styles.segmentActive]}>
            <Text style={[styles.segmentText, tab === 'history' && styles.segmentTextActive]}>
              Đã xem · {history.length}
            </Text>
          </Pressable>
        </View>
      </View>

      {tab === 'favorites' ? (
        <MovieGrid
          movies={favorites}
          empty={
            <EmptyState
              title="Chưa có phim yêu thích"
              message={
                hentaizet
                  ? 'Nhấn “Yêu thích” ở trang phim Hentaizet để lưu riêng vào thư viện này.'
                  : 'Nhấn “Yêu thích” ở trang phim để lưu lại và xem nhanh sau này.'
              }
              actionLabel="Khám phá phim"
              onAction={() => router.navigate('/browse')}
            />
          }
          footer={<View style={styles.footerSpace} />}
        />
      ) : (
        <FlatList
          data={history}
          keyExtractor={(item) =>
            `${item.source ?? 'chophim'}-${item.movie.slug}-${item.serverName}-${item.episodeSlug}`
          }
          renderItem={({ item }) => <HistoryRow entry={item} source={source} />}
          contentContainerStyle={[
            styles.historyList,
            { paddingBottom: insets.bottom + theme.spacing.xxl },
          ]}
          ListHeaderComponent={
            history.length > 0 ? (
              <View style={styles.historyHeader}>
                <Text style={styles.historyHeaderTitle}>Tiếp tục xem</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={confirmClearHistory}
                  hitSlop={8}
                  style={({ pressed }) => pressed && styles.pressed}>
                  <Text style={styles.clearText}>Xoá tất cả</Text>
                </Pressable>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <EmptyState
              title="Chưa có lịch sử xem"
              message={
                hentaizet
                  ? 'Các phim Hentaizet bạn đã xem sẽ xuất hiện ở đây để xem tiếp.'
                  : 'Các phim bạn đã xem sẽ xuất hiện ở đây để xem tiếp.'
              }
              actionLabel="Khám phá phim"
              onAction={() => router.navigate('/browse')}
            />
          }
          showsVerticalScrollIndicator={false}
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
    paddingBottom: theme.spacing.md,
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
  segmented: {
    flexDirection: 'row',
    marginTop: theme.spacing.sm,
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.pill,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: theme.radius.pill,
  },
  segmentActive: {
    backgroundColor: theme.colors.surface,
  },
  segmentText: {
    color: theme.colors.textDim,
    fontSize: 13,
    fontWeight: '700',
  },
  segmentTextActive: {
    color: theme.colors.text,
  },
  historyList: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    gap: theme.spacing.md,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.spacing.sm,
  },
  historyHeaderTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  clearText: {
    color: theme.colors.textDim,
    fontSize: 13,
    fontWeight: '600',
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderSoft,
    padding: 10,
  },
  historyMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  thumbWrap: {
    width: 128,
    height: 72,
    borderRadius: theme.radius.sm,
    overflow: 'hidden',
    backgroundColor: theme.colors.surfaceAlt,
  },
  playBadge: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    left: '50%',
    top: '50%',
    marginLeft: -15,
    marginTop: -15,
  },
  playGlyph: {
    color: theme.colors.white,
    fontSize: 11,
    marginLeft: 2,
  },
  historyInfo: {
    flex: 1,
    gap: 4,
  },
  historyTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  historyEpisode: {
    color: theme.colors.textDim,
    fontSize: 12,
  },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
  },
  historyTime: {
    color: theme.colors.textFaint,
    fontSize: 11,
  },
  removeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeGlyph: {
    color: theme.colors.textFaint,
    fontSize: 15,
    fontWeight: '700',
  },
  footerSpace: {
    height: theme.spacing.xxl,
  },
  pressed: {
    opacity: 0.65,
  },
});
