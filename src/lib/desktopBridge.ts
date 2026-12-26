import type { GlobalSettings, ProfileAutomationConfig } from '../../shared/types.ts';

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
