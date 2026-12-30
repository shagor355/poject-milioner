import type {
  AutomationLogEntry,
  AutomationMode,
  BookmarkItem,
  BrowserSlotFull,
  BrowserTabItem,
  DashboardSummary,
  DeviceStealthProfile,
  GlobalSettings,
  HistoryItem,
  ProfileProxyConfig,
  RealChromeStatus,
  SystemStats,
  TaskSite,
} from '../../shared/types.ts';

export interface BootstrapPayload {
  slots: BrowserSlotFull[];
  settings: GlobalSettings;
  summary: DashboardSummary;
  systemStats: SystemStats;
  logs: AutomationLogEntry[];
  realChrome: RealChromeStatus;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.reason || data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  bootstrap: () => requestJson<BootstrapPayload>('/api/bootstrap'),

  createProfiles: (payload: {
    count: number;
    site: TaskSite | 'MIXED';
    deviceIndex?: number;
    customStealth?: Partial<DeviceStealthProfile>;
    accentColor?: string;
    proxyUrl?: string;
    namePrefix?: string;
  }) =>
    requestJson<{
      created: BrowserSlotFull[];
      slots: BrowserSlotFull[];
      summary: DashboardSummary;
      systemStats: SystemStats;
    }>('/api/browsers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cloneProfile: (browserId: string) =>
    requestJson<{
      created: BrowserSlotFull;
      slots: BrowserSlotFull[];
      summary: DashboardSummary;
    }>(`/api/browsers/${browserId}/clone`, { method: 'POST' }),

  deleteProfile: (browserId: string) =>
    requestJson<{
      ok: boolean;
      slots: BrowserSlotFull[];
      summary: DashboardSummary;
    }>(`/api/browsers/${browserId}`, { method: 'DELETE' }),

  deleteSelectedProfiles: (browserIds: string[]) =>
    requestJson<{
      ok: boolean;
      deletedCount: number;
      deletedIds: string[];
      slots: BrowserSlotFull[];
      summary: DashboardSummary;
    }>('/api/fleet/delete-selected', {
      method: 'POST',
      body: JSON.stringify({ browserIds }),
    }),

  updateBrowserConfig: (
    browserId: string,
    patch: {
      name?: string;
      accentColor?: string;
      windowActive?: boolean;
      muted?: boolean;
      desktopSite?: boolean;
      countdownStop?: boolean;
      pageZoom?: number;
      proxyUrl?: string;
      proxyConfig?: ProfileProxyConfig;
      deviceIndex?: number;
      stealth?: Partial<DeviceStealthProfile>;
      site?: TaskSite;
      mode?: AutomationMode;
      singleTaskKey?: string | null;
      enabledTaskKeys?: string[];
      lockedTaskKeys?: string[];
      automationLocked?: boolean;
      loggedInSites?: Partial<Record<TaskSite, boolean>>;
      socialLogins?: Record<string, boolean>;
      tabs?: BrowserTabItem[];
      bookmarks?: BookmarkItem[];
      history?: HistoryItem[];
      navigateUrl?: string;
      navigateTabId?: string;
    }
  ) =>
    requestJson<{ slot: BrowserSlotFull; summary: DashboardSummary }>(
      `/api/browsers/${browserId}/config`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),

  testAndConnectProxy: (
    browserId: string,
    payload: {
      protocol: 'http' | 'https' | 'socks5';
      host: string;
      port: string;
      username?: string;
      password?: string;
    }
  ) =>
    requestJson<{ slot: BrowserSlotFull; summary: DashboardSummary }>(
      `/api/browsers/${browserId}/proxy/test`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  disconnectProxy: (browserId: string) =>
    requestJson<{ slot: BrowserSlotFull; summary: DashboardSummary }>(
      `/api/browsers/${browserId}/proxy/disconnect`,
      { method: 'POST' }
    ),

  clearCache: (browserId: string) =>
    requestJson<{ ok: boolean }>(`/api/browsers/${browserId}/clear-cache`, { method: 'POST' }),

  navigateHistory: (browserId: string, action: 'back' | 'forward' | 'home' | 'reload') =>
    requestJson<{ slot: BrowserSlotFull; summary: DashboardSummary }>(
      `/api/browsers/${browserId}/nav`,
      {
        method: 'POST',
        body: JSON.stringify({ action }),
      }
    ),

  openWorkerTab: (
    browserId: string,
    url: string,
    source: 'window.open' | 'target_blank' | 'popup' = 'target_blank'
  ) =>
    requestJson<{ slot: BrowserSlotFull; summary: DashboardSummary }>(
      `/api/browsers/${browserId}/worker-tab`,
      {
        method: 'POST',
        body: JSON.stringify({ action: 'open', url, source }),
      }
    ),

  closeWorkerTab: (browserId: string) =>
    requestJson<{ slot: BrowserSlotFull; summary: DashboardSummary }>(
      `/api/browsers/${browserId}/worker-tab`,
      {
        method: 'POST',
        body: JSON.stringify({ action: 'close' }),
      }
    ),

  startBrowser: (browserId: string) =>
    requestJson<{ ok: boolean; reason?: string; slot: BrowserSlotFull; summary: DashboardSummary }>(
      `/api/browsers/${browserId}/start`,
      { method: 'POST' }
    ),

  stopBrowser: (browserId: string) =>
    requestJson<{ ok: boolean; slot: BrowserSlotFull; summary: DashboardSummary }>(
      `/api/browsers/${browserId}/stop`,
      { method: 'POST' }
    ),

  restartBrowser: (browserId: string) =>
    requestJson<{ ok: boolean; reason?: string; slot: BrowserSlotFull; summary: DashboardSummary }>(
      `/api/browsers/${browserId}/restart`,
      { method: 'POST' }
    ),

  simulateBrowserEvent: (
    browserId: string,
    eventType:
      | 'STALL'
      | 'CRASH'
      | 'DISCONNECT'
      | 'COOLDOWN'
      | 'NO_TASK'
      | 'TIMER_PAUSED'
      | 'SHAPE_CAPTCHA'
  ) =>
    requestJson<{ ok: boolean }>(`/api/browsers/${browserId}/simulate`, {
      method: 'POST',
      body: JSON.stringify({ eventType }),
    }),

  startAllWindows: () =>
    requestJson<{ activatedCount: number; slots: BrowserSlotFull[]; summary: DashboardSummary }>(
      '/api/fleet/start-all-windows',
      { method: 'POST' }
    ),

  restoreDefaultProfiles: () =>
    requestJson<{ restoredCount: number; slots: BrowserSlotFull[]; summary: DashboardSummary }>(
      '/api/fleet/restore-defaults',
      { method: 'POST' }
    ),

  startAll: (browserIds?: string[]) =>
    requestJson<{
      startedCount: number;
      skippedLockedCount: number;
      skippedNoTasksCount: number;
      summary: DashboardSummary;
    }>('/api/fleet/start-all', {
      method: 'POST',
      body: JSON.stringify({ browserIds }),
    }),

  stopAll: () =>
    requestJson<{ stoppedCount: number; summary: DashboardSummary }>('/api/fleet/stop-all', {
      method: 'POST',
    }),

  restartAll: () =>
    requestJson<{
      restartedCount: number;
      skippedLockedCount: number;
      summary: DashboardSummary;
    }>('/api/fleet/restart-all', {
      method: 'POST',
    }),

  resetSessionStats: () =>
    requestJson<{ ok: boolean; summary: DashboardSummary }>('/api/fleet/reset-session', {
      method: 'POST',
    }),

  updateSettings: (patch: Partial<GlobalSettings>) =>
    requestJson<{ settings: GlobalSettings }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  clearLogs: () => requestJson<{ ok: boolean }>('/api/logs', { method: 'DELETE' }),

  // Real Native Google Chrome Multi-Profile Controls (720x1600 HD+ Mobile Windows)
  getChromeStatus: () => requestJson<{ realChrome: RealChromeStatus }>('/api/chrome/status'),

  launchRealChrome: (browserId: string, url?: string) =>
    requestJson<{ ok: boolean; reason?: string; realChrome: RealChromeStatus }>(
      `/api/chrome/${browserId}/launch`,
      {
        method: 'POST',
        body: JSON.stringify({ url }),
      }
    ),

  closeRealChrome: (browserId: string) =>
    requestJson<{ ok: boolean; realChrome: RealChromeStatus }>(`/api/chrome/${browserId}/close`, {
      method: 'POST',
    }),

  focusRealChrome: (browserId: string) =>
    requestJson<{ ok: boolean }>(`/api/chrome/${browserId}/focus`, {
      method: 'POST',
    }),

  launchAllRealChrome: (browserIds?: string[]) =>
    requestJson<{
      ok: boolean;
      launchedCount: number;
      reason?: string;
      realChrome: RealChromeStatus;
    }>('/api/chrome/launch-all', {
      method: 'POST',
      body: JSON.stringify({ browserIds }),
    }),

  tileRealChromeWindows: () =>
    requestJson<{ ok: boolean; tiledCount: number; realChrome: RealChromeStatus }>(
      '/api/chrome/tile',
      { method: 'POST' }
    ),

  closeAllRealChrome: () =>
    requestJson<{ ok: boolean; closedCount: number; realChrome: RealChromeStatus }>(
      '/api/chrome/close-all',
      { method: 'POST' }
    ),
};
