import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSubtitleCardInlineStyle,
  buildSubtitleTextShadow,
  CURATED_SUBTITLE_TEMPLATES,
  DEFAULT_SUBTITLE_STYLE,
  generatePleasingSubtitleTemplate,
  getContrastRatio,
  getEffectiveContrastRatio,
  optimizeSubtitleContrast,
  sanitizeSubtitleStyle,
} from './subtitleStyle';
import { ONLINE_FREE_FONT_LIBRARY, SYSTEM_SUBTITLE_FONTS } from './subtitleFonts';

test('curated subtitle templates maintain eye-friendly WCAG AA/AAA contrast', () => {
  assert.ok(CURATED_SUBTITLE_TEMPLATES.length >= 6);
  for (const tpl of CURATED_SUBTITLE_TEMPLATES) {
    const merged = sanitizeSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, ...tpl.style });
    const ratio = getEffectiveContrastRatio(merged);
    assert.ok(
      ratio >= 6.5,
      `Template ${tpl.id} contrast ratio ${ratio.toFixed(2)} should be >= 6.5:1`
    );
  }
});

test('random pleasing template generator produces vivid, eye-friendly, high-contrast palettes', () => {
  const seenNames = new Set<string>();
  for (let i = 1; i <= 60; i++) {
    const tpl = generatePleasingSubtitleTemplate(i * 97 + 13);
    const merged = sanitizeSubtitleStyle({ ...DEFAULT_SUBTITLE_STYLE, ...tpl.style });
    const bgRef = merged.bgMode === 'none' ? merged.strokeColor : merged.bgColor;
    const primaryRatio = getContrastRatio(merged.primaryColor, bgRef);
    const secondaryRatio = getContrastRatio(merged.secondaryColor, bgRef);

    assert.ok(tpl.name.includes(' · '), `Expected poetic name, got ${tpl.name}`);
    assert.notEqual(merged.primaryColor, '#FFFFFF', 'Avoid blinding pure white');
    assert.notEqual(merged.bgColor, '#000000', 'Avoid sterile pure black');
    assert.ok(
      primaryRatio >= 6.8,
      `Seed ${i}: primary contrast ${primaryRatio.toFixed(2)} (${merged.primaryColor} on ${bgRef}) too low`
    );
    assert.ok(
      secondaryRatio >= 4.5,
      `Seed ${i}: secondary contrast ${secondaryRatio.toFixed(2)} (${merged.secondaryColor} on ${bgRef}) too low`
    );
    seenNames.add(tpl.name);
  }
  assert.ok(seenNames.size >= 15, 'Generator should produce diverse template names');
});

test('sanitizeSubtitleStyle clamps out-of-range values and normalizes hex colors', () => {
  const clean = sanitizeSubtitleStyle({
    zhFontSizePx: 999,
    jaFontSizePx: 2,
    lineHeight: 0.4,
    posXPercent: -10,
    posYPercent: 250,
    primaryColor: '#abc',
    bgOpacity: 5,
    strokeWidthPx: 20,
    bgMode: 'invalid' as never,
    fontWeight: 550 as never,
  });
  assert.equal(clean.zhFontSizePx, 34);
  assert.equal(clean.jaFontSizePx, 10);
  assert.equal(clean.lineHeight, 1.15);
  assert.equal(clean.posXPercent, 10);
  assert.equal(clean.posYPercent, 92);
  assert.equal(clean.primaryColor, '#AABBCC');
  assert.equal(clean.bgOpacity, 0.92);
  assert.equal(clean.strokeWidthPx, 3.5);
  assert.equal(clean.bgMode, 'box');
  assert.equal(clean.fontWeight, 600);
});

test('optimizeSubtitleContrast rescues unreadable low-contrast combos', () => {
  const bad = sanitizeSubtitleStyle({
    ...DEFAULT_SUBTITLE_STYLE,
    bgMode: 'box',
    bgColor: '#1E293B',
    bgOpacity: 0.85,
    primaryColor: '#2B3A4E',
    secondaryColor: '#283548',
  });
  assert.ok(getEffectiveContrastRatio(bad) < 2.0);
  const fixed = optimizeSubtitleContrast(bad);
  assert.ok(getEffectiveContrastRatio(fixed) >= 7.0);
});

test('card CSS keeps blur off in non-frost modes for cool mobile playback', () => {
  const boxCss = buildSubtitleCardInlineStyle({ ...DEFAULT_SUBTITLE_STYLE, bgMode: 'box' });
  const pillCss = buildSubtitleCardInlineStyle({ ...DEFAULT_SUBTITLE_STYLE, bgMode: 'pill' });
  const frostCss = buildSubtitleCardInlineStyle({ ...DEFAULT_SUBTITLE_STYLE, bgMode: 'frost' });
  assert.equal(boxCss.backdropFilter, 'none');
  assert.equal(pillCss.backdropFilter, 'none');
  assert.equal(frostCss.backdropFilter, 'blur(5px)');
  assert.ok(buildSubtitleTextShadow(DEFAULT_SUBTITLE_STYLE).includes('rgba'));
});

test('font catalogs expose valid built-in and free online font definitions', () => {
  assert.ok(SYSTEM_SUBTITLE_FONTS.length >= 4);
  assert.ok(ONLINE_FREE_FONT_LIBRARY.length >= 8);
  for (const font of ONLINE_FREE_FONT_LIBRARY) {
    assert.ok(font.cssUrl?.startsWith('https://'), `Invalid URL for ${font.id}`);
    assert.ok(font.license, `Missing license for ${font.id}`);
  }
});
