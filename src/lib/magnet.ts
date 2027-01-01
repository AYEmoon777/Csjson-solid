export interface ParsedMagnetLink {
  /** Normalized pure magnet URI (`magnet:?xt=urn:btih:...`) */
  magnetUri: string;
  /** Original raw URL found in the page (may be a keepshare/gateway wrapper) */
  rawUrl: string;
  /** Extracted lowercase hex/base32 InfoHash (empty string if missing) */
  infoHash: string;
  /** Decoded display name (`dn=`) if present */
  displayName: string;
  /** Tracker URLs (`tr=`) */
  trackers: string[];
  /** True when the original URL was wrapped in an HTTP gateway such as keepshare.org */
  isWrapped: boolean;
  /** Gateway hostname when wrapped (e.g. `keepshare.org`) */
  wrapperHost?: string;
}

const MAGNET_DETECT_RE = /(?:^magnet:|\/magnet:|[?&]xt=urn:btih:)/i;
const MAGNET_SCHEME_EXTRACT_RE = /magnet:\?[^"'\s<>\\#]+/gi;
const WRAPPED_MAGNET_URL_RE = /https?:\\?\/\\?\/[^"'\s<>]+?\/magnet:\?[^"'\s<>\\#]+/gi;

/**
 * Returns true if the URL is a direct `magnet:` URI or an HTTP gateway wrapping one
 * (such as `https://keepshare.org/<id>/magnet:?xt=urn:btih:...`).
 */
export function isMagnetLink(rawUrl?: string | null): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  return MAGNET_DETECT_RE.test(trimmed);
}

/**
 * Unwraps a direct or gateway-wrapped magnet URL into a clean `magnet:?...` URI.
 * Returns null if the input does not contain a valid magnet URI with `xt=urn:btih:` or `btmh:`.
 */
export function extractMagnetUri(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const cleaned = rawUrl
    .replace(/\\\//g, '/')
    .replace(/&amp;/gi, '&')
    .trim();
  if (!cleaned) return null;

  let candidate = '';
  const directIdx = cleaned.toLowerCase().indexOf('magnet:?');
  if (directIdx >= 0) {
    candidate = cleaned.slice(directIdx);
  } else {
    try {
      const dec = decodeURIComponent(cleaned);
      const decIdx = dec.toLowerCase().indexOf('magnet:?');
      if (decIdx >= 0) {
        candidate = dec.slice(decIdx);
      }
    } catch {
      return null;
    }
  }
  if (!candidate) return null;
  // Strip trailing quotes/angle brackets/fragment if embedded in scraped HTML/JS
  candidate = candidate.replace(/["'<>\\]+.*$/, '').trim();
  if (!/[?&]xt=urn:(?:btih|btmh):/i.test(candidate)) return null;
  return candidate;
}

/**
 * Parses a magnet URI or wrapped gateway URL into structured metadata for UI badges & playback.
 */
export function parseMagnetInfo(rawUrl?: string | null): ParsedMagnetLink | null {
  if (!rawUrl) return null;
  const cleanedRaw = rawUrl
    .replace(/\\\//g, '/')
    .replace(/&amp;/gi, '&')
    .trim();
  const magnetUri = extractMagnetUri(cleanedRaw);
  if (!magnetUri) return null;

  const isWrapped = /^https?:\/\//i.test(cleanedRaw);
  let wrapperHost: string | undefined;
  if (isWrapped) {
    try {
      wrapperHost = new URL(cleanedRaw).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      wrapperHost = undefined;
    }
  }

  let infoHash = '';
  let displayName = '';
  const trackers: string[] = [];

  const qIdx = magnetUri.indexOf('?');
  const query = qIdx >= 0 ? magnetUri.slice(qIdx + 1) : '';
  const params = new URLSearchParams(query);

  const xtValues = params.getAll('xt');
  for (const xt of xtValues) {
    const m = /^urn:(?:btih|btmh):([a-z0-9]+)$/i.exec(xt.trim());
    if (m?.[1]) {
      infoHash = m[1].toLowerCase();
      break;
    }
  }

  const dn = params.get('dn');
  if (dn) {
    displayName = dn.replace(/\+/g, ' ').trim();
  }

  for (const tr of params.getAll('tr')) {
    const trimmedTr = tr.trim();
    if (trimmedTr && !trackers.includes(trimmedTr)) {
      trackers.push(trimmedTr);
    }
  }

  return {
    magnetUri,
    rawUrl: cleanedRaw,
    infoHash,
    displayName,
    trackers: trackers.slice(0, 12),
    isWrapped,
    ...(wrapperHost ? { wrapperHost } : {}),
  };
}

/**
 * Scans HTML/JS content for direct and gateway-wrapped magnet links (e.g. keepshare.org).
 * Deduplicates by InfoHash while preferring wrapped gateway URLs when available so the user
 * can open either the cloud preview gateway or the native magnet player.
 */
export function extractMagnetLinksFromHtml(html: string, maxItems = 6): ParsedMagnetLink[] {
  if (!html || !/magnet:/i.test(html)) return [];

  const byKey = new Map<string, ParsedMagnetLink>();

  const register = (raw: string) => {
    const parsed = parseMagnetInfo(raw);
    if (!parsed) return;
    const dedupeKey = parsed.infoHash || parsed.magnetUri.toLowerCase();
    const existing = byKey.get(dedupeKey);
    if (!existing) {
      byKey.set(dedupeKey, parsed);
      return;
    }
    // Prefer wrapped HTTP gateway URL so users get both native magnet & in-app cloud preview
    if (!existing.isWrapped && parsed.isWrapped) {
      byKey.set(dedupeKey, {
        ...parsed,
        displayName: parsed.displayName || existing.displayName,
        trackers: parsed.trackers.length >= existing.trackers.length ? parsed.trackers : existing.trackers,
      });
    } else if (!existing.displayName && parsed.displayName) {
      existing.displayName = parsed.displayName;
    }
  };

  // 1. Wrapped HTTP magnet gateways (e.g. https://keepshare.org/xxxx/magnet:?xt=...)
  const wrappedMatches = html.match(WRAPPED_MAGNET_URL_RE);
  if (wrappedMatches) {
    for (const raw of wrappedMatches.slice(0, 24)) {
      register(raw);
    }
  }

  // 2. Direct magnet:? URIs
  const directMatches = html.match(MAGNET_SCHEME_EXTRACT_RE);
  if (directMatches) {
    for (const raw of directMatches.slice(0, 24)) {
      register(raw);
    }
  }

  return Array.from(byKey.values()).slice(0, maxItems);
}

/**
 * Builds a zero-install Webtor online streaming URL for a magnet link.
 * Opened inside the built-in browser when no native torrent/cloud player is installed.
 */
export function buildWebtorPlayUrl(magnetUri: string): string {
  const clean = extractMagnetUri(magnetUri) || magnetUri.trim();
  return `https://webtor.io/#/show?magnet=${encodeURIComponent(clean)}`;
}

/**
 * Short human-readable label for a magnet route chip.
 */
export function formatShortInfoHash(infoHash?: string): string {
  const h = (infoHash || '').trim();
  if (!h) return '';
  if (h.length <= 12) return h.toUpperCase();
  return `${h.slice(0, 6).toUpperCase()}…${h.slice(-4).toUpperCase()}`;
}
