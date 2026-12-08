import { getHome, getMovieDetail, searchMovies } from '@/api/chophim';
import { getHentaizetHome, getHentaizetMovieDetail, searchHentaizet } from '@/api/hentaizet';
import type {
  AppSource,
  HomeResponse,
  Movie,
  MovieDetailResponse,
  SearchResponse,
} from '@/types/models';

function sourceMovie(movie: Movie, source: AppSource): Movie {
  return { ...movie, source };
}

function sourceHome(data: HomeResponse, source: AppSource): HomeResponse {
  return {
    hero: (data.hero ?? []).map((movie) => sourceMovie(movie, source)),
    sections: (data.sections ?? []).map((section) => ({
      ...section,
      movies: (section.movies ?? []).map((movie) => sourceMovie(movie, source)),
    })),
  };
}

function sourceDetail(data: MovieDetailResponse, source: AppSource): MovieDetailResponse {
  return {
    ...data,
    movie: sourceMovie(data.movie, source),
    episodes: (data.episodes ?? []).map((group) => ({
      ...group,
      server_data: (group.server_data ?? []).map((episode) => ({ ...episode })),
    })),
  };
}

export function getHomeForSource(source: AppSource): Promise<HomeResponse> {
  if (source === 'hentaizet') return getHentaizetHome();
  return getHome().then((data) => sourceHome(data, source));
}

export function getMovieDetailForSource(
  source: AppSource,
  slug: string
): Promise<MovieDetailResponse> {
  if (source === 'hentaizet') return getHentaizetMovieDetail(slug);
  return getMovieDetail(slug).then((data) => sourceDetail(data, source));
}

export function searchForSource(
  source: AppSource,
  query: string
): Promise<SearchResponse> {
  if (source === 'hentaizet') return searchHentaizet(query);
  return searchMovies(query).then((data) => ({
    ...data,
    items: (data.items ?? []).map((movie) => sourceMovie(movie, source)),
  }));
}
