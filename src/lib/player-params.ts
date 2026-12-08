import type { Href } from 'expo-router';

import { resolveMediaUrl } from '@/api/config';
import type { AppSource } from '@/types/models';

export interface PlayerInput {
  url: string;
  movieName: string;
  movieSlug: string;
  source?: AppSource | null;
  streamId?: string | null;
  poster?: string | null;
  serverName?: string | null;
  episodeName?: string | null;
  episodeSlug?: string | null;
  subtitleUrl?: string | null;
  subtitleLabel?: string | null;
  position?: number | null;
}

/** Convert a playback target into typed Expo Router params (all params must be strings). */
export function buildPlayerHref(input: PlayerInput): Href {
  const params: Record<string, string> = {
    url: resolveMediaUrl(input.url) ?? input.url,
    movieName: input.movieName,
    movieSlug: input.movieSlug,
  };

  const optional: [string, string | number | null | undefined][] = [
    ['source', input.source],
    ['streamId', input.streamId],
    ['poster', input.poster],
    ['serverName', input.serverName],
    ['episodeName', input.episodeName],
    ['episodeSlug', input.episodeSlug],
    ['subtitleUrl', resolveMediaUrl(input.subtitleUrl)],
    ['subtitleLabel', input.subtitleLabel],
    ['position', input.position],
  ];

  for (const [key, value] of optional) {
    if (value !== undefined && value !== null && value !== '') params[key] = String(value);
  }

  return { pathname: '/player', params };
}
