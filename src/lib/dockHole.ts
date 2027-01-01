export interface DockHoleRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
  viewportWidth?: number;
  viewportHeight?: number;
}

const CORNER_SEGMENTS = 5;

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

  // Trace rounded hole clockwise starting from top-left arc end
  pushArc(left + r, top + r, Math.PI, Math.PI * 1.5);
  pushArc(right - r, top + r, Math.PI * 1.5, Math.PI * 2);
  pushArc(right - r, bottom - r, 0, Math.PI * 0.5);
  pushArc(left + r, bottom - r, Math.PI * 0.5, Math.PI);
  // Close hole cleanly back to exact start point before returning to outer edge
  pts.push(`${left.toFixed(1)}px ${(top + r).toFixed(1)}px`);
}

/**
 * Builds an `evenodd` CSS `clip-path: polygon(...)` string covering the full viewport
 * with a transparent rounded-rectangle cutout for the opaque native video underneath WebView.
 * Uses `polygon(evenodd, ...)` (supported on all Android WebView versions Chromium 24+).
 */
export function buildDockHoleClipPath(hole: DockHoleRect | null): string {
  if (!hole) return 'none';
  const vw = Math.max(
    1,
    Math.round(hole.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 0))
  );
  const vh = Math.max(
    1,
    Math.round(hole.viewportHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 0))
  );
  const left = Math.max(0, Math.min(vw, hole.x));
  const top = Math.max(0, Math.min(vh, hole.y));
  const right = Math.max(left, Math.min(vw, hole.x + hole.width));
  const bottom = Math.max(top, Math.min(vh, hole.y + hole.height));

  if (right - left <= 2 || bottom - top <= 2) {
    return 'none';
  }

  // Degenerate bridge from outer viewport top-left -> hole start -> outer viewport boundary
  const pts: string[] = [
    '0px 0px',
    `${vw}px 0px`,
    `${vw}px ${vh}px`,
    `0px ${vh}px`,
    '0px 0px',
  ];
  appendRoundedHolePoints(pts, left, top, right, bottom, hole.radius ?? 0);
  // Return to outer ring seam so evenodd fills strictly outside the hole
  pts.push('0px 0px');
  return `polygon(evenodd, ${pts.join(', ')})`;
}

let lastAppliedHoleKey = '';

/**
 * Synchronously updates the document-level punch-hole CSS variable & flag so the 100%-opaque
 * in-Activity native ExoPlayer surface underneath WebView shows through with ZERO opacity dimming.
 */
export function applyNativeDockHoleCss(hole: DockHoleRect | null): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!hole || hole.width <= 4 || hole.height <= 4) {
    if (lastAppliedHoleKey === '') return;
    lastAppliedHoleKey = '';
    root.removeAttribute('data-sf-native-hole');
    root.style.removeProperty('--sf-dock-hole-clip');
    return;
  }

  const vw = Math.round(hole.viewportWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 0));
  const vh = Math.round(hole.viewportHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 0));
  const r = Math.max(0, Math.round(hole.radius ?? 0));
  const key = `${Math.round(hole.x)},${Math.round(hole.y)},${Math.round(hole.width)},${Math.round(hole.height)},${r},${vw},${vh}`;
  if (key === lastAppliedHoleKey) return;
  lastAppliedHoleKey = key;

  const clip = buildDockHoleClipPath({
    x: Math.round(hole.x),
    y: Math.round(hole.y),
    width: Math.round(hole.width),
    height: Math.round(hole.height),
    radius: r,
    viewportWidth: vw,
    viewportHeight: vh,
  });
  if (clip === 'none') {
    lastAppliedHoleKey = '';
    root.removeAttribute('data-sf-native-hole');
    root.style.removeProperty('--sf-dock-hole-clip');
    return;
  }
  root.setAttribute('data-sf-native-hole', '1');
  root.style.setProperty('--sf-dock-hole-clip', clip);
}
