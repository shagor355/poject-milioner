import type {
  BrowserSlotFull,
  DeviceStealthProfile,
  GlobalSettings,
  ProfileAutomationConfig,
  TaskSite,
} from '../../shared/types.ts';

export interface DesktopInfo {
  isElectron: boolean;
  platform: string;
  electronVersion: string;
  chromeVersion: string;
  webviewPreloadUrl: string;
}

export interface DesktopPartitionPayload {
  partition: string;
  browserId: string;
  site?: TaskSite;
  stealth?: DeviceStealthProfile;
  userAgent: string;
  desktopSite: boolean;
  adBlockerEnabled: boolean;
  liteModeEnabled: boolean;
  proxyEnabled: boolean;
  proxyProtocol: string;
  proxyHost: string;
  proxyPort: string;
  proxyUsername: string;
  proxyPassword: string;
}

export interface DesktopBridgeApi {
  isElectron: boolean;
  webviewPreloadUrl?: string;
  getInfo: () => Promise<DesktopInfo>;
  configurePartition: (payload: DesktopPartitionPayload) => Promise<{ ok: boolean; partition: string }>;
  clearPartitionCache: (partition: string) => Promise<{ ok: boolean }>;
  onWebviewPopup: (
    cb: (data: { browserId: string; url: string; source: 'window.open' | 'target_blank' | 'popup' }) => void
  ) => () => void;
  registerWebview?: (payload: {
    browserId: string;
    tabKey: string;
    webContentsId: number;
    isPrimary?: boolean;
  }) => Promise<{ ok: boolean }>;
  unregisterWebview?: (payload: {
    browserId: string;
    tabKey: string;
    webContentsId?: number;
  }) => Promise<{ ok: boolean }>;
  syncSurfingAutomation?: (payload: {
    slots: BrowserSlotFull[];
    settings: GlobalSettings | null;
  }) => Promise<{ ok: boolean }>;
  findInPage?: (payload: {
    browserId: string;
    query: string;
    forward?: boolean;
    findNext?: boolean;
  }) => Promise<{ activeMatchOrdinal: number; matches: number }>;
  stopFindInPage?: (browserId: string) => Promise<{ ok: boolean }>;
  openAuthWindow?: (payload: {
    browserId: string;
    partition: string;
    url: string;
  }) => Promise<{ ok: boolean; reused?: boolean; error?: string }>;
  syncChromeCookies?: (payload: {
    browserId: string;
    partition: string;
    watch?: boolean;
  }) => Promise<{ ok: boolean; syncedCount: number; hasInstagramAuth: boolean }>;
  onAuthWindowDone?: (
    cb: (data: { browserId: string; url: string; loggedIn: boolean; cloudflareCleared?: boolean }) => void
  ) => () => void;
  onChromeCookiesSynced?: (
    cb: (data: { browserId: string; syncedCount: number; hasInstagramAuth: boolean }) => void
  ) => () => void;
}

declare global {
  interface Window {
    desktopBridge?: DesktopBridgeApi;
  }
}

export function isElectronDesktop(): boolean {
  return typeof window !== 'undefined' && Boolean(window.desktopBridge?.isElectron);
}

let cachedInfoPromise: Promise<DesktopInfo | null> | null = null;

export function getDesktopInfo(): Promise<DesktopInfo | null> {
  if (!isElectronDesktop() || !window.desktopBridge) {
    return Promise.resolve(null);
  }
  if (!cachedInfoPromise) {
    cachedInfoPromise = window.desktopBridge.getInfo().catch(() => null);
  }
  return cachedInfoPromise;
}

export async function syncPartitionToElectron(
  config: ProfileAutomationConfig,
  settings?: GlobalSettings | null
): Promise<void> {
  if (!isElectronDesktop() || !window.desktopBridge) return;
  const ua = config.stealth.customUserAgent || config.stealth.userAgent;
  await window.desktopBridge
    .configurePartition({
      partition: config.partition,
      browserId: config.browserId,
      site: config.site,
      stealth: config.stealth,
      userAgent: ua,
      desktopSite: config.desktopSite,
      adBlockerEnabled: settings?.adBlockerEnabled ?? true,
      liteModeEnabled: settings?.liteModeEnabled ?? false,
      proxyEnabled: Boolean(config.proxyConfig?.enabled && config.proxyConfig?.connected),
      proxyProtocol: config.proxyConfig?.protocol || 'socks5',
      proxyHost: config.proxyConfig?.host || '',
      proxyPort: config.proxyConfig?.port || '',
      proxyUsername: config.proxyConfig?.username || '',
      proxyPassword: config.proxyConfig?.password || '',
    })
    .catch(() => {});
}

export async function clearElectronPartitionCache(partition: string): Promise<void> {
  if (!isElectronDesktop() || !window.desktopBridge) return;
  await window.desktopBridge.clearPartitionCache(partition).catch(() => {});
}

export async function syncSurfingToElectron(
  slots: BrowserSlotFull[],
  settings: GlobalSettings | null
): Promise<void> {
  if (!isElectronDesktop() || !window.desktopBridge?.syncSurfingAutomation) return;
  await window.desktopBridge.syncSurfingAutomation({ slots, settings }).catch(() => {});
}
