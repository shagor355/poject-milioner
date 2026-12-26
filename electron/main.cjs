/**
 * 24moneybd - Multi Mobile Browser Pro
 * Windows 11 Native Electron Desktop Main Process (CommonJS, zero-transpile).
 *
 * - Auto-boots the embedded Express + SQLite WAL backend on 127.0.0.1:3000.
 * - Configures every profile's `<webview>` as a REAL Android Mobile Chrome 131 engine
 *   with 720×1600 HD+ mobile emulation (`360×800 @ 2x DPR`), touch screen, and isolated
 *   Chromium storage partition (`persist:browser-01`, `persist:browser-02`, ...).
 * - Preserves 100% compatibility with YouTube, Google, Instagram, PR.Social, Aviso,
 *   SEO-Fast, VBoost, VKTarget, and Cloudflare/reCAPTCHA/hCaptcha.
 */
'use strict';

const { app, BrowserWindow, ipcMain, session, webContents } = require('electron');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const PORT = Number(process.env.PORT || 3000);
const APP_URL = `http://127.0.0.1:${PORT}`;
const ROOT_DIR = path.resolve(__dirname, '..');

const CHALLENGE_BYPASS_PATTERNS = [
  'challenges.cloudflare.com',
  'turnstile',
  'recaptcha',
  'hcaptcha.com',
  '/cdn-cgi/challenge-platform',
  'accounts.google.com',
  'youtube.com',
  'googlevideo.com',
  'ytimg.com',
  'instagram.com',
  'cdninstagram.com',
  'fbcdn.net',
];

const AD_TRACKER_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'popads.net',
  'propellerads.com',
  'exoclick.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
];

const DEFAULT_MOBILE_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.135 Mobile Safari/537.36';

const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {import('node:child_process').ChildProcess | null} */
let backendProc = null;

// Strictly scoped per-partition runtime configs (keyed by `persist:browser-XX`)
const partitionConfigs = new Map();
const configuredSessions = new Set();

function isValidPartition(partition) {
  return typeof partition === 'string' && /^persist:browser-\d{1,5}$/.test(partition);
}

function isProtectedMediaOrChallengeUrl(url) {
  const lower = String(url || '').toLowerCase();
  return CHALLENGE_BYPASS_PATTERNS.some((p) => lower.includes(p));
}

function pingBackend() {
  return new Promise((resolve) => {
    const req = http.get(`${APP_URL}/api/bootstrap`, { timeout: 1200 }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureBackendRunning() {
  if (await pingBackend()) {
    return;
  }

  const fs = require('node:fs');
  const isWin = process.platform === 'win32';
  const bundledServer = path.join(ROOT_DIR, 'dist-server', 'server.mjs');
  const appDataDir = app.isPackaged
    ? path.join(app.getPath('userData'), 'data')
    : path.join(ROOT_DIR, 'data');
  const appDistDir = path.join(ROOT_DIR, 'dist');

  const useBundled = process.env.ELECTRON_DEV !== '1' && fs.existsSync(bundledServer);
  const sharedEnv = {
    ...process.env,
    PORT: String(PORT),
    NODE_ENV: process.env.ELECTRON_DEV === '1' ? 'development' : 'production',
    ELECTRON_DESKTOP: '1',
    APP_DATA_DIR: appDataDir,
    APP_DIST_DIR: appDistDir,
  };

  if (useBundled) {
    backendProc = spawn(process.execPath, [bundledServer], {
      cwd: ROOT_DIR,
      env: {
        ...sharedEnv,
        ELECTRON_RUN_AS_NODE: '1',
      },
      stdio: 'inherit',
      windowsHide: true,
    });
  } else {
    backendProc = spawn(isWin ? 'npx.cmd' : 'npx', ['tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: sharedEnv,
      stdio: 'inherit',
      shell: isWin,
    });
  }

  backendProc.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[24moneybd] Backend server exited with code ${code}`);
    }
    backendProc = null;
  });

  for (let i = 0; i < 60; i++) {
    if (await pingBackend()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Local automation backend failed to start on port ' + PORT);
}

function applyMobileDeviceEmulation(contents, desktopSite) {
  try {
    if (desktopSite) {
      contents.disableDeviceEmulation();
    } else {
      // Exact Android 411dp mobile density on 720x1600 HD+ screen (411x914 CSS @ 1.75x DPR)
      contents.enableDeviceEmulation({
        screenPosition: 'mobile',
        screenSize: { width: 411, height: 914 },
        viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: 1.75,
        viewSize: { width: 411, height: 914 },
        scale: 1,
      });
    }
  } catch {}
}

async function applyPartitionConfig(payload) {
  if (!payload || !isValidPartition(payload.partition)) {
    throw new Error('Invalid partition identifier');
  }
  const partition = payload.partition;
  const ses = session.fromPartition(partition);

  const prev = partitionConfigs.get(partition) || {};
  const next = {
    partition,
    browserId: payload.browserId || partition.replace(/^persist:/, ''),
    userAgent: payload.desktopSite
      ? DESKTOP_CHROME_UA
      : payload.userAgent || prev.userAgent || DEFAULT_MOBILE_CHROME_UA,
    desktopSite: Boolean(payload.desktopSite),
    adBlockerEnabled:
      typeof payload.adBlockerEnabled === 'boolean' ? payload.adBlockerEnabled : true,
    liteModeEnabled: Boolean(payload.liteModeEnabled),
    proxyEnabled: Boolean(payload.proxyEnabled),
    proxyProtocol: payload.proxyProtocol || 'socks5',
    proxyHost: String(payload.proxyHost || '').trim(),
    proxyPort: String(payload.proxyPort || '').trim(),
    proxyUsername: String(payload.proxyUsername || ''),
    proxyPassword: String(payload.proxyPassword || ''),
  };
  partitionConfigs.set(partition, next);

  // 1. Apply authentic Android Mobile Chrome User-Agent (zero "Electron" token)
  ses.setUserAgent(next.userAgent, 'en-US,en;q=0.9');

  // 2. Apply strictly isolated proxy to THIS partition only
  if (next.proxyEnabled && next.proxyHost && next.proxyPort) {
    const scheme = ['http', 'https', 'socks5'].includes(next.proxyProtocol)
      ? next.proxyProtocol
      : 'socks5';
    await ses.setProxy({
      proxyRules: `${scheme}://${next.proxyHost}:${next.proxyPort}`,
      proxyBypassRules: '<local>',
    });
  } else {
    await ses.setProxy({ proxyRules: 'direct://' });
  }

  // 3. Attach per-session request filter & clean mobile Client Hints once
  if (!configuredSessions.has(partition)) {
    configuredSessions.add(partition);

    ses.webRequest.onBeforeSendHeaders({ urls: ['*://*/*'] }, (details, callback) => {
      const cfg = partitionConfigs.get(partition);
      const headers = { ...details.requestHeaders };
      if (cfg) {
        headers['User-Agent'] = cfg.userAgent;
        headers['Sec-CH-UA'] =
          '"Chromium";v="131", "Google Chrome";v="131", "Not?A_Brand";v="99"';
        headers['Sec-CH-UA-Mobile'] = cfg.desktopSite ? '?0' : '?1';
        headers['Sec-CH-UA-Platform'] = cfg.desktopSite ? '"Windows"' : '"Android"';
      }
      callback({ requestHeaders: headers });
    });

    ses.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
      const cfg = partitionConfigs.get(partition);
      if (!cfg || isProtectedMediaOrChallengeUrl(details.url)) {
        callback({ cancel: false });
        return;
      }

      const lower = details.url.toLowerCase();
      if (cfg.adBlockerEnabled && AD_TRACKER_DOMAINS.some((d) => lower.includes(d))) {
        callback({ cancel: true });
        return;
      }

      callback({ cancel: false });
    });

    // 3b. Promote session-only cookies to 30-day persistent cookies so social logins survive app restart & reboot
    const promotingKeys = new Set();
    ses.cookies.on('changed', (_event, cookie, cause, removed) => {
      if (removed || !cookie || !cookie.session || cookie.expirationDate || !cookie.value) return;
      if (cause === 'overwrite' || cause === 'expired' || cause === 'expired-overwrite') return;

      const domainClean = String(cookie.domain || '').replace(/^\./, '');
      if (!domainClean) return;
      const dedupeKey = `${domainClean}|${cookie.path || '/'}|${cookie.name}`;
      if (promotingKeys.has(dedupeKey)) return;
      promotingKeys.add(dedupeKey);
      setTimeout(() => promotingKeys.delete(dedupeKey), 4000);

      const url = `${cookie.secure ? 'https' : 'http'}://${domainClean}${cookie.path || '/'}`;
      const thirtyDaysSec = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
      const nextCookie = {
        url,
        name: cookie.name,
        value: cookie.value,
        path: cookie.path || '/',
        secure: Boolean(cookie.secure),
        httpOnly: Boolean(cookie.httpOnly),
        expirationDate: thirtyDaysSec,
      };
      if (cookie.domain && cookie.domain.startsWith('.')) {
        nextCookie.domain = cookie.domain;
      }
      if (cookie.sameSite && cookie.sameSite !== 'unspecified') {
        nextCookie.sameSite = cookie.sameSite;
      }
      ses.cookies.set(nextCookie).catch(() => {});
    });
  }

  // 4. Update any live <webview> guest currently attached to this partition
  for (const wc of webContents.getAllWebContents()) {
    if (wc.getType() === 'webview' && wc.session === ses) {
      try {
        wc.setUserAgent(next.userAgent);
        applyMobileDeviceEmulation(wc, next.desktopSite);
      } catch {}
    }
  }

  return { ok: true, partition };
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1620,
    height: 980,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#070A11',
    title: '24moneybd - Multi Mobile Browser Pro',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  // Prevent main shell itself from opening external popup windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Intercept every <webview> attachment BEFORE its first network request
  mainWindow.webContents.on('will-attach-webview', (_event, webPreferences, params) => {
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.backgroundThrottling = false;
    webPreferences.preload = path.join(__dirname, 'webview-preload.cjs');

    const partition = params.partition;
    if (isValidPartition(partition) && !partitionConfigs.has(partition)) {
      const browserId = partition.replace(/^persist:/, '');
      const ua = params.useragent || DEFAULT_MOBILE_CHROME_UA;
      void applyPartitionConfig({
        partition,
        browserId,
        userAgent: ua,
        desktopSite: false,
        adBlockerEnabled: true,
        liteModeEnabled: false,
        proxyEnabled: false,
      });
    }
  });

  mainWindow.loadURL(APP_URL).catch((err) => {
    console.error('[24moneybd] Failed to load UI:', err);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Chromium flags: Captcha-safe stealth (`navigator.webdriver = false`), muted autoplay, zero bg throttling
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('enable-features', 'NetworkService,NetworkServiceInProcess');

// Handle per-partition proxy username/password authentication cleanly without browser dialogs
app.on('login', (event, wc, _request, authInfo, callback) => {
  if (!authInfo.isProxy) return;
  const ses = wc.session;
  for (const cfg of partitionConfigs.values()) {
    if (session.fromPartition(cfg.partition) === ses && cfg.proxyUsername) {
      event.preventDefault();
      callback(cfg.proxyUsername, cfg.proxyPassword || '');
      return;
    }
  }
});

// Configure EVERY native Chromium <webview> created for any profile slot
app.on('web-contents-created', (_event, contents) => {
  if (contents.getType() !== 'webview') return;

  contents.setBackgroundThrottling(false);

  // Match this webview's isolated partition config
  let matchedCfg = null;
  for (const cfg of partitionConfigs.values()) {
    if (session.fromPartition(cfg.partition) === contents.session) {
      matchedCfg = cfg;
      break;
    }
  }

  const ua = matchedCfg?.userAgent || DEFAULT_MOBILE_CHROME_UA;
  try {
    contents.setUserAgent(ua);
  } catch {}
  applyMobileDeviceEmulation(contents, Boolean(matchedCfg?.desktopSite));

  // Route 100% of window.open / target="_blank" popups into Tab 2 of THAT SAME profile
  contents.setWindowOpenHandler(({ url, disposition }) => {
    if (/^https?:\/\//i.test(url) && mainWindow && !mainWindow.isDestroyed()) {
      let matchedBrowserId = '';
      for (const cfg of partitionConfigs.values()) {
        if (session.fromPartition(cfg.partition) === contents.session) {
          matchedBrowserId = cfg.browserId;
          break;
        }
      }
      if (matchedBrowserId) {
        mainWindow.webContents.send('desktop:webview-popup', {
          browserId: matchedBrowserId,
          url,
          source: disposition === 'new-window' ? 'window.open' : 'target_blank',
        });
      }
    }
    return { action: 'deny' };
  });
});

// IPC API exposed safely via preload.cjs
ipcMain.handle('desktop:info', () => ({
  isElectron: true,
  platform: process.platform,
  electronVersion: process.versions.electron,
  chromeVersion: process.versions.chrome,
  webviewPreloadUrl: `file://${path.join(__dirname, 'webview-preload.cjs').replace(/\\/g, '/')}`,
}));

ipcMain.handle('partition:configure', async (_ev, payload) => applyPartitionConfig(payload));

ipcMain.handle('partition:clear-cache', async (_ev, partition) => {
  if (!isValidPartition(partition)) {
    throw new Error('Invalid partition identifier');
  }
  const ses = session.fromPartition(partition);
  await ses.clearCache(); // Preserves cookies, LocalStorage, and IndexedDB logins
  return { ok: true };
});

app.whenReady().then(async () => {
  try {
    await ensureBackendRunning();
    createMainWindow();
  } catch (err) {
    console.error('[24moneybd] Fatal desktop bootstrap error:', err);
    app.quit();
  }
});

async function flushAllPartitionCookies() {
  const tasks = [];
  for (const part of configuredSessions) {
    try {
      const ses = session.fromPartition(part);
      tasks.push(ses.cookies.flushStore().catch(() => {}));
    } catch {}
  }
  await Promise.all(tasks);
}

// Periodically flush all partition cookie jars to disk so unexpected power-off never drops logins
const cookieFlushInterval = setInterval(() => {
  void flushAllPartitionCookies();
}, 30000);

app.on('window-all-closed', () => {
  clearInterval(cookieFlushInterval);
  void flushAllPartitionCookies().finally(() => {
    if (backendProc) {
      try {
        backendProc.kill();
      } catch {}
      backendProc = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
});

let isQuittingAfterFlush = false;
app.on('before-quit', (event) => {
  clearInterval(cookieFlushInterval);
  if (!isQuittingAfterFlush && configuredSessions.size > 0) {
    event.preventDefault();
    isQuittingAfterFlush = true;
    void flushAllPartitionCookies().finally(() => {
      if (backendProc) {
        try {
          backendProc.kill();
        } catch {}
        backendProc = null;
      }
      app.quit();
    });
    return;
  }
  if (backendProc) {
    try {
      backendProc.kill();
    } catch {}
    backendProc = null;
  }
});
