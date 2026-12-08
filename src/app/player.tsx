import { useEvent, useEventListener } from 'expo';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ChophimHls from '../../modules/chophim-hls';
import { imageUrl, resolveMediaUrl } from '@/api/config';
import { getMovieDetailForSource } from '@/api/source';
import { EpisodeList } from '@/components/episode-list';
import { SubtitleOverlay } from '@/components/subtitle-overlay';
import { SubtitleSettingsSheet } from '@/components/subtitle-settings-sheet';
import { useAccent } from '@/context/source';
import { formatDuration } from '@/lib/format';
import {
  hentaizetStreamId,
  releaseHentaizetStream,
  resolveHentaizetStream,
} from '@/lib/hentaizet-stream';
import { loadSubtitleStyle, saveSubtitleStyle, type SubtitleStyle } from '@/lib/subtitle-style';
import { findCue, parseVtt, type SubtitleCue } from '@/lib/vtt';
import { recordHistory } from '@/store/library';
import { theme } from '@/theme';
import type {
  AppSource,
  Episode,
  Movie,
  MovieDetailResponse,
  ServerGroup,
} from '@/types/models';

const HLS_PATTERN = /\.m3u8(?:$|[?#])/i;
const SAVE_INTERVAL_SECONDS = 5;
const MIN_SAVE_POSITION_SECONDS = 3;
const LOAD_TIMEOUT_SECONDS = 15;
// Some CDNs reject AVPlayer's default AppleCoreMedia user agent. Presenting a
// normal iPhone Safari agent makes those hosts serve the HLS manifest normally.
const STREAM_REQUEST_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  Referer: 'https://tv.chophim-cdn.fun/',
  Origin: 'https://tv.chophim-cdn.fun',
  Accept: '*/*',
  'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
  // Opt in to the local expo-video transport provider. It routes HLS through a
  // loopback proxy so the player gets browser headers and the correct media
  // type for PNG-disguised MPEG-TS segments.
  'X-Chophim-Hls-Proxy': '1',
};

interface PlaybackState {
  url: string;
  source: AppSource;
  streamId: string;
  serverName: string;
  episodeName: string;
  episodeSlug: string;
  subtitleUrl: string;
  subtitleLabel: string;
  position: number;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function readStartPosition(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function serverLabel(group: ServerGroup): string {
  return group.ui_label || group.server_name;
}

function episodeLink(episode: Episode): string | undefined {
  return resolveMediaUrl(episode.link_m3u8);
}

function episodeMatches(episode: Episode, playback: PlaybackState): boolean {
  const link = episodeLink(episode);
  if (link && playback.url && link === playback.url) return true;
  return Boolean(playback.episodeSlug && episode.slug === playback.episodeSlug);
}

function findCurrentServerIndex(groups: ServerGroup[], playback: PlaybackState): number {
  const byServerAndUrl = groups.findIndex(
    (group) =>
      serverLabel(group) === playback.serverName &&
      Boolean(
        playback.url &&
          group.server_data.some((episode) => episodeLink(episode) === playback.url)
      )
  );
  if (byServerAndUrl >= 0) return byServerAndUrl;

  const byUrl = groups.findIndex((group) =>
    playback.url
      ? group.server_data.some((episode) => episodeLink(episode) === playback.url)
      : false
  );
  if (byUrl >= 0) return byUrl;

  const bySlugOnServer = groups.findIndex(
    (group) =>
      serverLabel(group) === playback.serverName &&
      group.server_data.some((episode) => episodeMatches(episode, playback))
  );
  if (bySlugOnServer >= 0) return bySlugOnServer;

  return groups.findIndex((group) =>
    group.server_data.some((episode) => episodeMatches(episode, playback))
  );
}

function findNextPlayableEpisode(
  groups: ServerGroup[],
  playback: PlaybackState
): { group: ServerGroup; episode: Episode; groupIndex: number } | null {
  const groupIndex = findCurrentServerIndex(groups, playback);
  if (groupIndex < 0) return null;

  const group = groups[groupIndex];
  const currentIndex = group.server_data.findIndex((episode) =>
    episodeMatches(episode, playback)
  );
  if (currentIndex < 0) return null;

  for (let index = currentIndex + 1; index < group.server_data.length; index += 1) {
    const episode = group.server_data[index];
    if (episodeLink(episode)) return { group, episode, groupIndex };
  }

  return null;
}

export default function PlayerScreen() {
  const params = useLocalSearchParams<{
    url?: string | string[];
    movieName?: string | string[];
    movieSlug?: string | string[];
    source?: string | string[];
    streamId?: string | string[];
    poster?: string | string[];
    serverName?: string | string[];
    episodeName?: string | string[];
    episodeSlug?: string | string[];
    subtitleUrl?: string | string[];
    subtitleLabel?: string | string[];
    position?: string | string[];
  }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const initialUrl = resolveMediaUrl(first(params.url)) ?? '';
  const initialSource: AppSource =
    first(params.source) === 'hentaizet' ? 'hentaizet' : 'chophim';
  const initialStreamId = hentaizetStreamId(first(params.streamId), initialUrl);
  const movieName = first(params.movieName) ?? 'Phim';
  const movieSlug = first(params.movieSlug) ?? '';
  const poster = first(params.poster) ?? '';
  const initialServerName = first(params.serverName) ?? '';
  const initialEpisodeName = first(params.episodeName) ?? '';
  const initialEpisodeSlug = first(params.episodeSlug) ?? '';
  const initialSubtitleUrl = resolveMediaUrl(first(params.subtitleUrl)) ?? '';
  const initialSubtitleLabel = first(params.subtitleLabel) ?? '';
  const initialPosition = readStartPosition(first(params.position));

  const [playback, setPlayback] = useState<PlaybackState>(() => ({
    url: initialUrl,
    source: initialSource,
    streamId: initialStreamId,
    serverName: initialServerName,
    episodeName: initialEpisodeName,
    episodeSlug: initialEpisodeSlug,
    subtitleUrl: initialSubtitleUrl,
    subtitleLabel: initialSubtitleLabel,
    position: initialPosition,
  }));
  const {
    url,
    source: playbackSource,
    streamId,
    serverName,
    episodeName,
    episodeSlug,
    subtitleUrl,
    subtitleLabel,
    position: startPosition,
  } = playback;
  const hentaizet = playbackSource === 'hentaizet';
  const { accent, accentSoft, onAccent } = useAccent();

  const isLandscape = width > height;
  const [expanded, setExpanded] = useState(isLandscape);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [cueText, setCueText] = useState<string | null>(null);
  const [subtitleEnabled, setSubtitleEnabled] = useState(true);
  const [subtitleLoading, setSubtitleLoading] = useState(false);
  const [subtitleError, setSubtitleError] = useState<string | null>(null);
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>(() => loadSubtitleStyle());
  const [subtitleSheetOpen, setSubtitleSheetOpen] = useState(false);
  const [detail, setDetail] = useState<MovieDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailReloadKey, setDetailReloadKey] = useState(0);
  const [serverIndex, setServerIndex] = useState(0);
  const [episodeSheetOpen, setEpisodeSheetOpen] = useState(false);
  const [loadTimedOut, setLoadTimedOut] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [streamAttempt, setStreamAttempt] = useState(0);
  const [resolvedStream, setResolvedStream] = useState<{
    url: string;
    session: string;
  } | null>(null);
  const [resolvingStream, setResolvingStream] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const resolvedSessionRef = useRef<string | null>(null);
  const wasLandscape = useRef(isLandscape);
  const autoAdvancedFrom = useRef<string | null>(null);
  const playbackStarted = useRef(false);

  // Watching a video in landscape should always use the full-screen layout.
  // Rotating back to portrait returns to the normal player screen.
  useEffect(() => {
    if (isLandscape) {
      setExpanded(true);
    } else if (wasLandscape.current) {
      setExpanded(false);
    }
    wasLandscape.current = isLandscape;
  }, [isLandscape]);

  // The player only receives the selected stream from the detail screen.
  // Fetch the full movie here so every server/episode is available in-player.
  useEffect(() => {
    let active = true;

    if (!movieSlug) {
      setDetail(null);
      setDetailLoading(false);
      setDetailError('Không tìm thấy mã phim để tải danh sách tập.');
      return;
    }

    setDetail(null);
    setDetailLoading(true);
    setDetailError(null);

    getMovieDetailForSource(playbackSource, movieSlug)
      .then((response) => {
        if (active) setDetail(response);
      })
      .catch((error: unknown) => {
        if (active) {
          setDetailError(
            error instanceof Error ? error.message : 'Không tải được danh sách tập phim.'
          );
        }
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });

    return () => {
      active = false;
    };
  }, [movieSlug, detailReloadKey, playbackSource]);

  // Keep the server tab aligned with the episode that is actually playing.
  useEffect(() => {
    if (!detail) return;
    const index = findCurrentServerIndex(detail.episodes, playback);
    if (index >= 0) setServerIndex(index);
  }, [detail, playback]);

  // Loadvid returns its manifest as a token-protected response body. Resolve it
  // in JS, seed it into the native loopback proxy, and let AVPlayer stream the
  // local HLS URL. Chophim streams keep using the normal proxy transport.
  useEffect(() => {
    if (playbackSource !== 'hentaizet') {
      releaseHentaizetStream(resolvedSessionRef.current);
      resolvedSessionRef.current = null;
      setResolvedStream(null);
      setResolvingStream(false);
      setStreamError(null);
      return;
    }

    if (!streamId) {
      setResolvedStream(null);
      setResolvingStream(false);
      setStreamError('Tập phim không có mã luồng Loadvid.');
      return;
    }

    let active = true;
    setResolvedStream(null);
    setResolvingStream(true);
    setStreamError(null);
    setLoadTimedOut(false);

    resolveHentaizetStream(streamId, url)
      .then((stream) => {
        if (!active) {
          releaseHentaizetStream(stream.session);
          return;
        }
        releaseHentaizetStream(resolvedSessionRef.current);
        resolvedSessionRef.current = stream.session;
        setResolvedStream({ url: stream.url, session: stream.session });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStreamError(
          error instanceof Error ? error.message : 'Không giải mã được luồng Hentaizet.'
        );
      })
      .finally(() => {
        if (active) setResolvingStream(false);
      });

    return () => {
      active = false;
    };
  }, [playbackSource, streamAttempt, streamId, url]);

  useEffect(
    () => () => {
      releaseHentaizetStream(resolvedSessionRef.current);
      resolvedSessionRef.current = null;
    },
    []
  );

  const videoUrl = hentaizet ? (resolvedStream?.url ?? '') : url;

  const artwork = useMemo(() => imageUrl(poster, 600), [poster]);

  const webPlayerUrl = useMemo(() => {
    if (hentaizet) {
      return url || `https://hentaizet.com/${encodeURIComponent(movieSlug)}/`;
    }
    if (!movieSlug) return 'https://tv.chophim-cdn.fun';
    const server = serverName
      ? `&sv=${encodeURIComponent(serverName).replace(/%20/g, '+')}`
      : '';
    const hash = episodeSlug
      ? `#tap=${encodeURIComponent(episodeSlug)}${server}&channel=0&server_id=0`
      : '';
    return `https://tv.chophim-cdn.fun/xem/${encodeURIComponent(movieSlug)}${hash}`;
  }, [episodeSlug, hentaizet, movieSlug, serverName, url]);

  const videoSource = useMemo<VideoSource>(() => {
    if (!videoUrl) return null;
    const metadata = {
      title: episodeName ? `${movieName} · ${episodeName}` : movieName,
      artist: hentaizet ? 'Hentaizet' : 'Chophim',
      artwork,
    };
    if (hentaizet) {
      return {
        uri: videoUrl,
        contentType: 'hls',
        headers: {
          'User-Agent': STREAM_REQUEST_HEADERS['User-Agent'],
          Accept: '*/*',
          'Accept-Language': STREAM_REQUEST_HEADERS['Accept-Language'],
        },
        metadata,
      };
    }
    return {
      uri: videoUrl,
      contentType: HLS_PATTERN.test(videoUrl) ? 'hls' : 'auto',
      headers: {
        ...STREAM_REQUEST_HEADERS,
        Referer: webPlayerUrl.split('#')[0],
      },
      metadata,
    };
  }, [artwork, episodeName, hentaizet, movieName, videoUrl, webPlayerUrl]);

  const player = useVideoPlayer(videoSource, (instance) => {
    instance.timeUpdateEventInterval = 0.5;
    instance.staysActiveInBackground = true;
    instance.showNowPlayingNotification = true;
    instance.keepScreenOnWhilePlaying = true;
    instance.play();
  });

  const statusEvent = useEvent(player, 'statusChange', { status: player.status });
  const playingEvent = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const isPlaying = Boolean(playingEvent.isPlaying);

  // Some streams never leave the native loading state (for example a dead
  // host). Fail the attempt after a while instead of showing a spinner forever.
  // Watching actual playback progress also catches streams that report
  // readyToPlay but never render a frame.
  useEffect(() => {
    if (!videoUrl) {
      setLoadTimedOut(false);
      return;
    }
    setLoadTimedOut(false);
    const timer = setTimeout(() => {
      if (!playbackStarted.current) setLoadTimedOut(true);
    }, LOAD_TIMEOUT_SECONDS * 1000);

    return () => clearTimeout(timer);
  }, [player, videoUrl, loadAttempt]);

  // Keep the latest progress in a ref so we only persist every few seconds
  // and never lose the final position when the screen unmounts.
  const progressRef = useRef({ position: startPosition, duration: 0, lastSaved: 0 });

  useEffect(() => {
    progressRef.current = { position: startPosition, duration: 0, lastSaved: 0 };
  }, [startPosition, url]);

  const movie = useMemo<Movie>(
    () => ({
      _id: movieSlug || url,
      name: movieName,
      slug: movieSlug,
      origin_name: '',
      type: 'single',
      poster_url: poster,
      thumb_url: poster,
      source: playbackSource,
    }),
    [movieSlug, movieName, playbackSource, poster, url]
  );

  const saveProgress = useCallback(
    (force: boolean) => {
      const { position, duration, lastSaved } = progressRef.current;
      if (!movieSlug || !url || duration <= 0) return;
      if (position < MIN_SAVE_POSITION_SECONDS) return;
      if (!force && Math.abs(position - lastSaved) < SAVE_INTERVAL_SECONDS) return;

      const finalPosition = position >= duration - 1 ? duration : position;
      progressRef.current.lastSaved = finalPosition;
      recordHistory({
        movie,
        serverName,
        episodeName,
        episodeSlug,
        linkM3u8: url,
        streamId: streamId || undefined,
        source: playbackSource,
        subtitleUrl: subtitleUrl || null,
        subtitleLabel: subtitleLabel || null,
        position: finalPosition,
        duration,
        updatedAt: Date.now(),
      });
    },
    [
      movie,
      movieSlug,
      url,
      playbackSource,
      streamId,
      serverName,
      episodeName,
      episodeSlug,
      subtitleUrl,
      subtitleLabel,
    ]
  );

  const selectEpisode = useCallback(
    (
      group: ServerGroup,
      episode: Episode,
      groupIndex: number,
      automatic = false
    ) => {
      const nextUrl = resolveMediaUrl(episode.link_m3u8);
      if (!nextUrl) return;

      if (nextUrl === playback.url) {
        autoAdvancedFrom.current = null;
        setEpisodeSheetOpen(false);
        return;
      }

      saveProgress(true);
      const subtitle = episode.subtitles?.[0];
      autoAdvancedFrom.current = automatic ? playback.url : null;
      setServerIndex(groupIndex);
      setPlayback({
        url: nextUrl,
        source: playbackSource,
        streamId: hentaizetStreamId(episode.stream_id, nextUrl),
        serverName: serverLabel(group),
        episodeName: episode.name,
        episodeSlug: episode.slug,
        subtitleUrl: resolveMediaUrl(subtitle?.url) ?? '',
        subtitleLabel: subtitle?.label ?? '',
        position: 0,
      });
      setEpisodeSheetOpen(false);
      setLoadTimedOut(false);
      setStreamError(null);
    },
    [playback.url, playbackSource, saveProgress]
  );

  // Persist on unmount and whenever the app leaves the foreground.
  useEffect(() => () => saveProgress(true), [saveProgress]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') saveProgress(true);
    });
    return () => subscription.remove();
  }, [saveProgress]);

  // Resume once the source has loaded, then make sure the stream starts.
  const resumeApplied = useRef(false);
  useEffect(() => {
    resumeApplied.current = false;
    playbackStarted.current = false;
  }, [url]);

  useEventListener(player, 'sourceLoad', () => {
    setLoadTimedOut(false);
    if (!resumeApplied.current) {
      resumeApplied.current = true;
      const duration = player.duration;
      if (
        startPosition > 5 &&
        (!Number.isFinite(duration) || duration <= 0 || startPosition < duration - 5)
      ) {
        player.currentTime = startPosition;
      }
    }
    player.play();
  });

  useEventListener(player, 'playToEnd', () => {
    if (!detail || autoAdvancedFrom.current === playback.url) return;
    const next = findNextPlayableEpisode(detail.episodes, playback);
    if (!next) return;
    selectEpisode(next.group, next.episode, next.groupIndex, true);
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (Number.isFinite(currentTime) && currentTime > 0.25) {
      playbackStarted.current = true;
    }
    progressRef.current.position = currentTime;
    const duration = player.duration;
    if (Number.isFinite(duration) && duration > 0) progressRef.current.duration = duration;

    saveProgress(false);

    const text = subtitleEnabled ? (findCue(cues, currentTime)?.text ?? null) : null;
    setCueText((previous) => (previous === text ? previous : text));
  });

  // External WebVTT is fetched and rendered by the app: expo-video cannot
  // attach sidecar subtitle files, especially on iOS HLS playback.
  useEffect(() => {
    if (!subtitleUrl) {
      setCues([]);
      setCueText(null);
      setSubtitleError(null);
      setSubtitleLoading(false);
      return;
    }

    const controller = new AbortController();
    let active = true;

    setCues([]);
    setCueText(null);
    setSubtitleEnabled(true);
    setSubtitleError(null);
    setSubtitleLoading(true);

    fetch(subtitleUrl, {
      signal: controller.signal,
      headers: { Accept: 'text/vtt, text/plain, */*' },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then((text) => {
        if (!active) return;
        const parsed = parseVtt(text);
        setCues(parsed);
        if (parsed.length === 0) {
          setSubtitleError('Tệp phụ đề trống hoặc không hợp lệ.');
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof Error && error.name === 'AbortError') return;
        setSubtitleError(error instanceof Error ? error.message : 'Không tải được phụ đề.');
      })
      .finally(() => {
        if (active) setSubtitleLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [subtitleUrl]);

  const close = useCallback(() => {
    saveProgress(true);
    player.pause();
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [player, saveProgress]);

  const togglePlayback = useCallback(() => {
    if (player.playing) player.pause();
    else player.play();
  }, [player]);

  const changeSubtitleEnabled = useCallback(
    (value: boolean) => {
      setSubtitleEnabled(value);
      if (!value) {
        setCueText(null);
        return;
      }
      // Update immediately when resuming control while the video is paused;
      // timeUpdate only fires during playback.
      setCueText(findCue(cues, player.currentTime)?.text ?? null);
    },
    [cues, player]
  );

  const toggleSubtitles = useCallback(() => {
    changeSubtitleEnabled(!subtitleEnabled);
  }, [changeSubtitleEnabled, subtitleEnabled]);

  const updateSubtitleStyle = useCallback((next: SubtitleStyle) => {
    setSubtitleStyle(next);
    saveSubtitleStyle(next);
  }, []);

  const retry = useCallback(() => {
    playbackStarted.current = false;
    setLoadTimedOut(false);
    setStreamError(null);
    if (hentaizet) {
      setStreamAttempt((value) => value + 1);
      return;
    }
    if (!videoSource) return;
    setLoadAttempt((value) => value + 1);
    player
      .replaceAsync(videoSource)
      .then(() => player.play())
      .catch(() => setLoadTimedOut(true));
  }, [hentaizet, player, videoSource]);

  const openWebPlayer = useCallback(() => {
    WebBrowser.openBrowserAsync(webPlayerUrl).catch(() => {
      // The in-app browser may be unavailable; the error overlay stays visible.
    });
  }, [webPlayerUrl]);

  const streamFailed = hentaizet && Boolean(streamError);
  const playbackFailed = !resolvingStream && (statusEvent.status === 'error' || loadTimedOut);
  // Last upstream requests made by the local HLS proxy (status codes), so a
  // failure shows what the CDN actually answered.
  const proxyDiagnostics = useMemo(() => {
    if (!playbackFailed) return '';
    // Read the attempt counter so retrying re-checks the proxy even when the
    // player status is still "error".
    void loadAttempt;
    try {
      return (ChophimHls as { getDiagnostics?: () => string } | null)?.getDiagnostics?.() ?? '';
    } catch {
      return '';
    }
  }, [playbackFailed, loadAttempt]);
  if (!url && !(hentaizet && streamId)) {
    return (
      <View style={styles.screen}>
        <StatusBar style="light" />
        <View style={styles.missing}>
          <Text style={styles.missingTitle}>Không có luồng phát</Text>
          <Text style={styles.missingText}>
            {hentaizet
              ? streamError ?? 'Tập phim này chưa có mã luồng Loadvid.'
              : 'Tập phim này chưa có đường dẫn video. Hãy quay lại và chọn server hoặc tập khác.'}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={close}
            style={({ pressed }) => [
              styles.primaryButton,
              { backgroundColor: accent },
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.primaryButtonText, { color: onAccent }]}>Quay lại</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const videoHeight = Math.min(width * (9 / 16), height * 0.58);
  const subtitleTop =
    subtitleStyle.position === 'low'
      ? undefined
      : subtitleStyle.position === 'mid'
        ? (expanded ? height : videoHeight) * 0.42
        : expanded
          ? Math.max(insets.top + 64, height * 0.18)
          : videoHeight * 0.16;
  const subtitleBottom =
    subtitleStyle.position === 'low' ? (expanded ? insets.bottom + 92 : 72) : undefined;
  const subtitleReady = cues.length > 0;
  const subtitleStatus = subtitleLoading
    ? 'Đang tải phụ đề…'
    : subtitleError
      ? subtitleError
      : subtitleReady
        ? `${subtitleLabel || 'Phụ đề ngoài'} · ${cues.length} dòng`
        : 'Tập này không có phụ đề ngoài.';
  const headerTitle = [
    serverName,
    episodeName,
  ]
    .filter(Boolean)
    .join(' • ');
  const browseServer = detail?.episodes[serverIndex] ?? detail?.episodes[0] ?? null;
  const browseEpisodeCount = browseServer?.server_data.length ?? 0;
  const playbackErrorBase =
    statusEvent.status === 'error'
      ? (statusEvent.error?.message ??
        'Luồng phát có thể đã hết hạn hoặc server đang gặp sự cố.')
      : `Server không phản hồi sau ${LOAD_TIMEOUT_SECONDS} giây. Hãy thử lại hoặc chọn tập/server khác.`;
  const playbackErrorMessage = proxyDiagnostics
    ? `${playbackErrorBase}\n${proxyDiagnostics}`
    : playbackErrorBase;
  const failureTitle = streamFailed ? 'Không giải mã được luồng' : 'Không phát được video';
  const failureMessage = streamFailed ? (streamError ?? '') : playbackErrorMessage;

  const renderEpisodeBrowser = (contentWidth: number) =>
    detailLoading ? (
      <View style={styles.episodesStatusRow}>
        <ActivityIndicator color={accent} size="small" />
        <Text style={styles.episodesStatus}>Đang tải danh sách tập…</Text>
      </View>
    ) : detailError ? (
      <View style={styles.episodesErrorRow}>
        <Text style={[styles.episodesStatus, styles.episodesStatusError]}>{detailError}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setDetailReloadKey((value) => value + 1)}
          hitSlop={8}>
          <Text style={[styles.episodesRetry, { color: accent }]}>Thử lại</Text>
        </Pressable>
      </View>
    ) : detail && detail.episodes.length > 0 ? (
      <EpisodeList
        groups={detail.episodes}
        serverIndex={serverIndex}
        onServerChange={setServerIndex}
        activeEpisodeSlug={episodeSlug}
        activeUrl={url}
        onSelect={selectEpisode}
        contentWidth={contentWidth}
      />
    ) : detail ? (
      <Text style={styles.episodesStatus}>Phim này chưa có tập phim.</Text>
    ) : null;

  const videoStatusOverlay =
    playbackFailed || streamFailed ? (
      <View style={styles.videoErrorOverlay}>
        <Text style={styles.videoErrorTitle}>{failureTitle}</Text>
        <Text style={styles.videoErrorText} numberOfLines={9}>
          {failureMessage}
        </Text>
        <View style={styles.videoErrorActions}>
          <Pressable
            accessibilityRole="button"
            onPress={retry}
            style={({ pressed }) => [
              styles.videoRetryButton,
              { backgroundColor: accent },
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.videoRetryText, { color: onAccent }]}>Thử lại</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setEpisodeSheetOpen(true)}
            style={({ pressed }) => [
              styles.videoSecondaryButton,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.videoSecondaryText}>Chọn tập khác</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mở trình phát web"
            onPress={openWebPlayer}
            style={({ pressed }) => [
              styles.videoSecondaryButton,
              pressed && styles.pressed,
            ]}>
            <Text style={styles.videoSecondaryText}>Mở web</Text>
          </Pressable>
        </View>
      </View>
    ) : resolvingStream || statusEvent.status === 'loading' ? (
      <View pointerEvents="none" style={styles.loadingBadge}>
        <ActivityIndicator color={theme.colors.white} size="small" />
        <Text style={styles.loadingText}>
          {resolvingStream ? 'Đang giải mã luồng Hentaizet…' : 'Đang tải luồng phát…'}
        </Text>
      </View>
    ) : null;

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + theme.spacing.sm }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Quay lại"
        onPress={close}
        hitSlop={10}
        style={({ pressed }) => [styles.roundButton, pressed && styles.pressed]}>
        <Text style={styles.roundGlyph}>‹</Text>
      </Pressable>

      <View style={styles.headerText}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {movieName}
        </Text>
        {headerTitle ? (
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {headerTitle}
          </Text>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Chọn tập phim"
        onPress={() => setEpisodeSheetOpen(true)}
        hitSlop={10}
        style={({ pressed }) => [styles.roundButton, pressed && styles.pressed]}>
        <Text style={styles.listGlyph}>TẬP</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tùy chỉnh phụ đề"
        accessibilityHint="Mở cài đặt hiển thị phụ đề"
        onPress={() => setSubtitleSheetOpen(true)}
        hitSlop={10}
        style={({ pressed }) => [
          styles.roundButton,
          subtitleReady && subtitleEnabled && { backgroundColor: accentSoft, borderColor: accent },
          pressed && styles.pressed,
        ]}>
        <Text
          style={[styles.ccGlyph, subtitleReady && subtitleEnabled && { color: accent }]}>
          CC
        </Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.screen}>
      <StatusBar style="light" hidden={expanded} />

      {expanded ? (
        <View style={StyleSheet.absoluteFill}>
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
            nativeControls
            fullscreenOptions={{ enable: false }}
            allowsPictureInPicture={false}
          />
          <SubtitleOverlay
            text={cueText}
            style={subtitleStyle}
            top={subtitleTop}
            bottom={subtitleBottom}
          />
          {videoStatusOverlay}

          <View
            pointerEvents="box-none"
            style={[
              styles.floatingControls,
              {
                paddingTop: insets.top + theme.spacing.sm,
                paddingLeft: insets.left + theme.spacing.lg,
                paddingRight: insets.right + theme.spacing.lg,
              },
            ]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Thoát toàn màn hình"
              onPress={() => setExpanded(false)}
              hitSlop={10}
              style={({ pressed }) => [styles.floatingButton, pressed && styles.pressed]}>
              <Text style={styles.roundGlyph}>‹</Text>
            </Pressable>

            <View style={styles.floatingControlsSpacer} />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chọn tập phim"
              onPress={() => setEpisodeSheetOpen(true)}
              hitSlop={10}
              style={({ pressed }) => [styles.floatingButton, pressed && styles.pressed]}>
              <Text style={styles.listGlyph}>TẬP</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tùy chỉnh phụ đề"
              accessibilityHint="Mở cài đặt hiển thị phụ đề"
              onPress={() => setSubtitleSheetOpen(true)}
              hitSlop={10}
              style={({ pressed }) => [
                styles.floatingButton,
                subtitleReady && subtitleEnabled && { backgroundColor: accentSoft, borderColor: accent },
                pressed && styles.pressed,
              ]}>
              <Text
                style={[
                  styles.ccGlyph,
                  subtitleReady && subtitleEnabled && { color: accent },
                ]}>
                CC
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.body}>
          {header}

          <View style={[styles.videoWrap, { height: videoHeight }]}>
            <VideoView
              player={player}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              nativeControls
              fullscreenOptions={{ enable: false }}
              allowsPictureInPicture
            />
            <SubtitleOverlay
              text={cueText}
              style={subtitleStyle}
              top={subtitleTop}
              bottom={subtitleBottom}
            />
            {videoStatusOverlay}
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.info,
              { paddingBottom: insets.bottom + theme.spacing.xxl },
            ]}>
            <View style={styles.infoHeader}>
              <View style={styles.infoTitleBlock}>
                <Text style={[styles.episodeLabel, { color: accent }]}>
                  {episodeName || 'Đang phát'}
                </Text>
                <Text style={styles.infoTitle} numberOfLines={2}>
                  {movieName}
                </Text>
                {serverName ? <Text style={styles.infoMeta}>{serverName}</Text> : null}
              </View>

              {startPosition > 0 ? (
                <View style={[styles.resumeBadge, { backgroundColor: accentSoft }]}>
                  <Text style={styles.resumeBadgeText}>
                    Tiếp tục từ {formatDuration(startPosition)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.controls}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tua lại 10 giây"
                onPress={() => player.seekBy(-10)}
                style={({ pressed }) => [styles.controlButton, pressed && styles.pressed]}>
                <Text style={styles.controlGlyph}>−10</Text>
                <Text style={styles.controlHint}>giây</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isPlaying ? 'Tạm dừng' : 'Phát'}
                onPress={togglePlayback}
                style={({ pressed }) => [
                  styles.playButton,
                  { backgroundColor: accent },
                  pressed && styles.pressed,
                ]}>
                <Text style={[styles.playGlyph, { color: onAccent }]}>
                  {isPlaying ? '❚❚' : '▶'}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tua tới 10 giây"
                onPress={() => player.seekBy(10)}
                style={({ pressed }) => [styles.controlButton, pressed && styles.pressed]}>
                <Text style={styles.controlGlyph}>+10</Text>
                <Text style={styles.controlHint}>giây</Text>
              </Pressable>

              <View style={styles.controlSpacer} />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Phát lại từ đầu"
                onPress={() => {
                  player.currentTime = 0;
                  player.play();
                }}
                style={({ pressed }) => [styles.controlButton, pressed && styles.pressed]}>
                <Text style={styles.controlGlyph}>↺</Text>
                <Text style={styles.controlHint}>Đầu</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Toàn màn hình"
                onPress={() => setExpanded(true)}
                style={({ pressed }) => [styles.controlButton, pressed && styles.pressed]}>
                <Text style={styles.controlGlyph}>⛶</Text>
                <Text style={styles.controlHint}>Rộng</Text>
              </Pressable>
            </View>

            {playbackFailed ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>Không phát được video</Text>
                <Text style={styles.errorText}>{playbackErrorMessage}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={retry}
                  style={({ pressed }) => [
                    styles.retryButton,
                    { backgroundColor: accent },
                    pressed && styles.pressed,
                  ]}>
                  <Text style={[styles.retryText, { color: onAccent }]}>Thử lại</Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.episodesSection}>
              <View style={styles.episodesHeader}>
                <Text style={styles.episodesTitle}>Tập phim</Text>
                {detail ? (
                  <Text style={styles.episodesCount}>{browseEpisodeCount} tập</Text>
                ) : null}
              </View>
              {renderEpisodeBrowser(width - theme.spacing.lg * 2)}
            </View>

            <View style={styles.subtitleRow}>
              <View style={styles.subtitleInfo}>
                <Text style={styles.subtitleTitle}>Phụ đề ngoài</Text>
                <Text
                  style={[styles.subtitleStatus, subtitleError ? styles.subtitleStatusError : null]}
                  numberOfLines={2}>
                  {subtitleStatus}
                </Text>
              </View>

              <View style={styles.subtitleActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Tùy chỉnh hiển thị phụ đề"
                  onPress={() => setSubtitleSheetOpen(true)}
                  style={({ pressed }) => [
                    styles.subtitleCustomize,
                    { backgroundColor: accentSoft, borderColor: accent },
                    pressed && styles.pressed,
                  ]}>
                  <Text style={[styles.subtitleCustomizeText, { color: accent }]}>Tùy chỉnh</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={subtitleEnabled ? 'Tắt phụ đề' : 'Bật phụ đề'}
                  accessibilityState={{ disabled: !subtitleReady }}
                  disabled={!subtitleReady}
                  onPress={toggleSubtitles}
                  style={({ pressed }) => [
                    styles.subtitleToggle,
                    subtitleReady &&
                      subtitleEnabled && { backgroundColor: accentSoft, borderColor: accent },
                    !subtitleReady && styles.subtitleToggleDisabled,
                    pressed && styles.pressed,
                  ]}>
                  <Text
                    style={[
                      styles.subtitleToggleText,
                      subtitleReady && subtitleEnabled && { color: accent },
                    ]}>
                    {subtitleEnabled && subtitleReady ? 'Đang bật' : 'Đang tắt'}
                  </Text>
                </Pressable>
              </View>
            </View>

            <Text style={styles.note}>
              Tập tiếp theo sẽ tự phát khi tập hiện tại kết thúc. Bạn có thể chọn tập hoặc
              server khác ngay tại đây. Chạm CC để chỉnh cỡ chữ, màu, nền và vị trí phụ đề;
              kiểu hiển thị được ghi nhớ cho các tập sau.
            </Text>
          </ScrollView>
        </View>
      )}

      {episodeSheetOpen ? (
        <Modal
          visible={episodeSheetOpen}
          transparent
          animationType="slide"
          presentationStyle="overFullScreen"
          supportedOrientations={[
            'portrait',
            'portrait-upside-down',
            'landscape',
            'landscape-left',
            'landscape-right',
          ]}
          onRequestClose={() => setEpisodeSheetOpen(false)}>
          <View style={styles.sheetOverlay}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng danh sách tập"
              onPress={() => setEpisodeSheetOpen(false)}
              style={StyleSheet.absoluteFill}
            />

            <View
              style={[
                styles.sheet,
                {
                  maxHeight: height * 0.82,
                  paddingBottom: insets.bottom + theme.spacing.lg,
                },
              ]}>
              <View style={styles.sheetHandle} />
              <View style={styles.sheetHeader}>
                <View style={styles.sheetTitleBlock}>
                  <Text style={styles.sheetTitle}>Chọn tập</Text>
                  <Text style={styles.sheetSubtitle} numberOfLines={1}>
                    {movieName}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setEpisodeSheetOpen(false)}
                  hitSlop={8}
                  style={({ pressed }) => [styles.sheetClose, pressed && styles.pressed]}>
                  <Text style={styles.sheetCloseText}>Đóng</Text>
                </Pressable>
              </View>

              <ScrollView
                style={styles.sheetScroll}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.sheetContent}>
                {renderEpisodeBrowser(Math.min(width, 760) - theme.spacing.lg * 2)}
              </ScrollView>
            </View>
          </View>
        </Modal>
      ) : null}

      <SubtitleSettingsSheet
        visible={subtitleSheetOpen}
        onClose={() => setSubtitleSheetOpen(false)}
        value={subtitleStyle}
        onChange={updateSubtitleStyle}
        enabled={subtitleEnabled}
        onEnabledChange={changeSubtitleEnabled}
        available={subtitleReady}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.black,
  },
  body: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.md,
    backgroundColor: theme.colors.bg,
  },
  floatingControls: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  floatingControlsSpacer: {
    flex: 1,
  },
  floatingButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  headerSubtitle: {
    color: theme.colors.textDim,
    fontSize: 12,
    fontWeight: '600',
  },
  roundButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  roundGlyph: {
    color: theme.colors.white,
    fontSize: 28,
    lineHeight: 30,
    marginTop: -3,
    marginLeft: -2,
  },
  ccGlyph: {
    color: theme.colors.textFaint,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  listGlyph: {
    color: theme.colors.textDim,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  videoWrap: {
    width: '100%',
    backgroundColor: theme.colors.black,
  },
  loadingBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '50%',
    marginTop: -22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  loadingText: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: '600',
  },
  videoErrorOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.xl,
    gap: theme.spacing.sm,
  },
  videoErrorTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  videoErrorText: {
    color: theme.colors.textDim,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  videoErrorActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.sm,
  },
  videoRetryButton: {
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 8,
  },
  videoRetryText: {
    fontSize: 12,
    fontWeight: '800',
  },
  videoSecondaryButton: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.24)',
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 8,
  },
  videoSecondaryText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '700',
  },
  info: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.xl,
    gap: theme.spacing.lg,
  },
  infoHeader: {
    gap: theme.spacing.sm,
  },
  infoTitleBlock: {
    gap: 3,
  },
  episodeLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  infoTitle: {
    color: theme.colors.text,
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  infoMeta: {
    color: theme.colors.textDim,
    fontSize: 13,
    fontWeight: '600',
  },
  resumeBadge: {
    alignSelf: 'flex-start',
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 5,
  },
  resumeBadgeText: {
    color: theme.colors.text,
    fontSize: 11,
    fontWeight: '700',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    padding: theme.spacing.sm,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.borderSoft,
  },
  controlButton: {
    minWidth: 46,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingVertical: theme.spacing.xs,
  },
  controlGlyph: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  controlHint: {
    color: theme.colors.textFaint,
    fontSize: 9,
    fontWeight: '600',
  },
  playButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playGlyph: {
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  controlSpacer: {
    flex: 1,
  },
  errorBox: {
    gap: theme.spacing.xs,
    padding: theme.spacing.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.errorSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.errorBorder,
  },
  errorTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  errorText: {
    color: theme.colors.textDim,
    fontSize: 12,
    lineHeight: 18,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: theme.spacing.xs,
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 7,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '800',
  },
  episodesSection: {
    gap: theme.spacing.md,
    paddingTop: theme.spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.borderSoft,
  },
  episodesHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
  },
  episodesTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  episodesCount: {
    color: theme.colors.textFaint,
    fontSize: 12,
    fontWeight: '600',
  },
  episodesStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    paddingVertical: theme.spacing.sm,
  },
  episodesStatus: {
    flexShrink: 1,
    color: theme.colors.textDim,
    fontSize: 12,
    lineHeight: 17,
  },
  episodesStatusError: {
    color: theme.colors.error,
  },
  episodesErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  episodesRetry: {
    fontSize: 12,
    fontWeight: '800',
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingTop: theme.spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.borderSoft,
  },
  subtitleInfo: {
    flex: 1,
    gap: 2,
  },
  subtitleTitle: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  subtitleStatus: {
    color: theme.colors.textDim,
    fontSize: 12,
    lineHeight: 17,
  },
  subtitleStatusError: {
    color: theme.colors.error,
  },
  subtitleActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  subtitleCustomize: {
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  subtitleCustomizeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  subtitleToggle: {
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 7,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  subtitleToggleDisabled: {
    opacity: 0.45,
  },
  subtitleToggleText: {
    color: theme.colors.textDim,
    fontSize: 11,
    fontWeight: '700',
  },
  note: {
    color: theme.colors.textFaint,
    fontSize: 12,
    lineHeight: 18,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.xxl,
  },
  missingTitle: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  missingText: {
    color: theme.colors.textDim,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  primaryButton: {
    marginTop: theme.spacing.sm,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.radius.pill,
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheet: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    marginBottom: theme.spacing.sm,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingBottom: theme.spacing.sm,
  },
  sheetTitleBlock: {
    flex: 1,
    gap: 2,
  },
  sheetTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '900',
  },
  sheetSubtitle: {
    color: theme.colors.textDim,
    fontSize: 12,
    fontWeight: '600',
  },
  sheetClose: {
    paddingHorizontal: theme.spacing.md,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
  },
  sheetCloseText: {
    color: theme.colors.textDim,
    fontSize: 12,
    fontWeight: '700',
  },
  sheetScroll: {
    flexShrink: 1,
  },
  sheetContent: {
    paddingBottom: theme.spacing.sm,
  },
  pressed: {
    opacity: 0.7,
  },
});
