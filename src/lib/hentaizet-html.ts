import { stripHtml } from '@/lib/format';

export interface HentaizetEpisode {
  streamId: string;
  name: string;
  active: boolean;
}

export interface HentaizetMoviePage {
  originName?: string;
  episodes: HentaizetEpisode[];
}

function attribute(tag: string, name: string): string | undefined {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
  );
  return match?.[1] ?? match?.[2];
}

function streamIdFromPlayUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const match = url.match(/\/videos\/play\/([A-Za-z0-9_-]+)/i);
  return match?.[1];
}

/**
 * Hentaizet renders the episode picker as <li data-url="<loadvid hash>"
 * data-name="Tập N">. There is no public REST field for that list, so parse
 * the movie page the same way the website builds its player.
 */
export function parseHentaizetMoviePage(html: string): HentaizetMoviePage {
  const episodes: HentaizetEpisode[] = [];
  const seen = new Set<string>();
  const itemPattern = /<li\b([^>]*\bdata-url\s*=\s*(?:"[^"]*"|'[^']*')[^>]*)>([\s\S]*?)<\/li>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemPattern.exec(html)) !== null) {
    const tag = match[1] ?? '';
    const streamId = attribute(tag, 'data-url')?.trim();
    if (!streamId || seen.has(streamId)) continue;
    seen.add(streamId);
    const name =
      stripHtml(attribute(tag, 'data-name') ?? '') ||
      stripHtml(match[2] ?? '') ||
      `Tập ${episodes.length + 1}`;
    const active =
      /\bclass\s*=\s*(?:"[^"]*\bactive\b[^"]*"|'[^']*\bactive\b[^']*')/i.test(tag);
    episodes.push({ streamId, name, active });
  }

  // Some posts use a single embedded player without an episode list.
  if (episodes.length === 0) {
    const iframe = html.match(
      /<iframe\b[^>]*\bid\s*=\s*["']anime4k-main-player["'][^>]*>/i
    )?.[0];
    const streamId = streamIdFromPlayUrl(attribute(iframe ?? '', 'src'));
    if (streamId) {
      episodes.push({ streamId, name: 'Tập 1', active: true });
    }
  }

  const originalBlock = html.match(
    /<h3\b[^>]*class\s*=\s*["'][^"']*movie-original-title[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i
  )?.[1];
  const original = stripHtml(originalBlock)
    .replace(/^Tên\s*Gốc\s*:\s*/i, '')
    .trim();

  return {
    originName: original || undefined,
    episodes,
  };
}
