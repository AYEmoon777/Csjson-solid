import { analyzeHtmlDocument } from './extractor.ts';
import { extractHydratedCatalogFromHtml } from './ssrHydrationCatalog.ts';

export type CatalogItemSource =
  | 'pikpak-api'
  | 'nuxt-data'
  | 'next-data'
  | 'json-ld'
  | 'embedded-json'
  | 'spa-dom'
  | 'html-cards';

export interface CatalogVideoItem {
  id: string;
  title: string;
  detailUrl: string;
  posterUrl?: string;
  posterFallbacks?: string[];
  streamUrl?: string;
  streamType?: 'hls' | 'mp4' | 'dash';
  durationSeconds?: number;
  durationLabel?: string;
  sizeBytes?: number;
  sizeLabel?: string;
  badge?: string;
  isFolder?: boolean;
  folderId?: string;
  shareId?: string;
  source: CatalogItemSource;
}

export interface PikPakShareTarget {
  shareId: string;
  parentId?: string;
  folderChain: string[];
  origin: string;
}

export interface CatalogBreadcrumb {
  id?: string;
  label: string;
  url: string;
}

export interface MultiVideoCatalogMeta {
  title?: string;
  totalCount?: number;
  previewLimitSeconds?: number;
  sourceKind?: CatalogItemSource;
  isStreaming: boolean;
  hasMore: boolean;
  breadcrumbs?: CatalogBreadcrumb[];
  error?: string;
}

export interface CatalogFetchResponse {
  finalUrl: string;
  status: number;
  body: string;
}

export type CatalogFetcher = (
  url: string,
  options?: {
    referer?: string;
    accept?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  }
) => Promise<CatalogFetchResponse | null>;

const VIDEO_EXT_RE = /\.(?:mp4|mkv|m3u8|webm|mov|avi|flv|ts|wmv|m4v|mpg|mpeg)(?:$|[?#])/i;
const PIKPAK_SHARE_HOST_RE = /(?:^|\.)mypikpak\.com$/i;
const NON_MEDIA_EXT_RE =
  /\.(?:txt|nfo|srt|ass|ssa|vtt|sub|idx|url|lnk|html?|pdf|docx?|xlsx?|zip|rar|7z|tar|gz|jpg|jpeg|png|webp|gif|bmp|svg|ico|mp3|flac|wav|aac|m4a|apk|exe|dmg)$/i;

export function formatCatalogSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.floor(bytes)} B`;
}

export function formatCatalogDuration(seconds?: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

function parsePositiveNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === 'string' && /^\d+(?:\.\d+)?$/.test(raw.trim())) {
    const num = Number(raw.trim());
    if (Number.isFinite(num) && num > 0) return num;
  }
  return undefined;
}

function inferStreamTypeFromUrl(url: string): 'hls' | 'mp4' | 'dash' | undefined {
  if (/\.m3u8(?:$|[?#&])|\/hls\//i.test(url)) return 'hls';
  if (/\.mpd(?:$|[?#&])/i.test(url)) return 'dash';
  if (/\.(?:mp4|m4v|mov|webm)(?:$|[?#&])|mypikpak\.com\/download/i.test(url)) return 'mp4';
  return undefined;
}

/**
 * Parses a PikPak public share link such as:
 *   https://mypikpak.com/s/<shareId>
 *   https://mypikpak.com/s/<shareId>/<folderA>/<folderB>
 */
export function parsePikPakShareUrl(rawUrl: string): PikPakShareTarget | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (!PIKPAK_SHARE_HOST_RE.test(parsed.hostname)) return null;
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2 || segments[0].toLowerCase() !== 's') return null;

  const shareId = decodeURIComponent(segments[1]).trim();
  if (!shareId || !/^[a-zA-Z0-9_-]{6,80}$/.test(shareId)) return null;

  const folderChain = segments
    .slice(2)
    .map((s) => decodeURIComponent(s).trim())
    .filter((s) => /^[a-zA-Z0-9_-]{4,96}$/.test(s));

  return {
    shareId,
    ...(folderChain.length > 0 ? { parentId: folderChain[folderChain.length - 1] } : {}),
    folderChain,
    origin: parsed.origin,
  };
}

export function buildPikPakShareBreadcrumbs(target: PikPakShareTarget): CatalogBreadcrumb[] {
  const crumbs: CatalogBreadcrumb[] = [
    {
      label: '根目录',
      url: `${target.origin}/s/${encodeURIComponent(target.shareId)}`,
    },
  ];
  let path = `${target.origin}/s/${encodeURIComponent(target.shareId)}`;
  for (let i = 0; i < target.folderChain.length; i++) {
    const id = target.folderChain[i];
    path += `/${encodeURIComponent(id)}`;
    crumbs.push({
      id,
      label: target.folderChain.length > 1 && i < target.folderChain.length - 1 ? `目录 ${i + 1}` : '当前目录',
      url: path,
    });
  }
  return crumbs;
}

export function buildPikPakShareDetailApiUrl(target: {
  shareId: string;
  parentId?: string;
  pageToken?: string;
  limit?: number;
  passCodeToken?: string;
}): string {
  const params = new URLSearchParams();
  params.set('share_id', target.shareId);
  params.set('limit', String(Math.max(10, Math.min(100, target.limit ?? 100))));
  params.set('with_audit', 'true');
  params.set('thumbnail_size', 'SIZE_MEDIUM');
  if (target.parentId) {
    params.set('parent_id', target.parentId);
  }
  if (target.pageToken) {
    params.set('page_token', target.pageToken);
  }
  if (target.passCodeToken) {
    params.set('pass_code_token', target.passCodeToken);
  }
  return `https://api-drive.mypikpak.com/drive/v1/share/detail?${params.toString()}`;
}

export function buildPikPakShareItemUrl(
  target: PikPakShareTarget,
  itemId: string,
  kind: 'folder' | 'file'
): string {
  const base = `${target.origin}/s/${encodeURIComponent(target.shareId)}`;
  const prefix =
    target.folderChain.length > 0
      ? `/${target.folderChain.map((s) => encodeURIComponent(s)).join('/')}`
      : '';
  // If we are entering a child folder or file, append its id (avoid duplicating parentId)
  if (kind === 'folder' && target.parentId === itemId) {
    return `${base}${prefix}`;
  }
  return `${base}${prefix}/${encodeURIComponent(itemId)}`;
}

export function isLikelyMultiVideoListingUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  if (parsePikPakShareUrl(trimmed)) return true;
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const p = u.pathname.toLowerCase();
    return /\/(?:s|share|folder|dir|list|catalog|videos?|movies?|category|tag|playlist)\b/.test(p);
  } catch {
    return false;
  }
}

function pickBestPikPakMediaStream(file: Record<string, unknown>): {
  streamUrl?: string;
  streamType?: 'hls' | 'mp4' | 'dash';
} {
  const medias = Array.isArray(file.medias) ? file.medias : [];
  for (const media of medias) {
    if (!media || typeof media !== 'object') continue;
    const mObj = media as Record<string, unknown>;
    const linkObj =
      mObj.link && typeof mObj.link === 'object' ? (mObj.link as Record<string, unknown>) : null;
    const url = typeof linkObj?.url === 'string' ? linkObj.url.trim() : '';
    if (/^https?:\/\//i.test(url)) {
      return { streamUrl: url, streamType: inferStreamTypeFromUrl(url) || 'mp4' };
    }
  }
  const webContent =
    typeof file.web_content_link === 'string' ? file.web_content_link.trim() : '';
  if (/^https?:\/\//i.test(webContent)) {
    return {
      streamUrl: webContent,
      streamType: inferStreamTypeFromUrl(webContent) || 'mp4',
    };
  }
  return {};
}

export function parsePikPakShareApiPayload(
  payload: unknown,
  shareTarget: PikPakShareTarget
): {
  items: CatalogVideoItem[];
  nextPageToken?: string;
  totalCount?: number;
  error?: string;
} {
  if (!payload || typeof payload !== 'object') {
    return { items: [] };
  }
  const obj = payload as Record<string, unknown>;
  if (typeof obj.error === 'string' && obj.error.trim()) {
    const desc =
      typeof obj.error_description === 'string' && obj.error_description.trim()
        ? obj.error_description.trim()
        : obj.error.trim();
    return { items: [], error: desc };
  }

  const rawFiles = Array.isArray(obj.files)
    ? obj.files
    : Array.isArray(obj.items)
      ? obj.items
      : [];
  const nextPageToken =
    typeof obj.next_page_token === 'string' && obj.next_page_token.trim()
      ? obj.next_page_token.trim()
      : undefined;
  const totalCount = parsePositiveNumber(obj.total_count ?? obj.totalCount);

  const items: CatalogVideoItem[] = [];
  for (const raw of rawFiles) {
    if (!raw || typeof raw !== 'object') continue;
    const f = raw as Record<string, unknown>;
    const id = typeof f.id === 'string' ? f.id.trim() : '';
    const title = typeof f.name === 'string' ? f.name.trim() : '';
    if (!id || !title) continue;

    const kindStr = typeof f.kind === 'string' ? f.kind.toLowerCase() : '';
    const mimeStr = typeof f.mime_type === 'string' ? f.mime_type.toLowerCase() : '';
    const extStr = typeof f.file_extension === 'string' ? f.file_extension.trim() : '';
    const isFolder = kindStr.includes('folder');
    const isVideo =
      mimeStr.startsWith('video/') ||
      VIDEO_EXT_RE.test(title) ||
      VIDEO_EXT_RE.test(extStr.startsWith('.') ? extStr : `.${extStr}`);

    if (!isFolder && !isVideo && NON_MEDIA_EXT_RE.test(title)) {
      continue;
    }

    const params =
      f.params && typeof f.params === 'object' ? (f.params as Record<string, unknown>) : null;
    const sizeBytes = parsePositiveNumber(f.size) ?? (params ? parsePositiveNumber(params.total_size) : undefined);
    const durationSeconds = params ? parsePositiveNumber(params.duration) : undefined;
    const thumb =
      typeof f.thumbnail_link === 'string' && /^https?:\/\//i.test(f.thumbnail_link.trim())
        ? f.thumbnail_link.trim()
        : '';
    const posterFallbacks: string[] = [];
    if (typeof f.icon_link === 'string' && /^https?:\/\//i.test(f.icon_link.trim()) && f.icon_link.trim() !== thumb) {
      // Only use icon as last-resort fallback if it's a real image path (skip tiny generic mime icons)
      if (!/\/icons?\//i.test(f.icon_link)) {
        posterFallbacks.push(f.icon_link.trim());
      }
    }

    const { streamUrl, streamType } = isFolder ? {} : pickBestPikPakMediaStream(f);
    const sizeLabel = formatCatalogSize(sizeBytes);
    const durationLabel = formatCatalogDuration(durationSeconds);
    const badgeParts: string[] = [];
    if (isFolder) {
      badgeParts.push('目录');
    } else if (extStr) {
      badgeParts.push(extStr.replace(/^\./, '').toUpperCase());
    } else {
      const m = title.match(/\.([a-z0-9]{2,5})$/i);
      if (m) badgeParts.push(m[1].toUpperCase());
    }
    if (sizeLabel) badgeParts.push(sizeLabel);

    items.push({
      id,
      title,
      detailUrl: buildPikPakShareItemUrl(shareTarget, id, isFolder ? 'folder' : 'file'),
      ...(thumb ? { posterUrl: thumb } : {}),
      ...(posterFallbacks.length > 0 ? { posterFallbacks } : {}),
      ...(streamUrl ? { streamUrl } : {}),
      ...(streamType ? { streamType } : {}),
      ...(durationSeconds ? { durationSeconds } : {}),
      ...(durationLabel ? { durationLabel } : {}),
      ...(sizeBytes ? { sizeBytes } : {}),
      ...(sizeLabel ? { sizeLabel } : {}),
      badge: badgeParts.join(' · ') || (isFolder ? '目录' : '视频'),
      isFolder,
      ...(isFolder ? { folderId: id } : {}),
      shareId: shareTarget.shareId,
      source: 'pikpak-api',
    });
  }

  return {
    items: dedupeCatalogItems(items),
    ...(nextPageToken ? { nextPageToken } : {}),
    ...(totalCount ? { totalCount: Math.floor(totalCount) } : {}),
  };
}

export function dedupeCatalogItems(items: CatalogVideoItem[]): CatalogVideoItem[] {
  const map = new Map<string, CatalogVideoItem>();
  for (const item of items) {
    if (!item || !item.title.trim()) continue;
    const key = item.id
      ? `${item.isFolder ? 'dir' : 'vid'}:${item.id}`
      : `${item.detailUrl.toLowerCase()}|${item.title.trim().toLowerCase()}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, item);
      continue;
    }
    map.set(key, {
      ...prev,
      ...item,
      posterUrl: prev.posterUrl || item.posterUrl,
      streamUrl: prev.streamUrl || item.streamUrl,
      streamType: prev.streamType || item.streamType,
      durationSeconds: prev.durationSeconds || item.durationSeconds,
      durationLabel: prev.durationLabel || item.durationLabel,
      sizeBytes: prev.sizeBytes || item.sizeBytes,
      sizeLabel: prev.sizeLabel || item.sizeLabel,
    });
  }
  return Array.from(map.values());
}

export function paginateCatalogItems<T>(
  items: T[],
  requestedPage: number,
  pageSize: number
): {
  items: T[];
  page: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  total: number;
} {
  const total = items.length;
  const safeSize = Math.max(1, Math.min(120, Math.floor(pageSize || 20)));
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const page = Math.max(1, Math.min(totalPages, Math.floor(requestedPage || 1)));
  const startIndex = (page - 1) * safeSize;
  const endIndex = Math.min(total, startIndex + safeSize);
  return {
    items: items.slice(startIndex, endIndex),
    page,
    totalPages,
    startIndex,
    endIndex,
    total,
  };
}

function makeStableItemId(url: string, title: string, idx: number): string {
  try {
    const u = new URL(url);
    const segs = u.pathname.split('/').filter(Boolean);
    const last = segs[segs.length - 1];
    if (last && /^[a-zA-Z0-9_-]{5,96}$/.test(last)) {
      return last;
    }
  } catch {
    // ignore
  }
  return `cat-${idx}-${title.slice(0, 16).replace(/\s+/g, '')}`;
}

/**
 * Extracts a multi-video catalog from any HTML document:
 * 1) Reuses `extractHydratedCatalogFromHtml` (Nuxt 3 `__NUXT_DATA__`, Next.js `__NEXT_DATA__`,
 *    JSON-LD ItemList, embedded JSON state, SPA no-href DOM).
 * 2) Falls back to `analyzeHtmlDocument` for standard video homepages & listing pages.
 */
export function extractMultiVideoCatalogFromHtml(
  html: string,
  pageUrl: string,
  options?: { maxItems?: number }
): {
  items: CatalogVideoItem[];
  title?: string;
  totalCount?: number;
  previewLimitSeconds?: number;
  sourceKind?: CatalogItemSource;
} {
  const maxItems = options?.maxItems ?? 500;
  if (!html || !html.trim()) return { items: [] };

  const shareTarget = parsePikPakShareUrl(pageUrl);
  const hydrated = extractHydratedCatalogFromHtml(html, pageUrl, { maxItems });
  if (hydrated.items.length >= 2) {
    const items: CatalogVideoItem[] = hydrated.items.map((it, idx) => {
      const badge = it.badge || '';
      const isFolder = /目录/.test(badge);
      const id = makeStableItemId(it.url, it.title, idx);
      return {
        id,
        title: it.title,
        detailUrl: it.url,
        ...(it.posterUrl ? { posterUrl: it.posterUrl } : {}),
        ...(badge ? { badge } : {}),
        ...(isFolder ? { isFolder: true, folderId: id } : {}),
        ...(shareTarget ? { shareId: shareTarget.shareId } : {}),
        source: (hydrated.sourceKind || 'embedded-json') as CatalogItemSource,
      };
    });
    return {
      items: dedupeCatalogItems(items),
      ...(hydrated.pageTitle ? { title: hydrated.pageTitle } : {}),
      ...(hydrated.totalCount ? { totalCount: hydrated.totalCount } : {}),
      ...(hydrated.previewLimitSeconds ? { previewLimitSeconds: hydrated.previewLimitSeconds } : {}),
      sourceKind: (hydrated.sourceKind || 'embedded-json') as CatalogItemSource,
    };
  }

  try {
    const profile = analyzeHtmlDocument(html, pageUrl);
    if (profile.sampleItems.length >= 2) {
      const items: CatalogVideoItem[] = profile.sampleItems.slice(0, maxItems).map((it, idx) => {
        const id = makeStableItemId(it.url, it.title, idx);
        return {
          id,
          title: it.title,
          detailUrl: it.url,
          ...(it.posterUrl ? { posterUrl: it.posterUrl } : {}),
          ...(it.badge ? { badge: it.badge } : {}),
          source: 'html-cards',
        };
      });
      return {
        items: dedupeCatalogItems(items),
        title: profile.name || hydrated.pageTitle,
        totalCount: Math.max(profile.matchedCardCount || 0, items.length),
        sourceKind: 'html-cards',
      };
    }
  } catch {
    // ignore HTML analyzer errors on malformed pages
  }

  return {
    items: [],
    ...(hydrated.pageTitle ? { title: hydrated.pageTitle } : {}),
  };
}

function emitInProgressiveChunks(
  items: CatalogVideoItem[],
  baseMeta: Omit<MultiVideoCatalogMeta, 'isStreaming' | 'hasMore'>,
  onBatch: (items: CatalogVideoItem[], meta: MultiVideoCatalogMeta) => void,
  signal?: AbortSignal,
  chunkSize = 18
): void {
  if (items.length <= chunkSize) {
    if (signal?.aborted) return;
    onBatch(items, {
      ...baseMeta,
      isStreaming: false,
      hasMore: false,
    });
    return;
  }
  const acc: CatalogVideoItem[] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    if (signal?.aborted) return;
    acc.push(...items.slice(i, i + chunkSize));
    const isLast = i + chunkSize >= items.length;
    onBatch([...acc], {
      ...baseMeta,
      isStreaming: !isLast,
      hasMore: !isLast,
    });
  }
}

/**
 * Progressively discovers and streams multi-video listings (PikPak shared folders via
 * paginated public share API with SSR/DOM fallback, plus general video homepages/lists).
 */
export async function streamMultiVideoCatalog(
  pageUrl: string,
  fetcher: CatalogFetcher,
  options: {
    onBatch: (items: CatalogVideoItem[], meta: MultiVideoCatalogMeta) => void;
    onBrowserHtmlFallback?: (url: string) => Promise<{ html: string; finalUrl?: string } | null>;
    maxApiPages?: number;
    maxItems?: number;
    signal?: AbortSignal;
  }
): Promise<{ items: CatalogVideoItem[]; meta: MultiVideoCatalogMeta }> {
  const { onBatch, onBrowserHtmlFallback, signal } = options;
  const maxApiPages = Math.max(1, Math.min(8, options.maxApiPages ?? 5));
  const maxItems = Math.max(20, Math.min(600, options.maxItems ?? 500));
  const shareTarget = parsePikPakShareUrl(pageUrl);
  const breadcrumbs = shareTarget ? buildPikPakShareBreadcrumbs(shareTarget) : undefined;

  let collected: CatalogVideoItem[] = [];
  let lastMeta: MultiVideoCatalogMeta = {
    isStreaming: false,
    hasMore: false,
    ...(breadcrumbs ? { breadcrumbs } : {}),
  };

  const emit = (items: CatalogVideoItem[], meta: MultiVideoCatalogMeta) => {
    if (signal?.aborted) return;
    collected = items;
    lastMeta = meta;
    onBatch(items, meta);
  };

  // Strategy 1: PikPak public share detail API with streaming page-by-page emission
  if (shareTarget) {
    emit([], {
      title: 'PikPak 共享目录',
      sourceKind: 'pikpak-api',
      isStreaming: true,
      hasMore: true,
      breadcrumbs,
    });

    let pageToken: string | undefined;
    let totalCount: number | undefined;
    let apiWorked = false;
    let apiError: string | undefined;

    for (let pageIdx = 0; pageIdx < maxApiPages; pageIdx++) {
      if (signal?.aborted) return { items: collected, meta: { ...lastMeta, isStreaming: false } };
      const apiUrl = buildPikPakShareDetailApiUrl({
        shareId: shareTarget.shareId,
        parentId: shareTarget.parentId,
        pageToken,
        limit: 100,
      });
      try {
        const res = await fetcher(apiUrl, {
          referer: `${shareTarget.origin}/`,
          accept: 'application/json, text/plain, */*',
          timeoutMs: 9000,
          signal,
        });
        if (!res || res.status < 200 || res.status >= 400 || !res.body?.trim()) {
          break;
        }
        const parsed = JSON.parse(res.body);
        const pageData = parsePikPakShareApiPayload(parsed, shareTarget);
        if (pageData.error) {
          apiError = pageData.error;
          break;
        }
        if (pageData.totalCount && (!totalCount || pageData.totalCount > totalCount)) {
          totalCount = pageData.totalCount;
        }
        if (pageData.items.length > 0) {
          apiWorked = true;
          const merged = dedupeCatalogItems([...collected, ...pageData.items]).slice(0, maxItems);
          const hasMore = Boolean(pageData.nextPageToken) && pageIdx + 1 < maxApiPages && merged.length < maxItems;
          emit(merged, {
            title: 'PikPak 共享目录',
            ...(totalCount ? { totalCount } : {}),
            sourceKind: 'pikpak-api',
            isStreaming: hasMore,
            hasMore,
            breadcrumbs,
          });
          if (!hasMore) {
            return { items: merged, meta: lastMeta };
          }
          pageToken = pageData.nextPageToken;
        } else {
          break;
        }
      } catch {
        break;
      }
    }

    if (apiWorked && collected.length > 0) {
      const doneMeta: MultiVideoCatalogMeta = { ...lastMeta, isStreaming: false, hasMore: false };
      emit(collected, doneMeta);
      return { items: collected, meta: doneMeta };
    }
    if (apiError) {
      lastMeta = { ...lastMeta, error: apiError };
    }
  }

  // Strategy 2: Fetch page HTML (supports Nuxt 3 __NUXT_DATA__, Next.js, JSON-LD, SPA DOM, & homepage cards)
  if (!signal?.aborted) {
    try {
      const res = await fetcher(pageUrl, {
        referer: pageUrl,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        timeoutMs: 12000,
        signal,
      });
      if (res && res.body?.trim()) {
        const parsed = extractMultiVideoCatalogFromHtml(res.body, res.finalUrl || pageUrl, {
          maxItems,
        });
        if (parsed.items.length >= 2) {
          emitInProgressiveChunks(
            parsed.items,
            {
              ...(parsed.title ? { title: parsed.title } : shareTarget ? { title: 'PikPak 共享目录' } : {}),
              ...(parsed.totalCount ? { totalCount: parsed.totalCount } : {}),
              ...(parsed.previewLimitSeconds ? { previewLimitSeconds: parsed.previewLimitSeconds } : {}),
              sourceKind: parsed.sourceKind,
              ...(breadcrumbs ? { breadcrumbs } : {}),
            },
            emit,
            signal
          );
          return { items: collected, meta: lastMeta };
        }
      }
    } catch {
      // fall through to browser fallback
    }
  }

  // Strategy 3: Native WebView rendered DOM fallback (for JS-rendered SPAs / Cloudflare-gated listings)
  if (!signal?.aborted && onBrowserHtmlFallback) {
    try {
      const rendered = await onBrowserHtmlFallback(pageUrl);
      if (rendered?.html?.trim()) {
        const parsed = extractMultiVideoCatalogFromHtml(rendered.html, rendered.finalUrl || pageUrl, {
          maxItems,
        });
        if (parsed.items.length >= 2) {
          emitInProgressiveChunks(
            parsed.items,
            {
              ...(parsed.title ? { title: parsed.title } : shareTarget ? { title: 'PikPak 共享目录' } : {}),
              ...(parsed.totalCount ? { totalCount: parsed.totalCount } : {}),
              ...(parsed.previewLimitSeconds ? { previewLimitSeconds: parsed.previewLimitSeconds } : {}),
              sourceKind: parsed.sourceKind,
              ...(breadcrumbs ? { breadcrumbs } : {}),
            },
            emit,
            signal
          );
          return { items: collected, meta: lastMeta };
        }
      }
    } catch {
      // ignore fallback error
    }
  }

  const finalMeta: MultiVideoCatalogMeta = {
    ...lastMeta,
    isStreaming: false,
    hasMore: false,
    ...(shareTarget && !lastMeta.error
      ? { error: '暂未直接解析到目录列表，可尝试点击上方「内置浏览器打开」载入后抓流' }
      : {}),
  };
  if (shareTarget || collected.length > 0) {
    emit(collected, finalMeta);
  }
  return { items: collected, meta: finalMeta };
}
