import { createRenderEffect, createRoot, createSignal, flush } from 'solid-js';
import type { KaraokeProgressState, SubtitleDisplayMode, SubtitleFontSize } from '../lib/liveSubtitle';
import {
  buildSubtitleCardInlineStyle,
  buildSubtitleTextShadow,
  DEFAULT_SUBTITLE_STYLE,
  type SubtitleStyleConfig,
} from '../lib/subtitleStyle';
import { SYSTEM_SUBTITLE_FONTS } from '../lib/subtitleFonts';

export interface SolidSubtitleOverlaySnapshot {
  visible: boolean;
  ja: string;
  zh: string;
  mode: SubtitleDisplayMode;
  fontSize: SubtitleFontSize;
  karaokeEnabled: boolean;
  karaoke: KaraokeProgressState | null;
  bottomClass: 'bottom-3' | 'bottom-12' | 'bottom-4';
  previewMode: boolean;
  styleConfig: SubtitleStyleConfig;
}

export interface SolidSubtitleOverlayStore {
  setCaption: (ja: string, zh: string) => void;
  setVisible: (visible: boolean) => void;
  setKaraokeTick: (
    visible: boolean,
    ja: string,
    zh: string,
    karaoke: KaraokeProgressState | null
  ) => void;
  setKaraoke: (karaoke: KaraokeProgressState | null) => void;
  setDisplayConfig: (cfg: {
    mode: SubtitleDisplayMode;
    fontSize: SubtitleFontSize;
    karaokeEnabled: boolean;
    bottomClass: 'bottom-3' | 'bottom-12' | 'bottom-4';
  }) => void;
  setStyleConfig: (style: SubtitleStyleConfig, fontFamilyCss?: string) => void;
  setPreviewMode: (preview: boolean) => void;
  setOnPositionCommit: (cb: ((posXPercent: number, posYPercent: number) => void) | null) => void;
  getSnapshot: () => SolidSubtitleOverlaySnapshot;
  mount: (container: HTMLElement) => () => void;
  dispose: () => void;
}

const PREVIEW_SAMPLE_ZH = '今天天气真不错，一起去散步吧';
const PREVIEW_SAMPLE_JA = '今日はいい天気ですね 散歩に行きましょう';
const PREVIEW_SAMPLE_KARAOKE: KaraokeProgressState = {
  charProgress: 9.5,
  litCount: 9,
  activeIndex: 9,
  activeFraction: 0.5,
  fillRatio: 0.45,
};

/**
 * Fine-grained SolidJS 2.0 reactive store + zero-VDOM DOM island for the 60fps
 * live bilingual & KTV karaoke subtitle overlay with custom styling and
 * compositor-only drag-to-reposition.
 */
export function createSolidSubtitleOverlayStore(): SolidSubtitleOverlayStore {
  let rootDispose: (() => void) | null = null;
  let onPositionCommit: ((posXPercent: number, posYPercent: number) => void) | null = null;

  const signals = createRoot((dispose) => {
    rootDispose = dispose;
    const [visible, setVisible] = createSignal(false);
    const [ja, setJa] = createSignal('');
    const [zh, setZh] = createSignal('');
    const [mode, setMode] = createSignal<SubtitleDisplayMode>('bilingual');
    const [fontSize, setFontSize] = createSignal<SubtitleFontSize>('md');
    const [karaokeEnabled, setKaraokeEnabled] = createSignal(true);
    const [karaoke, setKaraoke] = createSignal<KaraokeProgressState | null>(null);
    const [bottomClass, setBottomClass] = createSignal<'bottom-3' | 'bottom-12' | 'bottom-4'>(
      'bottom-4'
    );
    const [previewMode, setPreviewMode] = createSignal(false);
    const [styleConfig, setStyleConfig] = createSignal<SubtitleStyleConfig>({
      ...DEFAULT_SUBTITLE_STYLE,
    });
    const [fontFamilyCss, setFontFamilyCss] = createSignal<string>(
      SYSTEM_SUBTITLE_FONTS[0].cssFamily
    );

    return {
      visible,
      setVisible,
      ja,
      setJa,
      zh,
      setZh,
      mode,
      setMode,
      fontSize,
      setFontSize,
      karaokeEnabled,
      setKaraokeEnabled,
      karaoke,
      setKaraoke,
      bottomClass,
      setBottomClass,
      previewMode,
      setPreviewMode,
      styleConfig,
      setStyleConfig,
      fontFamilyCss,
      setFontFamilyCss,
    };
  });

  function mount(container: HTMLElement): () => void {
    let mountDispose: (() => void) | null = null;

    createRoot((dispose) => {
      mountDispose = dispose;

      const rootEl = document.createElement('div');
      rootEl.setAttribute('data-testid', 'web-live-subtitle-overlay');
      rootEl.setAttribute('data-renderer', 'solid-js');
      rootEl.style.position = 'absolute';
      rootEl.style.zIndex = '15';
      rootEl.style.display = 'none';
      rootEl.style.willChange = 'transform';

      const cardEl = document.createElement('div');
      cardEl.style.display = 'inline-block';
      cardEl.style.boxSizing = 'border-box';
      cardEl.style.transition = 'box-shadow 120ms ease, outline-color 120ms ease';

      const primaryLine = document.createElement('div');
      const secondaryLine = document.createElement('div');
      const jaOnlyLine = document.createElement('div');

      const dragBadge = document.createElement('div');
      dragBadge.style.position = 'absolute';
      dragBadge.style.top = '-20px';
      dragBadge.style.left = '50%';
      dragBadge.style.transform = 'translateX(-50%)';
      dragBadge.style.padding = '1px 6px';
      dragBadge.style.borderRadius = '6px';
      dragBadge.style.backgroundColor = 'rgba(15,23,42,0.88)';
      dragBadge.style.color = '#E2E8F0';
      dragBadge.style.fontSize = '10px';
      dragBadge.style.fontWeight = '500';
      dragBadge.style.whiteSpace = 'nowrap';
      dragBadge.style.pointerEvents = 'none';
      dragBadge.style.display = 'none';
      dragBadge.style.fontVariantNumeric = 'tabular-nums';

      cardEl.appendChild(primaryLine);
      cardEl.appendChild(secondaryLine);
      cardEl.appendChild(jaOnlyLine);
      rootEl.appendChild(dragBadge);
      rootEl.appendChild(cardEl);
      container.replaceChildren(rootEl);

      // Direct compositor-only drag handling (zero React re-renders while dragging)
      let draggingPointerId: number | null = null;
      let dragStartX = 0;
      let dragStartY = 0;
      let startPosX = 50;
      let startPosY = 86;
      let currentDragX = 50;
      let currentDragY = 86;
      let parentWidth = 1;
      let parentHeight = 1;

      const onPointerDown = (e: PointerEvent) => {
        const cfg = signals.styleConfig();
        if (cfg.positionLocked) return;
        const parent = rootEl.parentElement?.parentElement || rootEl.parentElement;
        if (!parent) return;
        const rect = parent.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 40) return;

        e.stopPropagation();
        draggingPointerId = e.pointerId;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        startPosX = cfg.posXPercent;
        startPosY = cfg.posYPercent;
        currentDragX = startPosX;
        currentDragY = startPosY;
        parentWidth = rect.width;
        parentHeight = rect.height;

        try {
          rootEl.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        rootEl.style.cursor = 'grabbing';
        cardEl.style.outline = '1px dashed rgba(56,189,248,0.75)';
        cardEl.style.outlineOffset = '2px';
        dragBadge.style.display = 'block';
        dragBadge.textContent = `${Math.round(currentDragX)}% · ${Math.round(currentDragY)}%`;
      };

      const onPointerMove = (e: PointerEvent) => {
        if (draggingPointerId !== e.pointerId) return;
        e.stopPropagation();
        const dxPct = ((e.clientX - dragStartX) / parentWidth) * 100;
        const dyPct = ((e.clientY - dragStartY) / parentHeight) * 100;
        currentDragX = Math.max(10, Math.min(90, startPosX + dxPct));
        currentDragY = Math.max(8, Math.min(92, startPosY + dyPct));
        rootEl.style.left = `${currentDragX.toFixed(1)}%`;
        rootEl.style.top = `${currentDragY.toFixed(1)}%`;
        dragBadge.textContent = `${Math.round(currentDragX)}% · ${Math.round(currentDragY)}%`;
      };

      const finishDrag = (e: PointerEvent) => {
        if (draggingPointerId !== e.pointerId) return;
        e.stopPropagation();
        try {
          rootEl.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        draggingPointerId = null;
        rootEl.style.cursor = signals.styleConfig().positionLocked ? 'default' : 'grab';
        cardEl.style.outline = signals.previewMode() && !signals.styleConfig().positionLocked
          ? '1px dashed rgba(56,189,248,0.4)'
          : 'none';
        dragBadge.style.display = 'none';

        const nextX = Number(currentDragX.toFixed(1));
        const nextY = Number(currentDragY.toFixed(1));
        signals.setStyleConfig({
          ...signals.styleConfig(),
          posXPercent: nextX,
          posYPercent: nextY,
        });
        onPositionCommit?.(nextX, nextY);
      };

      rootEl.addEventListener('pointerdown', onPointerDown);
      rootEl.addEventListener('pointermove', onPointerMove);
      rootEl.addEventListener('pointerup', finishDrag);
      rootEl.addEventListener('pointercancel', finishDrag);

      // Cached per-character <span> pool so 60fps karaoke ticks never rebuild DOM nodes
      let cachedSecondaryText = '';
      let secondaryCharSpans: HTMLSpanElement[] = [];
      let cachedJaOnlyText = '';
      let jaOnlyCharSpans: HTMLSpanElement[] = [];

      const syncCharPool = (
        host: HTMLDivElement,
        text: string,
        useSpans: boolean,
        prevText: string,
        prevSpans: HTMLSpanElement[]
      ): { text: string; spans: HTMLSpanElement[] } => {
        if (!useSpans) {
          if (prevSpans.length > 0 || host.textContent !== text) {
            host.textContent = text;
          }
          return { text, spans: [] };
        }
        if (prevText === text && prevSpans.length > 0) {
          return { text: prevText, spans: prevSpans };
        }
        const chars = Array.from(text);
        const frag = document.createDocumentFragment();
        const spans: HTMLSpanElement[] = new Array(chars.length);
        for (let i = 0; i < chars.length; i++) {
          const span = document.createElement('span');
          span.textContent = chars[i];
          frag.appendChild(span);
          spans[i] = span;
        }
        host.replaceChildren(frag);
        return { text, spans };
      };

      const paintKaraokeSpans = (
        spans: HTMLSpanElement[],
        state: KaraokeProgressState | null,
        style: SubtitleStyleConfig,
        jaOnly: boolean
      ) => {
        const unlitColor = jaOnly ? style.primaryColor : style.secondaryColor;
        const litCount = state ? state.litCount : 0;
        const activeIndex = state ? state.activeIndex : -1;
        for (let i = 0; i < spans.length; i++) {
          const span = spans[i];
          let nextColor = unlitColor;
          let nextWeight = String(style.fontWeight);
          let nextOpacity = '0.84';
          if (i < litCount) {
            nextColor = style.karaokeLitColor;
            nextWeight = String(Math.min(700, style.fontWeight + 100));
            nextOpacity = '1';
          } else if (i === activeIndex) {
            nextColor = style.karaokeActiveColor;
            nextWeight = '700';
            nextOpacity = '1';
          }
          if (span.style.color !== nextColor) span.style.color = nextColor;
          if (span.style.fontWeight !== nextWeight) span.style.fontWeight = nextWeight;
          if (span.style.opacity !== nextOpacity) span.style.opacity = nextOpacity;
        }
      };

      // Effect 1: Visibility, custom X/Y placement, and lock pointer-events
      createRenderEffect(
        () => ({
          isRealShown: signals.visible() && Boolean(signals.zh() || signals.ja()),
          isPreview: signals.previewMode(),
          cfg: signals.styleConfig(),
          btm: signals.bottomClass(),
        }),
        ({ isRealShown, isPreview, cfg, btm }) => {
          const isShown = isRealShown || isPreview;
          rootEl.style.display = isShown ? 'flex' : 'none';
          rootEl.style.justifyContent = 'center';
          rootEl.style.width = `${cfg.maxWidthPercent}%`;
          rootEl.style.left = `${cfg.posXPercent}%`;
          // Nudge up subtly only when controls are showing AND user is near bottom default
          const autoLift = btm === 'bottom-12' && cfg.posYPercent >= 80 && !isPreview ? 7 : 0;
          rootEl.style.top = `${Math.max(8, cfg.posYPercent - autoLift)}%`;
          rootEl.style.transform = 'translate(-50%, -50%)';
          rootEl.style.pointerEvents = cfg.positionLocked ? 'none' : 'auto';
          rootEl.style.touchAction = cfg.positionLocked ? 'auto' : 'none';
          rootEl.style.cursor = cfg.positionLocked ? 'default' : 'grab';
          cardEl.style.outline =
            isPreview && !cfg.positionLocked ? '1px dashed rgba(56,189,248,0.45)' : 'none';
          cardEl.style.outlineOffset = '2px';
        }
      );

      // Effect 2: Typography, colors, background, stroke & line visibility
      createRenderEffect(
        () => ({
          m: signals.mode(),
          zhText: signals.zh() || (signals.previewMode() ? PREVIEW_SAMPLE_ZH : ''),
          jaText: signals.ja() || (signals.previewMode() ? PREVIEW_SAMPLE_JA : ''),
          cfg: signals.styleConfig(),
          family: signals.fontFamilyCss(),
        }),
        ({ m, zhText, jaText, cfg, family }) => {
          const cardCss = buildSubtitleCardInlineStyle(cfg);
          cardEl.style.backgroundColor = cardCss.backgroundColor;
          cardEl.style.backdropFilter = cardCss.backdropFilter;
          (cardEl.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter =
            cardCss.backdropFilter;
          cardEl.style.borderRadius = cardCss.borderRadius;
          cardEl.style.padding = cardCss.padding;
          cardEl.style.border = cardCss.border;
          cardEl.style.boxShadow = cardCss.boxShadow;
          cardEl.style.maxWidth = '100%';
          cardEl.style.textAlign = cardCss.textAlign;
          cardEl.style.fontFamily = family;

          const textShadow = buildSubtitleTextShadow(cfg);
          const strokeCss = cfg.strokeWidthPx > 0.9 ? `${cfg.strokeWidthPx}px ${cfg.strokeColor}` : '0 transparent';
          const applyLineBase = (
            el: HTMLDivElement,
            px: number,
            color: string,
            weight: number
          ) => {
            el.style.fontSize = `${px}px`;
            el.style.lineHeight = String(cfg.lineHeight);
            el.style.letterSpacing = `${cfg.letterSpacingEm}em`;
            el.style.fontWeight = String(weight);
            el.style.fontStyle = cfg.italic ? 'italic' : 'normal';
            el.style.color = color;
            el.style.textShadow = textShadow;
            const s = el.style as CSSStyleDeclaration & {
              webkitTextStroke?: string;
              paintOrder?: string;
            };
            s.webkitTextStroke = strokeCss;
            s.paintOrder = 'stroke fill';
            el.style.wordBreak = 'break-word';
          };

          const showPrimary = (m === 'bilingual' || m === 'zh') && Boolean(zhText || jaText);
          primaryLine.style.display = showPrimary ? '' : 'none';
          if (showPrimary) {
            applyLineBase(primaryLine, cfg.zhFontSizePx, cfg.primaryColor, cfg.fontWeight);
            primaryLine.style.marginTop = '0px';
            const nextPrimary = zhText || jaText;
            if (primaryLine.textContent !== nextPrimary) {
              primaryLine.textContent = nextPrimary;
            }
          }

          const showSecondary = m === 'bilingual' && Boolean(jaText);
          secondaryLine.style.display = showSecondary ? '' : 'none';
          if (showSecondary) {
            applyLineBase(
              secondaryLine,
              cfg.jaFontSizePx,
              cfg.secondaryColor,
              Math.max(400, cfg.fontWeight - 100)
            );
            secondaryLine.style.marginTop = `${cfg.lineGapPx}px`;
          }

          const showJaOnly = m === 'ja' && Boolean(jaText || zhText);
          jaOnlyLine.style.display = showJaOnly ? '' : 'none';
          if (showJaOnly) {
            applyLineBase(jaOnlyLine, cfg.zhFontSizePx, cfg.primaryColor, cfg.fontWeight);
            jaOnlyLine.style.marginTop = '0px';
          }
        }
      );

      // Effect 3: Fine-grained 60fps karaoke highlight (touches ONLY character <span> styles)
      createRenderEffect(
        () => ({
          m: signals.mode(),
          jaText: signals.ja() || (signals.previewMode() ? PREVIEW_SAMPLE_JA : ''),
          zhText: signals.zh() || (signals.previewMode() ? PREVIEW_SAMPLE_ZH : ''),
          kEnabled: signals.karaokeEnabled(),
          kState:
            signals.karaoke() ||
            (signals.previewMode() && !signals.ja() ? PREVIEW_SAMPLE_KARAOKE : null),
          cfg: signals.styleConfig(),
        }),
        ({ m, jaText, zhText, kEnabled, kState, cfg }) => {
          const useKaraokeSpans = Boolean(kEnabled && kState && jaText);

          if (m === 'bilingual' && jaText) {
            const synced = syncCharPool(
              secondaryLine,
              jaText,
              useKaraokeSpans,
              cachedSecondaryText,
              secondaryCharSpans
            );
            cachedSecondaryText = synced.text;
            secondaryCharSpans = synced.spans;
            if (useKaraokeSpans) {
              paintKaraokeSpans(secondaryCharSpans, kState, cfg, false);
            }
          }

          if (m === 'ja' && (jaText || zhText)) {
            if (jaText) {
              const synced = syncCharPool(
                jaOnlyLine,
                jaText,
                useKaraokeSpans,
                cachedJaOnlyText,
                jaOnlyCharSpans
              );
              cachedJaOnlyText = synced.text;
              jaOnlyCharSpans = synced.spans;
              if (useKaraokeSpans) {
                paintKaraokeSpans(jaOnlyCharSpans, kState, cfg, true);
              }
            } else {
              cachedJaOnlyText = '';
              jaOnlyCharSpans = [];
              if (jaOnlyLine.textContent !== zhText) {
                jaOnlyLine.textContent = zhText;
              }
            }
          }
        }
      );

      return () => {
        rootEl.removeEventListener('pointerdown', onPointerDown);
        rootEl.removeEventListener('pointermove', onPointerMove);
        rootEl.removeEventListener('pointerup', finishDrag);
        rootEl.removeEventListener('pointercancel', finishDrag);
      };
    });

    flush();

    return () => {
      if (mountDispose) {
        mountDispose();
        mountDispose = null;
      }
      container.replaceChildren();
    };
  }

  return {
    setCaption(nextJa: string, nextZh: string) {
      signals.setJa(nextJa);
      signals.setZh(nextZh);
      flush();
    },
    setVisible(nextVisible: boolean) {
      signals.setVisible(nextVisible);
      flush();
    },
    setKaraokeTick(
      nextVisible: boolean,
      nextJa: string,
      nextZh: string,
      nextKaraoke: KaraokeProgressState | null
    ) {
      if (nextVisible && (nextJa || nextZh)) {
        if (nextJa && nextJa !== signals.ja()) signals.setJa(nextJa);
        if (nextZh && nextZh !== signals.zh()) signals.setZh(nextZh);
        signals.setKaraoke(nextKaraoke);
        signals.setVisible(true);
      } else {
        signals.setKaraoke(null);
        signals.setVisible(false);
      }
      flush();
    },
    setKaraoke(nextKaraoke: KaraokeProgressState | null) {
      signals.setKaraoke(nextKaraoke);
      flush();
    },
    setDisplayConfig(cfg) {
      signals.setMode(cfg.mode);
      signals.setFontSize(cfg.fontSize);
      signals.setKaraokeEnabled(cfg.karaokeEnabled);
      signals.setBottomClass(cfg.bottomClass);
      flush();
    },
    setStyleConfig(nextStyle, nextFontFamilyCss) {
      signals.setStyleConfig(nextStyle);
      if (nextFontFamilyCss) {
        signals.setFontFamilyCss(nextFontFamilyCss);
      }
      flush();
    },
    setPreviewMode(nextPreview) {
      signals.setPreviewMode(nextPreview);
      flush();
    },
    setOnPositionCommit(cb) {
      onPositionCommit = cb;
    },
    getSnapshot() {
      return {
        visible: signals.visible(),
        ja: signals.ja(),
        zh: signals.zh(),
        mode: signals.mode(),
        fontSize: signals.fontSize(),
        karaokeEnabled: signals.karaokeEnabled(),
        karaoke: signals.karaoke(),
        bottomClass: signals.bottomClass(),
        previewMode: signals.previewMode(),
        styleConfig: signals.styleConfig(),
      };
    },
    mount,
    dispose() {
      if (rootDispose) {
        rootDispose();
        rootDispose = null;
      }
    },
  };
}
