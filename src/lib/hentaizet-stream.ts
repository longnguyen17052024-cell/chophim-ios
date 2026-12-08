import ChophimHls from '../../modules/chophim-hls';
import { HENTAIZET_CDN } from '@/api/hentaizet';

const LOADVID_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
};

export interface HentaizetStream {
  /** Loopback HLS URL that AVPlayer can load. */
  url: string;
  /** Native proxy session that owns the seeded manifest. */
  session: string;
  manifest: string;
  baseURL: string;
}

function streamIdFromUrl(url: string): string | undefined {
  return url.match(/\/videos\/play\/([A-Za-z0-9_-]+)/i)?.[1];
}

function firstManifestURL(manifest: string): string | undefined {
  for (const line of manifest.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    return trimmed;
  }
  return undefined;
}

export function hentaizetStreamId(streamId?: string, url?: string): string {
  return streamId?.trim() || streamIdFromUrl(url ?? '') || '';
}

/**
 * Resolve a Loadvid token into the real HLS playlist and seed it into the
 * native loopback proxy. Loadvid normally returns this playlist to hls.js as a
 * blob URL, which AVPlayer cannot consume.
 */
export async function resolveHentaizetStream(
  streamId: string,
  embedUrl?: string
): Promise<HentaizetStream> {
  const id = streamId.trim();
  if (!id) throw new Error('Tập phim không có mã luồng Loadvid.');

  if (!ChophimHls?.registerManifest) {
    throw new Error('Tính năng phát Hentaizet chỉ hỗ trợ trên bản iOS native.');
  }

  const pageUrl = embedUrl?.trim() || `${HENTAIZET_CDN}/videos/play/${id}`;
  const page = await fetch(pageUrl, {
    headers: {
      ...LOADVID_HEADERS,
      Referer: 'https://hentaizet.com/',
    },
  });
  if (!page.ok) {
    throw new Error(`Không tải được trang phát Loadvid (HTTP ${page.status}).`);
  }
  const html = await page.text();

  const token = html.match(/videoToken:\s*'([^']+)'/s)?.[1];
  const hash = html.match(/videoHash:\s*'([^']+)'/s)?.[1] ?? id;
  const csrf = html.match(/name="csrf-token"\s+content="([^"]+)"/)?.[1] ?? '';

  if (!token) {
    throw new Error('Không tìm thấy token phát của Loadvid.');
  }

  const response = await fetch(`${HENTAIZET_CDN}/videos/resolve-token`, {
    method: 'POST',
    headers: {
      ...LOADVID_HEADERS,
      Accept: 'application/vnd.apple.mpegurl,*/*',
      'Content-Type': 'application/json',
      Origin: HENTAIZET_CDN,
      Referer: pageUrl,
      ...(csrf ? { 'X-CSRF-TOKEN': csrf } : {}),
    },
    body: JSON.stringify({ token, hash }),
  });

  if (!response.ok) {
    throw new Error(`Loadvid từ chối yêu cầu phát (HTTP ${response.status}).`);
  }

  const manifest = await response.text();
  if (!manifest.includes('#EXTM3U')) {
    throw new Error('Loadvid trả về playlist không hợp lệ.');
  }

  const firstURL = firstManifestURL(manifest);
  let baseURL = `${HENTAIZET_CDN}/`;
  if (firstURL) {
    try {
      baseURL = new URL(firstURL, baseURL).toString();
    } catch {
      // Keep the CDN root as a safe fallback for relative manifest entries.
    }
  }

  const registered = ChophimHls.registerManifest(manifest, baseURL, {
    'User-Agent': LOADVID_HEADERS['User-Agent'],
    Accept: '*/*',
    'Accept-Language': LOADVID_HEADERS['Accept-Language'],
    Referer: pageUrl,
  });

  return {
    url: registered.url,
    session: registered.session,
    manifest,
    baseURL,
  };
}

export function releaseHentaizetStream(session: string | null | undefined) {
  if (!session || !ChophimHls?.releaseSession) return;
  try {
    ChophimHls.releaseSession(session);
  } catch {
    // The session may already be gone after a fast refresh or app restart.
  }
}
