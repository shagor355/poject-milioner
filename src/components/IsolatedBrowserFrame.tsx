import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Globe, Loader2, RotateCw, ShieldCheck } from 'lucide-react';
import type { SearchEngine } from '../../shared/types.ts';
import { isElectronDesktop } from '../lib/desktopBridge.ts';

export function resolveUrlOrSearch(input: string, engine: SearchEngine): string {
  const trimmed = input.trim();
  if (!trimmed) return 'https://www.google.com/';
  if (trimmed === 'about:newtab') return 'about:newtab';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(trimmed)) return `https://${trimmed}`;
  const encoded = encodeURIComponent(trimmed);
  switch (engine) {
    case 'duckduckgo':
      return `https://duckduckgo.com/?q=${encoded}`;
    case 'bing':
      return `https://www.bing.com/search?q=${encoded}`;
    case 'brave':
      return `https://search.brave.com/search?q=${encoded}`;
    default:
      return `https://www.google.com/search?q=${encoded}`;
  }
}

export interface WebviewNavCommand {
  nonce: number;
  type: 'back' | 'forward' | 'reload';
}

interface ElectronWebviewElement extends HTMLElement {
  src: string;
  getURL?: () => string;
  loadURL?: (url: string) => Promise<void>;
  reload?: () => void;
  goBack?: () => void;
  goForward?: () => void;
  canGoBack?: () => boolean;
  canGoForward?: () => boolean;
  setZoomFactor?: (factor: number) => void;
  setAudioMuted?: (muted: boolean) => void;
}

interface IsolatedBrowserFrameProps {
  browserId: string;
  tabKey?: string;
  partition?: string;
  userAgent?: string;
  muted?: boolean;
  url: string;
  zoomPercent: number;
  reloadNonce?: number;
  navCommand?: WebviewNavCommand | null;
  compact?: boolean;
  onNavigateInProfile: (browserId: string, nextUrl: string) => void;
  onPopupInProfile: (
    browserId: string,
    popupUrl: string,
    source: 'window.open' | 'target_blank' | 'popup'
  ) => void;
  onNativeHistoryChange?: (canGoBack: boolean, canGoForward: boolean) => void;
  onOpenRealChrome?: (browserId: string, url: string) => void;
}

/**
 * Dual-Runtime Isolated Mobile Chrome Browser Frame (720x1600 HD+):
 * - On Windows 11 Electron Desktop: mounts a REAL Chromium `<webview>` bound to `persist:browser-XX`
 *   with stable non-reloading lifecycle, real `goBack`/`goForward`/`reload`, and zero redirect loops.
 * - In Cloud Web Preview: uses the SSRF-hardened `/api/browse` isolated cookie-jar proxy.
 */
export const IsolatedBrowserFrame: React.FC<IsolatedBrowserFrameProps> = ({
  browserId,
  tabKey = 'tab-1',
  partition,
  userAgent,
  muted = false,
  url,
  zoomPercent,
  reloadNonce = 0,
  navCommand = null,
  compact = false,
  onNavigateInProfile,
  onPopupInProfile,
  onNativeHistoryChange,
  onOpenRealChrome,
}) => {
  const electronMode = isElectronDesktop();
  const safeUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  const effectivePartition = partition || `persist:${browserId}`;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [domReady, setDomReady] = useState(false);
  const [containerWidth, setContainerWidth] = useState<number>(0);

  // Android 411dp Smallest Width (411x914 @ 1.75x = 720x1600 HD+ real mobile density)
  const ANDROID_DPI_WIDTH = 411;

  // Keep initial URL frozen so React NEVER overwrites the <webview> `src` attribute on redirects!
  const initialSrcRef = useRef<string>(safeUrl);
  const lastCommittedUrlRef = useRef<string>(safeUrl);
  const viewportBoxRef = useRef<HTMLDivElement | null>(null);
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const lastCmdNonceRef = useRef<number>(0);

  // Measure card/phone viewport width so both grid cards & full view match true 411dp Android density
  useEffect(() => {
    const el = viewportBoxRef.current;
    if (!el) return;
    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Stable refs for callbacks so <webview> listeners NEVER tear down on parent SSE ticks
  const onNavRef = useRef(onNavigateInProfile);
  const onPopupRef = useRef(onPopupInProfile);
  const onHistoryRef = useRef(onNativeHistoryChange);
  const onRealChromeRef = useRef(onOpenRealChrome);
  onNavRef.current = onNavigateInProfile;
  onPopupRef.current = onPopupInProfile;
  onHistoryRef.current = onNativeHistoryChange;
  onRealChromeRef.current = onOpenRealChrome;

  const userZoom = Math.max(0.5, Math.min(2, zoomPercent / 100));
  const fitScale =
    containerWidth > 0 ? Math.max(0.35, Math.min(2.5, (containerWidth / ANDROID_DPI_WIDTH) * userZoom)) : userZoom;

  const fitScaleRef = useRef(fitScale);
  const mutedRef = useRef(muted);
  fitScaleRef.current = fitScale;
  mutedRef.current = muted;

  const preloadUrl =
    typeof window !== 'undefined' ? window.desktopBridge?.webviewPreloadUrl || '' : '';

  const proxySrc = `/api/browse?browserId=${encodeURIComponent(browserId)}&url=${encodeURIComponent(
    safeUrl
  )}&_r=${reloadNonce}`;

  // Listen for native Electron <webview> popups routed to THIS profile's Tab 2
  useEffect(() => {
    if (!electronMode || !window.desktopBridge) return;
    return window.desktopBridge.onWebviewPopup((data) => {
      if (data.browserId !== browserId) return;
      onPopupRef.current(browserId, data.url, data.source);
    });
  }, [electronMode, browserId]);

  // Attach native <webview> event listeners ONCE per mounted webview instance
  useEffect(() => {
    if (!electronMode) return;
    const wv = webviewRef.current;
    if (!wv) return;

    const syncHistoryFlags = () => {
      try {
        onHistoryRef.current?.(Boolean(wv.canGoBack?.()), Boolean(wv.canGoForward?.()));
      } catch {}
    };

    const handleStart = () => {
      setLoading(true);
      setLoadError(null);
    };
    const handleStop = () => {
      setLoading(false);
      syncHistoryFlags();
    };
    const handleDomReady = () => {
      setDomReady(true);
      setLoading(false);
      try {
        wv.setZoomFactor?.(fitScaleRef.current);
        wv.setAudioMuted?.(mutedRef.current);
      } catch {}
      syncHistoryFlags();
    };
    const handleNav = (ev: Event & { url?: string }) => {
      const nextUrl = ev.url || wv.getURL?.() || '';
      if (nextUrl && /^https?:\/\//i.test(nextUrl)) {
        lastCommittedUrlRef.current = nextUrl;
        onNavRef.current(browserId, nextUrl);
      }
      syncHistoryFlags();
    };
    const handleFailLoad = (
      ev: Event & { errorCode?: number; errorDescription?: string; isMainFrame?: boolean }
    ) => {
      // Ignore benign -3 ERR_ABORTED fired during normal redirects (YouTube, Google, Instagram)
      if (ev.errorCode === -3 || ev.isMainFrame === false) return;
      setLoading(false);
      setLoadError(ev.errorDescription || `Load failed (code ${ev.errorCode ?? 'unknown'})`);
    };
    const handleCrash = () => {
      setTimeout(() => {
        try {
          wv.reload?.();
        } catch {}
      }, 600);
    };

    wv.addEventListener('did-start-loading', handleStart);
    wv.addEventListener('did-stop-loading', handleStop);
    wv.addEventListener('dom-ready', handleDomReady);
    wv.addEventListener('did-navigate', handleNav);
    wv.addEventListener('did-navigate-in-page', handleNav);
    wv.addEventListener('did-fail-load', handleFailLoad);
    wv.addEventListener('render-process-gone', handleCrash);

    return () => {
      wv.removeEventListener('did-start-loading', handleStart);
      wv.removeEventListener('did-stop-loading', handleStop);
      wv.removeEventListener('dom-ready', handleDomReady);
      wv.removeEventListener('did-navigate', handleNav);
      wv.removeEventListener('did-navigate-in-page', handleNav);
      wv.removeEventListener('did-fail-load', handleFailLoad);
      wv.removeEventListener('render-process-gone', handleCrash);
    };
  }, [electronMode, browserId, tabKey]);

  // Programmatically navigate ONLY when user explicitly requests a different URL
  useEffect(() => {
    if (!electronMode) return;
    if (safeUrl === lastCommittedUrlRef.current) return;
    const wv = webviewRef.current;
    if (!wv) return;
    lastCommittedUrlRef.current = safeUrl;
    setLoadError(null);
    setLoading(true);
    if (domReady && typeof wv.loadURL === 'function') {
      wv.loadURL(safeUrl).catch(() => {});
    } else {
      wv.src = safeUrl;
    }
  }, [electronMode, domReady, safeUrl]);

  // Execute real Chromium Back / Forward / Reload commands
  useEffect(() => {
    if (!electronMode || !navCommand || navCommand.nonce === lastCmdNonceRef.current) return;
    lastCmdNonceRef.current = navCommand.nonce;
    const wv = webviewRef.current;
    if (!wv) return;
    try {
      if (navCommand.type === 'back' && wv.canGoBack?.()) {
        wv.goBack?.();
      } else if (navCommand.type === 'forward' && wv.canGoForward?.()) {
        wv.goForward?.();
      } else if (navCommand.type === 'reload') {
        setLoadError(null);
        wv.reload?.();
      }
    } catch {}
  }, [electronMode, navCommand]);

  // Trigger native <webview> reload when reloadNonce increments
  useEffect(() => {
    if (!electronMode || !domReady || reloadNonce === 0) return;
    try {
      setLoadError(null);
      webviewRef.current?.reload?.();
    } catch {}
  }, [electronMode, domReady, reloadNonce]);

  // Live 411dp Zoom & Audio Mute sync on native <webview>
  useEffect(() => {
    if (!electronMode || !domReady) return;
    try {
      webviewRef.current?.setZoomFactor?.(fitScale);
      webviewRef.current?.setAudioMuted?.(muted);
    } catch {}
  }, [electronMode, domReady, fitScale, muted]);

  // Cloud web proxy loading reset & postMessage bridge
  useEffect(() => {
    if (!electronMode) {
      setLoading(true);
    }
  }, [electronMode, proxySrc]);

  useEffect(() => {
    if (electronMode) return;
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const data = ev.data;
      if (!data || data.browserId !== browserId) return;

      if (data.type === '24MB_NAV' && typeof data.url === 'string') {
        onNavRef.current(browserId, data.url);
      } else if (data.type === '24MB_POPUP' && typeof data.url === 'string') {
        const srcKind =
          data.source === 'window.open' || data.source === 'popup' ? data.source : 'target_blank';
        onPopupRef.current(browserId, data.url, srcKind);
      } else if (data.type === '24MB_OPEN_REAL_CHROME' && typeof data.url === 'string') {
        onRealChromeRef.current?.(browserId, data.url);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [electronMode, browserId]);

  const virtualIframeWidthPx = Math.round(ANDROID_DPI_WIDTH / userZoom);

  return (
    <div className="relative flex-1 w-full h-full bg-[#070A11] overflow-hidden flex flex-col">
      {loading && (
        <div className="absolute inset-x-0 top-0 z-20 flex items-center gap-1.5 px-2.5 py-1 bg-[#081324]/95 border-b border-[#38BDF8]/40 text-[10px] font-mono text-[#00E5FF]">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span className="truncate">Loading {safeUrl.replace(/^https?:\/\//, '')}…</span>
        </div>
      )}

      {loadError && electronMode && (
        <div className="absolute inset-x-2 top-8 z-30 rounded-xl bg-[#1F0810]/95 border border-[#FF3B5C]/60 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-[#FF7A90] shadow-lg">
          <span className="flex items-center gap-1.5 truncate">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{loadError}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              webviewRef.current?.reload?.();
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FF3B5C] text-white text-[10px] font-bold shrink-0 cursor-pointer"
          >
            <RotateCw className="w-3 h-3" />
            Retry
          </button>
        </div>
      )}

      <div ref={viewportBoxRef} className="relative flex-1 w-full h-full overflow-hidden bg-white">
        {electronMode ? (
          // Real Native Chromium <webview> (411dp Android density on 720x1600 HD+ bound to persist:browser-XX)
          React.createElement('webview', {
            key: `${browserId}:${tabKey}`,
            ref: (el: ElectronWebviewElement | null) => {
              webviewRef.current = el;
            },
            src: initialSrcRef.current,
            partition: effectivePartition,
            useragent: userAgent || undefined,
            preload: preloadUrl || undefined,
            webpreferences: 'contextIsolation=yes,nodeIntegration=no,backgroundThrottling=no',
            style: { width: '100%', height: '100%', display: 'flex', border: '0' },
          })
        ) : (
          <iframe
            key={`${browserId}:${tabKey}`}
            src={proxySrc}
            title={`Isolated Mobile Browser ${browserId}`}
            sandbox="allow-same-origin allow-forms allow-scripts allow-popups"
            referrerPolicy="no-referrer"
            onLoad={() => setLoading(false)}
            className="border-0 origin-top-left bg-white block"
            style={{
              width: `${virtualIframeWidthPx}px`,
              height: `${100 / fitScale}%`,
              transform: `scale(${fitScale})`,
            }}
          />
        )}
      </div>

      {!compact && (
        <div className="px-2.5 py-1 bg-[#081324] border-t border-[#1D2940] flex items-center justify-between text-[9.5px] font-mono text-[#94A3B8]">
          <span className="flex items-center gap-1 truncate">
            {electronMode ? (
              <ShieldCheck className="w-3 h-3 text-[#00F5B8] shrink-0" />
            ) : (
              <Globe className="w-3 h-3 text-[#10D97B] shrink-0" />
            )}
            <span className="truncate">{safeUrl.replace(/^https?:\/\//, '')}</span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="text-[#00F5B8] font-bold">411dp</span>
            <span className="text-[#38BDF8]">{zoomPercent}%</span>
          </span>
        </div>
      )}
    </div>
  );
};
