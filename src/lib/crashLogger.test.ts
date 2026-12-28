import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAllCrashLogs,
  formatCrashLogsForShare,
  loadLocalCrashLogs,
  recordCrashLog,
  sanitizeCrashText,
} from './crashLogger.ts';

describe('crashLogger', () => {
  it('sanitizes cookies, bearer tokens, and secret query parameters', () => {
    const raw =
      'Error fetching https://example.com/api?token=abc123&api_key=xyz999\nAuthorization: Bearer supersecret.jwt.token\nCookie: session=mysecretcookie';
    const clean = sanitizeCrashText(raw);
    assert.ok(!clean.includes('abc123'));
    assert.ok(!clean.includes('xyz999'));
    assert.ok(!clean.includes('supersecret.jwt.token'));
    assert.ok(!clean.includes('mysecretcookie'));
    assert.ok(clean.includes('[REDACTED]'));
  });

  it('persists fatal crash records, ignores benign noise, deduplicates bursts, and formats share text', async () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      location: { href: 'http://localhost:3000/' },
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
      },
      dispatchEvent: () => true,
    };
    try {
      await clearAllCrashLogs();

      const noisy = recordCrashLog({
        source: 'js_error',
        title: 'Error',
        message: 'ResizeObserver loop limit exceeded',
      });
      assert.equal(noisy, null);

      const first = recordCrashLog({
        source: 'react_error',
        level: 'fatal',
        title: 'TypeError',
        message: 'Cannot read properties of null (reading title)',
        stack: 'TypeError: Cannot read properties of null\n    at VideoDetailDrawer (app.js:12:4)',
      });
      assert.ok(first);

      // Immediate duplicate within 4s is dropped
      const dup = recordCrashLog({
        source: 'react_error',
        level: 'fatal',
        title: 'TypeError',
        message: 'Cannot read properties of null (reading title)',
      });
      assert.equal(dup, null);

      const logs = loadLocalCrashLogs();
      assert.equal(logs.length, 1);
      assert.equal(logs[0].source, 'react_error');

      const report = formatCrashLogsForShare(logs, {
        deviceSummary: 'Pixel · Android 11',
        appVersion: '1.2.0',
      });
      assert.ok(report.includes('云流源工坊 崩溃诊断日志'));
      assert.ok(report.includes('界面崩溃'));
      assert.ok(report.includes('Pixel · Android 11'));
      assert.ok(report.includes('VideoDetailDrawer'));

      const exitEntry = recordCrashLog({
        source: 'process_exit',
        level: 'fatal',
        title: '系统内存不足清理 (LMK)',
        message: '系统内存不足清理 (LMK) · 内存 PSS 420MB / RSS 560MB · 进程状态: 前台服务(悬浮播放)',
        stack: 'exitReason=3\nlastState=overlay_playing 1080P HLS sub=on fg=1',
      });
      assert.ok(exitEntry);
      const exitReport = formatCrashLogsForShare([exitEntry]);
      assert.ok(exitReport.includes('后台被杀 / 退出'));
      assert.ok(exitReport.includes('LMK'));
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });
});
