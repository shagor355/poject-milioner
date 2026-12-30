import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Check,
  Clock,
  ExternalLink,
  Gauge,
  Globe,
  Info,
  KeyRound,
  LayoutGrid,
  Lock,
  LockOpen,
  Maximize2,
  MoreVertical,
  Play,
  Plus,
  Power,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { SITE_ORDER, TASK_SITES } from '../../shared/platforms.ts';
import type {
  BrowserSlotFull,
  GlobalSettings,
  RealChromeStatus,
  SearchEngine,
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
import { ViewportOverlays } from './ViewportOverlays.tsx';
import { isElectronDesktop } from '../lib/desktopBridge.ts';

interface BrowserGridViewProps {
  slots: BrowserSlotFull[];
  selectedIds: string[];
  suspendedBrowserId?: string;
  searchEngine: SearchEngine;
  settings?: GlobalSettings | null;
  systemStats?: SystemStats | null;
  realChrome: RealChromeStatus | null;
  onLaunchRealChrome: (browserId: string, url?: string) => Promise<void>;
  onCloseRealChrome: (browserId: string) => Promise<void>;
  onFocusRealChrome: (browserId: string) => Promise<void>;
  onLaunchAllRealChrome: () => Promise<void>;
  onTileRealChrome: () => Promise<void>;
  onCloseAllRealChrome: () => Promise<void>;
  onToggleSelect: (browserId: string) => void;
  onSelectAllUnlocked: () => void;
  onSelectAll?: () => void;
  onClearSelection: () => void;
  onDeleteSelected?: (browserIds: string[]) => Promise<void>;
  onOpenHub: (browserId: string) => void;
  onOpenFullView: (browserId: string) => void;
  onOpenCreateModal: () => void;
  onEditProfile: (browserId: string) => void;
  onOpenProxyModal: (browserId: string) => void;
  onOpenTabsModal: (browserId: string) => void;
  onOpenLogins?: (browserId: string) => void;
  onOpenProfiles?: () => void;
  onOpenStats?: () => void;
  onOpenSpeedMode?: () => void;
  onOpenHumanMode?: () => void;
  onOpenFollowLimit?: () => void;
  onStartAll?: () => Promise<void> | void;
  onStopAll?: () => Promise<void> | void;
  onStartAllWindows?: () => Promise<void> | void;
  onUpdateSettings?: (patch: Partial<GlobalSettings>) => Promise<void>;
  onRestoreDefaults?: () => Promise<void>;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
  onToggleMasterLock: (browserId: string, nextLocked: boolean) => Promise<void>;
  onStartBrowser: (browserId: string) => Promise<void>;
  onStopBrowser: (browserId: string) => Promise<void>;
  onUpdateProfile: (
    browserId: string,
    patch: Record<string, unknown>
  ) => Promise<void>;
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
  onFlashNotice: (msg: string) => void;
}

type GridPreset = 'AUTO' | 4 | 5 | 8 | 10;

const GRID_CLASS_MAP: Record<GridPreset, string> = {
  AUTO: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-5',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5',
  8: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8',
  10: 'grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-8 xl:grid-cols-10',
};

function buildSearchUrl(input: string, engine: SearchEngine): string {
  return resolveUrlOrSearch(input, engine);
}

const MiniViewportCanvas: React.FC<{
  slot: BrowserSlotFull;
  compact: boolean;
}> = ({ slot, compact }) => {
  const { config, runtime } = slot;
  const siteDef = TASK_SITES[config.site];

  if (!config.windowActive) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#060911] p-4 text-center gap-2">
        <Power className="w-6 h-6 text-[#64748B]" />
        <div className="text-[11px] font-semibold text-[#94A3B8]">Profile Window Stopped</div>
        <div className="text-[10px] text-[#64748B]">RAM &amp; CPU freed</div>
      </div>
    );
  }

  if (runtime.captcha?.active) {
    const cap = runtime.captcha;
    return (
      <div className="flex-1 flex flex-col justify-between bg-[#0B101C] p-2.5 text-[10px]">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[#00E5FF] font-mono text-[9px]">
            <span>5-TECH SHAPE SOLVER</span>
            <span className="tabular-nums">
              {cap.consensusVotes}/{cap.totalVoters} · {cap.matchPercent}%
            </span>
          </div>
          <div className="rounded-lg bg-[#111828] border border-[#222D45] p-2 space-y-1.5">
            <div className="text-[10px] font-semibold text-[#F8FAFC] truncate">
              {cap.promptText}
            </div>
            <div className="relative h-20 rounded bg-[#060911] border border-[#192236] flex items-center justify-center">
              <div className="text-[10px] font-mono text-[#00F5B8] text-center px-2">
                {cap.decision === 'NEW_PICTURE_ZERO_GUESS'
                  ? `Zero-Guess -> "New picture" (${cap.attempt}/${cap.maxAttempts})`
                  : `Verified Tap: ${cap.targetShapeLabel}`}
              </div>
              {cap.decision === 'VERIFIED_TAP' && (
                <span className="absolute right-3 bottom-2 w-4 h-4 rounded-full border-2 border-[#00F5B8] bg-[#00F5B8]/25" />
              )}
            </div>
          </div>
        </div>
        <div className="font-mono text-[9px] text-[#94A3B8] truncate">
          IoU {cap.metrics.softIoU} · Chamfer {cap.metrics.chamferScore} · Euler OK
        </div>
      </div>
    );
  }

  if (runtime.workerTab.isOpen) {
    return (
      <div className="flex-1 flex flex-col justify-between bg-gradient-to-b from-[#091124] to-[#060911] p-2.5 text-[10px]">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between font-mono text-[9px] text-[#38BDF8]">
            <span>TAB 2 WORKER</span>
            <span>{runtime.workerTab.interceptSource}</span>
          </div>
          <div className="rounded-lg bg-[#111828] border border-[#38BDF8]/40 p-2 space-y-1.5">
            <div className="font-semibold text-[#F8FAFC] truncate text-[10px]">
              {runtime.workerTab.title}
            </div>
            {runtime.workerTab.videoTimerTotalSec > 0 ? (
              <div className="space-y-1">
                <div className="h-14 rounded bg-[#060911] border border-[#192236] flex items-center justify-center relative">
                  <Play className="w-5 h-5 text-[#FB7185] fill-[#FB7185]/40" />
                  <span className="absolute bottom-1 right-1.5 font-mono text-[9px] text-[#F59E0B] tabular-nums">
                    {runtime.workerTab.videoTimerRemainingSec}s
                  </span>
                </div>
                <div className="h-1 rounded-full bg-[#192236] overflow-hidden">
                  <div
                    className="h-full bg-[#00F5B8]"
                    style={{
                      width: `${
                        ((runtime.workerTab.videoTimerTotalSec -
                          runtime.workerTab.videoTimerRemainingSec) /
                          Math.max(1, runtime.workerTab.videoTimerTotalSec)) *
                        100
                      }%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="py-2 text-center">
                <span className="inline-block px-2.5 py-1 rounded-md bg-[#38BDF8]/20 border border-[#38BDF8]/50 text-[#38BDF8] font-semibold text-[9.5px]">
                  {runtime.workerTab.targetAction}
                </span>
              </div>
            )}
          </div>
        </div>
        <div className="font-mono text-[9px] text-[#00F5B8] truncate">{runtime.currentStep}</div>
      </div>
    );
  }

  const earnings = (0.11 + config.sessionCompleted * 0.0024).toFixed(2);
  return (
    <div
      className="flex-1 flex flex-col justify-between bg-[#0B101C] px-2 pt-2 pb-1.5 overflow-hidden relative"
      style={{
        fontSize: compact ? '9px' : '11px',
      }}
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="font-bold truncate" style={{ color: siteDef.accentColor }}>
            {config.site === 'PR_SOCIAL' ? 'PR Tasks' : siteDef.name}
          </span>
          <span className="font-mono text-[9.5px] text-[#10B981] tabular-nums">
            {config.site === 'PR_SOCIAL' ? `$${earnings}` : `✓${config.sessionCompleted}`}
          </span>
        </div>

        <div className="space-y-1">
          {siteDef.tasks.slice(0, compact ? 3 : 4).map((t) => {
            const locked = config.lockedTaskKeys.includes(t.key);
            const active = runtime.running && runtime.activeTaskKey === t.key;
            return (
              <div
                key={t.key}
                className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-md border ${
                  active
                    ? 'bg-[#091124] border-[#00E5FF]/60'
                    : locked
                      ? 'bg-[#340E1A]/40 border-[#FF3B5C]/35 opacity-60'
                      : 'bg-[#111828] border-[#192236]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="w-2 h-2 rounded-sm shrink-0"
                    style={{ backgroundColor: locked ? '#FF3B5C' : siteDef.accentColor }}
                  />
                  <span className="text-[#F8FAFC] truncate text-[10px]">{t.label}</span>
                </div>
                <span
                  className={`font-mono text-[9px] shrink-0 ${
                    locked
                      ? 'text-[#FF7A90]'
                      : active
                        ? 'text-[#00F5B8]'
                        : 'text-[#94A3B8]'
                  }`}
                >
                  {locked ? 'LOCK' : active ? 'LIVE' : t.network.slice(0, 4)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {runtime.countdownSeconds > 0 ? (
        <div className="mt-1.5 rounded-md bg-[#F59E0B]/15 border border-[#F59E0B]/50 px-2 py-1 flex items-center justify-between text-[9.5px] text-[#F59E0B] font-mono tabular-nums">
          <span className="flex items-center gap-1 truncate">
            <Clock className="w-3 h-3 shrink-0" />
            {runtime.countdownReason}
          </span>
          <span>{runtime.countdownSeconds}s</span>
        </div>
      ) : runtime.state === 'LOGIN_REQUIRED' ? (
        <div className="mt-1.5 rounded-md bg-[#FB7185]/15 border border-[#FB7185]/50 px-2 py-1 flex items-center gap-1 text-[9.5px] text-[#FB7185] truncate">
          <ShieldAlert className="w-3 h-3 shrink-0" />
          <span className="truncate">{runtime.currentStep}</span>
        </div>
      ) : (
        <div className="pt-1 border-t border-[#192236] flex items-center justify-between text-[9px] font-mono text-[#64748B]">
          <span className="truncate">
            {config.stealth.viewportWidth}x{config.stealth.viewportHeight} · {config.stealth.dpr}x
          </span>
          <span>{config.desktopSite ? 'DESK' : 'MOB'}</span>
        </div>
      )}
    </div>
  );
};

export const BrowserGridView: React.FC<BrowserGridViewProps> = ({
  slots,
  selectedIds,
  suspendedBrowserId,
  searchEngine,
  settings,
  systemStats,
  realChrome,
  onLaunchRealChrome,
  onCloseRealChrome,
  onFocusRealChrome,
  onLaunchAllRealChrome,
  onTileRealChrome,
  onCloseAllRealChrome,
  onToggleSelect,
  onSelectAllUnlocked,
  onSelectAll,
  onClearSelection,
  onDeleteSelected,
  onOpenHub,
  onOpenFullView,
  onOpenCreateModal,
  onEditProfile,
  onOpenProxyModal,
  onOpenTabsModal,
  onOpenLogins,
  onOpenProfiles,
  onOpenStats,
  onOpenSpeedMode,
  onOpenHumanMode,
  onOpenFollowLimit,
  onStartAll,
  onStopAll,
  onStartAllWindows,
  onUpdateSettings,
  onRestoreDefaults,
  onOpenSettings,
  onOpenAbout,
  onToggleMasterLock,
  onStartBrowser,
  onStopBrowser,
  onUpdateProfile,
  onNavigateHistory,
  onOpenWorkerTab,
  onCloseWorkerTab,
  onClearCache,
  onFlashNotice,
}) => {
  const [search, setSearch] = useState('');
  const [siteFilter, setSiteFilter] = useState<'ALL' | TaskSite>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'RUNNING' | 'UNLOCKED' | 'LOCKED'>('ALL');
  const [gridPreset, setGridPreset] = useState<GridPreset>(5);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [gridMenuOpen, setGridMenuOpen] = useState(false);
  const [urlBarId, setUrlBarId] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false);
  const [liveWebMap, setLiveWebMap] = useState<Record<string, boolean>>({});
  const [tabSwitcherId, setTabSwitcherId] = useState<string | null>(null);
  const [tabFocusMap, setTabFocusMap] = useState<Record<string, 'AUTO' | 'TABS' | 'WORKER'>>({});
  const [reloadNonceMap, setReloadNonceMap] = useState<Record<string, number>>({});
  const [navCmdMap, setNavCmdMap] = useState<Record<string, WebviewNavCommand>>({});
  const electronMode = isElectronDesktop();
  const [mountWaveLimit, setMountWaveLimit] = useState<number>(() => (electronMode ? 4 : 9999));
  const gridMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!electronMode || mountWaveLimit >= slots.length) return;
    const timer = window.setTimeout(() => {
      setMountWaveLimit((prev) => prev + 4);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [electronMode, mountWaveLimit, slots.length]);

  useEffect(() => {
    if (!gridMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (gridMenuRef.current && !gridMenuRef.current.contains(e.target as Node)) {
        setGridMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [gridMenuOpen]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const activeWindowsCount = useMemo(
    () => slots.filter((s) => s.config.windowActive).length,
    [slots]
  );
  const runningAutoCount = useMemo(
    () => slots.filter((s) => s.runtime.running).length,
    [slots]
  );
  const isAllStoppedLaunchpad = slots.length === 0 || activeWindowsCount === 0;

  const filteredSlots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return slots.filter(({ config, runtime }) => {
      if (siteFilter !== 'ALL' && config.site !== siteFilter) return false;
      if (statusFilter === 'RUNNING' && !runtime.running) return false;
      if (statusFilter === 'LOCKED' && !config.automationLocked) return false;
      if (statusFilter === 'UNLOCKED' && config.automationLocked) return false;
      if (q) {
        const hay = `p${config.slotNumber} ${config.name} ${config.browserId} ${config.partition} ${config.stealth.deviceModel} ${TASK_SITES[config.site].name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [slots, search, siteFilter, statusFilter]);

  const runBusy = async (browserId: string, fn: () => Promise<void>) => {
    setBusyId(browserId);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenInlineUrl = (slot: BrowserSlotFull) => {
    setUrlBarId(slot.config.browserId);
    setUrlDraft(slot.runtime.primaryTabUrl === 'about:newtab' ? '' : slot.runtime.primaryTabUrl);
  };

  const handleSubmitInlineUrl = async (browserId: string) => {
    if (!urlDraft.trim()) return;
    const targetUrl = buildSearchUrl(urlDraft, searchEngine);
    await onUpdateProfile(browserId, { navigateUrl: targetUrl });
    setTabFocusMap((prev) => ({ ...prev, [browserId]: 'TABS' }));
    setLiveWebMap((prev) => ({ ...prev, [browserId]: true }));
    setTabSwitcherId((curr) => (curr === browserId ? null : curr));
    setUrlBarId(null);
  };

  const handleCardNewTab = async (slot: BrowserSlotFull) => {
    const newTab = {
      id: `tab-${Date.now()}`,
      url: 'about:newtab',
      title: 'New Tab',
      active: true,
    };
    const nextTabs = [...slot.config.tabs.map((t) => ({ ...t, active: false })), newTab];
    await onUpdateProfile(slot.config.browserId, { tabs: nextTabs });
    setTabFocusMap((prev) => ({ ...prev, [slot.config.browserId]: 'TABS' }));
    setLiveWebMap((prev) => ({ ...prev, [slot.config.browserId]: true }));
    setTabSwitcherId(null);
  };

  const handleCardSelectTab = async (slot: BrowserSlotFull, tabId: string) => {
    const nextTabs = slot.config.tabs.map((t) => ({ ...t, active: t.id === tabId }));
    setTabFocusMap((prev) => ({ ...prev, [slot.config.browserId]: 'TABS' }));
    setLiveWebMap((prev) => ({ ...prev, [slot.config.browserId]: true }));
    await onUpdateProfile(slot.config.browserId, { tabs: nextTabs });
  };

  const handleCardCloseTab = async (slot: BrowserSlotFull, tabId: string) => {
    const remaining = slot.config.tabs.filter((t) => t.id !== tabId);
    if (remaining.length === 0) {
      await onUpdateProfile(slot.config.browserId, {
        tabs: [{ id: `tab-${Date.now()}`, url: 'about:newtab', title: 'New Tab', active: true }],
      });
      setTabFocusMap((prev) => ({ ...prev, [slot.config.browserId]: 'TABS' }));
      return;
    }
    const hasActive = remaining.some((t) => t.active);
    const nextTabs = hasActive
      ? remaining
      : remaining.map((t, i) => ({ ...t, active: i === remaining.length - 1 }));
    setTabFocusMap((prev) => ({ ...prev, [slot.config.browserId]: 'TABS' }));
    await onUpdateProfile(slot.config.browserId, { tabs: nextTabs });
  };

  const bumpReload = (browserId: string) => {
    if (electronMode) {
      setNavCmdMap((prev) => ({ ...prev, [browserId]: { nonce: Date.now(), type: 'reload' } }));
    } else {
      setReloadNonceMap((prev) => ({ ...prev, [browserId]: (prev[browserId] ?? 0) + 1 }));
    }
  };

  const triggerCardNav = (browserId: string, action: 'back' | 'forward' | 'reload') => {
    if (electronMode) {
      setNavCmdMap((prev) => ({ ...prev, [browserId]: { nonce: Date.now(), type: action } }));
    } else {
      if (action === 'reload') bumpReload(browserId);
      onNavigateHistory(browserId, action);
    }
  };

  const defaultDockHandler = (fallback: () => void) => fallback();

  return (
    <div className="space-y-3 pb-20">
      {/* EXECUTIVE SPLIT GRID TOP HEADER BAR */}
      <div className="relative rounded-2xl bg-[#0B101C] border border-[#222D45] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 pr-2 border-r border-[#192236]">
            <span className="font-mono text-xs font-bold text-[#F8FAFC]">
              Split · {activeWindowsCount}/{slots.length} Profiles
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[10.5px] font-bold border ${
                runningAutoCount > 0
                  ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                  : 'bg-[#111828] border-[#222D45] text-[#94A3B8]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  runningAutoCount > 0 ? 'bg-[#00F5B8] animate-pulse' : 'bg-[#64748B]'
                }`}
              />
              {runningAutoCount} RUN
            </span>
          </div>

          <div className="relative w-44 sm:w-52">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search P1, site, phone…"
              className="w-full pl-8 pr-2.5 py-1.5 bg-[#060911] border border-[#192236] rounded-lg text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value as 'ALL' | TaskSite)}
            aria-label="Filter by earning platform"
            className="px-2.5 py-1.5 bg-[#060911] border border-[#192236] rounded-lg text-xs text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
          >
            <option value="ALL">All 6 Sites</option>
            {SITE_ORDER.map((site) => (
              <option key={site} value={site}>
                {TASK_SITES[site].name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#060911] border border-[#192236]">
            {(['ALL', 'RUNNING', 'UNLOCKED', 'LOCKED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-[#38BDF8]/20 text-[#38BDF8]'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {tab === 'ALL'
                  ? `All (${slots.length})`
                  : tab === 'RUNNING'
                    ? 'Auto On'
                    : tab === 'UNLOCKED'
                      ? 'Open'
                      : 'Locked'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Optional Telemetry Bar when showSystemHud is enabled */}
          {settings?.showSystemHud && systemStats && (
            <div className="hidden xl:flex items-center gap-2.5 px-2.5 py-1 rounded-lg bg-[#060911] border border-[#192236] font-mono text-[10.5px] tabular-nums">
              <span className="text-[#38BDF8]">RAM {systemStats.ramPercent}%</span>
              <span className="text-[#00F5B8]">CPU {systemStats.cpuPercent}%</span>
              <span className="text-[#F59E0B]">{systemStats.netKbps} KB/s</span>
            </div>
          )}

          {/* Grid Column Presets */}
          <div className="flex items-center gap-1 bg-[#060911] border border-[#192236] rounded-lg px-2 py-1 text-[11px]">
            <span className="text-[#64748B] mr-1">Grid:</span>
            {([4, 5, 8, 10, 'AUTO'] as GridPreset[]).map((preset) => (
              <button
                key={String(preset)}
                type="button"
                onClick={() => setGridPreset(preset)}
                className={`px-1.5 py-0.5 rounded font-mono transition-colors cursor-pointer ${
                  gridPreset === preset
                    ? 'bg-[#38BDF8] text-[#060911] font-bold'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {preset === 'AUTO' ? 'Auto' : `${preset}`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={selectedIds.length > 0 ? onClearSelection : onSelectAllUnlocked}
            className="px-2.5 py-1.5 rounded-lg bg-[#111828] border border-[#222D45] text-[11px] font-medium text-[#F8FAFC] hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
          >
            {selectedIds.length > 0 ? `Clear (${selectedIds.length})` : 'Select Open'}
          </button>

          {onSelectAll && slots.length > 0 && selectedIds.length < slots.length && (
            <button
              type="button"
              onClick={onSelectAll}
              className="px-2.5 py-1.5 rounded-lg bg-[#111828] border border-[#222D45] text-[11px] font-medium text-[#94A3B8] hover:text-white hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
            >
              Mark All ({slots.length})
            </button>
          )}

          {onDeleteSelected && selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmBulkDeleteOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#340E1A] border border-[#FF3B5C]/70 text-[11px] font-bold text-[#FF7A90] hover:bg-[#FF3B5C] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete ({selectedIds.length})
            </button>
          )}

          {onStartAll && (
            <button
              type="button"
              onClick={() => void onStartAll()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0A2E20] border border-[#10D97B]/60 text-[#5CF2A8] hover:brightness-110 text-[11px] font-bold cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" />
              Start All
            </button>
          )}
          {onStopAll && runningAutoCount > 0 && (
            <button
              type="button"
              onClick={() => void onStopAll()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#340E1A] border border-[#FF3B5C]/60 text-[#FF7A90] hover:brightness-110 text-[11px] font-bold cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop All
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCreateModal}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#38BDF8] hover:bg-[#00E5FF] text-[#060911] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Profile
          </button>

          {/* Top Grid ⋮ Overflow Menu */}
          <div className="relative" ref={gridMenuRef}>
            <button
              type="button"
              onClick={() => setGridMenuOpen((o) => !o)}
              title="Fleet & Tuning Options"
              className="p-1.5 rounded-lg bg-[#111828] border border-[#222D45] text-[#94A3B8] hover:text-white hover:border-[#38BDF8] cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {gridMenuOpen && (
              <div className="absolute right-0 top-9 z-50 w-[224px] rounded-xl bg-[#0B101C]/98 backdrop-blur-xl border border-[#222D45] shadow-[0_14px_38px_rgba(0,0,0,0.88)] text-[11px] text-[#F8FAFC] overflow-hidden">
                <div className="h-[1.5px] w-full bg-gradient-to-r from-[#00E5FF]/80 via-[#38BDF8]/60 to-[#10B981]/80" />
                <div className="px-2.5 py-1.5 text-[9.5px] font-mono uppercase tracking-wider text-[#64748B] border-b border-[#192236]">
                  Fleet &amp; Controls
                </div>
                <div className="py-1 divide-y divide-[#192236]/40">
                  <div className="py-0.5">
                    {onOpenProfiles && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenProfiles();
                          setGridMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-[5px] flex items-center gap-2 hover:bg-[#1A2338] text-left cursor-pointer"
                      >
                        <span className="w-5 h-5 rounded-md bg-[#F59E0B]/15 flex items-center justify-center shrink-0">
                          <Users className="w-3 h-3 text-[#F59E0B]" />
                        </span>
                        <span>Multi-Profile Hub</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onOpenCreateModal();
                        setGridMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-[5px] flex items-center gap-2 hover:bg-[#1A2338] text-left cursor-pointer"
                    >
                      <span className="w-5 h-5 rounded-md bg-[#38BDF8]/15 flex items-center justify-center shrink-0">
                        <Plus className="w-3 h-3 text-[#38BDF8]" />
                      </span>
                      <span>Create New Profile</span>
                    </button>
                    {onStartAllWindows && (
                      <button
                        type="button"
                        onClick={() => {
                          void onStartAllWindows();
                          setGridMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-[5px] flex items-center gap-2 hover:bg-[#1A2338] text-left cursor-pointer"
                      >
                        <span className="w-5 h-5 rounded-md bg-[#00F5B8]/15 flex items-center justify-center shrink-0">
                          <Power className="w-3 h-3 text-[#00F5B8]" />
                        </span>
                        <span>Start All Windows</span>
                      </button>
                    )}
                    {onStartAll && (
                      <button
                        type="button"
                        onClick={() => {
                          void onStartAll();
                          setGridMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-[5px] flex items-center gap-2 hover:bg-[#1A2338] text-left cursor-pointer"
                      >
                        <span className="w-5 h-5 rounded-md bg-[#10D97B]/15 flex items-center justify-center shrink-0">
                          <Zap className="w-3 h-3 text-[#10D97B]" />
                        </span>
                        <span>Start All Auto</span>
                      </button>
                    )}
                    {onStopAll && (
                      <button
                        type="button"
                        onClick={() => {
                          void onStopAll();
                          setGridMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-[5px] flex items-center gap-2 hover:bg-[#340E1A]/70 text-left cursor-pointer text-[#FF7A90]"
                      >
                        <span className="w-5 h-5 rounded-md bg-[#340E1A] flex items-center justify-center shrink-0">
                          <Square className="w-2.5 h-2.5 fill-current text-[#FF3B5C]" />
                        </span>
                        <span>Stop All Auto</span>
                      </button>
                    )}
                  </div>

                  <div className="py-0.5">
                    {onOpenSpeedMode && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenSpeedMode();
                          setGridMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-[5px] flex items-center justify-between hover:bg-[#1A2338] text-left cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-md bg-[#38BDF8]/15 flex items-center justify-center shrink-0">
                            <Gauge className="w-3 h-3 text-[#38BDF8]" />
                          </span>
                          <span>Speed Mode</span>
                        </span>
                        {settings && (
                          <span className="font-mono text-[9.5px] text-[#00E5FF]">
                            {settings.speedMode === 'FAST'
                              ? 'Fast'
                              : settings.speedMode === 'SLOW'
                                ? 'Slow'
                                : 'v13'}
                          </span>
                        )}
                      </button>
                    )}
                    {onOpenHumanMode && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenHumanMode();
                          setGridMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-[5px] flex items-center justify-between hover:bg-[#1A2338] text-left cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-md bg-[#F59E0B]/15 flex items-center justify-center shrink-0">
                            <Sparkles className="w-3 h-3 text-[#F59E0B]" />
                          </span>
                          <span>Human Mode</span>
                        </span>
                        {settings && (
                          <span
                            className={`px-1.5 py-[1px] rounded font-mono text-[9px] font-bold ${
                              settings.humanMode
                                ? 'bg-[#0A2E20] text-[#5CF2A8]'
                                : 'bg-[#060911] text-[#64748B]'
                            }`}
                          >
                            {settings.humanMode ? 'ON' : 'OFF'}
                          </span>
                        )}
                      </button>
                    )}
                    {onOpenFollowLimit && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenFollowLimit();
                          setGridMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-[5px] flex items-center justify-between hover:bg-[#1A2338] text-left cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-md bg-[#10B981]/15 flex items-center justify-center shrink-0">
                            <Shield className="w-3 h-3 text-[#10B981]" />
                          </span>
                          <span>Follow Limit</span>
                        </span>
                        {settings && (
                          <span
                            className={`px-1.5 py-[1px] rounded font-mono text-[9px] font-bold ${
                              settings.followLimitsEnabled
                                ? 'bg-[#271807] text-[#F59E0B]'
                                : 'bg-[#0A2E20] text-[#5CF2A8]'
                            }`}
                          >
                            {settings.followLimitsEnabled ? 'ON' : 'OFF'}
                          </span>
                        )}
                      </button>
                    )}
                    {onUpdateSettings && settings && (
                      <button
                        type="button"
                        onClick={() => {
                          void onUpdateSettings({ humanMode: !settings.humanMode });
                        }}
                        className="w-full px-2.5 py-[5px] flex items-center justify-between hover:bg-[#1A2338] text-left cursor-pointer text-[10.5px] text-[#94A3B8]"
                      >
                        <span>Quick Human Toggle</span>
                        <span className="font-mono text-[9.5px] text-[#00F5B8]">
                          {settings.humanMode ? 'Active' : 'Paused'}
                        </span>
                      </button>
                    )}
                    {onOpenStats && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenStats();
                          setGridMenuOpen(false);
                        }}
                        className="w-full px-2.5 py-[5px] flex items-center gap-2 hover:bg-[#1A2338] text-left cursor-pointer"
                      >
                        <span className="w-5 h-5 rounded-md bg-[#00F5B8]/15 flex items-center justify-center shrink-0">
                          <BarChart3 className="w-3 h-3 text-[#00F5B8]" />
                        </span>
                        <span>Tasks &amp; Stats</span>
                      </button>
                    )}
                  </div>

                  <div className="py-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenSettings();
                        setGridMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-[5px] flex items-center gap-2 hover:bg-[#1A2338] text-left cursor-pointer"
                    >
                      <span className="w-5 h-5 rounded-md bg-[#1A2338] flex items-center justify-center shrink-0">
                        <Settings className="w-3 h-3 text-[#94A3B8]" />
                      </span>
                      <span>Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenAbout();
                        setGridMenuOpen(false);
                      }}
                      className="w-full px-2.5 py-[5px] flex items-center gap-2 hover:bg-[#1A2338] text-left cursor-pointer"
                    >
                      <span className="w-5 h-5 rounded-md bg-[#38BDF8]/15 flex items-center justify-center shrink-0">
                        <Info className="w-3 h-3 text-[#38BDF8]" />
                      </span>
                      <span>About Developer</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* REAL GOOGLE CHROME 720x1600 MULTI-PROFILE LAUNCHER BAR */}
      <div className="rounded-xl bg-[#091124] border border-[#222D45] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              realChrome?.runningCount
                ? 'bg-[#00F5B8] shadow-[0_0_8px_#00F5B8]'
                : realChrome?.available
                  ? 'bg-[#38BDF8]'
                  : 'bg-[#F59E0B]'
            }`}
          />
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#F8FAFC] flex items-center gap-2 flex-wrap">
              <span>Real {realChrome?.browserBrand || 'Google Chrome'} · 720×1600 Mobile Windows</span>
              {realChrome?.runningCount ? (
                <span className="px-1.5 py-0.5 rounded bg-[#0A2E20] border border-[#10D97B]/50 text-[10px] font-mono text-[#00F5B8]">
                  {realChrome.runningCount} LIVE
                </span>
              ) : null}
            </div>
            <div className="text-[10.5px] text-[#94A3B8] truncate">
              {realChrome?.available
                ? `Detected ${realChrome.browserBrand} — isolated profile windows (360×800@2x = 720×1600) with CDP & auto cookie sync.`
                : 'Runs native Google Chrome windows on Windows 11 PC via Run-Real-Chrome-Mode.bat.'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={slots.length === 0}
            onClick={() => void onLaunchAllRealChrome()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#00F5B8] to-[#38BDF8] text-[#060911] text-[11px] font-extrabold hover:brightness-110 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {selectedIds.length > 0
              ? `Open Chrome (${selectedIds.length})`
              : 'Launch All Chrome'}
          </button>

          {(realChrome?.runningCount ?? 0) > 0 && (
            <>
              <button
                type="button"
                onClick={() => void onTileRealChrome()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#111828] border border-[#222D45] text-[11px] font-semibold text-[#F8FAFC] hover:border-[#38BDF8] cursor-pointer whitespace-nowrap"
              >
                <LayoutGrid className="w-3 h-3 text-[#38BDF8]" />
                Tile
              </button>
              <button
                type="button"
                onClick={() => void onCloseAllRealChrome()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#340E1A] border border-[#FF3B5C]/50 text-[11px] font-semibold text-[#FF7A90] hover:bg-[#FF3B5C]/25 cursor-pointer whitespace-nowrap"
              >
                <X className="w-3 h-3" />
                Close Chrome
              </button>
            </>
          )}
        </div>
      </div>

      {/* MODE A: EMPTY LAUNCHPAD STATE (0 profiles started or 0 profiles created) */}
      {isAllStoppedLaunchpad ? (
        <div className="rounded-2xl border border-[#222D45] bg-gradient-to-b from-[#050814] via-[#091124] to-[#060911] p-8 sm:p-10 text-center space-y-6 shadow-2xl">
          <div className="relative mx-auto w-20 h-20 rounded-3xl bg-[#0B101C] border border-[#00E5FF]/50 flex items-center justify-center shadow-[0_0_40px_rgba(0,229,255,0.22)]">
            <div className="absolute inset-0 rounded-3xl bg-gradient-to-br from-[#00E5FF]/20 to-[#10B981]/20 blur-md pointer-events-none" />
            <Rocket className="w-9 h-9 text-[#00E5FF] relative z-10" />
          </div>

          <div className="space-y-2 max-w-lg mx-auto">
            <h2 className="font-display text-xl font-extrabold text-[#F8FAFC] tracking-tight">
              24moneybd Multi-Profile Launchpad
            </h2>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              {slots.length === 0
                ? 'Launch an isolated Android/iOS mobile browser partition with its own cookies, proxy routing, device fingerprint, and 24/7 automation locks.'
                : `All ${slots.length} saved profile window${slots.length === 1 ? ' is' : 's are'} currently stopped to save RAM & CPU. Launch a profile below or start all windows.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (slots[0]) {
                  void onUpdateProfile(slots[0].config.browserId, { windowActive: true });
                } else {
                  onOpenCreateModal();
                }
              }}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#00E5FF] to-[#10B981] text-[#060911] text-xs font-extrabold shadow-[0_0_24px_rgba(0,229,255,0.28)] hover:brightness-110 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              {slots[0] ? `Launch Profile (P${slots[0].config.slotNumber})` : 'Launch Profile'}
            </button>

            <button
              type="button"
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#111828] hover:bg-[#1A2338] border border-[#222D45] text-[#F8FAFC] text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#38BDF8]" />
              Create New Profile
            </button>

            {slots.length > 1 && onStartAllWindows && (
              <button
                type="button"
                onClick={() => void onStartAllWindows()}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#0A2E20] border border-[#10D97B]/50 text-[#5CF2A8] text-xs font-bold cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                Start All {slots.length} Windows
              </button>
            )}

            {slots.length === 0 && onRestoreDefaults && (
              <button
                type="button"
                onClick={() => void onRestoreDefaults()}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#111828] hover:bg-[#1A2338] border border-[#222D45] text-[#00F5B8] text-xs font-bold cursor-pointer"
              >
                <LayoutGrid className="w-4 h-4" />
                Load 20 Default Profiles
              </button>
            )}
          </div>

          {/* Quick Cards of Saved Stopped Profiles */}
          {slots.length > 0 && (
            <div className="pt-4 border-t border-[#192236] max-w-4xl mx-auto">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#64748B] mb-3">
                Saved Stopped Profiles ({slots.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-left">
                {slots.map(({ config }) => {
                  const def = TASK_SITES[config.site];
                  return (
                    <div
                      key={config.browserId}
                      className="rounded-xl bg-[#0B101C] border border-[#222D45] hover:border-[#38BDF8]/60 p-3 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-[#111828] border border-[#222D45] font-mono text-[10px] font-bold text-[#38BDF8]">
                            P{config.slotNumber}
                          </span>
                          <span className="text-xs font-bold text-[#F8FAFC] truncate">
                            {config.name}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-[#94A3B8]">
                          <span className="truncate">{config.stealth.deviceModel}</span>
                          <span>·</span>
                          <span
                            className="font-semibold shrink-0"
                            style={{ color: def.accentColor }}
                          >
                            {def.shortName}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateProfile(config.browserId, { windowActive: true })
                        }
                        className="px-3 py-1.5 rounded-full bg-[#0A2E20] border border-[#10D97B]/60 text-[#5CF2A8] hover:bg-[#10D97B] hover:text-[#060911] font-mono text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        Start
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : filteredSlots.length === 0 ? (
        <div className="rounded-2xl border border-[#222D45] bg-[#0B101C] p-12 text-center space-y-3">
          <p className="text-sm font-medium text-[#94A3B8]">No browser profiles match your filter.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSiteFilter('ALL');
              setStatusFilter('ALL');
            }}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-[#38BDF8] text-[#060911] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        /* MODE B: MULTI-PROFILE SPLIT GRID (UnifiedProfilePane) */
        <div className={`grid ${GRID_CLASS_MAP[gridPreset]} gap-3`}>
          {filteredSlots.map((slot, slotIdx) => {
            const { config, runtime } = slot;
            const isLocked = config.automationLocked;
            const isSelected = selectedSet.has(config.browserId);
            const isBusy = busyId === config.browserId;
            const isMenuOpen = openMenuId === config.browserId;
            const isUrlOpen = urlBarId === config.browserId;
            const compact = gridPreset === 10 || gridPreset === 8;
            const totalTabs = config.tabs.length + (runtime.workerTab.isOpen ? 1 : 0);
            const focusPref = tabFocusMap[config.browserId] ?? 'AUTO';
            const showingWorkerTab =
              runtime.workerTab.isOpen && (focusPref === 'WORKER' || focusPref === 'AUTO');
            const proxyConnected = Boolean(
              config.proxyConfig?.enabled &&
                config.proxyConfig?.connected &&
                config.proxyConfig?.host?.trim() &&
                config.proxyConfig?.exitIp?.trim()
            );
            const domainUrl = (showingWorkerTab ? runtime.workerTab.url : runtime.primaryTabUrl)
              .replace(/^https?:\/\//, '')
              .replace(/\/$/, '');
            const liveCountdownSec =
              runtime.countdownSeconds > 0
                ? runtime.countdownSeconds
                : runtime.workerTab.videoTimerRemainingSec > 0
                  ? runtime.workerTab.videoTimerRemainingSec
                  : runtime.surfing?.remainingSec || 0;
            const showLiveStatusBar = config.windowActive && runtime.workerTab.isOpen;
            const isLiveWebShown =
              (liveWebMap[config.browserId] ?? true) &&
              config.windowActive &&
              suspendedBrowserId !== config.browserId &&
              slotIdx < mountWaveLimit;

            const cardBorderClass = isLocked
              ? 'neon-card-locked'
              : runtime.running
                ? 'neon-card-running'
                : isSelected
                  ? 'border-[#38BDF8] shadow-[0_0_18px_rgba(56,189,248,0.22)]'
                  : 'neon-card-idle';

            return (
              <div
                key={config.browserId}
                className={`relative rounded-[14px] border-[1.5px] bg-[#0B101C] flex flex-col overflow-visible transition-all ${cardBorderClass}`}
              >
                {/* 2-ROW SLIM SPLIT PANE HEADER */}
                <div className="profile-header-neon rounded-t-[13px] border-b border-[#192236] shrink-0">
                  {/* ROW 1: Profile Label + Actions */}
                  <div className="h-[28px] px-1.5 flex items-center justify-between gap-1">
                    {/* Left Zone: Mark + Clickable Expand Pill */}
                    <div className="flex items-center gap-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => onToggleSelect(config.browserId)}
                        title={isSelected ? 'Unmark profile' : 'Mark profile for bulk action'}
                        className={`w-[15px] h-[15px] rounded flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                          isSelected
                            ? 'bg-[#38BDF8] border-[#38BDF8] text-[#060911]'
                            : 'bg-[#060911] border-[#334155] text-transparent hover:border-[#38BDF8]'
                        }`}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenFullView(config.browserId)}
                        title={`Open Fullscreen Focus for P${config.slotNumber} (${config.name})`}
                        className="flex items-center gap-1 min-w-0 px-1 py-0.5 rounded hover:bg-[#1A2338] cursor-pointer"
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            runtime.running ? 'animate-pulse' : ''
                          }`}
                          style={{
                            backgroundColor: isLocked
                              ? '#FF3B5C'
                              : runtime.running
                                ? '#00F5B8'
                                : '#38BDF8',
                          }}
                        />
                        <span className="font-mono text-[10px] font-bold text-[#F8FAFC] truncate">
                          P{config.slotNumber}
                          {!compact && ` · ${config.name}`}
                        </span>
                        {totalTabs > 1 && (
                          <span className="px-1 rounded bg-[#1A2338] text-[8.5px] font-mono text-[#00E5FF] shrink-0">
                            {totalTabs}T
                          </span>
                        )}
                        {config.muted && (
                          <VolumeX className="w-2.5 h-2.5 text-[#F59E0B] shrink-0" />
                        )}
                        <span className="font-mono text-[9px] font-bold text-[#10B981] shrink-0">
                          ✓{config.sessionCompleted}
                        </span>
                      </button>
                    </div>

                    {/* Right Zone: Play/Stop + Zoom + Mute/Refresh + New Tab + [N] + Fullscreen + ⋮ */}
                    <div className="flex items-center gap-0.5 shrink-0">

                      {!runtime.running ? (
                        <button
                          type="button"
                          disabled={isBusy || isLocked || !config.windowActive}
                          onClick={() =>
                            runBusy(config.browserId, () => onStartBrowser(config.browserId))
                          }
                          title={isLocked ? 'Locked — unlock first' : 'Start Automation'}
                          className="w-[18px] h-[18px] rounded flex items-center justify-center bg-[#00F5B8]/15 border border-[#00F5B8]/40 text-[#00F5B8] hover:bg-[#00F5B8]/25 disabled:opacity-35 cursor-pointer shrink-0"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            runBusy(config.browserId, () => onStopBrowser(config.browserId))
                          }
                          title={`Stop Automation (${runtime.currentStep})`}
                          className="w-[18px] h-[18px] rounded flex items-center justify-center bg-[#FF3B5C]/20 border border-[#FF3B5C]/70 text-[#FF3B5C] hover:bg-[#FF3B5C]/30 cursor-pointer shrink-0"
                        >
                          <Square className="w-2.5 h-2.5 fill-current" />
                        </button>
                      )}

                      {!compact && (
                        <div className="flex items-center h-[18px] rounded bg-[#060911] border border-[#222D45] text-[9px] font-mono">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProfile(config.browserId, {
                                pageZoom: Math.max(50, config.pageZoom - 10),
                              })
                            }
                            title={`Zoom Out (${config.pageZoom}%)`}
                            className="px-1 h-full text-[#94A3B8] hover:text-white cursor-pointer"
                          >
                            −
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProfile(config.browserId, {
                                pageZoom: Math.min(200, config.pageZoom + 10),
                              })
                            }
                            title={`Zoom In (${config.pageZoom}%)`}
                            className="px-1 h-full text-[#94A3B8] hover:text-white border-l border-[#222D45] cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      )}

                      {!compact && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateProfile(config.browserId, { muted: !config.muted })
                            }
                            title={config.muted ? 'Unmute Audio' : 'Mute Audio'}
                            className={`w-[17px] h-[17px] rounded flex items-center justify-center cursor-pointer ${
                              config.muted
                                ? 'text-[#F59E0B]'
                                : 'text-[#94A3B8] hover:text-white'
                            }`}
                          >
                            {config.muted ? (
                              <VolumeX className="w-2.5 h-2.5" />
                            ) : (
                              <Volume2 className="w-2.5 h-2.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerCardNav(config.browserId, 'reload')}
                            title="Refresh Tab"
                            className="w-[17px] h-[17px] rounded flex items-center justify-center text-[#94A3B8] hover:text-white cursor-pointer"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => handleCardNewTab(slot)}
                        title="Open New Tab (+)"
                        className="w-[17px] h-[17px] rounded flex items-center justify-center text-[#94A3B8] hover:text-[#00E5FF] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setTabSwitcherId((curr) =>
                            curr === config.browserId ? null : config.browserId
                          )
                        }
                        title="Switch or Close Tabs"
                        className={`w-[17px] h-[17px] rounded border text-[8.5px] font-mono font-bold flex items-center justify-center cursor-pointer ${
                          tabSwitcherId === config.browserId
                            ? 'border-[#00E5FF] text-[#00E5FF] bg-[#091124]'
                            : 'border-[#64748B] text-[#E2E8F0] hover:border-[#38BDF8]'
                        }`}
                      >
                        {totalTabs}
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenFullView(config.browserId)}
                        title={`Fullscreen / Enlarge Screen (P${config.slotNumber})`}
                        className="w-[18px] h-[18px] rounded flex items-center justify-center bg-[#091124] border border-[#38BDF8]/55 text-[#00E5FF] hover:bg-[#38BDF8]/25 hover:text-white cursor-pointer shrink-0"
                      >
                        <Maximize2 className="w-2.5 h-2.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setOpenMenuId(isMenuOpen ? null : config.browserId)}
                        title="Profile Menu"
                        className="w-[18px] h-[18px] rounded flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A2338] cursor-pointer"
                      >
                        <MoreVertical className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* ROW 2: Slim 50/50 Split Bar — Left: URL/Search Bar | Right: Live Automation Status */}
                  <div className="h-[21px] px-1.5 pb-[3px] grid grid-cols-2 gap-1 items-center">
                    {/* Left Half: Compact Inline URL / Search Bar */}
                    {isUrlOpen ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSubmitInlineUrl(config.browserId);
                        }}
                        className="h-[17px] min-w-0 flex items-center gap-1 bg-[#060911] border border-[#38BDF8] rounded px-1.5"
                      >
                        <Search className="w-2.5 h-2.5 text-[#38BDF8] shrink-0" />
                        <input
                          type="text"
                          value={urlDraft}
                          onChange={(e) => setUrlDraft(e.target.value)}
                          onBlur={() => setUrlBarId(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setUrlBarId(null);
                          }}
                          autoFocus
                          placeholder="URL or search…"
                          className="w-full min-w-0 bg-transparent text-[8.5px] font-mono text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none"
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenInlineUrl(slot)}
                        title={
                          runtime.primaryTabUrl === 'about:newtab'
                            ? 'Click to search or enter URL'
                            : runtime.primaryTabUrl
                        }
                        className="h-[17px] min-w-0 px-1.5 rounded bg-[#060911]/90 border border-[#192236] hover:border-[#38BDF8]/70 flex items-center gap-1 text-[8.5px] font-mono cursor-text text-left"
                      >
                        <Search className="w-2.5 h-2.5 text-[#38BDF8]/80 shrink-0" />
                        <span className="text-[#94A3B8] truncate">
                          {runtime.primaryTabUrl === 'about:newtab' ? 'Search / URL…' : domainUrl}
                        </span>
                      </button>
                    )}

                    {/* Right Half: Live Automation Activity Status */}
                    <button
                      type="button"
                      onClick={() => onOpenHub(config.browserId)}
                      title={
                        runtime.running
                          ? `${runtime.currentStep || 'Running'}${liveCountdownSec > 0 ? ` · ${liveCountdownSec}s` : ''}`
                          : 'Click to open Automation Hub'
                      }
                      className={`h-[17px] min-w-0 px-1.5 rounded bg-[#060911]/90 border flex items-center justify-between gap-1 text-[8.5px] font-mono cursor-pointer text-left ${
                        isLocked
                          ? 'border-[#FF3B5C]/40'
                          : runtime.state === 'LOGIN_REQUIRED'
                            ? 'border-[#F59E0B]/50'
                            : runtime.running
                              ? 'border-[#00F5B8]/45'
                              : 'border-[#192236] hover:border-[#38BDF8]/60'
                      }`}
                    >
                      <span className="flex items-center gap-1 min-w-0">
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            !config.windowActive
                              ? 'bg-[#64748B]'
                              : isLocked
                                ? 'bg-[#FF3B5C]'
                                : runtime.state === 'LOGIN_REQUIRED'
                                  ? 'bg-[#F59E0B]'
                                  : runtime.running
                                    ? 'bg-[#00F5B8] animate-pulse'
                                    : 'bg-[#38BDF8]'
                          }`}
                        />
                        <span
                          className={`truncate ${
                            !config.windowActive
                              ? 'text-[#64748B]'
                              : isLocked
                                ? 'text-[#FF7A90]'
                                : runtime.state === 'LOGIN_REQUIRED'
                                  ? 'text-[#F59E0B]'
                                  : runtime.running
                                    ? 'text-[#00F5B8]'
                                    : 'text-[#94A3B8]'
                          }`}
                        >
                          {!config.windowActive
                            ? 'Stopped'
                            : isLocked
                              ? 'Locked · OFF'
                              : runtime.state === 'LOGIN_REQUIRED'
                                ? 'Login Needed'
                                : runtime.running
                                  ? runtime.currentStep || 'Running…'
                                  : `${TASK_SITES[config.site].shortName} · Ready`}
                        </span>
                      </span>
                      {runtime.running && liveCountdownSec > 0 && (
                        <span className="text-[#FBBF24] font-bold tabular-nums shrink-0">
                          {liveCountdownSec}s
                        </span>
                      )}
                    </button>
                  </div>
                </div>

                {/* CONDITIONAL CONNECTED PROXY MICRO-STRIP */}
                {proxyConnected && (
                  <button
                    type="button"
                    onClick={() => onOpenProxyModal(config.browserId)}
                    title="Click to manage profile proxy"
                    className="proxy-micro-strip h-[20px] px-2 border-b flex items-center justify-between gap-1 text-[9px] font-mono text-[#5CF2A8] cursor-pointer shrink-0"
                  >
                    <span className="flex items-center gap-1 truncate">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10D97B] shrink-0" />
                      <span>{config.proxyConfig.countryFlag}</span>
                      <span className="font-bold">{config.proxyConfig.countryCode}</span>
                      <span className="text-[#E2E8F0] truncate">
                        {config.proxyConfig.exitIp}:{config.proxyConfig.port || '1080'}
                      </span>
                    </span>
                    <span className="text-[#38BDF8] shrink-0">
                      {config.proxyConfig.protocol.toUpperCase()} · {config.proxyConfig.latencyMs}ms
                    </span>
                  </button>
                )}

                {/* CHROME-STYLE SLIM TAB BAR WHEN 2+ TABS OPEN */}
                {totalTabs > 1 && (
                  <div className="h-[20px] px-1 bg-[#060911] border-b border-[#192236] flex items-center gap-0.5 overflow-x-auto shrink-0">
                    {config.tabs.map((tab, idx) => {
                      const isTabActive = !showingWorkerTab && tab.active;
                      const shortTitle =
                        tab.url === 'about:newtab'
                          ? 'New Tab'
                          : (tab.title || tab.url.replace(/^https?:\/\/(www\.)?/, '') || `Tab ${idx + 1}`).slice(0, 14);
                      return (
                        <div
                          key={tab.id}
                          className={`h-[16px] flex items-center gap-0.5 px-1.5 rounded-t text-[8.5px] font-mono max-w-[92px] shrink-0 ${
                            isTabActive
                              ? 'bg-[#111828] text-[#F8FAFC] border-t border-x border-[#38BDF8]/60'
                              : 'bg-[#0B101C] text-[#94A3B8] hover:text-[#E2E8F0]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void handleCardSelectTab(slot, tab.id)}
                            title={tab.url}
                            className="truncate flex-1 text-left cursor-pointer"
                          >
                            {shortTitle}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleCardCloseTab(slot, tab.id);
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
                      <div
                        className={`h-[16px] flex items-center gap-0.5 px-1.5 rounded-t text-[8.5px] font-mono shrink-0 border-t border-x ${
                          showingWorkerTab
                            ? 'bg-[#2B220A] text-[#FBBF24] border-[#F59E0B]/70'
                            : 'bg-[#141109] text-[#B45309] border-[#78350F]/40'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setTabFocusMap((prev) => ({ ...prev, [config.browserId]: 'WORKER' }))
                          }
                          className="truncate max-w-[54px] cursor-pointer"
                        >
                          Popup
                        </button>
                        {!runtime.running && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTabFocusMap((prev) => ({ ...prev, [config.browserId]: 'TABS' }));
                              void onCloseWorkerTab(config.browserId);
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
                      onClick={() => void handleCardNewTab(slot)}
                      title="Open New Tab"
                      className="h-[16px] px-1 rounded text-[#94A3B8] hover:text-[#00E5FF] hover:bg-[#111828] shrink-0 cursor-pointer flex items-center"
                    >
                      <Plus className="w-2.5 h-2.5" />
                    </button>
                  </div>
                )}

                {/* LIVE MOBILE BROWSER VIEWPORT + IN-VIEWPORT OVERLAYS (OOPiF Keep-Alive Preserved) */}
                <div
                  className={`relative flex flex-col overflow-hidden ${
                    showLiveStatusBar ? '' : 'rounded-b-[13px]'
                  } ${
                    compact ? 'h-[280px]' : gridPreset === 5 ? 'h-[440px]' : 'h-[480px]'
                  }`}
                >
                  {tabSwitcherId === config.browserId && (
                    <MobileTabSwitcherOverlay
                      tabs={config.tabs}
                      workerTabOpen={runtime.workerTab.isOpen}
                      workerTabUrl={runtime.workerTab.url}
                      workerTabTitle={runtime.workerTab.title}
                      compact={true}
                      onSelectTab={(tabId) => void handleCardSelectTab(slot, tabId)}
                      onCloseTab={(tabId) => void handleCardCloseTab(slot, tabId)}
                      onNewTab={() => void handleCardNewTab(slot)}
                      onSelectWorkerTab={() =>
                        setTabFocusMap((prev) => ({ ...prev, [config.browserId]: 'WORKER' }))
                      }
                      onCloseWorkerTab={() => {
                        setTabFocusMap((prev) => ({ ...prev, [config.browserId]: 'TABS' }));
                        void onCloseWorkerTab(config.browserId);
                      }}
                      onCloseOverlay={() => setTabSwitcherId(null)}
                    />
                  )}

                  {isLiveWebShown ? (
                    <>
                      {/* In-Viewport Overlays: 38px Circular Ring, Floating Tab 2, Verification Banner, Captcha Pill */}
                      <ViewportOverlays
                        runtime={runtime}
                        site={config.site}
                        showingWorkerTab={showingWorkerTab}
                        fullscreen={false}
                        onResumeLogin={() =>
                          void onUpdateProfile(config.browserId, {
                            loggedInSites: { [config.site]: true },
                          })
                        }
                        onSwitchToTab1={() =>
                          setTabFocusMap((prev) => ({ ...prev, [config.browserId]: 'TABS' }))
                        }
                        onSwitchToTab2={() =>
                          setTabFocusMap((prev) => ({ ...prev, [config.browserId]: 'WORKER' }))
                        }
                        onCloseWorkerTab={() => {
                          setTabFocusMap((prev) => ({ ...prev, [config.browserId]: 'TABS' }));
                          void onCloseWorkerTab(config.browserId);
                        }}
                      />

                      {/* Keep EVERY open tab active & un-occluded at full 411dp geometry behind an opaque z-20 active layer */}
                      {config.tabs.map((tab) => {
                        const isTabVisible = !showingWorkerTab && tab.active;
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
                                profileLabel={`P${config.slotNumber}`}
                                partition={config.partition}
                                searchEngine={searchEngine}
                                bookmarks={config.bookmarks}
                                history={config.history}
                                compact={true}
                                onNavigateUrl={(nextUrl) => {
                                  void onUpdateProfile(config.browserId, {
                                    navigateUrl: nextUrl,
                                    navigateTabId: tab.id,
                                  });
                                  setTabFocusMap((prev) => ({
                                    ...prev,
                                    [config.browserId]: 'TABS',
                                  }));
                                  setLiveWebMap((prev) => ({
                                    ...prev,
                                    [config.browserId]: true,
                                  }));
                                }}
                                onAddBookmark={(bmUrl, bmTitle) => {
                                  const nextBookmarks = [
                                    {
                                      url: bmUrl,
                                      title: bmTitle,
                                      createdAt: new Date().toISOString(),
                                    },
                                    ...config.bookmarks.filter((b) => b.url !== bmUrl),
                                  ];
                                  void onUpdateProfile(config.browserId, {
                                    bookmarks: nextBookmarks,
                                  });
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
                                reloadNonce={
                                  isTabVisible ? (reloadNonceMap[config.browserId] ?? 0) : 0
                                }
                                navCommand={
                                  isTabVisible ? (navCmdMap[config.browserId] ?? null) : null
                                }
                                compact={true}
                                onNavigateInProfile={(id, nextUrl, srcTabKey) => {
                                  void onUpdateProfile(id, {
                                    navigateUrl: nextUrl,
                                    navigateTabId: srcTabKey ?? tab.id,
                                  });
                                }}
                                onPopupInProfile={(id, popupUrl, source) => {
                                  setTabFocusMap((prev) => ({ ...prev, [id]: 'AUTO' }));
                                  void onOpenWorkerTab(id, popupUrl, source);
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
                            showingWorkerTab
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
                            reloadNonce={
                              showingWorkerTab ? (reloadNonceMap[config.browserId] ?? 0) : 0
                            }
                            navCommand={
                              showingWorkerTab ? (navCmdMap[config.browserId] ?? null) : null
                            }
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
                    </>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => onOpenFullView(config.browserId)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') onOpenFullView(config.browserId);
                      }}
                      className="flex-1 flex flex-col cursor-pointer overflow-hidden"
                    >
                      <MiniViewportCanvas slot={slot} compact={compact} />
                    </div>
                  )}
                </div>

                {/* Live Automation Countdown & Tab Switcher Footer Strip */}
                {showLiveStatusBar && (
                  <div className="h-[24px] px-1.5 rounded-b-[13px] bg-[#050814] border-t border-[#192236] flex items-center justify-between gap-1.5 text-[9.5px] font-mono shrink-0">
                    <div className="flex items-center gap-1 min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          runtime.state === 'LOGIN_REQUIRED'
                            ? 'bg-[#FB7185]'
                            : runtime.running
                              ? 'bg-[#00F5B8] animate-pulse'
                              : 'bg-[#38BDF8]'
                        }`}
                      />
                      <span className="text-[#CBD5E1] truncate" title={runtime.currentStep}>
                        {runtime.currentStep || (runtime.running ? 'Running…' : 'Idle')}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {runtime.workerTab.isOpen && (
                        <button
                          type="button"
                          onClick={() =>
                            setTabFocusMap((prev) => ({
                              ...prev,
                              [config.browserId]: showingWorkerTab ? 'TABS' : 'WORKER',
                            }))
                          }
                          className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold border cursor-pointer ${
                            showingWorkerTab
                              ? 'bg-[#111828] border-[#38BDF8]/60 text-[#38BDF8]'
                              : 'bg-[#2B220A] border-[#F59E0B]/60 text-[#FBBF24]'
                          }`}
                        >
                          {showingWorkerTab ? 'Tab 1' : 'Tab 2'}
                        </button>
                      )}
                      {liveCountdownSec > 0 && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#F59E0B]/20 border border-[#F59E0B]/60 text-[#FBBF24] font-bold tabular-nums">
                          <Clock className="w-2.5 h-2.5" />
                          {liveCountdownSec}s
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Per-Card ⋮ Options Menu */}
                {isMenuOpen && (
                  <ProfileOptionsMenu
                    slot={slot}
                    isFullscreen={false}
                    settings={settings ?? undefined}
                    onClose={() => setOpenMenuId(null)}
                    onHome={() => {
                      void onUpdateProfile(config.browserId, { navigateUrl: 'about:newtab' });
                      setLiveWebMap((prev) => ({ ...prev, [config.browserId]: true }));
                    }}
                    onBack={() => triggerCardNav(config.browserId, 'back')}
                    onForward={() => triggerCardNav(config.browserId, 'forward')}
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
                      onFlashNotice(exists ? 'Bookmark removed' : 'Bookmarked page');
                    }}
                    onCopyLink={() => {
                      navigator.clipboard?.writeText(runtime.primaryTabUrl).catch(() => {});
                      onFlashNotice(`Copied ${runtime.primaryTabUrl}`);
                    }}
                    onRefresh={() => triggerCardNav(config.browserId, 'reload')}
                    onChangeZoom={(nextZoom) =>
                      void onUpdateProfile(config.browserId, { pageZoom: nextZoom })
                    }
                    onOpenUrlBar={() => handleOpenInlineUrl(slot)}
                    onLaunchRealChrome={() =>
                      void onLaunchRealChrome(config.browserId, runtime.primaryTabUrl)
                    }
                    isRealChromeRunning={Boolean(realChrome?.instances?.[config.browserId])}
                    onFocusRealChrome={() => void onFocusRealChrome(config.browserId)}
                    onCloseRealChrome={() => void onCloseRealChrome(config.browserId)}
                    onToggleLiveWeb={() =>
                      setLiveWebMap((prev) => ({
                        ...prev,
                        [config.browserId]: !(prev[config.browserId] ?? true),
                      }))
                    }
                    isLiveWeb={liveWebMap[config.browserId] ?? true}
                    onToggleSelect={() => onToggleSelect(config.browserId)}
                    isSelected={isSelected}
                    onOpenYouTube={() => {
                      void onUpdateProfile(config.browserId, { navigateUrl: 'https://m.youtube.com/' });
                      setLiveWebMap((prev) => ({ ...prev, [config.browserId]: true }));
                    }}
                    onToggleDesktopSite={() => {
                      void onUpdateProfile(config.browserId, { desktopSite: !config.desktopSite });
                      bumpReload(config.browserId);
                    }}
                    onToggleCountdownStop={() =>
                      void onUpdateProfile(config.browserId, {
                        countdownStop: !config.countdownStop,
                      })
                    }
                    onClearCache={async () => {
                      await onClearCache(config.browserId);
                      onFlashNotice(`Cleared site cache for P${config.slotNumber} (logins kept)`);
                    }}
                    onToggleFullscreen={() => onOpenFullView(config.browserId)}
                    onToggleMute={() =>
                      void onUpdateProfile(config.browserId, { muted: !config.muted })
                    }
                    onOpenAutomationHub={() => onOpenHub(config.browserId)}
                    onToggleMasterLock={() =>
                      void onToggleMasterLock(config.browserId, !config.automationLocked)
                    }
                    onOpenProxy={() => onOpenProxyModal(config.browserId)}
                    onEditMobileDetails={() => onEditProfile(config.browserId)}
                    onOpenTabsModal={() => onOpenTabsModal(config.browserId)}
                    onOpenLogins={onOpenLogins ? () => onOpenLogins(config.browserId) : undefined}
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
            );
          })}
        </div>
      )}

      {/* FLOATING BOTTOM GLASS ACTION DOCK (Profiles, Auto Hub, Proxy, Logins, Tasks/Stats, Settings) */}
      {slots.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 glass-dock border border-[#222D45] rounded-2xl px-3 py-1.5 shadow-2xl flex items-center gap-1.5 sm:gap-3">
          <button
            type="button"
            onClick={() => defaultDockHandler(() => onOpenProfiles?.() || onOpenCreateModal())}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-medium text-[#F59E0B] hover:bg-[#111828] cursor-pointer"
          >
            <Users className="w-4 h-4" />
            <span>Profiles</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const target =
                slots.find((s) => selectedSet.has(s.config.browserId)) || slots[0];
              if (target) onOpenHub(target.config.browserId);
            }}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-semibold text-[#00F5B8] hover:bg-[#111828] cursor-pointer"
          >
            <Bot className="w-4 h-4" />
            <span>Auto Hub</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const target =
                slots.find((s) => selectedSet.has(s.config.browserId)) || slots[0];
              if (target) onOpenProxyModal(target.config.browserId);
            }}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-medium text-[#38BDF8] hover:bg-[#111828] cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>Proxy</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const target =
                slots.find((s) => selectedSet.has(s.config.browserId)) || slots[0];
              if (target && onOpenLogins) onOpenLogins(target.config.browserId);
            }}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-medium text-[#00E5FF] hover:bg-[#111828] cursor-pointer"
          >
            <KeyRound className="w-4 h-4" />
            <span>Logins</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenStats?.()}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-medium text-[#10B981] hover:bg-[#111828] cursor-pointer"
          >
            <Activity className="w-4 h-4" />
            <span>Tasks/Stats</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-xl text-[10.5px] font-medium text-[#94A3B8] hover:text-white hover:bg-[#111828] cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>Settings</span>
          </button>
        </div>
      )}

      {confirmBulkDeleteOpen && onDeleteSelected && selectedIds.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/80 backdrop-blur-sm p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm Bulk Delete Profiles"
            className="w-full max-w-sm rounded-2xl bg-[#0B101C] border border-[#FF3B5C]/60 p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h3 className="font-display text-sm font-bold text-[#F8FAFC]">
                Delete {selectedIds.length} Marked Profile{selectedIds.length === 1 ? '' : 's'}?
              </h3>
              <p className="text-xs text-[#94A3B8]">
                This stops any active automation on the {selectedIds.length} marked profile
                {selectedIds.length === 1 ? '' : 's'} and permanently removes their saved configs.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBulkDeleteOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] bg-[#111828] border border-[#222D45] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targets = [...selectedIds];
                  setConfirmBulkDeleteOpen(false);
                  await onDeleteSelected(targets);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#FF3B5C] hover:bg-[#FB7185] text-white cursor-pointer"
              >
                Delete {selectedIds.length} Profile{selectedIds.length === 1 ? '' : 's'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
