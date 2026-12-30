import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Cpu,
  Eye,
  Globe,
  Grid2x2,
  Home,
  Lock,
  LockOpen,
  MoreVertical,
  Play,
  Plus,
  RotateCw,
  Shield,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { SITE_ORDER, TASK_SITES } from '../../shared/platforms.ts';
import type {
  AutomationLogEntry,
  BrowserSlotFull,
  GlobalSettings,
  RealChromeStatus,
  SystemStats,
  TaskSite,
} from '../../shared/types.ts';
import {
  IsolatedBrowserFrame,
  resolveUrlOrSearch,
  type WebviewNavCommand,
} from './IsolatedBrowserFrame.tsx';
import { MobileNewTabPage, MobileTabSwitcherOverlay } from './MobileBrowserOverlay.tsx';
import { ProfileOptionsMenu } from './ProfileOptionsMenu.tsx';
import { FindInPageStrip, ViewportOverlays } from './ViewportOverlays.tsx';
import { isElectronDesktop } from '../lib/desktopBridge.ts';

interface FullBrowserViewProps {
  slot: BrowserSlotFull;
  allSlots: BrowserSlotFull[];
  logs: AutomationLogEntry[];
  settings: GlobalSettings;
  systemStats: SystemStats | null;
  realChrome: RealChromeStatus | null;
  onLaunchRealChrome: (browserId: string, url?: string) => Promise<void>;
  onCloseRealChrome: (browserId: string) => Promise<void>;
  onFocusRealChrome: (browserId: string) => Promise<void>;
  onBackToGrid: () => void;
  onSelectBrowser: (browserId: string) => void;
  onOpenHub: (browserId: string) => void;
  onOpenProfiles: () => void;
  onOpenStats: () => void;
  onOpenLogins: (browserId: string) => void;
  onOpenSettings: () => void;
  onOpenProxyModal: (browserId: string) => void;
  onOpenTabsModal: (browserId: string) => void;
  onEditProfile: (browserId: string) => void;
  onOpenAbout: () => void;
  onOpenSpeedMode?: () => void;
  onOpenHumanMode?: () => void;
  onOpenFollowLimit?: () => void;
  onStart: (browserId: string) => Promise<void>;
  onStop: (browserId: string) => Promise<void>;
  onRestart: (browserId: string) => Promise<void>;
  onToggleMasterLock: (browserId: string, nextLocked: boolean) => Promise<void>;
  onUpdateProfile: (browserId: string, patch: Record<string, unknown>) => Promise<void>;
  onNavigateHistory: (
    browserId: string,
    action: 'back' | 'forward' | 'home' | 'reload'
  ) => Promise<void>;
  onOpenWorkerTab: (
    browserId: string,
    url: string,
    source: 'window.open' | 'target_blank' | 'popup'
  ) => Promise<void>;
  onCloseWorkerTab: (browserId: string) => Promise<void>;
  onClearCache: (browserId: string) => Promise<void>;
  onSimulateEvent: (
    browserId: string,
    eventType:
      | 'STALL'
      | 'CRASH'
      | 'DISCONNECT'
      | 'COOLDOWN'
      | 'NO_TASK'
      | 'TIMER_PAUSED'
      | 'SHAPE_CAPTCHA'
  ) => Promise<void>;
  onFlashNotice: (msg: string) => void;
}

export const FullBrowserView: React.FC<FullBrowserViewProps> = ({
  slot,
  allSlots,
  logs,
  settings,
  systemStats,
  realChrome,
  onLaunchRealChrome,
  onCloseRealChrome,
  onFocusRealChrome,
  onBackToGrid,
  onSelectBrowser,
  onOpenHub,
  onOpenStats,
  onOpenLogins,
  onOpenSettings,
  onOpenProxyModal,
  onOpenTabsModal,
  onEditProfile,
  onOpenAbout,
  onOpenSpeedMode,
  onOpenHumanMode,
  onOpenFollowLimit,
  onStart,
  onStop,
  onRestart,
  onToggleMasterLock,
  onUpdateProfile,
  onNavigateHistory,
  onOpenWorkerTab,
  onCloseWorkerTab,
  onClearCache,
  onSimulateEvent,
  onFlashNotice,
}) => {
  const { config, runtime } = slot;
  const siteDef = TASK_SITES[config.site];
  const [selectedTab, setSelectedTab] = useState<'AUTO' | 'TAB1' | 'TAB2'>('AUTO');
  const [viewMode, setViewMode] = useState<'LIVE_WEB' | 'ENGINE'>('LIVE_WEB');
  const [tabSwitcherOpen, setTabSwitcherOpen] = useState(false);
  const [urlInput, setUrlInput] = useState(
    runtime.primaryTabUrl === 'about:newtab' ? '' : runtime.primaryTabUrl
  );
  const [reloadNonce, setReloadNonce] = useState(0);
  const [navCmd, setNavCmd] = useState<WebviewNavCommand | null>(null);
  const [nativeHistory, setNativeHistory] = useState<{ canGoBack: boolean; canGoForward: boolean }>({
    canGoBack: false,
    canGoForward: false,
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Conditional Inline Find-in-Page strip
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findStats, setFindStats] = useState<{ active: number; total: number } | null>(null);

  const electronMode = isElectronDesktop();
  const canGoBack = electronMode ? nativeHistory.canGoBack : Boolean(runtime.engineHealth?.canGoBack);
  const canGoForward = electronMode ? nativeHistory.canGoForward : Boolean(runtime.engineHealth?.canGoForward);
  const proxyConnected = Boolean(
    config.proxyConfig?.enabled &&
      config.proxyConfig?.connected &&
      config.proxyConfig?.host?.trim() &&
      config.proxyConfig?.exitIp?.trim()
  );

  const triggerBack = () => {
    if (electronMode) {
      setNavCmd({ nonce: Date.now(), type: 'back' });
    } else {
      void onNavigateHistory(config.browserId, 'back');
    }
  };

  const triggerForward = () => {
    if (electronMode) {
      setNavCmd({ nonce: Date.now(), type: 'forward' });
    } else {
      void onNavigateHistory(config.browserId, 'forward');
    }
  };

  const triggerReload = () => {
    if (electronMode) {
      setNavCmd({ nonce: Date.now(), type: 'reload' });
    } else {
      setReloadNonce((n) => n + 1);
      void onNavigateHistory(config.browserId, 'reload');
    }
  };

  const runLiveFind = async (query: string, forward = true, findNext = false) => {
    const trimmed = query.trim();
    if (!trimmed) {
      setFindStats(null);
      await window.desktopBridge?.stopFindInPage?.(config.browserId);
      return;
    }
    if (window.desktopBridge?.findInPage) {
      const res = await window.desktopBridge.findInPage({
        browserId: config.browserId,
        query: trimmed,
        forward,
        findNext,
      });
      setFindStats({ active: res.activeMatchOrdinal, total: res.matches });
    }
  };

  useEffect(() => {
    const raw =
      selectedTab === 'TAB2' && runtime.workerTab.isOpen
        ? runtime.workerTab.url
        : runtime.primaryTabUrl;
    setUrlInput(raw === 'about:newtab' ? '' : raw);
  }, [runtime.primaryTabUrl, runtime.workerTab.url, runtime.workerTab.isOpen, selectedTab, config.browserId]);

  const showingTab2 =
    selectedTab === 'TAB2'
      ? runtime.workerTab.isOpen
      : selectedTab === 'AUTO'
        ? runtime.workerTab.isOpen
        : false;

  const totalTabs = config.tabs.length + (runtime.workerTab.isOpen ? 1 : 0);
  const isLoggedIn = config.loggedInSites[config.site] ?? true;
  const slotLogs = logs.filter((l) => l.browserId === config.browserId).slice(0, 12);
  const activeUrl = showingTab2 ? runtime.workerTab.url : runtime.primaryTabUrl;

  const runBusy = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const navigateOmnibox = async (raw: string) => {
    const resolved = resolveUrlOrSearch(raw, settings.defaultSearchEngine);
    await onUpdateProfile(config.browserId, { navigateUrl: resolved });
    setSelectedTab('TAB1');
    setViewMode('LIVE_WEB');
    setTabSwitcherOpen(false);
  };

  const handleOpenNewTab = async () => {
    const newTab = {
      id: `tab-${Date.now()}`,
      url: 'about:newtab',
      title: 'New Tab',
      active: true,
    };
    const nextTabs = [...config.tabs.map((t) => ({ ...t, active: false })), newTab];
    await onUpdateProfile(config.browserId, { tabs: nextTabs });
    setSelectedTab('TAB1');
    setViewMode('LIVE_WEB');
    setTabSwitcherOpen(false);
  };

  const handleSelectUserTab = async (tabId: string) => {
    const nextTabs = config.tabs.map((t) => ({ ...t, active: t.id === tabId }));
    await onUpdateProfile(config.browserId, { tabs: nextTabs });
    setSelectedTab('TAB1');
    setViewMode('LIVE_WEB');
  };

  const handleCloseUserTab = async (tabId: string) => {
    const remaining = config.tabs.filter((t) => t.id !== tabId);
    if (remaining.length === 0) {
      await onUpdateProfile(config.browserId, {
        tabs: [
          {
            id: `tab-${Date.now()}`,
            url: 'about:newtab',
            title: 'New Tab',
            active: true,
          },
        ],
      });
      setSelectedTab('TAB1');
      return;
    }
    const hasActive = remaining.some((t) => t.active);
    const nextTabs = hasActive
      ? remaining
      : remaining.map((t, i) => ({ ...t, active: i === remaining.length - 1 }));
    await onUpdateProfile(config.browserId, { tabs: nextTabs });
  };

  return (
    <div className="space-y-4 pb-24">
      {/* FULLSCREEN MODE C: TOP 44PX SLIM CHROME BAR + PROXY STRIP + TAB STRIP + FIND STRIP */}
      <div className="relative rounded-2xl bg-[#0B101C] border border-[#222D45] overflow-visible shadow-xl">
        {/* Top 44px Slim Chrome Bar */}
        <div className="profile-header-neon rounded-t-2xl min-h-[44px] px-3 py-1.5 flex flex-wrap items-center gap-2 border-b border-[#192236]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onBackToGrid}
              title="Exit Fullscreen back to Split Grid"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#091124] border border-[#00E5FF]/50 text-[#00E5FF] text-xs font-mono font-bold hover:bg-[#00E5FF]/15 cursor-pointer"
            >
              <Grid2x2 className="w-3.5 h-3.5" />
              <span>← Grid · P{config.slotNumber}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void onNavigateHistory(config.browserId, 'home');
                setViewMode('LIVE_WEB');
              }}
              title="Home"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
            >
              <Home className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canGoBack}
              onClick={triggerBack}
              title="Back"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] disabled:opacity-35 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canGoForward}
              onClick={triggerForward}
              title="Forward"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] disabled:opacity-35 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={triggerReload}
              title="Refresh"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Interactive Omnibox / URL Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (urlInput.trim()) void navigateOmnibox(urlInput.trim());
            }}
            className="flex-1 min-w-[200px] flex items-center gap-2 px-3 py-1 rounded-full bg-[#060911] border border-[#222D45] focus-within:border-[#38BDF8]"
          >
            <select
              value={config.browserId}
              onChange={(e) => onSelectBrowser(e.target.value)}
              aria-label="Switch focused profile"
              className="px-1.5 py-0.5 rounded bg-[#111828] text-[#38BDF8] font-mono text-[11px] font-bold focus:outline-none cursor-pointer"
            >
              {allSlots.map((s) => (
                <option key={s.config.browserId} value={s.config.browserId} className="bg-[#0B101C]">
                  P{s.config.slotNumber}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder={`Enter URL or search (${settings.defaultSearchEngine})…`}
              className="flex-1 bg-transparent text-xs font-mono text-[#F8FAFC] focus:outline-none truncate"
            />
            <button
              type="submit"
              className="px-2.5 py-0.5 rounded-full bg-[#38BDF8] text-[#060911] text-[10px] font-bold hover:bg-[#00E5FF] cursor-pointer shrink-0"
            >
              Go
            </button>
          </form>

          {/* Site Switcher */}
          <select
            value={config.site}
            onChange={(e) =>
              void onUpdateProfile(config.browserId, { site: e.target.value as TaskSite })
            }
            aria-label="Switch profile site"
            className="px-2.5 py-1 rounded-lg bg-[#111828] border border-[#222D45] text-xs font-semibold text-[#F8FAFC] cursor-pointer"
          >
            {SITE_ORDER.map((s) => (
              <option key={s} value={s}>
                {TASK_SITES[s].name}
              </option>
            ))}
          </select>

          {/* Inline Zoom Stepper [-] [100%] [+] */}
          <div className="hidden md:flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#060911] border border-[#222D45] text-xs font-mono">
            <button
              type="button"
              onClick={() =>
                void onUpdateProfile(config.browserId, {
                  pageZoom: Math.max(50, config.pageZoom - 10),
                })
              }
              className="px-1 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              -
            </button>
            <button
              type="button"
              onClick={() => void onUpdateProfile(config.browserId, { pageZoom: 100 })}
              className="text-[#38BDF8] tabular-nums cursor-pointer"
            >
              {config.pageZoom}%
            </button>
            <button
              type="button"
              onClick={() =>
                void onUpdateProfile(config.browserId, {
                  pageZoom: Math.min(200, config.pageZoom + 10),
                })
              }
              className="px-1 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              +
            </button>
          </div>

          {/* New Tab + [N] Counter + Red/Green Lock + ⋮ Menu */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleOpenNewTab()}
              title="Open New Tab"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#00E5FF] hover:bg-[#1A2338] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setTabSwitcherOpen((o) => !o)}
              title="Switch / Manage Open Tabs"
              className={`w-6 h-6 rounded border text-[11px] font-mono font-bold flex items-center justify-center cursor-pointer ${
                tabSwitcherOpen
                  ? 'border-[#00E5FF] text-[#00E5FF] bg-[#091124]'
                  : 'border-[#94A3B8] text-[#F8FAFC] hover:border-[#38BDF8]'
              }`}
            >
              {totalTabs}
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              title="Fullscreen Overflow Menu"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Conditional Connected Proxy Micro-Strip */}
        {proxyConnected && (
          <button
            type="button"
            onClick={() => onOpenProxyModal(config.browserId)}
            className="w-full proxy-micro-strip px-4 py-1 border-b flex items-center justify-between gap-2 text-[11px] font-mono text-[#5CF2A8] cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <span className="w-2 h-2 rounded-full bg-[#10D97B] shrink-0" />
              <span>{config.proxyConfig.countryFlag}</span>
              <span className="font-bold">{config.proxyConfig.countryCode}</span>
              <span className="text-[#F8FAFC]">
                {config.proxyConfig.exitIp}:{config.proxyConfig.port || '1080'}
              </span>
            </span>
            <span className="text-[#38BDF8]">
              {config.proxyConfig.protocol.toUpperCase()} · {config.proxyConfig.latencyMs}ms · Click to configure
            </span>
          </button>
        )}

        {/* Compact System HUD Strip */}
        {settings.showSystemHud && systemStats && (
          <div className="px-4 py-1.5 bg-[#060911] border-b border-[#192236] flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
            <div className="flex items-center gap-4">
              <span className="text-[#38BDF8]">RAM {systemStats.ramPercent}%</span>
              <span className="text-[#00F5B8]">CPU {systemStats.cpuPercent}%</span>
              <span className="text-[#F59E0B]">
                NET {systemStats.netKbps} KB/s · {systemStats.netSessionMb}MB
              </span>
            </div>
            <div className="flex items-center gap-3 text-[#94A3B8]">
              <span>
                {config.partition} · {config.stealth.deviceModel} ({config.stealth.viewportWidth}x
                {config.stealth.viewportHeight})
              </span>
              <button
                type="button"
                onClick={() => void onUpdateProfile(config.browserId, { muted: !config.muted })}
                className="inline-flex items-center gap-1 text-[#38BDF8] hover:text-white cursor-pointer"
              >
                {config.muted ? (
                  <VolumeX className="w-3.5 h-3.5 text-[#F59E0B]" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                {config.muted ? 'Muted' : 'Sound'}
              </button>
            </div>
          </div>
        )}

        {/* Sleek Horizontal Tab Strip (Primary tab tagged green TASK badge) */}
        <div className="px-3 py-1 bg-[#060911] border-b border-[#192236] flex items-center gap-1.5 overflow-x-auto">
          {config.tabs.map((tab, idx) => {
            const isTabSel = !showingTab2 && tab.active;
            const shortTitle =
              tab.url === 'about:newtab'
                ? 'New Tab'
                : (tab.title || tab.url.replace(/^https?:\/\/(www\.)?/, '') || `Tab ${idx + 1}`).slice(
                    0,
                    22
                  );
            return (
              <div
                key={tab.id}
                className={`h-[24px] flex items-center gap-1.5 px-2.5 rounded-lg text-[10.5px] font-mono shrink-0 border ${
                  isTabSel
                    ? 'bg-[#111828] text-[#F8FAFC] border-[#38BDF8]/60'
                    : 'bg-[#0B101C] text-[#94A3B8] border-[#192236] hover:text-white'
                }`}
              >
                {idx === 0 && (
                  <span className="px-1 py-0.2 rounded bg-[#0A2E20] border border-[#10D97B]/60 text-[8.5px] font-bold text-[#5CF2A8]">
                    TASK
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleSelectUserTab(tab.id)}
                  className="truncate max-w-[140px] text-left cursor-pointer"
                >
                  {shortTitle}
                </button>
                {config.tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleCloseUserTab(tab.id);
                    }}
                    title="Close Tab"
                    className="text-[#64748B] hover:text-[#FF3B5C] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
          {runtime.workerTab.isOpen && (
            <div
              className={`h-[24px] flex items-center gap-1.5 px-2.5 rounded-lg text-[10.5px] font-mono shrink-0 border ${
                showingTab2
                  ? 'bg-[#2B220A] text-[#FBBF24] border-[#F59E0B]/70'
                  : 'bg-[#141109] text-[#F59E0B]/80 border-[#78350F]/50'
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedTab('TAB2')}
                className="cursor-pointer font-bold"
              >
                TAB 2 · {runtime.workerTab.title.slice(0, 18) || 'Worker'}
              </button>
              <button
                type="button"
                onClick={() => {
                  void onCloseWorkerTab(config.browserId);
                  setSelectedTab('TAB1');
                }}
                title="Close Tab 2 Worker"
                className="text-[#94A3B8] hover:text-[#FF3B5C] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => void handleOpenNewTab()}
            title="New Tab"
            className="h-[24px] px-2 rounded-lg text-[#94A3B8] hover:text-[#00E5FF] hover:bg-[#111828] shrink-0 cursor-pointer flex items-center"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Thin 2px #38BDF8 Loading / Running Progress Bar */}
        {runtime.running && (
          <div className="h-[2px] w-full bg-[#111828] overflow-hidden">
            <div className="h-full w-2/3 bg-gradient-to-r from-[#38BDF8] via-[#00E5FF] to-[#00F5B8] animate-pulse" />
          </div>
        )}

        {/* Conditional Inline Find-in-Page Strip */}
        {findOpen && (
          <FindInPageStrip
            query={findQuery}
            stats={findStats}
            onChangeQuery={(q) => {
              setFindQuery(q);
              void runLiveFind(q, true, false);
            }}
            onPrev={() => void runLiveFind(findQuery, false, true)}
            onNext={() => void runLiveFind(findQuery, true, true)}
            onClose={() => {
              setFindOpen(false);
              setFindQuery('');
              setFindStats(null);
              void window.desktopBridge?.stopFindInPage?.(config.browserId);
            }}
          />
        )}

        {menuOpen && (
          <ProfileOptionsMenu
            slot={slot}
            isFullscreen={true}
            settings={settings}
            onClose={() => setMenuOpen(false)}
            onHome={() => {
              void onUpdateProfile(config.browserId, { navigateUrl: 'about:newtab' });
              setTabSwitcherOpen(false);
              setViewMode('LIVE_WEB');
            }}
            onBack={triggerBack}
            onForward={triggerForward}
            onToggleBookmark={() => {
              const exists = config.bookmarks.some((b) => b.url === runtime.primaryTabUrl);
              const nextBookmarks = exists
                ? config.bookmarks.filter((b) => b.url !== runtime.primaryTabUrl)
                : [
                    {
                      url: runtime.primaryTabUrl,
                      title: runtime.primaryTabTitle,
                      createdAt: new Date().toISOString(),
                    },
                    ...config.bookmarks,
                  ];
              void onUpdateProfile(config.browserId, { bookmarks: nextBookmarks });
            }}
            onCopyLink={() => {
              navigator.clipboard?.writeText(activeUrl).catch(() => {});
              onFlashNotice(`Copied ${activeUrl}`);
            }}
            onRefresh={triggerReload}
            onChangeZoom={(z) => void onUpdateProfile(config.browserId, { pageZoom: z })}
            onOpenUrlBar={() => onFlashNotice('Type any URL or search keyword in the top bar')}
            onOpenFindInPage={() => setFindOpen(true)}
            onLaunchRealChrome={() => void onLaunchRealChrome(config.browserId, activeUrl)}
            isRealChromeRunning={Boolean(realChrome?.instances?.[config.browserId])}
            onFocusRealChrome={() => void onFocusRealChrome(config.browserId)}
            onCloseRealChrome={() => void onCloseRealChrome(config.browserId)}
            onToggleLiveWeb={() =>
              setViewMode((m) => (m === 'LIVE_WEB' ? 'ENGINE' : 'LIVE_WEB'))
            }
            isLiveWeb={viewMode === 'LIVE_WEB'}
            onOpenYouTube={() => void navigateOmnibox('https://m.youtube.com/')}
            onToggleDesktopSite={() => {
              void onUpdateProfile(config.browserId, { desktopSite: !config.desktopSite });
              setReloadNonce((n) => n + 1);
            }}
            onToggleCountdownStop={() =>
              void onUpdateProfile(config.browserId, { countdownStop: !config.countdownStop })
            }
            onClearCache={async () => {
              await onClearCache(config.browserId);
              onFlashNotice(`Cleared site cache for P${config.slotNumber} (logins kept)`);
            }}
            onToggleFullscreen={onBackToGrid}
            onToggleMute={() => void onUpdateProfile(config.browserId, { muted: !config.muted })}
            onOpenAutomationHub={() => onOpenHub(config.browserId)}
            onToggleMasterLock={() =>
              void onToggleMasterLock(config.browserId, !config.automationLocked)
            }
            onOpenProxy={() => onOpenProxyModal(config.browserId)}
            onEditMobileDetails={() => onEditProfile(config.browserId)}
            onOpenTabsModal={() => onOpenTabsModal(config.browserId)}
            onOpenLogins={() => onOpenLogins(config.browserId)}
            onOpenSpeedMode={onOpenSpeedMode}
            onOpenHumanMode={onOpenHumanMode}
            onOpenFollowLimit={onOpenFollowLimit}
            onOpenTasksStats={onOpenStats}
            onOpenSettings={onOpenSettings}
            onOpenAbout={onOpenAbout}
            onStopProfile={() =>
              void onUpdateProfile(config.browserId, { windowActive: !config.windowActive })
            }
          />
        )}
      </div>

      {/* MAIN SPLIT: AUTHENTIC MOBILE VIEWPORT + LIVE DIAGNOSTICS */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Authentic 411dp Mobile Chrome Frame */}
        <div className="xl:col-span-5 flex flex-col items-center">
          <div className="w-full max-w-[411px] rounded-[24px] bg-[#060911] border-2 border-[#222D45] shadow-2xl overflow-hidden flex flex-col">
            <div className="relative h-[680px] flex flex-col bg-[#060911]">
              {tabSwitcherOpen && (
                <MobileTabSwitcherOverlay
                  tabs={config.tabs}
                  workerTabOpen={runtime.workerTab.isOpen}
                  workerTabUrl={runtime.workerTab.url}
                  workerTabTitle={runtime.workerTab.title}
                  onSelectTab={(id) => void handleSelectUserTab(id)}
                  onCloseTab={(id) => void handleCloseUserTab(id)}
                  onNewTab={() => void handleOpenNewTab()}
                  onSelectWorkerTab={() => setSelectedTab('TAB2')}
                  onCloseWorkerTab={() => {
                    void onCloseWorkerTab(config.browserId);
                    setSelectedTab('TAB1');
                  }}
                  onCloseOverlay={() => setTabSwitcherOpen(false)}
                />
              )}

              {viewMode === 'LIVE_WEB' && runtime.networkOnline ? (
                <div className="relative flex-1 flex flex-col bg-[#060911] overflow-hidden">
                  {/* Fullscreen In-Viewport Overlays (48px Ring, Floating Tab 2, Verification Banner, Captcha Pill) */}
                  <ViewportOverlays
                    runtime={runtime}
                    site={config.site}
                    showingWorkerTab={showingTab2}
                    fullscreen={true}
                    onResumeLogin={() =>
                      void onUpdateProfile(config.browserId, {
                        loggedInSites: { [config.site]: true },
                      })
                    }
                    onSwitchToTab1={() => setSelectedTab('TAB1')}
                    onSwitchToTab2={() => setSelectedTab('TAB2')}
                    onCloseWorkerTab={() => {
                      void onCloseWorkerTab(config.browserId);
                      setSelectedTab('TAB1');
                    }}
                  />

                  {config.tabs.map((tab) => {
                    const isTabVisible = !showingTab2 && tab.active;
                    return (
                      <div
                        key={tab.id}
                        className={
                          isTabVisible
                            ? 'relative z-20 flex-1 flex flex-col w-full h-full overflow-hidden bg-[#060911]'
                            : 'absolute inset-0 z-0 pointer-events-none flex flex-col w-full h-full overflow-hidden'
                        }
                      >
                        {tab.url === 'about:newtab' ? (
                          <MobileNewTabPage
                            profileLabel={`P${config.slotNumber} · ${config.name}`}
                            partition={config.partition}
                            searchEngine={settings.defaultSearchEngine}
                            bookmarks={config.bookmarks}
                            history={config.history}
                            onNavigateUrl={(nextUrl) =>
                              void onUpdateProfile(config.browserId, {
                                navigateUrl: nextUrl,
                                navigateTabId: tab.id,
                              })
                            }
                            onAddBookmark={(bmUrl, bmTitle) => {
                              const nextBookmarks = [
                                {
                                  url: bmUrl,
                                  title: bmTitle,
                                  createdAt: new Date().toISOString(),
                                },
                                ...config.bookmarks.filter((b) => b.url !== bmUrl),
                              ];
                              void onUpdateProfile(config.browserId, { bookmarks: nextBookmarks });
                              onFlashNotice(`Pinned ${bmTitle} to P${config.slotNumber}`);
                            }}
                          />
                        ) : (
                          <IsolatedBrowserFrame
                            browserId={config.browserId}
                            tabKey={tab.id}
                            partition={config.partition}
                            userAgent={
                              !config.desktopSite &&
                              (config.site === 'AVISO' || config.site === 'SEO_FAST')
                                ? config.stealth.customUserAgent || config.stealth.userAgent
                                : undefined
                            }
                            forceMobileViewport={
                              !config.desktopSite &&
                              (config.site === 'AVISO' || config.site === 'SEO_FAST')
                            }
                            muted={config.muted}
                            url={tab.url}
                            zoomPercent={config.pageZoom}
                            reloadNonce={isTabVisible ? reloadNonce : 0}
                            navCommand={isTabVisible ? navCmd : null}
                            compact={true}
                            onNavigateInProfile={(id, nextUrl, srcTabKey) => {
                              void onUpdateProfile(id, {
                                navigateUrl: nextUrl,
                                navigateTabId: srcTabKey ?? tab.id,
                              });
                            }}
                            onPopupInProfile={(id, popupUrl, source) => {
                              void onOpenWorkerTab(id, popupUrl, source);
                              setSelectedTab('TAB2');
                            }}
                            onNativeHistoryChange={(back, fwd) => {
                              if (isTabVisible) {
                                setNativeHistory({ canGoBack: back, canGoForward: fwd });
                              }
                            }}
                            onOpenRealChrome={(id, targetUrl) => {
                              void onLaunchRealChrome(id, targetUrl);
                            }}
                          />
                        )}
                      </div>
                    );
                  })}

                  {runtime.workerTab.isOpen && (
                    <div
                      className={
                        showingTab2
                          ? 'relative z-20 flex-1 flex flex-col w-full h-full overflow-hidden bg-[#060911]'
                          : 'absolute inset-0 z-0 pointer-events-none flex flex-col w-full h-full overflow-hidden bg-[#060911]'
                      }
                    >
                      <IsolatedBrowserFrame
                        browserId={config.browserId}
                        tabKey="worker-tab-2"
                        partition={config.partition}
                        userAgent={
                          !config.desktopSite &&
                          (config.site === 'AVISO' || config.site === 'SEO_FAST')
                            ? config.stealth.customUserAgent || config.stealth.userAgent
                            : undefined
                        }
                        forceMobileViewport={
                          !config.desktopSite &&
                          (config.site === 'AVISO' || config.site === 'SEO_FAST')
                        }
                        muted={config.muted}
                        url={runtime.workerTab.url}
                        zoomPercent={config.pageZoom}
                        reloadNonce={showingTab2 ? reloadNonce : 0}
                        navCommand={showingTab2 ? navCmd : null}
                        compact={true}
                        onNavigateInProfile={(id, nextUrl, srcTabKey) => {
                          void onUpdateProfile(id, {
                            navigateUrl: nextUrl,
                            navigateTabId: srcTabKey ?? 'worker-tab-2',
                          });
                        }}
                        onPopupInProfile={(id, popupUrl, source) => {
                          void onOpenWorkerTab(id, popupUrl, source);
                        }}
                        onOpenRealChrome={(id, targetUrl) => {
                          void onLaunchRealChrome(id, targetUrl);
                        }}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 bg-[#060911] p-4 overflow-y-auto flex flex-col justify-between">
                  {!runtime.networkOnline ? (
                    <div className="my-auto text-center space-y-3">
                      <WifiOff className="w-10 h-10 text-[#F59E0B] mx-auto" />
                      <div className="text-sm font-bold text-[#F8FAFC]">Network Offline</div>
                      <p className="text-xs text-[#94A3B8]">
                        Watchdog waiting for network on {config.partition} to resume automatically.
                      </p>
                    </div>
                  ) : runtime.state === 'LOGIN_REQUIRED' && !showingTab2 ? (
                    <div className="my-auto text-center space-y-3">
                      <AlertTriangle className="w-10 h-10 text-[#F59E0B] mx-auto" />
                      <div className="text-sm font-bold text-[#F59E0B]">{runtime.currentStep}</div>
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateProfile(config.browserId, {
                            loggedInSites: { [config.site]: true },
                          })
                        }
                        className="px-4 py-2 rounded-lg text-xs font-bold bg-[#10B981] text-[#060911] cursor-pointer"
                      >
                        Sign In on {config.partition} &amp; Resume
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between border-b border-[#192236] pb-2">
                        <div>
                          <div className="text-sm font-bold text-[#F8FAFC]">{siteDef.name}</div>
                          <div className="text-[11px] font-mono text-[#94A3B8]">
                            {runtime.primaryTabUrl}
                          </div>
                        </div>
                        <span className="font-mono text-xs text-[#00E5FF] font-bold">
                          ✓{config.sessionCompleted}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {siteDef.tasks.map((task) => {
                          const locked = config.lockedTaskKeys.includes(task.key);
                          const active = runtime.running && runtime.activeTaskKey === task.key;
                          return (
                            <div
                              key={task.key}
                              className={`rounded-lg p-3 border text-xs flex items-center justify-between ${
                                locked
                                  ? 'lock-surface-red opacity-85'
                                  : active
                                    ? 'bg-[#091124] border-[#00E5FF]'
                                    : 'bg-[#111828] border-[#192236]'
                              }`}
                            >
                              <div>
                                <div className="font-semibold text-[#F8FAFC]">{task.label}</div>
                                <div className="text-[11px] text-[#94A3B8]">
                                  {task.targetDomain}
                                </div>
                              </div>
                              <span
                                className={`font-mono text-[10px] font-bold ${
                                  locked
                                    ? 'text-[#FF7A90]'
                                    : active
                                      ? 'text-[#00F5B8]'
                                      : 'text-[#94A3B8]'
                                }`}
                              >
                                {locked ? 'LOCKED' : active ? 'RUNNING' : task.network}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      {config.site === 'AVISO' && runtime.visualFallbackBoxes.length > 0 && (
                        <div className="rounded-lg bg-[#111828] border border-[#FB7185]/50 p-3 space-y-1.5 text-[11px] font-mono">
                          <div className="text-[#FB7185] font-bold flex items-center gap-1.5">
                            <Eye className="w-3.5 h-3.5" />
                            capturePage() Visual Detector Active
                          </div>
                          {runtime.visualFallbackBoxes.map((b) => (
                            <div key={b.id} className="text-[#F8FAFC]">
                              {b.kind}: {b.label} ({Math.round(b.confidence * 100)}%)
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Status Strip */}
            {(runtime.running ||
              runtime.workerTab.isOpen ||
              runtime.countdownSeconds > 0 ||
              runtime.workerTab.videoTimerRemainingSec > 0 ||
              (runtime.surfing?.remainingSec ?? 0) > 0 ||
              runtime.state === 'LOGIN_REQUIRED') &&
              (() => {
                const liveSec =
                  runtime.countdownSeconds > 0
                    ? runtime.countdownSeconds
                    : runtime.workerTab.videoTimerRemainingSec > 0
                      ? runtime.workerTab.videoTimerRemainingSec
                      : runtime.surfing?.remainingSec || 0;
                return (
                  <div className="px-2.5 py-1.5 bg-[#050814] border-t border-[#192236] flex items-center justify-between gap-2 text-[10.5px] font-mono shrink-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          runtime.state === 'LOGIN_REQUIRED'
                            ? 'bg-[#FB7185]'
                            : runtime.running
                              ? 'bg-[#00F5B8] animate-pulse'
                              : 'bg-[#38BDF8]'
                        }`}
                      />
                      <span className="text-[#00F5B8] truncate" title={runtime.currentStep}>
                        {runtime.currentStep || (runtime.running ? 'Running…' : 'Idle')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {runtime.workerTab.isOpen && (
                        <button
                          type="button"
                          onClick={() => setSelectedTab(showingTab2 ? 'TAB1' : 'TAB2')}
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border cursor-pointer ${
                            showingTab2
                              ? 'bg-[#111828] border-[#38BDF8]/60 text-[#38BDF8]'
                              : 'bg-[#2B220A] border-[#F59E0B]/60 text-[#FBBF24]'
                          }`}
                        >
                          {showingTab2 ? 'Tab 1' : 'Tab 2'}
                        </button>
                      )}
                      {liveSec > 0 && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#F59E0B]/20 border border-[#F59E0B]/60 text-[#FBBF24] font-bold tabular-nums">
                          <Clock className="w-3 h-3" />
                          {liveSec}s
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}
          </div>
        </div>

        {/* RIGHT: Stealth Identity, Watchdog Diagnostics, Live Slot Logs */}
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-2xl bg-[#111828] border border-[#222D45] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#F8FAFC]">
                  P{config.slotNumber} · {config.name} ({config.stealth.deviceModel})
                </h3>
                <p className="text-xs font-mono text-[#94A3B8]">
                  Android {config.stealth.androidVersion} · {config.stealth.ramGb}GB RAM ·{' '}
                  {config.stealth.cpuCores}c · Chrome {config.stealth.chromeVersion}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenProxyModal(config.browserId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono bg-[#0B101C] border border-[#222D45] text-[#38BDF8] hover:border-[#38BDF8] cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {proxyConnected ? config.proxyConfig.exitIp : 'Proxy'}
                </button>
                {!runtime.running ? (
                  <button
                    type="button"
                    disabled={busy || config.automationLocked}
                    onClick={() => void runBusy(() => onStart(config.browserId))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#00F5B8] hover:bg-[#10D97B] text-[#060911] disabled:opacity-40 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Start Auto
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runBusy(() => onStop(config.browserId))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#FF3B5C] hover:bg-[#FB7185] text-white cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Stop Auto
                    </button>
                    <button
                      type="button"
                      disabled={busy || config.automationLocked}
                      onClick={() => void runBusy(() => onRestart(config.browserId))}
                      className="p-2 rounded-lg bg-[#1A2338] border border-[#222D45] text-[#F8FAFC] cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="text-[11px] font-mono text-[#94A3B8] bg-[#060911] border border-[#192236] rounded-lg p-2.5 break-all">
              UA: {config.stealth.customUserAgent || config.stealth.userAgent}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px] font-mono">
              <div className="rounded-lg bg-[#060911] border border-[#192236] p-2">
                <div className="text-[#64748B]">Partition Cookies</div>
                <div className="text-[#00E5FF] font-bold mt-0.5">
                  {runtime.engineHealth?.cookieCount ?? 0} isolated
                </div>
              </div>
              <div className="rounded-lg bg-[#060911] border border-[#192236] p-2">
                <div className="text-[#64748B]">BG Throttling</div>
                <div className="text-[#00F5B8] font-bold mt-0.5">
                  {runtime.engineHealth?.backgroundThrottling ? 'Idle/Paused' : 'Disabled (24/7)'}
                </div>
              </div>
              <div className="rounded-lg bg-[#060911] border border-[#192236] p-2">
                <div className="text-[#64748B]">Session Mirror</div>
                <div className="text-[#38BDF8] font-bold mt-0.5">
                  {runtime.engineHealth?.captchaSafeBypassActive
                    ? 'Captcha-Safe Skip'
                    : `${runtime.engineHealth?.sessionStorageMirrorKeys ?? 0} keys`}
                </div>
              </div>
              <div className="rounded-lg bg-[#060911] border border-[#192236] p-2">
                <div className="text-[#64748B] flex items-center gap-1">
                  <Cpu className="w-3 h-3 text-[#A78BFA]" />
                  Surfing State
                </div>
                <div className="text-[#F59E0B] font-bold mt-0.5 truncate">
                  {runtime.surfing?.pageState ?? (runtime.running ? runtime.state : 'READY')}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#111828] border border-[#222D45] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#F8FAFC] flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#00F5B8]" />
                Watchdog, PR Surfing &amp; Session Diagnostics ({config.partition})
              </h3>
              <span className="text-[11px] font-mono text-[#94A3B8] tabular-nums">
                Recoveries: {runtime.watchdogRecoveries} · Skipped: {config.skippedCount}
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runBusy(() =>
                    onUpdateProfile(config.browserId, {
                      loggedInSites: { [config.site]: !isLoggedIn },
                    })
                  )
                }
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A2338] border border-[#222D45] text-[#F59E0B] hover:border-[#F59E0B] cursor-pointer"
              >
                {isLoggedIn ? 'Simulate Login Wall' : 'Restore Login Session'}
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => void runBusy(() => onSimulateEvent(config.browserId, 'SHAPE_CAPTCHA'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A2338] border border-[#222D45] text-[#00E5FF] disabled:opacity-40 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Test 5-Tech Shape Captcha
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => void runBusy(() => onSimulateEvent(config.browserId, 'TIMER_PAUSED'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A2338] border border-[#222D45] text-[#A78BFA] disabled:opacity-40 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Test Timer Paused Auto-Skip
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => void runBusy(() => onSimulateEvent(config.browserId, 'STALL'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A2338] border border-[#222D45] text-[#F8FAFC] disabled:opacity-40 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-[#F59E0B]" />
                Test Stall Recovery
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => void runBusy(() => onSimulateEvent(config.browserId, 'CRASH'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A2338] border border-[#222D45] text-[#F8FAFC] disabled:opacity-40 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-[#FF3B5C]" />
                Test Crash
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => void runBusy(() => onSimulateEvent(config.browserId, 'DISCONNECT'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A2338] border border-[#222D45] text-[#F8FAFC] disabled:opacity-40 cursor-pointer"
              >
                <Wifi className="w-3.5 h-3.5 text-[#38BDF8]" />
                Test Offline
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-[#111828] border border-[#222D45] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#F8FAFC]">P{config.slotNumber} Live Activity Log</span>
              <span className="font-mono text-[#64748B] tabular-nums">{slotLogs.length} events</span>
            </div>
            <div className="divide-y divide-[#192236] max-h-[240px] overflow-y-auto">
              {slotLogs.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4 text-center">
                  Start automation to view real-time events for this isolated profile.
                </p>
              ) : (
                slotLogs.map((l) => (
                  <div key={l.id} className="py-2 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] text-[#38BDF8] mr-1.5">
                        {l.category}
                      </span>
                      <span className="text-[#F8FAFC]">{l.message}</span>
                    </div>
                    <span className="font-mono text-[10px] text-[#64748B] shrink-0 tabular-nums">
                      {new Date(l.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* FULLSCREEN MODE BOTTOM GLASS DOCK (Back/Forward · Home · Tabs [N] · Lock · Play/Stop · Auto Hub · ⋮ Menu) */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 glass-dock border border-[#222D45] rounded-2xl px-3 py-1.5 shadow-2xl flex items-center gap-1.5 sm:gap-3">
        <button
          type="button"
          disabled={!canGoBack}
          onClick={triggerBack}
          title="Back"
          className="p-2 rounded-xl text-[#94A3B8] hover:text-white hover:bg-[#111828] disabled:opacity-35 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={!canGoForward}
          onClick={triggerForward}
          title="Forward"
          className="p-2 rounded-xl text-[#94A3B8] hover:text-white hover:bg-[#111828] disabled:opacity-35 cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            void onNavigateHistory(config.browserId, 'home');
            setViewMode('LIVE_WEB');
          }}
          title="Home"
          className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-medium text-[#94A3B8] hover:text-white hover:bg-[#111828] cursor-pointer"
        >
          <Home className="w-4 h-4" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => setTabSwitcherOpen((o) => !o)}
          title="Tabs"
          className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-medium text-[#38BDF8] hover:bg-[#111828] cursor-pointer"
        >
          <span className="w-4 h-4 rounded border border-[#38BDF8] text-[9.5px] font-mono font-bold flex items-center justify-center">
            {totalTabs}
          </span>
          <span>Tabs</span>
        </button>

        <button
          type="button"
          onClick={() => void onToggleMasterLock(config.browserId, !config.automationLocked)}
          title={config.automationLocked ? 'Unlock Profile Automation' : 'Lock Profile Automation'}
          className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
            config.automationLocked
              ? 'lock-surface-red text-[#FF3B5C]'
              : 'lock-surface-green text-[#10D97B]'
          }`}
        >
          {config.automationLocked ? <Lock className="w-4 h-4" /> : <LockOpen className="w-4 h-4" />}
        </button>

        {!runtime.running ? (
          <button
            type="button"
            disabled={busy || config.automationLocked}
            onClick={() => void runBusy(() => onStart(config.browserId))}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-bold text-[#00F5B8] hover:bg-[#0A2E20]/70 disabled:opacity-35 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runBusy(() => onStop(config.browserId))}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-bold text-[#FF7A90] hover:bg-[#340E1A]/70 cursor-pointer"
          >
            <Square className="w-4 h-4 fill-current" />
            <span>Stop</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenHub(config.browserId)}
          className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-semibold cursor-pointer ${
            config.automationLocked
              ? 'text-[#FF7A90]'
              : runtime.running
                ? 'text-[#00F5B8]'
                : 'text-[#38BDF8] hover:bg-[#111828]'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Auto Hub</span>
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          title="More Options"
          className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-medium text-[#94A3B8] hover:text-white hover:bg-[#111828] cursor-pointer"
        >
          <MoreVertical className="w-4 h-4" />
          <span>Menu</span>
        </button>
      </div>
    </div>
  );
};
