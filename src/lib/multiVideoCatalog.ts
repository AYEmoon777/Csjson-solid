import { analyzeHtmlDocument } from './extractor.ts';
import { extractHydratedCatalogFromHtml } from './ssrHydrationCatalog.ts';

export type CatalogItemSource =
  | 'pikpak-api'
  | 'quark-api'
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
  resolutionLabel?: string;
  folderLabel?: string;
  includeItems?: number;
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

export interface QuarkShareTarget {
  pwdId: string;
  pdirFid: string;
  passcode?: string;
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
  totalFileCount?: number;
  previewLimitSeconds?: number;
  sourceKind?: CatalogItemSource;
  provider?: 'pikpak' | 'quark';
  quarkViewMode?: 'flat' | 'folder';
  hasSubfolders?: boolean;
  passwordRequired?: boolean;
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
    method?: 'GET' | 'POST';
    body?: string;
    contentType?: string;
    referer?: string;
    accept?: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  }
) => Promise<CatalogFetchResponse | null>;

const VIDEO_EXT_RE = /\.(?:mp4|mkv|m3u8|webm|mov|avi|flv|ts|wmv|m4v|mpg|mpeg)(?:$|[?#])/i;
const PIKPAK_SHARE_HOST_RE = /(?:^|\.)mypikpak\.com$/i;
const QUARK_SHARE_HOST_RE = /(?:^|\.)(?:pan|drive)\.quark\.cn$/i;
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

/**
 * Parses a Quark Drive public share link such as:
 *   pan.quark.cn/s/831c2b492c75#/list/share
 *   https://pan.quark.cn/s/831c2b492c75?pwd=abcd
 *   https://pan.quark.cn/s/831c2b492c75#/list/share/<pdirFid>
 */
export function parseQuarkShareUrl(rawUrl: string): QuarkShareTarget | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (!QUARK_SHARE_HOST_RE.test(parsed.hostname)) return null;
  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 2 || segments[0].toLowerCase() !== 's') return null;

  const pwdId = decodeURIComponent(segments[1]).trim();
  if (!pwdId || !/^[a-zA-Z0-9_-]{4,48}$/.test(pwdId)) return null;

  let passcode =
    parsed.searchParams.get('pwd')?.trim() ||
    parsed.searchParams.get('passcode')?.trim() ||
    parsed.searchParams.get('code')?.trim() ||
    undefined;
  let pdirFid = parsed.searchParams.get('pdir_fid')?.trim() || '0';

  const hash = parsed.hash || '';
  if (hash) {
    const hashQueryIdx = hash.indexOf('?');
    if (hashQueryIdx >= 0) {
      const hp = new URLSearchParams(hash.slice(hashQueryIdx + 1));
      if (!passcode) {
        passcode = hp.get('pwd')?.trim() || hp.get('passcode')?.trim() || undefined;
      }
      const hashDir = hp.get('pdir_fid')?.trim();
      if (hashDir && /^[a-zA-Z0-9_-]{1,80}$/.test(hashDir)) {
        pdirFid = hashDir;
      }
    }
    const hashPath = hashQueryIdx >= 0 ? hash.slice(0, hashQueryIdx) : hash;
    const dirMatch = hashPath.match(/#\/list\/share\/([a-zA-Z0-9_-]{6,80})(?:[/-]|$)/i);
    if (dirMatch?.[1]) {
      pdirFid = dirMatch[1];
    }
  }

  return {
    pwdId,
    pdirFid: pdirFid || '0',
    ...(passcode ? { passcode } : {}),
    origin: 'https://pan.quark.cn',
  };
}

export function isCloudShareCatalogUrl(rawUrl: string): boolean {
  return Boolean(parsePikPakShareUrl(rawUrl) || parseQuarkShareUrl(rawUrl));
}

export function normalizeCloudShareUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (parsePikPakShareUrl(trimmed) || parseQuarkShareUrl(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function buildQuarkShareTokenApiUrl(host = 'drive-pc.quark.cn'): string {
  return `https://${host}/1/clouddrive/share/sharepage/token?pr=ucpro&fr=pc&uc_param_str=`;
}

export function buildQuarkShareDetailApiUrl(params: {
  pwdId: string;
  stoken: string;
  pdirFid?: string;
  page?: number;
  size?: number;
  fetchShare?: boolean;
  host?: string;
}): string {
  const host = params.host || 'drive-pc.quark.cn';
  const qs = new URLSearchParams();
  qs.set('pr', 'ucpro');
  qs.set('fr', 'pc');
  qs.set('uc_param_str', '');
  qs.set('pwd_id', params.pwdId);
  qs.set('stoken', params.stoken);
  qs.set('pdir_fid', params.pdirFid || '0');
  qs.set('force', '0');
  qs.set('_page', String(Math.max(1, Math.floor(params.page ?? 1))));
  qs.set('_size', String(Math.max(10, Math.min(100, Math.floor(params.size ?? 50)))));
  qs.set('_fetch_banner', '0');
  qs.set('_fetch_share', params.fetchShare ? '1' : '0');
  qs.set('_fetch_total', '1');
  qs.set('_sort', 'file_type:asc,file_name:asc');
  return `https://${host}/1/clouddrive/share/sharepage/detail?${qs.toString()}`;
}

export function buildQuarkShareItemUrl(
  target: QuarkShareTarget,
  pdirFid?: string
): string {
  const base = `${target.origin}/s/${encodeURIComponent(target.pwdId)}`;
  const pwdQuery = target.passcode ? `?pwd=${encodeURIComponent(target.passcode)}` : '';
  const dirPart =
    pdirFid && pdirFid !== '0' ? `/${encodeURIComponent(pdirFid)}` : '';
  return `${base}${pwdQuery}#/list/share${dirPart}`;
}

export function buildQuarkShareBreadcrumbs(
  target: QuarkShareTarget,
  extra?: Array<{ id: string; label: string }>
): CatalogBreadcrumb[] {
  const crumbs: CatalogBreadcrumb[] = [
    {
      id: '0',
      label: '根目录',
      url: buildQuarkShareItemUrl(target, '0'),
    },
  ];
  if (extra && extra.length > 0) {
    for (const seg of extra) {
      if (!seg.id || seg.id === '0') continue;
      crumbs.push({
        id: seg.id,
        label: seg.label,
        url: buildQuarkShareItemUrl(target, seg.id),
      });
    }
  } else if (target.pdirFid && target.pdirFid !== '0') {
    crumbs.push({
      id: target.pdirFid,
      label: '当前目录',
      url: buildQuarkShareItemUrl(target, target.pdirFid),
    });
  }
  return crumbs;
}

function mapQuarkShareError(code: number, message: string): {
  error: string;
  passwordRequired?: boolean;
} {
  const msg = (message || '').trim();
  if (code === 41012 || code === 41010 || code === 41011 || /提取码|密码|passcode/i.test(msg)) {
    return {
      error: '该夸克分享链接需要提取码或提取码错误，请在下方输入后重试',
      passwordRequired: true,
    };
  }
  if (code === 41004 || /过期|expired/i.test(msg)) {
    return { error: '该夸克分享链接已过期失效' };
  }
  if (code === 41003 || code === 41006 || code === 41008 || /不存在|删除|违规|取消/i.test(msg)) {
    return { error: '该夸克分享链接已失效或被取消' };
  }
  if (code === 41005 || code === 14001) {
    return { error: '夸克分享令牌失效，请点击刷新重试' };
  }
  return { error: msg || `夸克分享接口异常 (code=${code})` };
}

export function parseQuarkShareTokenPayload(payload: unknown): {
  stoken?: string;
  title?: string;
  expiredType?: number;
  error?: string;
  passwordRequired?: boolean;
} {
  if (!payload || typeof payload !== 'object') {
    return { error: '夸克分享响应格式异常' };
  }
  const obj = payload as Record<string, unknown>;
  const code = typeof obj.code === 'number' ? obj.code : 0;
  const message = typeof obj.message === 'string' ? obj.message : '';
  if (code !== 0) {
    return mapQuarkShareError(code, message);
  }
  const data = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null;
  const stoken = typeof data?.stoken === 'string' ? data.stoken.trim() : '';
  if (!stoken) {
    return { error: '未获取到夸克分享访问令牌 (stoken)' };
  }
  const title = typeof data?.title === 'string' ? data.title.trim() : undefined;
  const expiredType = typeof data?.expired_type === 'number' ? data.expired_type : undefined;
  return {
    stoken,
    ...(title ? { title } : {}),
    ...(expiredType !== undefined ? { expiredType } : {}),
  };
}

function normalizeQuarkResolutionLabel(raw: unknown, width?: number, height?: number): string {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === '4k' || s === 'uhd' || (width && width >= 3600) || (height && height >= 2000)) {
    return '4K';
  }
  if (s === '2k' || (width && width >= 2400) || (height && height >= 1350)) {
    return '2K';
  }
  if (s === 'super' || s === '1080p' || s === 'fhd' || (width && width >= 1800) || (height && height >= 1000)) {
    return '1080P';
  }
  if (s === 'high' || s === '720p' || (height && height >= 700)) {
    return '720P';
  }
  if (s === 'normal' || s === '480p') {
    return '480P';
  }
  return '';
}

export function parseQuarkShareDetailPayload(
  payload: unknown,
  target: QuarkShareTarget,
  options?: { folderLabel?: string }
): {
  items: CatalogVideoItem[];
  folders: CatalogVideoItem[];
  videos: CatalogVideoItem[];
  title?: string;
  total?: number;
  allFileNum?: number;
  fileOnlyNum?: number;
  error?: string;
  passwordRequired?: boolean;
} {
  if (!payload || typeof payload !== 'object') {
    return { items: [], folders: [], videos: [] };
  }
  const obj = payload as Record<string, unknown>;
  const code = typeof obj.code === 'number' ? obj.code : 0;
  const message = typeof obj.message === 'string' ? obj.message : '';
  if (code !== 0) {
    return { items: [], folders: [], videos: [], ...mapQuarkShareError(code, message) };
  }

  const data = obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null;
  const shareObj =
    data?.share && typeof data.share === 'object' ? (data.share as Record<string, unknown>) : null;
  const shareTitle = typeof shareObj?.title === 'string' ? shareObj.title.trim() : undefined;
  const allFileNum = parsePositiveNumber(shareObj?.all_file_num);
  const fileOnlyNum = parsePositiveNumber(shareObj?.file_only_num);

  const metaObj =
    obj.metadata && typeof obj.metadata === 'object'
      ? (obj.metadata as Record<string, unknown>)
      : null;
  const total = parsePositiveNumber(metaObj?._total ?? data?.total);

  const rawList = Array.isArray(data?.list) ? data.list : [];
  const items: CatalogVideoItem[] = [];
  const folders: CatalogVideoItem[] = [];
  const videos: CatalogVideoItem[] = [];

  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const f = raw as Record<string, unknown>;
    const fid = typeof f.fid === 'string' ? f.fid.trim() : '';
    const title = typeof f.file_name === 'string' ? f.file_name.trim() : '';
    if (!fid || !title) continue;

    const isFolder = f.dir === true || f.file_type === 0;
    const formatType = typeof f.format_type === 'string' ? f.format_type.toLowerCase() : '';
    const objCategory = typeof f.obj_category === 'string' ? f.obj_category.toLowerCase() : '';
    const isVideo =
      !isFolder &&
      (f.category === 1 ||
        objCategory === 'video' ||
        formatType.startsWith('video/') ||
        VIDEO_EXT_RE.test(title));

    if (!isFolder && !isVideo && NON_MEDIA_EXT_RE.test(title)) {
      continue;
    }

    const sizeBytes = parsePositiveNumber(f.size);
    const durationSeconds = parsePositiveNumber(f.duration);
    const width = parsePositiveNumber(f.video_width);
    const height = parsePositiveNumber(f.video_height);
    const includeItems = isFolder ? parsePositiveNumber(f.include_items) : undefined;
    const resolutionLabel = isVideo
      ? normalizeQuarkResolutionLabel(f.video_max_resolution, width, height)
      : '';

    // NOTE: Quark `preview_url` in share detail is a WebP preview IMAGE, not a playable video stream!
    const posterCandidates = [
      typeof f.big_thumbnail === 'string' ? f.big_thumbnail.trim() : '',
      typeof f.preview_url === 'string' ? f.preview_url.trim() : '',
      typeof f.thumbnail === 'string' ? f.thumbnail.trim() : '',
    ].filter((u) => /^https?:\/\//i.test(u));
    const posterUrl = posterCandidates[0] || '';
    const posterFallbacks = posterCandidates.slice(1).filter((u) => u !== posterUrl);

    const sizeLabel = formatCatalogSize(sizeBytes);
    const durationLabel = formatCatalogDuration(durationSeconds);
    const extMatch = !isFolder ? title.match(/\.([a-z0-9]{2,5})$/i) : null;
    const extLabel = extMatch ? extMatch[1].toUpperCase() : '';

    const badgeParts: string[] = [];
    if (isFolder) {
      badgeParts.push(includeItems ? `含 ${includeItems} 项` : '目录');
    } else {
      if (resolutionLabel) badgeParts.push(resolutionLabel);
      if (extLabel) badgeParts.push(extLabel);
      if (sizeLabel) badgeParts.push(sizeLabel);
    }

    const item: CatalogVideoItem = {
      id: fid,
      title,
      detailUrl: isFolder
        ? buildQuarkShareItemUrl(target, fid)
        : buildQuarkShareItemUrl(target, typeof f.pdir_fid === 'string' ? f.pdir_fid : target.pdirFid),
      ...(posterUrl ? { posterUrl } : {}),
      ...(posterFallbacks.length > 0 ? { posterFallbacks } : {}),
      ...(durationSeconds ? { durationSeconds } : {}),
      ...(durationLabel ? { durationLabel } : {}),
      ...(sizeBytes ? { sizeBytes } : {}),
      ...(sizeLabel ? { sizeLabel } : {}),
      ...(resolutionLabel ? { resolutionLabel } : {}),
      ...(options?.folderLabel ? { folderLabel: options.folderLabel } : {}),
      ...(includeItems ? { includeItems } : {}),
      badge: badgeParts.join(' · ') || (isFolder ? '目录' : '视频'),
      isFolder,
      ...(isFolder ? { folderId: fid } : {}),
      shareId: target.pwdId,
      source: 'quark-api',
    };

    items.push(item);
    if (isFolder) {
      folders.push(item);
    } else {
      videos.push(item);
    }
  }

  return {
    items: dedupeCatalogItems(items),
    folders: dedupeCatalogItems(folders),
    videos: dedupeCatalogItems(videos),
    ...(shareTitle ? { title: shareTitle } : {}),
    ...(total ? { total: Math.floor(total) } : {}),
    ...(allFileNum ? { allFileNum: Math.floor(allFileNum) } : {}),
    ...(fileOnlyNum ? { fileOnlyNum: Math.floor(fileOnlyNum) } : {}),
  };
}

export function isLikelyMultiVideoListingUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  if (parsePikPakShareUrl(trimmed) || parseQuarkShareUrl(trimmed)) return true;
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

async function fetchQuarkApiJsonWithHostFallback(
  fetcher: CatalogFetcher,
  buildUrl: (host: string) => string,
  options: {
    method?: 'GET' | 'POST';
    body?: string;
    referer: string;
    timeoutMs?: number;
    signal?: AbortSignal;
  }
): Promise<unknown | null> {
  const hosts = ['drive-pc.quark.cn', 'drive-h.quark.cn'];
  for (const host of hosts) {
    if (options.signal?.aborted) return null;
    try {
      const res = await fetcher(buildUrl(host), {
        method: options.method || 'GET',
        body: options.body,
        contentType: options.method === 'POST' ? 'application/json' : undefined,
        referer: options.referer,
        accept: 'application/json, text/plain, */*',
        timeoutMs: options.timeoutMs ?? 10000,
        signal: options.signal,
      });
      if (!res || !res.body?.trim()) continue;
      // Quark API returns structured JSON even on business errors (400/401/404 with code field)
      const parsed = JSON.parse(res.body);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch {
      // try next Quark host
    }
  }
  return null;
}

/**
 * Progressively discovers and streams multi-video listings (PikPak & Quark shared folders
 * via public share APIs with SSR/DOM fallback, plus general video homepages/lists).
 */
export async function streamMultiVideoCatalog(
  pageUrl: string,
  fetcher: CatalogFetcher,
  options: {
    onBatch: (items: CatalogVideoItem[], meta: MultiVideoCatalogMeta) => void;
    onBrowserHtmlFallback?: (url: string) => Promise<{ html: string; finalUrl?: string } | null>;
    maxApiPages?: number;
    maxItems?: number;
    passcode?: string;
    quarkMode?: 'auto' | 'folder' | 'flat';
    quarkFolderLabel?: string;
    signal?: AbortSignal;
  }
): Promise<{ items: CatalogVideoItem[]; meta: MultiVideoCatalogMeta }> {
  const { onBatch, onBrowserHtmlFallback, signal } = options;
  const maxApiPages = Math.max(1, Math.min(8, options.maxApiPages ?? 5));
  const maxItems = Math.max(20, Math.min(600, options.maxItems ?? 500));
  const normalizedPageUrl = normalizeCloudShareUrl(pageUrl);
  const shareTarget = parsePikPakShareUrl(normalizedPageUrl);
  const quarkTargetRaw = !shareTarget ? parseQuarkShareUrl(normalizedPageUrl) : null;
  const quarkTarget: QuarkShareTarget | null = quarkTargetRaw
    ? {
        ...quarkTargetRaw,
        ...(options.passcode?.trim() ? { passcode: options.passcode.trim() } : {}),
      }
    : null;
  const isAnyCloudShare = Boolean(shareTarget || quarkTarget);
  const breadcrumbs = shareTarget
    ? buildPikPakShareBreadcrumbs(shareTarget)
    : quarkTarget
      ? buildQuarkShareBreadcrumbs(
          quarkTarget,
          quarkTarget.pdirFid !== '0' && options.quarkFolderLabel
            ? [{ id: quarkTarget.pdirFid, label: options.quarkFolderLabel }]
            : undefined
        )
      : undefined;

  let collected: CatalogVideoItem[] = [];
  let lastMeta: MultiVideoCatalogMeta = {
    isStreaming: false,
    hasMore: false,
    ...(shareTarget ? { provider: 'pikpak' as const } : quarkTarget ? { provider: 'quark' as const } : {}),
    ...(breadcrumbs ? { breadcrumbs } : {}),
  };

  const emit = (items: CatalogVideoItem[], meta: MultiVideoCatalogMeta) => {
    if (signal?.aborted) return;
    collected = items;
    lastMeta = meta;
    onBatch(items, meta);
  };

  // Strategy 1A: PikPak public share detail API with streaming page-by-page emission
  if (shareTarget) {
    emit([], {
      title: 'PikPak 共享目录',
      sourceKind: 'pikpak-api',
      provider: 'pikpak',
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
            provider: 'pikpak',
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

  // Strategy 1B: Quark Drive public share API (POST token -> GET detail + smart single-folder unwrap + flat video streaming)
  if (quarkTarget) {
    const shareReferer = `${quarkTarget.origin}/s/${encodeURIComponent(quarkTarget.pwdId)}`;
    emit([], {
      title: '夸克网盘分享',
      sourceKind: 'quark-api',
      provider: 'quark',
      isStreaming: true,
      hasMore: true,
      breadcrumbs,
    });

    const tokenPayload = await fetchQuarkApiJsonWithHostFallback(
      fetcher,
      (host) => buildQuarkShareTokenApiUrl(host),
      {
        method: 'POST',
        body: JSON.stringify({
          pwd_id: quarkTarget.pwdId,
          passcode: quarkTarget.passcode || '',
        }),
        referer: shareReferer,
        timeoutMs: 10000,
        signal,
      }
    );

    if (signal?.aborted) return { items: collected, meta: { ...lastMeta, isStreaming: false } };

    const tokenData = parseQuarkShareTokenPayload(tokenPayload);
    if (tokenData.stoken) {
      const stoken = tokenData.stoken;
      let shareTitle = tokenData.title || '夸克网盘分享';
      let currentBreadcrumbs = breadcrumbs || buildQuarkShareBreadcrumbs(quarkTarget);
      let activeDirFid = quarkTarget.pdirFid || '0';
      let allFileNum: number | undefined;
      let fileOnlyNum: number | undefined;

      const fetchDirPages = async (
        pdirFid: string,
        folderLabel?: string,
        includeShareMeta = false
      ): Promise<{
        items: CatalogVideoItem[];
        folders: CatalogVideoItem[];
        videos: CatalogVideoItem[];
        title?: string;
        allFileNum?: number;
        fileOnlyNum?: number;
        error?: string;
        passwordRequired?: boolean;
      }> => {
        const dirItems: CatalogVideoItem[] = [];
        const dirFolders: CatalogVideoItem[] = [];
        const dirVideos: CatalogVideoItem[] = [];
        let titleOut: string | undefined;
        let allNumOut: number | undefined;
        let fileNumOut: number | undefined;
        const pageSize = 50;

        for (let page = 1; page <= maxApiPages; page++) {
          if (signal?.aborted) break;
          const payload = await fetchQuarkApiJsonWithHostFallback(
            fetcher,
            (host) =>
              buildQuarkShareDetailApiUrl({
                host,
                pwdId: quarkTarget.pwdId,
                stoken,
                pdirFid,
                page,
                size: pageSize,
                fetchShare: includeShareMeta && page === 1,
              }),
            {
              method: 'GET',
              referer: shareReferer,
              timeoutMs: 10000,
              signal,
            }
          );
          if (!payload) break;
          const parsed = parseQuarkShareDetailPayload(payload, quarkTarget, { folderLabel });
          if (parsed.error) {
            return {
              items: dirItems,
              folders: dirFolders,
              videos: dirVideos,
              error: parsed.error,
              passwordRequired: parsed.passwordRequired,
            };
          }
          if (parsed.title) titleOut = parsed.title;
          if (parsed.allFileNum) allNumOut = parsed.allFileNum;
          if (parsed.fileOnlyNum) fileNumOut = parsed.fileOnlyNum;
          dirItems.push(...parsed.items);
          dirFolders.push(...parsed.folders);
          dirVideos.push(...parsed.videos);
          if (parsed.items.length < pageSize) break;
          if (parsed.total && page * pageSize >= parsed.total) break;
        }

        return {
          items: dedupeCatalogItems(dirItems),
          folders: dedupeCatalogItems(dirFolders),
          videos: dedupeCatalogItems(dirVideos),
          ...(titleOut ? { title: titleOut } : {}),
          ...(allNumOut ? { allFileNum: allNumOut } : {}),
          ...(fileNumOut ? { fileOnlyNum: fileNumOut } : {}),
        };
      };

      let curDir = await fetchDirPages(
        activeDirFid,
        activeDirFid !== '0' ? options.quarkFolderLabel : undefined,
        true
      );
      if (curDir.title) shareTitle = curDir.title;
      if (curDir.allFileNum) allFileNum = curDir.allFileNum;
      if (curDir.fileOnlyNum) fileOnlyNum = curDir.fileOnlyNum;

      if (curDir.error && curDir.items.length === 0) {
        const errMeta: MultiVideoCatalogMeta = {
          title: shareTitle,
          sourceKind: 'quark-api',
          provider: 'quark',
          isStreaming: false,
          hasMore: false,
          breadcrumbs: currentBreadcrumbs,
          error: curDir.error,
          ...(curDir.passwordRequired ? { passwordRequired: true } : {}),
        };
        emit([], errMeta);
        return { items: [], meta: errMeta };
      }

      const requestedMode = options.quarkMode || 'auto';
      const hasSubfolders = curDir.folders.length > 0;

      // Smart single-folder auto-unwrap at share root (e.g. `pan.quark.cn/s/831c2b492c75` -> `F 复仇者联盟`)
      if (
        activeDirFid === '0' &&
        curDir.folders.length === 1 &&
        curDir.videos.length === 0 &&
        requestedMode !== 'folder' &&
        !signal?.aborted
      ) {
        const wrapper = curDir.folders[0];
        activeDirFid = wrapper.id;
        currentBreadcrumbs = buildQuarkShareBreadcrumbs(quarkTarget, [
          { id: wrapper.id, label: wrapper.title },
        ]);
        const inner = await fetchDirPages(wrapper.id, wrapper.title, false);
        if (inner.items.length > 0) {
          curDir = inner;
        }
      }

      const shouldFlatWalk =
        (requestedMode === 'flat' ||
          (requestedMode === 'auto' &&
            curDir.folders.length > 0 &&
            curDir.videos.length === 0 &&
            (!allFileNum || allFileNum <= 80))) &&
        curDir.folders.length > 0;

      if (!shouldFlatWalk) {
        const finalMeta: MultiVideoCatalogMeta = {
          title: shareTitle,
          ...(fileOnlyNum ? { totalFileCount: fileOnlyNum } : {}),
          totalCount: curDir.items.length,
          sourceKind: 'quark-api',
          provider: 'quark',
          quarkViewMode: 'folder',
          hasSubfolders: hasSubfolders || curDir.folders.length > 0,
          isStreaming: false,
          hasMore: false,
          breadcrumbs: currentBreadcrumbs,
          ...(curDir.items.length === 0 ? { error: '该目录暂未发现视频或子文件夹' } : {}),
        };
        emit(curDir.items.slice(0, maxItems), finalMeta);
        return { items: curDir.items.slice(0, maxItems), meta: finalMeta };
      }

      // Recursive flat streaming of all videos inside subfolders (concurrency=2, bounded)
      const queue: Array<{ fid: string; label: string; depth: number }> = curDir.folders.map(
        (folder) => ({
          fid: folder.id,
          label: folder.title,
          depth: 1,
        })
      );
      const visited = new Set<string>([activeDirFid]);
      let flatVideos: CatalogVideoItem[] = [...curDir.videos];
      let scannedFolders = 0;
      const MAX_FOLDERS = 24;
      const MAX_DEPTH = 4;

      if (flatVideos.length > 0) {
        emit(flatVideos.slice(0, maxItems), {
          title: shareTitle,
          ...(fileOnlyNum ? { totalCount: fileOnlyNum, totalFileCount: fileOnlyNum } : {}),
          sourceKind: 'quark-api',
          provider: 'quark',
          quarkViewMode: 'flat',
          hasSubfolders: true,
          isStreaming: true,
          hasMore: true,
          breadcrumbs: currentBreadcrumbs,
        });
      }

      const worker = async () => {
        while (
          queue.length > 0 &&
          scannedFolders < MAX_FOLDERS &&
          flatVideos.length < maxItems &&
          !signal?.aborted
        ) {
          const next = queue.shift();
          if (!next || visited.has(next.fid)) continue;
          visited.add(next.fid);
          scannedFolders++;
          const sub = await fetchDirPages(next.fid, next.label, false);
          if (signal?.aborted) break;
          if (sub.videos.length > 0) {
            flatVideos = dedupeCatalogItems([...flatVideos, ...sub.videos]).slice(0, maxItems);
            emit(flatVideos, {
              title: shareTitle,
              ...(fileOnlyNum ? { totalCount: Math.max(fileOnlyNum, flatVideos.length), totalFileCount: fileOnlyNum } : { totalCount: flatVideos.length }),
              sourceKind: 'quark-api',
              provider: 'quark',
              quarkViewMode: 'flat',
              hasSubfolders: true,
              isStreaming: queue.length > 0 && scannedFolders < MAX_FOLDERS,
              hasMore: queue.length > 0 && scannedFolders < MAX_FOLDERS,
              breadcrumbs: currentBreadcrumbs,
            });
          }
          if (next.depth < MAX_DEPTH) {
            for (const nestedDir of sub.folders) {
              if (!visited.has(nestedDir.id) && queue.length + scannedFolders < MAX_FOLDERS) {
                queue.push({
                  fid: nestedDir.id,
                  label: nestedDir.title,
                  depth: next.depth + 1,
                });
              }
            }
          }
        }
      };

      await Promise.all([worker(), worker()]);

      if (flatVideos.length > 0) {
        const doneMeta: MultiVideoCatalogMeta = {
          title: shareTitle,
          totalCount: fileOnlyNum ? Math.max(fileOnlyNum, flatVideos.length) : flatVideos.length,
          ...(fileOnlyNum ? { totalFileCount: fileOnlyNum } : {}),
          sourceKind: 'quark-api',
          provider: 'quark',
          quarkViewMode: 'flat',
          hasSubfolders: true,
          isStreaming: false,
          hasMore: false,
          breadcrumbs: currentBreadcrumbs,
        };
        emit(flatVideos, doneMeta);
        return { items: flatVideos, meta: doneMeta };
      }

      // If no videos were found in recursive walk, fall back to showing folder entries cleanly
      if (curDir.items.length > 0) {
        const fallbackMeta: MultiVideoCatalogMeta = {
          title: shareTitle,
          totalCount: curDir.items.length,
          sourceKind: 'quark-api',
          provider: 'quark',
          quarkViewMode: 'folder',
          hasSubfolders: true,
          isStreaming: false,
          hasMore: false,
          breadcrumbs: currentBreadcrumbs,
        };
        emit(curDir.items.slice(0, maxItems), fallbackMeta);
        return { items: curDir.items.slice(0, maxItems), meta: fallbackMeta };
      }
    } else if (tokenData.error) {
      const errMeta: MultiVideoCatalogMeta = {
        title: '夸克网盘分享',
        sourceKind: 'quark-api',
        provider: 'quark',
        isStreaming: false,
        hasMore: false,
        breadcrumbs,
        error: tokenData.error,
        ...(tokenData.passwordRequired ? { passwordRequired: true } : {}),
      };
      emit([], errMeta);
      return { items: [], meta: errMeta };
    }
  }

  // Strategy 2: Fetch page HTML (supports Nuxt 3 __NUXT_DATA__, Next.js, JSON-LD, SPA DOM, & homepage cards)
  if (!signal?.aborted) {
    try {
      const res = await fetcher(normalizedPageUrl, {
        referer: normalizedPageUrl,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        timeoutMs: 12000,
        signal,
      });
      if (res && res.body?.trim()) {
        const parsed = extractMultiVideoCatalogFromHtml(res.body, res.finalUrl || normalizedPageUrl, {
          maxItems,
        });
        if (parsed.items.length >= (isAnyCloudShare ? 1 : 2)) {
          emitInProgressiveChunks(
            parsed.items,
            {
              ...(parsed.title
                ? { title: parsed.title }
                : shareTarget
                  ? { title: 'PikPak 共享目录' }
                  : quarkTarget
                    ? { title: '夸克网盘分享' }
                    : {}),
              ...(parsed.totalCount ? { totalCount: parsed.totalCount } : {}),
              ...(parsed.previewLimitSeconds ? { previewLimitSeconds: parsed.previewLimitSeconds } : {}),
              sourceKind: parsed.sourceKind,
              ...(shareTarget ? { provider: 'pikpak' as const } : quarkTarget ? { provider: 'quark' as const } : {}),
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
      const rendered = await onBrowserHtmlFallback(normalizedPageUrl);
      if (rendered?.html?.trim()) {
        const parsed = extractMultiVideoCatalogFromHtml(rendered.html, rendered.finalUrl || normalizedPageUrl, {
          maxItems,
        });
        if (parsed.items.length >= (isAnyCloudShare ? 1 : 2)) {
          emitInProgressiveChunks(
            parsed.items,
            {
              ...(parsed.title
                ? { title: parsed.title }
                : shareTarget
                  ? { title: 'PikPak 共享目录' }
                  : quarkTarget
                    ? { title: '夸克网盘分享' }
                    : {}),
              ...(parsed.totalCount ? { totalCount: parsed.totalCount } : {}),
              ...(parsed.previewLimitSeconds ? { previewLimitSeconds: parsed.previewLimitSeconds } : {}),
              sourceKind: parsed.sourceKind,
              ...(shareTarget ? { provider: 'pikpak' as const } : quarkTarget ? { provider: 'quark' as const } : {}),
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
    ...(isAnyCloudShare && !lastMeta.error
      ? { error: '暂未直接解析到目录列表，可尝试点击上方「内置浏览器打开」载入后抓流' }
      : {}),
  };
  if (isAnyCloudShare || collected.length > 0) {
    emit(collected, finalMeta);
  }
  return { items: collected, meta: finalMeta };
}
