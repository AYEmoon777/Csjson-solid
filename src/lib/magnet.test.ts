import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWebtorPlayUrl,
  extractMagnetLinksFromHtml,
  extractMagnetUri,
  formatShortInfoHash,
  isMagnetLink,
  parseMagnetInfo,
} from './magnet.ts';

test('isMagnetLink and extractMagnetUri handle raw and keepshare-wrapped magnet links', () => {
  const rawMagnet = 'magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=START-663.mp4&tr=udp%3A%2F%2Ftracker.example%3A6969';
  const wrapped = `https://keepshare.org/p5uj7smo/${rawMagnet}`;

  assert.equal(isMagnetLink(rawMagnet), true);
  assert.equal(isMagnetLink(wrapped), true);
  assert.equal(isMagnetLink('https://cdn.example.com/v/start-663.mp4'), false);

  assert.equal(extractMagnetUri(wrapped), rawMagnet);
  assert.equal(extractMagnetUri(rawMagnet), rawMagnet);
  assert.equal(extractMagnetUri('https://example.com/not-a-magnet'), null);

  const info = parseMagnetInfo(wrapped);
  assert.ok(info);
  assert.equal(info.isWrapped, true);
  assert.equal(info.wrapperHost, 'keepshare.org');
  assert.equal(info.infoHash, '0123456789abcdef0123456789abcdef01234567');
  assert.equal(info.displayName, 'START-663.mp4');
  assert.equal(info.trackers.length, 1);
  assert.equal(formatShortInfoHash(info.infoHash), '012345…4567');
});

test('extractMagnetLinksFromHtml deduplicates by infoHash and prefers wrapped gateway URLs', () => {
  const hash = 'abcdef1234567890abcdef1234567890abcdef12';
  const html = `
    <html><body>
      <a href="magnet:?xt=urn:btih:${hash}&dn=DEMO-001">Direct Magnet</a>
      <a href="https://keepshare.org/xyz123/magnet:?xt=urn:btih:${hash}&dn=DEMO-001.mp4&tr=udp%3A%2F%2Ft.example%3A80">KeepShare</a>
    </body></html>
  `;
  const list = extractMagnetLinksFromHtml(html);
  assert.equal(list.length, 1);
  assert.equal(list[0].isWrapped, true);
  assert.equal(list[0].wrapperHost, 'keepshare.org');
  assert.equal(list[0].displayName, 'DEMO-001.mp4');
  assert.match(buildWebtorPlayUrl(list[0].magnetUri), /^https:\/\/webtor\.io\/#\/show\?magnet=/);
});
