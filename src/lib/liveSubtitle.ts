import {
  isNativeSubtitleTranscribeAvailable,
  proxyAwareFetch,
  transcribeNativeSubtitlePcm,
} from './nativeBrowser';
import {
  clampStreamingChunkMs,
  clampStreamingOverlapMs,
  clampSyncOffsetMs,
  normalizeAsrLanguage,
  normalizeLocalModel,
  normalizeOpenAsrQuant,
  normalizeSyncStrategy,
  normalizeVadMode,
  type AsrLanguage,
  type AsrSyncStrategy,
  type AsrVadMode,
  type OpenAsrQuant,
  type SenseVoicePrecision,
  type SubtitleLocalModel,
  type TinyAsrDecodeMode,
} from './asrModels';

export type {
  AsrLanguage,
  AsrSyncStrategy,
  AsrVadMode,
  OpenAsrQuant,
  SenseVoicePrecision,
  SubtitleLocalModel,
  TinyAsrDecodeMode,
};

export type SubtitleDisplayMode = 'bilingual' | 'zh' | 'ja';
export type SubtitleFontSize = 'sm' | 'md' | 'lg';
export type SubtitleEnginePref = 'auto' | 'local' | 'cloud';
export type SubtitleCloudProvider = 'free_cloud' | 'custom_backend';
export type SubtitleActiveEngine = 'system_local' | 'sherpa_local' | 'cloud' | 'none';

export interface SubtitleEntry {
  id: string;
  ja: string;
  zh: string;
  timestampMs: number;
}

export interface SubtitlePrefs {
  mode: SubtitleDisplayMode;
  fontSize: SubtitleFontSize;
  enginePref: SubtitleEnginePref;
  cloudProvider: SubtitleCloudProvider;
  syncEnabled: boolean;
  karaokeEnabled: boolean;
  localModel: SubtitleLocalModel;
  senseVoicePrecision: SenseVoicePrecision;
  tinyAsrDecodeMode: TinyAsrDecodeMode;
  openAsrQuant: OpenAsrQuant;
  asrLanguage: AsrLanguage;
  asrUseItn: boolean;
  asrThreads: number;
  vadMode: AsrVadMode;
  streamingChunkMs: number;
  streamingOverlapMs: number;
  syncStrategy: AsrSyncStrategy;
  syncOffsetMs: number;
  timelineLocked?: boolean;
  cinemaMode?: boolean;
  animeCustomUrl: string;
}

export interface SubtitleSyncCue {
  id: string;
  startMs: number;
  endMs: number;
  ja: string;
  zh: string;
  /** Normalized cumulative vocal-activity curve [0..1] across [startMs, endMs] */
  energyCurve?: number[];
  engine?: string;
  asrLatencyMs?: number;
}

export interface KaraokeProgressState {
  /** Continuous character position in [0, ja.length] */
  charProgress: number;
  /** Count of fully spoken characters [0, ja.length] */
  litCount: number;
  /** Index of the currently active syllable/character (-1 when not inside text) */
  activeIndex: number;
  /** Sub-character sweep fraction [0, 1] for the active character */
  activeFraction: number;
  /** Overall normalized vocal fill ratio [0, 1] */
  fillRatio: number;
}

const SUBTITLE_PREFS_KEY = 'sf_live_subtitle_prefs_v1';

export function loadSubtitlePrefs(): SubtitlePrefs {
  const defaults: SubtitlePrefs = {
    mode: 'bilingual',
    fontSize: 'md',
    enginePref: 'auto',
    cloudProvider: 'free_cloud',
    syncEnabled: true,
    karaokeEnabled: true,
    localModel: 'sensevoice',
    senseVoicePrecision: 'int8',
    tinyAsrDecodeMode: 'accurate',
    openAsrQuant: 'q4_k',
    asrLanguage: 'ja',
    asrUseItn: false,
    asrThreads: 0,
    vadMode: 'standard',
    streamingChunkMs: 900,
    streamingOverlapMs: 320,
    syncStrategy: 'auto',
    syncOffsetMs: 0,
    timelineLocked: false,
    cinemaMode: false,
    animeCustomUrl: '',
  };
  try {
    const raw = window.localStorage.getItem(SUBTITLE_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SubtitlePrefs>;
    const mode: SubtitleDisplayMode =
      parsed.mode === 'zh' || parsed.mode === 'ja' || parsed.mode === 'bilingual'
        ? parsed.mode
        : 'bilingual';
    const fontSize: SubtitleFontSize =
      parsed.fontSize === 'sm' || parsed.fontSize === 'lg' || parsed.fontSize === 'md'
        ? parsed.fontSize
        : 'md';
    const enginePref: SubtitleEnginePref =
      parsed.enginePref === 'local' || parsed.enginePref === 'cloud' || parsed.enginePref === 'auto'
        ? parsed.enginePref
        : 'auto';
    const cloudProvider: SubtitleCloudProvider =
      parsed.cloudProvider === 'custom_backend' || parsed.cloudProvider === 'free_cloud'
        ? parsed.cloudProvider
        : 'free_cloud';
    const syncEnabled = typeof parsed.syncEnabled === 'boolean' ? parsed.syncEnabled : true;
    const karaokeEnabled = typeof parsed.karaokeEnabled === 'boolean' ? parsed.karaokeEnabled : true;
    const localModel: SubtitleLocalModel = normalizeLocalModel(parsed.localModel);
    const senseVoicePrecision: SenseVoicePrecision =
      parsed.senseVoicePrecision === 'fp32' ? 'fp32' : 'int8';
    const tinyAsrDecodeMode: TinyAsrDecodeMode =
      parsed.tinyAsrDecodeMode === 'fast' || parsed.tinyAsrDecodeMode === 'balanced'
        ? parsed.tinyAsrDecodeMode
        : 'accurate';
    const openAsrQuant: OpenAsrQuant = normalizeOpenAsrQuant(parsed.openAsrQuant);
    const asrLanguage: AsrLanguage = normalizeAsrLanguage(parsed.asrLanguage);
    const asrUseItn = typeof parsed.asrUseItn === 'boolean' ? parsed.asrUseItn : false;
    const asrThreads =
      typeof parsed.asrThreads === 'number' && Number.isFinite(parsed.asrThreads)
        ? Math.max(0, Math.min(6, Math.round(parsed.asrThreads)))
        : 0;
    const vadMode: AsrVadMode = normalizeVadMode(parsed.vadMode);
    const streamingChunkMs = clampStreamingChunkMs(parsed.streamingChunkMs);
    const streamingOverlapMs = clampStreamingOverlapMs(parsed.streamingOverlapMs);
    const syncStrategy: AsrSyncStrategy = normalizeSyncStrategy(parsed.syncStrategy);
    const syncOffsetMs = clampSyncOffsetMs(parsed.syncOffsetMs);
    const timelineLocked = typeof parsed.timelineLocked === 'boolean' ? parsed.timelineLocked : false;
    const cinemaMode = typeof parsed.cinemaMode === 'boolean' ? parsed.cinemaMode : false;
    const animeCustomUrl =
      typeof parsed.animeCustomUrl === 'string' ? parsed.animeCustomUrl.trim() : '';
    return {
      mode,
      fontSize,
      enginePref,
      cloudProvider,
      syncEnabled,
      karaokeEnabled,
      localModel,
      senseVoicePrecision,
      tinyAsrDecodeMode,
      openAsrQuant,
      asrLanguage,
      asrUseItn,
      asrThreads,
      vadMode,
      streamingChunkMs,
      streamingOverlapMs,
      syncStrategy,
      syncOffsetMs,
      timelineLocked,
      cinemaMode,
      animeCustomUrl,
    };
  } catch {
    return defaults;
  }
}

export function saveSubtitlePrefs(prefs: SubtitlePrefs): void {
  try {
    window.localStorage.setItem(SUBTITLE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export interface AutoSubtitlePlan {
  recommendedEngine: Exclude<SubtitleActiveEngine, 'none'>;
  osTag: string;
  shortSummary: string;
  needsModelDownload: boolean;
  needsCloudConfig: boolean;
}

/**
 * Mirrors LiveSubtitleEngine's Android OS-version-aware engine selection rules
 * so the UI can display crisp guidance and automatic routing badges for
 * Android 11/12 (API < 33) vs Android 13+ (API >= 33) vs Web.
 */
export function resolveAutoSubtitlePlan(input: {
  isNative: boolean;
  androidSdk?: number;
  androidRelease?: string;
  enginePref: SubtitleEnginePref;
  cloudProvider?: SubtitleCloudProvider;
  hasCloudEndpoint: boolean;
  modelDownloaded: boolean;
}): AutoSubtitlePlan {
  const sdk = typeof input.androidSdk === 'number' && input.androidSdk > 0 ? input.androidSdk : 0;
  const osTag =
    sdk > 0
      ? `Android ${input.androidRelease || (sdk >= 34 ? '14' : sdk === 33 ? '13' : sdk === 32 || sdk === 31 ? '12' : '11')}`
      : input.isNative
        ? 'Android'
        : 'Web';
  const cloudProvider: SubtitleCloudProvider = input.cloudProvider || 'free_cloud';
  const cloudReady = cloudProvider === 'free_cloud' || input.hasCloudEndpoint;

  if (!input.isNative) {
    return {
      recommendedEngine: 'cloud',
      osTag,
      shortSummary: '云端免费识别',
      needsModelDownload: false,
      needsCloudConfig: false,
    };
  }

  const isApi33Plus = sdk >= 33;

  if (input.enginePref === 'cloud') {
    return {
      recommendedEngine: 'cloud',
      osTag,
      shortSummary: cloudProvider === 'free_cloud' ? '免费公益云端' : '自建云端低耗',
      needsModelDownload: false,
      needsCloudConfig: !cloudReady,
    };
  }

  if (input.enginePref === 'local') {
    if (input.modelDownloaded) {
      return {
        recommendedEngine: 'sherpa_local',
        osTag,
        shortSummary: '手动·本地离线',
        needsModelDownload: false,
        needsCloudConfig: false,
      };
    }
    if (isApi33Plus) {
      return {
        recommendedEngine: 'system_local',
        osTag,
        shortSummary: '手动·本地 NPU',
        needsModelDownload: false,
        needsCloudConfig: false,
      };
    }
    return {
      recommendedEngine: 'sherpa_local',
      osTag,
      shortSummary: '手动·需下模型',
      needsModelDownload: true,
      needsCloudConfig: false,
    };
  }

  // Auto mode: OS-version-aware selection
  if (isApi33Plus) {
    if (input.modelDownloaded) {
      return {
        recommendedEngine: 'sherpa_local',
        osTag,
        shortSummary: `${osTag} 自动→本地离线`,
        needsModelDownload: false,
        needsCloudConfig: false,
      };
    }
    return {
      recommendedEngine: 'system_local',
      osTag,
      shortSummary: `${osTag} 自动→NPU`,
      needsModelDownload: false,
      needsCloudConfig: false,
    };
  }

  if (input.modelDownloaded) {
    return {
      recommendedEngine: 'sherpa_local',
      osTag,
      shortSummary: `${osTag} 自动→本地离线`,
      needsModelDownload: false,
      needsCloudConfig: false,
    };
  }

  if (cloudReady) {
    return {
      recommendedEngine: 'cloud',
      osTag,
      shortSummary:
        cloudProvider === 'free_cloud'
          ? `${osTag} 自动→免费云端`
          : `${osTag} 自动→自建云端`,
      needsModelDownload: false,
      needsCloudConfig: false,
    };
  }

  return {
    recommendedEngine: 'sherpa_local',
    osTag,
    shortSummary: `${osTag} 自动→本地模型`,
    needsModelDownload: true,
    needsCloudConfig: false,
  };
}

/**
 * Removes all punctuation, brackets, quotes, tags, and symbols from Japanese
 * and Chinese subtitle text while preserving Japanese Katakana prolonged sound
 * mark 'ー' (U+30FC) and clean single-space phrase boundaries.
 */
export function stripSubtitlePunctuation(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<\|[^|>]*\|>/g, ' ')
    .replace(/[\uD800-\uDFFF\u2600-\u27BF]/g, '')
    .replace(/["'`‘’“”«»‹›「」『』（）()【】《》〈〉〔〕［］[\]｛｝{}｢｣]+/g, '')
    .replace(/[。、，．！？：；…‥・･｡､‧—–―~〜,.!?;:/\\|@#$%^&*_+=<>-]+/g, ' ')
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSubtitleLine(raw: string): string {
  return stripSubtitlePunctuation(raw || '');
}

/**
 * Strips SenseVoice metadata tags, emojis, punctuation, known silence
 * hallucinations, and single-character noise blips from ASR outputs.
 */
export function cleanCloudSubtitleJapanese(raw: string): string {
  const stripped = stripSubtitlePunctuation(raw);
  if (!stripped) return '';
  const low = stripped.toLowerCase();
  if (
    low.includes('subtitles by') ||
    low.includes('amara') ||
    low.includes('thank you for watching') ||
    low.includes('thanks for watching') ||
    stripped.includes('ご視聴ありがとう') ||
    stripped.includes('チャンネル登録')
  ) {
    return '';
  }
  const meaningful = stripped.replace(/\s+/g, '');
  if (meaningful.length <= 1) return '';
  return stripped;
}

/**
 * Computes the optimal look-ahead lead window (ms) from measured ASR+translation
 * RTT and typical speech chunk duration so subtitles arrive BEFORE the main video
 * playhead reaches each spoken phrase.
 */
export function computeOptimalSyncLeadMs(
  measuredAsrRttMs: number,
  chunkDurationMs = 2100,
  prevLeadMs?: number,
  strategy?: AsrSyncStrategy
): number {
  const safeRtt = Number.isFinite(measuredAsrRttMs) ? Math.max(200, Math.min(6000, measuredAsrRttMs)) : 1000;
  if (!strategy) {
    // Backward-compatible default formula when caller omits strategy
    const safeChunk = Number.isFinite(chunkDurationMs) ? Math.max(2100, Math.min(2600, chunkDurationMs)) : 2100;
    const rawTarget = Math.round(safeChunk + 300 + safeRtt + 750);
    const clamped = Math.max(3200, Math.min(8200, rawTarget));
    if (typeof prevLeadMs === 'number' && Number.isFinite(prevLeadMs) && prevLeadMs > 0) {
      return Math.round(Math.max(3200, Math.min(8200, prevLeadMs * 0.65 + clamped * 0.35)));
    }
    return clamped;
  }
  const chunkMs = Number.isFinite(chunkDurationMs) ? Math.max(550, Math.min(3600, chunkDurationMs)) : 1300;
  let minLead = 1600;
  let maxLead = 5800;
  let margin = 420;
  let pausePad = 220;
  let emaWeight = 0.55;
  if (strategy === 'low_latency') {
    minLead = 1000;
    maxLead = 3800;
    margin = 180;
    pausePad = 140;
    emaWeight = 0.4;
  } else if (strategy === 'high_accuracy') {
    minLead = 3200;
    maxLead = 9200;
    margin = 850;
    pausePad = 420;
    emaWeight = 0.68;
  } else if (strategy === 'auto') {
    if (safeRtt < 950) {
      minLead = 1200;
      maxLead = 4200;
      margin = 220;
      pausePad = 160;
      emaWeight = 0.45;
    } else if (safeRtt > 2200) {
      minLead = 2400;
      maxLead = 7400;
      margin = 520;
      pausePad = 240;
      emaWeight = 0.55;
    }
  }
  const rawTarget = Math.round(chunkMs + pausePad + safeRtt + margin);
  const clamped = Math.max(minLead, Math.min(maxLead, rawTarget));
  if (typeof prevLeadMs === 'number' && Number.isFinite(prevLeadMs) && prevLeadMs > 0) {
    return Math.round(Math.max(minLead, Math.min(maxLead, prevLeadMs * emaWeight + clamped * (1 - emaWeight))));
  }
  return clamped;
}

/**
 * Converts a sequence of frame RMS values into a monotonic cumulative vocal
 * activity curve [0..1] of length `bins` so karaoke sweeps naturally pause on
 * breaths/commas and accelerate during dense spoken syllables.
 */
export function buildNormalizedEnergyCurve(sliceRms: number[], bins = 32): number[] {
  const safeBins = Math.max(4, Math.min(64, Math.round(bins)));
  if (!sliceRms || sliceRms.length === 0) {
    return Array.from({ length: safeBins }, (_, i) => (i + 1) / safeBins);
  }
  const maxRms = Math.max(0.0001, ...sliceRms.map((v) => (Number.isFinite(v) && v > 0 ? v : 0)));
  const threshold = maxRms * 0.14;
  const binWeights = new Array<number>(safeBins).fill(0);

  for (let i = 0; i < safeBins; i++) {
    const start = Math.floor((i * sliceRms.length) / safeBins);
    const end = Math.max(start + 1, Math.floor(((i + 1) * sliceRms.length) / safeBins));
    let sum = 0;
    for (let j = start; j < end && j < sliceRms.length; j++) {
      const r = Number.isFinite(sliceRms[j]) && sliceRms[j] > 0 ? sliceRms[j] : 0;
      sum += r;
    }
    const avg = sum / Math.max(1, end - start);
    if (avg < threshold) {
      binWeights[i] = 0.08;
    } else {
      const norm = Math.min(1, avg / maxRms);
      binWeights[i] = 0.25 + 0.75 * Math.sqrt(norm);
    }
  }

  const total = binWeights.reduce((acc, w) => acc + w, 0) || 1;
  const curve = new Array<number>(safeBins);
  let acc = 0;
  for (let i = 0; i < safeBins; i++) {
    acc += binWeights[i];
    curve[i] = Math.min(1, acc / total);
  }
  curve[safeBins - 1] = 1;
  return curve;
}

/**
 * Samples a normalized cumulative vocal activity curve at time ratio `t` in [0, 1].
 */
export function sampleEnergyCurve(curve: number[] | undefined, normalizedTime: number): number {
  const t = Math.max(0, Math.min(1, Number.isFinite(normalizedTime) ? normalizedTime : 0));
  if (!curve || curve.length < 2) return t;
  const scaled = t * (curve.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  if (idx >= curve.length - 1) return curve[curve.length - 1];
  return curve[idx] + (curve[idx + 1] - curve[idx]) * frac;
}

const SMALL_KANA_RE = /[っゃゅょぁぃぅぇぉッャュョァィゥェォゎヮ]/;
const COMMA_PAUSE_RE = /[、,，…・]/;
const END_PUNCT_RE = /[。．.！!？?「」『』（）()~〜]/;
const KANJI_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/;

/**
 * Assigns Japanese mora duration weights per character so karaoke progression
 * matches natural spoken rhythm (kanji ~1.65 morae, small kana glides fast,
 * commas hold a brief natural breath).
 */
export function computeJapaneseCharWeights(ja: string): number[] {
  const chars = Array.from(ja || '');
  return chars.map((ch) => {
    if (/\s/.test(ch)) return 0.25;
    if (END_PUNCT_RE.test(ch)) return 0.3;
    if (COMMA_PAUSE_RE.test(ch)) return 0.72;
    if (SMALL_KANA_RE.test(ch)) return 0.45;
    if (KANJI_RE.test(ch)) return 1.65;
    if (/[a-zA-Z0-9]/.test(ch)) return 0.65;
    return 1.0;
  });
}

/**
 * Computes exact sub-character Japanese karaoke highlight progress for a given
 * normalized playback time [0..1] inside a cue, modulated by its vocal energy curve.
 */
export function computeJapaneseKaraokeState(
  ja: string,
  normalizedTime: number,
  energyCurve?: number[]
): KaraokeProgressState {
  const chars = Array.from(ja || '');
  const len = chars.length;
  if (len === 0) {
    return { charProgress: 0, litCount: 0, activeIndex: -1, activeFraction: 0, fillRatio: 0 };
  }
  const t = Math.max(0, Math.min(1, Number.isFinite(normalizedTime) ? normalizedTime : 0));
  const vocalProgress = sampleEnergyCurve(energyCurve, t);
  if (vocalProgress <= 0) {
    return { charProgress: 0, litCount: 0, activeIndex: 0, activeFraction: 0, fillRatio: 0 };
  }
  if (vocalProgress >= 1) {
    return { charProgress: len, litCount: len, activeIndex: len - 1, activeFraction: 1, fillRatio: 1 };
  }

  const weights = computeJapaneseCharWeights(ja);
  const totalWeight = weights.reduce((a, b) => a + b, 0) || len;
  const targetWeight = vocalProgress * totalWeight;

  let acc = 0;
  for (let i = 0; i < len; i++) {
    const w = weights[i] || 1;
    if (acc + w >= targetWeight) {
      const frac = Math.max(0, Math.min(1, (targetWeight - acc) / w));
      return {
        charProgress: i + frac,
        litCount: i,
        activeIndex: i,
        activeFraction: frac,
        fillRatio: vocalProgress,
      };
    }
    acc += w;
  }

  return { charProgress: len, litCount: len, activeIndex: len - 1, activeFraction: 1, fillRatio: 1 };
}

/**
 * Picks the exact timestamped subtitle cue for the current video playback position (ms).
 * Pre-displays an upcoming cue 220ms before speech onset so the viewer's eye scans it
 * comfortably before the first syllable, seamlessly hands off 120ms ahead on back-to-back
 * lines, and gently holds finished cues for `holdAfterMs` during natural pauses.
 */
export function pickActiveSubtitleCue(
  cues: SubtitleSyncCue[],
  playPosMs: number,
  holdAfterMs = 560,
  preDisplayLeadMs = 220
): SubtitleSyncCue | null {
  if (!cues || cues.length === 0 || !Number.isFinite(playPosMs)) return null;
  const handoffLeadMs = Math.min(120, preDisplayLeadMs);

  // 1) Active speaking cue (with crisp 120ms handoff to the next back-to-back cue)
  let active: SubtitleSyncCue | null = null;
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (playPosMs >= c.startMs - handoffLeadMs && playPosMs <= c.endMs) {
      active = c;
    }
  }
  if (active) return active;

  // 2) Pre-display upcoming cue 220ms early when no earlier cue is speaking
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (playPosMs >= c.startMs - preDisplayLeadMs && playPosMs <= c.endMs) {
      return c;
    }
  }

  // 3) Check for a recently completed cue still within natural hold tail
  for (let i = cues.length - 1; i >= 0; i--) {
    const c = cues[i];
    if (playPosMs > c.endMs && playPosMs <= c.endMs + holdAfterMs) {
      return c;
    }
  }
  return null;
}

export function computeFloatRms(samples: Float32Array): number {
  if (!samples || samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / samples.length);
}

/**
 * Downsamples Float32 PCM [-1, 1] from any input sample rate to 16-bit signed
 * little-endian Int16 PCM at `targetRate` (default 16kHz mono).
 */
export function downsampleFloat32ToInt16(
  input: Float32Array,
  inputRate: number,
  targetRate = 16000
): Int16Array {
  if (!input || input.length === 0) return new Int16Array(0);
  const safeInRate = inputRate > 0 ? inputRate : targetRate;
  const safeOutRate = targetRate > 0 ? targetRate : 16000;
  const ratio = safeInRate / safeOutRate;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLen);

  if (Math.abs(ratio - 1) < 0.001) {
    for (let i = 0; i < outLen; i++) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    }
    return out;
  }

  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let acc = 0;
    for (let j = start; j < end; j++) {
      acc += input[j];
    }
    const avg = acc / (end - start);
    const clamped = Math.max(-1, Math.min(1, avg));
    out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return out;
}

/**
 * Wraps 16-bit signed mono PCM samples into a standard RIFF/WAVE binary buffer.
 */
export function encodePcm16ToWavBytes(samples: Int16Array, sampleRate = 16000): Uint8Array {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byteRate = sampleRate * channels * bytesPerSample
  view.setUint16(32, 2, true); // blockAlign
  view.setUint16(34, 16, true); // bitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(offset, samples[i], true);
    offset += 2;
  }
  return new Uint8Array(buf);
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Appends or updates the latest subtitle line in history, preventing duplicate
 * entries when a partial line refines into its final form or translation arrives.
 */
export function appendSubtitleHistory(
  history: SubtitleEntry[],
  rawJa: string,
  rawZh: string,
  maxItems = 30
): SubtitleEntry[] {
  const ja = normalizeSubtitleLine(rawJa);
  const zh = normalizeSubtitleLine(rawZh);
  if (!ja && !zh) return history;

  const now = Date.now();
  const prev = history[history.length - 1];
  if (prev) {
    const sameJa = ja && prev.ja && (prev.ja === ja || ja.startsWith(prev.ja) || prev.ja.startsWith(ja));
    const sameZh = zh && prev.zh && prev.zh === zh;
    const withinWindow = now - prev.timestampMs < 9000;
    if ((sameJa || sameZh) && withinWindow) {
      const updated: SubtitleEntry = {
        ...prev,
        ja: ja || prev.ja,
        zh: zh || prev.zh,
        timestampMs: now,
      };
      return [...history.slice(0, -1), updated];
    }
  }

  const next: SubtitleEntry = {
    id: `${now}_${Math.random().toString(36).slice(2, 7)}`,
    ja,
    zh,
    timestampMs: now,
  };
  const merged = [...history, next];
  return merged.length > maxItems ? merged.slice(merged.length - maxItems) : merged;
}

interface AttachedAudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
}

const videoAudioGraphCache = new WeakMap<HTMLVideoElement, AttachedAudioGraph>();

export interface WebSubtitleSyncStatus {
  buffering: boolean;
  leadMs: number;
  measuredLatencyMs: number;
  lookAheadActive: boolean;
  cinemaMode?: boolean;
  bufferedCueCount?: number;
  targetCueCount?: number;
  etaMs?: number;
  readyFlash?: boolean;
}

export interface WebSubtitleTapCallbacks {
  onCaption: (caption: {
    ja: string;
    zh: string;
    engine: string;
    latencyMs?: number;
    karaoke?: KaraokeProgressState;
    cueStartMs?: number;
    cueEndMs?: number;
  }) => void;
  onKaraokeTick?: (frame: {
    ja: string;
    zh: string;
    karaoke: KaraokeProgressState;
    visible: boolean;
  }) => void;
  onSyncState?: (state: WebSubtitleSyncStatus) => void;
  onStatus: (status: string, engine?: string) => void;
}

export interface IngestedMediaSegment {
  key: string;
  startSec: number;
  durationSec: number;
  bytes: Uint8Array;
  initBytes?: Uint8Array | null;
  isAudioOnly?: boolean;
}

export interface WebSubtitleTapOptions {
  endpointUrl?: string;
  syncEnabled?: boolean;
  /** When true (HLS.js streams), decodes audio directly from in-memory media segments (zero CORS, zero Android WebView MediaCodec silence) */
  segmentCaptureMode?: boolean;
  enginePref?: SubtitleEnginePref;
  cloudProvider?: SubtitleCloudProvider;
  hasCustomBackend?: boolean;
  isNativeApp?: boolean;
  localModel?: SubtitleLocalModel;
  senseVoicePrecision?: SenseVoicePrecision;
  tinyAsrDecodeMode?: TinyAsrDecodeMode;
  openAsrQuant?: OpenAsrQuant;
  asrLanguage?: AsrLanguage;
  asrUseItn?: boolean;
  asrThreads?: number;
  syncOffsetMs?: number;
  syncStrategy?: AsrSyncStrategy;
  vadMode?: AsrVadMode;
  cinemaMode?: boolean;
  streamingChunkMs?: number;
  streamingOverlapMs?: number;
  /** Optional same-origin proxy URL for non-HLS cross-origin MP4 shadow capture on Web */
  proxyMediaUrl?: string;
  /** Optional media loader to attach HLS/MP4 stream onto the hidden silent look-ahead <video> */
  attachShadowMedia?: (shadowVideo: HTMLVideoElement) => (() => void) | void;
}

export interface WebSubtitleTapController {
  stop: () => void;
  reset: () => void;
  skipSyncWait: () => void;
  ingestMediaSegment: (seg: IngestedMediaSegment) => void;
  setSyncOffsetMs?: (offsetMs: number) => void;
  setSyncStrategy?: (strategy: AsrSyncStrategy) => void;
  setVadMode?: (mode: AsrVadMode) => void;
  setCinemaMode?: (enabled: boolean) => void;
}

/**
 * Pure TypeScript 188-byte MPEG-TS audio elementary stream demuxer.
 * Extracts raw ADTS AAC / MP3 payloads from audio PES packets (stream_id 0xC0..0xDF)
 * so Web Audio `decodeAudioData` can decode HLS `.ts` segments completely in-memory
 * with zero CORS taint and zero Android WebView hardware MediaCodec silence.
 */
export function extractAudioTrackFromMpegTs(tsBytes: Uint8Array): Uint8Array | null {
  if (!tsBytes || tsBytes.byteLength < 188) return null;

  // Locate TS sync byte 0x47 aligned to 188-byte packet stride
  let startOffset = -1;
  const maxProbe = Math.min(tsBytes.byteLength - 188, 188 * 4);
  for (let i = 0; i <= maxProbe; i++) {
    if (tsBytes[i] === 0x47 && (i + 188 >= tsBytes.byteLength || tsBytes[i + 188] === 0x47)) {
      startOffset = i;
      break;
    }
  }
  if (startOffset < 0) return null;

  let audioPid = -1;
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  for (let p = startOffset; p + 188 <= tsBytes.byteLength; p += 188) {
    if (tsBytes[p] !== 0x47) continue;
    const b1 = tsBytes[p + 1];
    const b2 = tsBytes[p + 2];
    const b3 = tsBytes[p + 3];
    const pusi = (b1 & 0x40) !== 0;
    const pid = ((b1 & 0x1f) << 8) | b2;
    if (pid === 0x1fff) continue; // null stuffing packet

    const afc = (b3 >> 4) & 0x03;
    if (afc === 0 || afc === 2) continue; // no payload
    let payloadOffset = p + 4;
    if (afc === 3) {
      const afLen = tsBytes[payloadOffset];
      payloadOffset += 1 + afLen;
    }
    const packetEnd = p + 188;
    if (payloadOffset >= packetEnd) continue;

    if (pusi && payloadOffset + 9 <= packetEnd) {
      if (
        tsBytes[payloadOffset] === 0x00 &&
        tsBytes[payloadOffset + 1] === 0x00 &&
        tsBytes[payloadOffset + 2] === 0x01
      ) {
        const streamId = tsBytes[payloadOffset + 3];
        if (streamId >= 0xc0 && streamId <= 0xdf) {
          if (audioPid < 0) {
            audioPid = pid;
          }
          if (pid === audioPid) {
            const pesHeaderDataLen = tsBytes[payloadOffset + 8];
            const esStart = payloadOffset + 9 + pesHeaderDataLen;
            if (esStart < packetEnd) {
              const slice = tsBytes.subarray(esStart, packetEnd);
              chunks.push(slice);
              totalBytes += slice.byteLength;
            }
          }
          continue;
        }
      }
    }

    if (audioPid >= 0 && pid === audioPid) {
      const slice = tsBytes.subarray(payloadOffset, packetEnd);
      chunks.push(slice);
      totalBytes += slice.byteLength;
    }
  }

  if (totalBytes < 64) return null;
  const out = new Uint8Array(totalBytes);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return out;
}

const DIRECT_FREE_CLOUD_TIERS = [
  { host: 'https://funaudiollm-sensevoice.hf.space', endpoint: 'recognize_cpu', label: '免费云端 SenseVoice', isWhisper: false },
  { host: 'https://funaudiollm-sensevoice.hf.space', endpoint: 'model_inference', label: '免费云端 GPU 备用', isWhisper: false },
  { host: 'https://hf-audio-whisper-large-v3.hf.space', endpoint: 'transcribe', label: '免费云端 Whisper', isWhisper: true },
] as const;

const directTierCooldownUntil = [0, 0, 0];

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  options?: { useProxyAware?: boolean; activeControllers?: Set<AbortController> }
): Promise<Response> {
  const controller = new AbortController();
  const activeSet = options?.activeControllers;
  activeSet?.add(controller);
  const timer = window.setTimeout(() => {
    controller.abort();
  }, Math.max(1500, timeoutMs));
  try {
    const reqInit: RequestInit = { ...init, signal: controller.signal };
    if (options?.useProxyAware) {
      return await proxyAwareFetch(url, reqInit, true);
    }
    return await fetch(url, reqInit);
  } finally {
    window.clearTimeout(timer);
    activeSet?.delete(controller);
  }
}

async function translateJaToZhDirect(
  jaText: string,
  activeControllers?: Set<AbortController>
): Promise<string> {
  const cleaned = jaText.trim();
  if (!cleaned) return '';
  try {
    const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=ja&tl=zh-CN&dt=t&q=${encodeURIComponent(cleaned)}`;
    const r = await fetchWithTimeout(gtxUrl, { method: 'GET' }, 7000, {
      useProxyAware: true,
      activeControllers,
    });
    if (r.ok) {
      const data = (await r.json().catch(() => null)) as unknown;
      if (Array.isArray(data) && Array.isArray(data[0])) {
        const joined = (data[0] as unknown[])
          .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
          .join('');
        const norm = normalizeSubtitleLine(joined);
        if (norm) return norm;
      }
    }
  } catch {
    // fallback to MyMemory below
  }
  try {
    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(cleaned)}&langpair=ja|zh-CN`;
    const r = await fetchWithTimeout(mmUrl, { method: 'GET' }, 7000, {
      useProxyAware: true,
      activeControllers,
    });
    if (r.ok) {
      const data = (await r.json().catch(() => null)) as { responseData?: { translatedText?: string } } | null;
      const norm = normalizeSubtitleLine(data?.responseData?.translatedText || '');
      if (norm) return norm;
    }
  } catch {
    // ignore
  }
  return '';
}

async function transcribeWavDirectFreeCloud(
  wavBytes: Uint8Array,
  activeControllers?: Set<AbortController>,
  isStopped?: () => boolean
): Promise<{
  ja: string;
  zh: string;
  engine: string;
  error?: string;
}> {
  const now = Date.now();
  let sawQuota = false;

  for (let i = 0; i < DIRECT_FREE_CLOUD_TIERS.length; i++) {
    if (isStopped?.()) {
      return { ja: '', zh: '', engine: '' };
    }
    const tier = DIRECT_FREE_CLOUD_TIERS[i];
    if (now < directTierCooldownUntil[i]) {
      if (directTierCooldownUntil[i] - now > 60_000) sawQuota = true;
      continue;
    }
    try {
      const form = new FormData();
      const wavCopy = new Uint8Array(wavBytes.byteLength);
      wavCopy.set(wavBytes);
      form.append('files', new Blob([wavCopy], { type: 'audio/wav' }), 'chunk.wav');
      const uploadResp = await fetchWithTimeout(
        `${tier.host}/gradio_api/upload`,
        { method: 'POST', body: form },
        12_000,
        { activeControllers }
      );
      if (uploadResp.status === 429) {
        sawQuota = true;
        directTierCooldownUntil[i] = Date.now() + 10 * 60_000;
        continue;
      }
      if (!uploadResp.ok) {
        directTierCooldownUntil[i] = Date.now() + 45_000;
        continue;
      }
      const uploaded = (await uploadResp.json().catch(() => null)) as string[] | null;
      const remotePath = Array.isArray(uploaded) && uploaded[0] ? String(uploaded[0]) : '';
      if (!remotePath) {
        directTierCooldownUntil[i] = Date.now() + 45_000;
        continue;
      }

      const callResp = await fetchWithTimeout(
        `${tier.host}/gradio_api/call/${tier.endpoint}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            data: [
              {
                path: remotePath,
                orig_name: 'chunk.wav',
                mime_type: 'audio/wav',
                meta: { _type: 'gradio.FileData' },
              },
              tier.isWhisper ? 'transcribe' : 'ja',
            ],
          }),
        },
        12_000,
        { activeControllers }
      );
      if (callResp.status === 429) {
        sawQuota = true;
        directTierCooldownUntil[i] = Date.now() + 10 * 60_000;
        continue;
      }
      if (!callResp.ok) {
        directTierCooldownUntil[i] = Date.now() + 45_000;
        continue;
      }
      const callJson = (await callResp.json().catch(() => null)) as { event_id?: string } | null;
      const eventId = callJson?.event_id?.trim();
      if (!eventId) {
        directTierCooldownUntil[i] = Date.now() + 45_000;
        continue;
      }

      const sseResp = await fetchWithTimeout(
        `${tier.host}/gradio_api/call/${tier.endpoint}/${eventId}`,
        { method: 'GET', headers: { Accept: 'text/event-stream' } },
        18_000,
        { activeControllers }
      );
      if (sseResp.status === 429) {
        sawQuota = true;
        directTierCooldownUntil[i] = Date.now() + 10 * 60_000;
        continue;
      }
      if (!sseResp.ok) {
        directTierCooldownUntil[i] = Date.now() + 45_000;
        continue;
      }
      const sseText = await sseResp.text();
      let lastEvent = '';
      let rawText = '';
      let completed = false;
      let hitQuotaErr = false;
      for (const line of sseText.split(/\r?\n/)) {
        if (line.startsWith('event:')) {
          lastEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          if (lastEvent === 'complete') {
            completed = true;
            try {
              const parsed = JSON.parse(payload) as unknown;
              rawText = Array.isArray(parsed) && typeof parsed[0] === 'string' ? parsed[0] : String(parsed ?? '');
            } catch {
              rawText = payload;
            }
            break;
          } else if (lastEvent === 'error') {
            if (/quota|exceeded|rate|429|limit|gpu/i.test(payload)) {
              hitQuotaErr = true;
            }
            break;
          }
        }
      }
      if (completed) {
        const cleanJa = cleanCloudSubtitleJapanese(rawText);
        const zh = cleanJa && !isStopped?.()
          ? await translateJaToZhDirect(cleanJa, activeControllers)
          : '';
        return { ja: cleanJa, zh, engine: tier.label };
      }
      if (hitQuotaErr) {
        sawQuota = true;
        directTierCooldownUntil[i] = Date.now() + 10 * 60_000;
      } else {
        directTierCooldownUntil[i] = Date.now() + 45_000;
      }
    } catch {
      if (isStopped?.()) {
        return { ja: '', zh: '', engine: '' };
      }
      directTierCooldownUntil[i] = Date.now() + 30_000;
    }
  }

  return {
    ja: '',
    zh: '',
    engine: '',
    error: sawQuota
      ? '免费公益云端时段额度已满，可稍后重试或配置自建后端'
      : '免费云端识别暂时繁忙，正在自动重试',
  };
}

/**
 * Low-overhead Web Audio PCM capture with:
 * 1) CORS-free HLS.js in-memory segment audio demux + `decodeAudioData` (immune to CORS & Android WebView MediaCodec silence)
 * 2) Native Android `LiveSubtitleEngine` PCM bridge (local Sherpa-ONNX + 3-tier Free Cloud + Custom Backend + ProxyRouter)
 * 3) Direct Free Cloud fallback + VOD Look-Ahead Sync & 60fps Energy-Aligned Japanese Karaoke highlighting
 */
export function startWebVideoSubtitleTap(
  video: HTMLVideoElement,
  callbacks: WebSubtitleTapCallbacks,
  endpointOrOptions: string | WebSubtitleTapOptions = '/api/subtitle/transcribe-ja'
): WebSubtitleTapController {
  const opts: WebSubtitleTapOptions =
    typeof endpointOrOptions === 'string'
      ? { endpointUrl: endpointOrOptions }
      : endpointOrOptions;
  const endpointUrl = opts.endpointUrl || '/api/subtitle/transcribe-ja';
  const wantSync = opts.syncEnabled !== false;
  const segmentCaptureMode = Boolean(opts.segmentCaptureMode);
  const enginePref = opts.enginePref || 'auto';
  const cloudProvider = opts.cloudProvider || 'free_cloud';
  const hasCustomBackend = opts.hasCustomBackend !== false;
  const isNativeApp = Boolean(opts.isNativeApp);
  const localModel: SubtitleLocalModel = normalizeLocalModel(opts.localModel);
  const senseVoicePrecision: SenseVoicePrecision = opts.senseVoicePrecision === 'fp32' ? 'fp32' : 'int8';
  const tinyAsrDecodeMode: TinyAsrDecodeMode =
    opts.tinyAsrDecodeMode === 'fast' || opts.tinyAsrDecodeMode === 'balanced'
      ? opts.tinyAsrDecodeMode
      : 'accurate';
  const openAsrQuant: OpenAsrQuant = normalizeOpenAsrQuant(opts.openAsrQuant);
  const asrLanguage: AsrLanguage = normalizeAsrLanguage(opts.asrLanguage);
  const asrUseItn = Boolean(opts.asrUseItn);
  const asrThreads =
    typeof opts.asrThreads === 'number' ? Math.max(0, Math.min(6, Math.round(opts.asrThreads))) : 0;
  let currentSyncOffsetMs = clampSyncOffsetMs(opts.syncOffsetMs);
  let currentSyncStrategy: AsrSyncStrategy = normalizeSyncStrategy(opts.syncStrategy);
  let currentVadMode: AsrVadMode = normalizeVadMode(opts.vadMode);
  let currentCinemaMode = Boolean(opts.cinemaMode);
  const CINEMA_TARGET_CUES = 3;
  const CINEMA_SAFETY_TIMEOUT_MS = 12_000;
  let measuredDecodeMs = 0;
  let cinemaReadyFlash = false;
  let cinemaManualUnlock = false;
  let cinemaEtaRemainingMs = 0;
  let cinemaDeadlineAtWall = 0;
  let cinemaEtaTickTimer: number | null = null;
  let cinemaReadyFlashTimer: number | null = null;

  let stopped = false;
  const activeAbortControllers = new Set<AbortController>();
  let processor: ScriptProcessorNode | null = null;
  let muteSink: GainNode | null = null;
  let shadowVideo: HTMLVideoElement | null = null;
  let shadowCleanup: (() => void) | null = null;
  let shadowAudioCtx: AudioContext | null = null;
  let decodeAudioCtx: AudioContext | null = null;
  let lookAheadActive = false;
  let syncBuffering = false;
  let pausedMainForSync = false;
  let prebufferDeadlineTimer: number | null = null;
  let shadowSyncInterval: number | null = null;
  let rafId: number | null = null;
  let fellBackFromShadow = false;

  let targetLeadMs = 4800;
  let measuredLatencyMs = 0;
  let cueQueue: SubtitleSyncCue[] = [];
  let lastDispatchedCueId = '';
  let directCue: { ja: string; zh: string; startedAt: number; durationMs: number; energyCurve?: number[] } | null = null;

  let speechChunks: Int16Array[] = [];
  let speechRmsFrames: number[] = [];
  let speechSamples = 0;
  let speechStartMediaMs = 0;
  let speechEndMediaMs = 0;
  let speechStartedAtWall = 0;
  let lastVoiceAtWall = 0;
  let softDipStartWall = 0;
  let inFlightCount = 0;
  let lastContextJa = '';
  let nonZeroSeen = false;
  let playingSilentFrames = 0;
  let seekGeneration = 0;

  // Segment-decoded utterance pipeline (CORS-free HLS mode)
  interface PendingUtterance {
    pcm16: Int16Array;
    startMs: number;
    endMs: number;
    rmsFrames: number[];
    gen: number;
  }
  const processedSegmentKeys = new Set<string>();
  let pendingUtterances: PendingUtterance[] = [];
  const MAX_RAW_SEGMENT_BYTES = 8 * 1024 * 1024;
  const MAX_AUDIO_DECODE_BYTES = 6 * 1024 * 1024;
  const MAX_PENDING_DECODE_SEGMENTS = 4;
  const MAX_PENDING_UTTERANCES = 10;
  let pendingDecodeQueue: Array<{ seg: IngestedMediaSegment; gen: number }> = [];
  let decodingSegment = false;

  const TARGET_RATE = 16000;
  const getVadThreshold = () =>
    currentVadMode === 'anime_bgm' ? 0.012 : currentVadMode === 'sensitive' ? 0.0055 : 0.008;
  const isLocalNativeRoute =
    isNativeSubtitleTranscribeAvailable() &&
    (enginePref === 'local' || enginePref === 'auto');
  const getStrategyTiming = () => {
    if (currentSyncStrategy === 'low_latency') {
      return {
        preDisplayLeadMs: 140,
        holdAfterMs: 200,
        staleDropMs: 200,
        softDipFlushMs: 70,
        catchUpRate: 1.5,
      };
    }
    if (currentSyncStrategy === 'high_accuracy') {
      return {
        preDisplayLeadMs: 280,
        holdAfterMs: 880,
        staleDropMs: 900,
        softDipFlushMs: 160,
        catchUpRate: 1.32,
      };
    }
    if (currentSyncStrategy === 'balanced') {
      return {
        preDisplayLeadMs: 220,
        holdAfterMs: 460,
        staleDropMs: 450,
        softDipFlushMs: 110,
        catchUpRate: 1.38,
      };
    }
    // auto: dynamically adapts to live RTT
    if (measuredLatencyMs > 0 && measuredLatencyMs < 950) {
      return {
        preDisplayLeadMs: 160,
        holdAfterMs: 300,
        staleDropMs: 280,
        softDipFlushMs: 85,
        catchUpRate: 1.45,
      };
    }
    if (measuredLatencyMs > 2200) {
      return {
        preDisplayLeadMs: 230,
        holdAfterMs: 520,
        staleDropMs: 300,
        softDipFlushMs: 95,
        catchUpRate: 1.48,
      };
    }
    return {
      preDisplayLeadMs: 200,
      holdAfterMs: 440,
      staleDropMs: 420,
      softDipFlushMs: 105,
      catchUpRate: 1.4,
    };
  };
  const getActiveLimits = () =>
    computeAdaptiveSubtitleChunkLimits({
      sampleRate: TARGET_RATE,
      isFp32:
        (senseVoicePrecision === 'fp32' &&
          (localModel === 'sensevoice' || localModel === 'sensevoice_anime_ja')) ||
        (localModel === 'openasr' && openAsrQuant === 'fp16'),
      isLocalNative: isLocalNativeRoute,
      measuredLatencyMs,
      syncStrategy: currentSyncStrategy,
    });
  const MAX_CONCURRENT_REQUESTS = isLocalNativeRoute ? 1 : 3;

  const countUpcomingBufferedCues = () => {
    const curPlayMs = (Number.isFinite(video.currentTime) ? video.currentTime : 0) * 1000;
    return cueQueue.filter((c) => c.endMs > curPlayMs - 300).length;
  };

  const isVodStream = () => Number.isFinite(video.duration) && video.duration > 15;

  const emitSyncState = () => {
    const bufferedCueCount = countUpcomingBufferedCues();
    callbacks.onSyncState?.({
      buffering: syncBuffering,
      leadMs: targetLeadMs,
      measuredLatencyMs,
      lookAheadActive,
      cinemaMode: currentCinemaMode,
      bufferedCueCount,
      targetCueCount: CINEMA_TARGET_CUES,
      etaMs: syncBuffering ? Math.max(0, cinemaEtaRemainingMs) : 0,
      readyFlash: cinemaReadyFlash,
    });
  };

  const stopCinemaTimers = () => {
    if (cinemaEtaTickTimer !== null) {
      window.clearInterval(cinemaEtaTickTimer);
      cinemaEtaTickTimer = null;
    }
    if (prebufferDeadlineTimer !== null) {
      window.clearTimeout(prebufferDeadlineTimer);
      prebufferDeadlineTimer = null;
    }
  };

  const clearBuffers = () => {
    speechChunks = [];
    speechRmsFrames = [];
    speechSamples = 0;
    speechStartMediaMs = 0;
    speechEndMediaMs = 0;
    speechStartedAtWall = 0;
    lastVoiceAtWall = 0;
    softDipStartWall = 0;
  };

  const finishSyncPrebuffer = (showReadyFlash = false) => {
    const wasBuffering = syncBuffering;
    const shouldResume = pausedMainForSync && !stopped;
    syncBuffering = false;
    pausedMainForSync = false;
    cinemaEtaRemainingMs = 0;
    cinemaDeadlineAtWall = 0;
    stopCinemaTimers();
    if (shadowVideo && !stopped) {
      shadowVideo.playbackRate = getStrategyTiming().catchUpRate;
    }
    if (showReadyFlash && wasBuffering && !stopped) {
      cinemaReadyFlash = true;
      if (cinemaReadyFlashTimer !== null) {
        window.clearTimeout(cinemaReadyFlashTimer);
      }
      cinemaReadyFlashTimer = window.setTimeout(() => {
        cinemaReadyFlashTimer = null;
        cinemaReadyFlash = false;
        if (!stopped) emitSyncState();
      }, 720);
    } else if (!showReadyFlash) {
      cinemaReadyFlash = false;
      if (cinemaReadyFlashTimer !== null) {
        window.clearTimeout(cinemaReadyFlashTimer);
        cinemaReadyFlashTimer = null;
      }
    }
    emitSyncState();
    if (shouldResume) {
      void video.play().catch(() => {});
    }
  };

  const beginCinemaPrebuffer = () => {
    if (
      stopped ||
      !currentCinemaMode ||
      !lookAheadActive ||
      !isVodStream() ||
      cinemaManualUnlock
    ) {
      return;
    }
    const buffered = countUpcomingBufferedCues();
    if (buffered >= CINEMA_TARGET_CUES) {
      if (syncBuffering) finishSyncPrebuffer(true);
      return;
    }
    if (syncBuffering) return;
    syncBuffering = true;
    cinemaReadyFlash = false;
    if (cinemaReadyFlashTimer !== null) {
      window.clearTimeout(cinemaReadyFlashTimer);
      cinemaReadyFlashTimer = null;
    }
    pausedMainForSync = true;
    try {
      video.pause();
    } catch {
      // ignore pause errors
    }
    if (shadowVideo && !stopped) {
      shadowVideo.playbackRate = 1.6;
      if (shadowVideo.paused && !shadowVideo.ended) {
        void shadowVideo.play().catch(() => {});
      }
    }
    const estMs = estimateCinemaPrebufferEtaMs({
      targetCues: CINEMA_TARGET_CUES,
      bufferedCues: buffered,
      measuredLatencyMs,
      measuredDecodeMs,
      concurrency: MAX_CONCURRENT_REQUESTS,
    });
    cinemaEtaRemainingMs = estMs;
    cinemaDeadlineAtWall = Date.now() + CINEMA_SAFETY_TIMEOUT_MS;
    stopCinemaTimers();
    cinemaEtaTickTimer = window.setInterval(() => {
      if (stopped || !syncBuffering) {
        stopCinemaTimers();
        return;
      }
      const curBuffered = countUpcomingBufferedCues();
      if (curBuffered >= CINEMA_TARGET_CUES) {
        finishSyncPrebuffer(true);
        return;
      }
      const dynamicEta = estimateCinemaPrebufferEtaMs({
        targetCues: CINEMA_TARGET_CUES,
        bufferedCues: curBuffered,
        measuredLatencyMs,
        measuredDecodeMs,
        concurrency: MAX_CONCURRENT_REQUESTS,
      });
      const safetyLeft = Math.max(0, cinemaDeadlineAtWall - Date.now());
      if (safetyLeft <= 0) {
        finishSyncPrebuffer(false);
        return;
      }
      // Smoothly tick down while adapting to faster/slower real latency
      cinemaEtaRemainingMs = Math.min(
        safetyLeft,
        Math.max(300, Math.round(cinemaEtaRemainingMs > 250 ? cinemaEtaRemainingMs - 250 : dynamicEta))
      );
      if (curBuffered > 0 && dynamicEta < cinemaEtaRemainingMs) {
        cinemaEtaRemainingMs = Math.min(safetyLeft, dynamicEta);
      }
      emitSyncState();
    }, 250);
    prebufferDeadlineTimer = window.setTimeout(() => {
      prebufferDeadlineTimer = null;
      if (syncBuffering && !stopped) {
        finishSyncPrebuffer(countUpcomingBufferedCues() > 0);
      }
    }, CINEMA_SAFETY_TIMEOUT_MS);
    emitSyncState();
  };

  const beginSyncPrebuffer = (fromSec: number) => {
    if (!lookAheadActive || !shadowVideo || stopped) return;
    seekGeneration++;
    cueQueue = [];
    lastDispatchedCueId = '';
    clearBuffers();
    const safeSec = Math.max(0, fromSec);
    if (syncBuffering) {
      stopCinemaTimers();
      syncBuffering = false;
      pausedMainForSync = false;
    }
    const timing = getStrategyTiming();
    try {
      const jumpSec = Math.min(2.8, targetLeadMs / 1000);
      shadowVideo.currentTime = safeSec + jumpSec * 0.5;
      shadowVideo.playbackRate = currentCinemaMode && !cinemaManualUnlock ? 1.6 : timing.catchUpRate;
      void shadowVideo.play().catch(() => {});
    } catch {
      // ignore seek before ready
    }
    if (currentCinemaMode && !cinemaManualUnlock && isVodStream()) {
      beginCinemaPrebuffer();
    } else {
      emitSyncState();
    }
  };

  const transcribePcm16Unified = async (
    mergedPcm16: Int16Array,
    prevCtx: string
  ): Promise<{ ja: string; zh: string; engine?: string; error?: string }> => {
    // 1) Native Android APK bridge -> uses LiveSubtitleEngine (Local Sherpa-ONNX / 3-tier Free Cloud / Custom Backend / ProxyRouter)
    if (isNativeSubtitleTranscribeAvailable()) {
      const rawBytes = new Uint8Array(
        mergedPcm16.buffer,
        mergedPcm16.byteOffset,
        mergedPcm16.byteLength
      );
      const nativeRes = await transcribeNativeSubtitlePcm({
        pcmBase64: bytesToBase64(rawBytes),
        enginePref,
        cloudProvider,
        cloudEndpoint: hasCustomBackend ? endpointUrl : '',
        prevContext: prevCtx,
        localModel,
        senseVoicePrecision,
        tinyAsrDecodeMode,
        openAsrQuant,
        asrLanguage,
        asrUseItn,
        asrThreads,
      });
      if (nativeRes) {
        return nativeRes;
      }
    }

    const wavBytes = encodePcm16ToWavBytes(mergedPcm16, TARGET_RATE);

    // 2) Configured backend server `/api/subtitle/transcribe-ja` (Web app or Custom Backend on APK)
    const shouldTryBackend = !isNativeApp || (cloudProvider === 'custom_backend' && hasCustomBackend);
    if (shouldTryBackend) {
      try {
        const audioBase64 = bytesToBase64(wavBytes);
        const resp = await fetchWithTimeout(
          endpointUrl,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: 'audio/wav',
              prevContext: prevCtx,
            }),
          },
          18_000,
          { useProxyAware: true, activeControllers: activeAbortControllers }
        );
        const data = (await resp.json().catch(() => ({}))) as {
          ja?: string;
          zh?: string;
          engine?: string;
          error?: string;
        };
        if (resp.ok) {
          return {
            ja: data.ja || '',
            zh: data.zh || '',
            engine: data.engine,
          };
        }
        // If relative endpoint 404s on static/APK build, fall through to direct Free Cloud ASR
        if (resp.status !== 404 && resp.status !== 405 && data.error) {
          return { ja: '', zh: '', error: data.error };
        }
      } catch {
        if (stopped) {
          return { ja: '', zh: '' };
        }
        // Fall through to direct Free Cloud ASR if backend unreachable
      }
    }

    // 3) Direct Free Public Cloud ASR fallback (zero backend, zero API key)
    return transcribeWavDirectFreeCloud(wavBytes, activeAbortControllers, () => stopped);
  };

  const commitTranscribedCue = (
    data: { ja: string; zh: string; engine?: string; error?: string },
    rttMs: number,
    chunkDurationMs: number,
    capturedStartMs: number,
    capturedEndMs: number,
    capturedRms: number[],
    isFromDirectMainTap: boolean
  ) => {
    if (data.error && !data.ja && !data.zh) {
      callbacks.onStatus(data.error);
      return;
    }

    measuredLatencyMs = measuredLatencyMs > 0 ? Math.round(measuredLatencyMs * 0.6 + rttMs * 0.4) : rttMs;
    targetLeadMs = computeOptimalSyncLeadMs(
      measuredLatencyMs,
      chunkDurationMs,
      targetLeadMs,
      currentSyncStrategy
    );
    emitSyncState();

    const ja = normalizeSubtitleLine(data.ja || '');
    const zh = normalizeSubtitleLine(data.zh || '');
    if (!ja && !zh) return;
    if (ja) lastContextJa = ja;

    const timing = getStrategyTiming();
    const energyCurve = buildNormalizedEnergyCurve(capturedRms, 32);
    const effectiveStartMs = Math.max(0, capturedStartMs - 60);
    const effectiveEndMs = Math.max(effectiveStartMs + chunkDurationMs, capturedEndMs + 140);

    if (lookAheadActive) {
      const cue: SubtitleSyncCue = {
        id: `${effectiveStartMs}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        startMs: effectiveStartMs,
        endMs: effectiveEndMs,
        ja,
        zh,
        energyCurve,
        engine: data.engine || '免费云端同步字幕',
        asrLatencyMs: rttMs,
      };
      const curPlayMs = video.currentTime * 1000;
      const mergedQueue = [...cueQueue.filter((c) => c.endMs > curPlayMs - 2000), cue]
        .sort((a, b) => a.startMs - b.startMs);
      cueQueue = (currentCinemaMode ? mergeAdjacentCinemaCues(mergedQueue) : mergedQueue).slice(-40);

      if (syncBuffering) {
        if (!currentCinemaMode) {
          finishSyncPrebuffer(false);
        } else if (countUpcomingBufferedCues() >= CINEMA_TARGET_CUES) {
          finishSyncPrebuffer(true);
        } else {
          emitSyncState();
        }
      }
      const playMs = isFromDirectMainTap ? capturedEndMs : curPlayMs + currentSyncOffsetMs;
      if (playMs >= cue.startMs - timing.preDisplayLeadMs && playMs <= cue.endMs + timing.holdAfterMs) {
        lastDispatchedCueId = cue.id;
        const normT = Math.max(0, Math.min(1, (playMs - cue.startMs) / Math.max(300, cue.endMs - cue.startMs)));
        callbacks.onCaption({
          ja,
          zh,
          engine: cue.engine || '云端同步字幕',
          latencyMs: rttMs,
          cueStartMs: cue.startMs,
          cueEndMs: cue.endMs,
          karaoke: computeJapaneseKaraokeState(ja, normT, energyCurve),
        });
      }
    } else {
      directCue = {
        ja,
        zh,
        startedAt: Date.now(),
        durationMs: chunkDurationMs,
        energyCurve,
      };
      callbacks.onCaption({
        ja,
        zh,
        engine: data.engine || '云端日语字幕',
        latencyMs: rttMs,
        karaoke: computeJapaneseKaraokeState(ja, 0.25, energyCurve),
      });
    }
  };

  const drainPendingUtterances = () => {
    if (stopped || inFlightCount >= MAX_CONCURRENT_REQUESTS) return;
    const playMs = Math.round((Number.isFinite(video.currentTime) ? video.currentTime : 0) * 1000);
    const timing = getStrategyTiming();
    // Drop already-passed utterances aggressively so cloud latency never snowballs into 8–10s lag
    const staleLagMs = timing.staleDropMs;
    const focusTargetMs = playMs + 600;
    pendingUtterances = pendingUtterances
      .filter((u) => u.gen === seekGeneration && u.endMs >= playMs - staleLagMs)
      .sort((a, b) => Math.abs(a.startMs - focusTargetMs) - Math.abs(b.startMs - focusTargetMs));

    while (!stopped && inFlightCount < MAX_CONCURRENT_REQUESTS && pendingUtterances.length > 0) {
      // Only transcribe utterances within 14s ahead of playhead so we never clog workers with far-buffered segments
      const next = pendingUtterances[0];
      if (next.startMs > playMs + 14000) break;
      pendingUtterances.shift();

      inFlightCount++;
      const reqStartedAt = Date.now();
      const chunkDurationMs = Math.max(650, Math.round((next.pcm16.length * 1000) / TARGET_RATE));
      void (async () => {
        try {
          const res = await transcribePcm16Unified(next.pcm16, lastContextJa);
          if (stopped || next.gen !== seekGeneration) return;
          commitTranscribedCue(
            res,
            Date.now() - reqStartedAt,
            chunkDurationMs,
            next.startMs,
            next.endMs,
            next.rmsFrames,
            false
          );
        } catch {
          if (!stopped) {
            callbacks.onStatus('云端字幕暂时繁忙，正在自动重试');
          }
        } finally {
          inFlightCount = Math.max(0, inFlightCount - 1);
          if (!stopped) {
            drainPendingUtterances();
          }
        }
      })();
    }
  };

  const flushToServer = async (
    tapSource: HTMLVideoElement,
    capturedStartMs: number,
    capturedEndMs: number,
    capturedRms: number[]
  ) => {
    if (stopped || inFlightCount >= MAX_CONCURRENT_REQUESTS || speechSamples < Math.round(TARGET_RATE * 0.55)) {
      if (speechSamples < Math.round(TARGET_RATE * 0.55)) {
        clearBuffers();
      }
      return;
    }
    const merged = new Int16Array(speechSamples);
    let offset = 0;
    for (const chunk of speechChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    const chunkDurationMs = Math.max(650, Math.round((merged.length * 1000) / TARGET_RATE));
    const genAtSend = seekGeneration;
    clearBuffers();

    inFlightCount++;
    const reqStartedAt = Date.now();
    try {
      const data = await transcribePcm16Unified(merged, lastContextJa);
      if (stopped || genAtSend !== seekGeneration) return;
      commitTranscribedCue(
        data,
        Date.now() - reqStartedAt,
        chunkDurationMs,
        capturedStartMs,
        capturedEndMs,
        capturedRms,
        tapSource !== shadowVideo
      );
    } catch {
      if (!stopped) {
        callbacks.onStatus('云端字幕接口暂不可达，请检查网络连接');
      }
    } finally {
      inFlightCount = Math.max(0, inFlightCount - 1);
    }
  };

  const teardownShadowVideo = () => {
    if (shadowSyncInterval !== null) {
      window.clearInterval(shadowSyncInterval);
      shadowSyncInterval = null;
    }
    video.removeEventListener('pause', onMainPause);
    video.removeEventListener('play', onMainPlay);
    video.removeEventListener('seeked', onMainSeeked);
    try {
      if (processor) {
        processor.onaudioprocess = null;
        processor.disconnect();
      }
    } catch {
      // ignore
    }
    try {
      muteSink?.disconnect();
    } catch {
      // ignore
    }
    processor = null;
    muteSink = null;
    try {
      shadowCleanup?.();
    } catch {
      // ignore
    }
    shadowCleanup = null;
    if (shadowVideo) {
      try {
        shadowVideo.pause();
        shadowVideo.removeAttribute('src');
        shadowVideo.load();
      } catch {
        // ignore
      }
      shadowVideo = null;
    }
    if (shadowAudioCtx) {
      try {
        void shadowAudioCtx.close().catch(() => {});
      } catch {
        // ignore
      }
      shadowAudioCtx = null;
    }
  };

  const isVideoCorsSafeForMediaElementSource = (el: HTMLVideoElement): boolean => {
    const srcAttr = (el.currentSrc || el.getAttribute('src') || '').trim();
    if (!srcAttr) return false;
    if (srcAttr.startsWith('blob:') || srcAttr.startsWith('data:')) return true;
    if (el.crossOrigin === 'anonymous' || el.crossOrigin === 'use-credentials') return true;
    try {
      const resolved = new URL(srcAttr, window.location.href);
      if (resolved.origin === window.location.origin) return true;
      if (resolved.pathname.startsWith('/api/media-proxy')) return true;
    } catch {
      return false;
    }
    return false;
  };

  const attachMainVideoTap = (AudioCtx: typeof AudioContext) => {
    lookAheadActive = false;
    nonZeroSeen = false;
    playingSilentFrames = 0;
    clearBuffers();

    // 1) Prefer non-destructive captureStream()/mozCaptureStream(): clones audio track without
    // rerouting or muting the <video> element's native speaker output!
    const capVideo = video as HTMLVideoElement & {
      captureStream?: () => MediaStream;
      mozCaptureStream?: () => MediaStream;
    };
    const captureFn =
      typeof capVideo.captureStream === 'function'
        ? () => capVideo.captureStream!()
        : typeof capVideo.mozCaptureStream === 'function'
          ? () => capVideo.mozCaptureStream!()
          : null;
    if (captureFn && isVideoCorsSafeForMediaElementSource(video)) {
      try {
        const stream = captureFn();
        if (stream && stream.getAudioTracks().length > 0) {
          const ctx = new AudioCtx();
          shadowAudioCtx = ctx;
          if (ctx.state === 'suspended') {
            void ctx.resume().catch(() => {});
          }
          const streamSource = ctx.createMediaStreamSource(stream);
          attachProcessorToSource(ctx, streamSource, video, AudioCtx);
          callbacks.onStatus('监听日语语音中...', '云端日语字幕');
          emitSyncState();
          return;
        }
      } catch {
        // Fall through to CORS-safe check below while keeping video speaker audio untouched
      }
    }

    // 2) CRITICAL: Never call createMediaElementSource(video) on a cross-origin element without CORS!
    // Per W3C Web Audio spec it permanently hijacks the speaker output and emits 100% silence until
    // switching to native overlay playback.
    if (!isVideoCorsSafeForMediaElementSource(video)) {
      callbacks.onStatus(
        isNativeApp
          ? '已保持原声播放；该直链受跨域限制，点右上角「置顶悬浮」即可启用实时翻译'
          : '已保持原声播放；该跨域视频轨受浏览器安全限制，请切换 HLS 线路或使用客户端'
      );
      return;
    }

    try {
      let graph = videoAudioGraphCache.get(video);
      if (!graph) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaElementSource(video);
        source.connect(ctx.destination);
        graph = { ctx, source };
        videoAudioGraphCache.set(video, graph);
      }
      if (graph.ctx.state === 'suspended') {
        void graph.ctx.resume().catch(() => {});
      }
      attachProcessorToSource(graph.ctx, graph.source, video, AudioCtx);
      callbacks.onStatus('监听日语语音中...', '云端日语字幕');
      emitSyncState();
    } catch {
      callbacks.onStatus(
        isNativeApp
          ? '已保持原声播放；点右上角「置顶悬浮」即可启用原生翻译'
          : '该视频轨受浏览器安全限制，建议切换 HLS 线路或使用客户端'
      );
    }
  };

  const attachProcessorToSource = (
    ctx: AudioContext,
    source: AudioNode,
    tapVideo: HTMLVideoElement,
    AudioCtxCtor: typeof AudioContext
  ) => {
    processor = ctx.createScriptProcessor(4096, 1, 1);
    muteSink = ctx.createGain();
    muteSink.gain.value = 0;

    const inputRate = ctx.sampleRate || 48000;
    const frameDurMs = (4096 * 1000) / inputRate;

    processor.onaudioprocess = (ev) => {
      if (stopped || tapVideo.paused || tapVideo.ended) return;
      const input = ev.inputBuffer.getChannelData(0);
      const rms = computeFloatRms(input);
      if (rms > 0.0001) {
        nonZeroSeen = true;
        playingSilentFrames = 0;
      } else if (!tapVideo.muted && tapVideo.volume > 0 && !nonZeroSeen) {
        playingSilentFrames++;
        // If hidden shadowVideo produces silent frames (CORS / autoplay / decoder limit), auto-fallback to main video!
        if (tapVideo === shadowVideo && playingSilentFrames === 24 && !fellBackFromShadow) {
          fellBackFromShadow = true;
          teardownShadowVideo();
          attachMainVideoTap(AudioCtxCtor);
          return;
        }
        if (tapVideo !== shadowVideo && playingSilentFrames === 42) {
          callbacks.onStatus(
            isNativeApp
              ? '当前直连视频受限，点右上角置顶悬浮即可原生识别'
              : '该跨域视频轨受浏览器安全限制，建议切换 HLS 线路或使用客户端'
          );
        }
      }

      const now = Date.now();
      const vadThreshold = getVadThreshold();
      const softDipThreshold = vadThreshold * 1.35;
      const curTiming = getStrategyTiming();
      const mediaNowMs = Math.max(0, Math.round(tapVideo.currentTime * 1000));
      if (rms >= vadThreshold) {
        if (speechSamples === 0) {
          speechStartedAtWall = now;
          softDipStartWall = 0;
          speechStartMediaMs = Math.max(0, Math.round(mediaNowMs - frameDurMs));
        }
        lastVoiceAtWall = now;
        speechEndMediaMs = mediaNowMs;
        speechRmsFrames.push(rms);
        const pcm16 = downsampleFloat32ToInt16(input, inputRate, TARGET_RATE);
        speechChunks.push(pcm16);
        speechSamples += pcm16.length;
        if (rms < softDipThreshold) {
          if (softDipStartWall === 0) softDipStartWall = now;
        } else {
          softDipStartWall = 0;
        }
      } else if (speechSamples > 0) {
        const curLimits = getActiveLimits();
        if (softDipStartWall === 0) softDipStartWall = now;
        if (now - lastVoiceAtWall < curLimits.pauseFlushMs) {
          speechRmsFrames.push(rms);
          const pcm16 = downsampleFloat32ToInt16(input, inputRate, TARGET_RATE);
          speechChunks.push(pcm16);
          speechSamples += pcm16.length;
        }
      }

      const limits = getActiveLimits();
      const enoughSpeechAndPaused =
        speechSamples >= limits.minSpeechSamples && lastVoiceAtWall > 0 && now - lastVoiceAtWall >= limits.pauseFlushMs;
      const softBreathSplit =
        speechSamples >= limits.softSplitSamples && softDipStartWall > 0 && now - softDipStartWall >= curTiming.softDipFlushMs;
      const reachedMaxChunk =
        speechSamples >= limits.maxSpeechSamples ||
        (speechStartedAtWall > 0 && speechSamples >= limits.minSpeechSamples && now - speechStartedAtWall >= limits.maxWallMs);

      if ((enoughSpeechAndPaused || softBreathSplit || reachedMaxChunk) && inFlightCount < MAX_CONCURRENT_REQUESTS) {
        if (!isLikelySpeechRmsFrames(speechRmsFrames, vadThreshold)) {
          clearBuffers();
          return;
        }
        const sMs = speechStartMediaMs;
        const eMs = Math.max(sMs + 650, speechEndMediaMs);
        const rmsCopy = speechRmsFrames.slice();
        void flushToServer(tapVideo, sMs, eMs, rmsCopy);
      }
    };

    source.connect(processor);
    processor.connect(muteSink);
    muteSink.connect(ctx.destination);
  };

  // Decode an in-memory HLS segment (MPEG-TS / fMP4 / AAC) sequentially with strict memory/window bounds
  const processNextDecodeSegment = () => {
    if (stopped || decodingSegment || !decodeAudioCtx || pendingDecodeQueue.length === 0) return;
    const playSec = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    pendingDecodeQueue = pendingDecodeQueue
      .filter((item) => {
        const dur = Number.isFinite(item.seg.durationSec) && item.seg.durationSec > 0 ? item.seg.durationSec : 4;
        return (
          item.gen === seekGeneration &&
          item.seg.startSec + dur >= playSec - 1.0 &&
          item.seg.startSec <= playSec + 18.0
        );
      })
      .sort((a, b) => Math.abs(a.seg.startSec - playSec) - Math.abs(b.seg.startSec - playSec));
    if (pendingDecodeQueue.length === 0) return;

    const next = pendingDecodeQueue.shift()!;
    const { seg, gen: genAtIngest } = next;
    const segStartMs = Math.max(0, Math.round(seg.startSec * 1000));

    let audioBytes: Uint8Array | null = null;
    // Detect MPEG-TS sync byte 0x47 (first byte or within first 188 bytes)
    const looksLikeMpegTs =
      !seg.isAudioOnly &&
      ((seg.bytes[0] === 0x47 && (seg.bytes.byteLength < 189 || seg.bytes[188] === 0x47)) ||
        (seg.bytes.byteLength >= 376 && seg.bytes[188] === 0x47));
    if (looksLikeMpegTs) {
      audioBytes = extractAudioTrackFromMpegTs(seg.bytes);
    } else if (seg.initBytes && seg.initBytes.byteLength > 0) {
      if (seg.initBytes.byteLength + seg.bytes.byteLength <= MAX_AUDIO_DECODE_BYTES) {
        const combined = new Uint8Array(seg.initBytes.byteLength + seg.bytes.byteLength);
        combined.set(seg.initBytes, 0);
        combined.set(seg.bytes, seg.initBytes.byteLength);
        audioBytes = combined;
      }
    } else {
      audioBytes = seg.bytes;
    }

    if (!audioBytes || audioBytes.byteLength < 64 || audioBytes.byteLength > MAX_AUDIO_DECODE_BYTES) {
      if (pendingDecodeQueue.length > 0) {
        window.setTimeout(processNextDecodeSegment, 0);
      }
      return;
    }

    // Copy to a detached ArrayBuffer because decodeAudioData neuters the buffer it receives
    const copyBuf = new ArrayBuffer(audioBytes.byteLength);
    new Uint8Array(copyBuf).set(audioBytes);
    decodingSegment = true;
    const decodeStartedAt = performance.now();

    void decodeAudioCtx
      .decodeAudioData(copyBuf)
      .then((audioBuffer) => {
        const decodeElapsed = Math.max(10, Math.round(performance.now() - decodeStartedAt));
        measuredDecodeMs =
          measuredDecodeMs > 0 ? Math.round(measuredDecodeMs * 0.65 + decodeElapsed * 0.35) : decodeElapsed;
        if (stopped || genAtIngest !== seekGeneration) return;
        const rate = audioBuffer.sampleRate || 48000;
        const len = audioBuffer.length;
        if (len < Math.round(rate * 0.25)) return;

        // Mix down to mono Float32Array
        const ch0 = audioBuffer.getChannelData(0);
        let mono: Float32Array;
        if (audioBuffer.numberOfChannels > 1) {
          const ch1 = audioBuffer.getChannelData(1);
          mono = new Float32Array(len);
          for (let i = 0; i < len; i++) {
            mono[i] = (ch0[i] + ch1[i]) * 0.5;
          }
        } else {
          mono = ch0;
        }

        // Run frame-by-frame VAD over the decoded segment to emit crisp natural utterances
        const frameSize = Math.max(512, Math.round(rate * 0.08)); // 80ms analysis frames
        const frameDurMs = (frameSize * 1000) / rate;
        let localChunks: Int16Array[] = [];
        let localRms: number[] = [];
        let localSamples = 0;
        let localStartMs = 0;
        let localEndMs = 0;
        let silentTailMs = 0;
        let softDipMs = 0;

        const emitLocalUtterance = () => {
          if (localSamples >= Math.round(TARGET_RATE * 0.58)) {
            const merged = new Int16Array(localSamples);
            let off = 0;
            for (const c of localChunks) {
              merged.set(c, off);
              off += c.length;
            }
            pendingUtterances.push({
              pcm16: merged,
              startMs: localStartMs,
              endMs: Math.max(localStartMs + 650, localEndMs),
              rmsFrames: localRms.slice(),
              gen: genAtIngest,
            });
            if (pendingUtterances.length > MAX_PENDING_UTTERANCES) {
              const curPlayMs = Math.round((Number.isFinite(video.currentTime) ? video.currentTime : 0) * 1000);
              pendingUtterances = pendingUtterances
                .filter((u) => u.gen === seekGeneration && u.endMs >= curPlayMs - 1500)
                .sort((a, b) => a.startMs - b.startMs)
                .slice(0, MAX_PENDING_UTTERANCES);
            }
          }
          localChunks = [];
          localRms = [];
          localSamples = 0;
          silentTailMs = 0;
          softDipMs = 0;
        };

        for (let offset = 0; offset < len; offset += frameSize) {
          const slice = mono.subarray(offset, Math.min(len, offset + frameSize));
          const rms = computeFloatRms(slice);
          const frameStartMs = segStartMs + Math.round((offset * 1000) / rate);
          const frameEndMs = Math.round(frameStartMs + frameDurMs);

          const segLimits = getActiveLimits();
          const vadThreshold = getVadThreshold();
          const softDipThreshold = vadThreshold * 1.35;
          const segTiming = getStrategyTiming();
          if (rms >= vadThreshold) {
            if (localSamples === 0) {
              localStartMs = frameStartMs;
              softDipMs = 0;
            }
            silentTailMs = 0;
            localEndMs = frameEndMs;
            localRms.push(rms);
            const pcm16 = downsampleFloat32ToInt16(slice, rate, TARGET_RATE);
            localChunks.push(pcm16);
            localSamples += pcm16.length;
            if (rms < softDipThreshold) {
              softDipMs += frameDurMs;
            } else {
              softDipMs = 0;
            }
          } else if (localSamples > 0) {
            silentTailMs += frameDurMs;
            softDipMs += frameDurMs;
            if (silentTailMs < segLimits.pauseFlushMs) {
              localRms.push(rms);
              const pcm16 = downsampleFloat32ToInt16(slice, rate, TARGET_RATE);
              localChunks.push(pcm16);
              localSamples += pcm16.length;
            }
          }

          const pausedDone = localSamples >= segLimits.minSpeechSamples && silentTailMs >= segLimits.pauseFlushMs;
          const softSplit = localSamples >= segLimits.softSplitSamples && softDipMs >= segTiming.softDipFlushMs;
          const maxCap = localSamples >= segLimits.maxSpeechSamples;
          if (pausedDone || softSplit || maxCap) {
            if (isLikelySpeechRmsFrames(localRms, vadThreshold)) {
              emitLocalUtterance();
            } else {
              localChunks = [];
              localRms = [];
              localSamples = 0;
              silentTailMs = 0;
              softDipMs = 0;
            }
          }
        }
        // Flush trailing utterance at segment boundary if meaningful and speech-like
        if (isLikelySpeechRmsFrames(localRms, getVadThreshold())) {
          emitLocalUtterance();
        }

        drainPendingUtterances();
      })
      .catch(() => {
        // Skip undecodable/non-audio init fragment silently
      })
      .finally(() => {
        decodingSegment = false;
        if (!stopped && pendingDecodeQueue.length > 0) {
          window.setTimeout(processNextDecodeSegment, 0);
        }
      });
  };

  const ingestMediaSegment = (seg: IngestedMediaSegment) => {
    if (stopped || !segmentCaptureMode || !decodeAudioCtx) return;
    if (!seg.bytes || seg.bytes.byteLength < 64 || seg.bytes.byteLength > MAX_RAW_SEGMENT_BYTES) return;
    const playSec = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const durSec = Number.isFinite(seg.durationSec) && seg.durationSec > 0 ? seg.durationSec : 4;
    if (seg.startSec + durSec < playSec - 1.0 || seg.startSec > playSec + 18.0) return;
    if (processedSegmentKeys.has(seg.key)) return;
    processedSegmentKeys.add(seg.key);
    if (processedSegmentKeys.size > 160) {
      const oldest = processedSegmentKeys.values().next().value;
      if (oldest) processedSegmentKeys.delete(oldest);
    }

    pendingDecodeQueue.push({ seg, gen: seekGeneration });
    if (pendingDecodeQueue.length > MAX_PENDING_DECODE_SEGMENTS) {
      pendingDecodeQueue = pendingDecodeQueue
        .sort((a, b) => Math.abs(a.seg.startSec - playSec) - Math.abs(b.seg.startSec - playSec))
        .slice(0, MAX_PENDING_DECODE_SEGMENTS);
    }
    processNextDecodeSegment();
  };

  // 60fps KTV karaoke & millisecond cue renderer
  let karaokeTickCount = 0;
  const runKaraokeLoop = () => {
    if (stopped) return;
    karaokeTickCount++;
    // Periodically drain queued segment utterances as playhead advances
    if (segmentCaptureMode && karaokeTickCount % 20 === 0 && pendingUtterances.length > 0) {
      drainPendingUtterances();
    }
    if (lookAheadActive) {
      const playMs = Math.max(0, Math.round(video.currentTime * 1000) + currentSyncOffsetMs);
      const timing = getStrategyTiming();
      const cue = pickActiveSubtitleCue(cueQueue, playMs, timing.holdAfterMs, timing.preDisplayLeadMs);
      if (cue) {
        const dur = Math.max(300, cue.endMs - cue.startMs);
        const normT = Math.max(0, Math.min(1, (playMs - cue.startMs) / dur));
        const karaoke = computeJapaneseKaraokeState(cue.ja, normT, cue.energyCurve);
        if (cue.id !== lastDispatchedCueId) {
          lastDispatchedCueId = cue.id;
          callbacks.onCaption({
            ja: cue.ja,
            zh: cue.zh,
            engine: cue.engine || '云端同步字幕',
            latencyMs: cue.asrLatencyMs,
            cueStartMs: cue.startMs,
            cueEndMs: cue.endMs,
            karaoke,
          });
        } else {
          callbacks.onKaraokeTick?.({
            ja: cue.ja,
            zh: cue.zh,
            karaoke,
            visible: true,
          });
        }
      } else if (lastDispatchedCueId) {
        lastDispatchedCueId = '';
        callbacks.onKaraokeTick?.({
          ja: '',
          zh: '',
          karaoke: { charProgress: 0, litCount: 0, activeIndex: -1, activeFraction: 0, fillRatio: 0 },
          visible: false,
        });
      }
    } else if (directCue) {
      const elapsed = Date.now() - directCue.startedAt;
      const timing = getStrategyTiming();
      const normT = Math.max(0, Math.min(1, elapsed / Math.max(500, directCue.durationMs)));
      const karaoke = computeJapaneseKaraokeState(directCue.ja, normT, directCue.energyCurve);
      const maxShowMs = Math.max(1600, directCue.durationMs + timing.holdAfterMs * 2);
      callbacks.onKaraokeTick?.({
        ja: directCue.ja,
        zh: directCue.zh,
        karaoke,
        visible: elapsed < maxShowMs,
      });
    }
    rafId = window.requestAnimationFrame(runKaraokeLoop);
  };

  const onMainPause = () => {
    if (!lookAheadActive || !shadowVideo || pausedMainForSync) return;
    const leadSec = (targetLeadMs + 1200) / 1000;
    if (shadowVideo.currentTime >= video.currentTime + leadSec) {
      shadowVideo.pause();
    }
  };

  const onMainPlay = () => {
    if (!lookAheadActive || !shadowVideo) return;
    if (shadowVideo.paused && !shadowVideo.ended) {
      void shadowVideo.play().catch(() => {});
    }
  };

  const onMainSeeked = () => {
    cinemaManualUnlock = false;
    if (segmentCaptureMode) {
      if (currentCinemaMode && isVodStream()) {
        beginCinemaPrebuffer();
      }
      drainPendingUtterances();
      return;
    }
    if (!lookAheadActive || !shadowVideo) return;
    beginSyncPrebuffer(video.currentTime);
  };

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      callbacks.onStatus('当前浏览器不支持实时音频轨捕获');
      return { stop: () => {}, reset: () => {}, skipSyncWait: () => {}, ingestMediaSegment: () => {} };
    }

    if (segmentCaptureMode) {
      // Pure CORS-free HLS segment audio decoding! Zero createMediaElementSource, zero shadow <video>!
      decodeAudioCtx = new AudioCtx();
      lookAheadActive = true;
      video.addEventListener('seeked', onMainSeeked);
      callbacks.onStatus('正在实时识别...', '云端免费识别');
      if (currentCinemaMode && isVodStream()) {
        beginCinemaPrebuffer();
      } else {
        emitSyncState();
      }
    } else {
      const isVod = Number.isFinite(video.duration) && video.duration > 15;
      if (wantSync && isVod && (typeof opts.attachShadowMedia === 'function' || opts.proxyMediaUrl)) {
        try {
          const sv = document.createElement('video');
          sv.playsInline = true;
          sv.muted = false; // Silent via GainNode(0) so Web Audio captures full PCM
          sv.crossOrigin = 'anonymous';
          sv.preload = 'auto';
          if (opts.proxyMediaUrl) {
            sv.src = opts.proxyMediaUrl;
            shadowCleanup = () => {
              sv.removeAttribute('src');
              sv.load();
            };
          } else if (typeof opts.attachShadowMedia === 'function') {
            const cleanupFn = opts.attachShadowMedia(sv);
            shadowCleanup = typeof cleanupFn === 'function' ? cleanupFn : null;
          }
          shadowVideo = sv;

          // If shadowVideo fails to load (e.g. CORS reject on cross-origin MP4), immediately fall back to main video
          sv.addEventListener(
            'error',
            () => {
              if (!stopped && !fellBackFromShadow) {
                fellBackFromShadow = true;
                teardownShadowVideo();
                attachMainVideoTap(AudioCtx);
              }
            },
            { once: true }
          );

          const sCtx = new AudioCtx();
          shadowAudioCtx = sCtx;
          if (sCtx.state === 'suspended') {
            void sCtx.resume().catch(() => {});
          }
          const sSource = sCtx.createMediaElementSource(sv);
          attachProcessorToSource(sCtx, sSource, sv, AudioCtx);
          lookAheadActive = true;

          video.addEventListener('pause', onMainPause);
          video.addEventListener('play', onMainPlay);
          video.addEventListener('seeked', onMainSeeked);

          shadowSyncInterval = window.setInterval(() => {
            if (stopped || !shadowVideo || !lookAheadActive) return;
            const mainMs = video.currentTime * 1000;
            const shadowMs = shadowVideo.currentTime * 1000;
            const lead = shadowMs - mainMs;

            if (video.paused && !pausedMainForSync) {
              if (lead >= targetLeadMs + 1200 && !shadowVideo.paused) {
                shadowVideo.playbackRate = 1.0;
                shadowVideo.pause();
              }
              return;
            }
            if (lead < -1200 || lead > targetLeadMs + 3200) {
              try {
                shadowVideo.currentTime = Math.max(0, (mainMs + Math.min(2800, targetLeadMs)) / 1000);
                shadowVideo.playbackRate = getStrategyTiming().catchUpRate;
                if (shadowVideo.paused && !shadowVideo.ended) {
                  void shadowVideo.play().catch(() => {});
                }
              } catch {
                // ignore
              }
            } else if (lead > targetLeadMs + 850) {
              shadowVideo.playbackRate = 1.0;
              if (!shadowVideo.paused) shadowVideo.pause();
            } else if (lead < targetLeadMs - 250) {
              shadowVideo.playbackRate = getStrategyTiming().catchUpRate;
              if (shadowVideo.paused && !shadowVideo.ended) {
                void shadowVideo.play().catch(() => {});
              }
            } else {
              shadowVideo.playbackRate = 1.0;
              if (shadowVideo.paused && !shadowVideo.ended) {
                void shadowVideo.play().catch(() => {});
              }
            }
          }, 250);

          beginSyncPrebuffer(video.currentTime);
        } catch {
          lookAheadActive = false;
        }
      }

      if (!lookAheadActive) {
        attachMainVideoTap(AudioCtx);
      }
    }

    rafId = window.requestAnimationFrame(runKaraokeLoop);
  } catch {
    callbacks.onStatus(
      isNativeApp
        ? '当前直连视频受限，点右上角置顶悬浮即可原生识别'
        : '无法接入视频音轨，建议切换 HLS 线路或使用客户端'
    );
  }

  return {
    ingestMediaSegment,
    setSyncOffsetMs: (offsetMs: number) => {
      currentSyncOffsetMs = clampSyncOffsetMs(offsetMs);
    },
    setSyncStrategy: (strategy: AsrSyncStrategy) => {
      const next = normalizeSyncStrategy(strategy);
      if (next === currentSyncStrategy) return;
      currentSyncStrategy = next;
      const refChunk = next === 'low_latency' ? 850 : next === 'high_accuracy' ? 2100 : 1250;
      targetLeadMs = computeOptimalSyncLeadMs(
        measuredLatencyMs > 0 ? measuredLatencyMs : 950,
        refChunk,
        undefined,
        next
      );
      if (lookAheadActive && shadowVideo && !stopped) {
        const mainMs = video.currentTime * 1000;
        const lead = shadowVideo.currentTime * 1000 - mainMs;
        if (lead < targetLeadMs - 400) {
          shadowVideo.playbackRate = getStrategyTiming().catchUpRate;
        } else if (lead > targetLeadMs + 900) {
          shadowVideo.playbackRate = 1.0;
          if (!shadowVideo.paused) shadowVideo.pause();
        }
      }
      if (segmentCaptureMode) {
        drainPendingUtterances();
      }
      emitSyncState();
    },
    setVadMode: (mode: AsrVadMode) => {
      currentVadMode = normalizeVadMode(mode);
    },
    setCinemaMode: (enabled: boolean) => {
      const next = Boolean(enabled);
      if (next === currentCinemaMode) return;
      currentCinemaMode = next;
      cinemaManualUnlock = false;
      if (next) {
        if (lookAheadActive && cueQueue.length > 1) {
          cueQueue = mergeAdjacentCinemaCues(cueQueue);
        }
        if (lookAheadActive && isVodStream() && countUpcomingBufferedCues() < CINEMA_TARGET_CUES) {
          beginCinemaPrebuffer();
          return;
        }
      } else if (syncBuffering) {
        finishSyncPrebuffer(false);
        return;
      }
      emitSyncState();
    },
    skipSyncWait: () => {
      cinemaManualUnlock = true;
      finishSyncPrebuffer(false);
    },
    reset: () => {
      seekGeneration++;
      cinemaManualUnlock = false;
      clearBuffers();
      pendingDecodeQueue = [];
      pendingUtterances = [];
      processedSegmentKeys.clear();
      cueQueue = [];
      directCue = null;
      lastDispatchedCueId = '';
      lastContextJa = '';
    },
    stop: () => {
      stopped = true;
      for (const ctrl of activeAbortControllers) {
        try {
          ctrl.abort();
        } catch {
          // ignore
        }
      }
      activeAbortControllers.clear();
      stopCinemaTimers();
      if (cinemaReadyFlashTimer !== null) {
        window.clearTimeout(cinemaReadyFlashTimer);
        cinemaReadyFlashTimer = null;
      }
      cinemaReadyFlash = false;
      finishSyncPrebuffer(false);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      video.removeEventListener('seeked', onMainSeeked);
      teardownShadowVideo();
      clearBuffers();
      pendingDecodeQueue = [];
      pendingUtterances = [];
      processedSegmentKeys.clear();
      cueQueue = [];
      directCue = null;
      if (decodeAudioCtx) {
        try {
          void decodeAudioCtx.close().catch(() => {});
        } catch {
          // ignore
        }
        decodeAudioCtx = null;
      }
    },
  };
}

export interface AdaptiveSubtitleChunkLimits {
  minSpeechSamples: number;
  softSplitSamples: number;
  maxSpeechSamples: number;
  pauseFlushMs: number;
  maxWallMs: number;
}

/**
 * Computes adaptive VAD chunk sizing so lightweight INT8/cloud stays ultra-responsive
 * while heavy FP32 (894MB) or high-latency runs merge longer clauses (2x-3x fewer weight sweeps
 * and richer acoustic context for higher SenseVoice accuracy).
 */
export function computeAdaptiveSubtitleChunkLimits(input: {
  sampleRate: number;
  isFp32: boolean;
  isLocalNative: boolean;
  measuredLatencyMs: number;
  syncStrategy?: AsrSyncStrategy;
}): AdaptiveSubtitleChunkLimits {
  const rate = Math.max(8000, Math.round(input.sampleRate));
  const heavy = input.isFp32 || (input.isLocalNative && input.measuredLatencyMs > 1100);
  if (!input.syncStrategy) {
    if (heavy) {
      return {
        minSpeechSamples: Math.round(rate * 1.25),
        softSplitSamples: Math.round(rate * 2.45),
        maxSpeechSamples: Math.round(rate * 4.2),
        pauseFlushMs: 360,
        maxWallMs: 4450,
      };
    }
    return {
      minSpeechSamples: Math.round(rate * 0.78),
      softSplitSamples: Math.round(rate * 1.32),
      maxSpeechSamples: Math.round(rate * 2.3),
      pauseFlushMs: 300,
      maxWallMs: 2450,
    };
  }
  const strat = normalizeSyncStrategy(input.syncStrategy);
  if (strat === 'low_latency') {
    return {
      minSpeechSamples: Math.round(rate * (heavy ? 0.65 : 0.45)),
      softSplitSamples: Math.round(rate * (heavy ? 1.15 : 0.85)),
      maxSpeechSamples: Math.round(rate * (heavy ? 1.9 : 1.45)),
      pauseFlushMs: heavy ? 190 : 150,
      maxWallMs: heavy ? 2050 : 1580,
    };
  }
  if (strat === 'high_accuracy') {
    return {
      minSpeechSamples: Math.round(rate * (heavy ? 1.3 : 0.95)),
      softSplitSamples: Math.round(rate * (heavy ? 2.65 : 1.95)),
      maxSpeechSamples: Math.round(rate * (heavy ? 4.5 : 3.6)),
      pauseFlushMs: heavy ? 460 : 420,
      maxWallMs: heavy ? 4700 : 3800,
    };
  }
  if (strat === 'balanced') {
    return {
      minSpeechSamples: Math.round(rate * (heavy ? 1.05 : 0.68)),
      softSplitSamples: Math.round(rate * (heavy ? 2.05 : 1.25)),
      maxSpeechSamples: Math.round(rate * (heavy ? 3.4 : 2.15)),
      pauseFlushMs: heavy ? 310 : 260,
      maxWallMs: heavy ? 3550 : 2300,
    };
  }
  // auto: dynamically tightens when fast or when RTT spikes to prevent backlog snowballing
  const fast = input.measuredLatencyMs > 0 && input.measuredLatencyMs < 950 && !heavy;
  const congested = input.measuredLatencyMs > 2200;
  if (fast) {
    return {
      minSpeechSamples: Math.round(rate * 0.52),
      softSplitSamples: Math.round(rate * 1.0),
      maxSpeechSamples: Math.round(rate * 1.7),
      pauseFlushMs: 185,
      maxWallMs: 1850,
    };
  }
  if (congested || heavy) {
    return {
      minSpeechSamples: Math.round(rate * (heavy ? 1.05 : 0.65)),
      softSplitSamples: Math.round(rate * (heavy ? 2.0 : 1.2)),
      maxSpeechSamples: Math.round(rate * (heavy ? 3.3 : 2.0)),
      pauseFlushMs: heavy ? 300 : 220,
      maxWallMs: heavy ? 3450 : 2150,
    };
  }
  return {
    minSpeechSamples: Math.round(rate * 0.68),
    softSplitSamples: Math.round(rate * 1.25),
    maxSpeechSamples: Math.round(rate * 2.15),
    pauseFlushMs: 250,
    maxWallMs: 2300,
  };
}

/**
 * Fast acoustic pre-gate that skips silence, sparse clicks, and steady-state BGM/hum
 * before invoking expensive neural ASR inference.
 */
export function isLikelySpeechRmsFrames(rmsFrames: number[], baseThreshold: number): boolean {
  if (!Array.isArray(rmsFrames) || rmsFrames.length < 4) return false;
  const n = rmsFrames.length;
  const gate = Math.max(0.004, baseThreshold * 0.92);
  let active = 0;
  let sum = 0;
  let sumSq = 0;
  let maxVal = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, Number.isFinite(rmsFrames[i]) ? rmsFrames[i] : 0);
    sum += v;
    sumSq += v * v;
    if (v > maxVal) maxVal = v;
    if (v >= gate) active++;
  }
  const mean = sum / n;
  if (mean < gate * 0.45 && maxVal < gate * 1.45) return false;
  if (active * 4 < n) return false;
  const variance = Math.max(0, sumSq / n - mean * mean);
  const cv = Math.sqrt(variance) / Math.max(1e-6, mean);
  // Reject flat continuous drone / constant background hum
  if (mean > baseThreshold * 1.15 && cv < 0.08 && n >= 16) return false;
  return true;
}

const STANDALONE_JA_INTERJECTIONS = new Set<string>([
  'えっ', 'え', 'ええ', 'えー', 'えっと', 'ええと',
  'あっ', 'あ', 'ああ', 'あー', 'あの', 'あのさ', 'あのね', 'あら', 'あらま', 'あれ',
  'おっ', 'お', 'おお', 'おー', 'おい', 'おいおい', 'おっと', 'おはよう', 'おかえり', 'おやすみ', 'お願い', 'お願いします', 'オッケー',
  'うっ', 'うん', 'うんうん', 'うーん', 'うそ', '嘘', 'うわ', 'うわっ', 'うわあ',
  'ん', 'んー', 'ふん', 'ふう', 'ふぅ', 'ほら', 'ほんと', '本当', 'へえ', 'へぇ', 'へっ', 'はあ', 'はぁ', 'はい', 'はーい',
  'いいえ', 'いや', 'いいよ', 'いいぞ', 'いくぞ', 'いってらっしゃい', 'いってきます',
  'ねえ', 'ねえねえ', 'なあ', 'なに', '何', 'なるほど', 'なるほどね', 'なんか',
  'そう', 'そうか', 'そうそう', 'そうだ', 'そうだね', 'そうですね', 'そうかな', 'その', 'すごい', 'すごーい', 'すみません', 'さようなら',
  'まあ', 'まあね', 'まじ', 'マジ', 'まさか', 'まさかね', '無理', 'もしもし', 'もちろん', '勿論',
  'ちょっと', '待って', '大丈夫', 'だめ', 'ダメ', 'ちっ', 'ただいま', 'たしかに', '確かに', 'たぶん', '多分',
  'やばい', 'ヤバい', 'やめて', 'やめろ', 'やっぱり', 'やっぱ', 'よし', 'よっしゃ',
  'わかった', 'わかりました', 'わあ', 'わっ', 'ありがとう', 'ありがとうございます',
  'ごめん', 'ごめんなさい', 'じゃあね', 'バイバイ', '了解', 'ok', 'OK',
  'くそ', 'きゃあ', 'キャー', 'ぎゃあ', 'ひっ', 'むっ', 'どうした', 'どうしたの', 'ぜんぜん', '全然',
]);

/**
 * Classifies whether a Japanese subtitle utterance is a standalone interjection/filler/short
 * spoken phrase that should display by itself (never merged into a longer movie sentence).
 */
export function classifyJapaneseUtteranceKind(
  text: string,
  durationMs: number
): 'short_standalone' | 'sentence' {
  const compact = String(text || '')
    .replace(/[\s　、。！？!?・「」『』（）()〜～….,]/g, '')
    .trim();
  if (!compact) return 'short_standalone';
  if (STANDALONE_JA_INTERJECTIONS.has(compact)) {
    return 'short_standalone';
  }
  const charCount = Array.from(compact).length;
  if (durationMs <= 1050 && charCount <= 6) {
    return 'short_standalone';
  }
  return 'sentence';
}

function mergeEnergyCurves(
  first: number[] | undefined,
  firstDurMs: number,
  second: number[] | undefined,
  secondDurMs: number,
  outLen = 32
): number[] | undefined {
  if (!first?.length && !second?.length) return undefined;
  const totalDur = Math.max(1, firstDurMs + secondDurMs);
  const w1 = Math.max(0.15, Math.min(0.85, firstDurMs / totalDur));
  const sampleAt = (curve: number[] | undefined, t: number) => {
    if (!curve || curve.length === 0) return Math.max(0, Math.min(1, t));
    const clamped = Math.max(0, Math.min(1, t));
    const pos = clamped * (curve.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(curve.length - 1, i0 + 1);
    const frac = pos - i0;
    return curve[i0] * (1 - frac) + curve[i1] * frac;
  };
  const out: number[] = [];
  for (let i = 0; i < outLen; i++) {
    const t = i / Math.max(1, outLen - 1);
    if (t <= w1) {
      out.push(sampleAt(first, t / w1) * w1);
    } else {
      out.push(w1 + sampleAt(second, (t - w1) / Math.max(1e-6, 1 - w1)) * (1 - w1));
    }
  }
  if (out.length > 0) out[out.length - 1] = 1;
  return out;
}

/**
 * Merges consecutive natural movie-sentence cues when the gap is brief and the combined line
 * stays crisp and readable (<= 5.2s and <= 28 JA characters). Interjections, fillers, and
 * breath pauses (>= 360ms) are strictly preserved as standalone cues.
 */
export function mergeAdjacentCinemaCues(cues: SubtitleSyncCue[]): SubtitleSyncCue[] {
  if (!Array.isArray(cues) || cues.length <= 1) {
    return Array.isArray(cues) ? cues.slice() : [];
  }
  const sorted = cues.slice().sort((a, b) => a.startMs - b.startMs);
  const result: SubtitleSyncCue[] = [{ ...sorted[0] }];

  for (let i = 1; i < sorted.length; i++) {
    const prev = result[result.length - 1];
    const curr = sorted[i];
    const prevCompact = prev.ja.replace(/\s+/g, '');
    const currCompact = curr.ja.replace(/\s+/g, '');
    const gapMs = curr.startMs - prev.endMs;

    // Deduplicate identical overlapping/adjacent repeats
    if (prevCompact && prevCompact === currCompact && gapMs <= 450 && gapMs >= -400) {
      prev.endMs = Math.max(prev.endMs, curr.endMs);
      if (!prev.zh && curr.zh) prev.zh = curr.zh;
      continue;
    }

    const prevDurMs = Math.max(100, prev.endMs - prev.startMs);
    const currDurMs = Math.max(100, curr.endMs - curr.startMs);
    const combinedDurMs = curr.endMs - prev.startMs;
    const combinedJaLen = Array.from(prevCompact + currCompact).length;

    const canMerge =
      gapMs >= -120 &&
      gapMs <= 280 &&
      combinedDurMs <= 5200 &&
      combinedJaLen <= 28 &&
      classifyJapaneseUtteranceKind(prev.ja, prevDurMs) === 'sentence' &&
      classifyJapaneseUtteranceKind(curr.ja, currDurMs) === 'sentence';

    if (canMerge) {
      const mergedZh =
        prev.zh && curr.zh
          ? prev.zh === curr.zh
            ? prev.zh
            : `${prev.zh} ${curr.zh}`
          : prev.zh || curr.zh;
      const prevLat = prev.asrLatencyMs ?? 0;
      const currLat = curr.asrLatencyMs ?? 0;
      const avgLat = prevLat > 0 && currLat > 0 ? Math.round((prevLat + currLat) * 0.5) : prevLat || currLat || undefined;
      result[result.length - 1] = {
        ...prev,
        endMs: Math.max(prev.endMs, curr.endMs),
        ja: [prev.ja, curr.ja].filter(Boolean).join(' '),
        zh: mergedZh,
        energyCurve: mergeEnergyCurves(prev.energyCurve, prevDurMs, curr.energyCurve, currDurMs),
        asrLatencyMs: avgLat,
      };
    } else {
      result.push({ ...curr });
    }
  }
  return result;
}

/**
 * Estimates cinema pre-buffer wait time in ms by combining remaining sentences, measured
 * decodeAudioData cost, ASR/translation RTT, and active worker concurrency.
 */
export function estimateCinemaPrebufferEtaMs(params: {
  targetCues: number;
  bufferedCues: number;
  measuredLatencyMs: number;
  measuredDecodeMs: number;
  concurrency: number;
}): number {
  const remaining = params.targetCues - params.bufferedCues;
  if (remaining <= 0) return 0;
  const lat = params.measuredLatencyMs > 0 ? params.measuredLatencyMs : 1150;
  const dec = params.measuredDecodeMs > 0 ? params.measuredDecodeMs : 180;
  const workers = Math.max(1, Math.round(params.concurrency || 1));
  const waves = Math.ceil(remaining / workers);
  const rawMs = waves * lat + remaining * dec + 350;
  return Math.max(600, Math.min(18_000, Math.round(rawMs)));
}
