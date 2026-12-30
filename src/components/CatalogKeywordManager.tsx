import { useMemo, useState } from 'react';
import { CheckSquare, Square, Trash2, X } from 'lucide-react';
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
  normalizeCatalogUrlKey,
} from '../lib/catalogKeywords';

const CATEGORY_ORDER: CatalogKeywordCategory[] = [
  'code',
  'person',
  'movie',
  'tv',
  'anime',
  'keyword',
];

const LANG_ORDER: CatalogKeywordLang[] = ['zh', 'ja', 'en', 'mixed'];

interface CatalogKeywordManagerProps {
  keywords: SavedCatalogKeyword[];
  activeKeyword?: string;
  compact?: boolean;
  onApplyKeyword?: (term: string) => void;
  onDeleteKeywords: (opts: {
    sourceUrl?: string;
    terms?: string[];
    category?: CatalogKeywordCategory;
    clearAll?: boolean;
  }) => void;
  onClose?: () => void;
}

function shortUrlLabel(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname === '/' ? '' : u.pathname;
    const label = `${u.hostname.replace(/^www\./, '')}${path}`;
    return label.length > 36 ? `${label.slice(0, 34)}…` : label;
  } catch {
    return url.length > 36 ? `${url.slice(0, 34)}…` : url;
  }
}

export function CatalogKeywordManager({
  keywords,
  activeKeyword = '',
  compact = false,
  onApplyKeyword,
  onDeleteKeywords,
  onClose,
}: CatalogKeywordManagerProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | CatalogKeywordCategory>('all');
  const [langFilter, setLangFilter] = useState<'all' | CatalogKeywordLang>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [confirmMode, setConfirmMode] = useState<'none' | 'category' | 'all'>('none');

  const sourceUrls = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const kw of keywords) {
      const norm = normalizeCatalogUrlKey(kw.sourceUrl);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        list.push(norm);
      }
    }
    return list;
  }, [keywords]);

  const scopedKeywords = useMemo(() => {
    if (sourceFilter === 'all') return keywords;
    return keywords.filter((k) => normalizeCatalogUrlKey(k.sourceUrl) === sourceFilter);
  }, [keywords, sourceFilter]);

  const catCounts = useMemo(() => countKeywordsByCategory(scopedKeywords), [scopedKeywords]);
  const langCounts = useMemo(() => countKeywordsByLang(scopedKeywords), [scopedKeywords]);

  const filtered = useMemo(() => {
    return scopedKeywords.filter((k) => {
      if (categoryFilter !== 'all' && k.category !== categoryFilter) return false;
      if (langFilter !== 'all' && k.lang !== langFilter) return false;
      return true;
    });
  }, [scopedKeywords, categoryFilter, langFilter]);

  const makeKey = (kw: SavedCatalogKeyword) =>
    `${kw.sourceUrl}::${kw.category}::${kw.term.toLowerCase()}`;

  const toggleSelected = (kw: SavedCatalogKeyword) => {
    const key = makeKey(kw);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    if (filtered.length === 0) return;
    const allSelected = filtered.every((k) => selectedKeys.has(makeKey(k)));
    if (allSelected) {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        for (const k of filtered) next.delete(makeKey(k));
        return next;
      });
    } else {
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        for (const k of filtered) next.add(makeKey(k));
        return next;
      });
    }
  };

  const handleDeleteSelected = () => {
    if (selectedKeys.size === 0) return;
    // Group deletions by sourceUrl when multiple URLs are present
    const bySource = new Map<string, string[]>();
    for (const kw of scopedKeywords) {
      if (!selectedKeys.has(makeKey(kw))) continue;
      const src = normalizeCatalogUrlKey(kw.sourceUrl);
      const arr = bySource.get(src) || [];
      arr.push(kw.term);
      bySource.set(src, arr);
    }
    for (const [src, terms] of bySource.entries()) {
      onDeleteKeywords({
        sourceUrl: sourceUrls.length > 1 || sourceFilter !== 'all' ? src : undefined,
        terms,
      });
    }
    setSelectedKeys(new Set());
    setSelectMode(false);
  };

  const handleConfirmDeleteCategory = () => {
    if (categoryFilter === 'all') return;
    onDeleteKeywords({
      sourceUrl: sourceFilter !== 'all' ? sourceFilter : undefined,
      category: categoryFilter,
    });
    setCategoryFilter('all');
    setConfirmMode('none');
    setSelectedKeys(new Set());
  };

  const handleConfirmDeleteAll = () => {
    onDeleteKeywords({
      sourceUrl: sourceFilter !== 'all' ? sourceFilter : undefined,
      clearAll: true,
    });
    setConfirmMode('none');
    setSelectedKeys(new Set());
    setSelectMode(false);
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((k) => selectedKeys.has(makeKey(k)));

  return (
    <div
      data-testid="catalog-keyword-manager"
      className={`rounded-lg border border-slate-200 bg-slate-50/90 ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      }`}
    >
      {/* Top action bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-800">
            关键词记忆管理
          </span>
          <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 tabular-nums">
            {scopedKeywords.length} 条
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setSelectMode((v) => !v);
              setSelectedKeys(new Set());
              setConfirmMode('none');
            }}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium transition-colors ${
              selectMode
                ? 'border-blue-500 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <CheckSquare className="h-3 w-3 shrink-0" />
            <span>{selectMode ? '取消多选' : '多选管理'}</span>
          </button>

          {selectMode && filtered.length > 0 && (
            <button
              type="button"
              onClick={handleSelectAllFiltered}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              {allFilteredSelected ? '全不选' : '全选当前'}
            </button>
          )}

          {selectMode && selectedKeys.size > 0 && (
            <button
              type="button"
              data-testid="kw-delete-selected-btn"
              onClick={handleDeleteSelected}
              className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-1 text-[10.5px] font-medium text-white hover:bg-rose-700 transition-colors tabular-nums"
            >
              <Trash2 className="h-3 w-3 shrink-0" />
              <span>删除所选 ({selectedKeys.size})</span>
            </button>
          )}

          {!selectMode && categoryFilter !== 'all' && catCounts[categoryFilter] > 0 && (
            confirmMode === 'category' ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  data-testid="kw-confirm-delete-cat-btn"
                  onClick={handleConfirmDeleteCategory}
                  className="rounded-md bg-rose-600 px-2 py-1 text-[10.5px] font-medium text-white hover:bg-rose-700"
                >
                  确认删{KEYWORD_CATEGORY_LABELS[categoryFilter]}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmMode('none')}
                  className="rounded-md px-1.5 py-1 text-[10.5px] text-slate-500 hover:text-slate-800"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="kw-delete-cat-btn"
                onClick={() => setConfirmMode('category')}
                className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[10.5px] font-medium text-amber-800 hover:bg-amber-100 transition-colors"
              >
                删除本类
              </button>
            )
          )}

          {!selectMode && scopedKeywords.length > 0 && (
            confirmMode === 'all' ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  data-testid="kw-confirm-delete-all-btn"
                  onClick={handleConfirmDeleteAll}
                  className="rounded-md bg-red-600 px-2 py-1 text-[10.5px] font-medium text-white hover:bg-red-700"
                >
                  确认全部删除
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmMode('none')}
                  className="rounded-md px-1.5 py-1 text-[10.5px] text-slate-500 hover:text-slate-800"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="kw-delete-all-btn"
                onClick={() => setConfirmMode('all')}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2 py-1 text-[10.5px] font-medium text-rose-700 hover:bg-rose-50 transition-colors"
              >
                <Trash2 className="h-3 w-3 shrink-0" />
                <span>全部删除</span>
              </button>
            )
          )}

          {onClose && (
            <button
              type="button"
              aria-label="收起关键词管理"
              onClick={onClose}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Optional source URL binding filter when multiple URLs share a site */}
      {sourceUrls.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
          <span className="text-slate-400 shrink-0">绑定网址：</span>
          <button
            type="button"
            onClick={() => {
              setSourceFilter('all');
              setSelectedKeys(new Set());
            }}
            className={`rounded border px-1.5 py-0.5 transition-colors ${
              sourceFilter === 'all'
                ? 'border-slate-800 bg-slate-800 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            全部 ({keywords.length})
          </button>
          {sourceUrls.map((src) => (
            <button
              key={src}
              type="button"
              title={src}
              onClick={() => {
                setSourceFilter(src);
                setSelectedKeys(new Set());
              }}
              className={`rounded border px-1.5 py-0.5 font-mono transition-colors max-w-[200px] truncate ${
                sourceFilter === src
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {shortUrlLabel(src)}
            </button>
          ))}
        </div>
      )}

      {/* Category & Language filters */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('all');
              setConfirmMode('none');
            }}
            className={`rounded border px-2 py-0.5 text-[10.5px] font-medium transition-colors tabular-nums ${
              categoryFilter === 'all'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            全部 {catCounts.all}
          </button>
          {CATEGORY_ORDER.filter((c) => catCounts[c] > 0).map((cat) => {
            const st = KEYWORD_CATEGORY_STYLES[cat];
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  setConfirmMode('none');
                }}
                className={`rounded border px-2 py-0.5 text-[10.5px] font-medium transition-colors tabular-nums ${
                  active ? st.active : st.chip
                }`}
              >
                {KEYWORD_CATEGORY_LABELS[cat]} {catCounts[cat]}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setLangFilter('all')}
            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
              langFilter === 'all'
                ? 'border-slate-700 bg-slate-700 text-white'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
            }`}
          >
            全语
          </button>
          {LANG_ORDER.filter((l) => langCounts[l] > 0).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLangFilter(l)}
              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                langFilter === l
                  ? 'border-slate-700 bg-slate-700 text-white'
                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
              }`}
            >
              {KEYWORD_LANG_LABELS[l]}
            </button>
          ))}
        </div>
      </div>

      {/* Keyword chips */}
      {filtered.length === 0 ? (
        <div className="py-3 text-center text-[11px] text-slate-400">
          当前筛选条件下暂无已保存关键词
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5 max-h-52 overflow-y-auto pr-0.5">
          {filtered.map((kw) => {
            const key = makeKey(kw);
            const selected = selectedKeys.has(key);
            const isActiveMatch =
              Boolean(activeKeyword) &&
              activeKeyword.trim().toLowerCase() === kw.term.trim().toLowerCase();
            const st = KEYWORD_CATEGORY_STYLES[kw.category];
            return (
              <div
                key={key}
                className={`inline-flex max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] transition-colors ${
                  selected
                    ? 'border-blue-500 bg-blue-50 text-blue-800 ring-1 ring-blue-300/70'
                    : isActiveMatch
                      ? st.active
                      : st.chip
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (selectMode) {
                      toggleSelected(kw);
                    } else if (onApplyKeyword) {
                      onApplyKeyword(isActiveMatch ? '' : kw.term);
                    }
                  }}
                  title={`${KEYWORD_CATEGORY_LABELS[kw.category]} · ${KEYWORD_LANG_LABELS[kw.lang]}${kw.count > 1 ? ` · 出现 ${kw.count} 次` : ''}`}
                  className="inline-flex min-w-0 items-center gap-1 text-left"
                >
                  {selectMode &&
                    (selected ? (
                      <CheckSquare className="h-3 w-3 shrink-0 text-blue-600" />
                    ) : (
                      <Square className="h-3 w-3 shrink-0 text-slate-400" />
                    ))}
                  <span className="truncate max-w-[160px] font-medium">{kw.term}</span>
                  {!compact && (
                    <span className="shrink-0 opacity-65 text-[9px]">
                      {KEYWORD_LANG_LABELS[kw.lang]}
                    </span>
                  )}
                  {kw.count > 1 && (
                    <span className="shrink-0 font-mono text-[9px] opacity-70">×{kw.count}</span>
                  )}
                </button>
                {!selectMode && (
                  <button
                    type="button"
                    aria-label={`删除关键词 ${kw.term}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteKeywords({
                        sourceUrl: kw.sourceUrl,
                        terms: [kw.term],
                      });
                    }}
                    className="shrink-0 rounded p-0.5 opacity-60 hover:opacity-100 hover:bg-black/10 transition-opacity"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
