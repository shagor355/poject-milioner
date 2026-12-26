import type { GlobalSettings, ProfileAutomationConfig } from '../shared/types.ts';

export const CHALLENGE_BYPASS_PATTERNS = [
  'challenges.cloudflare.com',
  'turnstile',
  'recaptcha',
  'hcaptcha.com',
  '/cdn-cgi/challenge-platform',
  'accounts.google.com/v3/signin',
];

export const AD_TRACKER_PATTERNS = [
  '*://*.doubleclick.net/*',
  '*://*.googlesyndication.com/*',
  '*://*.googleadservices.com/*',
  '*://*.googletagmanager.com/*',
  '*://*.google-analytics.com/*',
  '*://*.popads.net/*',
  '*://*.propellerads.com/*',
  '*://*.exoclick.com/*',
  '*://*.taboola.com/*',
  '*://*.outbrain.com/*',
  '*://*.criteo.com/*',
];

export const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function isChallengeUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return CHALLENGE_BYPASS_PATTERNS.some((p) => lower.includes(p));
}

/**
 * Document-start Captcha-Safe SessionStorage Persistence Mirror.
 * - Zero destructive prototype overrides on Canvas, WebGL, Navigator, or Screen.
 * - Skips execution completely on Cloudflare Turnstile, reCAPTCHA, hCaptcha, and auth challenges.
 * - Clears mirror automatically when navigating to explicit logout URLs.
 */
export function buildSessionStorageMirrorScript(partition: string): string {
  const key = JSON.stringify(`__24mb_ss_mirror__:${partition}`);
  const bypassList = JSON.stringify(CHALLENGE_BYPASS_PATTERNS);
  return `
(() => {
  const href = String(window.location.href || '');
  if (!/^https?:\\/\\//i.test(href)) return;
  const lower = href.toLowerCase();
  const bypass = ${bypassList};
  if (bypass.some((p) => lower.includes(p))) return;

  const MIRROR_KEY = ${key};
  if (/\\b(logout|signout|sign-out|log-out)\\b/i.test(lower)) {
    try { localStorage.removeItem(MIRROR_KEY); } catch {}
    return;
  }

  try {
    const existing = localStorage.getItem(MIRROR_KEY);
    if (existing) {
      const parsed = JSON.parse(existing);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.length > 0 && !sessionStorage.getItem(k)) {
            sessionStorage.setItem(k, v);
          }
        }
      }
    }
  } catch {}

  const mirrorNow = () => {
    try {
      const snapshot = {};
      let count = 0;
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (!k) continue;
        const v = sessionStorage.getItem(k);
        if (v && v.length > 0) {
          snapshot[k] = v;
          count++;
        }
      }
      if (count > 0) localStorage.setItem(MIRROR_KEY, JSON.stringify(snapshot));
    } catch {}
  };

  window.addEventListener('pagehide', mirrorNow);
  window.addEventListener('beforeunload', mirrorNow);
  setInterval(mirrorNow, 4000);
})();
`;
}

export interface ElectronSessionLike {
  setUserAgent: (ua: string, acceptLanguages?: string) => void;
  setProxy: (cfg: { proxyRules: string; proxyBypassRules?: string }) => Promise<void>;
  clearCache: () => Promise<void>;
  webRequest: {
    onBeforeRequest: (
      filter: { urls: string[] },
      listener: (
        details: { url: string; resourceType: string },
        cb: (resp: { cancel?: boolean }) => void
      ) => void
    ) => void;
  };
}

/**
 * Configures a strictly isolated Chromium session partition (`persist:browser-XX`).
 * Cookies, LocalStorage, IndexedDB, Cache, Service Workers, Proxy, and UA stay 100% scoped here.
 */
export async function configureIsolatedPartition(
  ses: ElectronSessionLike,
  profile: ProfileAutomationConfig,
  settings: GlobalSettings
): Promise<void> {
  const ua = profile.desktopSite
    ? DESKTOP_USER_AGENT
    : profile.stealth.customUserAgent || profile.stealth.userAgent;

  ses.setUserAgent(ua, 'en-US,en;q=0.9');

  // Strict per-partition proxy binding
  if (profile.proxyConfig?.enabled && profile.proxyConfig.host && profile.proxyConfig.port) {
    const scheme = profile.proxyConfig.protocol || 'socks5';
    const proxyRules = `${scheme}://${profile.proxyConfig.host}:${profile.proxyConfig.port}`;
    await ses.setProxy({ proxyRules, proxyBypassRules: '<local>' });
  } else {
    await ses.setProxy({ proxyRules: 'direct://' });
  }

  // Request-level Ad & Tracker Blocker + Lite Mode (strictly skips challenge/captcha URLs)
  ses.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
    if (isChallengeUrl(details.url)) {
      callback({ cancel: false });
      return;
    }
    if (settings.adBlockerEnabled) {
      const lower = details.url.toLowerCase();
      const blocked =
        lower.includes('doubleclick.net') ||
        lower.includes('googlesyndication.com') ||
        lower.includes('google-analytics.com') ||
        lower.includes('popads.net') ||
        lower.includes('propellerads.com') ||
        lower.includes('exoclick.com');
      if (blocked) {
        callback({ cancel: true });
        return;
      }
    }
    if (settings.liteModeEnabled && (details.resourceType === 'font' || details.resourceType === 'media')) {
      if (!details.url.includes('youtube.com') && !details.url.includes('googlevideo.com')) {
        callback({ cancel: true });
        return;
      }
    }
    callback({ cancel: false });
  });
}

/**
 * Clears site HTTP cache for a single profile while keeping all login cookies & IndexedDB intact.
 */
export async function clearSiteCacheKeepingLogins(ses: ElectronSessionLike): Promise<void> {
  await ses.clearCache();
}
