export type SubtitleFontSource = 'system' | 'online' | 'custom';

export interface SubtitleFontOption {
  id: string;
  name: string;
  subtitle: string;
  cssFamily: string;
  source: SubtitleFontSource;
  langHint?: 'zh' | 'ja' | 'both';
  cssUrl?: string;
  sampleText?: string;
  sizeNote?: string;
  license?: string;
}

export interface CustomImportedFontRecord {
  id: string;
  name: string;
  fileName: string;
  cssFamily: string;
  mimeType: string;
  sizeBytes: number;
  importedAt: number;
}

const FONT_DB_NAME = 'sf_subtitle_fonts_db_v1';
const FONT_STORE_CUSTOM = 'custom_fonts';
const FONT_STORE_ONLINE_CSS = 'online_css';
const DOWNLOADED_ONLINE_KEY = 'sf_subtitle_online_fonts_v1';
const MAX_CUSTOM_FONT_BYTES = 15 * 1024 * 1024; // 15MB safety cap to prevent WebView OOM

export const SYSTEM_SUBTITLE_FONTS: SubtitleFontOption[] = [
  {
    id: 'system_sans',
    name: '系统黑体',
    subtitle: '零占用 · 清晰百搭',
    cssFamily: '"PingFang SC", "Hiragino Sans", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif',
    source: 'system',
    langHint: 'both',
    sizeNote: '内置',
  },
  {
    id: 'system_serif',
    name: '系统宋体',
    subtitle: '零占用 · 胶片文艺',
    cssFamily: '"Songti SC", "Hiragino Mincho ProN", "Noto Serif SC", "STSong", Georgia, serif',
    source: 'system',
    langHint: 'both',
    sizeNote: '内置',
  },
  {
    id: 'system_round',
    name: '系统圆体',
    subtitle: '零占用 · 柔和亲切',
    cssFamily: '"Hiragino Maru Gothic ProN", "Yuanti SC", "YouYuan", ui-rounded, system-ui, sans-serif',
    source: 'system',
    langHint: 'both',
    sizeNote: '内置',
  },
  {
    id: 'cinema_mono',
    name: '胶片等宽',
    subtitle: '零占用 · 纪实打字机',
    cssFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    source: 'system',
    langHint: 'both',
    sizeNote: '内置',
  },
];

/**
 * Curated free open-source online fonts (OFL-1.1 / Apache-2.0).
 * Loaded via unicode-range woff2 subsets so mobile devices download only needed glyphs
 * with zero lag and zero thermal spike.
 */
export const ONLINE_FREE_FONT_LIBRARY: SubtitleFontOption[] = [
  {
    id: 'lxgw_wenkai',
    name: '霞鹜文楷',
    subtitle: '温润楷体 · 久看不累',
    cssFamily: '"LXGW WenKai", "Kaiti SC", "PingFang SC", sans-serif',
    source: 'online',
    langHint: 'both',
    cssUrl: 'https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/style.css',
    sampleText: '霞鹜文楷字幕预览',
    sizeNote: '按需分片',
    license: 'OFL-1.1',
  },
  {
    id: 'noto_sans_sc',
    name: '思源黑体',
    subtitle: '高清无衬线 · 电影通配',
    cssFamily: '"Noto Sans SC", "PingFang SC", sans-serif',
    source: 'online',
    langHint: 'both',
    cssUrl: 'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;600;700&display=swap',
    sampleText: '思源黑体字幕预览',
    sizeNote: '按需分片',
    license: 'OFL-1.1',
  },
  {
    id: 'noto_serif_sc',
    name: '思源宋体',
    subtitle: '经典衬线 · 剧情质感',
    cssFamily: '"Noto Serif SC", "Songti SC", serif',
    source: 'online',
    langHint: 'both',
    cssUrl: 'https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@500;600;700&display=swap',
    sampleText: '思源宋体字幕预览',
    sizeNote: '按需分片',
    license: 'OFL-1.1',
  },
  {
    id: 'zen_maru_gothic',
    name: '禅丸圆体',
    subtitle: '日系番剧 · 圆润柔和',
    cssFamily: '"Zen Maru Gothic", "Hiragino Maru Gothic ProN", sans-serif',
    source: 'online',
    langHint: 'ja',
    cssUrl: 'https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@500;700&display=swap',
    sampleText: 'いい天気ですね 字幕',
    sizeNote: '按需分片',
    license: 'OFL-1.1',
  },
  {
    id: 'm_plus_rounded',
    name: 'M+ 圆黑',
    subtitle: '现代动漫 · 明快清晰',
    cssFamily: '"M PLUS Rounded 1c", "PingFang SC", sans-serif',
    source: 'online',
    langHint: 'ja',
    cssUrl: 'https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@500;700&display=swap',
    sampleText: 'アニメーション字幕',
    sizeNote: '按需分片',
    license: 'OFL-1.1',
  },
  {
    id: 'kiwi_maru',
    name: '奇异果圆明',
    subtitle: '手帐圆明 · 日影温柔',
    cssFamily: '"Kiwi Maru", "Songti SC", serif',
    source: 'online',
    langHint: 'ja',
    cssUrl: 'https://fonts.googleapis.com/css2?family=Kiwi+Maru:wght@400;500&display=swap',
    sampleText: '散歩に行きましょう',
    sizeNote: '按需分片',
    license: 'OFL-1.1',
  },
  {
    id: 'shippori_mincho',
    name: 'しっぽり明朝',
    subtitle: '日本剧场 · 古典明朝',
    cssFamily: '"Shippori Mincho", "Hiragino Mincho ProN", serif',
    source: 'online',
    langHint: 'ja',
    cssUrl: 'https://fonts.googleapis.com/css2?family=Shippori+Mincho:wght@500;700&display=swap',
    sampleText: '静かな夜の物語',
    sizeNote: '按需分片',
    license: 'OFL-1.1',
  },
  {
    id: 'ma_shan_zheng',
    name: '马善政楷书',
    subtitle: '手写毛笔 · 古风纪实',
    cssFamily: '"Ma Shan Zheng", "Kaiti SC", serif',
    source: 'online',
    langHint: 'zh',
    cssUrl: 'https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&display=swap',
    sampleText: '山川风月字幕预览',
    sizeNote: '按需分片',
    license: 'OFL-1.1',
  },
  {
    id: 'zcool_kuaile',
    name: '站酷快乐体',
    subtitle: '活泼趣味 · 综艺弹幕',
    cssFamily: '"ZCOOL KuaiLe", "PingFang SC", sans-serif',
    source: 'online',
    langHint: 'zh',
    cssUrl: 'https://fonts.googleapis.com/css2?family=ZCOOL+KuaiLe&display=swap',
    sampleText: '轻松愉快字幕预览',
    sizeNote: '按需分片',
    license: 'OFL-1.1',
  },
];

const loadedFontFaceMap = new Map<string, FontFace>();
const injectedOnlineIds = new Set<string>();

function openFontDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(FONT_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FONT_STORE_CUSTOM)) {
          db.createObjectStore(FONT_STORE_CUSTOM, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(FONT_STORE_ONLINE_CSS)) {
          db.createObjectStore(FONT_STORE_ONLINE_CSS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readDownloadedOnlineIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(DOWNLOADED_ONLINE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeDownloadedOnlineIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(DOWNLOADED_ONLINE_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore storage errors
  }
}

export function getDownloadedOnlineFontIds(): string[] {
  return Array.from(readDownloadedOnlineIds());
}

function injectStyleTag(id: string, cssText: string): void {
  if (typeof document === 'undefined') return;
  const tagId = `sf-online-font-css-${id}`;
  let el = document.getElementById(tagId) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = tagId;
    document.head.appendChild(el);
  }
  el.textContent = cssText;
  injectedOnlineIds.add(id);
}

function injectLinkTag(id: string, href: string): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  const tagId = `sf-online-font-link-${id}`;
  const existing = document.getElementById(tagId) as HTMLLinkElement | null;
  if (existing) {
    injectedOnlineIds.add(id);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.id = tagId;
    link.rel = 'stylesheet';
    link.href = href;
    const timer = window.setTimeout(() => {
      reject(new Error('字体下载超时，请稍后重试'));
    }, 12_000);
    link.onload = () => {
      window.clearTimeout(timer);
      injectedOnlineIds.add(id);
      resolve();
    };
    link.onerror = () => {
      window.clearTimeout(timer);
      link.remove();
      reject(new Error('无法连接到字体源，请检查网络或代理设置'));
    };
    document.head.appendChild(link);
  });
}

function extractPrimaryFamilyName(cssFamily: string): string {
  const first = cssFamily.split(',')[0] || '';
  return first.replace(/["']/g, '').trim();
}

async function warmupFontFaces(font: SubtitleFontOption): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const family = extractPrimaryFamilyName(font.cssFamily);
  if (!family) return;
  const sample = font.sampleText || '字幕预览日本語';
  try {
    await Promise.race([
      document.fonts.load(`600 16px "${family}"`, sample),
      new Promise<void>((r) => window.setTimeout(r, 4000)),
    ]);
  } catch {
    // non-fatal; browser falls back gracefully
  }
}

/**
 * Downloads a free online font stylesheet, caches its CSS inside IndexedDB for instant offline reuse,
 * injects it into <head>, and pre-warms the sample characters.
 */
export async function downloadAndActivateOnlineFont(fontId: string): Promise<SubtitleFontOption> {
  const font = ONLINE_FREE_FONT_LIBRARY.find((f) => f.id === fontId);
  if (!font || !font.cssUrl) {
    throw new Error('未找到该在线字体');
  }

  let cachedCss = '';
  const db = await openFontDb();
  if (db) {
    cachedCss = await new Promise<string>((resolve) => {
      try {
        const tx = db.transaction(FONT_STORE_ONLINE_CSS, 'readonly');
        const req = tx.objectStore(FONT_STORE_ONLINE_CSS).get(fontId);
        req.onsuccess = () => resolve(typeof req.result?.cssText === 'string' ? req.result.cssText : '');
        req.onerror = () => resolve('');
      } catch {
        resolve('');
      }
    });
  }

  if (cachedCss) {
    injectStyleTag(fontId, cachedCss);
  } else {
    let fetched = false;
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 10_000);
      try {
        const resp = await fetch(font.cssUrl, { signal: ctrl.signal });
        if (resp.ok) {
          const cssText = await resp.text();
          if (cssText.includes('@font-face')) {
            // Rewrite relative url() in jsDelivr CSS to absolute URLs so <style> injection resolves woff2 properly
            const baseUrl = font.cssUrl.replace(/[^/]*$/, '');
            const normalizedCss = cssText.replace(
              /url\(\s*['"]?(?!data:|https?:|\/\/)([^'")]+)['"]?\s*\)/g,
              (_m, rel: string) => {
                try {
                  return `url("${new URL(rel, baseUrl).href}")`;
                } catch {
                  return `url("${baseUrl}${rel}")`;
                }
              }
            );
            injectStyleTag(fontId, normalizedCss);
            if (db) {
              await new Promise<void>((resolve) => {
                try {
                  const tx = db.transaction(FONT_STORE_ONLINE_CSS, 'readwrite');
                  tx.objectStore(FONT_STORE_ONLINE_CSS).put({
                    id: fontId,
                    cssText: normalizedCss,
                    savedAt: Date.now(),
                  });
                  tx.oncomplete = () => resolve();
                  tx.onerror = () => resolve();
                } catch {
                  resolve();
                }
              });
            }
            fetched = true;
          }
        }
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      // Fallback to direct <link> below
    }
    if (!fetched) {
      await injectLinkTag(fontId, font.cssUrl);
    }
  }

  const downloaded = readDownloadedOnlineIds();
  downloaded.add(fontId);
  writeDownloadedOnlineIds(downloaded);
  await warmupFontFaces(font);
  return font;
}

export async function removeDownloadedOnlineFont(fontId: string): Promise<void> {
  const downloaded = readDownloadedOnlineIds();
  downloaded.delete(fontId);
  writeDownloadedOnlineIds(downloaded);
  injectedOnlineIds.delete(fontId);
  if (typeof document !== 'undefined') {
    document.getElementById(`sf-online-font-css-${fontId}`)?.remove();
    document.getElementById(`sf-online-font-link-${fontId}`)?.remove();
  }
  const db = await openFontDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(FONT_STORE_ONLINE_CSS, 'readwrite');
        tx.objectStore(FONT_STORE_ONLINE_CSS).delete(fontId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

interface StoredCustomFontEntry extends CustomImportedFontRecord {
  buffer: ArrayBuffer;
}

async function registerCustomFontFace(rec: CustomImportedFontRecord, buffer: ArrayBuffer): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return;
  const existing = loadedFontFaceMap.get(rec.id);
  if (existing) {
    try {
      document.fonts.delete(existing);
    } catch {
      // ignore
    }
    loadedFontFaceMap.delete(rec.id);
  }
  const familyName = extractPrimaryFamilyName(rec.cssFamily);
  const face = new FontFace(familyName, buffer.slice(0));
  const loaded = await face.load();
  document.fonts.add(loaded);
  loadedFontFaceMap.set(rec.id, loaded);
}

export async function listCustomImportedFonts(): Promise<CustomImportedFontRecord[]> {
  const db = await openFontDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(FONT_STORE_CUSTOM, 'readonly');
      const req = tx.objectStore(FONT_STORE_CUSTOM).getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as StoredCustomFontEntry[]) : [];
        resolve(
          rows
            .map(({ id, name, fileName, cssFamily, mimeType, sizeBytes, importedAt }) => ({
              id,
              name,
              fileName,
              cssFamily,
              mimeType,
              sizeBytes,
              importedAt,
            }))
            .sort((a, b) => b.importedAt - a.importedAt)
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function ensureFontLoadedById(
  fontId: string,
  customFonts?: CustomImportedFontRecord[]
): Promise<void> {
  if (!fontId || SYSTEM_SUBTITLE_FONTS.some((f) => f.id === fontId)) return;
  const online = ONLINE_FREE_FONT_LIBRARY.find((f) => f.id === fontId);
  if (online) {
    if (!injectedOnlineIds.has(fontId)) {
      await downloadAndActivateOnlineFont(fontId).catch(() => {});
    }
    return;
  }
  if (fontId.startsWith('custom_')) {
    if (loadedFontFaceMap.has(fontId)) return;
    const db = await openFontDb();
    if (!db) return;
    const entry = await new Promise<StoredCustomFontEntry | null>((resolve) => {
      try {
        const tx = db.transaction(FONT_STORE_CUSTOM, 'readonly');
        const req = tx.objectStore(FONT_STORE_CUSTOM).get(fontId);
        req.onsuccess = () => resolve((req.result as StoredCustomFontEntry) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (entry?.buffer) {
      await registerCustomFontFace(entry, entry.buffer).catch(() => {});
    } else if (customFonts?.some((c) => c.id === fontId)) {
      // entry missing from IDB
    }
  }
}

export async function importCustomFontFile(file: File): Promise<CustomImportedFontRecord> {
  if (!file) throw new Error('请选择字体文件');
  const lower = file.name.toLowerCase();
  if (!/\.(ttf|otf|woff2?)$/i.test(lower)) {
    throw new Error('仅支持 .ttf / .otf / .woff / .woff2 字体文件');
  }
  if (file.size === 0 || file.size > MAX_CUSTOM_FONT_BYTES) {
    throw new Error('字体文件大小需在 15MB 以内');
  }
  const buffer = await file.arrayBuffer();
  const baseName = file.name.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[_-]+/g, ' ').trim();
  const displayName = (baseName || '自定义字体').slice(0, 28);
  const id = `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const familyToken = `SFCustom_${id}`;
  const rec: CustomImportedFontRecord = {
    id,
    name: displayName,
    fileName: file.name,
    cssFamily: `"${familyToken}", "PingFang SC", sans-serif`,
    mimeType: file.type || 'font/ttf',
    sizeBytes: file.size,
    importedAt: Date.now(),
  };

  // Validate font parses cleanly before persisting
  await registerCustomFontFace(rec, buffer);

  const db = await openFontDb();
  if (db) {
    await new Promise<void>((resolve, reject) => {
      try {
        const tx = db.transaction(FONT_STORE_CUSTOM, 'readwrite');
        const entry: StoredCustomFontEntry = { ...rec, buffer };
        tx.objectStore(FONT_STORE_CUSTOM).put(entry);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(new Error('浏览器存储空间不足，字体仅在本次会话生效'));
      } catch {
        resolve();
      }
    });
  }
  return rec;
}

export async function deleteCustomImportedFont(fontId: string): Promise<void> {
  const existing = loadedFontFaceMap.get(fontId);
  if (existing && typeof document !== 'undefined') {
    try {
      document.fonts.delete(existing);
    } catch {
      // ignore
    }
    loadedFontFaceMap.delete(fontId);
  }
  const db = await openFontDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(FONT_STORE_CUSTOM, 'readwrite');
        tx.objectStore(FONT_STORE_CUSTOM).delete(fontId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export function resolveFontFamilyCss(
  fontFamilyId: string,
  customFonts: CustomImportedFontRecord[] = []
): string {
  const sys = SYSTEM_SUBTITLE_FONTS.find((f) => f.id === fontFamilyId);
  if (sys) return sys.cssFamily;
  const online = ONLINE_FREE_FONT_LIBRARY.find((f) => f.id === fontFamilyId);
  if (online) return online.cssFamily;
  const custom = customFonts.find((f) => f.id === fontFamilyId);
  if (custom) return custom.cssFamily;
  return SYSTEM_SUBTITLE_FONTS[0].cssFamily;
}

export function resolveFontDisplayName(
  fontFamilyId: string,
  customFonts: CustomImportedFontRecord[] = []
): string {
  const sys = SYSTEM_SUBTITLE_FONTS.find((f) => f.id === fontFamilyId);
  if (sys) return sys.name;
  const online = ONLINE_FREE_FONT_LIBRARY.find((f) => f.id === fontFamilyId);
  if (online) return online.name;
  const custom = customFonts.find((f) => f.id === fontFamilyId);
  if (custom) return custom.name;
  return SYSTEM_SUBTITLE_FONTS[0].name;
}
