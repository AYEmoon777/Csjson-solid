import { isMagnetLink } from './magnet.ts';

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

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readBoxType(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

function parseMvhdBoxAt(bytes: Uint8Array, payloadStart: number, boxEnd: number): number | null {
  if (payloadStart + 20 > boxEnd || boxEnd > bytes.byteLength) return null;
  const version = bytes[payloadStart];
  let timescale = 0;
  let duration = 0;
  if (version === 0) {
    if (payloadStart + 20 > bytes.byteLength) return null;
    timescale = readUint32BE(bytes, payloadStart + 12);
    duration = readUint32BE(bytes, payloadStart + 16);
  } else if (version === 1) {
    if (payloadStart + 32 > bytes.byteLength) return null;
    timescale = readUint32BE(bytes, payloadStart + 20);
    const hi = readUint32BE(bytes, payloadStart + 24);
    const lo = readUint32BE(bytes, payloadStart + 28);
    duration = hi * 4294967296 + lo;
  } else {
    return null;
  }
  if (!Number.isFinite(timescale) || timescale < 1 || timescale > 10_000_000) return null;
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const seconds = duration / timescale;
  if (!Number.isFinite(seconds) || seconds < 0.5 || seconds > 86_400) return null;
  return Math.round(seconds * 10) / 10;
}

/**
 * Extracts real playback duration (seconds) from an MP4 `mvhd` Movie Header box inside `moov`.
 * Works on opening slices (faststart MP4s like PikPak original, even with 16MB+ `moov` because
 * `mvhd` is always at the start of `moov`) as well as tail slices (non-faststart MP4s).
 */
export function parseMp4DurationSeconds(bytes: Uint8Array): number | null {
  const len = bytes.byteLength;
  if (len < 32) return null;

  // 1) Structured top-level walk when buffer begins at file offset 0 (ftyp/moov/free/wide/mdat)
  let offset = 0;
  let steps = 0;
  while (offset + 8 <= len && steps < 12) {
    steps++;
    const size32 = readUint32BE(bytes, offset);
    const type = readBoxType(bytes, offset + 4);
    let headerSize = 8;
    let boxSize = size32;
    if (size32 === 1 && offset + 16 <= len) {
      headerSize = 16;
      const hi = readUint32BE(bytes, offset + 8);
      const lo = readUint32BE(bytes, offset + 12);
      boxSize = hi * 4294967296 + lo;
    } else if (size32 === 0) {
      boxSize = len - offset;
    }
    if (type === 'moov') {
      let childOff = offset + headerSize;
      const childLimit = Math.min(len, offset + Math.min(boxSize, len - offset + 1_000_000));
      let childSteps = 0;
      while (childOff + 8 <= childLimit && childSteps < 24) {
        childSteps++;
        const cSize = readUint32BE(bytes, childOff);
        const cType = readBoxType(bytes, childOff + 4);
        if (cType === 'mvhd') {
          const cEnd = cSize >= 28 ? Math.min(len, childOff + cSize) : len;
          const dur = parseMvhdBoxAt(bytes, childOff + 8, cEnd);
          if (dur !== null) return dur;
        }
        if (cSize < 8) break;
        childOff += cSize;
      }
      break;
    }
    if (type !== 'ftyp' && type !== 'free' && type !== 'wide' && type !== 'skip' && type !== 'mdat' && type !== 'uuid') {
      break;
    }
    if (!Number.isFinite(boxSize) || boxSize < 8) break;
    offset += boxSize;
  }

  // 2) Fallback scan for tail slices where `mvhd` starts mid-buffer (strict version + reserved validation)
  for (let i = 4; i + 24 <= len; i++) {
    if (bytes[i] === 0x6d && bytes[i + 1] === 0x76 && bytes[i + 2] === 0x68 && bytes[i + 3] === 0x64) {
      const boxSize = readUint32BE(bytes, i - 4);
      const payload = i + 4;
      const version = bytes[payload];
      if (
        (version === 0 && boxSize >= 108 && boxSize <= 256) ||
        (version === 1 && boxSize >= 120 && boxSize <= 256)
      ) {
        // Check ISO BMFF reserved 3 bytes are all zero
        if (bytes[payload + 1] === 0 && bytes[payload + 2] === 0 && bytes[payload + 3] === 0) {
          const dur = parseMvhdBoxAt(bytes, payload, Math.min(len, i - 4 + boxSize));
          if (dur !== null) return dur;
        }
      }
    }
  }
  return null;
}

const TS_PTS_MODULO = 1n << 33n;
const TS_PTS_MASK = TS_PTS_MODULO - 1n;

function decodePesPtsAt(bytes: Uint8Array, off: number): bigint | null {
  if (off + 5 > bytes.byteLength) return null;
  const b0 = bytes[off];
  const b1 = bytes[off + 1];
  const b2 = bytes[off + 2];
  const b3 = bytes[off + 3];
  const b4 = bytes[off + 4];
  // Marker bits validation: b0 LSB=1, b2 LSB=1, b4 LSB=1
  if ((b0 & 0x01) !== 1 || (b2 & 0x01) !== 1 || (b4 & 0x01) !== 1) return null;
  const top = (b0 >> 4) & 0x0f;
  if (top !== 0x02 && top !== 0x03) return null;
  return (
    (BigInt(b0 & 0x0e) << 29n) |
    (BigInt(b1) << 22n) |
    (BigInt(b2 & 0xfe) << 14n) |
    (BigInt(b3) << 7n) |
    (BigInt(b4 & 0xfe) >> 1n)
  );
}

/**
 * Finds the earliest (`fromEnd = false`) or latest (`fromEnd = true`) valid 33-bit 90kHz PES PTS
 * inside a raw 188-byte MPEG-TS buffer (e.g. PikPak `category=transcoded`).
 */
export function extractPesPtsFromTsBuffer(bytes: Uint8Array, fromEnd: boolean): bigint | null {
  const len = bytes.byteLength;
  if (len < 376) return null;

  // Locate true 188-byte packet alignment (two consecutive 0x47 sync bytes)
  let align = -1;
  const maxProbe = Math.min(len - 376, 188 * 4);
  for (let i = 0; i <= maxProbe; i++) {
    if (bytes[i] === 0x47 && bytes[i + 188] === 0x47) {
      if (i + 376 >= len || bytes[i + 376] === 0x47) {
        align = i;
        break;
      }
    }
  }
  if (align < 0) return null;

  const packetCount = Math.floor((len - align) / 188);
  const startIdx = fromEnd ? packetCount - 1 : 0;
  const endIdx = fromEnd ? -1 : packetCount;
  const step = fromEnd ? -1 : 1;

  for (let p = startIdx; p !== endIdx; p += step) {
    const pkt = align + p * 188;
    const pusi = (bytes[pkt + 1] & 0x40) !== 0;
    if (!pusi) continue;
    const afc = (bytes[pkt + 3] >> 4) & 0x03;
    if (afc === 0 || afc === 2) continue; // no payload
    let off = pkt + 4;
    if (afc === 3) {
      const afLen = bytes[off];
      off += 1 + afLen;
    }
    if (off + 14 > pkt + 188) continue;
    // PES start code prefix 0x00 0x00 0x01
    if (bytes[off] !== 0x00 || bytes[off + 1] !== 0x00 || bytes[off + 2] !== 0x01) continue;
    const streamId = bytes[off + 3];
    // Accept video (0xE0-0xEF) and audio (0xC0-0xDF) elementary streams
    const isMediaStream =
      (streamId >= 0xe0 && streamId <= 0xef) || (streamId >= 0xc0 && streamId <= 0xdf);
    if (!isMediaStream) continue;
    const ptsDtsFlags = (bytes[off + 7] >> 6) & 0x03;
    if (ptsDtsFlags !== 2 && ptsDtsFlags !== 3) continue;
    const pts = decodePesPtsAt(bytes, off + 9);
    if (pts !== null) return pts;
  }
  return null;
}

/**
 * Computes real MPEG-TS duration (seconds) from head + tail byte slices via 33-bit PES PTS wrap math.
 */
export function computeTsDurationSeconds(
  headBytes: Uint8Array,
  tailBytes: Uint8Array
): number | null {
  const headPts = extractPesPtsFromTsBuffer(headBytes, false);
  const tailPts = extractPesPtsFromTsBuffer(tailBytes, true);
  if (headPts === null || tailPts === null) return null;
  const deltaPts = (tailPts - headPts) & TS_PTS_MASK;
  // Reject backward/rollover anomalies exceeding half the 33-bit clock (~13.2 hours)
  if (deltaPts >= 1n << 32n) return null;
  const seconds = Number(deltaPts) / 90_000;
  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 46_800) return null;
  return Math.round(seconds * 10) / 10;
}

/**
 * Returns percentage (1-100) of route duration relative to the longest known route in the list.
 */
export function getRouteDurationRatioPct(
  durationSeconds?: number,
  maxDurationSeconds?: number
): number | null {
  if (
    typeof durationSeconds !== 'number' ||
    typeof maxDurationSeconds !== 'number' ||
    !Number.isFinite(durationSeconds) ||
    !Number.isFinite(maxDurationSeconds) ||
    durationSeconds <= 0 ||
    maxDurationSeconds <= 0
  ) {
    return null;
  }
  return Math.max(1, Math.min(100, Math.round((durationSeconds / maxDurationSeconds) * 100)));
}

/**
 * Flags a route whose real duration is notably shorter than the longest known route in the same
 * video's route list (e.g. PikPak half-duration transcoded or truncated original files).
 */
export function isRouteDurationSignificantlyShorter(
  durationSeconds?: number,
  maxDurationSeconds?: number
): boolean {
  if (
    typeof durationSeconds !== 'number' ||
    typeof maxDurationSeconds !== 'number' ||
    !Number.isFinite(durationSeconds) ||
    !Number.isFinite(maxDurationSeconds) ||
    durationSeconds <= 0 ||
    maxDurationSeconds <= 0
  ) {
    return false;
  }
  return durationSeconds < maxDurationSeconds * 0.78 && maxDurationSeconds - durationSeconds >= 300;
}

/**
 * Returns true for container formats that Android WebView HTML5 <video> cannot demux natively
 * and that should automatically route through the built-in Media3 ExoPlayer hardware engine.
 */
export function isWebViewUnsupportedContainer(container: StreamContainerType): boolean {
  return container === 'mpegts' || container === 'mkv' || container === 'flv' || container === 'avi';
}

/**
 * Returns true when a 4 KB Range probe indicates the stream should skip WebView HTML5 <video>
 * and immediately jump into Media3 ExoPlayer hardware decoding (avoiding duplicate huge moov downloads).
 */
export function shouldPromoteProbeToNativeExo(
  probe: Pick<StreamContainerProbeResult, 'container'> &
    Partial<
      Pick<StreamContainerProbeResult, 'hasHevc' | 'hasUnsupportedAudio' | 'moovBytes' | 'totalSizeBytes'>
    >,
  options?: { browserCanPlayHevc?: boolean }
): boolean {
  if (isWebViewUnsupportedContainer(probe.container)) {
    return true;
  }
  if (probe.container !== 'mp4') {
    return false;
  }
  if (probe.hasUnsupportedAudio) {
    return true;
  }
  const moovBytes = probe.moovBytes ?? 0;
  const totalBytes = probe.totalSizeBytes ?? 0;
  // Oversized moov index table (>= 6 MB) alone wastes huge bandwidth/memory inside WebView <video>
  if (moovBytes >= 6 * 1024 * 1024) {
    return true;
  }
  if (probe.hasHevc) {
    if (!options?.browserCanPlayHevc) return true;
    if (moovBytes >= 4 * 1024 * 1024) return true;
    if (totalBytes >= 1024 * 1024 * 1024) return true;
  }
  return false;
}

/**
 * Identifies URLs whose real container or codecs should be fast-probed via a single 4 KB Range RTT
 * over loopback before WebView <video> starts downloading large indexes (PikPak transcoded/original,
 * extensionless cloud downloads, MKV/TS/FLV/AVI, and direct MP4/M4V/MOV streams).
 */
export function shouldProactivelySniffStreamContainer(url: string): boolean {
  const raw = (url || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return false;
  if (/[?&]category=(?:transcoded|original)\b/i.test(raw)) return true;
  if (/mypikpak\.com\/download/i.test(raw)) return true;
  if (/\/download(?:\/|\?)|[?&]fid=|\/file\//i.test(raw)) return true;
  if (/\.(?:ts|m2ts|mkv|flv|avi|mp4|m4v|mov)(?:[?#]|$)/i.test(raw)) return true;
  return false;
}

export type StreamVariantKind = 'original' | 'transcoded' | 'magnet' | 'unknown';

export interface StreamVariantInfo {
  kind: StreamVariantKind;
  /** Compact human label: '原画' | '转码' | '磁力' | '' */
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

  // 1. Explicit magnet URLs or magnet hints always get their own tag.
  if (isMagnetLink(rawUrl) || isMagnetLink(decodedUrl) || /磁力|(?<![a-z])magnet(?![a-z])/i.test(hintText)) {
    return 'magnet';
  }

  // 2. Explicit URL variant parameters take precedence over stale route/history hints.
  const urlIsTranscoded =
    /[?&](?:category|type|mode|kind|profile|variant|fmt|quality|src)=transcod(?:e|ed|ing)\b/i.test(decodedUrl) ||
    /[?&](?:transcode|transcoded|is_transcoded)=(?:1|true|yes)\b/i.test(decodedUrl) ||
    /(?:^|\/|[_-])transcod(?:e|ed|ing)(?:\/|\?|$|[_-])/i.test(decodedUrl) ||
    /(?:re-?encode|hls_transcode|x264_transcode)/i.test(decodedUrl);
  if (urlIsTranscoded) {
    return 'transcoded';
  }

  const urlIsOriginal =
    /[?&](?:category|type|mode|kind|profile|variant|src)=(?:original|raw|source)\b/i.test(decodedUrl) ||
    /[?&](?:is_original|original)=(?:1|true|yes)\b/i.test(decodedUrl) ||
    /(?:^|\/)(?:original|raw|source)(?:\/|\?|$)/i.test(decodedUrl);
  if (urlIsOriginal) {
    return 'original';
  }

  // 3. Fallback to display hints (serverLabel / statusText / lineName).
  if (/转码|转制|二次编码|压缩版|压制版|transcod(?:e|ed|ing)/i.test(hintText)) {
    return 'transcoded';
  }

  if (/原画|原始|源文件|未转码|直出原片|(?<![a-z])original(?![a-z])/i.test(hintText)) {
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
  if (kind === 'magnet') {
    const reason = /keepshare\.org/i.test(rawUrl)
      ? '磁力链接（KeepShare 云播封装）· 支持唤起本机播放器或在线云播'
      : '磁力链接（BT/P2P）· 支持唤起本机磁力播放器或 Webtor 在线播放';
    return {
      kind,
      label: '磁力',
      reason,
      chipFillClass: 'bg-violet-50',
      chipBorderClass: 'border-violet-200/90 hover:border-violet-400',
      chipActiveBorderClass: 'border-blue-600 ring-2 ring-blue-500/35 shadow-xs',
      chipTextClass: 'text-violet-950',
      chipTagClass: 'bg-violet-100/90 text-violet-800',
      badgeClass: 'bg-violet-100/90 text-violet-800 border border-violet-200/80',
      dotClass: 'bg-violet-500',
    };
  }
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

export interface Http416RangeDiagnostic {
  is416: boolean;
  isMidStreamAnomaly: boolean;
  requestedBytes: number | null;
  totalBytes: number | null;
  progressPct: number | null;
}

/**
 * Inspects native proxy HTTP 416 error traces (e.g. `416[bytes=6752872604-|bytes *\/10866617343]`)
 * to distinguish mid-stream CDN range rejections (start < total) from true EOF (start >= total).
 */
export function parseHttp416RangeDiagnostic(errorMsg?: string | null): Http416RangeDiagnostic {
  const msg = (errorMsg || '').trim();
  const is416 = /(?:^|[^\d])416(?:[^\d]|$)|OUT_OF_RANGE/i.test(msg);
  if (!is416) {
    return {
      is416: false,
      isMidStreamAnomaly: false,
      requestedBytes: null,
      totalBytes: null,
      progressPct: null,
    };
  }
  const traceMatch = /416\[\s*bytes\s*=\s*(\d+)-(?:\d*)\s*\|\s*bytes\s+(?:\*|\d+-\d+)\/(\d+)\s*\]/i.exec(msg);
  if (traceMatch) {
    const requestedBytes = Number(traceMatch[1]);
    const totalBytes = Number(traceMatch[2]);
    if (Number.isFinite(requestedBytes) && Number.isFinite(totalBytes) && totalBytes > 0) {
      const isMidStreamAnomaly = requestedBytes >= 0 && requestedBytes < totalBytes;
      const progressPct = Math.max(1, Math.min(99, Math.round((requestedBytes / totalBytes) * 100)));
      return {
        is416: true,
        isMidStreamAnomaly,
        requestedBytes,
        totalBytes,
        progressPct: isMidStreamAnomaly ? progressPct : 100,
      };
    }
  }
  if (/CDN\s*分片范围被拒/.test(msg)) {
    return {
      is416: true,
      isMidStreamAnomaly: true,
      requestedBytes: null,
      totalBytes: null,
      progressPct: null,
    };
  }
  return {
    is416: true,
    isMidStreamAnomaly: false,
    requestedBytes: null,
    totalBytes: null,
    progressPct: null,
  };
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
