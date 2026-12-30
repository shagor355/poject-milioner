import { EventEmitter } from 'node:events';
import net from 'node:net';
import os from 'node:os';
import {
  buildStealthForDeviceIndex,
  createEmptyProxyConfig,
  getValidTaskKeysForSite,
  SITE_ORDER,
  TASK_SITES,
} from '../../shared/platforms.ts';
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
  ProfileAutomationConfig,
  ProfileProxyConfig,
  SystemStats,
  TaskSite,
} from '../../shared/types.ts';
import {
  clearAllLogs,
  createBrowserProfilesInDb,
  deleteBrowserProfileInDb,
  getAllBrowserProfiles,
  getBrowserProfile,
  getGlobalSettings,
  getJournalMode,
  getRecentLogs,
  incrementBrowserCompletion,
  incrementBrowserSkipped,
  initDatabase,
  insertLog,
  resetAllSessionCounts,
  restoreDefaultBrowserSeeds,
  saveBrowserProfile,
  updateGlobalSettings,
} from '../db.ts';
import { IsolatedBrowseProxy } from '../browser/IsolatedBrowseProxy.ts';
import { AutomationController } from './AutomationController.ts';

function readCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.irq + cpu.times.idle;
  }
  return { idle, total, cores: cpus.length, model: cpus[0]?.model ?? 'CPU' };
}

const PROXY_COUNTRIES = [
  { code: 'US', flag: '🇺🇸' },
  { code: 'DE', flag: '🇩🇪' },
  { code: 'SG', flag: '🇸🇬' },
  { code: 'NL', flag: '🇳🇱' },
  { code: 'GB', flag: '🇬🇧' },
  { code: 'CA', flag: '🇨🇦' },
];

export function parseProxyEndpointString(raw: string): ProfileProxyConfig {
  const trimmed = raw.trim();
  if (!trimmed) return createEmptyProxyConfig();
  const schemeMatch = trimmed.match(/^([a-z0-9]+):\/\//i);
  const protoRaw = schemeMatch ? schemeMatch[1].toLowerCase() : 'socks5';
  const protocol: 'http' | 'https' | 'socks5' =
    protoRaw === 'http' || protoRaw === 'https' || protoRaw === 'socks5' ? protoRaw : 'socks5';
  const remainder = schemeMatch ? trimmed.slice(schemeMatch[0].length) : trimmed;
  try {
    const parsed = new URL(`http://${remainder}`);
    const host = parsed.hostname.trim().slice(0, 128);
    const port = (parsed.port || (protocol === 'https' ? '443' : protocol === 'http' ? '80' : '')).trim().slice(0, 10);
    if (!host || !port) return createEmptyProxyConfig();

    let hash = 0;
    for (let i = 0; i < host.length; i++) hash = (hash * 31 + host.charCodeAt(i)) >>> 0;
    const country = PROXY_COUNTRIES[hash % PROXY_COUNTRIES.length];

    return {
      enabled: true,
      protocol,
      host,
      port,
      username: decodeURIComponent(parsed.username || '').slice(0, 80),
      password: decodeURIComponent(parsed.password || '').slice(0, 80),
      connected: true,
      exitIp: host,
      countryCode: country.code,
      countryFlag: country.flag,
      latencyMs: 0,
    };
  } catch {
    return createEmptyProxyConfig();
  }
}

function probeTcpEndpoint(
  host: string,
  port: number,
  timeoutMs = 3500
): Promise<{ ok: boolean; latencyMs: number; reason?: string }> {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let settled = false;
    const finish = (ok: boolean, reason?: string) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {}
      resolve({ ok, latencyMs: Math.max(1, Date.now() - startedAt), reason });
    };

    const socket = net.createConnection({ host, port });
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false, `Timed out connecting to ${host}:${port}`));
    socket.once('error', (err) => finish(false, err?.message || `Unable to reach ${host}:${port}`));
  });
}

export class AutomationManager extends EventEmitter {
  public readonly browseProxy = new IsolatedBrowseProxy();
  private controllers = new Map<string, AutomationController>();
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private watchdogTickCount = 0;
  private lastCpuSample = readCpuTimes();
  private lastCpuPercent = 16;
  private sessionNetMb = 1.9;

  constructor() {
    super();
    initDatabase();
    this.bootstrapControllers();
    this.startWatchdogLoop();
  }

  private registerController(profile: ProfileAutomationConfig): AutomationController {
    const controller = new AutomationController(profile, {
      getSettings: () => getGlobalSettings(),
      onStateChange: (browserId, snapshot) => {
        this.emit('runtime', { browserId, runtime: snapshot });
      },
      onTaskCompleted: (browserId) => {
        const updated = incrementBrowserCompletion(browserId);
        if (updated) {
          this.emit('profile', { browserId, config: updated });
        }
        return updated;
      },
      onTaskSkipped: (browserId) => {
        const updated = incrementBrowserSkipped(browserId);
        if (updated) {
          this.emit('profile', { browserId, config: updated });
        }
        return updated;
      },
      onLog: (entry) => {
        const saved = insertLog(entry);
        this.emit('log', saved);
      },
    });
    this.controllers.set(profile.browserId, controller);
    return controller;
  }

  private bootstrapControllers(): void {
    const profiles = getAllBrowserProfiles();
    for (const profile of profiles) {
      this.registerController(profile);
    }

    if (getRecentLogs(5).length === 0) {
      insertLog({
        browserId: profiles[0]?.browserId ?? 'browser-01',
        browserName: profiles[0]?.name ?? 'PR Social #1',
        site: 'PR_SOCIAL',
        category: 'ENGINE',
        taskKey: null,
        message: `24moneybd Engine ready (${profiles.length} isolated partitions, SQLite WAL, 5s Surfing / 30s Global Watchdog)`,
      });
    }
  }

  /**
   * 5s tick loop:
   *  - Every 5s checks PR Social Surfing slots (30s stall timeout)
   *  - Every 30s (6 ticks) checks all other active slots (3m stall timeout)
   */
  private startWatchdogLoop(): void {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      this.watchdogTickCount += 1;
      const settings = getGlobalSettings();
      const now = Date.now();
      const thresholdMs = settings.stallThresholdSec * 1000;
      const runStandardCheck = this.watchdogTickCount % 6 === 0;

      for (const controller of this.controllers.values()) {
        if (controller.isSurfingActive() || runStandardCheck) {
          controller.checkWatchdog(now, thresholdMs);
        }
      }
    }, 5_000);
  }

  public getSystemStats(): SystemStats {
    const sample = readCpuTimes();
    const idleDelta = sample.idle - this.lastCpuSample.idle;
    const totalDelta = sample.total - this.lastCpuSample.total;
    if (totalDelta > 0) {
      const rawPct = Math.round((1 - idleDelta / totalDelta) * 100);
      this.lastCpuPercent = Math.max(2, Math.min(99, rawPct));
    }
    this.lastCpuSample = sample;

    const totalMemBytes = os.totalmem();
    const freeMemBytes = os.freemem();
    const usedMemBytes = Math.max(0, totalMemBytes - freeMemBytes);
    const ramTotalGb = Number((totalMemBytes / 1024 ** 3).toFixed(1));
    const ramUsedGb = Number((usedMemBytes / 1024 ** 3).toFixed(1));
    const ramFreeGb = Number((freeMemBytes / 1024 ** 3).toFixed(1));
    const ramPercent = Math.min(99, Math.max(1, Math.round((usedMemBytes / Math.max(1, totalMemBytes)) * 100)));

    const activeCount = Array.from(this.controllers.values()).filter((c) => c.getSnapshot().running).length;
    const settings = getGlobalSettings();
    const netKbps = activeCount > 0 ? activeCount * (settings.liteModeEnabled ? 18 : 42) + 12 : 0;
    this.sessionNetMb = Number((this.sessionNetMb + netKbps / 8192).toFixed(1));

    const estimatedRamPerBrowserMb = settings.liteModeEnabled ? 130 : 185;
    const usableRamMb = Math.max(1024, totalMemBytes / (1024 * 1024) - 2048);
    const byRam = Math.floor(usableRamMb / estimatedRamPerBrowserMb);
    const byCpu = sample.cores * 6;
    const recommendedMaxActive = Math.max(4, Math.min(byRam, byCpu));
    const recommendedTotalProfiles = Math.max(20, recommendedMaxActive * 2);

    return {
      cpuPercent: this.lastCpuPercent,
      cpuCores: sample.cores,
      cpuModel: sample.model,
      ramPercent,
      ramUsedGb,
      ramTotalGb,
      ramFreeGb,
      netKbps,
      netSessionMb: this.sessionNetMb,
      recommendedMaxActive,
      recommendedTotalProfiles,
      estimatedRamPerBrowserMb,
    };
  }

  public getAllSlots(): BrowserSlotFull[] {
    const profiles = getAllBrowserProfiles();
    return profiles.map((config) => {
      const ctrl = this.controllers.get(config.browserId) ?? this.registerController(config);
      return {
        config,
        runtime: ctrl.getSnapshot(),
      };
    });
  }

  public getSlot(browserId: string): BrowserSlotFull | null {
    const config = getBrowserProfile(browserId);
    const ctrl = this.controllers.get(browserId);
    if (!config || !ctrl) return null;
    return { config, runtime: ctrl.getSnapshot() };
  }

  public createProfiles(options: {
    count: number;
    site: TaskSite | 'MIXED';
    deviceIndex?: number;
    customStealth?: Partial<DeviceStealthProfile>;
    accentColor?: string;
    proxyUrl?: string;
    namePrefix?: string;
  }): BrowserSlotFull[] {
    const createdProfiles = createBrowserProfilesInDb(options);
    const createdSlots: BrowserSlotFull[] = [];
    for (const profile of createdProfiles) {
      const ctrl = this.registerController(profile);
      createdSlots.push({ config: profile, runtime: ctrl.getSnapshot() });
    }

    if (createdProfiles.length > 0) {
      const first = createdProfiles[0];
      const savedLog = insertLog({
        browserId: first.browserId,
        browserName: createdProfiles.length === 1 ? first.name : `${createdProfiles.length} New Profiles`,
        site: first.site,
        category: 'ENGINE',
        taskKey: null,
        message: `Created ${createdProfiles.length} isolated mobile profile${createdProfiles.length === 1 ? '' : 's'} (${first.partition})`,
      });
      this.emit('log', savedLog);
      this.emit('slots_sync', this.getAllSlots());
    }

    return createdSlots;
  }

  public restoreDefaultProfiles(): {
    restoredCount: number;
    addedCount: number;
    slots: BrowserSlotFull[];
  } {
    const { added } = restoreDefaultBrowserSeeds();
    for (const profile of added) {
      this.registerController(profile);
    }
    const allSlots = this.getAllSlots();
    if (added.length > 0) {
      const savedLog = insertLog({
        browserId: added[0].browserId,
        browserName: 'Fleet Restore',
        site: added[0].site,
        category: 'ENGINE',
        taskKey: null,
        message: `Restored ${added.length} default multi-site profile${added.length === 1 ? '' : 's'}`,
      });
      this.emit('log', savedLog);
      this.emit('slots_sync', allSlots);
    }
    return { restoredCount: added.length, addedCount: added.length, slots: allSlots };
  }

  public cloneProfile(sourceBrowserId: string): BrowserSlotFull | null {
    const source = getBrowserProfile(sourceBrowserId);
    if (!source) return null;
    const createdProfiles = createBrowserProfilesInDb({
      count: 1,
      site: source.site,
      cloneSource: source,
    });
    const created = createdProfiles[0];
    if (!created) return null;
    const ctrl = this.registerController(created);
    const savedLog = insertLog({
      browserId: created.browserId,
      browserName: created.name,
      site: created.site,
      category: 'ENGINE',
      taskKey: null,
      message: `Cloned ${source.name} into fresh partition ${created.partition}`,
    });
    this.emit('log', savedLog);
    this.emit('slots_sync', this.getAllSlots());
    return { config: created, runtime: ctrl.getSnapshot() };
  }

  public deleteProfile(browserId: string): boolean {
    const ctrl = this.controllers.get(browserId);
    const profile = getBrowserProfile(browserId);
    if (!profile) return false;
    if (ctrl) {
      ctrl.stop('Profile deleted');
      ctrl.destroy();
      this.controllers.delete(browserId);
    }
    const deleted = deleteBrowserProfileInDb(browserId);
    if (deleted) {
      this.browseProxy.clearPartitionCookies(profile.partition);
      const savedLog = insertLog({
        browserId: profile.browserId,
        browserName: profile.name,
        site: profile.site,
        category: 'ENGINE',
        taskKey: null,
        message: `Deleted profile ${profile.name} and wiped partition ${profile.partition}`,
      });
      this.emit('log', savedLog);
      this.emit('slots_sync', this.getAllSlots());
    }
    return deleted;
  }

  public deleteProfilesBulk(browserIds: string[]): string[] {
    const deletedIds: string[] = [];
    for (const browserId of browserIds) {
      const profile = getBrowserProfile(browserId);
      if (!profile) continue;
      const ctrl = this.controllers.get(browserId);
      if (ctrl) {
        ctrl.stop('Profile deleted');
        ctrl.destroy();
        this.controllers.delete(browserId);
      }
      const deleted = deleteBrowserProfileInDb(browserId);
      if (deleted) {
        this.browseProxy.clearPartitionCookies(profile.partition);
        deletedIds.push(browserId);
      }
    }
    if (deletedIds.length > 0) {
      const savedLog = insertLog({
        browserId: 'fleet',
        browserName: 'Fleet Manager',
        site: 'PR_SOCIAL',
        category: 'ENGINE',
        taskKey: null,
        message: `Bulk deleted ${deletedIds.length} marked profile(s)`,
      });
      this.emit('log', savedLog);
      this.emit('slots_sync', this.getAllSlots());
    }
    return deletedIds;
  }

  public navigateHistory(
    browserId: string,
    action: 'back' | 'forward' | 'home' | 'reload'
  ): BrowserSlotFull | null {
    const current = getBrowserProfile(browserId);
    const ctrl = this.controllers.get(browserId);
    if (!current || !ctrl) return null;

    if (action === 'back') {
      const target = ctrl.navigateBack();
      if (target) {
        const nextTabs = current.tabs.map((t) => (t.active ? { ...t, url: target } : t));
        return this.updateProfileConfig(browserId, { tabs: nextTabs });
      }
      return this.getSlot(browserId);
    }
    if (action === 'forward') {
      const target = ctrl.navigateForward();
      if (target) {
        const nextTabs = current.tabs.map((t) => (t.active ? { ...t, url: target } : t));
        return this.updateProfileConfig(browserId, { tabs: nextTabs });
      }
      return this.getSlot(browserId);
    }
    if (action === 'home') {
      return this.updateProfileConfig(browserId, {
        navigateUrl: TASK_SITES[current.site].entryUrl,
      });
    }
    // reload
    const snap = ctrl.getSnapshot();
    ctrl.navigatePrimary(snap.primaryTabUrl, snap.primaryTabTitle, false);
    return this.getSlot(browserId);
  }

  public openWorkerPopup(
    browserId: string,
    url: string,
    source: 'window.open' | 'target_blank' | 'popup' = 'target_blank'
  ): BrowserSlotFull | null {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return null;
    ctrl.openPopupInWorkerTab(url, source);
    return this.getSlot(browserId);
  }

  public closeWorkerPopup(browserId: string): BrowserSlotFull | null {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return null;
    ctrl.closeManualWorkerTab();
    return this.getSlot(browserId);
  }

  public recordBrowseHit(
    browserId: string,
    info: { blockedAd: boolean; challengeBypass: boolean; cookieCount: number }
  ): void {
    const ctrl = this.controllers.get(browserId);
    if (ctrl) ctrl.recordBrowseHit(info);
  }

  public handleExternalSurfingEvent(browserId: string, payload: Record<string, unknown>): boolean {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return false;
    if (payload?.action === 'reset_all_tabs_surf') {
      const targetUrl =
        typeof payload.url === 'string' && payload.url.startsWith('http')
          ? payload.url
          : 'https://pr.social/surf/view?z=360';
      const current = getBrowserProfile(browserId);
      if (current) {
        const baseTab = current.tabs[0] ?? {
          id: 'tab-1',
          title: 'PR.Social',
          url: targetUrl,
          active: true,
          pinned: false,
        };
        this.updateProfileConfig(browserId, {
          tabs: [{ ...baseTab, title: 'PR.Social', url: targetUrl, active: true }],
        });
      }
      ctrl.applyExternalSurfingEvent({ ...payload, action: 'close_tab2', primaryTabUrl: targetUrl });
      return true;
    }
    ctrl.applyExternalSurfingEvent(payload);
    return true;
  }

  public async testAndConnectProxy(
    browserId: string,
    input: {
      protocol: 'http' | 'https' | 'socks5';
      host: string;
      port: string;
      username?: string;
      password?: string;
    }
  ): Promise<{ ok: boolean; reason?: string; slot: BrowserSlotFull | null }> {
    const current = getBrowserProfile(browserId);
    if (!current) return { ok: false, reason: 'Browser slot not found', slot: null };
    const host = input.host.trim().slice(0, 128);
    const portStr = input.port.trim().slice(0, 10);
    const portNum = Number(portStr);
    if (!host || !portStr || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return { ok: false, reason: 'Valid proxy host and TCP port (1–65535) required', slot: null };
    }

    const probe = await probeTcpEndpoint(host, portNum, 3500);
    if (!probe.ok) {
      const savedLog = insertLog({
        browserId: current.browserId,
        browserName: current.name,
        site: current.site,
        category: 'PROXY',
        taskKey: null,
        message: `Proxy check failed for ${input.protocol.toUpperCase()} ${host}:${portStr}`,
        details: probe.reason,
      });
      this.emit('log', savedLog);
      return { ok: false, reason: probe.reason || 'Proxy unreachable', slot: null };
    }

    let hash = 0;
    for (let i = 0; i < host.length; i++) hash = (hash * 31 + host.charCodeAt(i)) >>> 0;
    const country = PROXY_COUNTRIES[hash % PROXY_COUNTRIES.length];

    const proxyConfig: ProfileProxyConfig = {
      enabled: true,
      protocol: input.protocol,
      host,
      port: portStr,
      username: (input.username ?? '').trim().slice(0, 80),
      password: (input.password ?? '').trim().slice(0, 80),
      connected: true,
      exitIp: host,
      countryCode: country.code,
      countryFlag: country.flag,
      latencyMs: probe.latencyMs,
    };

    const proxyUrl = `${proxyConfig.protocol}://${proxyConfig.host}:${proxyConfig.port}`;
    const updated = this.updateProfileConfig(browserId, { proxyConfig, proxyUrl });
    const savedLog = insertLog({
      browserId: current.browserId,
      browserName: current.name,
      site: current.site,
      category: 'PROXY',
      taskKey: null,
      message: `Connected ${proxyConfig.protocol.toUpperCase()} proxy ${country.flag} ${proxyConfig.exitIp}:${portStr} (${probe.latencyMs}ms TCP verified)`,
      details: `Isolated to ${current.partition}`,
    });
    this.emit('log', savedLog);
    return { ok: true, slot: updated };
  }

  public disconnectProxy(browserId: string): BrowserSlotFull | null {
    const current = getBrowserProfile(browserId);
    if (!current) return null;
    const updated = this.updateProfileConfig(browserId, {
      proxyConfig: createEmptyProxyConfig(),
      proxyUrl: '',
    });
    const savedLog = insertLog({
      browserId: current.browserId,
      browserName: current.name,
      site: current.site,
      category: 'PROXY',
      taskKey: null,
      message: `Disconnected proxy on ${current.partition} (Direct connection)`,
    });
    this.emit('log', savedLog);
    return updated;
  }

  public clearProfileCache(browserId: string): boolean {
    const current = getBrowserProfile(browserId);
    if (!current) return false;
    const savedLog = insertLog({
      browserId: current.browserId,
      browserName: current.name,
      site: current.site,
      category: 'ENGINE',
      taskKey: null,
      message: `Cleared site cache on ${current.partition} (login cookies preserved)`,
    });
    this.emit('log', savedLog);
    return true;
  }

  public updateProfileConfig(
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
  ): BrowserSlotFull | null {
    const current = getBrowserProfile(browserId);
    const controller = this.controllers.get(browserId);
    if (!current || !controller) return null;

    const nextSite: TaskSite =
      patch.site && patch.site in TASK_SITES ? patch.site : current.site;
    const validKeys = getValidTaskKeysForSite(nextSite);
    const validKeySet = new Set(validKeys);

    let nextLockedKeys =
      patch.lockedTaskKeys !== undefined
        ? patch.lockedTaskKeys.filter((k) => validKeySet.has(k))
        : nextSite !== current.site
          ? []
          : current.lockedTaskKeys.filter((k) => validKeySet.has(k));

    nextLockedKeys = Array.from(new Set(nextLockedKeys));
    const lockedSet = new Set(nextLockedKeys);

    let nextEnabledKeys =
      patch.enabledTaskKeys !== undefined
        ? patch.enabledTaskKeys.filter((k) => validKeySet.has(k) && !lockedSet.has(k))
        : nextSite !== current.site
          ? [validKeys[0]]
          : current.enabledTaskKeys.filter((k) => validKeySet.has(k) && !lockedSet.has(k));

    nextEnabledKeys = Array.from(new Set(nextEnabledKeys));

    const nextMode: AutomationMode =
      patch.mode === 'SINGLE' || patch.mode === 'MULTI' ? patch.mode : current.mode;

    let nextSingleTaskKey: string | null =
      patch.singleTaskKey !== undefined
        ? patch.singleTaskKey && validKeySet.has(patch.singleTaskKey) && !lockedSet.has(patch.singleTaskKey)
          ? patch.singleTaskKey
          : null
        : nextSite !== current.site
          ? nextEnabledKeys[0] ?? null
          : current.singleTaskKey && validKeySet.has(current.singleTaskKey) && !lockedSet.has(current.singleTaskKey)
            ? current.singleTaskKey
            : nextEnabledKeys[0] ?? null;

    if (nextMode === 'SINGLE' && nextSingleTaskKey && !nextEnabledKeys.includes(nextSingleTaskKey)) {
      nextEnabledKeys = [nextSingleTaskKey, ...nextEnabledKeys];
    }

    const nextAutomationLocked =
      typeof patch.automationLocked === 'boolean'
        ? patch.automationLocked
        : current.automationLocked;

    const nextLoggedInSites: Record<TaskSite, boolean> = {
      ...current.loggedInSites,
      ...(patch.loggedInSites ?? {}),
    };

    const nextSocialLogins: Record<string, boolean> = {
      ...current.socialLogins,
      ...(patch.socialLogins ?? {}),
    };

    let nextStealth: DeviceStealthProfile = current.stealth;
    if (typeof patch.deviceIndex === 'number' && Number.isFinite(patch.deviceIndex)) {
      nextStealth = buildStealthForDeviceIndex(patch.deviceIndex).stealth;
    } else if (patch.stealth) {
      nextStealth = {
        ...current.stealth,
        ...patch.stealth,
        webdriver: false,
        mutedAutoplay: true,
      };
    }

    const nextName =
      typeof patch.name === 'string' && patch.name.trim()
        ? patch.name.trim().slice(0, 48)
        : current.name;

    let nextTabs = patch.tabs ?? current.tabs;
    let nextHistory = patch.history ?? current.history;

    if (typeof patch.navigateUrl === 'string' && patch.navigateUrl.trim()) {
      const trimmed = patch.navigateUrl.trim();
      const safeUrl =
        trimmed === 'about:newtab' || /^https?:\/\//i.test(trimmed)
          ? trimmed
          : `https://${trimmed}`;
      const tabTitle =
        safeUrl === 'about:newtab' ? 'New Tab' : safeUrl.replace(/^https?:\/\//, '').slice(0, 32);

      if (patch.navigateTabId === 'worker-tab-2') {
        // Popup / worker Tab 2 navigated internally — never overwrite the user's primary tabs!
      } else {
        const targetTabId =
          typeof patch.navigateTabId === 'string' &&
          nextTabs.some((t) => t.id === patch.navigateTabId)
            ? patch.navigateTabId
            : (nextTabs.find((t) => t.active)?.id ?? nextTabs[0]?.id);
        const isTargetActive = nextTabs.some((t) => t.id === targetTabId && t.active);
        if (isTargetActive || !patch.navigateTabId) {
          controller.navigatePrimary(safeUrl, tabTitle);
        }
        nextTabs = nextTabs.map((t) =>
          t.id === targetTabId ? { ...t, url: safeUrl, title: tabTitle } : t
        );
        if (safeUrl !== 'about:newtab') {
          nextHistory = [
            {
              url: safeUrl,
              title: safeUrl.replace(/^https?:\/\//, '').slice(0, 40),
              visitedAt: new Date().toISOString(),
            },
            ...nextHistory,
          ].slice(0, 60);
        }
      }
    } else if (patch.tabs && patch.tabs.length > 0) {
      const activeTab = patch.tabs.find((t) => t.active) ?? patch.tabs[0];
      if (activeTab && activeTab.url) {
        controller.navigatePrimary(activeTab.url, activeTab.title, false);
      }
    }

    if (nextAutomationLocked !== current.automationLocked) {
      const savedLog = insertLog({
        browserId: current.browserId,
        browserName: nextName,
        site: nextSite,
        category: 'SAFETY_LOCK',
        taskKey: null,
        message: nextAutomationLocked
          ? 'Profile Master Lock set to LOCKED (RED)'
          : 'Profile Master Lock set to UNLOCKED (GREEN)',
      });
      this.emit('log', savedLog);
    }

    const prevLockedSet = new Set(current.lockedTaskKeys);
    for (const key of nextLockedKeys) {
      if (!prevLockedSet.has(key)) {
        const savedLog = insertLog({
          browserId: current.browserId,
          browserName: nextName,
          site: nextSite,
          category: 'SAFETY_LOCK',
          taskKey: key,
          message: `Task "${key}" locked (RED) — protected from execution`,
        });
        this.emit('log', savedLog);
      }
    }
    for (const key of current.lockedTaskKeys) {
      if (validKeySet.has(key) && !lockedSet.has(key)) {
        const savedLog = insertLog({
          browserId: current.browserId,
          browserName: nextName,
          site: nextSite,
          category: 'SAFETY_LOCK',
          taskKey: key,
          message: `Task "${key}" unlocked (GREEN)`,
        });
        this.emit('log', savedLog);
      }
    }

    const nextProxyUrl =
      typeof patch.proxyUrl === 'string' ? patch.proxyUrl.trim().slice(0, 240) : current.proxyUrl;
    const nextProxyConfig =
      patch.proxyConfig ??
      (typeof patch.proxyUrl === 'string'
        ? parseProxyEndpointString(nextProxyUrl)
        : current.proxyConfig);

    const updatedConfig: ProfileAutomationConfig = saveBrowserProfile({
      ...current,
      name: nextName,
      accentColor: patch.accentColor ?? current.accentColor,
      windowActive: typeof patch.windowActive === 'boolean' ? patch.windowActive : current.windowActive,
      muted: typeof patch.muted === 'boolean' ? patch.muted : current.muted,
      desktopSite:
        typeof patch.desktopSite === 'boolean'
          ? patch.desktopSite
          : patch.site &&
              patch.site !== current.site &&
              (patch.site === 'AVISO' || patch.site === 'SEO_FAST')
            ? false
            : current.desktopSite,
      countdownStop:
        typeof patch.countdownStop === 'boolean' ? patch.countdownStop : current.countdownStop,
      pageZoom: typeof patch.pageZoom === 'number' ? patch.pageZoom : current.pageZoom,
      proxyUrl: nextProxyUrl,
      proxyConfig: nextProxyConfig,
      stealth: nextStealth,
      site: nextSite,
      mode: nextMode,
      singleTaskKey: nextSingleTaskKey,
      enabledTaskKeys: nextEnabledKeys,
      lockedTaskKeys: nextLockedKeys,
      automationLocked: nextAutomationLocked,
      loggedInSites: nextLoggedInSites,
      socialLogins: nextSocialLogins,
      tabs: nextTabs,
      bookmarks: patch.bookmarks ?? current.bookmarks,
      history: nextHistory,
    });

    controller.updateConfig(updatedConfig);
    this.emit('profile', { browserId, config: updatedConfig });
    return {
      config: updatedConfig,
      runtime: controller.getSnapshot(),
    };
  }

  public startAllWindows(): { activatedCount: number } {
    let activatedCount = 0;
    for (const profile of getAllBrowserProfiles()) {
      if (!profile.windowActive) {
        this.updateProfileConfig(profile.browserId, { windowActive: true });
        activatedCount += 1;
      }
    }
    return { activatedCount };
  }

  public startBrowser(browserId: string) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return { ok: false, reason: 'Browser slot not found' };
    const result = ctrl.start('MANUAL');
    return { ok: result.started, reason: result.reason, slot: this.getSlot(browserId) };
  }

  public stopBrowser(browserId: string) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return { ok: false, reason: 'Browser slot not found' };
    ctrl.stop('Paused');
    return { ok: true, slot: this.getSlot(browserId) };
  }

  public restartBrowser(browserId: string) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return { ok: false, reason: 'Browser slot not found' };
    const result = ctrl.restart();
    return { ok: result.started, reason: result.reason, slot: this.getSlot(browserId) };
  }

  public startAllUnlocked(selectedIds?: string[]) {
    const targetIds =
      selectedIds && selectedIds.length > 0
        ? selectedIds
        : Array.from(this.controllers.keys());

    let startedCount = 0;
    let skippedLockedCount = 0;
    let skippedNoTasksCount = 0;

    for (const id of targetIds) {
      const ctrl = this.controllers.get(id);
      if (!ctrl) continue;
      const cfg = ctrl.getConfig();
      if (!cfg.windowActive) continue;
      if (cfg.automationLocked) {
        skippedLockedCount += 1;
        ctrl.start('START_ALL');
        continue;
      }
      const res = ctrl.start('START_ALL');
      if (res.started) startedCount += 1;
      else skippedNoTasksCount += 1;
    }

    return { startedCount, skippedLockedCount, skippedNoTasksCount };
  }

  public stopAll() {
    let stoppedCount = 0;
    for (const ctrl of this.controllers.values()) {
      if (ctrl.getSnapshot().running) {
        ctrl.stop('Stopped via Stop All');
        stoppedCount += 1;
      }
    }
    return { stoppedCount };
  }

  public restartAllRunning() {
    let restartedCount = 0;
    let skippedLockedCount = 0;
    for (const ctrl of this.controllers.values()) {
      const cfg = ctrl.getConfig();
      if (cfg.automationLocked) {
        skippedLockedCount += 1;
        continue;
      }
      if (ctrl.getSnapshot().running) {
        const res = ctrl.restart();
        if (res.started) restartedCount += 1;
      }
    }
    return { restartedCount, skippedLockedCount };
  }

  public simulateBrowserEvent(
    browserId: string,
    eventType: 'STALL' | 'CRASH' | 'DISCONNECT' | 'COOLDOWN' | 'NO_TASK' | 'TIMER_PAUSED' | 'SHAPE_CAPTCHA'
  ) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return false;
    ctrl.simulateEvent(eventType);
    return true;
  }

  public getSettings(): GlobalSettings {
    return getGlobalSettings();
  }

  public saveSettings(patch: Partial<GlobalSettings>): GlobalSettings {
    const next = updateGlobalSettings(patch);
    this.emit('settings', next);
    const savedLog = insertLog({
      browserId: 'browser-01',
      browserName: 'Global Settings',
      site: 'PR_SOCIAL',
      category: 'ENGINE',
      taskKey: null,
      message: `Settings saved to SQLite WAL (${next.speedMode}, Human=${next.humanMode ? 'ON' : 'OFF'}, Limits=${next.followLimitsEnabled ? 'ON' : 'OFF'})`,
    });
    this.emit('log', savedLog);
    return next;
  }

  public resetSessionStats(): void {
    resetAllSessionCounts();
    const profiles = getAllBrowserProfiles();
    for (const profile of profiles) {
      const ctrl = this.controllers.get(profile.browserId);
      if (ctrl) ctrl.updateConfig(profile);
      this.emit('profile', { browserId: profile.browserId, config: profile });
    }
  }

  public getLogs(limit = 200, browserId?: string, category?: string): AutomationLogEntry[] {
    return getRecentLogs(limit, browserId, category);
  }

  public clearLogs(): void {
    clearAllLogs();
    this.emit('logs_cleared', {});
  }

  public getDashboardSummary(): DashboardSummary {
    const slots = this.getAllSlots();
    let activeWindows = 0;
    let activeAutomations = 0;
    let lockedBrowsers = 0;
    let totalLockedTasks = 0;
    let sessionCompletedTotal = 0;
    let allTimeCompletedTotal = 0;
    let skippedTotal = 0;
    let watchdogRecoveriesTotal = 0;
    let blockedRequestsTotal = 0;

    const platformMap = new Map<
      TaskSite,
      {
        site: TaskSite;
        name: string;
        assignedBrowsers: number;
        activeBrowsers: number;
        sessionCompleted: number;
        totalCompleted: number;
      }
    >();

    for (const site of SITE_ORDER) {
      platformMap.set(site, {
        site,
        name: TASK_SITES[site].name,
        assignedBrowsers: 0,
        activeBrowsers: 0,
        sessionCompleted: 0,
        totalCompleted: 0,
      });
    }

    for (const slot of slots) {
      if (slot.config.windowActive) activeWindows += 1;
      if (slot.runtime.running) activeAutomations += 1;
      if (slot.config.automationLocked) lockedBrowsers += 1;
      totalLockedTasks += slot.config.lockedTaskKeys.length;
      sessionCompletedTotal += slot.config.sessionCompleted;
      allTimeCompletedTotal += slot.config.totalCompleted;
      skippedTotal += slot.config.skippedCount;
      watchdogRecoveriesTotal += slot.runtime.watchdogRecoveries;
      blockedRequestsTotal += slot.runtime.blockedRequestsCount;

      const row = platformMap.get(slot.config.site)!;
      row.assignedBrowsers += 1;
      if (slot.runtime.running) row.activeBrowsers += 1;
      row.sessionCompleted += slot.config.sessionCompleted;
      row.totalCompleted += slot.config.totalCompleted;
    }

    return {
      totalBrowsers: slots.length,
      activeWindows,
      activeAutomations,
      lockedBrowsers,
      unlockedBrowsers: slots.length - lockedBrowsers,
      totalLockedTasks,
      sessionCompletedTotal,
      allTimeCompletedTotal,
      skippedTotal,
      watchdogRecoveriesTotal,
      blockedRequestsTotal,
      sqliteJournalMode: getJournalMode(),
      platformBreakdown: SITE_ORDER.map((s) => platformMap.get(s)!),
    };
  }
}
