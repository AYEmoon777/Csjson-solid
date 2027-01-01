import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Folder,
  LayoutGrid,
  List,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { SmartPosterImage } from './SmartPosterImage';
import { CatalogKeywordManager } from './CatalogKeywordManager';
import {
  paginateCatalogItems,
  type CatalogBreadcrumb,
  type CatalogVideoItem,
  type MultiVideoCatalogMeta,
} from '../lib/multiVideoCatalog';
import type {
  CatalogKeywordCategory,
  CatalogKeywordLang,
  SavedCatalogKeyword,
} from '../types/cloudstream';
import {
  KEYWORD_CATEGORY_LABELS,
  KEYWORD_CATEGORY_STYLES,
  KEYWORD_LANG_LABELS,
  countKeywordsByCategory,
  countKeywordsByLang,
  pickCatalogKeywordBatch,
  type StreamingKeywordProgress,
} from '../lib/catalogKeywords';

export type CatalogViewMode = 'grid' | 'list';

const VIEW_MODE_STORAGE_KEY = 'sf_multi_video_catalog_view_mode';
const PAGE_SIZE_STORAGE_KEY = 'sf_multi_video_catalog_page_size';
const PAGE_SIZE_OPTIONS = [12, 20, 36] as const;

function readInitialViewMode(): CatalogViewMode {
  try {
    const raw = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (raw === 'list' || raw === 'grid') return raw;
  } catch {
    // ignore
  }
  return 'grid';
}

function readInitialPageSize(): number {
  try {
    const raw = Number(window.localStorage.getItem(PAGE_SIZE_STORAGE_KEY));
    if (PAGE_SIZE_OPTIONS.includes(raw as (typeof PAGE_SIZE_OPTIONS)[number])) {
      return raw;
    }
  } catch {
    // ignore
  }
  return 20;
}

const SOURCE_LABEL_MAP: Record<NonNullable<MultiVideoCatalogMeta['sourceKind']>, string> = {
  'pikpak-api': '目录直拉',
  'quark-api': '夸克直拉',
  'nuxt-data': 'SSR 数据',
  'next-data': 'Next 数据',
  'json-ld': '结构化列表',
  'embedded-json': '内嵌数据',
  'spa-dom': '页面钩子',
  'html-cards': '网页封面',
};

interface CatalogPreloadItemProps {
  item: CatalogVideoItem;
  index: number;
  viewMode: CatalogViewMode;
  isSelected: boolean;
  siteUrl?: string;
  useProxy?: boolean;
  eager: boolean;
  onSelect: (item: CatalogVideoItem) => void;
  onUrlResolved?: (detailUrl: string, workingUrl: string) => void;
  resolvedPoster?: string;
}

/**
 * Individual row/card with IntersectionObserver-driven ahead-of-scroll preloading:
 * - Stays lightweight before entering the preload band (~720px ahead of viewport = 3–5 rows).
 * - Immediately activates text + SmartPosterImage once entering the preload zone so fast
 *   flick-scrolling shows covers and titles seamlessly.
 */
function CatalogPreloadItem({
  item,
  index,
  viewMode,
  isSelected,
  siteUrl,
  useProxy,
  eager,
  onSelect,
  onUrlResolved,
  resolvedPoster,
}: CatalogPreloadItemProps) {
  const hostRef = useRef<HTMLButtonElement | null>(null);
  const [activated, setActivated] = useState(eager);

  useEffect(() => {
    if (eager || activated) return;
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setActivated(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setActivated(true);
          observer.disconnect();
        }
      },
      {
        root: null,
        rootMargin: '720px 0px 720px 0px',
        threshold: 0.01,
      }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [eager, activated]);

  const effectivePoster = resolvedPoster || item.posterUrl || '';
  const fallbacks = useMemo(
    () =>
      [item.posterUrl, ...(item.posterFallbacks || [])].filter(
        (u): u is string => Boolean(u && u !== effectivePoster)
      ),
    [effectivePoster, item.posterUrl, item.posterFallbacks]
  );

  if (viewMode === 'list') {
    return (
      <button
        ref={hostRef}
        type="button"
        data-testid={`catalog-item-${index}`}
        data-catalog-selected={isSelected ? 'true' : 'false'}
        onClick={() => onSelect(item)}
        className={`group flex w-full min-w-0 items-center gap-2.5 rounded-lg border-[1.5px] px-2 py-1.5 text-left transition-[border-color,box-shadow,background-color] ${
          isSelected
            ? 'border-blue-600 bg-blue-50/40 ring-2 ring-blue-500/20'
            : item.isFolder
              ? 'border-amber-200/80 bg-amber-50/35 hover:border-amber-400'
              : 'border-slate-200 bg-white hover:border-blue-300'
        }`}
      >
        <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded bg-slate-100 border border-slate-200/80">
          {!activated ? (
            <div className="h-full w-full animate-pulse bg-slate-200/70" />
          ) : effectivePoster ? (
            <SmartPosterImage
              src={effectivePoster}
              fallbackSrcs={fallbacks}
              detailUrl={!item.isFolder ? item.detailUrl : undefined}
              alt={item.title}
              siteUrl={siteUrl}
              useProxy={useProxy}
              showLabel={false}
              className="h-full w-full object-cover"
              fallbackClassName="flex h-full w-full items-center justify-center bg-slate-100 text-slate-400"
              onUrlResolved={(working) => onUrlResolved?.(item.detailUrl, working)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-400">
              {item.isFolder ? (
                <Folder className="h-4 w-4 text-amber-500" />
              ) : (
                <Play className="h-4 w-4 text-slate-400" />
              )}
            </div>
          )}
          {item.durationLabel && (
            <span className="pointer-events-none absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 py-px font-mono text-[9px] font-semibold leading-tight text-white tabular-nums">
              {item.durationLabel}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          {activated ? (
            <>
              <div className="line-clamp-2 text-[12px] font-medium leading-snug text-slate-900 break-words">
                {item.title}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                <span
                  className={`rounded px-1.5 py-px font-medium ${
                    item.isFolder
                      ? 'bg-amber-100/90 text-amber-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {item.isFolder ? '文件夹' : item.badge || '视频'}
                </span>
                {item.sizeLabel && !item.badge?.includes(item.sizeLabel) && (
                  <span className="font-mono text-slate-500">{item.sizeLabel}</span>
                )}
                {item.folderLabel && !item.isFolder && (
                  <span className="truncate max-w-[140px] rounded bg-sky-50 border border-sky-200/70 px-1 py-px text-sky-700">
                    {item.folderLabel}
                  </span>
                )}
                {item.streamUrl && (
                  <span className="rounded bg-emerald-50 border border-emerald-200/70 px-1 py-px text-emerald-700 font-medium">
                    含直链
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-1.5 py-0.5">
              <div className="h-3 w-4/5 rounded bg-slate-200/80 animate-pulse" />
              <div className="h-2.5 w-1/3 rounded bg-slate-100 animate-pulse" />
            </div>
          )}
        </div>

        <div className="shrink-0 text-slate-300 group-hover:text-blue-600 transition-colors">
          {item.isFolder ? (
            <ChevronRight className="h-4 w-4 text-amber-500" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
        </div>
      </button>
    );
  }

  // Cover-grid mode
  return (
    <button
      ref={hostRef}
      type="button"
      data-testid={`catalog-item-${index}`}
      data-catalog-selected={isSelected ? 'true' : 'false'}
      onClick={() => onSelect(item)}
      className={`group flex h-full min-w-0 flex-col overflow-hidden rounded-lg border-[1.5px] bg-white text-left transition-[border-color,box-shadow] ${
        isSelected
          ? 'border-blue-600 ring-2 ring-blue-500/25'
          : item.isFolder
            ? 'border-amber-200/90 hover:border-amber-400'
            : 'border-slate-200/90 hover:border-blue-300'
      }`}
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
        {!activated ? (
          <div className="h-full w-full animate-pulse bg-slate-200/70" />
        ) : effectivePoster ? (
          <SmartPosterImage
            src={effectivePoster}
            fallbackSrcs={fallbacks}
            detailUrl={!item.isFolder ? item.detailUrl : undefined}
            alt={item.title}
            siteUrl={siteUrl}
            useProxy={useProxy}
            showLabel={false}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            fallbackClassName="flex h-full w-full items-center justify-center bg-slate-100 text-slate-400"
            onUrlResolved={(working) => onUrlResolved?.(item.detailUrl, working)}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400">
            {item.isFolder ? (
              <Folder className="h-6 w-6 text-amber-500" />
            ) : (
              <Play className="h-5 w-5 text-slate-400" />
            )}
            <span className="text-[9.5px] text-slate-400">
              {item.isFolder ? '文件夹' : '点击载入'}
            </span>
          </div>
        )}

        <span
          className={`pointer-events-none absolute top-1 left-1 rounded px-1.5 py-0.5 text-[9.5px] font-semibold leading-tight backdrop-blur-[2px] ${
            item.isFolder
              ? 'bg-amber-600/90 text-white'
              : item.streamUrl
                ? 'bg-emerald-600/90 text-white'
                : item.resolutionLabel
                  ? 'bg-indigo-600/90 text-white'
                  : 'bg-slate-900/70 text-white'
          }`}
        >
          {item.isFolder
            ? item.includeItems
              ? `目录·${item.includeItems}`
              : '目录'
            : item.streamUrl
              ? '直链'
              : item.resolutionLabel || `#${index + 1}`}
        </span>

        {item.durationLabel && (
          <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold leading-tight text-white tabular-nums backdrop-blur-[2px]">
            {item.durationLabel}
          </span>
        )}
      </div>

      <div className="flex flex-1 min-w-0 flex-col gap-1 p-2">
        {activated ? (
          <>
            <div className="line-clamp-2 min-h-[2.05rem] text-[11px] font-medium leading-[1.35] text-slate-900 break-words">
              {item.title}
            </div>
            {(item.badge || item.sizeLabel || item.folderLabel) && (
              <div className="mt-auto flex items-center justify-between gap-1 text-[9.5px] text-slate-500">
                <span className="truncate">
                  {item.folderLabel && !item.isFolder
                    ? `${item.folderLabel}${item.sizeLabel ? ` · ${item.sizeLabel}` : ''}`
                    : item.badge || item.sizeLabel}
                </span>
                {isSelected && (
                  <span className="shrink-0 font-semibold text-blue-700">已选</span>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-1.5 py-0.5">
            <div className="h-3 w-11/12 rounded bg-slate-200/80 animate-pulse" />
            <div className="h-2.5 w-2/3 rounded bg-slate-100 animate-pulse" />
          </div>
        )}
      </div>
    </button>
  );
}

interface StreamingVideoCatalogSectionProps {
  items: CatalogVideoItem[];
  meta: MultiVideoCatalogMeta | null;
  selectedItemId?: string | null;
  siteUrl?: string;
  useProxy?: boolean;
  resolvedPosters?: Record<string, string>;
  keywords?: SavedCatalogKeyword[];
  keywordProgress?: StreamingKeywordProgress | null;
  onDeleteKeywords?: (opts: {
    sourceUrl?: string;
    terms?: string[];
    category?: CatalogKeywordCategory;
    clearAll?: boolean;
  }) => void;
  onSelectVideo: (item: CatalogVideoItem) => void;
  onOpenFolder?: (item: CatalogVideoItem) => void;
  onNavigateBreadcrumb?: (crumb: CatalogBreadcrumb) => void;
  onSwitchQuarkMode?: (mode: 'flat' | 'folder') => void;
  onSubmitPasscode?: (passcode: string) => void;
  onRefresh?: () => void;
  onUrlResolved?: (detailUrl: string, workingUrl: string) => void;
}

const KW_CATEGORY_ORDER: CatalogKeywordCategory[] = [
  'code',
  'person',
  'movie',
  'tv',
  'anime',
  'keyword',
];

const KW_LANG_ORDER: CatalogKeywordLang[] = ['zh', 'ja', 'en', 'mixed'];

/**
 * Dedicated collapsible multi-video streaming catalog section placed directly
 * below the "解密与分片检验" button row in the extractor workbench.
 * - Collapsed / completely empty (`null`) by default when no multi-video list is detected.
 * - Auto-expands smoothly once streaming begins for a multi-video URL or >= 2 items arrive.
 * - Supports pagination, List / Cover-Grid dual view toggle, inline quick filter,
 *   streaming smart keyword extraction + "换一批" matching + inline keyword management,
 *   ahead-of-scroll row preloading, and next-page cover pre-warming.
 */
export function StreamingVideoCatalogSection({
  items,
  meta,
  selectedItemId,
  siteUrl,
  useProxy,
  resolvedPosters,
  keywords = [],
  keywordProgress = null,
  onDeleteKeywords,
  onSelectVideo,
  onOpenFolder,
  onNavigateBreadcrumb,
  onSwitchQuarkMode,
  onSubmitPasscode,
  onRefresh,
  onUrlResolved,
}: StreamingVideoCatalogSectionProps) {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<CatalogViewMode>(readInitialViewMode);
  const [pageSize, setPageSize] = useState<number>(readInitialPageSize);
  const [page, setPage] = useState<number>(1);
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [filterText, setFilterText] = useState<string>('');
  const [passcodeInput, setPasscodeInput] = useState<string>('');
  const [kwCategory, setKwCategory] = useState<'all' | CatalogKeywordCategory>('all');
  const [kwLang, setKwLang] = useState<'all' | CatalogKeywordLang>('all');
  const [kwBatchIndex, setKwBatchIndex] = useState<number>(0);
  const [showKwManager, setShowKwManager] = useState<boolean>(false);

  const isCloudShare = meta?.provider === 'quark' || meta?.provider === 'pikpak';
  const shouldRender = Boolean(
    meta && (meta.isStreaming || items.length >= (isCloudShare ? 1 : 2) || meta.error)
  );

  // Auto-expand when a new multi-video stream begins
  useEffect(() => {
    if (meta?.isStreaming) {
      setCollapsed(false);
    }
  }, [meta?.isStreaming]);

  const filteredItems = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return items;
    const compactQ = q.replace(/[\s\-_.:]+/g, '');
    return items.filter((item) => {
      const hay = `${item.title} ${item.badge || ''} ${item.folderLabel || ''} ${item.resolutionLabel || ''}`.toLowerCase();
      if (hay.includes(q)) return true;
      if (compactQ.length >= 2 && hay.replace(/[\s\-_.:]+/g, '').includes(compactQ)) {
        return true;
      }
      return false;
    });
  }, [items, filterText]);

  const paginated = useMemo(
    () => paginateCatalogItems(filteredItems, page, pageSize),
    [filteredItems, page, pageSize]
  );

  useEffect(() => {
    if (page !== paginated.page) {
      setPage(paginated.page);
    }
  }, [page, paginated.page]);

  // Reset page when filter changes
  useEffect(() => {
    setPage(1);
  }, [filterText]);

  const kwCatCounts = useMemo(() => countKeywordsByCategory(keywords), [keywords]);
  const kwLangCounts = useMemo(() => countKeywordsByLang(keywords), [keywords]);

  const kwBatch = useMemo(
    () =>
      pickCatalogKeywordBatch(keywords, {
        category: kwCategory,
        lang: kwLang,
        count: 10,
        batchIndex: kwBatchIndex,
        seedKey: `${siteUrl || ''}:${kwCategory}:${kwLang}`,
      }),
    [keywords, kwCategory, kwLang, kwBatchIndex, siteUrl]
  );

  // Reset batch index if source URL changes
  useEffect(() => {
    setKwBatchIndex(0);
    setKwCategory('all');
    setKwLang('all');
  }, [siteUrl]);

  // Reset batch index when active category/lang no longer has items
  useEffect(() => {
    if (kwCategory !== 'all' && kwCatCounts[kwCategory] === 0) {
      setKwCategory('all');
    }
    if (kwLang !== 'all' && kwLangCounts[kwLang] === 0) {
      setKwLang('all');
    }
  }, [kwCategory, kwCatCounts, kwLang, kwLangCounts]);

  // Background pre-warm the next page's first 8 covers so pagination switches feel instant
  useEffect(() => {
    if (!shouldRender || collapsed || paginated.page >= paginated.totalPages) return;
    const nextStart = paginated.endIndex;
    const upcoming = filteredItems.slice(nextStart, nextStart + 8);
    if (upcoming.length === 0) return;

    const preload = () => {
      for (const it of upcoming) {
        const url = resolvedPosters?.[it.detailUrl] || it.posterUrl;
        if (!url || !/^https?:\/\//i.test(url)) continue;
        const img = new Image();
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.src = url;
      }
    };

    const timer = window.setTimeout(preload, 220);
    return () => window.clearTimeout(timer);
  }, [shouldRender, collapsed, paginated.page, paginated.totalPages, paginated.endIndex, filteredItems, resolvedPosters]);

  if (!shouldRender || !meta) {
    return null;
  }

  const setAndSaveViewMode = (mode: CatalogViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const setAndSavePageSize = (size: number) => {
    setPageSize(size);
    setPage(1);
    try {
      window.localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(size));
    } catch {
      // ignore
    }
  };

  const jumpToPage = (nextPage: number) => {
    setPage(Math.max(1, Math.min(paginated.totalPages, nextPage)));
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleItemClick = (item: CatalogVideoItem) => {
    if (item.isFolder && onOpenFolder) {
      setPage(1);
      setFilterText('');
      onOpenFolder(item);
      return;
    }
    onSelectVideo(item);
  };

  const sourceLabel = meta.sourceKind ? SOURCE_LABEL_MAP[meta.sourceKind] : undefined;

  return (
    <div
      ref={sectionRef}
      data-testid="streaming-video-catalog"
      className="rounded-lg border border-slate-200/95 bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden min-w-0"
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-2.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-900 hover:text-blue-700 transition-colors"
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            )}
            <span className="truncate max-w-[180px] sm:max-w-[260px]">
              {meta.title || '页面视频列表'}
            </span>
          </button>

          <span className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 tabular-nums whitespace-nowrap">
            {items.length > 0
              ? meta.totalCount && meta.totalCount > items.length
                ? `${items.length}/${meta.totalCount} 项`
                : `共 ${items.length} 项`
              : meta.isStreaming
                ? '探测中'
                : '0 项'}
          </span>

          {sourceLabel && (
            <span className="hidden sm:inline-flex rounded border border-sky-200/80 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 whitespace-nowrap">
              {sourceLabel}
            </span>
          )}

          {meta.previewLimitSeconds && (
            <span className="rounded border border-amber-200/80 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 whitespace-nowrap">
              试看 {meta.previewLimitSeconds}s
            </span>
          )}

          {meta.isStreaming && (
            <span className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 whitespace-nowrap">
              <Loader2 className="h-2.5 w-2.5 animate-spin shrink-0" />
              流式载入中
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Quark Flat Videos vs Folder Browser Toggle */}
          {meta.provider === 'quark' && meta.hasSubfolders && onSwitchQuarkMode && (
            <div
              role="group"
              aria-label="切换全部视频或按目录浏览"
              className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5"
            >
              <button
                type="button"
                data-testid="catalog-quark-flat-btn"
                disabled={meta.isStreaming}
                aria-pressed={meta.quarkViewMode === 'flat'}
                onClick={() => onSwitchQuarkMode('flat')}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-50 ${
                  meta.quarkViewMode === 'flat'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                全部视频
              </button>
              <button
                type="button"
                data-testid="catalog-quark-folder-btn"
                disabled={meta.isStreaming}
                aria-pressed={meta.quarkViewMode === 'folder'}
                onClick={() => onSwitchQuarkMode('folder')}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:opacity-50 ${
                  meta.quarkViewMode === 'folder'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                按目录
              </button>
            </div>
          )}

          {/* Dual View Toggle */}
          <div
            role="group"
            aria-label="切换列表或封面视图"
            className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5"
          >
            <button
              type="button"
              data-testid="catalog-view-grid-btn"
              aria-pressed={viewMode === 'grid'}
              onClick={() => setAndSaveViewMode('grid')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                viewMode === 'grid'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="h-3 w-3 shrink-0" />
              <span>封面</span>
            </button>
            <button
              type="button"
              data-testid="catalog-view-list-btn"
              aria-pressed={viewMode === 'list'}
              onClick={() => setAndSaveViewMode('list')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                viewMode === 'list'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <List className="h-3 w-3 shrink-0" />
              <span>列表</span>
            </button>
          </div>

          {onRefresh && (
            <button
              type="button"
              disabled={meta.isStreaming}
              onClick={onRefresh}
              title="重新流式拉取列表"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`h-3 w-3 ${meta.isStreaming ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="p-2.5 space-y-2.5 min-w-0">
          {/* Breadcrumbs + quick filter */}
          {((meta.breadcrumbs && meta.breadcrumbs.length > 1) || items.length > 8) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {meta.breadcrumbs && meta.breadcrumbs.length > 1 ? (
                <nav
                  aria-label="目录路径"
                  className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500 min-w-0"
                >
                  {meta.breadcrumbs.map((crumb, idx) => {
                    const isLast = idx === meta.breadcrumbs!.length - 1;
                    return (
                      <span key={`${crumb.url}-${idx}`} className="inline-flex items-center gap-1">
                        {idx > 0 && <ChevronRight className="h-3 w-3 text-slate-300" />}
                        <button
                          type="button"
                          disabled={isLast || !onNavigateBreadcrumb}
                          onClick={() => onNavigateBreadcrumb?.(crumb)}
                          className={`rounded px-1 py-0.5 transition-colors ${
                            isLast
                              ? 'font-semibold text-slate-800 cursor-default'
                              : 'text-blue-700 hover:bg-blue-50'
                          }`}
                        >
                          {crumb.label}
                        </button>
                      </span>
                    );
                  })}
                </nav>
              ) : (
                <span className="text-[10.5px] text-slate-400">
                  滑动时提前预加载封面与文字 · 点击任意视频在下方查看线路
                </span>
              )}

              {items.length > 8 && (
                <div className="relative w-full sm:w-44 min-w-0">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="筛当前列表..."
                    aria-label="筛选当前视频列表"
                    className="h-7 w-full rounded-md border border-slate-200 bg-slate-50/70 pl-6.5 pr-6 text-[11px] text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                  {filterText && (
                    <button
                      type="button"
                      aria-label="清空筛选"
                      onClick={() => setFilterText('')}
                      className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Smart Streaming Keyword Bar + 换一批 + Inline Manager */}
          {(keywords.length > 0 || keywordProgress?.isExtracting) && (
            <div
              data-testid="catalog-keyword-bar"
              className="rounded-lg border border-slate-200/80 bg-slate-50/60 px-2.5 py-2 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1 min-w-0">
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-700 mr-0.5">
                    <Sparkles className="h-3 w-3 text-amber-500 shrink-0" />
                    <span>智能关键词</span>
                  </span>

                  {keywordProgress?.isExtracting && (
                    <span className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-[9.5px] text-blue-700 tabular-nums">
                      <Loader2 className="h-2.5 w-2.5 animate-spin shrink-0" />
                      提取中 {keywordProgress.processed}/{keywordProgress.total}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setKwCategory('all');
                      setKwBatchIndex(0);
                    }}
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors tabular-nums ${
                      kwCategory === 'all'
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    全部 {kwCatCounts.all}
                  </button>
                  {KW_CATEGORY_ORDER.filter((c) => kwCatCounts[c] > 0).map((cat) => {
                    const st = KEYWORD_CATEGORY_STYLES[cat];
                    const active = kwCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setKwCategory(cat);
                          setKwBatchIndex(0);
                        }}
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors tabular-nums ${
                          active ? st.active : st.chip
                        }`}
                      >
                        {KEYWORD_CATEGORY_LABELS[cat]} {kwCatCounts[cat]}
                      </button>
                    );
                  })}

                  {KW_LANG_ORDER.filter((l) => kwLangCounts[l] > 0).length > 1 && (
                    <div className="inline-flex items-center gap-0.5 ml-0.5 pl-1 border-l border-slate-200">
                      <button
                        type="button"
                        onClick={() => {
                          setKwLang('all');
                          setKwBatchIndex(0);
                        }}
                        className={`rounded px-1 py-0.5 text-[9.5px] font-medium transition-colors ${
                          kwLang === 'all'
                            ? 'bg-slate-700 text-white'
                            : 'text-slate-500 hover:bg-slate-200/70'
                        }`}
                      >
                        全
                      </button>
                      {KW_LANG_ORDER.filter((l) => kwLangCounts[l] > 0).map((l) => (
                        <button
                          key={l}
                          type="button"
                          onClick={() => {
                            setKwLang(l);
                            setKwBatchIndex(0);
                          }}
                          className={`rounded px-1 py-0.5 text-[9.5px] font-medium transition-colors ${
                            kwLang === l
                              ? 'bg-slate-700 text-white'
                              : 'text-slate-500 hover:bg-slate-200/70'
                          }`}
                        >
                          {KEYWORD_LANG_LABELS[l]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {kwBatch.hasMore && (
                    <button
                      type="button"
                      data-testid="catalog-kw-swap-btn"
                      onClick={() => setKwBatchIndex((i) => i + 1)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:border-blue-300 hover:text-blue-700 transition-colors"
                    >
                      <Shuffle className="h-2.5 w-2.5 shrink-0" />
                      <span>换一批</span>
                    </button>
                  )}
                  {onDeleteKeywords && keywords.length > 0 && (
                    <button
                      type="button"
                      data-testid="catalog-kw-manage-btn"
                      aria-expanded={showKwManager}
                      onClick={() => setShowKwManager((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors tabular-nums ${
                        showKwManager
                          ? 'border-blue-500 bg-blue-50 text-blue-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <SlidersHorizontal className="h-2.5 w-2.5 shrink-0" />
                      <span>管理 ({keywords.length})</span>
                    </button>
                  )}
                </div>
              </div>

              {!showKwManager && kwBatch.items.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {kwBatch.items.map((kw) => {
                    const st = KEYWORD_CATEGORY_STYLES[kw.category];
                    const isActive =
                      filterText.trim().toLowerCase() === kw.term.trim().toLowerCase();
                    return (
                      <button
                        key={`${kw.category}:${kw.term}`}
                        type="button"
                        onClick={() => setFilterText(isActive ? '' : kw.term)}
                        title={`${KEYWORD_CATEGORY_LABELS[kw.category]} · ${KEYWORD_LANG_LABELS[kw.lang]}${kw.count > 1 ? ` · 匹配 ${kw.count} 项` : ''}（点击筛选列表）`}
                        className={`inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium transition-colors ${
                          isActive ? st.active : st.chip
                        }`}
                      >
                        <span className="truncate max-w-[160px]">{kw.term}</span>
                        {kw.count > 1 && (
                          <span className="font-mono text-[9px] opacity-70">{kw.count}</span>
                        )}
                      </button>
                    );
                  })}
                  {filterText && (
                    <button
                      type="button"
                      onClick={() => setFilterText('')}
                      className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500 hover:text-slate-800"
                    >
                      <X className="h-2.5 w-2.5" />
                      清除筛选
                    </button>
                  )}
                </div>
              )}

              {showKwManager && onDeleteKeywords && (
                <CatalogKeywordManager
                  keywords={keywords}
                  activeKeyword={filterText}
                  compact
                  onApplyKeyword={(term) => setFilterText(term)}
                  onDeleteKeywords={onDeleteKeywords}
                  onClose={() => setShowKwManager(false)}
                />
              )}
            </div>
          )}

          {/* Error banner when directory failed to load (with inline passcode unlock for Quark shares) */}
          {meta.error && items.length === 0 && !meta.isStreaming && (
            <div className="rounded-md border border-amber-200 bg-amber-50/80 px-2.5 py-2 text-[11px] text-amber-800 space-y-2">
              <div>{meta.error}</div>
              {meta.passwordRequired && onSubmitPasscode && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && passcodeInput.trim()) {
                        onSubmitPasscode(passcodeInput.trim());
                      }
                    }}
                    placeholder="输入 4 位提取码"
                    aria-label="夸克分享提取码"
                    className="h-7 w-36 rounded border border-amber-300 bg-white px-2 text-[11px] text-slate-900 font-mono focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!passcodeInput.trim()}
                    onClick={() => onSubmitPasscode(passcodeInput.trim())}
                    className="h-7 rounded bg-amber-600 px-2.5 text-[11px] font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                  >
                    解锁目录
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Initial streaming skeleton placeholders */}
          {meta.isStreaming && items.length === 0 && (
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2'
                  : 'space-y-1.5'
              }
            >
              {Array.from({ length: viewMode === 'grid' ? 4 : 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className={
                    viewMode === 'grid'
                      ? 'overflow-hidden rounded-lg border border-slate-200/80 bg-white'
                      : 'flex items-center gap-2.5 rounded-lg border border-slate-200/80 bg-white p-2'
                  }
                >
                  <div
                    className={
                      viewMode === 'grid'
                        ? 'aspect-[16/10] w-full animate-pulse bg-slate-200/75'
                        : 'h-12 w-20 shrink-0 animate-pulse rounded bg-slate-200/75'
                    }
                  />
                  <div className={viewMode === 'grid' ? 'p-2 space-y-1.5' : 'flex-1 space-y-1.5'}>
                    <div className="h-3 w-4/5 animate-pulse rounded bg-slate-200/80" />
                    <div className="h-2.5 w-1/2 animate-pulse rounded bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Items grid or list */}
          {paginated.items.length > 0 && (
            <div
              data-testid={viewMode === 'grid' ? 'catalog-grid-view' : 'catalog-list-view'}
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2'
                  : 'space-y-1.5'
              }
            >
              {paginated.items.map((item, idx) => {
                const absIdx = paginated.startIndex + idx;
                // Eagerly activate the first 12 items (~3–4 rows) so above-the-fold & immediate scroll pop in immediately
                const eager = idx < 12;
                return (
                  <CatalogPreloadItem
                    key={`${item.id}-${absIdx}`}
                    item={item}
                    index={absIdx}
                    viewMode={viewMode}
                    isSelected={Boolean(selectedItemId && selectedItemId === item.id)}
                    siteUrl={siteUrl}
                    useProxy={useProxy}
                    eager={eager}
                    resolvedPoster={resolvedPosters?.[item.detailUrl]}
                    onSelect={handleItemClick}
                    onUrlResolved={onUrlResolved}
                  />
                );
              })}
            </div>
          )}

          {/* Empty filter state */}
          {!meta.isStreaming && items.length > 0 && filteredItems.length === 0 && (
            <div className="py-4 text-center text-[11px] text-slate-500">
              当前列表中未找到匹配「{filterText}」的视频
            </div>
          )}

          {/* Pagination bar */}
          {filteredItems.length > 0 && (paginated.totalPages > 1 || filteredItems.length > 12) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                <span className="tabular-nums">
                  第 <strong className="text-slate-900">{paginated.page}</strong> / {paginated.totalPages} 页 · 共{' '}
                  <strong className="text-slate-900">{paginated.total}</strong> 项
                </span>
                <div className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 p-0.5">
                  {PAGE_SIZE_OPTIONS.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setAndSavePageSize(sz)}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums transition-colors ${
                        pageSize === sz
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      {sz}/页
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="catalog-prev-page-btn"
                  disabled={paginated.page <= 1}
                  onClick={() => jumpToPage(paginated.page - 1)}
                  className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                >
                  <ChevronLeft className="h-3 w-3" />
                  <span>上一页</span>
                </button>
                <button
                  type="button"
                  data-testid="catalog-next-page-btn"
                  disabled={paginated.page >= paginated.totalPages}
                  onClick={() => jumpToPage(paginated.page + 1)}
                  className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                >
                  <span>下一页</span>
                  <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
