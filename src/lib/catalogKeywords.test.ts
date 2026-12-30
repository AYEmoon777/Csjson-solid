import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectKeywordLanguage,
  extractCatalogKeywordsFromTitles,
  extractCatalogKeywordsStreaming,
  extractKeywordsFromTitle,
  normalizeCatalogUrlKey,
  pickCatalogKeywordBatch,
} from './catalogKeywords.ts';
import {
  exportSiteMemoryBundle,
  getSavedKeywordsForSiteUrl,
  isCatalogUrlFavorited,
  mergeSiteMemoryRecords,
  parseAndValidateMemoryImport,
  removeCatalogKeywordsInMemory,
  removeFavoriteCatalogUrlInMemory,
  searchSiteMemoryRecords,
  toggleFavoriteCatalogUrlInMemory,
  upsertCatalogKeywordsInMemory,
} from './siteMemory.ts';

describe('catalogKeywords', () => {
  it('detects zh, en, ja, and mixed languages accurately', () => {
    assert.equal(detectKeywordLanguage('流浪地球'), 'zh');
    assert.equal(detectKeywordLanguage('Interstellar'), 'en');
    assert.equal(detectKeywordLanguage('三上悠亜'), 'ja');
    assert.equal(detectKeywordLanguage('千と千尋の神隠し'), 'ja');
    assert.equal(detectKeywordLanguage('SSIS-999 中文'), 'mixed');
  });

  it('extracts media codes (番号) while ignoring resolution/codec noise', () => {
    const items1 = extractKeywordsFromTitle('[1080p x265] SSIS-999 三上悠亜 HD中字.mp4');
    assert.ok(items1.some((k) => k.category === 'code' && k.term === 'SSIS-999'));
    assert.ok(!items1.some((k) => k.term.toLowerCase().includes('1080')));
    assert.ok(!items1.some((k) => k.term.toLowerCase().includes('x265')));

    const items2 = extractKeywordsFromTitle('FC2-PPV-1234567 2024 4K HEVC.mkv');
    assert.ok(items2.some((k) => k.category === 'code' && k.term === 'FC2-PPV-1234567'));
  });

  it('extracts person names (人名) from explicit slots and delimiters', () => {
    const items1 = extractKeywordsFromTitle('《沙丘2》主演：Timothee Chalamet, 张三丰 2024');
    assert.ok(items1.some((k) => k.category === 'person' && k.term === 'Timothee Chalamet'));
    assert.ok(items1.some((k) => k.category === 'person' && k.term === '张三丰'));

    const items2 = extractKeywordsFromTitle('深田えいみ - MIDV-123 1080p');
    assert.ok(items2.some((k) => k.category === 'person' && k.term === '深田えいみ'));
    assert.ok(items2.some((k) => k.category === 'code' && k.term === 'MIDV-123'));
  });

  it('classifies anime, tv, and movie titles cleanly', () => {
    const anime = extractKeywordsFromTitle('進撃の巨人 劇場版 1080p BDRip');
    assert.ok(anime.some((k) => k.category === 'anime' && k.lang === 'ja'));

    const tv = extractKeywordsFromTitle('Breaking Bad S01E02 1080p WEB-DL');
    assert.ok(tv.some((k) => k.category === 'tv' && k.term.includes('Breaking Bad')));

    const tvZh = extractKeywordsFromTitle('庆余年 第2季 4K');
    assert.ok(tvZh.some((k) => k.category === 'tv' && k.lang === 'zh'));

    const movie = extractKeywordsFromTitle('《奥本海默》(2023) 2160p');
    assert.ok(movie.some((k) => k.category === 'movie' && k.term === '奥本海默'));
  });

  it('streams keyword extraction in non-blocking chunks and supports AbortSignal', async () => {
    const titles = Array.from({ length: 45 }, (_, i) =>
      i % 3 === 0
        ? `SSIS-${100 + i} 三上悠亜 1080p.mp4`
        : i % 3 === 1
          ? `MovieTitle${i} (2024) 4K`
          : `AnimeShow${i} OVA 1080p`
    );

    const batches: number[] = [];
    const result = await extractCatalogKeywordsStreaming(titles, 'https://example.com/list/', {
      batchSize: 15,
      onBatch: (kws, progress) => {
        batches.push(progress.processed);
        assert.ok(kws.length > 0);
      },
    });
    assert.deepEqual(batches, [15, 30, 45]);
    assert.ok(result.length > 20);

    // Abort mid-stream
    const ac = new AbortController();
    let seenBatches = 0;
    await extractCatalogKeywordsStreaming(titles, 'https://example.com/list/', {
      batchSize: 12,
      signal: ac.signal,
      onBatch: () => {
        seenBatches += 1;
        if (seenBatches === 1) ac.abort();
      },
    });
    assert.equal(seenBatches, 1);
  });

  it('cycles batches cleanly with pickCatalogKeywordBatch (换一批)', () => {
    const titles = Array.from({ length: 30 }, (_, i) => `ABCD-${200 + i} 1080p`);
    const kws = extractCatalogKeywordsFromTitles(titles, 'https://example.com/s/1');
    const b0 = pickCatalogKeywordBatch(kws, { category: 'code', count: 6, batchIndex: 0, seedKey: 'k' });
    const b1 = pickCatalogKeywordBatch(kws, { category: 'code', count: 6, batchIndex: 1, seedKey: 'k' });
    assert.equal(b0.items.length, 6);
    assert.equal(b1.items.length, 6);
    assert.equal(b0.hasMore, true);
    const terms0 = new Set(b0.items.map((x) => x.term));
    const overlap = b1.items.filter((x) => terms0.has(x.term));
    assert.equal(overlap.length, 0);
  });

  it('normalizes catalog URLs consistently', () => {
    assert.equal(
      normalizeCatalogUrlKey('https://mypikpak.com/s/ABC123/#section'),
      'https://mypikpak.com/s/ABC123'
    );
  });
});

describe('siteMemory favorite URLs and bound keywords', () => {
  it('toggles favorite URLs, binds keywords, searches, exports/imports, and deletes accurately', () => {
    const url = 'https://mypikpak.com/s/VP6YfZkePHcEC4F76s18tDs3o2/';
    const t1 = toggleFavoriteCatalogUrlInMemory([], { url, title: '测试目录' });
    assert.equal(t1.favorited, true);
    assert.equal(isCatalogUrlFavorited(t1.records, url.replace(/\/$/, '')), true);
    assert.equal(t1.records.length, 1);

    // Upsert extracted keywords bound to this URL
    const kws = extractCatalogKeywordsFromTitles(
      [
        'SSIS-999 三上悠亜 1080p',
        '《沙丘2》(2024) 4K',
        '進撃の巨人 劇場版 OVA',
      ],
      url
    );
    const withKws = upsertCatalogKeywordsInMemory(t1.records, {
      siteUrl: 'https://mypikpak.com',
      sourceUrl: url,
      keywords: kws,
    });

    const loaded = getSavedKeywordsForSiteUrl(withKws, 'https://mypikpak.com', url);
    assert.ok(loaded.some((k) => k.category === 'code' && k.term === 'SSIS-999'));
    assert.ok(loaded.some((k) => k.category === 'movie' && k.term === '沙丘2'));

    // Search haystack matches saved keyword & favorite title
    assert.equal(searchSiteMemoryRecords(withKws, 'SSIS-999').length, 1);
    assert.equal(searchSiteMemoryRecords(withKws, '测试目录').length, 1);

    // JSON export -> import round-trip preserves favorites and keywords even with playbackVerified=false
    const bundleJson = exportSiteMemoryBundle(withKws);
    const parsed = parseAndValidateMemoryImport(bundleJson);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.records.length, 1);
    assert.equal(isCatalogUrlFavorited(parsed.records, url), true);
    assert.equal(parsed.records[0].playbackVerified, false);
    assert.equal(parsed.records[0].playableCount, 0);
    assert.ok((parsed.records[0].catalogKeywords?.length || 0) >= 3);

    // Merge preserves both sides' favorites & keywords
    const extraFav = toggleFavoriteCatalogUrlInMemory([], {
      url: 'https://mypikpak.com/s/OTHER456',
      title: '第二目录',
    }).records;
    const merged = mergeSiteMemoryRecords(parsed.records, extraFav, 'merge');
    assert.equal(merged[0].favoriteCatalogUrls?.length, 2);
    assert.ok((merged[0].catalogKeywords?.length || 0) >= 3);

    // Single keyword delete
    const afterSingle = removeCatalogKeywordsInMemory(merged, {
      sourceUrl: url,
      terms: ['SSIS-999'],
    });
    assert.ok(
      !getSavedKeywordsForSiteUrl(afterSingle, 'https://mypikpak.com', url).some(
        (k) => k.term === 'SSIS-999'
      )
    );

    // Delete by category
    const afterCat = removeCatalogKeywordsInMemory(afterSingle, {
      sourceUrl: url,
      category: 'movie',
    });
    assert.ok(
      !getSavedKeywordsForSiteUrl(afterCat, 'https://mypikpak.com', url).some(
        (k) => k.category === 'movie'
      )
    );

    // Delete all keywords for URL
    const afterAll = removeCatalogKeywordsInMemory(afterCat, {
      sourceUrl: url,
      clearAll: true,
    });
    assert.equal(getSavedKeywordsForSiteUrl(afterAll, 'https://mypikpak.com', url).length, 0);

    // Remove favorite URL
    const afterRmFav = removeFavoriteCatalogUrlInMemory(afterAll, afterAll[0].id, url);
    assert.equal(isCatalogUrlFavorited(afterRmFav, url), false);
    assert.equal(isCatalogUrlFavorited(afterRmFav, 'https://mypikpak.com/s/OTHER456'), true);
  });
});
