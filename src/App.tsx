import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Globe,
  LayoutDashboard,
  LayoutGrid,
  Play,
  Plus,
  RotateCw,
  ScrollText,
  Settings,
  Smartphone,
  Square,
  Users,
} from 'lucide-react';
import type {
  AutomationLogEntry,
  BrowserRuntimeSnapshot,
  BrowserSlotFull,
  DashboardSummary,
  DeviceStealthProfile,
  GlobalSettings,
  ProfileAutomationConfig,
  RealChromeStatus,
  SystemStats,
  TaskSite,
} from '../shared/types.ts';
import { api } from './lib/api.ts';
import {
  clearElectronPartitionCache,
  isElectronDesktop,
  syncPartitionToElectron,
  syncSurfingToElectron,
} from './lib/desktopBridge.ts';
import { SOCIAL_LOGINS_CATALOG } from '../shared/platforms.ts';
import { AutomationControlsHub } from './components/AutomationControlsHub.tsx';
import {
  FollowLimitSetDialog,
  HumanModeDialog,
  TasksAndStatsSheet,
  TaskSpeedModeDialog,
} from './components/AutomationDialogs.tsx';
import { BrowserGridView } from './components/BrowserGridView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import {
  AutomationFleetView,
  ProxyManagerView,
  UserAgentManagerView,
} from './components/FleetToolViews.tsx';
import { FullBrowserView } from './components/FullBrowserView.tsx';
import { LogsMonitorView } from './components/LogsMonitorView.tsx';
import {
  AboutDeveloperModal,
  ProfileEditorModal,
  ProxyManagerModal,
  SocialLoginsModal,
  TabsBookmarksModal,
} from './components/ProfileModals.tsx';
import { ProfilesManagerView } from './components/ProfilesManagerView.tsx';
import { SettingsView } from './components/SettingsView.tsx';

type NavView =
  | 'DASHBOARD'
  | 'BROWSERS'
  | 'PROFILES'
  | 'AUTOMATION'
  | 'PROXY'
  | 'USER_AGENT'
  | 'SETTINGS'
  | 'LOGS'
  | 'FULL_BROWSER';

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('BROWSERS');
  const [slots, setSlots] = useState<BrowserSlotFull[]>([]);
  const [settings, setSettings] = useState<GlobalSettings | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null);
  const [realChrome, setRealChrome] = useState<RealChromeStatus | null>(null);
  const [logs, setLogs] = useState<AutomationLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hubBrowserId, setHubBrowserId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editProfileId, setEditProfileId] = useState<string | null>(null);
  const [proxyModalId, setProxyModalId] = useState<string | null>(null);
  const [loginsModalId, setLoginsModalId] = useState<string | null>(null);
  const [tabsModalId, setTabsModalId] = useState<string | null>(null);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [speedModeOpen, setSpeedModeOpen] = useState(false);
  const [humanModeOpen, setHumanModeOpen] = useState(false);
  const [followLimitOpen, setFollowLimitOpen] = useState(false);
  const [tasksStatsOpen, setTasksStatsOpen] = useState(false);

  const [fullViewBrowserId, setFullViewBrowserId] = useState<string>('browser-01');
  const [streamPaused, setStreamPaused] = useState(false);
  const [fleetBusy, setFleetBusy] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const PROFILE_SNAPSHOT_KEY = '24mb_profiles_snapshot_v1';

  type SavedProfileSnapshot = {
    name: string;
    site: TaskSite;
    accentColor: string;
    proxyUrl: string;
    tabs: ProfileAutomationConfig['tabs'];
    bookmarks: ProfileAutomationConfig['bookmarks'];
    pageZoom: number;
    desktopSite: boolean;
    muted: boolean;
    automationLocked: boolean;
  };

  const saveSnapshot = useCallback((list: BrowserSlotFull[]) => {
    try {
      const snap: SavedProfileSnapshot[] = list.map((s) => ({
        name: s.config.name,
        site: s.config.site,
        accentColor: s.config.accentColor,
        proxyUrl: s.config.proxyUrl,
        tabs: s.config.tabs,
        bookmarks: s.config.bookmarks,
        pageZoom: s.config.pageZoom,
        desktopSite: s.config.desktopSite,
        muted: s.config.muted,
        automationLocked: s.config.automationLocked,
      }));
      window.localStorage.setItem(PROFILE_SNAPSHOT_KEY, JSON.stringify(snap));
    } catch {}
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      let data = await api.bootstrap();

      // Auto-restore saved profiles & open tabs if the backend restarted with an empty DB
      if (data.slots.length === 0) {
        try {
          const raw = window.localStorage.getItem(PROFILE_SNAPSHOT_KEY);
          const saved = raw ? (JSON.parse(raw) as SavedProfileSnapshot[]) : [];
          if (Array.isArray(saved) && saved.length > 0) {
            for (const item of saved) {
              const createdRes = await api.createProfiles({
                count: 1,
                site: item.site || 'PR_SOCIAL',
                accentColor: item.accentColor,
                proxyUrl: item.proxyUrl,
                namePrefix: item.name,
              });
              const createdSlot = createdRes.created[0];
              if (createdSlot) {
                await api.updateBrowserConfig(createdSlot.config.browserId, {
                  name: item.name,
                  tabs: item.tabs,
                  bookmarks: item.bookmarks,
                  pageZoom: item.pageZoom,
                  desktopSite: item.desktopSite,
                  muted: item.muted,
                  automationLocked: item.automationLocked,
                  windowActive: true,
                });
              }
            }
            data = await api.bootstrap();
          }
        } catch {}
      }

      setSlots(data.slots);
      setSettings(data.settings);
      setSummary(data.summary);
      setSystemStats(data.systemStats);
      setRealChrome(data.realChrome ?? null);
      setLogs(data.logs);
      setError(null);
      if (data.slots.length > 0) {
        saveSnapshot(data.slots);
      }
      if (isElectronDesktop()) {
        for (const s of data.slots) {
          void syncPartitionToElectron(s.config, data.settings);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach automation engine');
    } finally {
      setLoading(false);
    }
  }, [saveSnapshot]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Continuously mirror profile tabs, URLs, and settings into localStorage so reloads never lose work
  useEffect(() => {
    if (!loading && slots.length > 0) {
      saveSnapshot(slots);
    }
  }, [loading, slots, saveSnapshot]);

  // Sync per-profile running/lock/task states + global engine settings to Electron main-process Engines
  const surfingSyncSig = slots
    .map((s) =>
      [
        s.config.browserId,
        s.config.windowActive ? '1' : '0',
        s.config.automationLocked ? '1' : '0',
        s.config.countdownStop ? '1' : '0',
        s.config.site,
        s.config.mode,
        s.config.singleTaskKey ?? '',
        s.config.enabledTaskKeys.join(','),
        s.config.lockedTaskKeys.join(','),
        s.runtime.running ? '1' : '0',
      ].join('|')
    )
    .join(';');

  const humanModeSetting = settings?.humanMode ?? true;
  const noTaskWaitSetting = settings?.noTaskWaitEnabled ?? false;
  const noTaskWaitSecondsSetting = settings?.noTaskWaitSeconds ?? 120;
  const speedModeSetting = settings?.speedMode ?? 'V13_FAST';
  const keepAliveSetting = settings?.backgroundKeepAlive ?? true;

  useEffect(() => {
    if (loading || !isElectronDesktop()) return;
    void syncSurfingToElectron(slots, settings);
  }, [loading, surfingSyncSig, humanModeSetting, noTaskWaitSetting, noTaskWaitSecondsSetting, speedModeSetting, keepAliveSetting]);

  // Live SSE stream for runtime state, profile updates, unlimited slot sync, logs, and PC CPU/RAM/NET
  useEffect(() => {
    const source = new EventSource('/api/events');

    source.addEventListener('runtime', (ev) => {
      const payload = JSON.parse((ev as MessageEvent).data) as {
        browserId: string;
        runtime: BrowserRuntimeSnapshot;
      };
      setSlots((prev) =>
        prev.map((s) =>
          s.config.browserId === payload.browserId ? { ...s, runtime: payload.runtime } : s
        )
      );
    });

    source.addEventListener('profile', (ev) => {
      const payload = JSON.parse((ev as MessageEvent).data) as {
        browserId: string;
        config: ProfileAutomationConfig;
      };
      setSlots((prev) =>
        prev.map((s) =>
          s.config.browserId === payload.browserId ? { ...s, config: payload.config } : s
        )
      );
    });

    source.addEventListener('slots_sync', (ev) => {
      const nextSlots = JSON.parse((ev as MessageEvent).data) as BrowserSlotFull[];
      setSlots(nextSlots);
    });

    source.addEventListener('summary', (ev) => {
      const nextSummary = JSON.parse((ev as MessageEvent).data) as DashboardSummary;
      setSummary(nextSummary);
    });

    source.addEventListener('system_stats', (ev) => {
      const nextStats = JSON.parse((ev as MessageEvent).data) as SystemStats;
      setSystemStats(nextStats);
    });

    source.addEventListener('settings', (ev) => {
      const nextSettings = JSON.parse((ev as MessageEvent).data) as GlobalSettings;
      setSettings(nextSettings);
    });

    source.addEventListener('log', (ev) => {
      const entry = JSON.parse((ev as MessageEvent).data) as AutomationLogEntry;
      setStreamPaused((paused) => {
        if (!paused) {
          setLogs((prev) => [entry, ...prev].slice(0, 300));
        }
        return paused;
      });
    });

    source.addEventListener('logs_cleared', () => {
      setLogs([]);
    });

    source.addEventListener('real_chrome', (ev) => {
      const nextChrome = JSON.parse((ev as MessageEvent).data) as RealChromeStatus;
      setRealChrome(nextChrome);
    });

    return () => {
      source.close();
    };
  }, []);

  const flashBanner = (msg: string) => {
    setBannerMessage(msg);
    setTimeout(() => {
      setBannerMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const applySlotUpdate = (updatedSlot: BrowserSlotFull, nextSummary?: DashboardSummary) => {
    setSlots((prev) =>
      prev.map((s) => (s.config.browserId === updatedSlot.config.browserId ? updatedSlot : s))
    );
    if (nextSummary) setSummary(nextSummary);
  };

  const handleUpdateBrowserConfig = async (
    browserId: string,
    patch: Parameters<typeof api.updateBrowserConfig>[1]
  ) => {
    const res = await api.updateBrowserConfig(browserId, patch);
    applySlotUpdate(res.slot, res.summary);
    if (isElectronDesktop()) {
      void syncPartitionToElectron(res.slot.config, settings);
    }
  };

  const handleCreateProfiles = async (payload: {
    count: number;
    site: TaskSite | 'MIXED';
    deviceIndex?: number;
    customStealth?: Partial<DeviceStealthProfile>;
    accentColor?: string;
    proxyUrl?: string;
    namePrefix?: string;
    startImmediately?: boolean;
  }) => {
    const res = await api.createProfiles({
      count: payload.count,
      site: payload.site,
      deviceIndex: payload.deviceIndex,
      customStealth: payload.customStealth,
      accentColor: payload.accentColor,
      proxyUrl: payload.proxyUrl,
      namePrefix: payload.namePrefix,
    });
    if (payload.startImmediately === false && res.created.length > 0) {
      for (const s of res.created) {
        await api.updateBrowserConfig(s.config.browserId, { windowActive: false });
      }
      const refreshed = await api.bootstrap();
      setSlots(refreshed.slots);
      setSummary(refreshed.summary);
      setSystemStats(refreshed.systemStats);
      if (isElectronDesktop()) {
        for (const s of refreshed.slots) {
          void syncPartitionToElectron(s.config, settings);
        }
      }
      flashBanner(
        `Saved ${res.created.length} stopped profile${res.created.length === 1 ? '' : 's'} to Launchpad (Total: ${refreshed.slots.length})`
      );
      return;
    }
    if (isElectronDesktop()) {
      for (const s of res.created) {
        void syncPartitionToElectron(s.config, settings);
      }
    }
    setSlots(res.slots);
    setSummary(res.summary);
    setSystemStats(res.systemStats);
    flashBanner(
      `Created ${res.created.length} new isolated mobile profile${res.created.length === 1 ? '' : 's'} (Total: ${res.slots.length})`
    );
  };

  const handleCloneProfile = async (browserId: string) => {
    const res = await api.cloneProfile(browserId);
    if (isElectronDesktop()) {
      void syncPartitionToElectron(res.created.config, settings);
    }
    setSlots(res.slots);
    setSummary(res.summary);
    flashBanner(`Cloned profile into ${res.created.config.name} (${res.created.config.partition})`);
  };

  const handleDeleteProfile = async (browserId: string) => {
    const res = await api.deleteProfile(browserId);
    setSlots(res.slots);
    saveSnapshot(res.slots);
    setSummary(res.summary);
    setSelectedIds((prev) => prev.filter((id) => id !== browserId));
    if (hubBrowserId === browserId) setHubBrowserId(null);
    if (fullViewBrowserId === browserId) {
      if (res.slots[0]) {
        setFullViewBrowserId(res.slots[0].config.browserId);
      } else if (activeView === 'FULL_BROWSER') {
        setActiveView('BROWSERS');
      }
    }
    flashBanner(`Removed profile ${browserId}`);
  };

  const handleDeleteSelectedProfiles = async (browserIds: string[]) => {
    const cleanIds = Array.from(new Set(browserIds));
    if (cleanIds.length === 0) return;
    setFleetBusy(true);
    try {
      const res = await api.deleteSelectedProfiles(cleanIds);
      setSlots(res.slots);
      saveSnapshot(res.slots);
      setSummary(res.summary);
      const deletedSet = new Set(res.deletedIds);
      setSelectedIds((prev) => prev.filter((id) => !deletedSet.has(id)));
      if (hubBrowserId && deletedSet.has(hubBrowserId)) setHubBrowserId(null);
      if (deletedSet.has(fullViewBrowserId)) {
        if (res.slots[0]) {
          setFullViewBrowserId(res.slots[0].config.browserId);
        } else if (activeView === 'FULL_BROWSER') {
          setActiveView('BROWSERS');
        }
      }
      flashBanner(`Deleted ${res.deletedCount} marked profile(s)`);
    } finally {
      setFleetBusy(false);
    }
  };

  const handleStartBrowser = async (browserId: string) => {
    try {
      const res = await api.startBrowser(browserId);
      if (res.slot) applySlotUpdate(res.slot, res.summary);
    } catch (err) {
      flashBanner(err instanceof Error ? err.message : 'Unable to start browser');
    }
  };

  const handleStopBrowser = async (browserId: string) => {
    const res = await api.stopBrowser(browserId);
    if (res.slot) applySlotUpdate(res.slot, res.summary);
  };

  const handleRestartBrowser = async (browserId: string) => {
    try {
      const res = await api.restartBrowser(browserId);
      if (res.slot) applySlotUpdate(res.slot, res.summary);
    } catch (err) {
      flashBanner(err instanceof Error ? err.message : 'Unable to restart browser');
    }
  };

  const handleNavigateHistory = async (
    browserId: string,
    action: 'back' | 'forward' | 'home' | 'reload'
  ) => {
    const res = await api.navigateHistory(browserId, action);
    if (res.slot) applySlotUpdate(res.slot, res.summary);
  };

  const handleOpenWorkerTab = async (
    browserId: string,
    url: string,
    source: 'window.open' | 'target_blank' | 'popup'
  ) => {
    const res = await api.openWorkerTab(browserId, url, source);
    if (res.slot) applySlotUpdate(res.slot, res.summary);
  };

  const handleCloseWorkerTab = async (browserId: string) => {
    const res = await api.closeWorkerTab(browserId);
    if (res.slot) applySlotUpdate(res.slot, res.summary);
  };

  const handleStartAllWindows = async () => {
    setFleetBusy(true);
    try {
      const res = await api.startAllWindows();
      setSlots(res.slots);
      setSummary(res.summary);
      flashBanner(`Activated ${res.activatedCount} stopped profile window(s).`);
    } finally {
      setFleetBusy(false);
    }
  };

  const handleRestoreDefaultProfiles = async () => {
    setFleetBusy(true);
    try {
      const res = await api.restoreDefaultProfiles();
      setSlots(res.slots);
      setSummary(res.summary);
      saveSnapshot(res.slots);
      if (isElectronDesktop()) {
        for (const s of res.slots) {
          void syncPartitionToElectron(s.config, settings);
        }
      }
      flashBanner(
        res.restoredCount > 0
          ? `Restored ${res.restoredCount} default starter mobile profile(s).`
          : 'All 20 starter profiles are already loaded.'
      );
    } finally {
      setFleetBusy(false);
    }
  };

  const handleStartAll = async () => {
    setFleetBusy(true);
    try {
      const targetIds = selectedIds.length > 0 ? selectedIds : undefined;
      const res = await api.startAll(targetIds);
      setSummary(res.summary);
      flashBanner(
        `Started ${res.startedCount} unlocked browser${res.startedCount === 1 ? '' : 's'}` +
          (res.skippedLockedCount > 0 ? ` · Skipped ${res.skippedLockedCount} locked` : '') +
          (res.skippedNoTasksCount > 0 ? ` · ${res.skippedNoTasksCount} without unlocked tasks` : '')
      );
    } finally {
      setFleetBusy(false);
    }
  };

  const handleRestartAll = async () => {
    setFleetBusy(true);
    try {
      const res = await api.restartAll();
      setSummary(res.summary);
      flashBanner(
        `Restarted ${res.restartedCount} active browser${res.restartedCount === 1 ? '' : 's'}` +
          (res.skippedLockedCount > 0 ? ` · ${res.skippedLockedCount} locked untouched` : '')
      );
    } finally {
      setFleetBusy(false);
    }
  };

  const handleStopAll = async () => {
    setFleetBusy(true);
    try {
      const res = await api.stopAll();
      setSummary(res.summary);
      flashBanner(`Stopped ${res.stoppedCount} running browser${res.stoppedCount === 1 ? '' : 's'}`);
    } finally {
      setFleetBusy(false);
    }
  };

  const handleUpdateSettings = async (patch: Partial<GlobalSettings>) => {
    const res = await api.updateSettings(patch);
    setSettings(res.settings);
    if (isElectronDesktop()) {
      for (const s of slots) {
        void syncPartitionToElectron(s.config, res.settings);
      }
    }
  };

  const handleToggleSelect = (browserId: string) => {
    setSelectedIds((prev) =>
      prev.includes(browserId) ? prev.filter((id) => id !== browserId) : [...prev, browserId]
    );
  };

  const handleSelectAllUnlocked = () => {
    setSelectedIds(slots.filter((s) => !s.config.automationLocked).map((s) => s.config.browserId));
  };

  const handleSelectAllProfiles = () => {
    setSelectedIds(slots.map((s) => s.config.browserId));
  };

  const handleOpenFullView = (browserId: string) => {
    setFullViewBrowserId(browserId);
    setActiveView('FULL_BROWSER');
  };

  const handleLaunchRealChrome = async (browserId: string, url?: string) => {
    try {
      const res = await api.launchRealChrome(browserId, url);
      setRealChrome(res.realChrome);
      const targetSlot = slots.find((s) => s.config.browserId === browserId);
      if (isElectronDesktop() && targetSlot) {
        void window.desktopBridge?.syncChromeCookies?.({
          browserId,
          partition: targetSlot.config.partition,
          watch: true,
        });
      }
      flashBanner(`Opened Real Google Chrome for ${browserId} (Auto cookie sync active)`);
    } catch (err) {
      flashBanner(
        err instanceof Error
          ? err.message
          : 'Run locally on Windows 11 (Run-Real-Chrome-Mode.bat) to launch real Google Chrome windows.'
      );
    }
  };

  const handleCloseRealChrome = async (browserId: string) => {
    try {
      const res = await api.closeRealChrome(browserId);
      setRealChrome(res.realChrome);
      flashBanner(`Closed Real Chrome window for ${browserId}`);
    } catch {}
  };

  const handleFocusRealChrome = async (browserId: string) => {
    try {
      await api.focusRealChrome(browserId);
    } catch {}
  };

  const handleLaunchAllRealChrome = async () => {
    setFleetBusy(true);
    try {
      const targetIds = selectedIds.length > 0 ? selectedIds : undefined;
      const res = await api.launchAllRealChrome(targetIds);
      setRealChrome(res.realChrome);
      flashBanner(`Launched ${res.launchedCount} isolated 720×1600 Real Google Chrome window(s)`);
    } catch (err) {
      flashBanner(
        err instanceof Error
          ? err.message
          : 'Run locally on Windows 11 (Run-Real-Chrome-Mode.bat) to launch real Google Chrome.'
      );
    } finally {
      setFleetBusy(false);
    }
  };

  const handleTileRealChrome = async () => {
    try {
      const res = await api.tileRealChromeWindows();
      setRealChrome(res.realChrome);
      flashBanner(`Arranged ${res.tiledCount} Real Chrome 720×1600 window(s) cleanly`);
    } catch {}
  };

  const handleCloseAllRealChrome = async () => {
    try {
      const res = await api.closeAllRealChrome();
      setRealChrome(res.realChrome);
      flashBanner(`Closed ${res.closedCount} Real Chrome window(s)`);
    } catch {}
  };

  const handleToggleDesktopAll = async () => {
    if (slots.length === 0) return;
    const nextDesktop = !slots.every((s) => s.config.desktopSite);
    setFleetBusy(true);
    try {
      for (const s of slots) {
        await api.updateBrowserConfig(s.config.browserId, { desktopSite: nextDesktop });
      }
      const refreshed = await api.bootstrap();
      setSlots(refreshed.slots);
      setSummary(refreshed.summary);
      flashBanner(`Desktop Site ${nextDesktop ? 'enabled' : 'disabled'} across all profiles.`);
    } finally {
      setFleetBusy(false);
    }
  };

  const handleClearAllData = async (kind: 'CACHE' | 'HISTORY' | 'COOKIES') => {
    if (slots.length === 0) return;
    setFleetBusy(true);
    try {
      if (kind === 'CACHE') {
        for (const s of slots) {
          await api.clearCache(s.config.browserId);
          if (isElectronDesktop()) {
            await clearElectronPartitionCache(s.config.partition);
          }
        }
        flashBanner('Cleared browser cache across all isolated partitions.');
      } else if (kind === 'HISTORY') {
        for (const s of slots) {
          await api.updateBrowserConfig(s.config.browserId, { history: [] });
        }
        const refreshed = await api.bootstrap();
        setSlots(refreshed.slots);
        flashBanner('Cleared browsing history across all profiles.');
      } else {
        const clearedMap: Record<string, boolean> = {};
        for (const net of SOCIAL_LOGINS_CATALOG) clearedMap[net.key] = false;
        for (const s of slots) {
          await api.updateBrowserConfig(s.config.browserId, { socialLogins: clearedMap });
          await api.clearCache(s.config.browserId);
          if (isElectronDesktop()) {
            await clearElectronPartitionCache(s.config.partition);
          }
        }
        const refreshed = await api.bootstrap();
        setSlots(refreshed.slots);
        flashBanner('Cleared cookies & social session states across all profiles.');
      }
    } finally {
      setFleetBusy(false);
    }
  };

  const hubSlot = hubBrowserId ? slots.find((s) => s.config.browserId === hubBrowserId) ?? null : null;
  const editSlot = editProfileId ? slots.find((s) => s.config.browserId === editProfileId) ?? null : null;
  const proxySlot = proxyModalId ? slots.find((s) => s.config.browserId === proxyModalId) ?? null : null;
  const loginsSlot = loginsModalId ? slots.find((s) => s.config.browserId === loginsModalId) ?? null : null;
  const tabsSlot = tabsModalId ? slots.find((s) => s.config.browserId === tabsModalId) ?? null : null;
  const fullViewSlot =
    slots.find((s) => s.config.browserId === fullViewBrowserId) ?? slots[0] ?? null;

  const sidebarItems: Array<{
    id: NavView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'DASHBOARD', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'BROWSERS', label: `Browsers (${slots.length})`, icon: LayoutGrid },
    { id: 'PROFILES', label: 'Profiles', icon: Users },
    { id: 'AUTOMATION', label: 'Automation', icon: Bot },
    { id: 'PROXY', label: 'Proxy', icon: Globe },
    { id: 'USER_AGENT', label: 'User-Agent', icon: Smartphone },
    { id: 'SETTINGS', label: 'Settings', icon: Settings },
    { id: 'LOGS', label: 'Logs', icon: ScrollText },
  ];

  const topTabs: Array<{
    id: NavView;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'DASHBOARD', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'BROWSERS', label: `Browsers (${slots.length})`, icon: LayoutGrid },
    { id: 'PROFILES', label: 'Profiles', icon: Users },
    { id: 'AUTOMATION', label: 'Automation', icon: Bot },
    { id: 'SETTINGS', label: 'Settings', icon: Settings },
    { id: 'LOGS', label: 'Logs', icon: ScrollText },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#060911] text-[#F8FAFC]">
      {/* Executive Midnight Carbon Top Application Title Strip */}
      <div className="h-9 px-4 bg-[#0B101C] border-b border-[#192236] flex items-center justify-between text-xs select-none">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-gradient-to-br from-[#00E5FF] via-[#38BDF8] to-[#10B981] flex items-center justify-center text-[10px] font-extrabold text-[#060911]">
            24
          </div>
          <span className="font-display font-semibold text-[#F8FAFC] tracking-tight">
            24moneybd - Multi Mobile Browser Pro
          </span>
        </div>
        <div className="text-[11px] font-mono text-[#94A3B8] hidden sm:flex items-center gap-3">
          <span>
            SQLite {summary?.sqliteJournalMode ?? 'WAL'} · {slots.length} Isolated Mobile Partitions
          </span>
          {systemStats && (
            <span className="text-[#00E5FF]">
              NET {systemStats.netKbps} KB/s · {systemStats.netSessionMb}MB
            </span>
          )}
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0">
        {/* Left Navigation Sidebar */}
        <aside className="w-[205px] shrink-0 bg-[#0B101C] border-r border-[#192236] flex flex-col justify-between">
          <div>
            {/* 24moneybd Brand Header */}
            <div className="py-5 px-4 border-b border-[#192236] flex flex-col items-center text-center gap-2">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#00E5FF] via-[#38BDF8] to-[#10B981] shadow-lg shadow-[#00E5FF]/20 flex items-center justify-center">
                <span className="font-display font-extrabold text-lg text-[#060911] tracking-tighter">
                  24
                </span>
              </div>
              <div className="font-display font-bold text-base tracking-tight text-[#F8FAFC]">
                24moneybd
              </div>
            </div>

            {/* Sidebar Links */}
            <nav className="p-2.5 space-y-1" aria-label="Sidebar navigation">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const active =
                  activeView === item.id ||
                  (item.id === 'BROWSERS' && activeView === 'FULL_BROWSER');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveView(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-gradient-to-r from-[#091124] to-[#111828] text-[#00E5FF] border border-[#38BDF8]/50'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111828]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Live PC Hardware Status (CPU / RAM / NET) */}
          <div className="p-3 border-t border-[#192236] space-y-2.5">
            <div className="rounded-xl bg-[#111828] border border-[#222D45] p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#F8FAFC]">
                <span>System Status</span>
                <span className="w-2 h-2 rounded-full bg-[#00F5B8] shadow-[0_0_8px_#00F5B8]" />
              </div>

              <div className="space-y-1.5 text-[11px] font-mono tabular-nums">
                <div className="flex items-center justify-between text-[#94A3B8]">
                  <span>CPU: {systemStats?.cpuPercent ?? 0}%</span>
                  <span>{systemStats?.cpuCores ?? 0}c</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#060911] overflow-hidden">
                  <div
                    className="h-full bg-[#00F5B8] transition-all duration-500"
                    style={{ width: `${systemStats?.cpuPercent ?? 12}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[#94A3B8] pt-0.5">
                  <span>RAM: {systemStats?.ramPercent ?? 0}%</span>
                  <span>
                    {systemStats ? `${systemStats.ramUsedGb}/${systemStats.ramTotalGb}G` : ''}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#060911] overflow-hidden">
                  <div
                    className="h-full bg-[#38BDF8] transition-all duration-500"
                    style={{ width: `${systemStats?.ramPercent ?? 34}%` }}
                  />
                </div>
              </div>

              {systemStats && (
                <div className="pt-1 border-t border-[#192236] text-[10px] text-[#94A3B8] leading-snug">
                  Recommended active:{' '}
                  <span className="font-mono font-bold text-[#00E5FF]">
                    ~{systemStats.recommendedMaxActive} slots
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-extrabold text-[#060911] bg-gradient-to-r from-[#38BDF8] to-[#00F5B8] hover:brightness-110 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Profile
            </button>
          </div>
        </aside>

        {/* Right Main Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Executive Horizontal Nav + Global Fleet Controls Bar */}
          <header className="h-14 px-4 bg-[#0B101C] border-b border-[#192236] flex items-center justify-between gap-4 sticky top-0 z-30">
            <nav className="flex items-center gap-1 overflow-x-auto" aria-label="Primary tabs">
              {topTabs.map((tab) => {
                const Icon = tab.icon;
                const active =
                  activeView === tab.id ||
                  (tab.id === 'BROWSERS' && activeView === 'FULL_BROWSER');
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveView(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#091124] text-[#00E5FF] border border-[#38BDF8]/50'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#111828]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              {/* Live Running X/N Readout */}
              <div className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#060911] border border-[#222D45] text-xs font-mono tabular-nums text-[#F8FAFC]">
                <span
                  className={`w-2 h-2 rounded-full ${
                    (summary?.activeAutomations ?? 0) > 0
                      ? 'bg-[#00F5B8] shadow-[0_0_8px_#00F5B8]'
                      : 'bg-[#64748B]'
                  }`}
                />
                Running: {summary?.activeAutomations ?? 0}/{slots.length}
              </div>

              <button
                type="button"
                disabled={fleetBusy || loading}
                onClick={handleStartAll}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold text-[#060911] bg-gradient-to-r from-[#00F5B8] to-[#10D97B] hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {selectedIds.length > 0 ? `Start (${selectedIds.length})` : 'Start All'}
              </button>

              <button
                type="button"
                disabled={fleetBusy || loading}
                onClick={handleRestartAll}
                title="Restart all currently running unlocked browsers"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-[#F8FAFC] bg-[#111828] hover:bg-[#1A2338] border border-[#222D45] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCw className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span className="hidden lg:inline">Restart All</span>
              </button>

              <button
                type="button"
                disabled={fleetBusy || loading}
                onClick={handleStopAll}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold text-white bg-gradient-to-r from-[#FF3B5C] to-[#FB7185] hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-current" />
                Stop All
              </button>
            </div>
          </header>

          {/* Status Feedback Banner */}
          {bannerMessage && (
            <div className="px-4 py-2 bg-[#091124] border-b border-[#38BDF8]/40 text-xs font-medium text-[#00E5FF] flex items-center justify-between">
              <span>{bannerMessage}</span>
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                className="text-[#94A3B8] hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Main Workspace Canvas */}
          <main className="relative flex-1 p-4 overflow-y-auto bg-[#060911]">
            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-5 gap-3">
                {Array.from({ length: 15 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-[280px] rounded-xl bg-[#0B101C] border border-[#192236] animate-pulse"
                  />
                ))}
              </div>
            ) : error ? (
              <div className="lock-surface-red rounded-2xl p-6 text-center space-y-3 max-w-md mx-auto mt-10">
                <div className="text-sm font-bold text-[#FF7A90]">{error}</div>
                <button
                  type="button"
                  onClick={loadBootstrap}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[#131B2B] hover:bg-[#1A253A] text-[#F8FAFC] border border-[#283754] cursor-pointer"
                >
                  Retry Connection
                </button>
              </div>
            ) : (
              <>
                {/* Keep BrowserGridView ALWAYS MOUNTED and on-screen behind active view (no invisible/opacity-0/offscreen) so OOPiF webviews never occlude */}
                <div
                  className={
                    activeView === 'BROWSERS'
                      ? 'relative z-10'
                      : 'absolute inset-0 z-0 pointer-events-none overflow-hidden'
                  }
                >
                  <BrowserGridView
                    slots={slots}
                    selectedIds={selectedIds}
                    suspendedBrowserId={
                      activeView === 'FULL_BROWSER' ? fullViewSlot?.config.browserId : undefined
                    }
                    searchEngine={settings?.defaultSearchEngine ?? 'google'}
                    settings={settings}
                    systemStats={systemStats}
                    realChrome={realChrome}
                    onLaunchRealChrome={handleLaunchRealChrome}
                    onCloseRealChrome={handleCloseRealChrome}
                    onFocusRealChrome={handleFocusRealChrome}
                    onLaunchAllRealChrome={handleLaunchAllRealChrome}
                    onTileRealChrome={handleTileRealChrome}
                    onCloseAllRealChrome={handleCloseAllRealChrome}
                    onToggleSelect={handleToggleSelect}
                    onSelectAllUnlocked={handleSelectAllUnlocked}
                    onSelectAll={handleSelectAllProfiles}
                    onClearSelection={() => setSelectedIds([])}
                    onDeleteSelected={handleDeleteSelectedProfiles}
                    onOpenHub={(id) => setHubBrowserId(id)}
                    onOpenFullView={handleOpenFullView}
                    onOpenCreateModal={() => setCreateModalOpen(true)}
                    onEditProfile={(id) => setEditProfileId(id)}
                    onOpenProxyModal={(id) => setProxyModalId(id)}
                    onOpenTabsModal={(id) => setTabsModalId(id)}
                    onOpenLogins={(id) => setLoginsModalId(id)}
                    onOpenProfiles={() => setActiveView('PROFILES')}
                    onOpenStats={() => setTasksStatsOpen(true)}
                    onOpenSpeedMode={() => setSpeedModeOpen(true)}
                    onOpenHumanMode={() => setHumanModeOpen(true)}
                    onOpenFollowLimit={() => setFollowLimitOpen(true)}
                    onStartAll={handleStartAll}
                    onStopAll={handleStopAll}
                    onStartAllWindows={handleStartAllWindows}
                    onUpdateSettings={handleUpdateSettings}
                    onRestoreDefaults={handleRestoreDefaultProfiles}
                    onOpenSettings={() => setActiveView('SETTINGS')}
                    onOpenAbout={() => setAboutModalOpen(true)}
                    onToggleMasterLock={(id, nextLocked) =>
                      handleUpdateBrowserConfig(id, { automationLocked: nextLocked })
                    }
                    onStartBrowser={handleStartBrowser}
                    onStopBrowser={handleStopBrowser}
                    onUpdateProfile={(id, patch) =>
                      handleUpdateBrowserConfig(
                        id,
                        patch as Parameters<typeof api.updateBrowserConfig>[1]
                      )
                    }
                    onNavigateHistory={handleNavigateHistory}
                    onOpenWorkerTab={handleOpenWorkerTab}
                    onCloseWorkerTab={handleCloseWorkerTab}
                    onClearCache={async (id) => {
                      await api.clearCache(id);
                      const target = slots.find((s) => s.config.browserId === id);
                      if (target) await clearElectronPartitionCache(target.config.partition);
                    }}
                    onFlashNotice={flashBanner}
                  />
                </div>

                {activeView !== 'BROWSERS' && (
                  <div className="relative z-20 bg-[#060911] min-h-full">
                    {activeView === 'FULL_BROWSER' && fullViewSlot && settings && (
                  <FullBrowserView
                    slot={fullViewSlot}
                    allSlots={slots}
                    logs={logs}
                    settings={settings}
                    systemStats={systemStats}
                    realChrome={realChrome}
                    onLaunchRealChrome={handleLaunchRealChrome}
                    onCloseRealChrome={handleCloseRealChrome}
                    onFocusRealChrome={handleFocusRealChrome}
                    onBackToGrid={() => setActiveView('BROWSERS')}
                    onSelectBrowser={(id) => setFullViewBrowserId(id)}
                    onOpenHub={(id) => setHubBrowserId(id)}
                    onOpenProfiles={() => setActiveView('PROFILES')}
                    onOpenStats={() => setTasksStatsOpen(true)}
                    onOpenLogins={(id) => setLoginsModalId(id)}
                    onOpenSettings={() => setActiveView('SETTINGS')}
                    onOpenProxyModal={(id) => setProxyModalId(id)}
                    onOpenTabsModal={(id) => setTabsModalId(id)}
                    onEditProfile={(id) => setEditProfileId(id)}
                    onOpenAbout={() => setAboutModalOpen(true)}
                    onOpenSpeedMode={() => setSpeedModeOpen(true)}
                    onOpenHumanMode={() => setHumanModeOpen(true)}
                    onOpenFollowLimit={() => setFollowLimitOpen(true)}
                    onStart={handleStartBrowser}
                    onStop={handleStopBrowser}
                    onRestart={handleRestartBrowser}
                    onToggleMasterLock={(id, nextLocked) =>
                      handleUpdateBrowserConfig(id, { automationLocked: nextLocked })
                    }
                    onUpdateProfile={(id, patch) =>
                      handleUpdateBrowserConfig(
                        id,
                        patch as Parameters<typeof api.updateBrowserConfig>[1]
                      )
                    }
                    onNavigateHistory={handleNavigateHistory}
                    onOpenWorkerTab={handleOpenWorkerTab}
                    onCloseWorkerTab={handleCloseWorkerTab}
                    onClearCache={async (id) => {
                      await api.clearCache(id);
                      const target = slots.find((s) => s.config.browserId === id);
                      if (target) await clearElectronPartitionCache(target.config.partition);
                    }}
                    onSimulateEvent={async (id, eventType) => {
                      await api.simulateBrowserEvent(id, eventType);
                    }}
                    onFlashNotice={flashBanner}
                  />
                )}

                {activeView === 'PROFILES' && settings && (
                  <ProfilesManagerView
                    slots={slots}
                    settings={settings}
                    systemStats={systemStats}
                    selectedIds={selectedIds}
                    onToggleSelect={handleToggleSelect}
                    onSelectAll={handleSelectAllProfiles}
                    onClearSelection={() => setSelectedIds([])}
                    onDeleteSelected={handleDeleteSelectedProfiles}
                    onOpenCreateModal={() => setCreateModalOpen(true)}
                    onQuickBatchCreate={(count) =>
                      handleCreateProfiles({ count, site: 'MIXED' })
                    }
                    onRestoreDefaults={handleRestoreDefaultProfiles}
                    onEditProfile={(id) => setEditProfileId(id)}
                    onOpenProxyModal={(id) => setProxyModalId(id)}
                    onCloneProfile={handleCloneProfile}
                    onDeleteProfile={handleDeleteProfile}
                    onOpenHub={(id) => setHubBrowserId(id)}
                    onOpenFullView={handleOpenFullView}
                    onToggleMasterLock={(id, nextLocked) =>
                      handleUpdateBrowserConfig(id, { automationLocked: nextLocked })
                    }
                    onStartBrowser={handleStartBrowser}
                    onStopBrowser={handleStopBrowser}
                    onUpdateProfile={(id, patch) =>
                      handleUpdateBrowserConfig(
                        id,
                        patch as Parameters<typeof api.updateBrowserConfig>[1]
                      )
                    }
                    onUpdateSettings={handleUpdateSettings}
                    onStartAllWindows={handleStartAllWindows}
                    onStartAllAutomation={handleStartAll}
                    onStopAllAutomation={handleStopAll}
                  />
                )}

                {activeView === 'AUTOMATION' && (
                  <AutomationFleetView
                    slots={slots}
                    onOpenHub={(id) => setHubBrowserId(id)}
                    onUpdateConfig={handleUpdateBrowserConfig}
                    onStartBrowser={handleStartBrowser}
                    onStopBrowser={handleStopBrowser}
                  />
                )}

                {activeView === 'PROXY' && (
                  <ProxyManagerView
                    slots={slots}
                    onSaveProxy={(id, proxyUrl) =>
                      handleUpdateBrowserConfig(id, { proxyUrl })
                    }
                    onOpenProxyModal={(id) => setProxyModalId(id)}
                  />
                )}

                {activeView === 'USER_AGENT' && (
                  <UserAgentManagerView
                    slots={slots}
                    onAssignDevicePreset={(id, deviceIndex) =>
                      handleUpdateBrowserConfig(id, { deviceIndex })
                    }
                  />
                )}

                {activeView === 'DASHBOARD' && summary && settings && (
                  <DashboardView
                    summary={summary}
                    slots={slots}
                    logs={logs}
                    settings={settings}
                    onOpenFullView={handleOpenFullView}
                    onOpenHub={(id) => setHubBrowserId(id)}
                    onGoToGrid={() => setActiveView('BROWSERS')}
                    onGoToLogs={() => setActiveView('LOGS')}
                  />
                )}

                {activeView === 'LOGS' && (
                  <LogsMonitorView
                    logs={logs}
                    slots={slots}
                    streamPaused={streamPaused}
                    onTogglePause={() => setStreamPaused((p) => !p)}
                    onClearLogs={async () => {
                      await api.clearLogs();
                      setLogs([]);
                    }}
                    onOpenFullView={handleOpenFullView}
                  />
                )}

                {activeView === 'SETTINGS' && settings && summary && (
                  <SettingsView
                    settings={settings}
                    sqliteJournalMode={summary.sqliteJournalMode}
                    activeProfilesCount={slots.length}
                    desktopSiteAllActive={slots.length > 0 && slots.every((s) => s.config.desktopSite)}
                    onUpdateSettings={handleUpdateSettings}
                    onResetSessionStats={async () => {
                      const res = await api.resetSessionStats();
                      setSummary(res.summary);
                      await loadBootstrap();
                      flashBanner('Session completion counters reset across all profiles.');
                    }}
                    onOpenSpeedMode={() => setSpeedModeOpen(true)}
                    onOpenHumanMode={() => setHumanModeOpen(true)}
                    onOpenFollowLimit={() => setFollowLimitOpen(true)}
                    onOpenFirstHub={() => {
                      if (slots[0]) setHubBrowserId(slots[0].config.browserId);
                    }}
                    onToggleDesktopAll={handleToggleDesktopAll}
                    onClearAllData={handleClearAllData}
                  />
                )}
                  </div>
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* 1. Automation Controls Hub Executive 2-Column Modal */}
      {hubSlot && (
        <AutomationControlsHub
          slot={hubSlot}
          onClose={() => setHubBrowserId(null)}
          onUpdateConfig={handleUpdateBrowserConfig}
          onStart={handleStartBrowser}
          onStop={handleStopBrowser}
          onRestart={handleRestartBrowser}
          onOpenFullView={handleOpenFullView}
        />
      )}

      {/* 2. Create New Profile Modal (with Amber Dice Randomizer) */}
      {createModalOpen && (
        <ProfileEditorModal
          mode="create"
          existingSlots={slots}
          systemStats={systemStats}
          onClose={() => setCreateModalOpen(false)}
          onCreate={handleCreateProfiles}
        />
      )}

      {/* 3. Edit Mobile Details Modal */}
      {editSlot && (
        <ProfileEditorModal
          mode="edit"
          slot={editSlot}
          existingSlots={slots}
          systemStats={systemStats}
          onClose={() => setEditProfileId(null)}
          onSaveEdit={async (id, patch) => {
            await handleUpdateBrowserConfig(id, patch);
            flashBanner(`Updated mobile fingerprint for P${editSlot.config.slotNumber}`);
          }}
        />
      )}

      {/* 4. Per-Profile Proxy Manager Modal */}
      {proxySlot && (
        <ProxyManagerModal
          slot={proxySlot}
          onClose={() => setProxyModalId(null)}
          onTestAndConnect={async (id, payload) => {
            const res = await api.testAndConnectProxy(id, payload);
            applySlotUpdate(res.slot, res.summary);
            if (isElectronDesktop()) {
              void syncPartitionToElectron(res.slot.config, settings);
            }
            flashBanner(
              `Connected proxy ${res.slot.config.proxyConfig.countryFlag} ${res.slot.config.proxyConfig.exitIp} on P${res.slot.config.slotNumber}`
            );
          }}
          onDisconnect={async (id) => {
            const res = await api.disconnectProxy(id);
            applySlotUpdate(res.slot, res.summary);
            if (isElectronDesktop()) {
              void syncPartitionToElectron(res.slot.config, settings);
            }
            flashBanner(`Disconnected proxy on P${res.slot.config.slotNumber}`);
          }}
        />
      )}

      {/* 5. Social Logins Quick Hub Modal (11 Networks) */}
      {loginsSlot && (
        <SocialLoginsModal
          slot={loginsSlot}
          onClose={() => setLoginsModalId(null)}
          onUpdateProfile={(id, patch) =>
            handleUpdateBrowserConfig(id, patch as Parameters<typeof api.updateBrowserConfig>[1])
          }
          onClearProfileSession={async (id) => {
            await api.clearCache(id);
            const target = slots.find((s) => s.config.browserId === id);
            if (target && isElectronDesktop()) {
              await clearElectronPartitionCache(target.config.partition);
            }
          }}
          onFlashNotice={flashBanner}
        />
      )}

      {/* 6. Tabs, Bookmarks, History & Find-in-Page Sheet */}
      {tabsSlot && (
        <TabsBookmarksModal
          slot={tabsSlot}
          onClose={() => setTabsModalId(null)}
          onUpdateProfile={(id, patch) =>
            handleUpdateBrowserConfig(id, patch as Parameters<typeof api.updateBrowserConfig>[1])
          }
          onFlashNotice={flashBanner}
        />
      )}

      {/* 7. About Developer Modal */}
      {aboutModalOpen && (
        <AboutDeveloperModal
          onClose={() => setAboutModalOpen(false)}
          onOpenInBrowser={(url, label) => {
            if (slots[0]) {
              void handleUpdateBrowserConfig(slots[0].config.browserId, { navigateUrl: url });
              setAboutModalOpen(false);
            }
            flashBanner(`Copied & opened ${label}: ${url}`);
          }}
        />
      )}

      {/* 8. Task Speed Mode Tuning Dialog */}
      {speedModeOpen && settings && (
        <TaskSpeedModeDialog
          settings={settings}
          systemStats={systemStats}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setSpeedModeOpen(false)}
        />
      )}

      {/* 9. Human Mode Simulation Dialog */}
      {humanModeOpen && settings && (
        <HumanModeDialog
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setHumanModeOpen(false)}
        />
      )}

      {/* 10. Follow Limit Set Dialog */}
      {followLimitOpen && settings && (
        <FollowLimitSetDialog
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onResetSessionStats={async () => {
            const res = await api.resetSessionStats();
            setSummary(res.summary);
            await loadBootstrap();
            flashBanner('Follow limit & session counters reset.');
          }}
          onClose={() => setFollowLimitOpen(false)}
        />
      )}

      {/* 11. Tasks & Follow Limits Stats Sheet */}
      {tasksStatsOpen && settings && (
        <TasksAndStatsSheet
          summary={summary}
          settings={settings}
          logs={logs}
          onEditLimits={() => {
            setTasksStatsOpen(false);
            setFollowLimitOpen(true);
          }}
          onClearLogs={async () => {
            await api.clearLogs();
            setLogs([]);
          }}
          onClose={() => setTasksStatsOpen(false)}
        />
      )}
    </div>
  );
}
