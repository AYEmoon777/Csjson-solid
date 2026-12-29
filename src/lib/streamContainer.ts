export type StreamContainerType =
  | 'mpegts'
  | 'mkv'
  | 'flv'
  | 'avi'
  | 'mp4'
  | 'webm'
  | 'hls'
  | 'unknown';

export interface StreamContainerProbeResult {
  container: StreamContainerType;
  contentType: string;
  totalSizeBytes: number | null;
  hasHevc?: boolean;
  hasUnsupportedAudio?: boolean;
  moovBytes?: number | null;
}

/**
 * Normalizes the X-SF-Detected-Container or Content-Type header into a typed container tag.
 */
export function parseDetectedContainerHeader(
  containerHeader?: string | null,
  contentTypeHeader?: string | null
): StreamContainerType {
  const c = (containerHeader || '').trim().toLowerCase();
  if (c === 'mpegts' || c === 'ts' || c === 'm2ts') return 'mpegts';
  if (c === 'mkv' || c === 'matroska') return 'mkv';
  if (c === 'flv') return 'flv';
  if (c === 'avi') return 'avi';
  if (c === 'mp4' || c === 'mov' || c === 'm4v') return 'mp4';
  if (c === 'webm') return 'webm';
  if (c === 'hls' || c === 'm3u8') return 'hls';

  const mime = (contentTypeHeader || '').trim().toLowerCase();
  if (mime.includes('mp2t')) return 'mpegts';
  if (mime.includes('matroska')) return 'mkv';
  if (mime.includes('x-flv') || mime.includes('/flv')) return 'flv';
  if (mime.includes('msvideo') || mime.includes('/avi')) return 'avi';
  if (mime.includes('webm')) return 'webm';
  if (mime.includes('mpegurl')) return 'hls';
  if (mime.includes('mp4') || mime.includes('quicktime') || mime.includes('m4v')) return 'mp4';
  return 'unknown';
}

/**
 * Sniffs raw container magic bytes from the start (offset 0) of a media stream.
 */
export function sniffContainerFromBytes(bytes: Uint8Array): StreamContainerType {
  const len = bytes.byteLength;
  if (len < 4) return 'unknown';

  // MPEG-TS (188-byte packets with 0x47 sync byte)
  if (len >= 189 && bytes[0] === 0x47 && bytes[188] === 0x47) {
    return 'mpegts';
  }
  // M2TS / BDAV (192-byte packets: 4-byte timestamp + 0x47 sync byte)
  if (len >= 197 && bytes[4] === 0x47 && bytes[196] === 0x47) {
    return 'mpegts';
  }
  // ISO BMFF / MP4 / MOV
  if (len >= 8) {
    const box = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
    if (
      box === 'ftyp' ||
      box === 'moov' ||
      box === 'moof' ||
      box === 'styp' ||
      box === 'free' ||
      box === 'wide'
    ) {
      return 'mp4';
    }
  }
  // EBML (WebM vs Matroska)
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    const scanLen = Math.min(len, 128);
    let ascii = '';
    for (let i = 0; i < scanLen; i++) {
      ascii += String.fromCharCode(bytes[i]);
    }
    return ascii.toLowerCase().includes('webm') ? 'webm' : 'mkv';
  }
  // FLV
  if (bytes[0] === 0x46 && bytes[1] === 0x4c && bytes[2] === 0x56 && bytes[3] === 0x01) {
    return 'flv';
  }
  // AVI (RIFF....AVI )
  if (
    len >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x41 &&
    bytes[9] === 0x56 &&
    bytes[10] === 0x49 &&
    bytes[11] === 0x20
  ) {
    return 'avi';
  }
  // HLS manifest (#EXTM3U)
  let off = 0;
  if (len >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    off = 3;
  }
  while (off < len && (bytes[off] === 0x20 || bytes[off] === 0x09 || bytes[off] === 0x0d || bytes[off] === 0x0a)) {
    off++;
  }
  if (len - off >= 7) {
    const head = String.fromCharCode(
      bytes[off],
      bytes[off + 1],
      bytes[off + 2],
      bytes[off + 3],
      bytes[off + 4],
      bytes[off + 5],
      bytes[off + 6]
    );
    if (head === '#EXTM3U') return 'hls';
  }
  return 'unknown';
}

/**
 * Inspects the opening bytes (typically 4 KB) of an ISO BMFF / MP4 stream to detect
 * HEVC (`hvc1` / `hev1`), WebView-unsupported audio (`ac-3` / `ec-3` / `dtsc` / `dtsx`),
 * and the top-level `moov` index table size (often 10-20 MB on multi-GB movies).
 */
export function detectMp4CodecHintsFromHeader(bytes: Uint8Array): {
  hasHevc: boolean;
  hasUnsupportedAudio: boolean;
  moovBytes: number | null;
} {
  const len = bytes.byteLength;
  if (len < 16) {
    return { hasHevc: false, hasUnsupportedAudio: false, moovBytes: null };
  }

  let moovBytes: number | null = null;
  let offset = 0;
  let boxCount = 0;
  while (offset + 8 <= len && boxCount < 12) {
    boxCount++;
    const size32 =
      ((bytes[offset] << 24) >>> 0) +
      (bytes[offset + 1] << 16) +
      (bytes[offset + 2] << 8) +
      bytes[offset + 3];
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7]
    );
    let boxSize = size32;
    if (size32 === 1 && offset + 16 <= len) {
      const hi =
        ((bytes[offset + 8] << 24) >>> 0) +
        (bytes[offset + 9] << 16) +
        (bytes[offset + 10] << 8) +
        bytes[offset + 11];
      const lo =
        ((bytes[offset + 12] << 24) >>> 0) +
        (bytes[offset + 13] << 16) +
        (bytes[offset + 14] << 8) +
        bytes[offset + 15];
      boxSize = hi * 4294967296 + lo;
    }
    if (type === 'moov' && Number.isFinite(boxSize) && boxSize > 0) {
      moovBytes = boxSize;
      break;
    }
    if (!Number.isFinite(boxSize) || boxSize < 8) break;
    offset += boxSize;
  }

  let ascii = '';
  const scanLen = Math.min(len, 4096);
  for (let i = 0; i < scanLen; i++) {
    const ch = bytes[i];
    ascii += ch >= 32 && ch <= 126 ? String.fromCharCode(ch) : ' ';
  }
  const hasHevc = ascii.includes('hvc1') || ascii.includes('hev1') || ascii.includes('hvcC');
  const hasUnsupportedAudio =
    ascii.includes('ac-3') ||
    ascii.includes('ec-3') ||
    ascii.includes('dtsc') ||
    ascii.includes('dtsx') ||
    ascii.includes('mlpa');

  return { hasHevc, hasUnsupportedAudio, moovBytes };
}

/**
 * Returns true for container formats that Android WebView HTML5 <video> cannot demux natively
 * and that should automatically route through the built-in Media3 ExoPlayer hardware engine.
 */
export function isWebViewUnsupportedContainer(container: StreamContainerType): boolean {
  return container === 'mpegts' || container === 'mkv' || container === 'flv' || container === 'avi';
}

/**
 * Identifies URLs whose real container often differs from ".mp4" (e.g. PikPak category=transcoded
 * raw MPEG-TS + HEVC served as application/octet-stream, extensionless cloud-drive downloads,
 * or explicit .mkv/.ts/.flv/.avi links) so we can fast-probe the opening bytes over loopback.
 */
export function shouldProactivelySniffStreamContainer(url: string): boolean {
  const raw = (url || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return false;
  if (/[?&]category=transcoded\b/i.test(raw)) return true;
  if (/mypikpak\.com\/download/i.test(raw)) return true;
  if (/\/download(?:\/|\?)|[?&]fid=|\/file\//i.test(raw)) return true;
  if (/\.(?:ts|m2ts|mkv|flv|avi)(?:[?#]|$)/i.test(raw)) return true;
  return false;
}

export type StreamVariantKind = 'original' | 'transcoded' | 'unknown';

export interface StreamVariantInfo {
  kind: StreamVariantKind;
  /** Compact human label: '原画' | '转码' | '' */
  label: string;
  /** Explanation tooltip */
  reason: string;
  /** Fixed background color block class — NEVER overridden when selected */
  chipFillClass: string;
  /** Default unselected border class */
  chipBorderClass: string;
  /** Selected/active border + ring class (fill remains untouched) */
  chipActiveBorderClass: string;
  /** Text color class matching the fixed fill */
  chipTextClass: string;
  /** Compact inline tag inside route chips */
  chipTagClass: string;
  /** Badge class used in active-route detail & VideoDetailDrawer metadata */
  badgeClass: string;
  /** Small legend dot color */
  dotClass: string;
}

function safeDecodeUrlForVariant(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Classifies a direct video link as original (`原画`) vs transcoded (`转码`) from URL query/path
 * parameters (e.g. PikPak `category=original` / `category=transcoded`) and optional display hints
 * (serverLabel, statusText, lineName, captureMethod).
 */
export function classifyStreamVariant(
  url?: string | null,
  ...hints: Array<string | undefined | null>
): StreamVariantKind {
  const rawUrl = (url || '').trim();
  const decodedUrl = rawUrl ? safeDecodeUrlForVariant(rawUrl) : '';
  const hintText = hints.filter((h): h is string => Boolean(h && h.trim())).join(' ');

  // Check transcoded indicators first so explicit transcode markers always win.
  if (
    /[?&](?:category|type|mode|kind|profile|variant|fmt|quality|src)=transcod(?:e|ed|ing)\b/i.test(decodedUrl) ||
    /[?&](?:transcode|transcoded|is_transcoded)=(?:1|true|yes)\b/i.test(decodedUrl) ||
    /(?:^|\/|[_-])transcod(?:e|ed|ing)(?:\/|\?|$|[_-])/i.test(decodedUrl) ||
    /(?:re-?encode|hls_transcode|x264_transcode)/i.test(decodedUrl) ||
    /转码|转制|二次编码|压缩版|压制版|transcod(?:e|ed|ing)/i.test(hintText)
  ) {
    return 'transcoded';
  }

  // Check original/source indicators (avoiding generic HTTP `origin=` header collisions).
  if (
    /[?&](?:category|type|mode|kind|profile|variant|src)=(?:original|raw|source)\b/i.test(decodedUrl) ||
    /[?&](?:is_original|original)=(?:1|true|yes)\b/i.test(decodedUrl) ||
    /(?:^|\/)(?:original|raw|source)(?:\/|\?|$)/i.test(decodedUrl) ||
    /原画|原始|源文件|未转码|直出原片|(?<![a-z])original(?![a-z])/i.test(hintText)
  ) {
    return 'original';
  }

  return 'unknown';
}

export function getStreamVariantInfo(
  url?: string | null,
  ...hints: Array<string | undefined | null>
): StreamVariantInfo {
  const kind = classifyStreamVariant(url, ...hints);
  const rawUrl = (url || '').trim();
  if (kind === 'original') {
    const reason = /[?&]category=original\b/i.test(rawUrl)
      ? '原始视频直链（category=original）'
      : '原始视频线路（未转码标识）';
    return {
      kind,
      label: '原画',
      reason,
      chipFillClass: 'bg-emerald-50',
      chipBorderClass: 'border-emerald-200/90 hover:border-emerald-400',
      chipActiveBorderClass: 'border-blue-600 ring-2 ring-blue-500/35 shadow-xs',
      chipTextClass: 'text-emerald-950',
      chipTagClass: 'bg-emerald-100/90 text-emerald-800',
      badgeClass: 'bg-emerald-100/90 text-emerald-800 border border-emerald-200/80',
      dotClass: 'bg-emerald-500',
    };
  }
  if (kind === 'transcoded') {
    const reason = /[?&]category=transcoded\b/i.test(rawUrl)
      ? '转码视频直链（category=transcoded）'
      : '转码视频线路（含转码说明/标识）';
    return {
      kind,
      label: '转码',
      reason,
      chipFillClass: 'bg-amber-50',
      chipBorderClass: 'border-amber-200/90 hover:border-amber-400',
      chipActiveBorderClass: 'border-blue-600 ring-2 ring-blue-500/35 shadow-xs',
      chipTextClass: 'text-amber-950',
      chipTagClass: 'bg-amber-100/90 text-amber-800',
      badgeClass: 'bg-amber-100/90 text-amber-800 border border-amber-200/80',
      dotClass: 'bg-amber-500',
    };
  }
  return {
    kind: 'unknown',
    label: '',
    reason: '',
    chipFillClass: 'bg-slate-50',
    chipBorderClass: 'border-slate-200/90 hover:border-slate-400',
    chipActiveBorderClass: 'border-blue-600 ring-2 ring-blue-500/35 shadow-xs',
    chipTextClass: 'text-slate-800',
    chipTagClass: 'bg-slate-200/70 text-slate-700',
    badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200/80',
    dotClass: 'bg-slate-400',
  };
}

export function formatContainerDisplayLabel(container: StreamContainerType): string {
  switch (container) {
    case 'mpegts':
      return 'MPEG-TS';
    case 'mkv':
      return 'MKV';
    case 'flv':
      return 'FLV';
    case 'avi':
      return 'AVI';
    case 'mp4':
      return 'MP4';
    case 'webm':
      return 'WebM';
    case 'hls':
      return 'HLS';
    default:
      return '';
  }
}

export function formatHumanFileSize(bytes?: number | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${Math.round(bytes / (1024 * 1024))} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

export function parseContentRangeTotalBytes(contentRange?: string | null): number | null {
  if (!contentRange) return null;
  const match = /\/(\d+)\s*$/.exec(contentRange.trim());
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function buildWebViewDecodeErrorMessage(
  errCode: number | undefined,
  container: StreamContainerType,
  canUseNativeExo: boolean
): string {
  if (isWebViewUnsupportedContainer(container)) {
    const label = formatContainerDisplayLabel(container);
    if (canUseNativeExo) {
      return `检测到 ${label} 封装视频流（浏览器内核无法直接解封装），请点击下方「内置 ExoPlayer 硬解播放」`;
    }
    return `检测到 ${label} 封装视频流（浏览器内核不支持该封装/HEVC 编码），请开启悬浮窗权限使用内置 ExoPlayer 硬解，或复制到 MX/VLC 播放`;
  }
  if (errCode === 2) {
    return '视频网络加载失败（代理通道较慢或连接中断，可切换直连或重试）';
  }
  if (errCode === 3) {
    return '视频解码失败（可能为 HEVC/H.265 或 AC3 编码），建议切换内置 ExoPlayer 硬解或外置播放器';
  }
  if (errCode === 4) {
    return '内置浏览器内核无法打开该视频流（可能为 HEVC 编码、超大索引或链路超时），请切换内置硬解或切换直连重试';
  }
  return '内置播放器无法直接解码该视频地址（可能需要硬件解码或切换直连），请切换内置硬解或重试';
}

/**
 * Performs a 4 KB Range probe against the local 127.0.0.1 streaming proxy
 * to inspect X-SF-Detected-Container, Content-Type, Content-Range total size,
 * magic bytes, and MP4 HEVC/moov index hints in a single RTT.
 */
export async function probeLoopbackStreamContainer(
  proxyUrl: string,
  timeoutMs = 4500
): Promise<StreamContainerProbeResult | null> {
  if (!proxyUrl || !/^http:\/\/127\.0\.0\.1:\d+\//i.test(proxyUrl)) {
    return null;
  }
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    ac && typeof window !== 'undefined'
      ? window.setTimeout(() => ac.abort(), timeoutMs)
      : null;
  try {
    const res = await fetch(proxyUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-4095' },
      cache: 'no-store',
      ...(ac ? { signal: ac.signal } : {}),
    });
    if (!res.ok && res.status !== 206) {
      return null;
    }
    const headerContainer = res.headers.get('X-SF-Detected-Container');
    const contentType = res.headers.get('Content-Type') || '';
    const totalSizeBytes =
      parseContentRangeTotalBytes(res.headers.get('Content-Range')) ??
      (() => {
        const cl = Number(res.headers.get('Content-Length') || '0');
        return Number.isFinite(cl) && cl > 1024 ? cl : null;
      })();

    let container = parseDetectedContainerHeader(headerContainer, contentType);
    let hasHevc = false;
    let hasUnsupportedAudio = false;
    let moovBytes: number | null = null;

    if (container === 'unknown' || container === 'mp4') {
      const buf = await res.arrayBuffer();
      const u8 = new Uint8Array(buf);
      if (container === 'unknown') {
        container = sniffContainerFromBytes(u8);
      }
      if (container === 'mp4') {
        const hints = detectMp4CodecHintsFromHeader(u8);
        hasHevc = hints.hasHevc;
        hasUnsupportedAudio = hints.hasUnsupportedAudio;
        moovBytes = hints.moovBytes;
      }
    } else {
      // Cancel body download immediately for non-MP4 streams when header gave exact container
      void res.body?.cancel?.().catch(() => {});
    }
    return {
      container,
      contentType,
      totalSizeBytes,
      hasHevc,
      hasUnsupportedAudio,
      moovBytes,
    };
  } catch {
    return null;
  } finally {
    if (timer !== null && typeof window !== 'undefined') {
      window.clearTimeout(timer);
    }
  }
}
