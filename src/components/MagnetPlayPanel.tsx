import { useState } from 'react';
import { Check, Copy, ExternalLink, Globe, Magnet, Play } from 'lucide-react';
import {
  buildWebtorPlayUrl,
  formatShortInfoHash,
  parseMagnetInfo,
} from '../lib/magnet';
import { openMagnetPlayer } from '../lib/nativeBrowser';

interface MagnetPlayPanelProps {
  magnetUrl: string;
  /** Optional wrapped gateway URL such as https://keepshare.org/xxxx/magnet:?... */
  gatewayUrl?: string;
  title?: string;
  /** Opens an HTTP/HTTPS URL inside the app's built-in browser */
  onOpenInAppBrowser?: (url: string) => void;
  /** Compact variant for drawers/cards */
  compact?: boolean;
}

export function MagnetPlayPanel({
  magnetUrl,
  gatewayUrl,
  title,
  onOpenInAppBrowser,
  compact = false,
}: MagnetPlayPanelProps) {
  const [copiedField, setCopiedField] = useState<'magnet' | 'hash' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);

  const info = parseMagnetInfo(gatewayUrl || magnetUrl) || parseMagnetInfo(magnetUrl);
  const effectiveMagnet = info?.magnetUri || magnetUrl.trim();
  const effectiveGateway =
    gatewayUrl && /^https?:\/\//i.test(gatewayUrl.trim())
      ? gatewayUrl.trim()
      : info?.isWrapped
        ? info.rawUrl
        : undefined;
  const webtorUrl = buildWebtorPlayUrl(effectiveMagnet);
  const shortHash = formatShortInfoHash(info?.infoHash);

  const copyText = async (text: string, field: 'magnet' | 'hash') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setNotice(field === 'hash' ? '已复制 InfoHash' : '已复制纯磁力链接');
      window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1800);
    } catch {
      setNotice('复制失败，请长按链接手动复制');
    }
  };

  const handleLaunchNative = async () => {
    if (launching) return;
    setLaunching(true);
    setNotice(null);
    try {
      const res = await openMagnetPlayer({
        magnetUri: effectiveMagnet,
        title: title || info?.displayName || undefined,
      });
      if (res.launched) {
        setNotice(res.usedChooser ? '已唤起系统播放器选择' : '已唤起本机磁力播放器');
      } else if (res.fallbackCopied) {
        setNotice('当前为网页预览环境，已复制磁力链接；请使用下方在线云播或粘贴至 PikPak / 115 / VLC');
      } else {
        setNotice('未检测到本机磁力应用，可点下方「Webtor 在线播」或复制至网盘');
      }
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div
      data-testid="magnet-play-panel"
      className={`rounded-lg border border-violet-200/90 bg-violet-50/75 ${
        compact ? 'p-2.5 space-y-2' : 'p-3 space-y-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div className="inline-flex items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1 rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shrink-0">
            <Magnet className="w-3 h-3 shrink-0" />
            磁力
          </span>
          <span className="text-[11.5px] font-semibold text-violet-950 truncate">
            {info?.displayName || '磁力视频直链'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-violet-700 shrink-0">
          {shortHash && (
            <span className="rounded bg-white/80 border border-violet-200/80 px-1.5 py-0.5">
              {shortHash}
            </span>
          )}
          {info && info.trackers.length > 0 && (
            <span className="rounded bg-white/80 border border-violet-200/80 px-1.5 py-0.5">
              {info.trackers.length} Tracker
            </span>
          )}
        </div>
      </div>

      <p className="text-[11px] leading-relaxed text-violet-900/80">
        磁力链接需通过本机磁力/网盘应用（如 PikPak、115、VLC、TorrServe）或在线云播打开播放，不支持直接抽帧切片。
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid="magnet-launch-native-btn"
          disabled={launching}
          onClick={() => void handleLaunchNative()}
          className="inline-flex items-center gap-1 rounded-md bg-violet-600 hover:bg-violet-700 disabled:opacity-60 px-2.5 py-1.5 text-[11px] font-medium text-white transition-colors whitespace-nowrap"
        >
          <Play className="w-3 h-3 shrink-0 fill-current" />
          <span>{launching ? '正在唤起...' : '唤起磁力播放器'}</span>
        </button>

        {effectiveGateway && onOpenInAppBrowser && (
          <button
            type="button"
            data-testid="magnet-open-gateway-btn"
            onClick={() => onOpenInAppBrowser(effectiveGateway)}
            className="inline-flex items-center gap-1 rounded-md border border-violet-300 bg-white hover:bg-violet-50 px-2.5 py-1.5 text-[11px] font-medium text-violet-800 transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3 h-3 shrink-0" />
            <span>{info?.wrapperHost?.includes('keepshare') ? 'KeepShare 云播' : '打开云播页'}</span>
          </button>
        )}

        {onOpenInAppBrowser && (
          <button
            type="button"
            data-testid="magnet-open-webtor-btn"
            onClick={() => onOpenInAppBrowser(webtorUrl)}
            className="inline-flex items-center gap-1 rounded-md border border-violet-200 bg-white hover:bg-violet-50 px-2.5 py-1.5 text-[11px] font-medium text-violet-800 transition-colors whitespace-nowrap"
          >
            <Globe className="w-3 h-3 shrink-0" />
            <span>Webtor 在线播</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => void copyText(effectiveMagnet, 'magnet')}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 transition-colors whitespace-nowrap"
        >
          {copiedField === 'magnet' ? (
            <Check className="w-3 h-3 shrink-0 text-emerald-600" />
          ) : (
            <Copy className="w-3 h-3 shrink-0" />
          )}
          <span>{copiedField === 'magnet' ? '已复制磁力' : '复制磁力'}</span>
        </button>

        {info?.infoHash && (
          <button
            type="button"
            onClick={() => void copyText(info.infoHash, 'hash')}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-600 transition-colors whitespace-nowrap"
          >
            {copiedField === 'hash' ? (
              <Check className="w-3 h-3 shrink-0 text-emerald-600" />
            ) : (
              <Copy className="w-3 h-3 shrink-0" />
            )}
            <span>{copiedField === 'hash' ? '已复制哈希' : '复制哈希'}</span>
          </button>
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="rounded border border-violet-200/80 bg-white/85 px-2.5 py-1.5 text-[11px] text-violet-900 leading-snug"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
