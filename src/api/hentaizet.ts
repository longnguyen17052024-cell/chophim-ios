import {
  parseHentaizetMoviePage,
  type HentaizetMoviePage,
} from '@/lib/hentaizet-html';
import { stripHtml } from '@/lib/format';
import type {
  Episode,
  HomeResponse,
  ListResponse,
  Movie,
  MovieDetailResponse,
  SearchResponse,
  ServerGroup,
  Term,
} from '@/types/models';

export const HENTAIZET_BASE = 'https://hentaizet.com';
export const HENTAIZET_CDN = 'https://cdn.loadvid.com';

const REQUEST_HEADERS = {
  Accept: 'application/json, text/html;q=0.9, */*;q=0.8',
  'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
};

interface WpRendered {
  rendered?: string;
}

interface WpTerm {
  id: number;
  name?: string;
  slug?: string;
  taxonomy?: string;
}

interface WpPost {
  id: number;
  slug: string;
  link: string;
  date?: string;
  title?: WpRendered;
  excerpt?: WpRendered;
  content?: WpRendered;
  featured_media?: number;
  categories?: number[];
  tags?: number[];
  views?: number;
  'nam-phat-hanh'?: number[];
  studio?: number[];
  _embedded?: {
    'wp:featuredmedia'?: { source_url?: string }[];
    'wp:term'?: WpTerm[][];
  };
}

interface HentaizetListParams {
  category?: string;
  tag?: string;
  year?: string;
  page?: number;
  perPage?: number;
}

class HentaizetError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'HentaizetError';
  }
}

function queryString(query?: Record<string, string | number | undefined>) {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const encoded = params.toString();
  return encoded ? `?${encoded}` : '';
}

async function fetchText(
  path: string,
  query?: Record<string, string | number | undefined>
): Promise<{ text: string; response: Response }> {
  const url = path.startsWith('http') ? path : `${HENTAIZET_BASE}${path}`;
  const response = await fetch(`${url}${queryString(query)}`, {
    headers: REQUEST_HEADERS,
  });
  if (!response.ok) {
    throw new HentaizetError(
      `Hentaizet trả về HTTP ${response.status}.`,
      response.status
    );
  }
  return { text: await response.text(), response };
}

async function wpJson<T>(
  path: string,
  query?: Record<string, string | number | undefined>
): Promise<{ data: T; response: Response }> {
  const { text, response } = await fetchText(`/wp-json/wp/v2${path}`, {
    ...query,
    _embed: 1,
  });
  try {
    return { data: JSON.parse(text) as T, response };
  } catch {
    throw new HentaizetError('Hentaizet trả về dữ liệu không hợp lệ.', 502);
  }
}

function termsFor(post: WpPost): WpTerm[] {
  return (post._embedded?.['wp:term'] ?? []).flat();
}

function term(post: WpPost, taxonomy: string): Term | undefined {
  const item = termsFor(post).find((entry) => entry.taxonomy === taxonomy);
  if (!item?.slug) return undefined;
  return {
    id: String(item.id),
    name: stripHtml(item.name) || item.slug,
    slug: item.slug,
  };
}

function terms(post: WpPost, taxonomy: string): Term[] {
  return termsFor(post)
    .filter((entry) => entry.taxonomy === taxonomy && entry.slug)
    .map((entry) => ({
      id: String(entry.id),
      name: stripHtml(entry.name) || entry.slug || '',
      slug: entry.slug || '',
    }));
}

function cleanDescription(html?: string): string | undefined {
  if (!html) return undefined;
  const cleaned = html
    .replace(
      /<div\b[^>]*class\s*=\s*["'][^"']*partner-backlinks-container[^"']*["'][^>]*>[\s\S]*?<\/div>/gi,
      ''
    )
    .trim();
  return cleaned || undefined;
}

function mapPost(post: WpPost): Movie {
  const categories = terms(post, 'category');
  const categorySlugs = categories.map((item) => item.slug);
  const year = term(post, 'nam-phat-hanh');
  const studio = term(post, 'studio');
  const genres = terms(post, 'post_tag');
  const poster = post._embedded?.['wp:featuredmedia']?.[0]?.source_url ?? '';
  const type = categorySlugs.includes('phim-bo') ? 'series' : 'single';

  return {
    _id: `hentaizet-${post.id}`,
    name: stripHtml(post.title?.rendered) || `Phim ${post.id}`,
    slug: post.slug,
    origin_name: '',
    type,
    status: 'completed',
    poster_url: poster,
    thumb_url: poster,
    year: year ? Number.parseInt(year.name, 10) || undefined : undefined,
    view: post.views,
    content: cleanDescription(post.content?.rendered),
    category: genres,
    studio: studio ? [studio] : [],
    source: 'hentaizet',
    has_episodes: true,
  };
}

/** Popular WordPress categories exposed by Hentaizet. */
export const HENTAIZET_CATEGORIES: Term[] = [
  { id: '1', name: 'Thịnh hành', slug: 'hentai-trending' },
  { id: '2', name: 'Phim bộ', slug: 'phim-bo' },
  { id: '3', name: 'Phim lẻ', slug: 'phim-le' },
  { id: '27', name: 'Preview', slug: 'hentai-preview' },
  { id: '158', name: 'Classic', slug: 'classic' },
];

async function getPosts(
  query: Record<string, string | number | undefined>
): Promise<WpPost[]> {
  const { data } = await wpJson<WpPost[]>('/posts', query);
  return Array.isArray(data) ? data : [];
}

export async function getHentaizetHome(): Promise<HomeResponse> {
  const [trending, series, single, classic] = await Promise.all([
    getPosts({ categories: 1, per_page: 14, orderby: 'date', order: 'desc' }),
    getPosts({ categories: 2, per_page: 14, orderby: 'date', order: 'desc' }),
    getPosts({ categories: 3, per_page: 14, orderby: 'date', order: 'desc' }),
    getPosts({ categories: 158, per_page: 12, orderby: 'date', order: 'desc' }),
  ]);

  const mappedTrending = trending.map(mapPost);
  const sections = [
    { id: 'hentaizet-series', title: 'Phim bộ mới', layout: 'poster', movies: series.map(mapPost) },
    { id: 'hentaizet-single', title: 'Phim lẻ mới', layout: 'landscape', movies: single.map(mapPost) },
    { id: 'hentaizet-classic', title: 'Kinh điển', layout: 'poster', movies: classic.map(mapPost) },
  ].filter((section) => section.movies.length > 0);

  return {
    hero: mappedTrending.slice(0, 7),
    sections,
  };
}

export async function getHentaizetList(
  params: HentaizetListParams = {}
): Promise<ListResponse> {
  const perPage = params.perPage ?? 24;
  const query: Record<string, string | number | undefined> = {
    per_page: perPage,
    page: params.page ?? 1,
    orderby: 'date',
    order: 'desc',
  };
  if (params.category) query.categories = params.category;
  if (params.tag) query.tags = params.tag;
  if (params.year) query['nam-phat-hanh'] = params.year;

  const { data, response } = await wpJson<WpPost[]>('/posts', query);
  const posts = Array.isArray(data) ? data : [];
  const totalPages = Number.parseInt(
    response.headers.get('x-wp-totalpages') ?? '',
    10
  );
  const totalItems = Number.parseInt(response.headers.get('x-wp-total') ?? '', 10);
  const title =
    HENTAIZET_CATEGORIES.find((item) => item.id === params.category)?.name ??
    'Khám phá';

  return {
    status: 'success',
    title,
    items: posts.map(mapPost),
    paginate: {
      current_page: params.page ?? 1,
      total_page:
        Number.isFinite(totalPages) && totalPages > 0
          ? totalPages
          : posts.length >= perPage
            ? (params.page ?? 1) + 1
            : (params.page ?? 1),
      total_items: Number.isFinite(totalItems) ? totalItems : posts.length,
      items_per_page: perPage,
    },
  };
}

export async function searchHentaizet(query: string): Promise<SearchResponse> {
  const posts = await getPosts({ search: query, per_page: 24, orderby: 'relevance' });
  return { items: posts.map(mapPost) };
}

export async function getHentaizetTags(): Promise<Term[]> {
  const { data } = await wpJson<{ id: number; name?: string; slug?: string }[]>(
    '/tags',
    { per_page: 100, orderby: 'count', order: 'desc', hide_empty: 1 }
  );
  return (Array.isArray(data) ? data : [])
    .filter((item) => item.slug)
    .map((item) => ({
      id: String(item.id),
      name: stripHtml(item.name) || item.slug || '',
      slug: item.slug || '',
    }));
}

export async function getHentaizetMovieDetail(
  slug: string
): Promise<MovieDetailResponse> {
  const posts = await getPosts({ slug, per_page: 1 });
  const post = posts[0];
  if (!post) {
    throw new HentaizetError('Không tìm thấy phim trên Hentaizet.', 404);
  }

  const movie = mapPost(post);
  const pageUrl = post.link || `${HENTAIZET_BASE}/${slug}/`;
  let page: HentaizetMoviePage = { episodes: [] };
  try {
    const { text } = await fetchText(pageUrl);
    page = parseHentaizetMoviePage(text);
  } catch {
    // The REST data is still useful when the movie page is temporarily
    // protected by the site's bot check.
  }

  const episodes: Episode[] = page.episodes.map((episode) => {
    const playUrl = `${HENTAIZET_CDN}/videos/play/${episode.streamId}`;
    return {
      name: episode.name,
      slug: episode.streamId,
      filename: episode.streamId,
      link_embed: playUrl,
      link_m3u8: playUrl,
      stream_id: episode.streamId,
    };
  });

  const groups: ServerGroup[] = episodes.length
    ? [
        {
          server_name: 'Loadvid',
          ui_label: 'Loadvid',
          is_main_source: true,
          server_data: episodes,
        },
      ]
    : [];

  return {
    status: 'success',
    movie: {
      ...movie,
      origin_name: page.originName || movie.origin_name,
      episode_current: episodes.length ? `${episodes.length} tập` : undefined,
    },
    episodes: groups,
  };
}
