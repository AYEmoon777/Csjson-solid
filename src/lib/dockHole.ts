export interface DockHoleRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
  viewportWidth?: number;
  viewportHeight?: number;
}

const CORNER_SEGMENTS = 3;

function appendRoundedHolePoints(
  pts: string[],
  left: number,
  top: number,
  right: number,
  bottom: number,
  radius: number
): void {
  const maxR = Math.max(0, Math.min((right - left) / 2, (bottom - top) / 2));
  const r = Math.max(0, Math.min(maxR, radius));
  if (r <= 0.5) {
    pts.push(
      `${left.toFixed(1)}px ${top.toFixed(1)}px`,
      `${right.toFixed(1)}px ${top.toFixed(1)}px`,
      `${right.toFixed(1)}px ${bottom.toFixed(1)}px`,
      `${left.toFixed(1)}px ${bottom.toFixed(1)}px`,
      `${left.toFixed(1)}px ${top.toFixed(1)}px`
    );
    return;
  }

  const pushArc = (cx: number, cy: number, startRad: number, endRad: number) => {
    for (let i = 0; i <= CORNER_SEGMENTS; i++) {
      const a = startRad + ((endRad - startRad) * i) / CORNER_SEGMENTS;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      pts.push(`${px.toFixed(1)}px ${py.toFixed(1)}px`);
    }
  };

  // Trace rounded hole clockwise (NOT clamped to container edges so straddling arcs stay exact)
  pushArc(left + r, top + r, Math.PI, Math.PI * 1.5);
  pushArc(right - r, top + r, Math.PI * 1.5, Math.PI * 2);
  pushArc(right - r, bottom - r, 0, Math.PI * 0.5);
  pushArc(left + r, bottom - r, Math.PI * 0.5, Math.PI);
  pts.push(`${left.toFixed(1)}px ${(top + r).toFixed(1)}px`);
}

/**
 * Builds an `evenodd` CSS `clip-path: polygon(...)` string in the target element's OWN
 * local border-box coordinate space (0,0 .. boxWidth,boxHeight).
 * Returns 'none' if the hole is empty or does not intersect the target element's box.
 */
export function buildDockHoleClipPath(hole: DockHoleRect | null): string {
  if (!hole || hole.width <= 2 || hole.height <= 2) return 'none';
  const boxW = Math.max(
    1,
    Math.round(hole.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 0))
  );
  const boxH = Math.max(
    1,
    Math.round(hole.viewportHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 0))
  );
  const left = hole.x;
  const top = hole.y;
  const right = hole.x + hole.width;
  const bottom = hole.y + hole.height;

  // Fast skip if hole lies completely outside this element's box
  if (right <= 0 || bottom <= 0 || left >= boxW || top >= boxH) {
    return 'none';
  }

  const pts: string[] = [
    '0px 0px',
    `${boxW}px 0px`,
    `${boxW}px ${boxH}px`,
    `0px ${boxH}px`,
    '0px 0px',
  ];
  appendRoundedHolePoints(pts, left, top, right, bottom, hole.radius ?? 0);
  pts.push('0px 0px');
  return `polygon(evenodd, ${pts.join(', ')})`;
}

/**
 * Computes the hole rect translated into an element's own local border-box coordinate space.
 * Returns null if the element does not overlap the viewport-space hole at all.
 */
export function toLocalElementHole(
  hole: { x: number; y: number; width: number; height: number; radius?: number },
  elementRect: { left: number; top: number; width: number; height: number }
): DockHoleRect | null {
  if (elementRect.width <= 1 || elementRect.height <= 1 || hole.width <= 2 || hole.height <= 2) {
    return null;
  }
  const localX = hole.x - elementRect.left;
  const localY = hole.y - elementRect.top;
  if (
    localX + hole.width <= 0 ||
    localY + hole.height <= 0 ||
    localX >= elementRect.width ||
    localY >= elementRect.height
  ) {
    return null;
  }
  return {
    x: localX,
    y: localY,
    width: hole.width,
    height: hole.height,
    radius: hole.radius ?? 0,
    viewportWidth: elementRect.width,
    viewportHeight: elementRect.height,
  };
}

let activeHole: DockHoleRect | null = null;
let isHoleDragging = false;
let cachedTargets: Array<{ el: HTMLElement; rect: DOMRect }> | null = null;
const lastClipByEl = new WeakMap<HTMLElement, string>();

function captureHoleTargets(): Array<{ el: HTMLElement; rect: DOMRect }> {
  if (typeof document === 'undefined') return [];
  const targets = document.querySelectorAll<HTMLElement>('[data-sf-hole-target="true"]');
  const list: Array<{ el: HTMLElement; rect: DOMRect }> = [];
  for (let i = 0; i < targets.length; i++) {
    const el = targets[i];
    list.push({ el, rect: el.getBoundingClientRect() });
  }
  return list;
}

function clearAllElementClips(): void {
  if (typeof document === 'undefined') return;
  const targets = document.querySelectorAll<HTMLElement>('[data-sf-hole-target="true"]');
  for (let i = 0; i < targets.length; i++) {
    const el = targets[i];
    if (lastClipByEl.get(el) !== '') {
      el.style.clipPath = '';
      el.style.removeProperty('-webkit-clip-path');
      lastClipByEl.set(el, '');
    }
  }
}

function applyClipToElement(el: HTMLElement, rect: DOMRect, hole: DockHoleRect): void {
  const localHole = toLocalElementHole(hole, rect);
  const nextClip = localHole ? buildDockHoleClipPath(localHole) : 'none';
  const stored = nextClip === 'none' ? '' : nextClip;
  if (lastClipByEl.get(el) === stored) return;
  el.style.clipPath = stored;
  if (stored) {
    el.style.setProperty('-webkit-clip-path', stored);
  } else {
    el.style.removeProperty('-webkit-clip-path');
  }
  lastClipByEl.set(el, stored);
}

function syncElementClips(hole: DockHoleRect): void {
  if (typeof document === 'undefined') return;
  if (isHoleDragging && cachedTargets) {
    for (let i = 0; i < cachedTargets.length; i++) {
      const entry = cachedTargets[i];
      applyClipToElement(entry.el, entry.rect, hole);
    }
    return;
  }
  const targets = document.querySelectorAll<HTMLElement>('[data-sf-hole-target="true"]');
  for (let i = 0; i < targets.length; i++) {
    const el = targets[i];
    applyClipToElement(el, el.getBoundingClientRect(), hole);
  }
}

/**
 * Caches all `[data-sf-hole-target="true"]` elements and their bounding rects once at drag start
 * (eliminating per-frame forced layout reflows) and pauses expensive TopBar backdrop blur while dragging.
 */
export function beginDockHoleDrag(): void {
  if (typeof document === 'undefined') return;
  isHoleDragging = true;
  cachedTargets = captureHoleTargets();
  const root = document.documentElement;
  if (root.getAttribute('data-sf-hole-dragging') !== '1') {
    root.setAttribute('data-sf-hole-dragging', '1');
  }
}

/**
 * Ends drag-mode caching, restores TopBar backdrop blur, and re-projects the active hole cleanly.
 */
export function endDockHoleDrag(): void {
  if (typeof document === 'undefined') return;
  if (!isHoleDragging && !cachedTargets) return;
  isHoleDragging = false;
  cachedTargets = null;
  document.documentElement.removeAttribute('data-sf-hole-dragging');
  if (activeHole) {
    syncElementClips(activeHole);
  }
}

/**
 * Synchronously punches an exact rounded-rect hole through every overlapping `[data-sf-hole-target="true"]`
 * element in its OWN local coordinate space so the 100%-opaque in-Activity native ExoPlayer underneath
 * shows through with zero offset, zero card overlap, and zero opacity dimming.
 */
export function applyNativeDockHoleCss(hole: DockHoleRect | null): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!hole || hole.width <= 4 || hole.height <= 4) {
    if (!activeHole) return;
    activeHole = null;
    root.removeAttribute('data-sf-native-hole');
    root.style.removeProperty('--sf-dock-hole-clip');
    clearAllElementClips();
    return;
  }

  const next: DockHoleRect = {
    x: Math.round(hole.x),
    y: Math.round(hole.y),
    width: Math.round(hole.width),
    height: Math.round(hole.height),
    radius: Math.max(0, Math.round(hole.radius ?? 0)),
  };
  if (
    activeHole &&
    activeHole.x === next.x &&
    activeHole.y === next.y &&
    activeHole.width === next.width &&
    activeHole.height === next.height &&
    activeHole.radius === next.radius
  ) {
    return;
  }
  activeHole = next;
  if (root.getAttribute('data-sf-native-hole') !== '1') {
    root.setAttribute('data-sf-native-hole', '1');
  }
  syncElementClips(activeHole);
}

/**
 * Re-projects the active viewport hole into each target element's local coordinates on scroll/resize
 * without triggering any native IPC if the video window itself did not move.
 */
export function refreshNativeDockHoleCss(): void {
  if (!activeHole || typeof document === 'undefined') return;
  if (isHoleDragging) {
    cachedTargets = captureHoleTargets();
  }
  syncElementClips(activeHole);
}
