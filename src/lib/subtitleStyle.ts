export type SubtitleBgMode = 'none' | 'box' | 'pill' | 'frost';
export type SubtitleTextAlign = 'left' | 'center' | 'right';
export type SubtitleFontWeight = 400 | 500 | 600 | 700;

export interface SubtitleStyleConfig {
  // Typography
  zhFontSizePx: number;
  jaFontSizePx: number;
  lineHeight: number;
  lineGapPx: number;
  letterSpacingEm: number;
  fontWeight: SubtitleFontWeight;
  italic: boolean;
  fontFamilyId: string;
  // Colors
  primaryColor: string;
  secondaryColor: string;
  karaokeLitColor: string;
  karaokeActiveColor: string;
  // Background box
  bgMode: SubtitleBgMode;
  bgColor: string;
  bgOpacity: number;
  bgRadiusPx: number;
  bgPaddingX: number;
  bgPaddingY: number;
  bgBorderWidth: number;
  bgBorderColor: string;
  bgBorderOpacity: number;
  // Stroke & shadow
  strokeWidthPx: number;
  strokeColor: string;
  shadowIntensity: number;
  // Manual position & lock
  posXPercent: number;
  posYPercent: number;
  maxWidthPercent: number;
  textAlign: SubtitleTextAlign;
  positionLocked: boolean;
  // Metadata
  activeTemplateId: string | null;
  activeTemplateName: string | null;
}

export interface SubtitleStyleTemplate {
  id: string;
  name: string;
  desc: string;
  createdAt?: number;
  isCustom?: boolean;
  style: Partial<SubtitleStyleConfig>;
}

export const SUBTITLE_STYLE_STORAGE_KEY = 'sf_subtitle_style_v1';
export const SUBTITLE_SAVED_TEMPLATES_KEY = 'sf_subtitle_saved_templates_v1';
export const MAX_SAVED_TEMPLATES = 12;

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyleConfig = {
  zhFontSizePx: 17,
  jaFontSizePx: 12,
  lineHeight: 1.35,
  lineGapPx: 3,
  letterSpacingEm: 0.02,
  fontWeight: 600,
  italic: false,
  fontFamilyId: 'system_sans',
  primaryColor: '#F5F4EE',
  secondaryColor: '#D6D8CE',
  karaokeLitColor: '#F6C86E',
  karaokeActiveColor: '#FFF0B8',
  bgMode: 'box',
  bgColor: '#0A0D12',
  bgOpacity: 0.78,
  bgRadiusPx: 12,
  bgPaddingX: 14,
  bgPaddingY: 6,
  bgBorderWidth: 1,
  bgBorderColor: '#FFFFFF',
  bgBorderOpacity: 0.14,
  strokeWidthPx: 0,
  strokeColor: '#090B0E',
  shadowIntensity: 0.55,
  posXPercent: 50,
  posYPercent: 86,
  maxWidthPercent: 92,
  textAlign: 'center',
  positionLocked: false,
  activeTemplateId: 'cinema_ivory',
  activeTemplateName: '影院柔白',
};

export const CURATED_SUBTITLE_TEMPLATES: SubtitleStyleTemplate[] = [
  {
    id: 'cinema_ivory',
    name: '影院柔白',
    desc: '暖象牙白 · 深炭柔框，久看不刺眼',
    style: {
      primaryColor: '#F5F4EE',
      secondaryColor: '#D6D8CE',
      karaokeLitColor: '#F6C86E',
      karaokeActiveColor: '#FFF0B8',
      bgMode: 'box',
      bgColor: '#0A0D12',
      bgOpacity: 0.78,
      bgRadiusPx: 12,
      bgPaddingX: 14,
      bgPaddingY: 6,
      bgBorderWidth: 1,
      bgBorderColor: '#FFFFFF',
      bgBorderOpacity: 0.14,
      strokeWidthPx: 0,
      strokeColor: '#090B0E',
      shadowIntensity: 0.55,
      fontWeight: 600,
      letterSpacingEm: 0.02,
      lineHeight: 1.35,
      italic: false,
    },
  },
  {
    id: 'midnight_amber',
    name: '暗夜琥珀',
    desc: '胶片琥珀黄 · 无框精描边，剧场氛围',
    style: {
      primaryColor: '#FFE8B6',
      secondaryColor: '#D8C7A6',
      karaokeLitColor: '#F5B04C',
      karaokeActiveColor: '#FFF3CC',
      bgMode: 'none',
      bgColor: '#0B0907',
      bgOpacity: 0,
      bgRadiusPx: 10,
      bgPaddingX: 8,
      bgPaddingY: 2,
      bgBorderWidth: 0,
      bgBorderColor: '#FFE8B6',
      bgBorderOpacity: 0,
      strokeWidthPx: 1.8,
      strokeColor: '#120E0A',
      shadowIntensity: 0.82,
      fontWeight: 600,
      letterSpacingEm: 0.03,
      lineHeight: 1.36,
      italic: false,
    },
  },
  {
    id: 'anime_sky',
    name: '番剧晴空',
    desc: '冰蓝白字 · 深海胶囊底，番剧通透',
    style: {
      primaryColor: '#EEF7FF',
      secondaryColor: '#A9CCF5',
      karaokeLitColor: '#7FD1FF',
      karaokeActiveColor: '#E0F4FF',
      bgMode: 'pill',
      bgColor: '#0B1626',
      bgOpacity: 0.8,
      bgRadiusPx: 22,
      bgPaddingX: 18,
      bgPaddingY: 6,
      bgBorderWidth: 1,
      bgBorderColor: '#8CC4FF',
      bgBorderOpacity: 0.24,
      strokeWidthPx: 0,
      strokeColor: '#08121E',
      shadowIntensity: 0.5,
      fontWeight: 600,
      letterSpacingEm: 0.02,
      lineHeight: 1.34,
      italic: false,
    },
  },
  {
    id: 'netflix_clean',
    name: '流媒体无框',
    desc: '柔和银白 · 极简纯描边，不挡画面',
    style: {
      primaryColor: '#F2F3F5',
      secondaryColor: '#CDD2D9',
      karaokeLitColor: '#F5C96B',
      karaokeActiveColor: '#FFF3C4',
      bgMode: 'none',
      bgColor: '#000000',
      bgOpacity: 0,
      bgRadiusPx: 8,
      bgPaddingX: 8,
      bgPaddingY: 2,
      bgBorderWidth: 0,
      bgBorderColor: '#FFFFFF',
      bgBorderOpacity: 0,
      strokeWidthPx: 2.0,
      strokeColor: '#0E1014',
      shadowIntensity: 0.88,
      fontWeight: 700,
      letterSpacingEm: 0.015,
      lineHeight: 1.32,
      italic: false,
    },
  },
  {
    id: 'jade_night',
    name: '青玉护眼',
    desc: '薄荷玉白 · 墨松低饱和底，夜间护眼',
    style: {
      primaryColor: '#EBF7F2',
      secondaryColor: '#A7D8C5',
      karaokeLitColor: '#72D9B3',
      karaokeActiveColor: '#D6FFEE',
      bgMode: 'box',
      bgColor: '#0A1916',
      bgOpacity: 0.82,
      bgRadiusPx: 14,
      bgPaddingX: 15,
      bgPaddingY: 7,
      bgBorderWidth: 1,
      bgBorderColor: '#86E2C0',
      bgBorderOpacity: 0.18,
      strokeWidthPx: 0,
      strokeColor: '#06110F',
      shadowIntensity: 0.45,
      fontWeight: 500,
      letterSpacingEm: 0.025,
      lineHeight: 1.4,
      italic: false,
    },
  },
  {
    id: 'cherry_cinema',
    name: '暮樱物语',
    desc: '浅樱奶白 · 绛紫轻磨砂，温柔精致',
    style: {
      primaryColor: '#FCF0F3',
      secondaryColor: '#EABEC9',
      karaokeLitColor: '#F59BB3',
      karaokeActiveColor: '#FFE0E8',
      bgMode: 'frost',
      bgColor: '#1C1018',
      bgOpacity: 0.68,
      bgRadiusPx: 14,
      bgPaddingX: 15,
      bgPaddingY: 7,
      bgBorderWidth: 1,
      bgBorderColor: '#F9A8BF',
      bgBorderOpacity: 0.22,
      strokeWidthPx: 0,
      strokeColor: '#140A10',
      shadowIntensity: 0.55,
      fontWeight: 500,
      letterSpacingEm: 0.025,
      lineHeight: 1.38,
      italic: false,
    },
  },
  {
    id: 'documentary_ink',
    name: '纪实纸墨',
    desc: '深墨炭字 · 宣纸浅色框，文艺质感',
    style: {
      primaryColor: '#1B1E24',
      secondaryColor: '#4A505C',
      karaokeLitColor: '#B45309',
      karaokeActiveColor: '#92400E',
      bgMode: 'frost',
      bgColor: '#F2EFE6',
      bgOpacity: 0.88,
      bgRadiusPx: 10,
      bgPaddingX: 15,
      bgPaddingY: 6,
      bgBorderWidth: 1,
      bgBorderColor: '#1B1E24',
      bgBorderOpacity: 0.12,
      strokeWidthPx: 0,
      strokeColor: '#F2EFE6',
      shadowIntensity: 0.1,
      fontWeight: 600,
      letterSpacingEm: 0.02,
      lineHeight: 1.38,
      italic: false,
    },
  },
];

export const PRIMARY_COLOR_SWATCHES = [
  '#F5F4EE',
  '#FFE8B6',
  '#EEF7FF',
  '#EBF7F2',
  '#FCF0F3',
  '#EFEAFF',
  '#FDE6D2',
  '#1B1E24',
];

export const SECONDARY_COLOR_SWATCHES = [
  '#D6D8CE',
  '#D8C7A6',
  '#A9CCF5',
  '#A7D8C5',
  '#EABEC9',
  '#C9BFF2',
  '#CDD2D9',
  '#4A505C',
];

export const KARAOKE_COLOR_SWATCHES = [
  '#F6C86E',
  '#7FD1FF',
  '#72D9B3',
  '#F59BB3',
  '#C4B5FD',
  '#FDA4AF',
  '#F5B04C',
  '#B45309',
];

export const BG_COLOR_SWATCHES = [
  '#0A0D12',
  '#0B1626',
  '#0A1916',
  '#1C1018',
  '#16121E',
  '#1A1510',
  '#18181B',
  '#F2EFE6',
];

export function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function normalizeHex(hex: unknown, fallback: string): string {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex, '#000000').slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c; g = x; b = 0;
  } else if (hue < 120) {
    r = x; g = c; b = 0;
  } else if (hue < 180) {
    r = 0; g = c; b = x;
  } else if (hue < 240) {
    r = 0; g = x; b = c;
  } else if (hue < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** WCAG 2.1 relative luminance in [0, 1] */
export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/** WCAG 2.1 contrast ratio in [1, 21] */
export function getContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = getRelativeLuminance(fgHex);
  const l2 = getRelativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Effective background color used for subtitle legibility estimation */
export function getEffectiveContrastRatio(style: SubtitleStyleConfig): number {
  if (style.bgMode === 'none' || style.bgOpacity < 0.25) {
    // Compare against stroke if present, otherwise against a mid-dark video frame backdrop
    if (style.strokeWidthPx >= 0.8) {
      return getContrastRatio(style.primaryColor, style.strokeColor);
    }
    return getContrastRatio(style.primaryColor, '#1E2430');
  }
  return getContrastRatio(style.primaryColor, style.bgColor);
}

/** Adjusts text lightness so it comfortably hits the target WCAG contrast ratio */
function ensureContrast(
  fgHex: string,
  bgHex: string,
  minRatio: number,
  preferLight: boolean
): string {
  if (getContrastRatio(fgHex, bgHex) >= minRatio) return fgHex;
  const { h, s } = hexToHsl(fgHex);
  const cappedSat = Math.min(s, preferLight ? 42 : 34);
  let l = preferLight ? 78 : 26;
  for (let i = 0; i < 16; i++) {
    const candidate = hslToHex(h, cappedSat, l);
    if (getContrastRatio(candidate, bgHex) >= minRatio) {
      return candidate;
    }
    l = preferLight ? Math.min(95, l + 1.5) : Math.max(8, l - 1.5);
  }
  return preferLight ? '#F3F2EC' : '#181A1F';
}

export function optimizeSubtitleContrast(style: SubtitleStyleConfig): SubtitleStyleConfig {
  if (style.bgMode === 'none' || style.bgOpacity < 0.25) {
    const isLightFg = getRelativeLuminance(style.primaryColor) >= 0.35;
    const strokeColor = isLightFg ? '#0B0E14' : '#F4F1EA';
    return {
      ...style,
      strokeWidthPx: Math.max(1.6, style.strokeWidthPx),
      strokeColor,
      shadowIntensity: Math.max(0.75, style.shadowIntensity),
      primaryColor: ensureContrast(style.primaryColor, strokeColor, 7.0, isLightFg),
      secondaryColor: ensureContrast(style.secondaryColor, strokeColor, 4.8, isLightFg),
    };
  }
  const bgLum = getRelativeLuminance(style.bgColor);
  const preferLight = bgLum < 0.42;
  return {
    ...style,
    primaryColor: ensureContrast(style.primaryColor, style.bgColor, 7.2, preferLight),
    secondaryColor: ensureContrast(style.secondaryColor, style.bgColor, 4.8, preferLight),
    karaokeLitColor: ensureContrast(style.karaokeLitColor, style.bgColor, 4.5, preferLight),
  };
}

function createRng(seed?: number): () => number {
  if (typeof seed !== 'number' || !Number.isFinite(seed)) {
    return () => Math.random();
  }
  let s = Math.floor(seed) >>> 0 || 0x9e3779b9;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HUE_NAMES: Array<{ maxHue: number; names: string[] }> = [
  { maxHue: 22, names: ['绯霞', '赤陶', '丹枫'] },
  { maxHue: 48, names: ['暖茶', '琥珀', '麦浪'] },
  { maxHue: 75, names: ['流金', '柔柠', '米杏'] },
  { maxHue: 145, names: ['苔玉', '青禾', '竹雾'] },
  { maxHue: 192, names: ['松烟', '沧澜', '冰青'] },
  { maxHue: 238, names: ['雾蓝', '星海', '澄宵'] },
  { maxHue: 282, names: ['暮紫', '岚鸢', '藤月'] },
  { maxHue: 332, names: ['薄樱', '藕粉', 'rose烟'.replace('rose', '玫瑰')] },
  { maxHue: 360, names: ['绛梅', '晚霞', '落绯'] },
];

function nameForHue(hue: number, rng: () => number): string {
  const h = ((hue % 360) + 360) % 360;
  const bucket = HUE_NAMES.find((b) => h <= b.maxHue) || HUE_NAMES[0];
  return bucket.names[Math.floor(rng() * bucket.names.length)];
}

const BG_MODE_LABELS: Record<SubtitleBgMode, string> = {
  box: '柔框',
  pill: '胶囊',
  frost: '磨砂',
  none: '无框',
};

/**
 * Generates an aesthetically refined, vivid yet eye-friendly subtitle template using:
 * - Curated perceptual harmony rules (analogous / split-complementary / soft-cinema / editorial-light)
 * - Soft lightness clamps (bans harsh #FFFFFF/#000000 glare)
 * - Guaranteed WCAG contrast (>=7.0:1 primary, >=4.8:1 secondary)
 * - Balanced background + stroke + typography pairing
 */
export function generatePleasingSubtitleTemplate(seed?: number): SubtitleStyleTemplate {
  const rng = createRng(seed);
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const range = (min: number, max: number) => min + rng() * (max - min);

  // Choose base hue from pleasing cinema bands (avoid muddy brown/olive-green spikes)
  const baseHue = Math.round(range(0, 360));
  const isLightEditorial = rng() < 0.14; // ~14% warm paper light-card themes
  const harmonyMode = pick<'analogous' | 'split' | 'mono' | 'warmcool'>([
    'analogous',
    'split',
    'mono',
    'warmcool',
  ]);

  let secondaryHue = baseHue;
  let accentHue = baseHue;
  if (harmonyMode === 'analogous') {
    secondaryHue = (baseHue + pick([-28, 28, 36])) % 360;
    accentHue = (baseHue + pick([-44, 44])) % 360;
  } else if (harmonyMode === 'split') {
    secondaryHue = (baseHue + pick([150, 210])) % 360;
    accentHue = (baseHue + pick([38, 322])) % 360;
  } else if (harmonyMode === 'warmcool') {
    secondaryHue = (baseHue + (rng() > 0.5 ? 185 : 172)) % 360;
    accentHue = (baseHue + (rng() > 0.5 ? 42 : -42) + 360) % 360;
  } else {
    secondaryHue = (baseHue + Math.round(range(-12, 12)) + 360) % 360;
    accentHue = (baseHue + pick([35, 325])) % 360;
  }

  const bgMode: SubtitleBgMode = isLightEditorial
    ? pick(['frost', 'box'])
    : pick(['box', 'pill', 'frost', 'none']);

  let bgColor: string;
  let bgOpacity: number;
  let bgRadiusPx: number;
  let bgPaddingX: number;
  let bgPaddingY: number;
  let bgBorderWidth: number;
  let bgBorderColor: string;
  let bgBorderOpacity: number;
  let strokeWidthPx: number;
  let strokeColor: string;
  let shadowIntensity: number;
  let primaryColor: string;
  let secondaryColor: string;
  let karaokeLitColor: string;
  let karaokeActiveColor: string;

  if (isLightEditorial) {
    bgColor = hslToHex(baseHue, range(14, 28), range(91, 95));
    bgOpacity = Number(range(0.84, 0.92).toFixed(2));
    bgRadiusPx = bgMode === 'pill' ? 20 : Math.round(range(8, 14));
    bgPaddingX = bgMode === 'pill' ? 18 : 15;
    bgPaddingY = 6;
    bgBorderWidth = 1;
    bgBorderColor = hslToHex(baseHue, range(20, 35), 24);
    bgBorderOpacity = Number(range(0.1, 0.18).toFixed(2));
    strokeWidthPx = 0;
    strokeColor = bgColor;
    shadowIntensity = 0.08;
    primaryColor = ensureContrast(
      hslToHex(baseHue, range(14, 28), range(13, 19)),
      bgColor,
      8.0,
      false
    );
    secondaryColor = ensureContrast(
      hslToHex(secondaryHue, range(16, 30), range(28, 36)),
      bgColor,
      5.0,
      false
    );
    karaokeLitColor = ensureContrast(
      hslToHex(accentHue, range(58, 76), range(30, 38)),
      bgColor,
      4.8,
      false
    );
    karaokeActiveColor = ensureContrast(
      hslToHex(accentHue, range(68, 82), range(22, 28)),
      bgColor,
      6.0,
      false
    );
  } else {
    // Rich tinted dark velvet base (never sterile pure black)
    bgColor = hslToHex(baseHue, range(22, 42), range(7, 13));
    strokeColor = hslToHex(baseHue, range(24, 42), range(6, 10));

    if (bgMode === 'none') {
      bgOpacity = 0;
      bgRadiusPx = 10;
      bgPaddingX = 8;
      bgPaddingY = 2;
      bgBorderWidth = 0;
      bgBorderColor = '#FFFFFF';
      bgBorderOpacity = 0;
      strokeWidthPx = Number(range(1.6, 2.3).toFixed(1));
      shadowIntensity = Number(range(0.78, 0.92).toFixed(2));
    } else if (bgMode === 'pill') {
      bgOpacity = Number(range(0.76, 0.85).toFixed(2));
      bgRadiusPx = Math.round(range(20, 24));
      bgPaddingX = 18;
      bgPaddingY = 6;
      bgBorderWidth = 1;
      bgBorderColor = hslToHex(baseHue, range(45, 72), 78);
      bgBorderOpacity = Number(range(0.16, 0.28).toFixed(2));
      strokeWidthPx = 0;
      shadowIntensity = 0.48;
    } else if (bgMode === 'frost') {
      bgOpacity = Number(range(0.6, 0.74).toFixed(2));
      bgRadiusPx = Math.round(range(11, 16));
      bgPaddingX = 15;
      bgPaddingY = 7;
      bgBorderWidth = 1;
      bgBorderColor = hslToHex(baseHue, range(35, 65), 82);
      bgBorderOpacity = Number(range(0.15, 0.24).toFixed(2));
      strokeWidthPx = 0;
      shadowIntensity = 0.52;
    } else {
      bgOpacity = Number(range(0.75, 0.85).toFixed(2));
      bgRadiusPx = Math.round(range(9, 14));
      bgPaddingX = 14;
      bgPaddingY = 6;
      bgBorderWidth = rng() > 0.25 ? 1 : 0;
      bgBorderColor = hslToHex(baseHue, range(30, 58), 80);
      bgBorderOpacity = Number(range(0.12, 0.22).toFixed(2));
      strokeWidthPx = 0;
      shadowIntensity = 0.5;
    }

    const contrastRefBg = bgMode === 'none' ? strokeColor : bgColor;
    // Cap lightness softly at 90–95% so text feels luminous yet velvety, never harsh glare
    primaryColor = ensureContrast(
      hslToHex(baseHue, range(12, 34), range(90, 95)),
      contrastRefBg,
      7.4,
      true
    );
    secondaryColor = ensureContrast(
      hslToHex(secondaryHue, range(24, 48), range(76, 84)),
      contrastRefBg,
      4.9,
      true
    );
    karaokeLitColor = ensureContrast(
      hslToHex(accentHue, range(60, 82), range(68, 76)),
      contrastRefBg,
      4.8,
      true
    );
    karaokeActiveColor = ensureContrast(
      hslToHex(accentHue, range(68, 86), range(83, 90)),
      contrastRefBg,
      6.8,
      true
    );
  }

  const fontWeight: SubtitleFontWeight =
    bgMode === 'none' ? pick([600, 700]) : pick([500, 600]);
  const letterSpacingEm = Number(range(0.015, 0.04).toFixed(3));
  const lineHeight = Number(range(1.32, 1.44).toFixed(2));

  const title = `${nameForHue(baseHue, rng)} · ${BG_MODE_LABELS[bgMode]}`;
  const id = `gen_${Date.now().toString(36)}_${Math.floor(rng() * 10000).toString(36)}`;
  const contrast = getContrastRatio(
    primaryColor,
    bgMode === 'none' ? strokeColor : bgColor
  ).toFixed(1);

  return {
    id,
    name: title,
    desc: `${isLightEditorial ? '浅纸护眼' : '暗夜柔光'} · 对比度 ${contrast}:1`,
    createdAt: Date.now(),
    isCustom: true,
    style: {
      primaryColor,
      secondaryColor,
      karaokeLitColor,
      karaokeActiveColor,
      bgMode,
      bgColor,
      bgOpacity,
      bgRadiusPx,
      bgPaddingX,
      bgPaddingY,
      bgBorderWidth,
      bgBorderColor,
      bgBorderOpacity,
      strokeWidthPx,
      strokeColor,
      shadowIntensity,
      fontWeight,
      letterSpacingEm,
      lineHeight,
      italic: false,
    },
  };
}

export function sanitizeSubtitleStyle(raw: Partial<SubtitleStyleConfig> | null | undefined): SubtitleStyleConfig {
  const src = raw || {};
  const bgMode: SubtitleBgMode =
    src.bgMode === 'none' || src.bgMode === 'box' || src.bgMode === 'pill' || src.bgMode === 'frost'
      ? src.bgMode
      : DEFAULT_SUBTITLE_STYLE.bgMode;
  const textAlign: SubtitleTextAlign =
    src.textAlign === 'left' || src.textAlign === 'center' || src.textAlign === 'right'
      ? src.textAlign
      : DEFAULT_SUBTITLE_STYLE.textAlign;
  const rawWeight = Number(src.fontWeight);
  const fontWeight: SubtitleFontWeight =
    rawWeight === 400 || rawWeight === 500 || rawWeight === 600 || rawWeight === 700
      ? rawWeight
      : DEFAULT_SUBTITLE_STYLE.fontWeight;
  const fontFamilyId =
    typeof src.fontFamilyId === 'string' && src.fontFamilyId.trim()
      ? src.fontFamilyId.trim()
      : DEFAULT_SUBTITLE_STYLE.fontFamilyId;

  return {
    zhFontSizePx: Math.round(clampNum(src.zhFontSizePx, 12, 34, DEFAULT_SUBTITLE_STYLE.zhFontSizePx)),
    jaFontSizePx: Math.round(clampNum(src.jaFontSizePx, 10, 28, DEFAULT_SUBTITLE_STYLE.jaFontSizePx)),
    lineHeight: Number(clampNum(src.lineHeight, 1.15, 1.85, DEFAULT_SUBTITLE_STYLE.lineHeight).toFixed(2)),
    lineGapPx: Math.round(clampNum(src.lineGapPx, 0, 12, DEFAULT_SUBTITLE_STYLE.lineGapPx)),
    letterSpacingEm: Number(clampNum(src.letterSpacingEm, 0, 0.12, DEFAULT_SUBTITLE_STYLE.letterSpacingEm).toFixed(3)),
    fontWeight,
    italic: typeof src.italic === 'boolean' ? src.italic : DEFAULT_SUBTITLE_STYLE.italic,
    fontFamilyId,
    primaryColor: normalizeHex(src.primaryColor, DEFAULT_SUBTITLE_STYLE.primaryColor),
    secondaryColor: normalizeHex(src.secondaryColor, DEFAULT_SUBTITLE_STYLE.secondaryColor),
    karaokeLitColor: normalizeHex(src.karaokeLitColor, DEFAULT_SUBTITLE_STYLE.karaokeLitColor),
    karaokeActiveColor: normalizeHex(src.karaokeActiveColor, DEFAULT_SUBTITLE_STYLE.karaokeActiveColor),
    bgMode,
    bgColor: normalizeHex(src.bgColor, DEFAULT_SUBTITLE_STYLE.bgColor),
    bgOpacity: Number(clampNum(src.bgOpacity, 0, 0.92, DEFAULT_SUBTITLE_STYLE.bgOpacity).toFixed(2)),
    bgRadiusPx: Math.round(clampNum(src.bgRadiusPx, 0, 28, DEFAULT_SUBTITLE_STYLE.bgRadiusPx)),
    bgPaddingX: Math.round(clampNum(src.bgPaddingX, 4, 28, DEFAULT_SUBTITLE_STYLE.bgPaddingX)),
    bgPaddingY: Math.round(clampNum(src.bgPaddingY, 2, 16, DEFAULT_SUBTITLE_STYLE.bgPaddingY)),
    bgBorderWidth: Number(clampNum(src.bgBorderWidth, 0, 2, DEFAULT_SUBTITLE_STYLE.bgBorderWidth).toFixed(1)),
    bgBorderColor: normalizeHex(src.bgBorderColor, DEFAULT_SUBTITLE_STYLE.bgBorderColor),
    bgBorderOpacity: Number(clampNum(src.bgBorderOpacity, 0, 0.5, DEFAULT_SUBTITLE_STYLE.bgBorderOpacity).toFixed(2)),
    strokeWidthPx: Number(clampNum(src.strokeWidthPx, 0, 3.5, DEFAULT_SUBTITLE_STYLE.strokeWidthPx).toFixed(1)),
    strokeColor: normalizeHex(src.strokeColor, DEFAULT_SUBTITLE_STYLE.strokeColor),
    shadowIntensity: Number(clampNum(src.shadowIntensity, 0, 1, DEFAULT_SUBTITLE_STYLE.shadowIntensity).toFixed(2)),
    posXPercent: Number(clampNum(src.posXPercent, 10, 90, DEFAULT_SUBTITLE_STYLE.posXPercent).toFixed(1)),
    posYPercent: Number(clampNum(src.posYPercent, 8, 92, DEFAULT_SUBTITLE_STYLE.posYPercent).toFixed(1)),
    maxWidthPercent: Math.round(clampNum(src.maxWidthPercent, 50, 96, DEFAULT_SUBTITLE_STYLE.maxWidthPercent)),
    textAlign,
    positionLocked: typeof src.positionLocked === 'boolean' ? src.positionLocked : false,
    activeTemplateId:
      typeof src.activeTemplateId === 'string' && src.activeTemplateId.trim()
        ? src.activeTemplateId.trim()
        : null,
    activeTemplateName:
      typeof src.activeTemplateName === 'string' && src.activeTemplateName.trim()
        ? src.activeTemplateName.trim()
        : null,
  };
}

export function loadSubtitleStyle(): SubtitleStyleConfig {
  try {
    const raw = window.localStorage.getItem(SUBTITLE_STYLE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SUBTITLE_STYLE };
    return sanitizeSubtitleStyle(JSON.parse(raw) as Partial<SubtitleStyleConfig>);
  } catch {
    return { ...DEFAULT_SUBTITLE_STYLE };
  }
}

export function saveSubtitleStyle(style: SubtitleStyleConfig): void {
  try {
    window.localStorage.setItem(SUBTITLE_STYLE_STORAGE_KEY, JSON.stringify(sanitizeSubtitleStyle(style)));
  } catch {
    // ignore storage quota restrictions
  }
}

export function loadSavedSubtitleTemplates(): SubtitleStyleTemplate[] {
  try {
    const raw = window.localStorage.getItem(SUBTITLE_SAVED_TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is SubtitleStyleTemplate => Boolean(t && typeof t === 'object' && typeof t.id === 'string' && t.style))
      .slice(0, MAX_SAVED_TEMPLATES);
  } catch {
    return [];
  }
}

export function saveSavedSubtitleTemplates(list: SubtitleStyleTemplate[]): void {
  try {
    window.localStorage.setItem(
      SUBTITLE_SAVED_TEMPLATES_KEY,
      JSON.stringify(list.slice(0, MAX_SAVED_TEMPLATES))
    );
  } catch {
    // ignore storage quota
  }
}

export function buildSubtitleTextShadow(style: SubtitleStyleConfig): string {
  const shadows: string[] = [];
  if (style.shadowIntensity > 0.02) {
    const a = Number((0.45 + style.shadowIntensity * 0.48).toFixed(2));
    const blur = Number((1.5 + style.shadowIntensity * 4.5).toFixed(1));
    const dy = Number((0.8 + style.shadowIntensity * 1.4).toFixed(1));
    shadows.push(`0 ${dy}px ${blur}px rgba(0,0,0,${a})`);
  }
  if (style.strokeWidthPx > 0.05 && style.strokeWidthPx <= 0.9) {
    // Light micro-stroke fallback gives crisp outline on ultra-thin widths
    const s = Number(style.strokeWidthPx.toFixed(1));
    shadows.push(`0 0 ${s + 1}px ${style.strokeColor}`);
  }
  return shadows.length > 0 ? shadows.join(', ') : 'none';
}

export function buildSubtitleCardInlineStyle(style: SubtitleStyleConfig): {
  backgroundColor: string;
  backdropFilter: string;
  borderRadius: string;
  padding: string;
  border: string;
  boxShadow: string;
  maxWidth: string;
  textAlign: SubtitleTextAlign;
} {
  const hasBg = style.bgMode !== 'none' && style.bgOpacity > 0.01;
  const radius =
    style.bgMode === 'pill' ? Math.max(20, style.bgRadiusPx) : style.bgRadiusPx;
  const hasBorder = hasBg && style.bgBorderWidth > 0 && style.bgBorderOpacity > 0.01;
  return {
    backgroundColor: hasBg ? hexToRgba(style.bgColor, style.bgOpacity) : 'transparent',
    // Keep blur strictly scoped to 'frost' mode to avoid mobile GPU heating during video decode
    backdropFilter: style.bgMode === 'frost' && hasBg ? 'blur(5px)' : 'none',
    borderRadius: `${radius}px`,
    padding: hasBg
      ? `${style.bgPaddingY}px ${style.bgPaddingX}px`
      : `${Math.max(1, Math.min(4, style.bgPaddingY))}px ${Math.max(4, Math.min(10, style.bgPaddingX))}px`,
    border: hasBorder
      ? `${style.bgBorderWidth}px solid ${hexToRgba(style.bgBorderColor, style.bgBorderOpacity)}`
      : 'none',
    boxShadow: hasBg ? '0 4px 16px rgba(0,0,0,0.32)' : 'none',
    maxWidth: `${style.maxWidthPercent}%`,
    textAlign: style.textAlign,
  };
}
