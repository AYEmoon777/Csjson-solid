import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bookmark,
  Check,
  Download,
  Loader2,
  Lock,
  Move,
  Palette,
  RotateCcw,
  Shuffle,
  Sliders,
  Trash2,
  Type,
  Unlock,
  Upload,
  Wand2,
} from 'lucide-react';
import type { SubtitleDisplayMode } from '../lib/liveSubtitle';
import {
  BG_COLOR_SWATCHES,
  buildSubtitleCardInlineStyle,
  buildSubtitleTextShadow,
  CURATED_SUBTITLE_TEMPLATES,
  DEFAULT_SUBTITLE_STYLE,
  generatePleasingSubtitleTemplate,
  getEffectiveContrastRatio,
  KARAOKE_COLOR_SWATCHES,
  MAX_SAVED_TEMPLATES,
  optimizeSubtitleContrast,
  PRIMARY_COLOR_SWATCHES,
  SECONDARY_COLOR_SWATCHES,
  type SubtitleBgMode,
  type SubtitleFontWeight,
  type SubtitleStyleConfig,
  type SubtitleStyleTemplate,
  type SubtitleTextAlign,
} from '../lib/subtitleStyle';
import {
  downloadAndActivateOnlineFont,
  importCustomFontFile,
  ONLINE_FREE_FONT_LIBRARY,
  removeDownloadedOnlineFont,
  deleteCustomImportedFont,
  resolveFontDisplayName,
  resolveFontFamilyCss,
  SYSTEM_SUBTITLE_FONTS,
  type CustomImportedFontRecord,
} from '../lib/subtitleFonts';

type StyleSectionTab = 'templates' | 'size_pos' | 'fonts' | 'colors';

interface SubtitleStylePanelProps {
  style: SubtitleStyleConfig;
  mode: SubtitleDisplayMode;
  karaokeEnabled: boolean;
  customFonts: CustomImportedFontRecord[];
  downloadedOnlineFontIds: string[];
  savedTemplates: SubtitleStyleTemplate[];
  onChange: (next: SubtitleStyleConfig) => void;
  onCustomFontsChange: (next: CustomImportedFontRecord[]) => void;
  onDownloadedOnlineIdsChange: (next: string[]) => void;
  onSavedTemplatesChange: (next: SubtitleStyleTemplate[]) => void;
}

const PREVIEW_ZH = '今天天气真不错 一起去散步吧';
const PREVIEW_JA = '今日はいい天気ですね 散歩に行こう';

function renderTemplateSwatchLineStyle(t: SubtitleStyleTemplate) {
  const merged: SubtitleStyleConfig = { ...DEFAULT_SUBTITLE_STYLE, ...t.style };
  const strokeCss =
    merged.strokeWidthPx > 0.9 ? `${Math.min(1.6, merged.strokeWidthPx)}px ${merged.strokeColor}` : '0 transparent';
  return {
    merged,
    cardCss: buildSubtitleCardInlineStyle(merged),
    shadow: buildSubtitleTextShadow(merged),
    strokeCss,
  };
}

export const SubtitleStylePanel: React.FC<SubtitleStylePanelProps> = ({
  style,
  mode,
  karaokeEnabled,
  customFonts,
  downloadedOnlineFontIds,
  savedTemplates,
  onChange,
  onCustomFontsChange,
  onDownloadedOnlineIdsChange,
  onSavedTemplatesChange,
}) => {
  const [section, setSection] = useState<StyleSectionTab>('templates');
  const [downloadingFontId, setDownloadingFontId] = useState<string | null>(null);
  const [fontNotice, setFontNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [importingFont, setImportingFont] = useState(false);
  const [lastGeneratedTemplate, setLastGeneratedTemplate] = useState<SubtitleStyleTemplate | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const previewFrameRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!fontNotice) return;
    const t = window.setTimeout(() => setFontNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [fontNotice]);

  const activeFontCss = useMemo(
    () => resolveFontFamilyCss(style.fontFamilyId, customFonts),
    [style.fontFamilyId, customFonts]
  );
  const activeFontName = useMemo(
    () => resolveFontDisplayName(style.fontFamilyId, customFonts),
    [style.fontFamilyId, customFonts]
  );
  const contrastRatio = useMemo(() => getEffectiveContrastRatio(style), [style]);
  const contrastLow = contrastRatio < 4.5;

  const patch = (partial: Partial<SubtitleStyleConfig>) => {
    onChange({ ...style, ...partial });
  };

  const applyTemplate = (tpl: SubtitleStyleTemplate) => {
    onChange({
      ...style,
      ...tpl.style,
      activeTemplateId: tpl.id,
      activeTemplateName: tpl.name,
    });
  };

  const handleGenerateRandom = () => {
    const tpl = generatePleasingSubtitleTemplate();
    setLastGeneratedTemplate(tpl);
    applyTemplate(tpl);
  };

  const handleSaveCurrentTemplate = () => {
    const target: SubtitleStyleTemplate = lastGeneratedTemplate && lastGeneratedTemplate.id === style.activeTemplateId
      ? lastGeneratedTemplate
      : {
          id: `saved_${Date.now().toString(36)}`,
          name: style.activeTemplateName || `我的模板 ${savedTemplates.length + 1}`,
          desc: `对比度 ${contrastRatio.toFixed(1)}:1 · 自定义`,
          createdAt: Date.now(),
          isCustom: true,
          style: {
            primaryColor: style.primaryColor,
            secondaryColor: style.secondaryColor,
            karaokeLitColor: style.karaokeLitColor,
            karaokeActiveColor: style.karaokeActiveColor,
            bgMode: style.bgMode,
            bgColor: style.bgColor,
            bgOpacity: style.bgOpacity,
            bgRadiusPx: style.bgRadiusPx,
            bgPaddingX: style.bgPaddingX,
            bgPaddingY: style.bgPaddingY,
            bgBorderWidth: style.bgBorderWidth,
            bgBorderColor: style.bgBorderColor,
            bgBorderOpacity: style.bgBorderOpacity,
            strokeWidthPx: style.strokeWidthPx,
            strokeColor: style.strokeColor,
            shadowIntensity: style.shadowIntensity,
            fontWeight: style.fontWeight,
            letterSpacingEm: style.letterSpacingEm,
            lineHeight: style.lineHeight,
            italic: style.italic,
          },
        };
    if (savedTemplates.some((t) => t.id === target.id)) {
      setFontNotice({ ok: true, text: '该模板已在收藏列表中' });
      return;
    }
    const next = [target, ...savedTemplates].slice(0, MAX_SAVED_TEMPLATES);
    onSavedTemplatesChange(next);
    setFontNotice({ ok: true, text: `已收藏「${target.name}」` });
  };

  const handleDeleteSavedTemplate = (id: string) => {
    onSavedTemplatesChange(savedTemplates.filter((t) => t.id !== id));
  };

  const handleDownloadOrUseOnlineFont = async (fontId: string) => {
    if (downloadedOnlineFontIds.includes(fontId)) {
      setDownloadingFontId(fontId);
      try {
        await downloadAndActivateOnlineFont(fontId);
        patch({ fontFamilyId: fontId });
      } catch (err) {
        setFontNotice({ ok: false, text: err instanceof Error ? err.message : '字体启用失败' });
      } finally {
        setDownloadingFontId(null);
      }
      return;
    }
    setDownloadingFontId(fontId);
    setFontNotice(null);
    try {
      const font = await downloadAndActivateOnlineFont(fontId);
      const nextIds = Array.from(new Set([...downloadedOnlineFontIds, fontId]));
      onDownloadedOnlineIdsChange(nextIds);
      patch({ fontFamilyId: fontId });
      setFontNotice({ ok: true, text: `已下载并切换「${font.name}」` });
    } catch (err) {
      setFontNotice({ ok: false, text: err instanceof Error ? err.message : '字体下载失败' });
    } finally {
      setDownloadingFontId(null);
    }
  };

  const handleRemoveOnlineFont = async (fontId: string) => {
    await removeDownloadedOnlineFont(fontId);
    onDownloadedOnlineIdsChange(downloadedOnlineFontIds.filter((id) => id !== fontId));
    if (style.fontFamilyId === fontId) {
      patch({ fontFamilyId: 'system_sans' });
    }
    setFontNotice({ ok: true, text: '已清理字体缓存' });
  };

  const handleImportFontFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportingFont(true);
    setFontNotice(null);
    try {
      const rec = await importCustomFontFile(file);
      onCustomFontsChange([rec, ...customFonts.filter((c) => c.id !== rec.id)]);
      patch({ fontFamilyId: rec.id });
      setFontNotice({ ok: true, text: `已导入并启用「${rec.name}」` });
    } catch (err) {
      setFontNotice({ ok: false, text: err instanceof Error ? err.message : '字体文件无效' });
    } finally {
      setImportingFont(false);
    }
  };

  const handleDeleteCustomFont = async (fontId: string) => {
    await deleteCustomImportedFont(fontId);
    onCustomFontsChange(customFonts.filter((c) => c.id !== fontId));
    if (style.fontFamilyId === fontId) {
      patch({ fontFamilyId: 'system_sans' });
    }
    setFontNotice({ ok: true, text: '已删除导入的字体' });
  };

  // Mini 16:9 interactive drag canvas handlers
  const handlePreviewPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (style.positionLocked || !previewFrameRef.current) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = previewFrameRef.current.getBoundingClientRect();
    const x = Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
    setDragPos({ x, y });
  };

  const handlePreviewPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragPos || !previewFrameRef.current) return;
    e.stopPropagation();
    const rect = previewFrameRef.current.getBoundingClientRect();
    const x = Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
    setDragPos({ x, y });
  };

  const handlePreviewPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragPos) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const nextX = Number(dragPos.x.toFixed(1));
    const nextY = Number(dragPos.y.toFixed(1));
    setDragPos(null);
    patch({ posXPercent: nextX, posYPercent: nextY });
  };

  const effectiveX = dragPos ? dragPos.x : style.posXPercent;
  const effectiveY = dragPos ? dragPos.y : style.posYPercent;
  const cardInline = buildSubtitleCardInlineStyle(style);
  const textShadow = buildSubtitleTextShadow(style);
  const strokeCss =
    style.strokeWidthPx > 0.9 ? `${style.strokeWidthPx}px ${style.strokeColor}` : '0 transparent';
  const showZhLine = mode === 'bilingual' || mode === 'zh';
  const showJaLine = mode === 'bilingual' || mode === 'ja';
  const jaPreviewChars = Array.from(PREVIEW_JA);

  return (
    <div data-testid="subtitle-style-panel" className="space-y-2.5 text-white">
      {/* Live Mini 16:9 Stage with Direct Drag & Lock */}
      <div className="space-y-1">
        <div
          ref={previewFrameRef}
          onPointerDown={handlePreviewPointerDown}
          onPointerMove={handlePreviewPointerMove}
          onPointerUp={handlePreviewPointerUp}
          onPointerCancel={handlePreviewPointerUp}
          className={`relative w-full aspect-[16/7.2] rounded-xl overflow-hidden border border-white/15 select-none ${
            style.positionLocked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing touch-none'
          }`}
          style={{
            background:
              'linear-gradient(135deg, #0d1522 0%, #1c2938 38%, #2c2430 68%, #0e141c 100%)',
          }}
        >
          {/* Subtle cinema frame guides when unlocked */}
          {!style.positionLocked && (
            <div className="pointer-events-none absolute inset-0">
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/[0.06]" />
              <div className="absolute top-1/2 left-0 right-0 h-px bg-white/[0.06]" />
            </div>
          )}

          {/* Top subtle metadata bar */}
          <div className="pointer-events-none absolute top-1.5 left-2 right-2 flex items-center justify-between text-[9.5px] text-white/65">
            <span className="truncate">
              {style.activeTemplateName || '自定义样式'} · {activeFontName}
            </span>
            <span className="tabular-nums shrink-0">
              X {Math.round(effectiveX)}% · Y {Math.round(effectiveY)}%
            </span>
          </div>

          {/* Live rendered dual subtitle preview */}
          <div
            className="pointer-events-none absolute flex justify-center"
            style={{
              left: `${effectiveX}%`,
              top: `${effectiveY}%`,
              width: `${style.maxWidthPercent}%`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            <div
              style={{
                backgroundColor: cardInline.backgroundColor,
                backdropFilter: cardInline.backdropFilter,
                WebkitBackdropFilter: cardInline.backdropFilter,
                borderRadius: cardInline.borderRadius,
                padding: `${Math.max(2, Math.round(style.bgPaddingY * 0.75))}px ${Math.max(6, Math.round(style.bgPaddingX * 0.75))}px`,
                border: cardInline.border,
                boxShadow: cardInline.boxShadow,
                textAlign: cardInline.textAlign,
                fontFamily: activeFontCss,
                maxWidth: '100%',
                outline: dragPos
                  ? '1px dashed rgba(56,189,248,0.85)'
                  : !style.positionLocked
                    ? '1px dashed rgba(255,255,255,0.2)'
                    : 'none',
                outlineOffset: '2px',
              }}
            >
              {showZhLine && (
                <div
                  style={{
                    fontSize: `${Math.max(10, Math.round(style.zhFontSizePx * 0.76))}px`,
                    lineHeight: style.lineHeight,
                    letterSpacing: `${style.letterSpacingEm}em`,
                    fontWeight: style.fontWeight,
                    fontStyle: style.italic ? 'italic' : 'normal',
                    color: style.primaryColor,
                    textShadow,
                    WebkitTextStroke: strokeCss,
                    paintOrder: 'stroke fill',
                  }}
                >
                  {PREVIEW_ZH}
                </div>
              )}
              {showJaLine && (
                <div
                  style={{
                    fontSize: `${Math.max(9, Math.round(style.jaFontSizePx * 0.78))}px`,
                    lineHeight: style.lineHeight,
                    letterSpacing: `${style.letterSpacingEm}em`,
                    fontWeight: Math.max(400, style.fontWeight - 100),
                    fontStyle: style.italic ? 'italic' : 'normal',
                    color: style.secondaryColor,
                    marginTop: showZhLine ? `${Math.round(style.lineGapPx * 0.8)}px` : '0px',
                    textShadow,
                    WebkitTextStroke: strokeCss,
                    paintOrder: 'stroke fill',
                  }}
                >
                  {karaokeEnabled
                    ? jaPreviewChars.map((ch, idx) => (
                        <span
                          key={idx}
                          style={{
                            color:
                              idx < 7
                                ? style.karaokeLitColor
                                : idx === 7
                                  ? style.karaokeActiveColor
                                  : style.secondaryColor,
                            opacity: idx <= 7 ? 1 : 0.82,
                          }}
                        >
                          {ch}
                        </span>
                      ))
                    : PREVIEW_JA}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Compact Status & Quick Action Strip */}
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={contrastLow ? 'text-amber-300 font-medium' : 'text-emerald-300/90'}>
              对比度 {contrastRatio.toFixed(1)}:1 · {contrastLow ? '偏低' : contrastRatio >= 7 ? '护眼' : '清晰'}
            </span>
            {contrastLow && (
              <button
                type="button"
                onClick={() => onChange(optimizeSubtitleContrast(style))}
                className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 text-[9.5px] text-amber-200 hover:bg-amber-500/30 transition-colors shrink-0"
              >
                <Wand2 className="h-2.5 w-2.5" />
                优化
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="subtitle-position-lock-btn"
              onClick={() => patch({ positionLocked: !style.positionLocked })}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                style.positionLocked
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                  : 'bg-slate-800/90 border-white/10 text-slate-300 hover:text-white'
              }`}
              title={style.positionLocked ? '已锁定位置（点击画面不误触字幕）' : '未锁定，可直接拖动视频字幕或上方预览'}
            >
              {style.positionLocked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
              <span>{style.positionLocked ? '已锁位置' : '可拖动'}</span>
            </button>
            <button
              type="button"
              data-testid="subtitle-random-template-quick-btn"
              onClick={handleGenerateRandom}
              className="inline-flex items-center gap-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 px-2 py-0.5 text-[10px] font-medium text-sky-200 transition-colors"
              title="智能随机生成高对比、鲜明不刺眼的精致字幕模板"
            >
              <Shuffle className="h-2.5 w-2.5" />
              <span>随机灵感</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Feedback Notice */}
      {fontNotice && (
        <div
          className={`rounded-lg border px-2.5 py-1 text-[10px] ${
            fontNotice.ok
              ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
              : 'bg-rose-500/15 border-rose-400/30 text-rose-200'
          }`}
        >
          {fontNotice.text}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-900/90 border border-white/10 p-0.5">
        {(
          [
            ['templates', '模板', Shuffle],
            ['size_pos', '字号位置', Move],
            ['fonts', '字体库', Type],
            ['colors', '配色描边', Palette],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              data-testid={`subtitle-style-tab-${id}`}
              onClick={() => setSection(id)}
              className={`inline-flex items-center justify-center gap-1 rounded-md py-1 text-[10.5px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white/15 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3 w-3 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Templates + Smart Random Generator */}
      {section === 'templates' && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="subtitle-generate-random-btn"
              onClick={handleGenerateRandom}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 py-1.5 px-2.5 text-[11px] font-medium text-sky-100 transition-colors"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>随机生成精致护眼模板</span>
            </button>
            <button
              type="button"
              onClick={handleSaveCurrentTemplate}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800/90 hover:bg-slate-700/90 border border-white/10 py-1.5 px-2.5 text-[11px] font-medium text-slate-200 transition-colors shrink-0"
              title="收藏当前样式到我的模板"
            >
              <Bookmark className="h-3.5 w-3.5" />
              <span>收藏</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {CURATED_SUBTITLE_TEMPLATES.map((tpl) => {
              const { merged, cardCss, shadow, strokeCss } = renderTemplateSwatchLineStyle(tpl);
              const active = style.activeTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className={`flex flex-col items-stretch gap-1 rounded-xl border p-2 text-left transition-all ${
                    active
                      ? 'bg-emerald-500/15 border-emerald-400/50 ring-1 ring-emerald-400/30'
                      : 'bg-slate-900/75 border-white/10 hover:bg-slate-800/80'
                  }`}
                >
                  <div
                    className="flex items-center justify-center rounded-lg h-10 px-1.5 overflow-hidden"
                    style={{
                      background:
                        'linear-gradient(135deg, rgba(19,28,42,0.95), rgba(40,34,46,0.95))',
                    }}
                  >
                    <div
                      style={{
                        backgroundColor: cardCss.backgroundColor,
                        borderRadius: `${Math.min(14, merged.bgRadiusPx)}px`,
                        padding: '2px 7px',
                        border: cardCss.border,
                        lineHeight: 1.2,
                        textAlign: 'center',
                      }}
                    >
                      <div
                        className="text-[10.5px] whitespace-nowrap"
                        style={{
                          color: merged.primaryColor,
                          fontWeight: merged.fontWeight,
                          textShadow: shadow,
                          WebkitTextStroke: strokeCss,
                          paintOrder: 'stroke fill',
                        }}
                      >
                        双语字幕预览
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10.5px] font-medium text-slate-100 truncate">
                      {tpl.name}
                    </span>
                    {active && <Check className="h-3 w-3 text-emerald-300 shrink-0" />}
                  </div>
                  <span className="text-[9px] text-slate-400 truncate">{tpl.desc}</span>
                </button>
              );
            })}
          </div>

          {savedTemplates.length > 0 && (
            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>我的收藏模板（{savedTemplates.length}/{MAX_SAVED_TEMPLATES}）</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {savedTemplates.map((tpl) => {
                  const { merged, cardCss, shadow, strokeCss } = renderTemplateSwatchLineStyle(tpl);
                  const active = style.activeTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`group relative flex flex-col gap-1 rounded-xl border p-2 transition-colors ${
                        active
                          ? 'bg-sky-500/15 border-sky-400/50'
                          : 'bg-slate-900/65 border-white/10 hover:bg-slate-800/75'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => applyTemplate(tpl)}
                        className="flex flex-col items-stretch gap-1 text-left"
                      >
                        <div
                          className="flex items-center justify-center rounded-lg h-8 px-1 overflow-hidden"
                          style={{
                            background: 'linear-gradient(135deg, #151e2c, #272231)',
                          }}
                        >
                          <div
                            style={{
                              backgroundColor: cardCss.backgroundColor,
                              borderRadius: `${Math.min(12, merged.bgRadiusPx)}px`,
                              padding: '1.5px 6px',
                              border: cardCss.border,
                            }}
                          >
                            <span
                              className="text-[10px] whitespace-nowrap"
                              style={{
                                color: merged.primaryColor,
                                fontWeight: merged.fontWeight,
                                textShadow: shadow,
                                WebkitTextStroke: strokeCss,
                                paintOrder: 'stroke fill',
                              }}
                            >
                              字幕样本
                            </span>
                          </div>
                        </div>
                        <span className="text-[10px] font-medium text-slate-100 truncate pr-4">
                          {tpl.name}
                        </span>
                        <span className="text-[9px] text-slate-400 truncate">{tpl.desc}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedTemplate(tpl.id)}
                        aria-label={`删除模板 ${tpl.name}`}
                        className="absolute bottom-1.5 right-1.5 rounded p-1 text-slate-500 hover:text-rose-300 hover:bg-white/10 transition-colors"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Dual Font Sizes, Line Height, Spacing, Position & Lock */}
      {section === 'size_pos' && (
        <div className="space-y-2.5">
          <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5 space-y-2">
            <div className="flex items-center justify-between text-[10px] text-slate-300 font-medium">
              <span className="inline-flex items-center gap-1">
                <Sliders className="h-3 w-3 text-emerald-300" />
                双字幕字号与行距
              </span>
            </div>

            <StyleSlider
              label="主字幕 / 中文大小"
              value={style.zhFontSizePx}
              min={12}
              max={34}
              step={1}
              display={`${style.zhFontSizePx}px`}
              onChange={(v) => patch({ zhFontSizePx: v })}
            />
            <StyleSlider
              label="副字幕 / 日文大小"
              value={style.jaFontSizePx}
              min={10}
              max={28}
              step={1}
              display={`${style.jaFontSizePx}px`}
              onChange={(v) => patch({ jaFontSizePx: v })}
            />
            <StyleSlider
              label="行高"
              value={style.lineHeight}
              min={1.15}
              max={1.85}
              step={0.05}
              display={style.lineHeight.toFixed(2)}
              onChange={(v) => patch({ lineHeight: Number(v.toFixed(2)) })}
            />
            <StyleSlider
              label="双语行间距"
              value={style.lineGapPx}
              min={0}
              max={12}
              step={1}
              display={`${style.lineGapPx}px`}
              onChange={(v) => patch({ lineGapPx: v })}
            />
            <StyleSlider
              label="字间距"
              value={style.letterSpacingEm}
              min={0}
              max={0.12}
              step={0.005}
              display={`${style.letterSpacingEm.toFixed(3)}em`}
              onChange={(v) => patch({ letterSpacingEm: Number(v.toFixed(3)) })}
            />

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="inline-flex items-center rounded-md bg-slate-950/80 border border-white/10 p-0.5">
                {([400, 500, 600, 700] as SubtitleFontWeight[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => patch({ fontWeight: w })}
                    className={`px-2 py-0.5 rounded text-[9.5px] tabular-nums transition-colors ${
                      style.fontWeight === w
                        ? 'bg-emerald-500/25 text-emerald-200 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => patch({ italic: !style.italic })}
                className={`px-2 py-0.5 rounded-md border text-[10px] italic transition-colors ${
                  style.italic
                    ? 'bg-sky-500/25 border-sky-400/40 text-sky-200'
                    : 'bg-slate-950/80 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                斜体
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-300 font-medium">
                <Move className="h-3 w-3 text-sky-300" />
                位置与锁定
              </span>
              <button
                type="button"
                onClick={() => patch({ positionLocked: !style.positionLocked })}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9.5px] font-medium transition-colors ${
                  style.positionLocked
                    ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                    : 'bg-slate-800 border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {style.positionLocked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
                {style.positionLocked ? '已锁定' : '未锁定'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ['顶部', 50, 16],
                  ['居中', 50, 50],
                  ['靠下', 50, 74],
                  ['底部', 50, 86],
                ] as const
              ).map(([label, px, py]) => (
                <button
                  key={label}
                  type="button"
                  disabled={style.positionLocked}
                  onClick={() => patch({ posXPercent: px, posYPercent: py })}
                  className={`rounded-md border py-1 text-[10px] transition-colors ${
                    Math.abs(style.posXPercent - px) < 2 && Math.abs(style.posYPercent - py) < 2
                      ? 'bg-sky-500/25 border-sky-400/45 text-sky-100'
                      : style.positionLocked
                        ? 'bg-slate-950/40 border-white/5 text-slate-600 cursor-not-allowed'
                        : 'bg-slate-950/70 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <StyleSlider
              label="垂直位置 (Y)"
              value={style.posYPercent}
              min={8}
              max={92}
              step={1}
              display={`${Math.round(style.posYPercent)}%`}
              disabled={style.positionLocked}
              onChange={(v) => patch({ posYPercent: v })}
            />
            <StyleSlider
              label="水平位置 (X)"
              value={style.posXPercent}
              min={10}
              max={90}
              step={1}
              display={`${Math.round(style.posXPercent)}%`}
              disabled={style.positionLocked}
              onChange={(v) => patch({ posXPercent: v })}
            />
            <StyleSlider
              label="字幕最大宽度"
              value={style.maxWidthPercent}
              min={50}
              max={96}
              step={2}
              display={`${style.maxWidthPercent}%`}
              onChange={(v) => patch({ maxWidthPercent: v })}
            />

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="inline-flex items-center rounded-md bg-slate-950/80 border border-white/10 p-0.5">
                {(
                  [
                    ['left', AlignLeft, '左对齐'],
                    ['center', AlignCenter, '居中'],
                    ['right', AlignRight, '右对齐'],
                  ] as [SubtitleTextAlign, typeof AlignCenter, string][]
                ).map(([align, Icon, title]) => (
                  <button
                    key={align}
                    type="button"
                    title={title}
                    onClick={() => patch({ textAlign: align })}
                    className={`p-1 rounded transition-colors ${
                      style.textAlign === align
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  patch({
                    posXPercent: DEFAULT_SUBTITLE_STYLE.posXPercent,
                    posYPercent: DEFAULT_SUBTITLE_STYLE.posYPercent,
                    maxWidthPercent: DEFAULT_SUBTITLE_STYLE.maxWidthPercent,
                    textAlign: DEFAULT_SUBTITLE_STYLE.textAlign,
                    positionLocked: false,
                  })
                }
                className="inline-flex items-center gap-1 rounded-md bg-white/5 hover:bg-white/10 px-2 py-1 text-[10px] text-slate-300 transition-colors"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                恢复默认位置
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Font Styles, Free Online Font Library & Custom Local Import */}
      {section === 'fonts' && (
        <div className="space-y-2.5">
          {/* Custom Import Button */}
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              className="hidden"
              onChange={handleImportFontFile}
            />
            <button
              type="button"
              data-testid="subtitle-import-font-btn"
              disabled={importingFont}
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 py-1.5 px-2.5 text-[11px] font-medium text-emerald-100 transition-colors disabled:opacity-60"
            >
              {importingFont ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>导入本地字体 (.ttf / .otf / .woff2)</span>
            </button>
          </div>

          {/* System Built-in Fonts */}
          <div className="space-y-1">
            <div className="text-[10px] text-slate-400 font-medium">系统内置（即时切换 · 零占用）</div>
            <div className="grid grid-cols-2 gap-1.5">
              {SYSTEM_SUBTITLE_FONTS.map((font) => {
                const active = style.fontFamilyId === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => patch({ fontFamilyId: font.id })}
                    className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100'
                        : 'bg-slate-900/70 border-white/10 text-slate-200 hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] truncate" style={{ fontFamily: font.cssFamily }}>
                        {font.name}
                      </div>
                      <div className="text-[9px] text-slate-400 truncate">{font.subtitle}</div>
                    </div>
                    {active && <Check className="h-3 w-3 text-emerald-300 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Imported Custom Fonts */}
          {customFonts.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] text-slate-400 font-medium">
                已导入自定义字体（{customFonts.length}）
              </div>
              <div className="space-y-1">
                {customFonts.map((font) => {
                  const active = style.fontFamilyId === font.id;
                  const sizeMb = (font.sizeBytes / (1024 * 1024)).toFixed(1);
                  return (
                    <div
                      key={font.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 transition-colors ${
                        active
                          ? 'bg-emerald-500/18 border-emerald-400/45'
                          : 'bg-slate-900/70 border-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => patch({ fontFamilyId: font.id })}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div
                          className="text-[11px] text-slate-100 truncate"
                          style={{ fontFamily: font.cssFamily }}
                        >
                          {font.name}
                        </div>
                        <div className="text-[9px] text-slate-400 truncate tabular-nums">
                          本地导入 · {sizeMb}MB
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => patch({ fontFamilyId: font.id })}
                          className={`rounded px-2 py-0.5 text-[9.5px] font-medium transition-colors ${
                            active
                              ? 'bg-emerald-500/25 text-emerald-200'
                              : 'bg-white/10 text-slate-200 hover:bg-white/20'
                          }`}
                        >
                          {active ? '使用中' : '切换'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCustomFont(font.id)}
                          aria-label={`删除字体 ${font.name}`}
                          className="rounded p-1 text-slate-400 hover:text-rose-300 hover:bg-white/10 transition-colors"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Free Open-Source Online Font Library */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] text-slate-400">
              <span className="font-medium">免费开源字体库（按需分片缓存 · 可离线复用）</span>
            </div>
            <div className="space-y-1">
              {ONLINE_FREE_FONT_LIBRARY.map((font) => {
                const downloaded = downloadedOnlineFontIds.includes(font.id);
                const active = style.fontFamilyId === font.id;
                const loading = downloadingFontId === font.id;
                return (
                  <div
                    key={font.id}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 transition-colors ${
                      active
                        ? 'bg-sky-500/18 border-sky-400/45'
                        : 'bg-slate-900/70 border-white/10 hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="text-[11px] font-medium text-slate-100 truncate"
                          style={downloaded ? { fontFamily: font.cssFamily } : undefined}
                        >
                          {font.name}
                        </span>
                        <span className="text-[9px] text-slate-500 shrink-0">
                          {font.langHint === 'ja' ? '日文' : font.langHint === 'zh' ? '中文' : '中日'}
                        </span>
                      </div>
                      <div className="text-[9px] text-slate-400 truncate">
                        {font.subtitle} · {font.license}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleDownloadOrUseOnlineFont(font.id)}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9.5px] font-medium transition-colors ${
                          active
                            ? 'bg-sky-500/25 border-sky-400/45 text-sky-100'
                            : downloaded
                              ? 'bg-white/10 border-white/15 text-slate-200 hover:bg-white/20'
                              : 'bg-sky-500/15 border-sky-400/35 text-sky-200 hover:bg-sky-500/25'
                        }`}
                      >
                        {loading ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        ) : active ? (
                          <Check className="h-2.5 w-2.5" />
                        ) : downloaded ? null : (
                          <Download className="h-2.5 w-2.5" />
                        )}
                        <span>{loading ? '下载中' : active ? '使用中' : downloaded ? '切换' : '下载'}</span>
                      </button>
                      {downloaded && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveOnlineFont(font.id)}
                          aria-label={`清理字体缓存 ${font.name}`}
                          title="清理本地缓存"
                          className="rounded p-1 text-slate-400 hover:text-rose-300 hover:bg-white/10 transition-colors"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Colors, Background & Stroke Effects */}
      {section === 'colors' && (
        <div className="space-y-2.5">
          {/* Text & Karaoke Colors */}
          <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5 space-y-2">
            <ColorRow
              label="主字幕 / 中文颜色"
              value={style.primaryColor}
              swatches={PRIMARY_COLOR_SWATCHES}
              onChange={(hex) => patch({ primaryColor: hex, activeTemplateId: null })}
            />
            <ColorRow
              label="副字幕 / 日文颜色"
              value={style.secondaryColor}
              swatches={SECONDARY_COLOR_SWATCHES}
              onChange={(hex) => patch({ secondaryColor: hex, activeTemplateId: null })}
            />
            <ColorRow
              label="KTV 高亮颜色"
              value={style.karaokeLitColor}
              swatches={KARAOKE_COLOR_SWATCHES}
              onChange={(hex) =>
                patch({
                  karaokeLitColor: hex,
                  karaokeActiveColor: hex,
                  activeTemplateId: null,
                })
              }
            />
          </div>

          {/* Background Style */}
          <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5 space-y-2">
            <div className="flex items-center justify-between text-[10px] text-slate-300 font-medium">
              <span>背景底框</span>
              <span className="text-[9px] text-slate-500">轻磨砂仅按需开启，更省电</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ['none', '无底框'],
                  ['box', '圆角框'],
                  ['pill', '胶囊'],
                  ['frost', '轻磨砂'],
                ] as [SubtitleBgMode, string][]
              ).map(([bm, label]) => (
                <button
                  key={bm}
                  type="button"
                  onClick={() =>
                    patch({
                      bgMode: bm,
                      bgOpacity: bm === 'none' ? 0 : Math.max(0.6, style.bgOpacity || 0.78),
                      bgRadiusPx: bm === 'pill' ? 22 : bm === 'box' ? 12 : style.bgRadiusPx,
                      activeTemplateId: null,
                    })
                  }
                  className={`rounded-md border py-1 text-[10px] font-medium transition-colors ${
                    style.bgMode === bm
                      ? 'bg-emerald-500/25 border-emerald-400/45 text-emerald-100'
                      : 'bg-slate-950/70 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {style.bgMode !== 'none' && (
              <>
                <ColorRow
                  label="底框颜色"
                  value={style.bgColor}
                  swatches={BG_COLOR_SWATCHES}
                  onChange={(hex) => patch({ bgColor: hex, activeTemplateId: null })}
                />
                <StyleSlider
                  label="背景不透明度"
                  value={style.bgOpacity}
                  min={0.1}
                  max={0.92}
                  step={0.02}
                  display={`${Math.round(style.bgOpacity * 100)}%`}
                  onChange={(v) => patch({ bgOpacity: Number(v.toFixed(2)), activeTemplateId: null })}
                />
                <StyleSlider
                  label="底框圆角"
                  value={style.bgRadiusPx}
                  min={0}
                  max={26}
                  step={1}
                  display={`${style.bgRadiusPx}px`}
                  onChange={(v) => patch({ bgRadiusPx: v, activeTemplateId: null })}
                />
                <StyleSlider
                  label="内边距 (左右)"
                  value={style.bgPaddingX}
                  min={4}
                  max={28}
                  step={1}
                  display={`${style.bgPaddingX}px`}
                  onChange={(v) => patch({ bgPaddingX: v, activeTemplateId: null })}
                />
                <StyleSlider
                  label="细边框不透明度"
                  value={style.bgBorderOpacity}
                  min={0}
                  max={0.5}
                  step={0.02}
                  display={`${Math.round(style.bgBorderOpacity * 100)}%`}
                  onChange={(v) =>
                    patch({
                      bgBorderWidth: v > 0.01 ? 1 : 0,
                      bgBorderOpacity: Number(v.toFixed(2)),
                      activeTemplateId: null,
                    })
                  }
                />
              </>
            )}
          </div>

          {/* Stroke & Shadow */}
          <div className="rounded-xl bg-slate-900/70 border border-white/10 p-2.5 space-y-2">
            <div className="text-[10px] text-slate-300 font-medium">文字描边与阴影</div>
            <StyleSlider
              label="描边粗细"
              value={style.strokeWidthPx}
              min={0}
              max={3.5}
              step={0.1}
              display={`${style.strokeWidthPx.toFixed(1)}px`}
              onChange={(v) => patch({ strokeWidthPx: Number(v.toFixed(1)), activeTemplateId: null })}
            />
            {style.strokeWidthPx > 0 && (
              <ColorRow
                label="描边颜色"
                value={style.strokeColor}
                swatches={['#090B0E', '#120E0A', '#08121E', '#18181B', '#312E81', '#F2EFE6']}
                onChange={(hex) => patch({ strokeColor: hex, activeTemplateId: null })}
              />
            )}
            <StyleSlider
              label="柔和阴影"
              value={style.shadowIntensity}
              min={0}
              max={1}
              step={0.05}
              display={`${Math.round(style.shadowIntensity * 100)}%`}
              onChange={(v) => patch({ shadowIntensity: Number(v.toFixed(2)), activeTemplateId: null })}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_SUBTITLE_STYLE })}
              className="inline-flex items-center gap-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 px-2.5 py-1 text-[10px] text-slate-300 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              重置全部默认样式
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface StyleSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

const StyleSlider: React.FC<StyleSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  display,
  disabled,
  onChange,
}) => (
  <div className={`space-y-0.5 ${disabled ? 'opacity-50' : ''}`}>
    <div className="flex items-center justify-between text-[9.5px]">
      <span className="text-slate-300">{label}</span>
      <span className="font-mono tabular-nums text-sky-300">{display}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-1.5 accent-emerald-400 cursor-pointer disabled:cursor-not-allowed"
    />
  </div>
);

interface ColorRowProps {
  label: string;
  value: string;
  swatches: string[];
  onChange: (hex: string) => void;
}

const ColorRow: React.FC<ColorRowProps> = ({ label, value, swatches, onChange }) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-[9.5px] text-slate-300 shrink-0">{label}</span>
    <div className="flex items-center gap-1 flex-wrap justify-end">
      {swatches.map((hex) => {
        const active = value.toUpperCase() === hex.toUpperCase();
        return (
          <button
            key={hex}
            type="button"
            onClick={() => onChange(hex)}
            aria-label={`${label} ${hex}`}
            className={`h-4.5 w-4.5 rounded-full border transition-transform ${
              active ? 'scale-110 border-white ring-1 ring-emerald-400' : 'border-white/25 hover:scale-105'
            }`}
            style={{ backgroundColor: hex }}
          />
        );
      })}
      <label
        className="relative h-4.5 w-4.5 rounded-full border border-white/35 overflow-hidden cursor-pointer shrink-0"
        title="自定义取色"
        style={{ background: 'conic-gradient(#f87171, #facc15, #4ade80, #38bdf8, #a78bfa, #f87171)' }}
      >
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="absolute inset-0 opacity-0 cursor-pointer"
        />
      </label>
    </div>
  </div>
);
