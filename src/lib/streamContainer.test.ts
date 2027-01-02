import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildWebViewDecodeErrorMessage,
  classifyStreamVariant,
  computeTsDurationSeconds,
  detectMp4CodecHintsFromHeader,
  formatContainerDisplayLabel,
  formatHumanFileSize,
  getRouteDurationRatioPct,
  getStreamVariantInfo,
  isRouteDurationSignificantlyShorter,
  isWebViewUnsupportedContainer,
  parseContentRangeTotalBytes,
  parseDetectedContainerHeader,
  parseHttp416RangeDiagnostic,
  parseMp4DurationSeconds,
  shouldProactivelySniffStreamContainer,
  shouldPromoteProbeToNativeExo,
  sniffContainerFromBytes,
} from './streamContainer';

test('sniffContainerFromBytes detects MPEG-TS (188B sync 0x47), M2TS, MP4, MKV, WebM, FLV, AVI, HLS', () => {
  // Raw MPEG-TS (like PikPak category=transcoded HEVC/AAC streams)
  const tsBytes = new Uint8Array(376);
  tsBytes[0] = 0x47;
  tsBytes[1] = 0x40;
  tsBytes[188] = 0x47;
  tsBytes[189] = 0x40;
  assert.equal(sniffContainerFromBytes(tsBytes), 'mpegts');

  // BDAV M2TS (192-byte packets with 4-byte timestamp prefix)
  const m2tsBytes = new Uint8Array(200);
  m2tsBytes[4] = 0x47;
  m2tsBytes[196] = 0x47;
  assert.equal(sniffContainerFromBytes(m2tsBytes), 'mpegts');

  // MP4 ftyp box
  const mp4Bytes = new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  assert.equal(sniffContainerFromBytes(mp4Bytes), 'mp4');

  // Matroska (MKV) EBML header
  const mkvHeader = '\x1a\x45\xdf\xa3\x9f\x42\x82\x88matroska';
  const mkvBytes = Uint8Array.from(mkvHeader, (ch) => ch.charCodeAt(0));
  assert.equal(sniffContainerFromBytes(mkvBytes), 'mkv');

  // WebM EBML header
  const webmHeader = '\x1a\x45\xdf\xa3\x9f\x42\x82\x84webm';
  const webmBytes = Uint8Array.from(webmHeader, (ch) => ch.charCodeAt(0));
  assert.equal(sniffContainerFromBytes(webmBytes), 'webm');

  // FLV header
  const flvBytes = new Uint8Array([0x46, 0x4c, 0x56, 0x01, 0x05]);
  assert.equal(sniffContainerFromBytes(flvBytes), 'flv');

  // AVI header
  const aviBytes = Uint8Array.from('RIFF\x00\x00\x00\x00AVI ', (ch) => ch.charCodeAt(0));
  assert.equal(sniffContainerFromBytes(aviBytes), 'avi');

  // HLS manifest with UTF-8 BOM
  const hlsBytes = new Uint8Array([0xef, 0xbb, 0xbf, ...Array.from('#EXTM3U\n', (c) => c.charCodeAt(0))]);
  assert.equal(sniffContainerFromBytes(hlsBytes), 'hls');

  // Random mid-file single 0x47 byte MUST NOT false-positive as MPEG-TS
  const randomBytes = new Uint8Array(256);
  randomBytes[0] = 0x47;
  randomBytes[188] = 0x12;
  assert.equal(sniffContainerFromBytes(randomBytes), 'unknown');
});

test('parseDetectedContainerHeader and WebView compatibility classification', () => {
  assert.equal(parseDetectedContainerHeader('mpegts', 'application/octet-stream'), 'mpegts');
  assert.equal(parseDetectedContainerHeader(null, 'video/mp2t'), 'mpegts');
  assert.equal(parseDetectedContainerHeader(null, 'video/x-matroska'), 'mkv');
  assert.equal(parseDetectedContainerHeader(null, 'video/mp4; codecs="avc1"'), 'mp4');
  assert.equal(parseDetectedContainerHeader(null, 'application/octet-stream'), 'unknown');

  assert.equal(isWebViewUnsupportedContainer('mpegts'), true);
  assert.equal(isWebViewUnsupportedContainer('mkv'), true);
  assert.equal(isWebViewUnsupportedContainer('flv'), true);
  assert.equal(isWebViewUnsupportedContainer('avi'), true);
  assert.equal(isWebViewUnsupportedContainer('mp4'), false);
  assert.equal(isWebViewUnsupportedContainer('webm'), false);
  assert.equal(isWebViewUnsupportedContainer('unknown'), false);
});

test('shouldProactivelySniffStreamContainer matches PikPak category=transcoded and direct cloud downloads', () => {
  const pikpakTranscoded =
    'https://dl-a10b-0862.mypikpak.com/download/?fid=abc&f=7662344200&category=transcoded&sign=51A5';
  const pikpakOriginal =
    'https://dl-a10b-1557.mypikpak.com/download/?fid=xyz&f=7443071740&category=original&sign=703F';
  assert.equal(shouldProactivelySniffStreamContainer(pikpakTranscoded), true);
  assert.equal(shouldProactivelySniffStreamContainer(pikpakOriginal), true);
  assert.equal(shouldProactivelySniffStreamContainer('https://cdn.example.com/video.mkv'), true);
  assert.equal(shouldProactivelySniffStreamContainer('https://cdn.example.com/movie.mp4'), true);
  assert.equal(shouldProactivelySniffStreamContainer('https://cdn.example.com/clip.m4v?token=1'), true);
  assert.equal(shouldProactivelySniffStreamContainer('https://cdn.example.com/clip.mov#t=10'), true);
  assert.equal(shouldProactivelySniffStreamContainer('https://cdn.example.com/master.m3u8'), false);
});

test('shouldPromoteProbeToNativeExo promotes unsupported containers, HEVC, AC-3, and oversized moov indexes', () => {
  assert.equal(
    shouldPromoteProbeToNativeExo({ container: 'mpegts', hasHevc: false, hasUnsupportedAudio: false }),
    true
  );
  assert.equal(
    shouldPromoteProbeToNativeExo({ container: 'mkv', hasHevc: false, hasUnsupportedAudio: false }),
    true
  );
  assert.equal(
    shouldPromoteProbeToNativeExo({ container: 'hls', hasHevc: true, hasUnsupportedAudio: true }),
    false
  );
  assert.equal(
    shouldPromoteProbeToNativeExo({
      container: 'mp4',
      hasHevc: false,
      hasUnsupportedAudio: true,
      moovBytes: 256_000,
    }),
    true
  );
  assert.equal(
    shouldPromoteProbeToNativeExo(
      { container: 'mp4', hasHevc: true, hasUnsupportedAudio: false, moovBytes: 500_000 },
      { browserCanPlayHevc: false }
    ),
    true
  );
  assert.equal(
    shouldPromoteProbeToNativeExo(
      { container: 'mp4', hasHevc: true, hasUnsupportedAudio: false, moovBytes: 4 * 1024 * 1024 },
      { browserCanPlayHevc: true }
    ),
    true
  );
  assert.equal(
    shouldPromoteProbeToNativeExo(
      {
        container: 'mp4',
        hasHevc: true,
        hasUnsupportedAudio: false,
        moovBytes: 1 * 1024 * 1024,
        totalSizeBytes: 1024 * 1024 * 1024,
      },
      { browserCanPlayHevc: true }
    ),
    true
  );
  // Huge moov index (>= 6 MB) alone promotes even if hvc1 is past the first 4 KB
  assert.equal(
    shouldPromoteProbeToNativeExo(
      { container: 'mp4', hasHevc: false, hasUnsupportedAudio: false, moovBytes: 6 * 1024 * 1024 },
      { browserCanPlayHevc: true }
    ),
    true
  );
  // Normal small H.264 MP4 stays on WebView HTML5 <video>
  assert.equal(
    shouldPromoteProbeToNativeExo(
      {
        container: 'mp4',
        hasHevc: false,
        hasUnsupportedAudio: false,
        moovBytes: 512_000,
        totalSizeBytes: 200 * 1024 * 1024,
      },
      { browserCanPlayHevc: false }
    ),
    false
  );
});

test('formatting helpers produce clean Chinese messages and human-readable file sizes', () => {
  assert.equal(parseContentRangeTotalBytes('bytes 0-511/7662344200'), 7662344200);
  assert.equal(formatHumanFileSize(7662344200), '7.14 GB');
  assert.equal(formatHumanFileSize(659 * 1024 * 1024), '659 MB');
  assert.equal(formatContainerDisplayLabel('mpegts'), 'MPEG-TS');

  const msgWithExo = buildWebViewDecodeErrorMessage(4, 'mpegts', true);
  assert.match(msgWithExo, /MPEG-TS/);
  assert.match(msgWithExo, /ExoPlayer/);
});

test('Android Java media proxies & ExoPlayer include MPEG-TS magic sniffing, CBR seeking, and docked alpha scrim', () => {
  const localProxySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'android-assets/java/com/streamforge/cloudstream/LocalMediaProxy.java'),
    'utf8'
  );
  assert.match(localProxySrc, /X-SF-Detected-Container/);
  assert.match(localProxySrc, /sniffMediaContainer/);
  assert.match(localProxySrc, /\(buf\[0\] & 0xFF\) == 0x47 && \(buf\[188\] & 0xFF\) == 0x47/);
  assert.match(localProxySrc, /video\/mp2t/);
  assert.match(localProxySrc, /streamProgressiveParallel/);
  assert.match(localProxySrc, /fetchRangeChunkWithRetry/);
  assert.match(localProxySrc, /PARALLEL_WINDOW_SLOTS = 5/);

  const pipServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'android-assets/java/com/streamforge/cloudstream/FloatingPipService.java'),
    'utf8'
  );
  assert.match(pipServiceSrc, /import androidx\.media3\.extractor\.DefaultExtractorsFactory;/);
  assert.match(pipServiceSrc, /buildProgressiveExtractorsFactory/);
  assert.match(pipServiceSrc, /setConstantBitrateSeekingEnabled\(true\)/);
  assert.match(pipServiceSrc, /setTsExtractorTimestampSearchBytes/);
  assert.match(pipServiceSrc, /"stream\.media"/);
  assert.match(pipServiceSrc, /proxyDetectedMimeByUrl/);
  assert.match(pipServiceSrc, /updateDockedBoundsStatic[\s\S]*final float alpha/);
  assert.match(pipServiceSrc, /class PtsSeekableTsExtractor implements Extractor/);
  assert.match(pipServiceSrc, /class PiecewisePtsSeekMap implements SeekMap/);
  assert.match(pipServiceSrc, /wrapTsExtractorsWithPtsSeek/);
  assert.match(pipServiceSrc, /scanBufferForPesPts/);
  assert.match(pipServiceSrc, /buildOrGetPtsSeekMap/);
  assert.match(pipServiceSrc, /seekGuardTargetMs/);
  assert.match(pipServiceSrc, /public static boolean isBuffering\(\)/);
  assert.match(pipServiceSrc, /import android\.net\.Uri;/);
  assert.match(pipServiceSrc, /import androidx\.media3\.extractor\.ts\.TsExtractor;/);
  assert.match(pipServiceSrc, /streamProgressiveParallel/);
  assert.match(pipServiceSrc, /fetchProgressiveRangeChunkWithRetry/);
  assert.match(pipServiceSrc, /PROGRESSIVE_PARALLEL_WINDOW_SLOTS = 5/);
  assert.match(pipServiceSrc, /didAutoReset416ToStart/);
  assert.match(pipServiceSrc, /CDN HTTP 416/);
  assert.match(pipServiceSrc, /SeekParameters\.NEXT_SYNC/);
  assert.match(pipServiceSrc, /SeekParameters\.PREVIOUS_SYNC/);
  assert.match(pipServiceSrc, /exoPlayer\.setPlaybackSpeed\(speed\)/);
  assert.match(pipServiceSrc, /"seek_fwd"\.equals\(action\)/);
  assert.match(pipServiceSrc, /"seek_bwd"\.equals\(action\)/);
  assert.match(pipServiceSrc, /if \(isDockedMode && !isAppVisible\) return false;/);
  assert.match(pipServiceSrc, /private int lastAppliedRadiusDp = -1;/);
  assert.match(pipServiceSrc, /private int lastAppliedTexH = -1;/);
  assert.match(pipServiceSrc, /cancelMorphAnimator\(\);[\s\S]*?rootView\.setVisibility\(View\.GONE\);/);

  const nativeBrowserSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/nativeBrowser.ts'),
    'utf8'
  );
  assert.match(nativeBrowserSrc, /'seek_fwd' \| 'seek_bwd' \| 'speed'/);

  const pluginSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'android-assets/java/com/streamforge/cloudstream/NativeBrowserPlugin.java'),
    'utf8'
  );
  assert.match(pluginSrc, /ret\.put\("buffering", FloatingPipService\.isBuffering\(\)\)/);
  assert.match(pluginSrc, /protected void handleOnStop\(\)/);
  assert.match(pluginSrc, /FloatingPipService\.setAppVisibleStatic\(false\)/);
});

test('MPEG-TS 33-bit PES PTS decoding and 188-byte piecewise seek interpolation match PikPak 7.66GB stream math', () => {
  const PTS_MODULO = 1n << 33n;
  const PTS_MASK = PTS_MODULO - 1n;
  const PTS_HALF = 1n << 32n;

  const encodePts5Bytes = (pts90k: bigint, flags: number): number[] => {
    const p = pts90k & PTS_MASK;
    return [
      ((flags & 0x0f) << 4) | Number((p >> 29n) & 0x0en) | 0x01,
      Number((p >> 22n) & 0xffn),
      Number((p >> 14n) & 0xfen) | 0x01,
      Number((p >> 7n) & 0xffn),
      Number((p << 1n) & 0xfen) | 0x01,
    ];
  };

  const decodePts5Bytes = (b: number[]): bigint =>
    ((BigInt(b[0] & 0x0e) << 29n) |
      (BigInt(b[1]) << 22n) |
      (BigInt(b[2] & 0xfe) << 14n) |
      (BigInt(b[3]) << 7n) |
      (BigInt(b[4] & 0xfe) >> 1n));

  // Verify roundtrip on head (1.467s), mid (4372.967s), tail (8473.833s), and near 33-bit rollover
  for (const pts of [132_030n, 393_567_030n, 762_644_970n, PTS_MODULO - 90_000n]) {
    const enc = encodePts5Bytes(pts, 0x03);
    assert.equal(decodePts5Bytes(enc), pts);
  }

  // Verify wrap-around forward delta (rollover across 2^33 boundary = 200 seconds)
  const startWrap = PTS_MODULO - 90_000n * 100n;
  const endWrap = 90_000n * 100n;
  const deltaWrap = (endWrap - startWrap) & PTS_MASK;
  assert.equal(deltaWrap < PTS_HALF, true);
  assert.equal(deltaWrap, 90_000n * 200n);

  // Verify piecewise-linear 188-byte aligned seek on real PikPak 7,662,344,200B anchors
  const totalLen = 7_662_344_200;
  const maxAligned = Math.floor((totalLen - 188 * 64) / 188) * 188;
  const timesUs = [0, 4_371_500_000, 8_472_388_000];
  const bytePositions = [0, Math.floor(totalLen / 2 / 188) * 188, maxAligned];

  const getSeekBytePos = (targetUs: number): number => {
    const clamped = Math.max(0, Math.min(timesUs[timesUs.length - 1], targetUs));
    let seg = 0;
    for (let i = 0; i < timesUs.length - 1; i++) {
      if (clamped >= timesUs[i] && clamped <= timesUs[i + 1]) {
        seg = i;
        break;
      }
    }
    const frac = (clamped - timesUs[seg]) / (timesUs[seg + 1] - timesUs[seg]);
    const raw = bytePositions[seg] + Math.round(frac * (bytePositions[seg + 1] - bytePositions[seg]));
    return Math.floor(Math.max(0, Math.min(maxAligned, raw)) / 188) * 188;
  };

  const posMid = getSeekBytePos(4_371_500_000);
  assert.equal(posMid % 188, 0);
  assert.equal(posMid, bytePositions[1]);

  const pos10min = getSeekBytePos(600_000_000);
  assert.equal(pos10min % 188, 0);
  assert.ok(pos10min > 400_000_000 && pos10min < 650_000_000);

  const pos2h = getSeekBytePos(7_200_000_000);
  assert.equal(pos2h % 188, 0);
  assert.ok(pos2h > 6_000_000_000 && pos2h < maxAligned);
});

test('detectMp4CodecHintsFromHeader extracts moov byte size and detects HEVC / AC3 codecs within 4KB head', () => {
  // Simulate PikPak 5.86GB original MP4 header: 28-byte ftyp + 17,531,691-byte moov containing hvc1 at ~offset 464
  const buf = new Uint8Array(4096);
  const view = new DataView(buf.buffer);
  view.setUint32(0, 28, false); // ftyp size
  buf.set([0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d], 4); // ftypisom
  view.setUint32(28, 17_531_691, false); // 16.72 MiB moov
  buf.set([0x6d, 0x6f, 0x6f, 0x76], 32); // moov
  buf.set([0x68, 0x76, 0x63, 0x31], 464); // hvc1 sample entry

  const hevcHints = detectMp4CodecHintsFromHeader(buf);
  assert.equal(hevcHints.hasHevc, true);
  assert.equal(hevcHints.hasUnsupportedAudio, false);
  assert.equal(hevcHints.moovBytes, 17_531_691);

  // Small H.264 + AC-3 MP4
  const ac3Buf = new Uint8Array(512);
  const ac3View = new DataView(ac3Buf.buffer);
  ac3View.setUint32(0, 24, false);
  ac3Buf.set([0x66, 0x74, 0x79, 0x70], 4);
  ac3View.setUint32(24, 512_000, false);
  ac3Buf.set([0x6d, 0x6f, 0x6f, 0x76], 28);
  ac3Buf.set([0x61, 0x76, 0x63, 0x31], 120);
  ac3Buf.set([0x61, 0x63, 0x2d, 0x33], 240); // ac-3

  const ac3Hints = detectMp4CodecHintsFromHeader(ac3Buf);
  assert.equal(ac3Hints.hasHevc, false);
  assert.equal(ac3Hints.hasUnsupportedAudio, true);
  assert.equal(ac3Hints.moovBytes, 512_000);
});

test('classifyStreamVariant and getStreamVariantInfo distinguish original vs transcoded lines with fixed color blocks', () => {
  assert.equal(
    classifyStreamVariant(
      'https://dl-a10b-0862.mypikpak.com/download/?fid=abc&category=original&sign=123'
    ),
    'original'
  );
  assert.equal(
    classifyStreamVariant(
      'https://dl-a10b-1531.mypikpak.com/download/?fid=xyz&category=transcoded&sign=456'
    ),
    'transcoded'
  );
  assert.equal(
    classifyStreamVariant('https://cdn.example.com/video.mp4', 'PikPak 转码线路 1080P'),
    'transcoded'
  );
  assert.equal(
    classifyStreamVariant('https://cdn.example.com/video.mp4', '原画直出'),
    'original'
  );
  assert.equal(
    classifyStreamVariant('https://cdn.example.com/master.m3u8', '默认线路', 'HTTP 200'),
    'unknown'
  );
  // Explicit transcoded marker wins even if label mentions original source
  assert.equal(
    classifyStreamVariant('https://cdn.example.com/play?category=transcoded', '原始链接'),
    'transcoded'
  );

  const origInfo = getStreamVariantInfo('https://cdn.example.com/dl?category=original');
  const transInfo = getStreamVariantInfo('https://cdn.example.com/dl?category=transcoded');
  assert.equal(origInfo.label, '原画');
  assert.equal(transInfo.label, '转码');
  assert.notEqual(origInfo.chipFillClass, transInfo.chipFillClass);
  assert.match(origInfo.chipActiveBorderClass, /border-blue-600/);
  assert.match(transInfo.chipActiveBorderClass, /border-blue-600/);
  // Active border class must NOT override background fill color block
  assert.doesNotMatch(origInfo.chipActiveBorderClass, /\bbg-/);
  assert.doesNotMatch(transInfo.chipActiveBorderClass, /\bbg-/);

  const magInfo = getStreamVariantInfo(
    'https://keepshare.org/p5uj7smo/magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=START-663.mp4'
  );
  assert.equal(magInfo.kind, 'magnet');
  assert.equal(magInfo.label, '磁力');
  assert.match(magInfo.chipFillClass, /violet/);
  assert.doesNotMatch(magInfo.chipActiveBorderClass, /\bbg-/);
});

test('parseMp4DurationSeconds extracts real duration from mvhd v0/v1 faststart and tail slices', () => {
  // Faststart MP4: ftyp (28B) + moov (17MB declared!) + mvhd v0 (108B) inside first 4KB
  const v0Buf = new Uint8Array(512);
  const v0 = new DataView(v0Buf.buffer);
  v0.setUint32(0, 28, false);
  v0Buf.set([0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d], 4); // ftypisom
  v0.setUint32(28, 17_531_691, false); // huge moov
  v0Buf.set([0x6d, 0x6f, 0x6f, 0x76], 32); // moov
  v0.setUint32(36, 108, false); // mvhd box size
  v0Buf.set([0x6d, 0x76, 0x68, 0x64], 40); // mvhd
  v0Buf[44] = 0; // version 0
  v0.setUint32(44 + 12, 1000, false); // timescale = 1000
  v0.setUint32(44 + 16, 11_745_000, false); // 11745s = 3:15:45
  assert.equal(parseMp4DurationSeconds(v0Buf), 11745);

  // Tail slice fallback with mvhd version 1 (64-bit duration)
  const v1Tail = new Uint8Array(256);
  const v1 = new DataView(v1Tail.buffer);
  v1.setUint32(40, 120, false);
  v1Tail.set([0x6d, 0x76, 0x68, 0x64], 44); // mvhd
  v1Tail[48] = 1; // version 1
  v1.setUint32(48 + 20, 90_000, false); // timescale = 90000
  v1.setUint32(48 + 24, 0, false);
  v1.setUint32(48 + 28, 5_872_500 * 90, false); // 5872.5s (half duration!)
  assert.equal(parseMp4DurationSeconds(v1Tail), 5872.5);

  // Short/truncated detection
  assert.equal(isRouteDurationSignificantlyShorter(5872.5, 11745), true);
  assert.equal(getRouteDurationRatioPct(5872.5, 11745), 50);
  // Small rounding difference (e.g. 2s transcode drift) must NOT warn
  assert.equal(isRouteDurationSignificantlyShorter(11743, 11745), false);
});

test('computeTsDurationSeconds decodes head/tail 188B MPEG-TS PES PTS accurately', () => {
  const buildTsChunk = (pts90k: bigint): Uint8Array => {
    const buf = new Uint8Array(188 * 2);
    buf[0] = 0x47;
    buf[1] = 0x40; // PUSI = 1
    buf[2] = 0x11;
    buf[3] = 0x10; // payload only
    buf.set([0x00, 0x00, 0x01, 0xe0, 0x00, 0x00, 0x80, 0x80, 0x05], 4); // PES video + PTS only
    const p = pts90k & ((1n << 33n) - 1n);
    buf[13] = 0x21 | Number((p >> 29n) & 0x0en);
    buf[14] = Number((p >> 22n) & 0xffn);
    buf[15] = 0x01 | Number((p >> 14n) & 0xfen);
    buf[16] = Number((p >> 7n) & 0xffn);
    buf[17] = 0x01 | Number((p << 1n) & 0xfen);
    buf[188] = 0x47;
    buf[189] = 0x00;
    return buf;
  };
  const head = buildTsChunk(90_000n * 10n);
  const tail = buildTsChunk(90_000n * 6010n); // exactly 6000s = 1:40:00
  assert.equal(computeTsDurationSeconds(head, tail), 6000);
});

test('classifyStreamVariant prioritizes URL category=original over stale transcoded hints and parseHttp416RangeDiagnostic detects mid-stream 416', () => {
  assert.equal(
    classifyStreamVariant(
      'https://dl-a10b-1531.mypikpak.com/download/?fid=6M2CzIeb&category=original',
      '全帧文档钩子抓流 · 转码',
      '转码'
    ),
    'original'
  );
  assert.equal(
    classifyStreamVariant(
      'https://dl-a10b-1531.mypikpak.com/download/?fid=6M2CzIeb&category=transcoded',
      '原画'
    ),
    'transcoded'
  );

  const midDiag = parseHttp416RangeDiagnostic(
    '无法播放：CDN HTTP 416 (hits=5,416[bytes=6752872604-|bytes */10866617343]@stream.media)'
  );
  assert.equal(midDiag.is416, true);
  assert.equal(midDiag.isMidStreamAnomaly, true);
  assert.equal(midDiag.requestedBytes, 6752872604);
  assert.equal(midDiag.totalBytes, 10866617343);
  assert.equal(midDiag.progressPct, 62);

  const eofDiag = parseHttp416RangeDiagnostic(
    '无法播放：CDN HTTP 416 (hits=2,416[bytes=10866617343-|bytes */10866617343]@stream.media)'
  );
  assert.equal(eofDiag.is416, true);
  assert.equal(eofDiag.isMidStreamAnomaly, false);
  assert.equal(eofDiag.progressPct, 100);

  const pipServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'android-assets/java/com/streamforge/cloudstream/FloatingPipService.java'),
    'utf8'
  );
  assert.match(pipServiceSrc, /PROGRESSIVE_PARALLEL_CHUNK_SIZE = 2 \* 1024 \* 1024/);
  assert.match(pipServiceSrc, /PROGRESSIVE_PARALLEL_WORKERS = 2/);
  assert.match(pipServiceSrc, /activeEdgeUrlRef/);
  assert.match(pipServiceSrc, /parseRequestedRangeStart/);
  assert.match(pipServiceSrc, /parseContentRangeTotal/);

  const localProxySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'android-assets/java/com/streamforge/cloudstream/LocalMediaProxy.java'),
    'utf8'
  );
  assert.match(localProxySrc, /PARALLEL_CHUNK_SIZE = 2 \* 1024 \* 1024/);
  assert.match(localProxySrc, /PARALLEL_WORKERS = 2/);
  assert.match(localProxySrc, /activeEdgeUrlRef/);
});
