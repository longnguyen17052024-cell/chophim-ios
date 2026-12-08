// Types mirror the verified live JSON of the Chophim TV backend.
// See docs/api-reference.md at the repo root for the full contract.

export type AppSource = 'chophim' | 'hentaizet';

export interface Term {
  id: string;
  name: string;
  slug: string;
}

export interface TmdbInfo {
  id: string;
  type: string;
  season: number | null;
  vote_count: number;
  vote_average: number;
}

export interface ImdbInfo {
  id: string;
  vote_count: number;
  vote_average: number;
}

export interface Movie {
  _id: string;
  name: string;
  slug: string;
  origin_name: string;
  type: string;
  status?: string;
  poster_url: string;
  thumb_url: string;
  is_copyright?: boolean;
  sub_docquyen?: boolean;
  chieurap?: boolean;
  trailer_url?: string;
  time?: string;
  episode_current?: string;
  episode_total?: string;
  quality?: string;
  lang?: string;
  notify?: string;
  showtimes?: string;
  year?: number;
  view?: number;
  actor?: string[];
  director?: string[];
  category?: Term[];
  country?: Term[];
  studio?: Term[];
  tmdb?: TmdbInfo;
  imdb?: ImdbInfo;
  source?: AppSource;
  has_episodes?: boolean;
  logo_url?: string;
  content?: string;
}

export interface Subtitle {
  id: string;
  label: string;
  language: string;
  url: string;
  format: string;
  originalName: string;
}

export interface Episode {
  name: string;
  slug: string;
  filename: string;
  link_embed: string;
  link_m3u8: string;
  stream_id?: string;
  thumbnail_vtt?: string;
  hls_proxy_enabled?: boolean;
  hls_proxy_allowed_host?: string | null;
  subtitles?: Subtitle[];
}

export interface ServerGroup {
  server_name: string;
  ui_label?: string;
  original_server_name?: string;
  fetch_server_id?: string;
  is_main_source?: boolean;
  server_data: Episode[];
}

export interface Section {
  id: string;
  title: string;
  layout: string;
  movies: Movie[];
}

export interface HomeResponse {
  hero: Movie[];
  sections: Section[];
}

export interface MovieDetailResponse {
  status: string;
  movie: Movie;
  episodes: ServerGroup[];
}

export interface SearchResponse {
  items: Movie[];
  fuzzy?: boolean;
}

export interface Paginate {
  current_page: number;
  total_page: number;
  total_items: number;
  items_per_page: number;
}

export interface ListResponse {
  status: string;
  title: string;
  items: Movie[];
  paginate: Paginate;
}

export interface AppVersionResponse {
  platform: string;
  updateAvailable: boolean;
  forceUpdate: boolean;
  latestVersion: string;
  latestVersionCode: number;
  latestVersionName: string;
  minSupportedVersionCode: number;
  updateUrl: string;
  message: string;
  releaseNotes: string[];
}
