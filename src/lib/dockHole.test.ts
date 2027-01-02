import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildDockHoleClipPath, toLocalElementHole } from './dockHole';
import { addFloatingPipEventListener } from './nativeBrowser.ts';

test('toLocalElementHole converts viewport hole coordinates into each element local box space', () => {
  // Exact reproduction of Screenshot 2: floating mini player at (110, 465, 250x140)
  // while ExtractorWorkbench card wrapper starts at (12, 240)
  const local = toLocalElementHole(
    { x: 110, y: 465, width: 250, height: 140, radius: 14 },
    { left: 12, top: 240, width: 366, height: 900 }
  );
  assert.deepEqual(local, {
    x: 98,
    y: 225,
    width: 250,
    height: 140,
    radius: 14,
    viewportWidth: 366,
    viewportHeight: 900,
  });

  // Non-overlapping element (e.g. TopBar above floating mini player) skips clipping entirely
  const skipped = toLocalElementHole(
    { x: 110, y: 465, width: 250, height: 140, radius: 14 },
    { left: 0, top: 0, width: 390, height: 112 }
  );
  assert.equal(skipped, null);

  // Straddling element keeps exact negative local origin so rounded arcs never distort
  const straddle = toLocalElementHole(
    { x: 100, y: 90, width: 250, height: 140, radius: 14 },
    { left: 0, top: 112, width: 390, height: 732 }
  );
  assert.equal(straddle?.y, -22);
  assert.equal(straddle?.height, 140);
  assert.equal(straddle?.radius, 14);
});

test('buildDockHoleClipPath generates valid evenodd polygon cutouts for sharp, rounded, and straddling rects', () => {
  assert.equal(buildDockHoleClipPath(null), 'none');
  assert.equal(
    buildDockHoleClipPath({ x: 10, y: 20, width: 0, height: 100, viewportWidth: 400, viewportHeight: 800 }),
    'none'
  );
  // Completely outside element box returns 'none'
  assert.equal(
    buildDockHoleClipPath({ x: 10, y: 500, width: 200, height: 120, viewportWidth: 390, viewportHeight: 112 }),
    'none'
  );

  const sharp = buildDockHoleClipPath({
    x: 0,
    y: 56,
    width: 390,
    height: 220,
    radius: 0,
    viewportWidth: 390,
    viewportHeight: 844,
  });
  assert.match(sharp, /^polygon\(evenodd, 0px 0px, 390px 0px, 390px 844px, 0px 844px, 0px 0px, /);
  assert.match(sharp, /0\.0px 56\.0px, 390\.0px 56\.0px, 390\.0px 276\.0px, 0\.0px 276\.0px, 0\.0px 56\.0px, 0px 0px\)$/);

  const rounded = buildDockHoleClipPath({
    x: 98,
    y: 225,
    width: 250,
    height: 140,
    radius: 14,
    viewportWidth: 366,
    viewportHeight: 900,
  });
  assert.match(rounded, /^polygon\(evenodd, 0px 0px, 366px 0px, 366px 900px, 0px 900px, 0px 0px, /);
  assert.ok(rounded.split(',').length >= 24 && rounded.split(',').length <= 28, 'rounded hole should contain compact smooth arc vertices');
});

test('in-Activity dock architecture keeps video strictly opaque (alpha = 1.0) without overlay detachment', () => {
  const pipJava = fs.readFileSync(
    path.resolve(process.cwd(), 'android-assets/java/com/streamforge/cloudstream/FloatingPipService.java'),
    'utf8'
  );
  assert.match(pipJava, /public static void setDockHostStatic\(/);
  assert.match(pipJava, /host\.addView\(rootView, 0, lp\);/);
  assert.match(pipJava, /rootView\.setTranslationX\(/);
  assert.match(pipJava, /rootView\.setTranslationY\(/);
  assert.match(pipJava, /dockAlpha = 1f;/);
  assert.match(pipJava, /Looper\.myLooper\(\) == Looper\.getMainLooper\(\)/);
  assert.match(pipJava, /rebindTextureViewAfterReparent\(\);/);
  assert.match(pipJava, /restoreDockWebViewBgStatic\(\);/);
  // Regression guards against WindowManager.LayoutParams overwriting FrameLayout.LayoutParams
  assert.match(pipJava, /private void safeUpdateLayout\(\)[\s\S]*?if \(mountedInActivity \|\| rootView\.getParent\(\) instanceof ViewGroup\) return;/);
  assert.match(pipJava, /private void clampAndUpdatePosition\(int x, int y\)[\s\S]*?if \(mountedInActivity \|\| isDockedMode\) return;/);
  assert.match(pipJava, /if \(!isDockedMode && !mountedInActivity\) \{\s*clampAndUpdatePosition\(/);
  // Regression guards for native-led front elevation & 120fps RenderThread drag (zero layer split)
  assert.match(pipJava, /public interface DockEventListener/);
  assert.match(pipJava, /public static boolean setDockLayerStateStatic\(/);
  assert.match(pipJava, /private void applyHostLayerState\(boolean front, boolean interactive\)/);
  assert.match(pipJava, /if \(mountedInActivity && dockInteractive\)/);

  const pluginJava = fs.readFileSync(
    path.resolve(process.cwd(), 'android-assets/java/com/streamforge/cloudstream/NativeBrowserPlugin.java'),
    'utf8'
  );
  assert.match(pluginJava, /FloatingPipService\.setDockHostStatic\(/);
  assert.match(pluginJava, /ret\.put\("inActivityDock", FloatingPipService\.isInActivityDockAvailable\(\)\)/);
  assert.match(pluginJava, /wv\.getLocationInWindow\(wvLoc\)/);
  assert.match(pluginJava, /FloatingPipService\.updateDockedBoundsStatic\(r\[0\], r\[1\], r\[2\], r\[3\], r\[4\], r\[5\], radiusDp, visible, 1\.0f, front, interactive, hasLayerFlags\)/);
  assert.match(pluginJava, /public void setFloatingPipDockState\(PluginCall call\)/);
  assert.match(pluginJava, /notifyListeners\("floatingPipEvent", ev\)/);

  const playerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PlaybackPreviewPlayer.tsx'),
    'utf8'
  );
  assert.doesNotMatch(playerSrc, /\? 0\.58|\? 0\.72|\? 0\.76|\? 0\.42/);
  assert.match(playerSrc, /applyNativeDockHoleCss\(/);
  assert.match(playerSrc, /refreshNativeDockHoleCss\(/);
  assert.match(playerSrc, /beginDockHoleDrag\(\)/);
  assert.match(playerSrc, /endDockHoleDrag\(\)/);
  assert.match(playerSrc, /nativeRectRafRef\.current = window\.requestAnimationFrame\(/);
  assert.match(playerSrc, /const base = fsDrag\.baseRect;[\s\S]*?flushNativeBoundsMath\(/);
  assert.match(playerSrc, /const inAppNativeMiniActive =/);
  assert.match(playerSrc, /setNativeFloatingPipDockState\(/);
  assert.match(playerSrc, /addFloatingPipEventListener\(/);
  assert.match(playerSrc, /nativeFrontMotionRef\.current = true/);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /suspendFrontFloating=/);

  const dockHoleSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/dockHole.ts'), 'utf8');
  assert.match(dockHoleSrc, /const CORNER_SEGMENTS = 3;/);
  assert.match(dockHoleSrc, /export function beginDockHoleDrag\(/);
  assert.match(dockHoleSrc, /export function endDockHoleDrag\(/);
  assert.match(dockHoleSrc, /data-sf-hole-dragging/);
  assert.match(dockHoleSrc, /toLocalElementHole\(hole, rect\)/);
  assert.match(dockHoleSrc, /el\.getBoundingClientRect\(\)/);

  const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
  assert.match(cssSrc, /html\[data-sf-hole-dragging="1"\] \[data-app-topbar="true"\]/);
});

test('addFloatingPipEventListener handles both synchronous and Promise Capacitor PluginListenerHandle without throwing', async () => {
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const prevWin = g.window;
  try {
    let syncRemoved = false;
    const emitted: Array<(data: Record<string, unknown>) => void> = [];
    g.window = {
      Capacitor: {
        isNativePlatform: () => true,
        Plugins: {
          NativeBrowser: {
            open: async () => null,
            addListener: (_ev: string, cb: (data: Record<string, unknown>) => void) => {
              emitted.push(cb);
              // Synchronous handle returning void on remove() (matches Capacitor Android native proxy)
              return {
                remove: () => {
                  syncRemoved = true;
                },
              };
            },
          },
        },
      },
    };
    const events: string[] = [];
    const cleanupSync = addFloatingPipEventListener((ev) => events.push(ev.action));
    assert.equal(emitted.length, 1);
    emitted[0]({ action: 'bounds', x: 10, y: 20, width: 200, height: 112 });
    assert.deepEqual(events, ['bounds']);
    cleanupSync();
    assert.equal(syncRemoved, true);

    // Async Promise handle
    let asyncRemoved = false;
    g.window = {
      Capacitor: {
        isNativePlatform: () => true,
        Plugins: {
          NativeBrowser: {
            open: async () => null,
            addListener: async () => ({
              remove: async () => {
                asyncRemoved = true;
              },
            }),
          },
        },
      },
    };
    const cleanupAsync = addFloatingPipEventListener(() => {});
    await new Promise((r) => setTimeout(r, 10));
    cleanupAsync();
    assert.equal(asyncRemoved, true);
  } finally {
    if (prevWin === undefined) {
      delete g.window;
    } else {
      g.window = prevWin;
    }
  }
});

