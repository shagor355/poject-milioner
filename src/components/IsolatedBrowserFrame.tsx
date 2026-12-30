import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Globe, KeyRound, Loader2, RotateCw, ShieldCheck } from 'lucide-react';
import type { SearchEngine } from '../../shared/types.ts';
import { isElectronDesktop } from '../lib/desktopBridge.ts';

function isAuthOrCaptchaUrl(urlStr: string): boolean {
  const lower = urlStr.toLowerCase();
  return [
    'instagram.com/accounts',
    'instagram.com/challenge',
    'instagram.com/auth_platform',
    'accountscenter.instagram.com',
    'accounts.meta.com',
    'facebook.com/login',
    'facebook.com/checkpoint',
    'accounts.google.com',
    'recaptcha',
    'challenges.cloudflare.com',
    'hcaptcha.com',
    'pr.social/login',
  ].some((p) => lower.includes(p));
}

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
  getWebContentsId?: () => number;
}

interface IsolatedBrowserFrameProps {
  browserId: string;
  tabKey?: string;
  partition?: string;
  userAgent?: string;
  forceMobileViewport?: boolean;
  muted?: boolean;
  url: string;
  zoomPercent: number;
  reloadNonce?: number;
  navCommand?: WebviewNavCommand | null;
  compact?: boolean;
  onNavigateInProfile: (browserId: string, nextUrl: string, tabKey?: string) => void;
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
  forceMobileViewport = false,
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
  const [containerHeight, setContainerHeight] = useState<number>(0);

  // Android 411dp Smallest Width (411x914 @ 1.75x = 720x1600 HD+ real mobile density)
  const ANDROID_DPI_WIDTH = 411;

  // Keep initial URL frozen so React NEVER overwrites the <webview> `src` attribute on redirects!
  const initialSrcRef = useRef<string>(safeUrl);
  const lastCommittedUrlRef = useRef<string>(safeUrl);
  const viewportBoxRef = useRef<HTMLDivElement | null>(null);
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const lastCmdNonceRef = useRef<number>(0);

  // Measure card/phone viewport width & height so both grid cards & full view match true 411dp Android density
  useEffect(() => {
    const el = viewportBoxRef.current;
    if (!el) return;
    const updateSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0) setContainerWidth(w);
      if (h > 0) setContainerHeight(h);
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateSize);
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

  const [authSyncNotice, setAuthSyncNotice] = useState<string | null>(null);

  const userZoom = Math.max(0.5, Math.min(2, zoomPercent / 100));
  const fitScale =
    containerWidth > 0 ? Math.max(0.35, Math.min(2.5, (containerWidth / ANDROID_DPI_WIDTH) * userZoom)) : userZoom;
  // Keep native DPR === 1.0 and unclipped >=390px guest width in Electron <webview> from boot:
  // when a grid card is narrower than targetGuestWidth, scale cleanly via host CSS transform
  // instead of fractional setZoomFactor (which triggers mid-challenge DPR flips & clips Turnstile <300px).
  const targetGuestWidth = forceMobileViewport
    ? ANDROID_DPI_WIDTH
    : Math.max(390, Math.round(ANDROID_DPI_WIDTH / userZoom));
  const needsCssDownscale = electronMode && containerWidth > 0 && containerWidth < targetGuestWidth;
  const needsCenteredMobileLock = electronMode && forceMobileViewport && containerWidth > targetGuestWidth;
  const visualScale = needsCssDownscale ? Math.max(0.35, containerWidth / targetGuestWidth) : 1;
  const isAuthPage = isAuthOrCaptchaUrl(safeUrl);
  const effectiveZoomFactor = electronMode
    ? forceMobileViewport || needsCssDownscale
      ? 1
      : userZoom
    : fitScale;

  const fitScaleRef = useRef(effectiveZoomFactor);
  const mutedRef = useRef(muted);
  fitScaleRef.current = effectiveZoomFactor;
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

  // Reload webview automatically when Native Auth Window completes or Real Chrome cookies sync
  useEffect(() => {
    if (!electronMode || !window.desktopBridge) return;
    const unsubAuth = window.desktopBridge.onAuthWindowDone?.((data) => {
      if (data.browserId !== browserId) return;
      const wv = webviewRef.current;
      if (!wv) return;
      if (data.cloudflareCleared) {
        setAuthSyncNotice('Cloudflare check cleared!');
        wv.reload?.();
      } else if (data.loggedIn && safeUrl.toLowerCase().includes('instagram.com')) {
        setAuthSyncNotice('Instagram session synced!');
        void wv.loadURL?.('https://www.instagram.com/').catch(() => {});
      } else {
        wv.reload?.();
      }
      setTimeout(() => setAuthSyncNotice(null), 3500);
    });
    const unsubSync = window.desktopBridge.onChromeCookiesSynced?.((data) => {
      if (data.browserId !== browserId) return;
      const wv = webviewRef.current;
      if (!wv) return;
      if (data.hasInstagramAuth) {
        setAuthSyncNotice(`Chrome login synced (${data.syncedCount} cookies)`);
        if (safeUrl.toLowerCase().includes('instagram.com')) {
          void wv.loadURL?.('https://www.instagram.com/').catch(() => {});
        } else {
          wv.reload?.();
        }
        setTimeout(() => setAuthSyncNotice(null), 4000);
      }
    });
    return () => {
      unsubAuth?.();
      unsubSync?.();
    };
  }, [electronMode, browserId, safeUrl]);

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

    let loadingGuardTimer: ReturnType<typeof setTimeout> | null = null;
    const clearLoadingGuard = () => {
      if (loadingGuardTimer) {
        clearTimeout(loadingGuardTimer);
        loadingGuardTimer = null;
      }
    };
    const handleStart = () => {
      setLoading(true);
      setLoadError(null);
      clearLoadingGuard();
      loadingGuardTimer = setTimeout(() => {
        setLoading(false);
      }, 4500);
    };
    const handleStop = () => {
      clearLoadingGuard();
      setLoading(false);
      syncHistoryFlags();
    };
    let registeredWcId: number | null = null;
    const handleDomReady = () => {
      clearLoadingGuard();
      setDomReady(true);
      setLoading(false);
      try {
        wv.setZoomFactor?.(fitScaleRef.current);
        wv.setAudioMuted?.(mutedRef.current);
        const wcId = wv.getWebContentsId?.();
        if (typeof wcId === 'number' && Number.isFinite(wcId)) {
          registeredWcId = wcId;
          void window.desktopBridge?.registerWebview?.({
            browserId,
            tabKey,
            webContentsId: wcId,
            isPrimary: tabKey !== 'worker-tab-2',
          });
        }
      } catch {}
      syncHistoryFlags();
    };
    const handleNav = (ev: Event & { url?: string }) => {
      const nextUrl = ev.url || wv.getURL?.() || '';
      if (nextUrl && /^https?:\/\//i.test(nextUrl) && nextUrl !== lastCommittedUrlRef.current) {
        lastCommittedUrlRef.current = nextUrl;
        onNavRef.current(browserId, nextUrl, tabKey);
      }
      syncHistoryFlags();
    };
    const handleFailLoad = (
      ev: Event & { errorCode?: number; errorDescription?: string; isMainFrame?: boolean }
    ) => {
      // Ignore benign -3 ERR_ABORTED fired during normal redirects (YouTube, Google, Instagram)
      if (ev.errorCode === -3 || ev.isMainFrame === false) return;
      clearLoadingGuard();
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
    wv.addEventListener('did-finish-load', handleStop);
    wv.addEventListener('dom-ready', handleDomReady);
    wv.addEventListener('did-navigate', handleNav);
    wv.addEventListener('did-navigate-in-page', handleNav);
    wv.addEventListener('did-fail-load', handleFailLoad);
    wv.addEventListener('render-process-gone', handleCrash);

    return () => {
      clearLoadingGuard();
      if (registeredWcId !== null) {
        void window.desktopBridge?.unregisterWebview?.({
          browserId,
          tabKey,
          webContentsId: registeredWcId,
        });
      }
      wv.removeEventListener('did-start-loading', handleStart);
      wv.removeEventListener('did-stop-loading', handleStop);
      wv.removeEventListener('did-finish-load', handleStop);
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
      webviewRef.current?.setZoomFactor?.(effectiveZoomFactor);
      webviewRef.current?.setAudioMuted?.(muted);
    } catch {}
  }, [electronMode, domReady, effectiveZoomFactor, muted]);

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
        <div className="absolute inset-x-0 top-0 z-20 pointer-events-none flex items-center gap-1.5 px-2.5 py-1 bg-[#081324]/90 border-b border-[#38BDF8]/40 text-[10px] font-mono text-[#00E5FF]">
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
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenRealChrome && (
              <button
                type="button"
                onClick={() => onOpenRealChrome(browserId, safeUrl)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#38BDF8] text-[#070A11] text-[10px] font-bold cursor-pointer"
              >
                Real Chrome
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
                webviewRef.current?.reload?.();
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FF3B5C] text-white text-[10px] font-bold cursor-pointer"
            >
              <RotateCw className="w-3 h-3" />
              Retry
            </button>
          </div>
        </div>
      )}

      {electronMode && isAuthPage && tabKey !== 'worker-tab-2' && (
        <div className="px-2 py-1 bg-[#0C182C] border-b border-[#38BDF8]/40 flex items-center justify-between gap-1.5 text-[9.5px] shrink-0 z-20">
          <span className="text-[#94A3B8] truncate font-mono">
            {authSyncNotice || 'Captcha loop? Solve cleanly:'}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                void window.desktopBridge?.openAuthWindow?.({
                  browserId,
                  partition: effectivePartition,
                  url: safeUrl,
                });
              }}
              title="Open 100% Native Login Window (shares this profile session)"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#00F5B8] text-[#070A11] font-bold hover:brightness-110 cursor-pointer"
            >
              <KeyRound className="w-2.5 h-2.5" />
              100% Login
            </button>
            {onOpenRealChrome && (
              <button
                type="button"
                onClick={() => onOpenRealChrome(browserId, safeUrl)}
                title="Open Real Chrome & Auto-Sync Login Cookies"
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#38BDF8] text-[#070A11] font-bold hover:brightness-110 cursor-pointer"
              >
                <ExternalLink className="w-2.5 h-2.5" />
                Chrome Sync
              </button>
            )}
          </div>
        </div>
      )}

      <div
        ref={viewportBoxRef}
        className={`relative flex-1 w-full h-full overflow-hidden ${
          needsCenteredMobileLock ? 'bg-[#060911] flex justify-center' : 'bg-white'
        }`}
      >
        {electronMode ? (
          // Real Native Chromium <webview> (unclipped >=390px guest @ 1.0 DPR scaled cleanly inside card via CSS)
          React.createElement('webview', {
            key: `${browserId}:${tabKey}`,
            'data-browser-id': browserId,
            'data-tab-key': tabKey,
            ref: (el: ElectronWebviewElement | null) => {
              webviewRef.current = el;
            },
            src: initialSrcRef.current,
            partition: effectivePartition,
            preload: preloadUrl || undefined,
            useragent: userAgent || undefined,
            allowpopups: 'true',
            plugins: 'true',
            webpreferences: 'contextIsolation=yes,nodeIntegration=no,sandbox=yes,plugins=yes,backgroundThrottling=no',
            style: needsCssDownscale
              ? {
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: `${targetGuestWidth}px`,
                  height: `${Math.ceil(Math.max(containerHeight, 440) / visualScale)}px`,
                  transform: `scale(${visualScale})`,
                  transformOrigin: 'top left',
                  display: 'flex',
                  border: '0',
                }
              : needsCenteredMobileLock
                ? {
                    width: `${targetGuestWidth}px`,
                    maxWidth: `${targetGuestWidth}px`,
                    height: '100%',
                    display: 'flex',
                    border: '0',
                    backgroundColor: '#ffffff',
                  }
                : { width: '100%', height: '100%', display: 'flex', border: '0' },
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
