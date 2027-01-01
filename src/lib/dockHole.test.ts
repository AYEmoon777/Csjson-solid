import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildDockHoleClipPath, toLocalElementHole } from './dockHole';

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
  assert.ok(rounded.split(',').length > 24, 'rounded hole should contain smooth arc vertices');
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

  const pluginJava = fs.readFileSync(
    path.resolve(process.cwd(), 'android-assets/java/com/streamforge/cloudstream/NativeBrowserPlugin.java'),
    'utf8'
  );
  assert.match(pluginJava, /FloatingPipService\.setDockHostStatic\(/);
  assert.match(pluginJava, /ret\.put\("inActivityDock", FloatingPipService\.isInActivityDockAvailable\(\)\)/);
  assert.match(pluginJava, /wv\.getLocationInWindow\(wvLoc\)/);
  assert.match(pluginJava, /FloatingPipService\.updateDockedBoundsStatic\(r\[0\], r\[1\], r\[2\], r\[3\], r\[4\], r\[5\], radiusDp, visible, 1\.0f\)/);

  const playerSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/PlaybackPreviewPlayer.tsx'),
    'utf8'
  );
  assert.doesNotMatch(playerSrc, /\? 0\.58|\? 0\.72|\? 0\.76|\? 0\.42/);
  assert.match(playerSrc, /applyNativeDockHoleCss\(/);
  assert.match(playerSrc, /refreshNativeDockHoleCss\(/);
  assert.match(playerSrc, /const liveRect = wrap\.getBoundingClientRect\(\);[\s\S]*?flushNativeBoundsMath\(/);

  const dockHoleSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/dockHole.ts'), 'utf8');
  assert.match(dockHoleSrc, /toLocalElementHole\(hole, rect\)/);
  assert.match(dockHoleSrc, /el\.getBoundingClientRect\(\)/);
});
