import React, { useMemo, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Globe,
  LayoutGrid,
  Lock,
  LockOpen,
  MoreVertical,
  Play,
  Plus,
  Power,
  Search,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import { SITE_ORDER, TASK_SITES } from '../../shared/platforms.ts';
import type { BrowserSlotFull, RealChromeStatus, SearchEngine, TaskSite } from '../../shared/types.ts';
import {
  IsolatedBrowserFrame,
  resolveUrlOrSearch,
  type WebviewNavCommand,
} from './IsolatedBrowserFrame.tsx';
import { MobileNewTabPage, MobileTabSwitcherOverlay } from './MobileBrowserOverlay.tsx';
import { ProfileOptionsMenu } from './ProfileOptionsMenu.tsx';
import { isElectronDesktop } from '../lib/desktopBridge.ts';

interface BrowserGridViewProps {
  slots: BrowserSlotFull[];
  selectedIds: string[];
  searchEngine: SearchEngine;
  realChrome: RealChromeStatus | null;
  onLaunchRealChrome: (browserId: string, url?: string) => Promise<void>;
  onCloseRealChrome: (browserId: string) => Promise<void>;
  onFocusRealChrome: (browserId: string) => Promise<void>;
  onLaunchAllRealChrome: () => Promise<void>;
  onTileRealChrome: () => Promise<void>;
  onCloseAllRealChrome: () => Promise<void>;
  onToggleSelect: (browserId: string) => void;
  onSelectAllUnlocked: () => void;
  onClearSelection: () => void;
  onOpenHub: (browserId: string) => void;
  onOpenFullView: (browserId: string) => void;
  onOpenCreateModal: () => void;
  onEditProfile: (browserId: string) => void;
  onOpenProxyModal: (browserId: string) => void;
  onOpenTabsModal: (browserId: string) => void;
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
  onClearCache: (browserId: string) => Promise<void>;
  onFlashNotice: (msg: string) => void;
}

type GridPreset = 'AUTO' | 4 | 5 | 10;

const GRID_CLASS_MAP: Record<GridPreset, string> = {
  AUTO: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-5',
  4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5',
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
      <div className="flex-1 flex flex-col items-center justify-center bg-[#070A11] p-4 text-center gap-2">
        <Power className="w-6 h-6 text-[#64748B]" />
        <div className="text-[11px] font-semibold text-[#94A3B8]">Profile Window Stopped</div>
        <div className="text-[10px] text-[#64748B]">RAM &amp; CPU freed</div>
      </div>
    );
  }

  // Live 5-Tech Shape Captcha Solver Preview inside PR Social Surfing
  if (runtime.captcha?.active) {
    const cap = runtime.captcha;
    return (
      <div className="flex-1 flex flex-col justify-between bg-[#0C111C] p-2.5 text-[10px]">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[#00E5FF] font-mono text-[9px]">
            <span>5-TECH SHAPE SOLVER</span>
            <span className="tabular-nums">
              {cap.consensusVotes}/{cap.totalVoters} · {cap.matchPercent}%
            </span>
          </div>
          <div className="rounded-lg bg-[#131B2B] border border-[#283754] p-2 space-y-1.5">
            <div className="text-[10px] font-semibold text-[#F8FAFC] truncate">
              {cap.promptText}
            </div>
            <div className="relative h-20 rounded bg-[#070A11] border border-[#1D2940] flex items-center justify-center">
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

  // Live Tab 2 Worker Preview
  if (runtime.workerTab.isOpen) {
    return (
      <div className="flex-1 flex flex-col justify-between bg-gradient-to-b from-[#0C182C] to-[#070A11] p-2.5 text-[10px]">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between font-mono text-[9px] text-[#38BDF8]">
            <span>TAB 2 WORKER</span>
            <span>{runtime.workerTab.interceptSource}</span>
          </div>
          <div className="rounded-lg bg-[#131B2B] border border-[#38BDF8]/40 p-2 space-y-1.5">
            <div className="font-semibold text-[#F8FAFC] truncate text-[10px]">
              {runtime.workerTab.title}
            </div>
            {runtime.workerTab.videoTimerTotalSec > 0 ? (
              <div className="space-y-1">
                <div className="h-14 rounded bg-[#070A11] border border-[#1D2940] flex items-center justify-center relative">
                  <Play className="w-5 h-5 text-[#FB7185] fill-[#FB7185]/40" />
                  <span className="absolute bottom-1 right-1.5 font-mono text-[9px] text-[#F59E0B] tabular-nums">
                    {runtime.workerTab.videoTimerRemainingSec}s
                  </span>
                </div>
                <div className="h-1 rounded-full bg-[#1D2940] overflow-hidden">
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

  // Primary Platform Mobile Screen (PR Social styled like the crisp reference cards, plus all 6 sites)
  const earnings = (0.11 + config.sessionCompleted * 0.0024).toFixed(2);
  return (
    <div
      className="flex-1 flex flex-col justify-between bg-[#0C111C] px-2 pt-2 pb-1.5 overflow-hidden relative"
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

        {/* Task List */}
        <div className="space-y-1">
          {siteDef.tasks.slice(0, compact ? 3 : 4).map((t) => {
            const locked = config.lockedTaskKeys.includes(t.key);
            const active = runtime.running && runtime.activeTaskKey === t.key;
            return (
              <div
                key={t.key}
                className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-md border ${
                  active
                    ? 'bg-[#0C223B] border-[#00E5FF]/60'
                    : locked
                      ? 'bg-[#340E1A]/40 border-[#FF3B5C]/35 opacity-60'
                      : 'bg-[#131B2B] border-[#1D2940]'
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

      {/* Floating Countdown / Login Warning Chip */}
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
        <div className="pt-1 border-t border-[#1D2940] flex items-center justify-between text-[9px] font-mono text-[#64748B]">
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
  searchEngine,
  realChrome,
  onLaunchRealChrome,
  onCloseRealChrome,
  onFocusRealChrome,
  onLaunchAllRealChrome,
  onTileRealChrome,
  onCloseAllRealChrome,
  onToggleSelect,
  onSelectAllUnlocked,
  onClearSelection,
  onOpenHub,
  onOpenFullView,
  onOpenCreateModal,
  onEditProfile,
  onOpenProxyModal,
  onOpenTabsModal,
  onOpenSettings,
  onOpenAbout,
  onToggleMasterLock,
  onStartBrowser,
  onStopBrowser,
  onUpdateProfile,
  onNavigateHistory,
  onOpenWorkerTab,
  onClearCache,
  onFlashNotice,
}) => {
  const [search, setSearch] = useState('');
  const [siteFilter, setSiteFilter] = useState<'ALL' | TaskSite>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'RUNNING' | 'UNLOCKED' | 'LOCKED'>('ALL');
  const [gridPreset, setGridPreset] = useState<GridPreset>(5);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [urlBarId, setUrlBarId] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  // Every profile card defaults to LIVE Mobile Chrome Browser (true) unless toggled to Engine view
  const [liveWebMap, setLiveWebMap] = useState<Record<string, boolean>>({});
  const [tabSwitcherId, setTabSwitcherId] = useState<string | null>(null);
  const [reloadNonceMap, setReloadNonceMap] = useState<Record<string, number>>({});
  const [navCmdMap, setNavCmdMap] = useState<Record<string, WebviewNavCommand>>({});
  const electronMode = isElectronDesktop();

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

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
    setLiveWebMap((prev) => ({ ...prev, [slot.config.browserId]: true }));
    setTabSwitcherId(null);
  };

  const handleCardSelectTab = async (slot: BrowserSlotFull, tabId: string) => {
    const nextTabs = slot.config.tabs.map((t) => ({ ...t, active: t.id === tabId }));
    await onUpdateProfile(slot.config.browserId, { tabs: nextTabs });
    setLiveWebMap((prev) => ({ ...prev, [slot.config.browserId]: true }));
  };

  const handleCardCloseTab = async (slot: BrowserSlotFull, tabId: string) => {
    const remaining = slot.config.tabs.filter((t) => t.id !== tabId);
    if (remaining.length === 0) {
      await onUpdateProfile(slot.config.browserId, {
        tabs: [{ id: `tab-${Date.now()}`, url: 'about:newtab', title: 'New Tab', active: true }],
      });
      return;
    }
    const hasActive = remaining.some((t) => t.active);
    const nextTabs = hasActive
      ? remaining
      : remaining.map((t, i) => ({ ...t, active: i === remaining.length - 1 }));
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

  return (
    <div className="space-y-3">
      {/* Split Grid Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#0C111C] border border-[#1D2940] rounded-xl px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search P1, site, device…"
              className="w-full pl-8 pr-2.5 py-1.5 bg-[#070A11] border border-[#1D2940] rounded-lg text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#38BDF8]"
            />
          </div>

          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value as 'ALL' | TaskSite)}
            aria-label="Filter by earning platform"
            className="px-2.5 py-1.5 bg-[#070A11] border border-[#1D2940] rounded-lg text-xs text-[#F8FAFC] focus:outline-none focus:border-[#38BDF8] cursor-pointer"
          >
            <option value="ALL">All 6 Sites</option>
            {SITE_ORDER.map((site) => (
              <option key={site} value={site}>
                {TASK_SITES[site].name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#070A11] border border-[#1D2940]">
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
                      ? 'Unlocked'
                      : 'Locked'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Configurable 4/Row, 5/Row, 10/Row, or Auto Grid */}
          <div className="flex items-center gap-1 bg-[#070A11] border border-[#1D2940] rounded-lg px-2 py-1 text-[11px]">
            <span className="text-[#64748B] mr-1">Grid:</span>
            {([4, 5, 10, 'AUTO'] as GridPreset[]).map((preset) => (
              <button
                key={String(preset)}
                type="button"
                onClick={() => setGridPreset(preset)}
                className={`px-1.5 py-0.5 rounded font-mono transition-colors cursor-pointer ${
                  gridPreset === preset
                    ? 'bg-[#38BDF8] text-[#070A11] font-bold'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {preset === 'AUTO' ? 'Auto' : `${preset}/Row`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={selectedIds.length > 0 ? onClearSelection : onSelectAllUnlocked}
            className="px-2.5 py-1.5 rounded-lg bg-[#131B2B] border border-[#283754] text-[11px] font-medium text-[#F8FAFC] hover:border-[#38BDF8] transition-colors cursor-pointer whitespace-nowrap"
          >
            {selectedIds.length > 0 ? `Clear (${selectedIds.length})` : 'Select Unlocked'}
          </button>

          <button
            type="button"
            onClick={onOpenCreateModal}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#38BDF8] hover:bg-[#00E5FF] text-[#070A11] text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Profile
          </button>
        </div>
      </div>

      {/* REAL GOOGLE CHROME 720x1600 MULTI-PROFILE LAUNCHER BAR */}
      <div className="rounded-xl bg-[#0A1322] border border-[#1D3557] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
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
                ? `Detected ${realChrome.browserBrand} — each profile opens its own isolated Chrome window (360×800@2x = 720×1600) with real logins & CDP automation.`
                : 'Runs native Google Chrome windows on Windows 11 PC via Run-Real-Chrome-Mode.bat (no Electron required).'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={slots.length === 0}
            onClick={() => void onLaunchAllRealChrome()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#00F5B8] to-[#38BDF8] text-[#070A11] text-[11px] font-extrabold hover:brightness-110 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            {selectedIds.length > 0
              ? `Open Chrome (${selectedIds.length})`
              : 'Launch All Chrome (720×1600)'}
          </button>

          {(realChrome?.runningCount ?? 0) > 0 && (
            <>
              <button
                type="button"
                onClick={() => void onTileRealChrome()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#131B2B] border border-[#283754] text-[11px] font-semibold text-[#F8FAFC] hover:border-[#38BDF8] cursor-pointer whitespace-nowrap"
                title="Arrange all open 720x1600 Chrome windows side-by-side"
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

      {/* MULTI-BROWSER SPLIT GRID */}
      {slots.length === 0 ? (
        <div className="rounded-2xl border border-[#283754] bg-gradient-to-b from-[#0C182C] to-[#070A11] p-10 text-center space-y-4 max-w-2xl mx-auto my-6">
          <div className="w-12 h-12 rounded-2xl bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8] flex items-center justify-center mx-auto">
            <Globe className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-[#F8FAFC]">
              Create Your Isolated Mobile Chrome Browsers
            </h2>
            <p className="text-xs text-[#94A3B8] max-w-md mx-auto leading-relaxed">
              No profiles are pre-created. Create as many independent 720×1600 Android Chrome
              profiles as your PC RAM &amp; CPU can run — each with isolated cookies, proxy, tabs,
              and automation locks.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#00E5FF] text-[#070A11] text-xs font-bold shadow-lg shadow-[#38BDF8]/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Mobile Profile
            </button>
          </div>
        </div>
      ) : filteredSlots.length === 0 ? (
        <div className="rounded-xl border border-[#1D2940] bg-[#0C111C] p-12 text-center space-y-3">
          <p className="text-sm font-medium text-[#94A3B8]">No browser profiles match your filter.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSiteFilter('ALL');
              setStatusFilter('ALL');
            }}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-[#38BDF8] text-[#070A11] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className={`grid ${GRID_CLASS_MAP[gridPreset]} gap-3`}>
          {filteredSlots.map((slot) => {
            const { config, runtime } = slot;
            const isLocked = config.automationLocked;
            const isSelected = selectedSet.has(config.browserId);
            const isBusy = busyId === config.browserId;
            const isMenuOpen = openMenuId === config.browserId;
            const isUrlOpen = urlBarId === config.browserId;
            const compact = gridPreset === 10;
            const totalTabs = config.tabs.length + (runtime.workerTab.isOpen ? 1 : 0);
            const proxyConnected = config.proxyConfig?.connected && config.proxyConfig?.exitIp;
            const domainUrl = runtime.primaryTabUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

            return (
              <div
                key={config.browserId}
                className={`relative rounded-xl border flex flex-col overflow-visible transition-all ${
                  isLocked
                    ? 'border-[#FF3B5C]/55 bg-[#0C111C]'
                    : runtime.running
                      ? 'border-[#00F5B8]/45 bg-[#0C111C]'
                      : isSelected
                        ? 'border-[#38BDF8] bg-[#0C111C]'
                        : 'border-[#1D2940] bg-[#0C111C] hover:border-[#283754]'
                }`}
              >
                {/* ULTRA-SLIM SINGLE-ROW BROWSER HEADER (~5% of card height = 26px) */}
                <div className="profile-header-neon rounded-t-xl h-[26px] px-1 border-b border-[#1D2940] flex items-center gap-1 shrink-0">
                  {/* 1. Red/Green Master Lock */}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      runBusy(config.browserId, () =>
                        onToggleMasterLock(config.browserId, !isLocked)
                      )
                    }
                    title={
                      isLocked
                        ? 'Locked (Red) — Click to Unlock'
                        : 'Unlocked (Green) — Click to Lock'
                    }
                    className={`w-[18px] h-[18px] rounded flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                      isLocked
                        ? 'bg-[#340E1A] border-[#FF3B5C]/70 text-[#FF3B5C]'
                        : 'bg-[#0A2E20] border-[#10D97B]/60 text-[#10D97B]'
                    }`}
                  >
                    {isLocked ? (
                      <Lock className="w-2.5 h-2.5" />
                    ) : (
                      <LockOpen className="w-2.5 h-2.5" />
                    )}
                  </button>

                  {/* 2. Play / Stop Automation */}
                  {!runtime.running ? (
                    <button
                      type="button"
                      disabled={isBusy || isLocked || !config.windowActive}
                      onClick={() =>
                        runBusy(config.browserId, () => onStartBrowser(config.browserId))
                      }
                      title={isLocked ? 'Locked — unlock first' : 'Start Automation'}
                      className="w-[18px] h-[18px] rounded flex items-center justify-center bg-[#00F5B8]/15 border border-[#00F5B8]/40 text-[#00F5B8] hover:bg-[#00F5B8]/25 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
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
                      className="w-[18px] h-[18px] rounded flex items-center justify-center bg-[#FF3B5C]/20 border border-[#FF3B5C]/60 text-[#FF3B5C] hover:bg-[#FF3B5C]/30 cursor-pointer shrink-0"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                    </button>
                  )}

                  {/* 3. SINGLE Inline Editable URL / Search Bar */}
                  {isUrlOpen ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSubmitInlineUrl(config.browserId);
                      }}
                      className="flex-1 min-w-0 h-[20px] flex items-center bg-[#070A11] border border-[#38BDF8] rounded-full px-1.5"
                    >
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
                        className="w-full bg-transparent text-[9.5px] font-mono text-[#F8FAFC] focus:outline-none"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenInlineUrl(slot)}
                      title={
                        proxyConnected
                          ? `P${config.slotNumber} · Proxy ${config.proxyConfig.countryCode} (${config.proxyConfig.exitIp}) — Click to enter URL or search`
                          : `P${config.slotNumber} — Click to enter URL or search`
                      }
                      className="flex-1 min-w-0 h-[20px] flex items-center gap-1 px-1.5 rounded-full bg-[#07101E] border border-[#1E3A5F] hover:border-[#38BDF8] text-left cursor-pointer"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: isLocked
                            ? '#FF3B5C'
                            : runtime.running || proxyConnected
                              ? '#00F5B8'
                              : config.accentColor,
                        }}
                      />
                      <span className="text-[8.5px] font-mono font-bold text-[#38BDF8] shrink-0">
                        P{config.slotNumber}
                      </span>
                      <span className="text-[9.5px] font-mono text-[#CBD5E1] truncate">
                        {runtime.primaryTabUrl === 'about:newtab'
                          ? 'Search or URL…'
                          : domainUrl}
                      </span>
                    </button>
                  )}

                  {/* 4. Compact Zoom Out / Zoom In (411dp) */}
                  {!compact && (
                    <div
                      className="flex items-center h-[18px] rounded bg-[#07101E] border border-[#1E3554] text-[9.5px] font-mono shrink-0"
                      title={`Zoom ${config.pageZoom}% (411dp)`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProfile(config.browserId, {
                            pageZoom: Math.max(50, config.pageZoom - 10),
                          })
                        }
                        title={`Zoom Out (${config.pageZoom}%)`}
                        className="px-1 h-full text-[#94A3B8] hover:text-white leading-none cursor-pointer"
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
                        className="px-1 h-full text-[#94A3B8] hover:text-white leading-none border-l border-[#1E3554] cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  )}

                  {/* 5. Chrome-style + New Tab button & Tab Counter Box [N] */}
                  {!compact && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleCardNewTab(slot)}
                        title="Open New Tab (Chrome +)"
                        className="w-[17px] h-[17px] rounded flex items-center justify-center text-[#94A3B8] hover:text-[#00E5FF] hover:bg-[#1A253A] shrink-0 cursor-pointer"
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
                        className={`w-[17px] h-[17px] rounded border text-[8.5px] font-mono font-bold flex items-center justify-center shrink-0 cursor-pointer ${
                          tabSwitcherId === config.browserId
                            ? 'border-[#00E5FF] text-[#00E5FF] bg-[#0C223B]'
                            : 'border-[#64748B] text-[#E2E8F0] hover:border-[#38BDF8] hover:text-[#38BDF8]'
                        }`}
                      >
                        {totalTabs}
                      </button>
                    </>
                  )}

                  {/* 6. 3-Dot Menu (All Secondary Options) */}
                  <button
                    type="button"
                    onClick={() => setOpenMenuId(isMenuOpen ? null : config.browserId)}
                    title="More Options"
                    className="w-[18px] h-[18px] rounded flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1A253A] shrink-0 cursor-pointer"
                  >
                    <MoreVertical className="w-3 h-3" />
                  </button>
                </div>

                {/* Chrome-Style Slim Tab Bar (Shown automatically when 2+ tabs are open, with × close & + new tab) */}
                {!compact && totalTabs > 1 && (
                  <div className="h-[20px] px-1 bg-[#070B14] border-b border-[#1D2940] flex items-center gap-0.5 overflow-x-auto shrink-0">
                    {config.tabs.map((tab, idx) => {
                      const isTabActive = !runtime.workerTab.isOpen && tab.active;
                      const shortTitle =
                        tab.url === 'about:newtab'
                          ? 'New Tab'
                          : (tab.title || tab.url.replace(/^https?:\/\/(www\.)?/, '') || `Tab ${idx + 1}`).slice(0, 14);
                      return (
                        <div
                          key={tab.id}
                          className={`h-[16px] flex items-center gap-0.5 px-1.5 rounded-t text-[8.5px] font-mono max-w-[92px] shrink-0 ${
                            isTabActive
                              ? 'bg-[#132036] text-[#F8FAFC] border-t border-x border-[#38BDF8]/60'
                              : 'bg-[#0B1220] text-[#94A3B8] hover:text-[#E2E8F0]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleCardSelectTab(slot, tab.id)}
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
                      <div className="h-[16px] flex items-center gap-0.5 px-1.5 rounded-t text-[8.5px] font-mono bg-[#1E1B10] text-[#F59E0B] border-t border-x border-[#F59E0B]/60 shrink-0">
                        <span className="truncate max-w-[60px]">Popup</span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCardNewTab(slot)}
                      title="Open New Tab"
                      className="h-[16px] px-1 rounded text-[#94A3B8] hover:text-[#00E5FF] hover:bg-[#132036] shrink-0 cursor-pointer flex items-center"
                    >
                      <Plus className="w-2.5 h-2.5" />
                    </button>
                  </div>
                )}

                {/* Live Mobile Browser Viewport (~95% of card height, ALL open tabs kept alive in background) */}
                <div
                  className={`relative flex flex-col rounded-b-xl overflow-hidden ${
                    compact ? 'h-[280px]' : gridPreset === 5 ? 'h-[460px]' : 'h-[500px]'
                  }`}
                >
                  {tabSwitcherId === config.browserId && (
                    <MobileTabSwitcherOverlay
                      tabs={config.tabs}
                      workerTabOpen={runtime.workerTab.isOpen}
                      workerTabUrl={runtime.workerTab.url}
                      workerTabTitle={runtime.workerTab.title}
                      compact={true}
                      onSelectTab={(tabId) => handleCardSelectTab(slot, tabId)}
                      onCloseTab={(tabId) => handleCardCloseTab(slot, tabId)}
                      onNewTab={() => handleCardNewTab(slot)}
                      onCloseOverlay={() => setTabSwitcherId(null)}
                    />
                  )}

                  {(liveWebMap[config.browserId] ?? true) && config.windowActive ? (
                    <>
                      {/* Keep EVERY open tab in this profile mounted so background tabs never reload or stop */}
                      {config.tabs.map((tab) => {
                        const isTabVisible = !runtime.workerTab.isOpen && tab.active;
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
                                profileLabel={`P${config.slotNumber}`}
                                partition={config.partition}
                                searchEngine={searchEngine}
                                bookmarks={config.bookmarks}
                                history={config.history}
                                compact={true}
                                onNavigateUrl={(nextUrl) => {
                                  onUpdateProfile(config.browserId, { navigateUrl: nextUrl });
                                  setLiveWebMap((prev) => ({ ...prev, [config.browserId]: true }));
                                }}
                                onAddBookmark={(bmUrl, bmTitle) => {
                                  const nextBookmarks = [
                                    { url: bmUrl, title: bmTitle, createdAt: new Date().toISOString() },
                                    ...config.bookmarks.filter((b) => b.url !== bmUrl),
                                  ];
                                  onUpdateProfile(config.browserId, { bookmarks: nextBookmarks });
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
                                reloadNonce={isTabVisible ? (reloadNonceMap[config.browserId] ?? 0) : 0}
                                navCommand={isTabVisible ? (navCmdMap[config.browserId] ?? null) : null}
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
                            )}
                          </div>
                        );
                      })}

                      {runtime.workerTab.isOpen && (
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
                            reloadNonce={reloadNonceMap[config.browserId] ?? 0}
                            navCommand={navCmdMap[config.browserId] ?? null}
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

                {/* 3-Dot Dropdown Menu (Home, Back/Fwd/Refresh, Zoom, Real Chrome, Auto, Proxy, etc.) */}
                {isMenuOpen && (
                  <ProfileOptionsMenu
                    slot={slot}
                    isFullscreen={false}
                    onClose={() => setOpenMenuId(null)}
                    onHome={() => {
                      onUpdateProfile(config.browserId, { navigateUrl: 'about:newtab' });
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
                      onUpdateProfile(config.browserId, { bookmarks: nextBookmarks });
                      onFlashNotice(exists ? 'Bookmark removed' : 'Bookmarked page');
                    }}
                    onCopyLink={() => {
                      navigator.clipboard?.writeText(runtime.primaryTabUrl).catch(() => {});
                      onFlashNotice(`Copied ${runtime.primaryTabUrl}`);
                    }}
                    onRefresh={() => triggerCardNav(config.browserId, 'reload')}
                    onChangeZoom={(nextZoom) =>
                      onUpdateProfile(config.browserId, { pageZoom: nextZoom })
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
                      onUpdateProfile(config.browserId, { navigateUrl: 'https://m.youtube.com/' });
                      setLiveWebMap((prev) => ({ ...prev, [config.browserId]: true }));
                    }}
                    onToggleDesktopSite={() => {
                      onUpdateProfile(config.browserId, { desktopSite: !config.desktopSite });
                      bumpReload(config.browserId);
                    }}
                    onToggleCountdownStop={() =>
                      onUpdateProfile(config.browserId, { countdownStop: !config.countdownStop })
                    }
                    onClearCache={async () => {
                      await onClearCache(config.browserId);
                      onFlashNotice(`Cleared site cache for P${config.slotNumber} (logins kept)`);
                    }}
                    onToggleFullscreen={() => onOpenFullView(config.browserId)}
                    onToggleMute={() =>
                      onUpdateProfile(config.browserId, { muted: !config.muted })
                    }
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
            );
          })}
        </div>
      )}
    </div>
  );
};
