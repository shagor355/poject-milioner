import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Clock,
  Cpu,
  Eye,
  Grid2x2,
  Home,
  KeyRound,
  Lock,
  LockOpen,
  MoreVertical,
  Play,
  Plus,
  RotateCw,
  Settings,
  Shield,
  SkipForward,
  Sparkles,
  Square,
  Users,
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
  onOpenProfiles,
  onOpenStats,
  onOpenLogins,
  onOpenSettings,
  onOpenProxyModal,
  onOpenTabsModal,
  onEditProfile,
  onOpenAbout,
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

  const electronMode = isElectronDesktop();
  const canGoBack = electronMode ? nativeHistory.canGoBack : Boolean(runtime.engineHealth?.canGoBack);
  const canGoForward = electronMode ? nativeHistory.canGoForward : Boolean(runtime.engineHealth?.canGoForward);

  const triggerBack = () => {
    if (electronMode) {
      setNavCmd({ nonce: Date.now(), type: 'back' });
    } else {
      onNavigateHistory(config.browserId, 'back');
    }
  };

  const triggerForward = () => {
    if (electronMode) {
      setNavCmd({ nonce: Date.now(), type: 'forward' });
    } else {
      onNavigateHistory(config.browserId, 'forward');
    }
  };

  const triggerReload = () => {
    if (electronMode) {
      setNavCmd({ nonce: Date.now(), type: 'reload' });
    } else {
      setReloadNonce((n) => n + 1);
      onNavigateHistory(config.browserId, 'reload');
    }
  };

  // Sync omnibox input whenever this profile navigates or switches slot/tab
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
    <div className="space-y-4 pb-20">
      {/* SECTION 2B: TOP BROWSER HEADER (Matching reference screenshot!) */}
      <div className="relative rounded-xl bg-[#0C111C] border border-[#283754] overflow-visible">
        <div className="px-3 py-2.5 flex flex-wrap items-center gap-2 border-b border-[#1D2940]">
          {/* Back / Forward / Home */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onBackToGrid}
              title="Back to Multi-Browser Split Grid"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0A2E20] border border-[#10D97B]/50 text-[#10D97B] text-xs font-mono font-bold cursor-pointer"
            >
              <Grid2x2 className="w-3.5 h-3.5" />
              Grid({allSlots.length})
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigateHistory(config.browserId, 'home');
                setViewMode('LIVE_WEB');
              }}
              title="Home"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
            >
              <Home className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canGoBack}
              onClick={triggerBack}
              title="Back"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] disabled:opacity-35 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canGoForward}
              onClick={triggerForward}
              title="Forward"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] disabled:opacity-35 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={triggerReload}
              title="Refresh"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* URL / Search Omnibox with Profile Badge */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (urlInput.trim()) {
                navigateOmnibox(urlInput.trim());
              }
            }}
            className="flex-1 min-w-[200px] flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#070A11] border border-[#283754] focus-within:border-[#38BDF8]"
          >
            <select
              value={config.browserId}
              onChange={(e) => onSelectBrowser(e.target.value)}
              aria-label="Switch focused profile"
              className="px-1.5 py-0.5 rounded bg-[#0C223B] text-[#38BDF8] font-mono text-[11px] font-bold focus:outline-none cursor-pointer"
            >
              {allSlots.map((s) => (
                <option key={s.config.browserId} value={s.config.browserId} className="bg-[#0C111C]">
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
              className="px-2 py-0.5 rounded-full bg-[#38BDF8] text-[#070A11] text-[10px] font-bold hover:bg-[#00E5FF] cursor-pointer shrink-0"
            >
              Go
            </button>
          </form>

          {/* Site Switcher Chip */}
          <select
            value={config.site}
            onChange={(e) =>
              onUpdateProfile(config.browserId, { site: e.target.value as TaskSite })
            }
            aria-label="Switch profile site"
            className="px-2.5 py-1.5 rounded-lg bg-[#131B2B] border border-[#283754] text-xs font-semibold text-[#F8FAFC] cursor-pointer"
          >
            {SITE_ORDER.map((s) => (
              <option key={s} value={s}>
                {TASK_SITES[s].name}
              </option>
            ))}
          </select>

          {/* Inline Zoom - 100% + */}
          <div className="hidden md:flex items-center gap-1 px-2 py-1 rounded-full bg-[#070A11] border border-[#283754] text-xs font-mono">
            <button
              type="button"
              onClick={() =>
                onUpdateProfile(config.browserId, { pageZoom: Math.max(50, config.pageZoom - 10) })
              }
              className="px-1 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              -
            </button>
            <button
              type="button"
              onClick={() => onUpdateProfile(config.browserId, { pageZoom: 100 })}
              className="text-[#38BDF8] tabular-nums cursor-pointer"
            >
              {config.pageZoom}%
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateProfile(config.browserId, { pageZoom: Math.min(200, config.pageZoom + 10) })
              }
              className="px-1 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              +
            </button>
          </div>

          {/* New Tab, Chrome Tab Counter [1], Red/Green Lock, 3-Dot Menu */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleOpenNewTab}
              title="Open New Tab"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setTabSwitcherOpen((o) => !o)}
              title="Switch / Manage Open Tabs"
              className={`w-6 h-6 rounded border text-[11px] font-mono font-bold flex items-center justify-center cursor-pointer ${
                tabSwitcherOpen
                  ? 'border-[#00E5FF] text-[#00E5FF] bg-[#0C223B]'
                  : 'border-[#94A3B8] text-[#F8FAFC] hover:border-[#38BDF8] hover:text-[#38BDF8]'
              }`}
            >
              {totalTabs}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runBusy(() => onToggleMasterLock(config.browserId, !config.automationLocked))
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                config.automationLocked
                  ? 'lock-surface-red text-[#FF7A90]'
                  : 'lock-surface-green text-[#5CF2A8]'
              }`}
            >
              {config.automationLocked ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  LOCKED
                </>
              ) : (
                <>
                  <LockOpen className="w-3.5 h-3.5" />
                  OPEN
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              title="Profile Menu"
              className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-[#1A253A] cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Compact System HUD Strip (RAM · CPU · NET like WhatsApp screenshot!) */}
        {settings.showSystemHud && systemStats && (
          <div className="px-4 py-1.5 bg-[#081324] flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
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
                onClick={() => onUpdateProfile(config.browserId, { muted: !config.muted })}
                className="inline-flex items-center gap-1 text-[#38BDF8] hover:text-white cursor-pointer"
              >
                {config.muted ? <VolumeX className="w-3.5 h-3.5 text-[#F59E0B]" /> : <Volume2 className="w-3.5 h-3.5" />}
                {config.muted ? 'Muted' : 'Sound'}
              </button>
            </div>
          </div>
        )}

        {/* Loading Progress Hairline */}
        {runtime.running && (
          <div className="h-0.5 w-full bg-[#131B2B] overflow-hidden">
            <div className="h-full w-2/3 bg-gradient-to-r from-[#38BDF8] via-[#00E5FF] to-[#00F5B8] animate-pulse" />
          </div>
        )}

        {menuOpen && (
          <ProfileOptionsMenu
            slot={slot}
            isFullscreen={true}
            onClose={() => setMenuOpen(false)}
            onHome={() => {
              onUpdateProfile(config.browserId, { navigateUrl: 'about:newtab' });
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
              onUpdateProfile(config.browserId, { bookmarks: nextBookmarks });
            }}
            onCopyLink={() => {
              navigator.clipboard?.writeText(activeUrl).catch(() => {});
              onFlashNotice(`Copied ${activeUrl}`);
            }}
            onRefresh={triggerReload}
            onChangeZoom={(z) => onUpdateProfile(config.browserId, { pageZoom: z })}
            onOpenUrlBar={() => onFlashNotice('Type any URL or search keyword in the top bar')}
            onLaunchRealChrome={() => void onLaunchRealChrome(config.browserId, activeUrl)}
            isRealChromeRunning={Boolean(realChrome?.instances?.[config.browserId])}
            onFocusRealChrome={() => void onFocusRealChrome(config.browserId)}
            onCloseRealChrome={() => void onCloseRealChrome(config.browserId)}
            onToggleLiveWeb={() =>
              setViewMode((m) => (m === 'LIVE_WEB' ? 'ENGINE' : 'LIVE_WEB'))
            }
            isLiveWeb={viewMode === 'LIVE_WEB'}
            onOpenYouTube={() => navigateOmnibox('https://m.youtube.com/')}
            onToggleDesktopSite={() => {
              onUpdateProfile(config.browserId, { desktopSite: !config.desktopSite });
              setReloadNonce((n) => n + 1);
            }}
            onToggleCountdownStop={() =>
              onUpdateProfile(config.browserId, { countdownStop: !config.countdownStop })
            }
            onClearCache={async () => {
              await onClearCache(config.browserId);
              onFlashNotice(`Cleared site cache for P${config.slotNumber} (logins kept)`);
            }}
            onToggleFullscreen={onBackToGrid}
            onToggleMute={() => onUpdateProfile(config.browserId, { muted: !config.muted })}
            onOpenAutomationHub={() => onOpenHub(config.browserId)}
            onToggleMasterLock={() =>
              onToggleMasterLock(config.browserId, !config.automationLocked)
            }
            onOpenProxy={() => onOpenProxyModal(config.browserId)}
            onEditMobileDetails={() => onEditProfile(config.browserId)}
            onOpenSettings={onOpenSettings}
            onOpenAbout={onOpenAbout}
            onStopProfile={() =>
              onUpdateProfile(config.browserId, { windowActive: !config.windowActive })
            }
          />
        )}
      </div>

      {/* Main Split: Authentic Mobile Phone Viewport + Live Engine / Captcha / Watchdog Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT: Authentic 720x1600 HD+ (411dp) Mobile Chrome Browser Frame — 5% Header / 95% Website */}
        <div className="xl:col-span-5 flex flex-col items-center">
          <div className="w-full max-w-[411px] rounded-[24px] bg-[#060C18] border-2 border-[#283754] shadow-2xl overflow-hidden flex flex-col">
            {/* Ultra-Slim Single-Row Browser Header (30px = ~4.3% of phone height) */}
            <div className="h-[30px] px-1.5 bg-[#07101E] border-b border-[#18263E] flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={!canGoBack}
                onClick={triggerBack}
                title="Back"
                className="p-0.5 rounded text-[#94A3B8] hover:text-white disabled:opacity-30 shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={!canGoForward}
                onClick={triggerForward}
                title="Forward"
                className="p-0.5 rounded text-[#94A3B8] hover:text-white disabled:opacity-30 shrink-0 cursor-pointer"
              >
                <ArrowRight className="w-3 h-3" />
              </button>

              {/* Single Editable Mobile URL / Search Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (urlInput.trim()) navigateOmnibox(urlInput.trim());
                }}
                className="flex-1 min-w-0 h-[22px] flex items-center gap-1 px-2 rounded-full bg-[#0C182C] border border-[#1E4068] focus-within:border-[#38BDF8]"
              >
                <span className="text-[9px] font-mono font-bold text-[#38BDF8] shrink-0">
                  P{config.slotNumber}
                </span>
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="URL or search…"
                  className="flex-1 min-w-0 bg-transparent text-[10px] font-mono text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none truncate"
                />
              </form>

              {/* Compact Zoom Out / In (411dp) */}
              <div
                className="flex items-center h-[20px] rounded bg-[#0C182C] border border-[#1E3554] text-[9.5px] font-mono shrink-0"
                title={`Zoom ${config.pageZoom}% (411dp)`}
              >
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProfile(config.browserId, { pageZoom: Math.max(50, config.pageZoom - 10) })
                  }
                  title="Zoom Out"
                  className="px-1 h-full text-[#94A3B8] hover:text-white leading-none cursor-pointer"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProfile(config.browserId, { pageZoom: Math.min(200, config.pageZoom + 10) })
                  }
                  title="Zoom In"
                  className="px-1 h-full text-[#94A3B8] hover:text-white leading-none border-l border-[#1E3554] cursor-pointer"
                >
                  +
                </button>
              </div>

              {/* Chrome-Style + New Tab Button & Tab Switcher Counter [N] */}
              <button
                type="button"
                onClick={handleOpenNewTab}
                title="Open New Tab (Chrome +)"
                className="p-0.5 rounded text-[#94A3B8] hover:text-[#00E5FF] hover:bg-[#1A253A] shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setTabSwitcherOpen((o) => !o)}
                title="Switch / Close Tabs"
                className={`w-[19px] h-[19px] rounded border text-[9px] font-mono font-bold flex items-center justify-center shrink-0 cursor-pointer ${
                  tabSwitcherOpen
                    ? 'border-[#00E5FF] text-[#00E5FF] bg-[#0C223B]'
                    : 'border-[#94A3B8] text-[#F8FAFC] hover:border-[#38BDF8]'
                }`}
              >
                {totalTabs}
              </button>

              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                title="More Options"
                className="p-0.5 rounded text-[#94A3B8] hover:text-white shrink-0 cursor-pointer"
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Chrome-Style Slim Tab Bar when 2+ tabs are open */}
            {totalTabs > 1 && (
              <div className="h-[22px] px-1.5 bg-[#070B14] border-b border-[#18263E] flex items-center gap-1 overflow-x-auto shrink-0">
                {config.tabs.map((tab, idx) => {
                  const isTabSel = !showingTab2 && tab.active;
                  const shortTitle =
                    tab.url === 'about:newtab'
                      ? 'New Tab'
                      : (tab.title || tab.url.replace(/^https?:\/\/(www\.)?/, '') || `Tab ${idx + 1}`).slice(0, 16);
                  return (
                    <div
                      key={tab.id}
                      className={`h-[18px] flex items-center gap-1 px-2 rounded-t text-[9.5px] font-mono max-w-[115px] shrink-0 ${
                        isTabSel
                          ? 'bg-[#132036] text-[#F8FAFC] border-t border-x border-[#38BDF8]/60'
                          : 'bg-[#0B1220] text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectUserTab(tab.id)}
                        className="truncate flex-1 text-left cursor-pointer"
                      >
                        {shortTitle}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCloseUserTab(tab.id);
                        }}
                        title="Close Tab"
                        className="text-[#64748B] hover:text-[#FF3B5C] shrink-0 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                })}
                {runtime.workerTab.isOpen && (
                  <div className="h-[18px] flex items-center gap-1 px-2 rounded-t text-[9.5px] font-mono bg-[#1E1B10] text-[#F59E0B] border-t border-x border-[#F59E0B]/60 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedTab('TAB2')}
                      className="cursor-pointer"
                    >
                      Popup
                    </button>
                    {!runtime.running && (
                      <button
                        type="button"
                        onClick={() => {
                          onCloseWorkerTab(config.browserId);
                          setSelectedTab('TAB1');
                        }}
                        title="Close Popup Tab"
                        className="text-[#94A3B8] hover:text-[#FF3B5C] cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleOpenNewTab}
                  title="New Tab"
                  className="h-[18px] px-1 rounded text-[#94A3B8] hover:text-[#00E5FF] shrink-0 cursor-pointer flex items-center"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            )}

            {/* Mobile Browser Screen (~95.7% pure website, 411dp Android density) */}
            <div className="relative h-[660px] flex flex-col bg-[#070A11]">
              {tabSwitcherOpen && (
                <MobileTabSwitcherOverlay
                  tabs={config.tabs}
                  workerTabOpen={runtime.workerTab.isOpen}
                  workerTabUrl={runtime.workerTab.url}
                  workerTabTitle={runtime.workerTab.title}
                  onSelectTab={handleSelectUserTab}
                  onCloseTab={handleCloseUserTab}
                  onNewTab={handleOpenNewTab}
                  onSelectWorkerTab={() => setSelectedTab('TAB2')}
                  onCloseWorkerTab={() => {
                    onCloseWorkerTab(config.browserId);
                    setSelectedTab('TAB1');
                  }}
                  onCloseOverlay={() => setTabSwitcherOpen(false)}
                />
              )}

              {viewMode === 'LIVE_WEB' &&
                runtime.networkOnline &&
                !runtime.captcha?.active &&
                !(runtime.state === 'LOGIN_REQUIRED' && !showingTab2) ? (
                <div className="flex-1 flex flex-col bg-[#070A11] overflow-hidden">
                  {config.tabs.map((tab) => {
                    const isTabVisible = !showingTab2 && tab.active;
                    return (
                      <div
                        key={tab.id}
                        className={
                          isTabVisible
                            ? 'flex-1 flex flex-col w-full h-full overflow-hidden'
                            : 'hidden'
                        }
                      >
                        {tab.url === 'about:newtab' ? (
                          <MobileNewTabPage
                            profileLabel={`P${config.slotNumber} · ${config.name}`}
                            partition={config.partition}
                            searchEngine={settings.defaultSearchEngine}
                            bookmarks={config.bookmarks}
                            history={config.history}
                            onNavigateUrl={(nextUrl) => navigateOmnibox(nextUrl)}
                            onAddBookmark={(bmUrl, bmTitle) => {
                              const nextBookmarks = [
                                { url: bmUrl, title: bmTitle, createdAt: new Date().toISOString() },
                                ...config.bookmarks.filter((b) => b.url !== bmUrl),
                              ];
                              onUpdateProfile(config.browserId, { bookmarks: nextBookmarks });
                              onFlashNotice(`Pinned ${bmTitle} to P${config.slotNumber}`);
                            }}
                          />
                        ) : (
                          <IsolatedBrowserFrame
                            browserId={config.browserId}
                            tabKey={tab.id}
                            partition={config.partition}
                            userAgent={
                              config.desktopSite
                                ? undefined
                                : config.stealth.customUserAgent || config.stealth.userAgent
                            }
                            muted={config.muted}
                            url={tab.url}
                            zoomPercent={config.pageZoom}
                            reloadNonce={isTabVisible ? reloadNonce : 0}
                            navCommand={isTabVisible ? navCmd : null}
                            compact={true}
                            onNavigateInProfile={(id, nextUrl) => {
                              onUpdateProfile(id, { navigateUrl: nextUrl });
                            }}
                            onPopupInProfile={(id, popupUrl, source) => {
                              onOpenWorkerTab(id, popupUrl, source);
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

                  {showingTab2 && runtime.workerTab.isOpen && (
                    <div className="flex-1 flex flex-col w-full h-full overflow-hidden">
                      <IsolatedBrowserFrame
                        browserId={config.browserId}
                        tabKey="worker-tab-2"
                        partition={config.partition}
                        userAgent={
                          config.desktopSite
                            ? undefined
                            : config.stealth.customUserAgent || config.stealth.userAgent
                        }
                        muted={config.muted}
                        url={runtime.workerTab.url}
                        zoomPercent={config.pageZoom}
                        reloadNonce={reloadNonce}
                        navCommand={navCmd}
                        compact={true}
                        onNavigateInProfile={(id, nextUrl) => {
                          onUpdateProfile(id, { navigateUrl: nextUrl });
                        }}
                        onPopupInProfile={(id, popupUrl, source) => {
                          onOpenWorkerTab(id, popupUrl, source);
                        }}
                        onOpenRealChrome={(id, targetUrl) => {
                          void onLaunchRealChrome(id, targetUrl);
                        }}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 bg-[#070A11] p-4 overflow-y-auto flex flex-col justify-between">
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
                      onUpdateProfile(config.browserId, { loggedInSites: { [config.site]: true } })
                    }
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-[#10B981] text-[#070A11] cursor-pointer"
                  >
                    Sign In on {config.partition} &amp; Resume
                  </button>
                </div>
              ) : runtime.captcha?.active ? (
                /* Live On-Device 5-Tech Shape Captcha Solver UI */
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono text-[#00E5FF]">
                    <span>5-TECH SHAPE CAPTCHA SOLVER</span>
                    <span>
                      Attempt {runtime.captcha.attempt}/{runtime.captcha.maxAttempts}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[#131B2B] border border-[#38BDF8]/50 p-4 space-y-3">
                    <div className="text-sm font-bold text-[#F8FAFC]">
                      {runtime.captcha.promptText}
                    </div>
                    <div className="h-36 rounded-lg bg-[#070A11] border border-[#283754] flex flex-col items-center justify-center relative">
                      <span className="text-xs font-mono text-[#00F5B8]">
                        {runtime.captcha.decision === 'NEW_PICTURE_ZERO_GUESS'
                          ? 'Zero-Guess Gate -> Clicking "New picture"'
                          : `Verified Center (${runtime.captcha.tapX}, ${runtime.captcha.tapY}) — ${runtime.captcha.targetShapeLabel}`}
                      </span>
                      <span className="text-[11px] font-mono text-[#94A3B8] mt-1">
                        Consensus: {runtime.captcha.consensusVotes}/{runtime.captcha.totalVoters} · Match {runtime.captcha.matchPercent}%
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-[#94A3B8]">
                      <div>Soft IoU/Dice: {runtime.captcha.metrics.softIoU}</div>
                      <div>Chamfer DT: {runtime.captcha.metrics.chamferScore}</div>
                      <div>Hu + 48-Ray Polar: {runtime.captcha.metrics.huPolarScore}</div>
                      <div>
                        Euler Topology:{' '}
                        <span className="text-[#00F5B8]">
                          {runtime.captcha.metrics.eulerTopologyMatch ? 'MATCH' : 'REJECT'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : showingTab2 ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono text-[#38BDF8]">
                    <span>TAB 2 · {config.partition}</span>
                    <span>{runtime.workerTab.interceptSource}</span>
                  </div>
                  <div className="rounded-xl bg-[#131B2B] border border-[#283754] p-4 space-y-3">
                    <div className="text-sm font-bold text-[#F8FAFC]">{runtime.workerTab.title}</div>
                    <div className="text-xs font-mono text-[#94A3B8] break-all">
                      {runtime.workerTab.url}
                    </div>
                    {runtime.workerTab.videoTimerTotalSec > 0 ? (
                      <div className="space-y-2">
                        <div className="h-32 rounded-lg bg-[#070A11] border border-[#1D2940] flex flex-col items-center justify-center relative">
                          <Play className="w-8 h-8 text-[#FB7185] fill-[#FB7185]/30" />
                          <span className="text-xs text-[#94A3B8] mt-1">
                            Muted Autoplay Active
                            {runtime.workerTab.extraWatchSec
                              ? ` (+${runtime.workerTab.extraWatchSec}s dynamic buffer)`
                              : ''}
                          </span>
                          <span className="absolute bottom-2 right-2 font-mono text-xs text-[#F59E0B] tabular-nums">
                            {runtime.workerTab.videoTimerRemainingSec}s / {runtime.workerTab.videoTimerTotalSec}s
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg bg-[#070A11] border border-[#1D2940] p-4 text-center space-y-2">
                        <div className="text-xs font-semibold text-[#00F5B8]">
                          {runtime.workerTab.targetAction}
                        </div>
                        {runtime.workerTab.requiredCommentText && (
                          <div className="text-xs font-mono text-[#38BDF8]">
                            &ldquo;{runtime.workerTab.requiredCommentText}&rdquo;
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-[#1D2940] pb-2">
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
                                ? 'bg-[#0C223B] border-[#00E5FF]'
                                : 'bg-[#131B2B] border-[#1D2940]'
                          }`}
                        >
                          <div>
                            <div className="font-semibold text-[#F8FAFC]">{task.label}</div>
                            <div className="text-[11px] text-[#94A3B8]">{task.targetDomain}</div>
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
                    <div className="rounded-lg bg-[#131B2B] border border-[#FB7185]/50 p-3 space-y-1.5 text-[11px] font-mono">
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

              {/* Bottom Status Strip inside Phone */}
              <div className="pt-3 border-t border-[#1D2940] flex items-center justify-between text-[11px] font-mono">
                <span className="text-[#00F5B8] truncate">{runtime.currentStep}</span>
                {runtime.countdownSeconds > 0 && (
                  <span className="text-[#F59E0B] flex items-center gap-1 shrink-0 tabular-nums">
                    <Clock className="w-3 h-3" />
                    {runtime.countdownSeconds}s
                  </span>
                )}
              </div>
                </div>
              )}
            </div>

            {/* 5. In-Phone Bottom Mobile Action Dock (matching screenshot: Auto · Lock · Profiles · Stats · Logins · Settings) */}
            <div className="px-2 py-2 bg-[#07101E] border-t border-[#18263E] grid grid-cols-6 items-center gap-1">
              <button
                type="button"
                onClick={() => onOpenHub(config.browserId)}
                className={`flex flex-col items-center gap-0.5 py-1 rounded-lg text-[9.5px] font-semibold cursor-pointer ${
                  config.automationLocked
                    ? 'text-[#FF3B5C]'
                    : runtime.running
                      ? 'text-[#00F5B8]'
                      : 'text-[#38BDF8] hover:bg-[#131B2B]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Auto</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleMasterLock(config.browserId, !config.automationLocked)}
                title={config.automationLocked ? 'Locked (Tap to Unlock)' : 'Unlocked (Tap to Lock)'}
                className={`mx-auto w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                  config.automationLocked
                    ? 'lock-surface-red text-[#FF3B5C]'
                    : 'lock-surface-green text-[#10D97B]'
                }`}
              >
                {config.automationLocked ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : (
                  <LockOpen className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onOpenProfiles}
                className="flex flex-col items-center gap-0.5 py-1 rounded-lg text-[9.5px] font-medium text-[#F59E0B] hover:bg-[#131B2B] cursor-pointer"
              >
                <Grid2x2 className="w-3.5 h-3.5" />
                <span>Profiles</span>
              </button>

              <button
                type="button"
                onClick={onOpenStats}
                className="flex flex-col items-center gap-0.5 py-1 rounded-lg text-[9.5px] font-medium text-[#10D97B] hover:bg-[#131B2B] cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Stats</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenLogins(config.browserId)}
                className="flex flex-col items-center gap-0.5 py-1 rounded-lg text-[9.5px] font-medium text-[#38BDF8] hover:bg-[#131B2B] cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Logins</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="flex flex-col items-center gap-0.5 py-1 rounded-lg text-[9.5px] font-medium text-[#94A3B8] hover:text-white hover:bg-[#131B2B] cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: Stealth Details, Quick Action Controls, PR Surfing & Watchdog Diagnostics, Live Slot Logs */}
        <div className="xl:col-span-7 space-y-4">
          {/* Quick Start/Stop & Device Card */}
          <div className="rounded-xl bg-[#131B2B] border border-[#283754] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#F8FAFC]">
                  P{config.slotNumber} · {config.name} ({config.stealth.deviceModel})
                </h3>
                <p className="text-xs font-mono text-[#94A3B8]">
                  Android {config.stealth.androidVersion} · {config.stealth.ramGb}GB RAM · {config.stealth.cpuCores}c · Chrome {config.stealth.chromeVersion}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!runtime.running ? (
                  <button
                    type="button"
                    disabled={busy || config.automationLocked}
                    onClick={() => runBusy(() => onStart(config.browserId))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#00F5B8] hover:bg-[#10D97B] text-[#070A11] disabled:opacity-40 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Start Auto
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runBusy(() => onStop(config.browserId))}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#FF3B5C] hover:bg-[#FB7185] text-white cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Stop Auto
                    </button>
                    <button
                      type="button"
                      disabled={busy || config.automationLocked}
                      onClick={() => runBusy(() => onRestart(config.browserId))}
                      className="p-2 rounded-lg bg-[#1A253A] border border-[#283754] text-[#F8FAFC] cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="text-[11px] font-mono text-[#94A3B8] bg-[#070A11] border border-[#1D2940] rounded-lg p-2.5 break-all">
              UA: {config.stealth.customUserAgent || config.stealth.userAgent}
            </div>

            {/* Per-Profile Isolated Engine & Surfing Pipeline Health */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10.5px] font-mono">
              <div className="rounded-lg bg-[#070A11] border border-[#1D2940] p-2">
                <div className="text-[#64748B]">Partition Cookies</div>
                <div className="text-[#00E5FF] font-bold mt-0.5">
                  {runtime.engineHealth?.cookieCount ?? 0} isolated
                </div>
              </div>
              <div className="rounded-lg bg-[#070A11] border border-[#1D2940] p-2">
                <div className="text-[#64748B]">BG Throttling</div>
                <div className="text-[#00F5B8] font-bold mt-0.5">
                  {runtime.engineHealth?.backgroundThrottling ? 'Idle/Paused' : 'Disabled (24/7)'}
                </div>
              </div>
              <div className="rounded-lg bg-[#070A11] border border-[#1D2940] p-2">
                <div className="text-[#64748B]">Session Mirror</div>
                <div className="text-[#38BDF8] font-bold mt-0.5">
                  {runtime.engineHealth?.captchaSafeBypassActive
                    ? 'Captcha-Safe Skip'
                    : `${runtime.engineHealth?.sessionStorageMirrorKeys ?? 0} keys`}
                </div>
              </div>
              <div className="rounded-lg bg-[#070A11] border border-[#1D2940] p-2">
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

          {/* 24/7 Watchdog, PR Surfing Auto-Skip & 5-Tech Shape Captcha Verification Controls */}
          <div className="rounded-xl bg-[#131B2B] border border-[#283754] p-4 space-y-3">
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
                  runBusy(() =>
                    onUpdateProfile(config.browserId, {
                      loggedInSites: { [config.site]: !isLoggedIn },
                    })
                  )
                }
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A253A] border border-[#283754] text-[#F59E0B] hover:border-[#F59E0B] cursor-pointer"
              >
                {isLoggedIn ? 'Simulate Login Wall' : 'Restore Login Session'}
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => runBusy(() => onSimulateEvent(config.browserId, 'SHAPE_CAPTCHA'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A253A] border border-[#283754] text-[#00E5FF] disabled:opacity-40 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Test 5-Tech Shape Captcha
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => runBusy(() => onSimulateEvent(config.browserId, 'TIMER_PAUSED'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A253A] border border-[#283754] text-[#A78BFA] disabled:opacity-40 cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Test Timer Paused Auto-Skip
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => runBusy(() => onSimulateEvent(config.browserId, 'STALL'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A253A] border border-[#283754] text-[#F8FAFC] disabled:opacity-40 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 text-[#F59E0B]" />
                Test Stall Recovery
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => runBusy(() => onSimulateEvent(config.browserId, 'CRASH'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A253A] border border-[#283754] text-[#F8FAFC] disabled:opacity-40 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-[#FF3B5C]" />
                Test Crash
              </button>

              <button
                type="button"
                disabled={busy || !runtime.running}
                onClick={() => runBusy(() => onSimulateEvent(config.browserId, 'DISCONNECT'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1A253A] border border-[#283754] text-[#F8FAFC] disabled:opacity-40 cursor-pointer"
              >
                <Wifi className="w-3.5 h-3.5 text-[#38BDF8]" />
                Test Offline
              </button>
            </div>
          </div>

          {/* Live Slot Activity Log */}
          <div className="rounded-xl bg-[#131B2B] border border-[#283754] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#F8FAFC]">P{config.slotNumber} Live Activity Log</span>
              <span className="font-mono text-[#64748B] tabular-nums">{slotLogs.length} events</span>
            </div>
            <div className="divide-y divide-[#1D2940] max-h-[240px] overflow-y-auto">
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

      {/* SECTION 2B: BOTTOM GLASS ACTION DOCK (#081324 92% opacity) */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 glass-dock border border-[#283754] rounded-2xl px-3 py-2 shadow-2xl flex items-center gap-2 sm:gap-4">
        {/* 1. Auto */}
        <button
          type="button"
          onClick={() => onOpenHub(config.browserId)}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
            config.automationLocked
              ? 'text-[#FF3B5C] bg-[#340E1A]/80'
              : runtime.running
                ? 'text-[#00F5B8] bg-[#0A2E20]/80'
                : 'text-[#38BDF8] hover:bg-[#131B2B]'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Auto</span>
        </button>

        {/* 2. Quick Lock Square Button */}
        <button
          type="button"
          onClick={() => onToggleMasterLock(config.browserId, !config.automationLocked)}
          title={config.automationLocked ? 'Unlock Profile Automation' : 'Lock Profile Automation'}
          className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
            config.automationLocked
              ? 'lock-surface-red text-[#FF3B5C]'
              : 'lock-surface-green text-[#10D97B]'
          }`}
        >
          {config.automationLocked ? <Lock className="w-4 h-4" /> : <LockOpen className="w-4 h-4" />}
        </button>

        {/* 3. Profiles */}
        <button
          type="button"
          onClick={onOpenProfiles}
          className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-medium text-[#F59E0B] hover:bg-[#131B2B] cursor-pointer"
        >
          <Users className="w-4 h-4" />
          <span>Profiles</span>
        </button>

        {/* 4. Stats */}
        <button
          type="button"
          onClick={onOpenStats}
          className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-medium text-[#94A3B8] hover:text-white hover:bg-[#131B2B] cursor-pointer"
        >
          <BarChart3 className="w-4 h-4" />
          <span>Stats</span>
        </button>

        {/* 5. Logins */}
        <button
          type="button"
          onClick={() => onOpenLogins(config.browserId)}
          className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-medium text-[#38BDF8] hover:bg-[#131B2B] cursor-pointer"
        >
          <KeyRound className="w-4 h-4" />
          <span>Logins</span>
        </button>

        {/* 6. Settings */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[11px] font-medium text-[#94A3B8] hover:text-white hover:bg-[#131B2B] cursor-pointer"
        >
          <Settings className="w-4 h-4" />
          <span>Settings</span>
        </button>
      </div>
    </div>
  );
};
