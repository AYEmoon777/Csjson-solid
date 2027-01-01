import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPikPakShareBreadcrumbs,
  buildPikPakShareDetailApiUrl,
  buildPikPakShareItemUrl,
  dedupeCatalogItems,
  extractMultiVideoCatalogFromHtml,
  formatCatalogDuration,
  formatCatalogSize,
  isCloudShareCatalogUrl,
  isLikelyMultiVideoListingUrl,
  normalizeCloudShareUrl,
  paginateCatalogItems,
  parsePikPakShareApiPayload,
  parsePikPakShareUrl,
  parseQuarkShareDetailPayload,
  parseQuarkShareTokenPayload,
  parseQuarkShareUrl,
  streamMultiVideoCatalog,
  type CatalogVideoItem,
  type MultiVideoCatalogMeta,
} from './multiVideoCatalog.ts';

test('parsePikPakShareUrl extracts shareId, parentId, folderChain, and rejects non-share URLs', () => {
  const nested = parsePikPakShareUrl(
    'https://mypikpak.com/s/VP6YfZkePHcEC4F76s18tDs3o2/AACz5LWtV-e_vwkpVFpTfHuWo2_VP4/AADjIo_gXFsnylGrPGN1KJoBo2_VP5'
  );
  assert.ok(nested);
  assert.equal(nested.shareId, 'VP6YfZkePHcEC4F76s18tDs3o2');
  assert.equal(nested.parentId, 'AADjIo_gXFsnylGrPGN1KJoBo2_VP5');
  assert.deepEqual(nested.folderChain, [
    'AACz5LWtV-e_vwkpVFpTfHuWo2_VP4',
    'AADjIo_gXFsnylGrPGN1KJoBo2_VP5',
  ]);
  assert.equal(nested.origin, 'https://mypikpak.com');

  const root = parsePikPakShareUrl('https://mypikpak.com/s/VP6YfZkePHcEC4F76s18tDs3o2/');
  assert.ok(root);
  assert.equal(root.shareId, 'VP6YfZkePHcEC4F76s18tDs3o2');
  assert.equal(root.parentId, undefined);
  assert.deepEqual(root.folderChain, []);

  assert.equal(parsePikPakShareUrl('https://example.com/s/VP6YfZkePHcEC4F76s18tDs3o2'), null);
  assert.equal(parsePikPakShareUrl('https://mypikpak.com/drive/all'), null);

  const crumbs = buildPikPakShareBreadcrumbs(nested);
  assert.equal(crumbs.length, 3);
  assert.equal(crumbs[0].label, '根目录');
  assert.equal(crumbs[2].label, '当前目录');
});

test('buildPikPakShareDetailApiUrl and buildPikPakShareItemUrl construct valid URLs', () => {
  const target = parsePikPakShareUrl(
    'https://mypikpak.com/s/SHARE12345/FOLDERAAA111'
  )!;
  const apiUrl = buildPikPakShareDetailApiUrl({
    shareId: target.shareId,
    parentId: target.parentId,
    pageToken: 'tok_2',
    limit: 100,
  });
  assert.match(apiUrl, /^https:\/\/api-drive\.mypikpak\.com\/drive\/v1\/share\/detail\?/);
  assert.match(apiUrl, /share_id=SHARE12345/);
  assert.match(apiUrl, /parent_id=FOLDERAAA111/);
  assert.match(apiUrl, /page_token=tok_2/);

  const childUrl = buildPikPakShareItemUrl(target, 'VIDFILE999', 'file');
  assert.equal(childUrl, 'https://mypikpak.com/s/SHARE12345/FOLDERAAA111/VIDFILE999');
});

test('parsePikPakShareApiPayload extracts videos & folders, skips non-media junk, and captures direct stream links', () => {
  const target = parsePikPakShareUrl('https://mypikpak.com/s/SHARE12345/ROOTFOLDER1')!;
  const parsed = parsePikPakShareApiPayload(
    {
      total_count: 142,
      next_page_token: 'NEXT_PAGE_TOKEN',
      files: [
        {
          id: 'DIR_001',
          kind: 'drive#folder',
          name: 'Collection Season 1',
          thumbnail_link: 'https://cdn.example.com/dir1.jpg',
        },
        {
          id: 'VID_001',
          kind: 'drive#file',
          name: 'Movie Demo 1080p.mp4',
          mime_type: 'video/mp4',
          file_extension: '.mp4',
          size: '2147483648',
          thumbnail_link: 'https://cdn.example.com/vid1.jpg',
          params: { duration: '5425' },
          medias: [
            {
              resolution_name: '1080P',
              link: { url: 'https://dl-a10b-0862.mypikpak.com/download/?fid=abc&category=original' },
            },
          ],
        },
        {
          id: 'JUNK_001',
          kind: 'drive#file',
          name: 'readme.txt',
          mime_type: 'text/plain',
        },
      ],
    },
    target
  );

  assert.equal(parsed.totalCount, 142);
  assert.equal(parsed.nextPageToken, 'NEXT_PAGE_TOKEN');
  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].isFolder, true);
  assert.equal(parsed.items[0].folderId, 'DIR_001');
  assert.equal(parsed.items[1].isFolder, false);
  assert.equal(parsed.items[1].durationLabel, '1:30:25');
  assert.equal(parsed.items[1].sizeLabel, '2.0 GB');
  assert.match(parsed.items[1].streamUrl || '', /category=original/);
});

test('extractMultiVideoCatalogFromHtml parses Nuxt 3 directory payloads and standard homepage cards', () => {
  const nuxtPayload = [
    ['Reactive', 1],
    { data: 2 },
    { filesRes: 3 },
    { files: 4, total_count: 14 },
    [5, 9],
    { id: 6, name: 7, kind: 8, thumbnail_link: 12 },
    'FILE0001_ABC',
    'Alpha Clip 01.mp4',
    'drive#file',
    { id: 10, name: 11, kind: 8, thumbnail_link: 13 },
    'FILE0002_XYZ',
    'Beta Clip 02.mp4',
    'https://cdn.example.com/a.jpg',
    'https://cdn.example.com/b.jpg',
    '10',
  ];
  const nuxtHtml = `<html><head><title>Demo Share</title></head><body><script type="application/json" id="__NUXT_DATA__">${JSON.stringify(
    nuxtPayload
  )}</script></body></html>`;
  const nuxtRes = extractMultiVideoCatalogFromHtml(
    nuxtHtml,
    'https://mypikpak.com/s/SHARE12345/PARENT9999'
  );
  assert.equal(nuxtRes.sourceKind, 'nuxt-data');
  assert.equal(nuxtRes.items.length, 2);
  assert.equal(nuxtRes.totalCount, 10);

  const cardsHtml = `<html><head><title>Video Home</title></head><body><div class="list">
    <a class="card" href="/watch/101"><img src="https://img.example.com/101.jpg" /><h3>First Movie Title</h3></a>
    <a class="card" href="/watch/102"><img src="https://img.example.com/102.jpg" /><h3>Second Movie Title</h3></a>
    <a class="card" href="/watch/103"><img src="https://img.example.com/103.jpg" /><h3>Third Movie Title</h3></a>
  </div></body></html>`;
  const cardsRes = extractMultiVideoCatalogFromHtml(cardsHtml, 'https://videos.example.com/');
  assert.equal(cardsRes.sourceKind, 'html-cards');
  assert.ok(cardsRes.items.length >= 3);
});

test('dedupeCatalogItems, paginateCatalogItems, formatting, and listing URL heuristics work', () => {
  const deduped = dedupeCatalogItems([
    { id: 'v1', title: 'Alpha', detailUrl: 'https://x.test/1', source: 'pikpak-api' },
    {
      id: 'v1',
      title: 'Alpha',
      detailUrl: 'https://x.test/1',
      posterUrl: 'https://cdn.test/1.jpg',
      source: 'pikpak-api',
    },
    { id: 'v2', title: 'Beta', detailUrl: 'https://x.test/2', source: 'pikpak-api' },
  ]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].posterUrl, 'https://cdn.test/1.jpg');

  const paged = paginateCatalogItems(Array.from({ length: 45 }, (_, i) => i), 2, 20);
  assert.equal(paged.page, 2);
  assert.equal(paged.totalPages, 3);
  assert.equal(paged.startIndex, 20);
  assert.equal(paged.endIndex, 40);
  assert.equal(paged.items.length, 20);

  assert.equal(formatCatalogSize(1536 * 1024 * 1024), '1.5 GB');
  assert.equal(formatCatalogDuration(75), '01:15');
  assert.equal(formatCatalogDuration(3661), '1:01:01');
  assert.equal(isLikelyMultiVideoListingUrl('https://mypikpak.com/s/VP6YfZkePHcEC4F76s18tDs3o2'), true);
  assert.equal(isLikelyMultiVideoListingUrl('https://site.test/movies/popular'), true);
});

test('streamMultiVideoCatalog streams paginated PikPak API results progressively and falls back to HTML on API failure', async () => {
  const shareUrl = 'https://mypikpak.com/s/VP6YfZkePHcEC4F76s18tDs3o2/ROOTFOLDER999';
  const batches: Array<{ count: number; meta: MultiVideoCatalogMeta }> = [];

  const result = await streamMultiVideoCatalog(
    shareUrl,
    async (url) => {
      if (url.includes('page_token=p2')) {
        return {
          finalUrl: url,
          status: 200,
          body: JSON.stringify({
            total_count: 3,
            files: [{ id: 'V3', kind: 'drive#file', name: 'Clip 3.mp4', mime_type: 'video/mp4' }],
          }),
        };
      }
      return {
        finalUrl: url,
        status: 200,
        body: JSON.stringify({
          total_count: 3,
          next_page_token: 'p2',
          files: [
            { id: 'V1', kind: 'drive#file', name: 'Clip 1.mp4', mime_type: 'video/mp4' },
            { id: 'V2', kind: 'drive#file', name: 'Clip 2.mp4', mime_type: 'video/mp4' },
          ],
        }),
      };
    },
    {
      onBatch: (items: CatalogVideoItem[], meta: MultiVideoCatalogMeta) => {
        batches.push({ count: items.length, meta });
      },
    }
  );

  assert.equal(result.items.length, 3);
  assert.equal(result.meta.isStreaming, false);
  assert.ok(batches.some((b) => b.count === 2 && b.meta.isStreaming === true));
  assert.equal(batches[batches.length - 1].count, 3);

  // Fallback to HTML when API fails
  const fallbackResult = await streamMultiVideoCatalog(
    shareUrl,
    async (url) => {
      if (url.includes('api-drive.mypikpak.com')) {
        return { finalUrl: url, status: 403, body: '{"error":"blocked"}' };
      }
      return {
        finalUrl: shareUrl,
        status: 200,
        body: `<html><body><div class="list">
          <a class="card" href="/s/VP6YfZkePHcEC4F76s18tDs3o2/F1"><img src="https://img.test/1.jpg" /><h3>Sample Video One.mp4</h3></a>
          <a class="card" href="/s/VP6YfZkePHcEC4F76s18tDs3o2/F2"><img src="https://img.test/2.jpg" /><h3>Sample Video Two.mp4</h3></a>
        </div></body></html>`,
      };
    },
    { onBatch: () => {} }
  );
  assert.equal(fallbackResult.items.length, 2);
  assert.equal(fallbackResult.meta.sourceKind, 'html-cards');
});

test('parseQuarkShareUrl parses bare share links, hash routes, folder ids, and passcodes', () => {
  const bare = parseQuarkShareUrl('pan.quark.cn/s/831c2b492c75#/list/share');
  assert.ok(bare);
  assert.equal(bare.pwdId, '831c2b492c75');
  assert.equal(bare.pdirFid, '0');
  assert.equal(bare.origin, 'https://pan.quark.cn');

  assert.equal(
    normalizeCloudShareUrl('pan.quark.cn/s/831c2b492c75#/list/share'),
    'https://pan.quark.cn/s/831c2b492c75#/list/share'
  );
  assert.equal(isCloudShareCatalogUrl('pan.quark.cn/s/831c2b492c75#/list/share'), true);
  assert.equal(isLikelyMultiVideoListingUrl('pan.quark.cn/s/831c2b492c75#/list/share'), true);

  const nested = parseQuarkShareUrl(
    'https://pan.quark.cn/s/831c2b492c75?pwd=Ab12#/list/share/4d720f587eb94286b5ccba64f94fa120'
  );
  assert.ok(nested);
  assert.equal(nested.passcode, 'Ab12');
  assert.equal(nested.pdirFid, '4d720f587eb94286b5ccba64f94fa120');

  assert.equal(parseQuarkShareUrl('https://pan.baidu.com/s/12345'), null);
});

test('parseQuarkShareDetailPayload extracts video covers/4K/duration without misusing image preview_url as streamUrl', () => {
  const target = parseQuarkShareUrl('pan.quark.cn/s/831c2b492c75#/list/share')!;
  const detail = parseQuarkShareDetailPayload(
    {
      code: 0,
      data: {
        share: { title: 'F 复仇者联盟', all_file_num: 19, file_only_num: 12 },
        list: [
          {
            fid: 'DIR_1',
            file_name: '复仇者联盟1 (2012)',
            dir: true,
            file_type: 0,
            include_items: 2,
          },
          {
            fid: 'VID_1',
            file_name: '2012 UHD BluRay REMUX 2160p.mkv',
            pdir_fid: 'DIR_1',
            dir: false,
            file_type: 1,
            category: 1,
            format_type: 'video/x-matroska',
            size: 60280774394,
            duration: 8576,
            video_max_resolution: '4k',
            video_width: 3840,
            video_height: 2160,
            thumbnail: 'https://thumb.quark.cn/small.png',
            big_thumbnail: 'https://thumb.quark.cn/big.png',
            preview_url: 'https://dl.quark.cn/preview_webp',
          },
          {
            fid: 'TXT_1',
            file_name: 'readme.txt',
            dir: false,
            file_type: 1,
          },
        ],
      },
      metadata: { _total: 3 },
    },
    target,
    { folderLabel: '复仇者联盟1 (2012)' }
  );

  assert.equal(detail.title, 'F 复仇者联盟');
  assert.equal(detail.folders.length, 1);
  assert.equal(detail.folders[0].badge, '含 2 项');
  assert.equal(detail.videos.length, 1);
  const vid = detail.videos[0];
  assert.equal(vid.streamUrl, undefined); // preview_url is an image, NOT a video stream
  assert.equal(vid.posterUrl, 'https://thumb.quark.cn/big.png');
  assert.deepEqual(vid.posterFallbacks, [
    'https://dl.quark.cn/preview_webp',
    'https://thumb.quark.cn/small.png',
  ]);
  assert.equal(vid.resolutionLabel, '4K');
  assert.equal(vid.durationLabel, '2:22:56');
  assert.equal(vid.folderLabel, '复仇者联盟1 (2012)');
  assert.match(vid.badge || '', /4K/);

  const pwdErr = parseQuarkShareTokenPayload({ code: 41012, message: 'passcode error' });
  assert.equal(pwdErr.passwordRequired, true);
});

test('streamMultiVideoCatalog unwraps Quark root wrapper folder, streams nested videos, and handles folder mode & passcodes', async () => {
  const shareUrl = 'pan.quark.cn/s/831c2b492c75#/list/share';
  const fetcher = async (url: string, opts?: { method?: string; body?: string }) => {
    if (url.includes('/sharepage/token')) {
      assert.equal(opts?.method, 'POST');
      return {
        finalUrl: url,
        status: 200,
        body: JSON.stringify({
          code: 0,
          data: { stoken: 'TEST_STOKEN_ABC=', title: 'F 复仇者联盟' },
        }),
      };
    }
    const u = new URL(url);
    const pdir = u.searchParams.get('pdir_fid');
    if (pdir === '0') {
      return {
        finalUrl: url,
        status: 200,
        body: JSON.stringify({
          code: 0,
          data: {
            share: { title: 'F 复仇者联盟', all_file_num: 6, file_only_num: 2 },
            list: [{ fid: 'ROOT_WRAP', file_name: 'F 复仇者联盟', dir: true, file_type: 0, include_items: 2 }],
          },
          metadata: { _total: 1 },
        }),
      };
    }
    if (pdir === 'ROOT_WRAP') {
      return {
        finalUrl: url,
        status: 200,
        body: JSON.stringify({
          code: 0,
          data: {
            list: [
              { fid: 'MOV_1', file_name: '复仇者联盟1 (2012)', dir: true, file_type: 0, include_items: 1 },
              { fid: 'MOV_2', file_name: '复仇者联盟2 (2015)', dir: true, file_type: 0, include_items: 1 },
            ],
          },
          metadata: { _total: 2 },
        }),
      };
    }
    if (pdir === 'MOV_1') {
      return {
        finalUrl: url,
        status: 200,
        body: JSON.stringify({
          code: 0,
          data: {
            list: [
              {
                fid: 'VID_1',
                file_name: 'Avengers.1.4K.mkv',
                pdir_fid: 'MOV_1',
                dir: false,
                file_type: 1,
                category: 1,
                video_max_resolution: '4k',
                duration: 8576,
                size: 50000000000,
                big_thumbnail: 'https://thumb.quark.cn/a1.png',
              },
            ],
          },
          metadata: { _total: 1 },
        }),
      };
    }
    return {
      finalUrl: url,
      status: 200,
      body: JSON.stringify({
        code: 0,
        data: {
          list: [
            {
              fid: 'VID_2',
              file_name: 'Avengers.2.1080p.mkv',
              pdir_fid: 'MOV_2',
              dir: false,
              file_type: 1,
              category: 1,
              video_max_resolution: 'super',
              duration: 8460,
              size: 20000000000,
              big_thumbnail: 'https://thumb.quark.cn/a2.png',
            },
          ],
        },
        metadata: { _total: 1 },
      }),
    };
  };

  // Auto flat mode unwraps ROOT_WRAP and streams all nested videos with parent folder labels
  const flatRes = await streamMultiVideoCatalog(shareUrl, fetcher, { onBatch: () => {} });
  assert.equal(flatRes.meta.provider, 'quark');
  assert.equal(flatRes.meta.quarkViewMode, 'flat');
  assert.equal(flatRes.meta.sourceKind, 'quark-api');
  assert.equal(flatRes.items.length, 2);
  assert.equal(flatRes.items[0].folderLabel, '复仇者联盟1 (2012)');
  assert.equal(flatRes.items[1].resolutionLabel, '1080P');

  // Explicit folder mode stays at root folder view
  const folderRes = await streamMultiVideoCatalog(shareUrl, fetcher, {
    quarkMode: 'folder',
    onBatch: () => {},
  });
  assert.equal(folderRes.meta.quarkViewMode, 'folder');
  assert.equal(folderRes.items.length, 1);
  assert.equal(folderRes.items[0].isFolder, true);

  // Passcode-required share returns structured passwordRequired meta
  const lockedRes = await streamMultiVideoCatalog(
    shareUrl,
    async (url) => ({
      finalUrl: url,
      status: 200,
      body: JSON.stringify({ code: 41012, message: 'need passcode' }),
    }),
    { onBatch: () => {} }
  );
  assert.equal(lockedRes.items.length, 0);
  assert.equal(lockedRes.meta.passwordRequired, true);
});

