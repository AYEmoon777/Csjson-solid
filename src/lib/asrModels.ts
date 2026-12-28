/**
 * Local offline ASR model catalog, peripheral parameter types, and per-model
 * audio-video subtitle sync profiles (mirrors LiveSubtitleEngine.java).
 *
 * Inference runtime selection note:
 * - SenseVoice Official / Anime-JA / Streaming all execute on Sherpa-ONNX (ONNX Runtime)
 *   because ONNX Runtime's ARM MLAS (INT8) + XNNPACK (FP32) arena allocator avoids
 *   per-utterance GGML graph rebuild / memory allocation jitter on mobile SoCs while
 *   reusing the bundled `sherpa-onnx` AAR with zero extra APK bloat.
 * - OpenASR executes quantized `.oasr` bundles (`Q4_K` / `Q8_0` / `FP16`) via Rust FFI.
 * - TinyASR executes ultra-compact 39MB INT4 weights via Rust FFI.
 * - Kirinki-Global executes 12-language kbin-v1 LUT2/LUT3 weights (~133MB) via C++20/NEON JNI.
 */

export type SubtitleLocalModel =
  | 'sensevoice'
  | 'sensevoice_anime_ja'
  | 'streaming_sensevoice'
  | 'openasr'
  | 'tinyasr'
  | 'kirinki_global';

export type SenseVoicePrecision = 'int8' | 'fp32';
export type OpenAsrQuant = 'q4_k' | 'q8_0' | 'fp16';
export type TinyAsrDecodeMode = 'fast' | 'balanced' | 'accurate';
export type AsrLanguage = 'ja' | 'auto' | 'zh' | 'en' | 'ko' | 'yue';
export type AsrVadMode = 'standard' | 'anime_bgm' | 'sensitive';
export type AsrSyncStrategy = 'auto' | 'low_latency' | 'balanced' | 'high_accuracy';

export interface LocalAsrModelSpec {
  id: SubtitleLocalModel;
  name: string;
  shortName: string;
  badge: string;
  runtime: string;
  summary: string;
  recommendedVad: AsrVadMode;
  recommendedSync: AsrSyncStrategy;
}

export const LOCAL_ASR_MODEL_CATALOG: readonly LocalAsrModelSpec[] = [
  {
    id: 'sensevoice',
    name: 'SenseVoice 原版',
    shortName: '原版 SV',
    badge: 'ONNX · 稳定',
    runtime: 'Sherpa-ONNX',
    summary: '官方 2024-07-17 多语模型，MLAS INT8 / XNNPACK FP32 内存池零抖动，稳健首选。',
    recommendedVad: 'standard',
    recommendedSync: 'auto',
  },
  {
    id: 'sensevoice_anime_ja',
    name: 'Anime-JA 动漫微调',
    shortName: 'Anime-JA',
    badge: '动漫声优',
    runtime: 'Sherpa-ONNX',
    summary: 'masterofaudio2077 日语动漫声优微调版，自动联动抗 BGM 语音检测，高音/语速快场景更准。',
    recommendedVad: 'anime_bgm',
    recommendedSync: 'balanced',
  },
  {
    id: 'streaming_sensevoice',
    name: 'Streaming 流式版',
    shortName: '流式版',
    badge: '滑窗低延迟',
    runtime: 'Sherpa-ONNX',
    summary: '滑窗重叠流式 SenseVoice（0.6~1.2s 分片 + 前后文重叠去重），出字最快、跟嘴最紧。',
    recommendedVad: 'standard',
    recommendedSync: 'low_latency',
  },
  {
    id: 'openasr',
    name: 'OpenASR 量化版',
    shortName: 'OpenASR',
    badge: 'Q4/Q8/FP16',
    runtime: 'OpenASR Rust',
    summary: 'OpenASR 原生量化包，支持 Q4_K (130MB) / Q8_0 (241MB) / FP16 (448MB) 三档体积与精度。',
    recommendedVad: 'standard',
    recommendedSync: 'auto',
  },
  {
    id: 'tinyasr',
    name: 'TinyASR 极简版',
    shortName: 'TinyASR',
    badge: 'INT4 · 39MB',
    runtime: 'TinyASR Rust',
    summary: 'Telegram 开源超轻 INT4 模型（仅 39MB），支持贪心 / B2 / B4 即时切换，低内存极速。',
    recommendedVad: 'standard',
    recommendedSync: 'low_latency',
  },
  {
    id: 'kirinki_global',
    name: 'Kirinki-Global 12语版',
    shortName: 'Kirinki',
    badge: '12语 · 133MB',
    runtime: 'Kirinki C++20',
    summary: 'FeanorLabs Apache-2.0 轻量多语模型（133MB），C++20/NEON 零依赖推理，支持日/中/英/韩等12语与语气词清理。',
    recommendedVad: 'standard',
    recommendedSync: 'balanced',
  },
] as const;

export const ASR_LANGUAGE_OPTIONS: ReadonlyArray<{ id: AsrLanguage; label: string }> = [
  { id: 'ja', label: '日语' },
  { id: 'auto', label: '自动' },
  { id: 'zh', label: '中文' },
  { id: 'en', label: '英语' },
  { id: 'ko', label: '韩语' },
  { id: 'yue', label: '粤语' },
];

export const ASR_VAD_OPTIONS: ReadonlyArray<{ id: AsrVadMode; label: string; hint: string }> = [
  { id: 'standard', label: '标准', hint: '均衡人声与背景音' },
  { id: 'anime_bgm', label: '抗BGM', hint: '抑制动漫配乐/音效误触发' },
  { id: 'sensitive', label: '高灵敏', hint: '捕捉低声/气声对白' },
];

export const ASR_SYNC_STRATEGY_OPTIONS: ReadonlyArray<{
  id: AsrSyncStrategy;
  label: string;
  hint: string;
}> = [
  { id: 'auto', label: '智能自适应', hint: '按当前模型精度与实时耗时自动调节预读量' },
  { id: 'low_latency', label: '紧跟嘴型', hint: '更短分片与最小预读，跟手最快' },
  { id: 'balanced', label: '均衡稳定', hint: '兼顾断句完整度与跟嘴平滑度' },
  { id: 'high_accuracy', label: '长句优先', hint: '更长上下文与充足预读，减少断词漏字' },
];

export const OPENASR_QUANT_OPTIONS: ReadonlyArray<{
  id: OpenAsrQuant;
  label: string;
  sizeMb: number;
  sub: string;
}> = [
  { id: 'q4_k', label: 'Q4_K 推荐', sizeMb: 130, sub: '130MB · 极速轻量' },
  { id: 'q8_0', label: 'Q8_0 均衡', sizeMb: 241, sub: '241MB · 近无损' },
  { id: 'fp16', label: 'FP16 高精', sizeMb: 448, sub: '448MB · 半精度' },
];

export const STREAMING_CHUNK_OPTIONS = [600, 900, 1200] as const;
export const STREAMING_OVERLAP_OPTIONS = [240, 320, 400] as const;

export function normalizeLocalModel(raw: unknown): SubtitleLocalModel {
  if (raw === 'sensevoice_anime_ja') return 'sensevoice_anime_ja';
  if (raw === 'streaming_sensevoice') return 'streaming_sensevoice';
  if (raw === 'openasr') return 'openasr';
  if (raw === 'tinyasr') return 'tinyasr';
  if (raw === 'kirinki_global') return 'kirinki_global';
  return 'sensevoice';
}

export function normalizeOpenAsrQuant(raw: unknown): OpenAsrQuant {
  if (raw === 'q8_0') return 'q8_0';
  if (raw === 'fp16') return 'fp16';
  return 'q4_k';
}

export function normalizeAsrLanguage(raw: unknown): AsrLanguage {
  if (raw === 'auto' || raw === 'zh' || raw === 'en' || raw === 'ko' || raw === 'yue') {
    return raw;
  }
  return 'ja';
}

export function normalizeVadMode(raw: unknown): AsrVadMode {
  if (raw === 'anime_bgm' || raw === 'sensitive') return raw;
  return 'standard';
}

export function normalizeSyncStrategy(raw: unknown): AsrSyncStrategy {
  if (raw === 'low_latency' || raw === 'balanced' || raw === 'high_accuracy') {
    return raw;
  }
  return 'auto';
}

export function clampSyncOffsetMs(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : 0;
  return Math.max(-20000, Math.min(20000, n));
}

export function clampStreamingChunkMs(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : 900;
  if (n <= 700) return 600;
  if (n >= 1050) return 1200;
  return 900;
}

export function clampStreamingOverlapMs(raw: unknown): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : 320;
  if (n <= 280) return 240;
  if (n >= 360) return 400;
  return 320;
}

export interface SyncProfilePreview {
  minSpeechMs: number;
  softSplitMs: number;
  maxSpeechMs: number;
  pauseFlushMs: number;
  baseLeadMs: number;
  minLeadMs: number;
  maxLeadMs: number;
  safetyMarginMs: number;
  preDisplayLeadMs: number;
  holdAfterMs: number;
  streamingWindow: boolean;
}

/**
 * Exact TypeScript mirror of `LiveSubtitleEngine.computeSyncProfile(...)`
 * for UI lead previews and automated verification.
 */
export function computeSyncProfilePreview(params: {
  model: SubtitleLocalModel;
  svPrecision: SenseVoicePrecision;
  tinyDecodeMode: TinyAsrDecodeMode;
  openAsrQuant: OpenAsrQuant;
  syncStrategy: AsrSyncStrategy;
  streamingChunkMs?: number;
  measuredRtf?: number;
}): SyncProfilePreview {
  const { model, svPrecision, tinyDecodeMode, openAsrQuant, syncStrategy } = params;
  const chunkMs = clampStreamingChunkMs(params.streamingChunkMs ?? 900);
  const measuredRtf = typeof params.measuredRtf === 'number' ? params.measuredRtf : 0;
  const isFp32 = svPrecision === 'fp32';

  let minSpeech = 680;
  let softSplit = 1550;
  let maxSpeech = 2350;
  let pauseFlush = 270;
  let baseLead = 3600;
  let minLead = 2600;
  let maxLead = 6400;
  let safetyMargin = 620;
  let preDisplay = 210;
  let holdAfter = 560;
  let streaming = false;

  if (model === 'streaming_sensevoice') {
    streaming = true;
    minSpeech = Math.max(500, chunkMs - 150);
    softSplit = chunkMs;
    maxSpeech = Math.max(1500, chunkMs * 2);
    pauseFlush = 200;
    baseLead = isFp32 ? 3200 : 2100;
    minLead = isFp32 ? 2400 : 1500;
    maxLead = isFp32 ? 5400 : 3800;
    safetyMargin = isFp32 ? 620 : 420;
    preDisplay = 150;
    holdAfter = 420;
  } else if (model === 'tinyasr') {
    if (tinyDecodeMode === 'fast') {
      minSpeech = 580;
      softSplit = 1250;
      maxSpeech = 1950;
      pauseFlush = 220;
      baseLead = 2600;
      minLead = 1800;
      maxLead = 4600;
      safetyMargin = 460;
      preDisplay = 180;
      holdAfter = 480;
    } else if (tinyDecodeMode === 'balanced') {
      minSpeech = 640;
      softSplit = 1450;
      maxSpeech = 2250;
      pauseFlush = 250;
      baseLead = 3100;
      minLead = 2200;
      maxLead = 5400;
      safetyMargin = 540;
      preDisplay = 200;
      holdAfter = 520;
    } else {
      minSpeech = 700;
      softSplit = 1650;
      maxSpeech = 2550;
      pauseFlush = 280;
      baseLead = 3600;
      minLead = 2600;
      maxLead = 6200;
      safetyMargin = 620;
      preDisplay = 220;
      holdAfter = 580;
    }
  } else if (model === 'openasr') {
    if (openAsrQuant === 'q4_k') {
      minSpeech = 620;
      softSplit = 1400;
      maxSpeech = 2200;
      pauseFlush = 240;
      baseLead = 3000;
      minLead = 2100;
      maxLead = 5200;
      safetyMargin = 520;
      preDisplay = 190;
      holdAfter = 520;
    } else if (openAsrQuant === 'q8_0') {
      minSpeech = 680;
      softSplit = 1550;
      maxSpeech = 2400;
      pauseFlush = 270;
      baseLead = 3500;
      minLead = 2500;
      maxLead = 6200;
      safetyMargin = 620;
      preDisplay = 210;
      holdAfter = 560;
    } else {
      minSpeech = 900;
      softSplit = 2100;
      maxSpeech = 3400;
      pauseFlush = 340;
      baseLead = 4800;
      minLead = 3600;
      maxLead = 8200;
      safetyMargin = 840;
      preDisplay = 240;
      holdAfter = 640;
    }
  } else if (model === 'kirinki_global') {
    minSpeech = 640;
    softSplit = 1350;
    maxSpeech = 2250;
    pauseFlush = 260;
    baseLead = 2800;
    minLead = 2000;
    maxLead = 5600;
    safetyMargin = 520;
    preDisplay = 185;
    holdAfter = 520;
  } else if (model === 'sensevoice_anime_ja') {
    if (isFp32) {
      minSpeech = 1050;
      softSplit = 2450;
      maxSpeech = 3900;
      pauseFlush = 360;
      baseLead = 5600;
      minLead = 4200;
      maxLead = 9200;
      safetyMargin = 920;
      preDisplay = 250;
      holdAfter = 640;
    } else {
      minSpeech = 640;
      softSplit = 1500;
      maxSpeech = 2350;
      pauseFlush = 260;
      baseLead = 3700;
      minLead = 2600;
      maxLead = 6400;
      safetyMargin = 640;
      preDisplay = 210;
      holdAfter = 560;
    }
  } else {
    if (isFp32) {
      minSpeech = 1150;
      softSplit = 2750;
      maxSpeech = 4350;
      pauseFlush = 410;
      baseLead = 6000;
      minLead = 4500;
      maxLead = 9600;
      safetyMargin = 960;
      preDisplay = 260;
      holdAfter = 680;
    } else {
      minSpeech = 680;
      softSplit = 1550;
      maxSpeech = 2350;
      pauseFlush = 270;
      baseLead = 3600;
      minLead = 2600;
      maxLead = 6400;
      safetyMargin = 620;
      preDisplay = 210;
      holdAfter = 560;
    }
  }

  if (measuredRtf > 0.65 && !streaming) {
    baseLead = Math.min(9600, baseLead + 900);
    maxLead = Math.min(10000, maxLead + 1000);
    safetyMargin += 260;
  }

  if (syncStrategy === 'low_latency') {
    softSplit = Math.max(550, Math.round(softSplit * 0.62));
    minSpeech = Math.max(420, Math.round(minSpeech * 0.62));
    maxSpeech = Math.max(softSplit + 350, Math.round(maxSpeech * 0.62));
    pauseFlush = Math.max(140, Math.round(pauseFlush * 0.56));
    baseLead = Math.max(1100, Math.round(baseLead * 0.58));
    minLead = Math.max(900, Math.round(minLead * 0.58));
    maxLead = Math.max(3200, Math.round(maxLead * 0.68));
    safetyMargin = Math.max(220, Math.round(safetyMargin * 0.58));
    preDisplay = Math.max(110, preDisplay - 70);
    holdAfter = Math.max(180, holdAfter - 320);
  } else if (syncStrategy === 'balanced') {
    softSplit = Math.max(850, Math.round(softSplit * 0.92));
    maxSpeech = Math.max(softSplit + 500, Math.round(maxSpeech * 0.9));
    pauseFlush = Math.max(220, Math.round(pauseFlush * 0.9));
    baseLead = Math.max(1800, Math.round(baseLead * 0.88));
    minLead = Math.max(1400, Math.round(minLead * 0.88));
    preDisplay = Math.max(180, preDisplay);
    holdAfter = Math.max(360, Math.round(holdAfter * 0.88));
  } else if (syncStrategy === 'high_accuracy') {
    softSplit = Math.min(3600, Math.round(softSplit * 1.38));
    maxSpeech = Math.min(5000, Math.round(maxSpeech * 1.35));
    pauseFlush = Math.min(520, Math.round(pauseFlush * 1.38));
    baseLead = Math.min(9200, Math.round(baseLead * 1.32));
    maxLead = Math.min(10500, Math.round(maxLead * 1.25));
    safetyMargin = Math.min(1300, Math.round(safetyMargin * 1.3));
    preDisplay = Math.min(340, preDisplay + 60);
    holdAfter = Math.min(1020, holdAfter + 280);
  }

  return {
    minSpeechMs: minSpeech,
    softSplitMs: softSplit,
    maxSpeechMs: maxSpeech,
    pauseFlushMs: pauseFlush,
    baseLeadMs: baseLead,
    minLeadMs: minLead,
    maxLeadMs: maxLead,
    safetyMarginMs: safetyMargin,
    preDisplayLeadMs: preDisplay,
    holdAfterMs: holdAfter,
    streamingWindow: streaming,
  };
}

/**
 * Suffix-prefix overlap deduplication for sliding-window Streaming SenseVoice
 * (mirrors `LiveSubtitleEngine.stitchStreamingOverlap`).
 */
export function stitchStreamingOverlap(prevCommitted: string, current: string): string {
  const cur = (current || '').trim();
  const prev = (prevCommitted || '').trim();
  if (!cur) return '';
  if (!prev) return cur;
  if (cur === prev) return '';
  if (cur.startsWith(prev)) {
    return cur.slice(prev.length).trim();
  }
  const maxOverlap = Math.min(prev.length, cur.length, 16);
  for (let k = maxOverlap; k >= 2; k--) {
    if (prev.slice(prev.length - k) === cur.slice(0, k)) {
      return cur.slice(k).trim();
    }
  }
  return cur;
}

export function formatSyncOffsetLabel(offsetMs: number): string {
  const clamped = clampSyncOffsetMs(offsetMs);
  if (clamped === 0) return '0.0s (默认)';
  const sec = (clamped / 1000).toFixed(1);
  return clamped > 0 ? `+${sec}s (提前)` : `${sec}s (延后)`;
}

export function formatCompactSyncOffset(offsetMs: number): string {
  const clamped = clampSyncOffsetMs(offsetMs);
  if (clamped === 0) return '0.0s';
  const sec = (clamped / 1000).toFixed(1);
  return clamped > 0 ? `+${sec}s` : `${sec}s`;
}

export const SUBTITLE_MODEL_CACHE_KEY = 'cloudstream_subtitle_model_cache_v1';

export interface SubtitleModelState {
  sherpaAvailable: boolean;
  downloaded: boolean;
  downloading: boolean;
  progress: number;
  status: string;
  sizeBytes: number;
  int8Downloaded: boolean;
  fp32Downloaded: boolean;
  int8SizeBytes: number;
  fp32SizeBytes: number;
  downloadingPrecision: SenseVoicePrecision | '';
  downloadingVariant: 'official' | 'anime_ja' | '';
  animeInt8Downloaded: boolean;
  animeFp32Downloaded: boolean;
  animeInt8SizeBytes: number;
  animeFp32SizeBytes: number;
  openAsrAvailable: boolean;
  openAsrLoadError: string;
  openAsrDownloaded: boolean;
  openAsrQ4kDownloaded: boolean;
  openAsrQ80Downloaded: boolean;
  openAsrFp16Downloaded: boolean;
  openAsrQ4kSizeBytes: number;
  openAsrQ80SizeBytes: number;
  openAsrFp16SizeBytes: number;
  openAsrDownloading: boolean;
  openAsrProgress: number;
  openAsrStatus: string;
  openAsrDownloadingQuant: OpenAsrQuant | '';
  openAsrSizeBytes: number;
  openAsrArch: string;
  openAsrThreads: number;
  openAsrLastInferMs: number;
  openAsrLastAvgRtf: number;
  tinyAsrAvailable: boolean;
  tinyAsrDownloaded: boolean;
  tinyAsrDownloading: boolean;
  tinyAsrProgress: number;
  tinyAsrStatus: string;
  tinyAsrSizeBytes: number;
  tinyAsrArch: string;
  tinyAsrThreads: number;
  tinyAsrLastInferMs: number;
  tinyAsrLastAvgRtf: number;
  kirinkiAvailable: boolean;
  kirinkiLoadError: string;
  kirinkiDownloaded: boolean;
  kirinkiDownloading: boolean;
  kirinkiProgress: number;
  kirinkiStatus: string;
  kirinkiSizeBytes: number;
  kirinkiArch: string;
  kirinkiThreads: number;
  kirinkiLastInferMs: number;
  kirinkiLastAvgRtf: number;
  activeProvider: string;
  activeThreads: number;
  lastInferMs: number;
  lastAvgRtf: number;
  deviceRamMb: number;
  lowRamForFp32: boolean;
}

export function createDefaultSubtitleModelState(): SubtitleModelState {
  return {
    sherpaAvailable: true,
    downloaded: false,
    downloading: false,
    progress: 0,
    status: '',
    sizeBytes: 0,
    int8Downloaded: false,
    fp32Downloaded: false,
    int8SizeBytes: 0,
    fp32SizeBytes: 0,
    downloadingPrecision: '',
    downloadingVariant: '',
    animeInt8Downloaded: false,
    animeFp32Downloaded: false,
    animeInt8SizeBytes: 0,
    animeFp32SizeBytes: 0,
    openAsrAvailable: false,
    openAsrLoadError: '',
    openAsrDownloaded: false,
    openAsrQ4kDownloaded: false,
    openAsrQ80Downloaded: false,
    openAsrFp16Downloaded: false,
    openAsrQ4kSizeBytes: 0,
    openAsrQ80SizeBytes: 0,
    openAsrFp16SizeBytes: 0,
    openAsrDownloading: false,
    openAsrProgress: 0,
    openAsrStatus: '',
    openAsrDownloadingQuant: '',
    openAsrSizeBytes: 0,
    openAsrArch: '',
    openAsrThreads: 0,
    openAsrLastInferMs: 0,
    openAsrLastAvgRtf: 0,
    tinyAsrAvailable: false,
    tinyAsrDownloaded: false,
    tinyAsrDownloading: false,
    tinyAsrProgress: 0,
    tinyAsrStatus: '',
    tinyAsrSizeBytes: 0,
    tinyAsrArch: '',
    tinyAsrThreads: 0,
    tinyAsrLastInferMs: 0,
    tinyAsrLastAvgRtf: 0,
    kirinkiAvailable: false,
    kirinkiLoadError: '',
    kirinkiDownloaded: false,
    kirinkiDownloading: false,
    kirinkiProgress: 0,
    kirinkiStatus: '',
    kirinkiSizeBytes: 0,
    kirinkiArch: '',
    kirinkiThreads: 0,
    kirinkiLastInferMs: 0,
    kirinkiLastAvgRtf: 0,
    activeProvider: '',
    activeThreads: 0,
    lastInferMs: 0,
    lastAvgRtf: 0,
    deviceRamMb: 0,
    lowRamForFp32: false,
  };
}

export function mapNativeSubtitleModelInfo(
  info: Partial<SubtitleModelState> | null | undefined
): SubtitleModelState {
  const base = createDefaultSubtitleModelState();
  if (!info || typeof info !== 'object') return base;
  return {
    ...base,
    sherpaAvailable: typeof info.sherpaAvailable === 'boolean' ? info.sherpaAvailable : base.sherpaAvailable,
    downloaded: Boolean(info.downloaded),
    downloading: Boolean(info.downloading),
    progress: typeof info.progress === 'number' ? info.progress : 0,
    status: typeof info.status === 'string' ? info.status : '',
    sizeBytes: typeof info.sizeBytes === 'number' ? info.sizeBytes : 0,
    int8Downloaded: Boolean(info.int8Downloaded),
    fp32Downloaded: Boolean(info.fp32Downloaded),
    int8SizeBytes: typeof info.int8SizeBytes === 'number' ? info.int8SizeBytes : 0,
    fp32SizeBytes: typeof info.fp32SizeBytes === 'number' ? info.fp32SizeBytes : 0,
    downloadingPrecision:
      info.downloadingPrecision === 'int8' || info.downloadingPrecision === 'fp32'
        ? info.downloadingPrecision
        : '',
    downloadingVariant:
      info.downloadingVariant === 'official' || info.downloadingVariant === 'anime_ja'
        ? info.downloadingVariant
        : '',
    animeInt8Downloaded: Boolean(info.animeInt8Downloaded),
    animeFp32Downloaded: Boolean(info.animeFp32Downloaded),
    animeInt8SizeBytes: typeof info.animeInt8SizeBytes === 'number' ? info.animeInt8SizeBytes : 0,
    animeFp32SizeBytes: typeof info.animeFp32SizeBytes === 'number' ? info.animeFp32SizeBytes : 0,
    openAsrAvailable: Boolean(info.openAsrAvailable),
    openAsrLoadError: info.openAsrLoadError || '',
    openAsrDownloaded: Boolean(info.openAsrDownloaded),
    openAsrQ4kDownloaded: Boolean(info.openAsrQ4kDownloaded),
    openAsrQ80Downloaded: Boolean(info.openAsrQ80Downloaded),
    openAsrFp16Downloaded: Boolean(info.openAsrFp16Downloaded),
    openAsrQ4kSizeBytes: typeof info.openAsrQ4kSizeBytes === 'number' ? info.openAsrQ4kSizeBytes : 0,
    openAsrQ80SizeBytes: typeof info.openAsrQ80SizeBytes === 'number' ? info.openAsrQ80SizeBytes : 0,
    openAsrFp16SizeBytes: typeof info.openAsrFp16SizeBytes === 'number' ? info.openAsrFp16SizeBytes : 0,
    openAsrDownloading: Boolean(info.openAsrDownloading),
    openAsrProgress: typeof info.openAsrProgress === 'number' ? info.openAsrProgress : 0,
    openAsrStatus: typeof info.openAsrStatus === 'string' ? info.openAsrStatus : '',
    openAsrDownloadingQuant:
      info.openAsrDownloadingQuant === 'q4_k' ||
      info.openAsrDownloadingQuant === 'q8_0' ||
      info.openAsrDownloadingQuant === 'fp16'
        ? info.openAsrDownloadingQuant
        : '',
    openAsrSizeBytes: typeof info.openAsrSizeBytes === 'number' ? info.openAsrSizeBytes : 0,
    openAsrArch: info.openAsrArch || '',
    openAsrThreads: info.openAsrThreads || 0,
    openAsrLastInferMs: info.openAsrLastInferMs || 0,
    openAsrLastAvgRtf: info.openAsrLastAvgRtf || 0,
    tinyAsrAvailable: Boolean(info.tinyAsrAvailable),
    tinyAsrDownloaded: Boolean(info.tinyAsrDownloaded),
    tinyAsrDownloading: Boolean(info.tinyAsrDownloading),
    tinyAsrProgress: typeof info.tinyAsrProgress === 'number' ? info.tinyAsrProgress : 0,
    tinyAsrStatus: typeof info.tinyAsrStatus === 'string' ? info.tinyAsrStatus : '',
    tinyAsrSizeBytes: typeof info.tinyAsrSizeBytes === 'number' ? info.tinyAsrSizeBytes : 0,
    tinyAsrArch: info.tinyAsrArch || '',
    tinyAsrThreads: info.tinyAsrThreads || 0,
    tinyAsrLastInferMs: info.tinyAsrLastInferMs || 0,
    tinyAsrLastAvgRtf: info.tinyAsrLastAvgRtf || 0,
    kirinkiAvailable: Boolean(info.kirinkiAvailable),
    kirinkiLoadError: info.kirinkiLoadError || '',
    kirinkiDownloaded: Boolean(info.kirinkiDownloaded),
    kirinkiDownloading: Boolean(info.kirinkiDownloading),
    kirinkiProgress: typeof info.kirinkiProgress === 'number' ? info.kirinkiProgress : 0,
    kirinkiStatus: typeof info.kirinkiStatus === 'string' ? info.kirinkiStatus : '',
    kirinkiSizeBytes: typeof info.kirinkiSizeBytes === 'number' ? info.kirinkiSizeBytes : 0,
    kirinkiArch: info.kirinkiArch || '',
    kirinkiThreads: info.kirinkiThreads || 0,
    kirinkiLastInferMs: info.kirinkiLastInferMs || 0,
    kirinkiLastAvgRtf: info.kirinkiLastAvgRtf || 0,
    activeProvider: info.activeProvider || '',
    activeThreads: info.activeThreads || 0,
    lastInferMs: info.lastInferMs || 0,
    lastAvgRtf: info.lastAvgRtf || 0,
    deviceRamMb: info.deviceRamMb || 0,
    lowRamForFp32: Boolean(info.lowRamForFp32),
  };
}

export function loadCachedSubtitleModelState(): SubtitleModelState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SUBTITLE_MODEL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SubtitleModelState>;
    const mapped = mapNativeSubtitleModelInfo(parsed);
    return {
      ...mapped,
      downloading: false,
      progress: 0,
      status: '',
      downloadingPrecision: '',
      downloadingVariant: '',
      openAsrDownloading: false,
      openAsrProgress: 0,
      openAsrStatus: '',
      openAsrDownloadingQuant: '',
      tinyAsrDownloading: false,
      tinyAsrProgress: 0,
      tinyAsrStatus: '',
      kirinkiDownloading: false,
      kirinkiProgress: 0,
      kirinkiStatus: '',
    };
  } catch {
    return null;
  }
}

export function saveCachedSubtitleModelState(state: SubtitleModelState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SUBTITLE_MODEL_CACHE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

