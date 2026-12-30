import type {
  CatalogKeywordCategory,
  CatalogKeywordLang,
  SavedCatalogKeyword,
} from '../types/cloudstream.ts';

export const KEYWORD_CATEGORY_LABELS: Record<CatalogKeywordCategory, string> = {
  code: '番号',
  person: '人名',
  movie: '电影',
  tv: '电视剧',
  anime: '动画',
  keyword: '关键词',
};

export const KEYWORD_CATEGORY_STYLES: Record<
  CatalogKeywordCategory,
  { badge: string; chip: string; active: string }
> = {
  code: {
    badge: 'bg-violet-100 text-violet-800 border-violet-200',
    chip: 'bg-violet-50 text-violet-800 border-violet-200/90 hover:border-violet-400',
    active: 'bg-violet-600 text-white border-violet-600',
  },
  person: {
    badge: 'bg-rose-100 text-rose-800 border-rose-200',
    chip: 'bg-rose-50 text-rose-800 border-rose-200/90 hover:border-rose-400',
    active: 'bg-rose-600 text-white border-rose-600',
  },
  movie: {
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    chip: 'bg-blue-50 text-blue-800 border-blue-200/90 hover:border-blue-400',
    active: 'bg-blue-600 text-white border-blue-600',
  },
  tv: {
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    chip: 'bg-emerald-50 text-emerald-800 border-emerald-200/90 hover:border-emerald-400',
    active: 'bg-emerald-600 text-white border-emerald-600',
  },
  anime: {
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    chip: 'bg-amber-50 text-amber-800 border-amber-200/90 hover:border-amber-400',
    active: 'bg-amber-600 text-white border-amber-600',
  },
  keyword: {
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    chip: 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400',
    active: 'bg-slate-800 text-white border-slate-800',
  },
};

export const KEYWORD_LANG_LABELS: Record<CatalogKeywordLang, string> = {
  zh: '中',
  en: '英',
  ja: '日',
  mixed: '混',
};

export const KEYWORD_LANG_FULL_LABELS: Record<CatalogKeywordLang, string> = {
  zh: '中文',
  en: 'English',
  ja: '日本語',
  mixed: '混合',
};

const FILE_EXT_RE = /\.(?:mp4|mkv|m3u8|webm|mov|avi|flv|ts|wmv|m4v|mpg|mpeg|rmvb|iso|srt|ass|vtt)$/gi;
const KANA_RE = /[\u3040-\u30ff\u31f0-\u31ff]/;
const JA_KANJI_RE = /[亜沢桜涼綾瀬嶋﨑廣黒眞濱邉齋條櫻檜澤瀧國篠恵咲]/;
const CJK_RE = /[\u4e00-\u9fff]/;
const LATIN_WORD_RE = /[A-Za-z]{2,}/;

// Media codes: ABC-123, SSIS-999, FC2-PPV-1234567, HEYZO-3210, 010124-001, CARIB-123456-001, etc.
const CODE_FC2_RE = /\bFC2[-_\s]?PPV[-_\s]?(\d{5,8})\b/gi;
const CODE_DATE_RE = /\b(\d{6})[-_](\d{3,4})\b/g;
const CODE_STD_RE = /\b([A-Za-z]{2,6})[-_\s]?(\d{3,5})\b/g;
const CODE_ALPHA_NUM_RE = /\b([A-Za-z]\d[A-Za-z]{2,4})[-_](\d{2,4})\b/g;

const CODE_FALSE_PREFIX_RE =
  /^(?:mp|mkv|avi|wmv|mov|flv|m4v|aac|ac|dts|eac|x|h|hevc|av|vp|hd|fhd|uhd|hdr|sd|fps|hz|kbps|mbps|gb|mb|kb|ep|se|vol|part|ver|no|ch|cd|disc|dvd|bd|tv|ova|oad|win|mac|ios|web|dl|rip|sub|raw|fix|rev|num|id|fid|pid|uid|img|pic|top|new|hot|day|mon|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|20|19)$/i;

const NOISE_TOKEN_RE =
  /^(?:hd|fhd|uhd|hdr|hdr10|dolby|vision|atmos|4k|2k|8k|1080p|720p|480p|360p|2160p|x264|x265|h264|h265|hevc|avc|av1|aac|ac3|eac3|dts|flac|mp3|mp4|mkv|avi|webm|mov|ts|wmv|bdrip|webrip|webdl|web-dl|bluray|blu-ray|dvdrip|remux|uncensored|censored|leaked|leak|raw|full|complete|sample|trailer|preview|teaser|bonus|special|director'?s?\s*cut|extended|unrated|repack|proper|multi|dual|audio|sub|subs|subbed|eng|chs|cht|jpn|kor|chi|jap|cn|en|jp|kr|tw|hk|sg|us|uk|www|com|net|org|xyz|cc|tv|vip|app|mp|cc|hd中字|无码|有码|中字|中文|中文字幕|字幕|双语|国语|粤语|英语|日语|韩语|原画|超清|高清|蓝光|标清|未删减|完整版|珍藏版|修复版|破解版|无水印|合集|全集|打包|资源|目录|文件夹|电影|电视剧|动画|动漫|视频|正片|预告|花絮|片段|测试|样本|分享|下载|更新|最新|推荐|热门|精品|精选|独家|首发|自拍|福利|流出|破解|修复|重制|番外|连载|完结|第\d+[集话期季部章]|全\d+[集话期])$/i;

const COMMON_TECH_TWO_WORD_EN = new Set([
  'full hd',
  'ultra hd',
  'blue ray',
  'blu ray',
  'web dl',
  'web rip',
  'director cut',
  'directors cut',
  'special edition',
  'extended edition',
  'uncut edition',
  'final cut',
  'season one',
  'season two',
  'season three',
  'part one',
  'part two',
  'part three',
  'volume one',
  'new release',
  'best of',
  'top rated',
  'all episodes',
  'box set',
  'complete series',
  'mini series',
  'high quality',
  'dual audio',
  'english sub',
  'chinese sub',
  'japanese audio',
  'official trailer',
  'music video',
  'live concert',
  'behind scenes',
  'making of',
  'hd version',
]);

const ANIME_HINT_RE =
  /(?:\b(?:ova|oad|ona|anime|bangumi|bdrip|hentai|donghua)\b|劇場版|剧场版|アニメ|动漫|动画|番剧|新番|里番|裏番|漫改|3d\s*动画|第\d{1,3}\s*话|話)/i;

const TV_HINT_RE =
  /(?:\b(?:s\d{1,2}\s*e\d{1,3}|season\s*\d+|ep?\s*\d{1,3}|mini[-_\s]?series|complete\s+series|tv\s+series|k-?drama|j-?drama|c-?drama)\b|第\s*\d{1,3}\s*[季集期]|全\s*\d{1,4}\s*[集期]|连续剧|电视剧|剧集|韩剧|日剧|美剧|泰剧|台剧|港剧|英剧|連続ドラマ|ドラマ)/i;

const MOVIE_YEAR_RE = /(?:^|[\s(\[【（])((?:19[5-9]\d|20[0-3]\d))(?:[\s)\]】）]|$)/;

const EXPLICIT_PERSON_RE =
  /(?:演员|主演|出演|导演|監督|cast|starring|actor|actress|director|feat\.?|ft\.?|with)\s*[:：\-]?\s*([^\n|｜;；\]】)]+(?=\s|$|[\n|｜;；\]】)]))/gi;

// Common Chinese / Japanese surnames (high-precision subset for 2-4 char name slot detection)
const COMMON_SURNAME_RE =
  /^[李王张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程苏魏吕丁任沈姚卢姜崔钟谭陆汪范金石廖贾夏韦付方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱严覃武戴莫孔向汤三上橋本深田新垣小栗綾瀬宮﨑松本佐藤鈴木高橋田中渡辺伊藤山中村小林加藤吉田山田佐々木山口斎藤井上木村林清清水斎竹波多野苍井桃乃木明里明日花桜空河北彩花相沢瀬戸美谷朱音架乃白石涼森篠田]/;

const BRACKET_TAG_RE = /[[【「『《]([^\]】」』》]{2,48})[\]】」』》]/g;
const STRIP_NOISE_TAIL_RE =
  /(?:[\s._\-]+(?:1080p|2160p|720p|480p|4k|2k|8k|hd|fhd|uhd|hdr|x264|x265|h264|h265|hevc|av1|aac|ac3|dts|web-?dl|webrip|bdrip|bluray|blu-ray|dvdrip|remux|chs|cht|eng|jpn|sub|subs|uncensored|censored|中字|中文|无码|有码|高清|超清|蓝光|原画|完整版|未删减|修复版|破解版|国语|粤语|双语))+.*$/gi;

export function normalizeCatalogUrlKey(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    u.hash = '';
    const cleanPath = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.origin.toLowerCase()}${cleanPath}${u.search}`;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export function detectKeywordLanguage(text: string): CatalogKeywordLang {
  const clean = (text || '').trim();
  if (!clean) return 'en';
  const hasKana = KANA_RE.test(clean);
  const hasCjk = CJK_RE.test(clean);
  const latinMatches = clean.match(/[A-Za-z]{2,}/g) || [];
  const latinLen = latinMatches.join('').length;
  const cjkLen = (clean.match(/[\u4e00-\u9fff\u3040-\u30ff]/g) || []).length;

  if (hasKana) return 'ja';
  if (hasCjk && JA_KANJI_RE.test(clean) && latinLen === 0) return 'ja';
  if (hasCjk && latinLen >= 4 && latinLen >= cjkLen * 0.6) return 'mixed';
  if (hasCjk) return 'zh';
  if (latinLen >= 2) return 'en';
  return 'mixed';
}

function cleanBaseTitle(raw: string): string {
  return (raw || '')
    .replace(FILE_EXT_RE, '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNoiseTerm(term: string): boolean {
  const t = term.trim();
  if (!t || t.length < 2) return true;
  if (/^[\d\s\-_.:：/\\]+$/.test(t)) return true;
  if (!/[\p{L}\p{N}]/u.test(t)) return true;
  if (t.length > 60) return true;
  const compact = t.toLowerCase().replace(/[\s\-_]+/g, '');
  if (NOISE_TOKEN_RE.test(t) || NOISE_TOKEN_RE.test(compact)) return true;
  if (COMMON_TECH_TWO_WORD_EN.has(t.toLowerCase())) return true;
  if (/^\d{3,4}x\d{3,4}$/i.test(compact)) return true;
  if (/^(?:19|20)\d{2}$/.test(compact)) return true;
  if (/^\d+(?:\.\d+)?(?:gb|mb|kb|tb)$/i.test(compact)) return true;
  if (/^(?:ep?|vol|part|ch|no)\s*\d+$/i.test(t)) return true;
  return false;
}

function stripTitleTechnicalNoise(title: string): string {
  return title
    .replace(FILE_EXT_RE, '')
    .replace(CODE_FC2_RE, ' ')
    .replace(CODE_DATE_RE, ' ')
    .replace(CODE_ALPHA_NUM_RE, ' ')
    .replace(/[[【][^\]】]{0,28}[\]】]/g, ' ')
    .replace(/\((?:19|20)\d{2}\)/g, ' ')
    .replace(STRIP_NOISE_TAIL_RE, '')
    .replace(/\b(?:s\d{1,2}e\d{1,3}|season\s*\d+|ep?\s*\d{1,3})\b.*$/i, '')
    .replace(/第\s*\d{1,3}\s*[季集话期].*$/i, '')
    .replace(/^[\s\-_|｜:：·、,，.]+|[\s\-_|｜:：·、,，.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function looksLikePersonToken(token: string, inExplicitSlot = false): boolean {
  const clean = token.trim().replace(/^[@#]+/, '');
  if (!clean || isNoiseTerm(clean)) return false;
  if (/\d/.test(clean)) return false;
  if (/[()\[\]{}《》「」【】/\\|｜:：]/.test(clean)) return false;

  // English person name: 2-3 capitalized words (First Last)
  if (/^[A-Z][a-z]{1,18}(?:\s+[A-Z][a-z]{1,18}){1,2}$/.test(clean)) {
    const low = clean.toLowerCase();
    if (COMMON_TECH_TWO_WORD_EN.has(low)) return false;
    return true;
  }

  // Japanese name containing kana (2-10 chars)
  if (KANA_RE.test(clean) && clean.length >= 2 && clean.length <= 10 && !/\s{2,}/.test(clean)) {
    return !/(?:アニメ|ドラマ|テレビ|シリーズ|映画|劇場版|字幕|無料|動画|エロ|無修正|完全版|新作|最新|特集|予告)/.test(
      clean
    );
  }

  // Chinese / Kanji name: 2-4 CJK chars
  if (/^[\u4e00-\u9fff]{2,4}$/.test(clean)) {
    if (inExplicitSlot) return true;
    // Reject obvious verbs / media descriptors
    if (
      /(?:高清|无码|有码|中字|中文|字幕|原画|合集|全集|电影|动画|动漫|剧集|电视|版本|完整|删减|修复|破解|下载|推荐|热门|最新|在线|观看|资源|免费|经典|科幻|悬疑|爱情|恐怖|动作|喜剧|战争|剧情|纪录|日本|美国|中国|韩国|台湾|香港|欧美|国产|精品|精选|独家|预告|花絮|片段|第.*集|第.*话|完结|连载|目录|视频)/.test(
        clean
      )
    ) {
      return false;
    }
    return COMMON_SURNAME_RE.test(clean);
  }

  return false;
}

export interface RawExtractedKeyword {
  term: string;
  category: CatalogKeywordCategory;
  lang: CatalogKeywordLang;
}

/**
 * Extracts and classifies structured keywords from a single video title:
 * code (番号), person (人名), anime (动画), tv (电视剧), movie (电影), keyword (关键词)
 * along with language tagging (`zh` / `en` / `ja` / `mixed`).
 */
export function extractKeywordsFromTitle(rawTitle: string): RawExtractedKeyword[] {
  const base = cleanBaseTitle(rawTitle);
  if (!base || base.length < 2) return [];

  const found: RawExtractedKeyword[] = [];
  const seen = new Set<string>();
  const add = (term: string, category: CatalogKeywordCategory, forceLang?: CatalogKeywordLang) => {
    const clean = term.replace(/\s+/g, ' ').trim();
    if (!clean || isNoiseTerm(clean)) return;
    if (category === 'code' && clean.length < 5) return;
    if (category !== 'code' && clean.length > 42) return;
    const key = `${category}:${clean.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({
      term: clean,
      category,
      lang: forceLang ?? detectKeywordLanguage(clean),
    });
  };

  // 1. Media / AV codes (番号)
  const matchedCodeRanges: string[] = [];
  for (const m of base.matchAll(CODE_FC2_RE)) {
    const code = `FC2-PPV-${m[1]}`;
    add(code, 'code', 'en');
    matchedCodeRanges.push(code);
  }
  for (const m of base.matchAll(CODE_DATE_RE)) {
    const code = `${m[1]}-${m[2]}`;
    add(code, 'code', 'en');
    matchedCodeRanges.push(code);
  }
  for (const m of base.matchAll(CODE_ALPHA_NUM_RE)) {
    const code = `${m[1].toUpperCase()}-${m[2]}`;
    add(code, 'code', 'en');
    matchedCodeRanges.push(code);
  }
  for (const m of base.matchAll(CODE_STD_RE)) {
    const prefix = m[1];
    const num = m[2];
    if (CODE_FALSE_PREFIX_RE.test(prefix)) continue;
    // Skip obvious year-like prefixes or standalone 4-digit years
    if (/^(?:19|20)$/.test(prefix) && num.length === 2) continue;
    // Require either a separator or >= 3 letters for unhyphenated matches to avoid noise
    const rawMatch = m[0];
    const hasSep = /[-_\s]/.test(rawMatch);
    if (!hasSep && (prefix.length < 3 || num.length > 4)) continue;
    // Avoid duplicating inside FC2-PPV-123456
    if (rawMatch.toUpperCase().includes('PPV')) continue;
    const code = `${prefix.toUpperCase()}-${num}`;
    add(code, 'code', 'en');
    matchedCodeRanges.push(code);
  }

  // 2. Explicit person declarations (演员： / 主演： / Starring / feat.)
  for (const m of base.matchAll(EXPLICIT_PERSON_RE)) {
    const rawList = m[1] || '';
    for (const part of rawList.split(/[、,，/&＆·]+/)) {
      const candidate = part
        .replace(/(?:\s+(?:19|20)\d{2}|\s+(?:1080|720|2160|480)p?|\s+(?:4k|hd|fhd|uhd))+$/gi, '')
        .trim();
      if (looksLikePersonToken(candidate, true)) {
        add(candidate, 'person');
      }
    }
  }

  // 3. Delimiter-separated person slots (e.g. "三上悠亜 - SSIS-001", "MIDA-669 Alice", "Tom Cruise - Top Gun")
  const segments = base.split(/\s*(?:[-–—|｜/／]+|\s{2,})\s*/).filter(Boolean);
  for (const seg of segments) {
    const trimmed = seg.trim().replace(/^[[【(（]|[\]】)）]$/g, '').trim();
    if (!trimmed) continue;
    if (looksLikePersonToken(trimmed, false)) {
      add(trimmed, 'person');
      continue;
    }
    // Check sub-tokens separated by spaces/commas for trailing actor names when a code is present
    if (matchedCodeRanges.length > 0) {
      for (const tok of trimmed.split(/[、,，\s]+/)) {
        const cleanTok = tok.trim();
        if (cleanTok.length >= 2 && cleanTok.length <= 10 && looksLikePersonToken(cleanTok, false)) {
          add(cleanTok, 'person');
        }
      }
    }
  }

  // 4. Quoted titles & bracketed tags (《...》 / 「...」 / 【...】 / [...])
  let quotedTitle = '';
  for (const m of base.matchAll(BRACKET_TAG_RE)) {
    const full = m[0];
    const inner = (m[1] || '').trim();
    if (!inner || isNoiseTerm(inner)) continue;

    // People inside brackets
    if (looksLikePersonToken(inner, false) && inner.length <= 16) {
      add(inner, 'person');
      continue;
    }

    if (full.startsWith('《') || full.startsWith('「') || full.startsWith('『')) {
      quotedTitle = quotedTitle || inner;
      continue;
    }

    // Meaningful short tags in 【...】 / [...]
    if (
      inner.length >= 2 &&
      inner.length <= 12 &&
      !/(?:1080p?|720p?|2160p?|480p?|4k|2k|8k|x26[45]|h\.?26[45]|hevc|aac|ac3|dts|web-?dl|webrip|bdrip|bluray|blu-ray)/i.test(
        inner
      )
    ) {
      if (ANIME_HINT_RE.test(inner)) {
        add(inner, 'anime');
      } else if (TV_HINT_RE.test(inner)) {
        add(inner, 'tv');
      } else if (!/^\d+$/.test(inner)) {
        add(inner, 'keyword');
      }
    }
  }

  // 5. Primary title classification: anime / tv / movie
  const isAnime = ANIME_HINT_RE.test(base);
  const isTv = TV_HINT_RE.test(base);
  const hasYear = MOVIE_YEAR_RE.test(base);
  const cleanedCore = stripTitleTechnicalNoise(quotedTitle || base);

  // If the core still equals an extracted code or person alone, skip re-adding as movie
  const alreadyCodeOrPerson =
    cleanedCore &&
    found.some(
      (k) =>
        (k.category === 'code' || k.category === 'person') &&
        k.term.toLowerCase() === cleanedCore.toLowerCase()
    );

  if (cleanedCore && cleanedCore.length >= 2 && cleanedCore.length <= 42 && !alreadyCodeOrPerson) {
    // Strip leading/trailing person name when separated by space & there is a clear second part
    let titleCandidate = cleanedCore;
    if (matchedCodeRanges.length === 0) {
      const dashParts = titleCandidate.split(/\s+-\s+/).filter(Boolean);
      if (dashParts.length >= 2) {
        const firstIsPerson = looksLikePersonToken(dashParts[0], false);
        titleCandidate = firstIsPerson
          ? dashParts.slice(1).join(' - ').trim()
          : dashParts[0].trim();
      }
    }

    if (
      titleCandidate &&
      titleCandidate.length >= 2 &&
      titleCandidate.length <= 42 &&
      !isNoiseTerm(titleCandidate)
    ) {
      if (isAnime) {
        add(titleCandidate, 'anime');
      } else if (isTv) {
        add(titleCandidate, 'tv');
      } else if (hasYear || quotedTitle || matchedCodeRanges.length === 0) {
        add(titleCandidate, 'movie');
      } else {
        // Skip redundant combined strings like "SSIS-999 三上悠亜" when code/person were already extracted
        let remainder = titleCandidate;
        for (const k of found) {
          if (k.category === 'code' || k.category === 'person') {
            remainder = remainder.replace(new RegExp(k.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), ' ');
          }
        }
        remainder = remainder.replace(/[\s\-_|｜:：·、,，.]+/g, '').trim();
        if (remainder.length >= 2 && !isNoiseTerm(remainder)) {
          add(titleCandidate, 'keyword');
        }
      }
    }
  }

  return found;
}

export function mergeCatalogKeywords(
  existing: SavedCatalogKeyword[],
  incoming: SavedCatalogKeyword[],
  maxTotal = 400
): SavedCatalogKeyword[] {
  const map = new Map<string, SavedCatalogKeyword>();
  for (const item of existing) {
    if (!item || !item.term?.trim()) continue;
    const key = `${item.sourceUrl}::${item.category}::${item.term.toLowerCase()}`;
    map.set(key, item);
  }
  for (const item of incoming) {
    if (!item || !item.term?.trim()) continue;
    const key = `${item.sourceUrl}::${item.category}::${item.term.toLowerCase()}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, item);
    } else {
      map.set(key, {
        ...prev,
        count: Math.max(prev.count, item.count),
        addedAt: prev.addedAt || item.addedAt,
      });
    }
  }
  const priority: Record<CatalogKeywordCategory, number> = {
    code: 5,
    person: 4,
    anime: 3,
    tv: 3,
    movie: 2,
    keyword: 1,
  };
  return Array.from(map.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (priority[b.category] !== priority[a.category]) {
        return priority[b.category] - priority[a.category];
      }
      return (Date.parse(b.addedAt) || 0) - (Date.parse(a.addedAt) || 0);
    })
    .slice(0, maxTotal);
}

/**
 * Synchronous helper for unit tests / small lists: extracts and deduplicates keywords
 * from a batch of titles bound to `sourceUrl`.
 */
export function extractCatalogKeywordsFromTitles(
  titles: string[],
  sourceUrl: string,
  options?: { nowIso?: string; maxKeywords?: number }
): SavedCatalogKeyword[] {
  const normUrl = normalizeCatalogUrlKey(sourceUrl);
  const nowIso = options?.nowIso || new Date().toISOString();
  const maxKeywords = options?.maxKeywords ?? 320;
  const counts = new Map<string, SavedCatalogKeyword>();

  for (const rawTitle of titles) {
    const items = extractKeywordsFromTitle(rawTitle);
    for (const kw of items) {
      const key = `${kw.category}::${kw.term.toLowerCase()}`;
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, {
          term: kw.term,
          category: kw.category,
          lang: kw.lang,
          sourceUrl: normUrl,
          count: 1,
          addedAt: nowIso,
        });
      }
    }
  }

  return mergeCatalogKeywords([], Array.from(counts.values()), maxKeywords);
}

export interface StreamingKeywordProgress {
  processed: number;
  total: number;
  isExtracting: boolean;
}

/**
 * Incrementally extracts and classifies keywords from potentially hundreds of video titles
 * in non-blocking slices so scrolling and UI interaction remain silky-smooth.
 * Calls `onBatch` progressively after each chunk.
 */
export async function extractCatalogKeywordsStreaming(
  titles: string[],
  sourceUrl: string,
  options: {
    batchSize?: number;
    signal?: AbortSignal;
    maxKeywords?: number;
    onBatch: (keywords: SavedCatalogKeyword[], progress: StreamingKeywordProgress) => void;
  }
): Promise<SavedCatalogKeyword[]> {
  const normUrl = normalizeCatalogUrlKey(sourceUrl);
  const batchSize = Math.max(8, Math.min(48, options.batchSize ?? 20));
  const maxKeywords = options.maxKeywords ?? 320;
  const total = titles.length;
  const nowIso = new Date().toISOString();
  const map = new Map<string, SavedCatalogKeyword>();

  if (total === 0) {
    options.onBatch([], { processed: 0, total: 0, isExtracting: false });
    return [];
  }

  for (let start = 0; start < total; start += batchSize) {
    if (options.signal?.aborted) break;
    const end = Math.min(total, start + batchSize);
    for (let i = start; i < end; i++) {
      const extracted = extractKeywordsFromTitle(titles[i] || '');
      for (const kw of extracted) {
        const key = `${kw.category}::${kw.term.toLowerCase()}`;
        const prev = map.get(key);
        if (prev) {
          prev.count += 1;
        } else {
          map.set(key, {
            term: kw.term,
            category: kw.category,
            lang: kw.lang,
            sourceUrl: normUrl,
            count: 1,
            addedAt: nowIso,
          });
        }
      }
    }

    const isDone = end >= total;
    const snapshot = mergeCatalogKeywords([], Array.from(map.values()), maxKeywords);
    options.onBatch(snapshot, {
      processed: end,
      total,
      isExtracting: !isDone,
    });

    if (!isDone && !options.signal?.aborted) {
      // Yield to browser main thread so rapid flick-scrolling never stalls
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  return mergeCatalogKeywords([], Array.from(map.values()), maxKeywords);
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export function pickCatalogKeywordBatch(
  keywords: SavedCatalogKeyword[],
  opts?: {
    category?: 'all' | CatalogKeywordCategory;
    lang?: 'all' | CatalogKeywordLang;
    count?: number;
    batchIndex?: number;
    seedKey?: string;
  }
): {
  items: SavedCatalogKeyword[];
  totalFiltered: number;
  hasMore: boolean;
} {
  const cat = opts?.category || 'all';
  const lang = opts?.lang || 'all';
  const count = Math.max(4, Math.min(20, opts?.count ?? 8));

  const filtered = keywords.filter((k) => {
    if (cat !== 'all' && k.category !== cat) return false;
    if (lang !== 'all' && k.lang !== lang) return false;
    return true;
  });

  if (filtered.length === 0) {
    return { items: [], totalFiltered: 0, hasMore: false };
  }

  const ordered = seededShuffle(filtered, hashSeed(opts?.seedKey || `${cat}:${lang}:${filtered.length}`));
  if (ordered.length <= count) {
    return { items: ordered, totalFiltered: filtered.length, hasMore: false };
  }

  const batchIndex = Math.max(0, opts?.batchIndex ?? 0);
  const start = (batchIndex * count) % ordered.length;
  const out: SavedCatalogKeyword[] = [];
  for (let i = 0; i < count; i++) {
    out.push(ordered[(start + i) % ordered.length]);
  }
  return {
    items: out,
    totalFiltered: filtered.length,
    hasMore: ordered.length > count,
  };
}

export function countKeywordsByCategory(
  keywords: SavedCatalogKeyword[]
): Record<'all' | CatalogKeywordCategory, number> {
  const out: Record<'all' | CatalogKeywordCategory, number> = {
    all: keywords.length,
    code: 0,
    person: 0,
    movie: 0,
    tv: 0,
    anime: 0,
    keyword: 0,
  };
  for (const k of keywords) {
    out[k.category] = (out[k.category] || 0) + 1;
  }
  return out;
}

export function countKeywordsByLang(
  keywords: SavedCatalogKeyword[]
): Record<'all' | CatalogKeywordLang, number> {
  const out: Record<'all' | CatalogKeywordLang, number> = {
    all: keywords.length,
    zh: 0,
    en: 0,
    ja: 0,
    mixed: 0,
  };
  for (const k of keywords) {
    out[k.lang] = (out[k.lang] || 0) + 1;
  }
  return out;
}
