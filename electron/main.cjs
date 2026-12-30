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

const { app, BrowserWindow, Menu, crashReporter, dialog, ipcMain, powerSaveBlocker, session, webContents } = require('electron');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { PrSocialSurfEngine } = require('./prSocialSurfEngine.cjs');
const { MultiPlatformEngine } = require('./multiPlatformEngine.cjs');
const { INSPECT_CLOUDFLARE_WIDGET_SCRIPT } = require('./prSocialDomScripts.cjs');
const {
  isAndroidMobileSite,
  buildAndroidIdentity,
  buildAndroidMainWorldInjectionScript,
} = require('./androidStealth.cjs');

let PORT = Number(process.env.PORT || 3000);
let APP_URL = `http://127.0.0.1:${PORT}`;
const ROOT_DIR = path.resolve(__dirname, '..');
const CHROME_VERSION = process.versions.chrome || '131.0.0.0';
const CHROME_MAJOR = CHROME_VERSION.split('.')[0] || '131';
const WEBVIEW_PRELOAD_URL = pathToFileURL(path.join(__dirname, 'webview-preload.cjs')).toString();

function writeStartupLog(line) {
  try {
    const logDir = app.getPath('userData');
    fs.mkdirSync(logDir, { recursive: true });
    fs.appendFileSync(path.join(logDir, 'desktop-startup.log'), `[${new Date().toISOString()}] ${line}\n`);
  } catch {}
}

function showFatalErrorDialog(title, err) {
  const msg = err && err.stack ? err.stack : String(err);
  writeStartupLog(`${title}: ${msg}`);
  console.error(`[24moneybd] ${title}:`, err);
  try {
    dialog.showErrorBox(
      title,
      `${msg}\n\nLog: ${path.join(app.getPath('userData'), 'desktop-startup.log')}`
    );
  } catch {}
}

writeStartupLog(`main.cjs starting (electron=${process.versions.electron}, node=${process.versions.node}, packaged=${app.isPackaged})`);

try {
  crashReporter.start({
    productName: '24moneybd - Multi Mobile Browser Pro',
    companyName: '24moneybd',
    submitURL: '',
    uploadToServer: false,
    ignoreSystemCrashHandler: false,
  });
} catch {}

process.on('uncaughtException', (err) => {
  showFatalErrorDialog('24moneybd - Unexpected Error', err);
});

process.on('unhandledRejection', (reason) => {
  const msg = reason && reason.stack ? reason.stack : String(reason);
  writeStartupLog(`unhandledRejection: ${msg}`);
  console.error('[24moneybd] unhandledRejection:', reason);
});

// Keep real Windows Hardware GPU & Chromium Sandbox active so Cloudflare Turnstile (WebGL + sandbox)
// and Google/Instagram logins pass. Auto-fallback to software compositing ONLY if GPU crashes 2+ times.
const GPU_FALLBACK_FLAG_PATH = path.join(app.getPath('userData'), 'gpu-fallback.flag');
let gpuCrashCount = 0;
if (process.env.FORCE_SW_GPU === '1' || fs.existsSync(GPU_FALLBACK_FLAG_PATH)) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
  writeStartupLog('GPU software fallback active');
}
app.commandLine.appendSwitch(
  'disable-features',
  'CalculateNativeWinOcclusion,IntensiveWakeUpThrottling,OptOutOfFrameSinkVisibility'
);

app.on('child-process-gone', (_event, details) => {
  writeStartupLog(`child-process-gone: type=${details.type} reason=${details.reason} exitCode=${details.exitCode}`);
  if (details.type === 'GPU' && details.reason !== 'clean-exit') {
    gpuCrashCount++;
    if (gpuCrashCount >= 2) {
      try {
        fs.mkdirSync(app.getPath('userData'), { recursive: true });
        fs.writeFileSync(GPU_FALLBACK_FLAG_PATH, new Date().toISOString(), 'utf8');
      } catch {}
    }
  }
});

const CHALLENGE_BYPASS_PATTERNS = [
  'challenges.cloudflare.com',
  'cloudflare.com',
  'cloudflareinsights.com',
  'turnstile',
  'recaptcha',
  'hcaptcha.com',
  '/cdn-cgi/',
  'google.com',
  'accounts.google.com',
  'mail.google.com',
  'drive.google.com',
  'gstatic.com',
  'googleapis.com',
  'youtube.com',
  'accounts.youtube.com',
  'consent.youtube.com',
  'youtu.be',
  'googlevideo.com',
  'ytimg.com',
  'ggpht.com',
  'instagram.com',
  'cdninstagram.com',
  'igsonar.com',
  'facebook.com',
  'facebook.net',
  'fbcdn.net',
  'fbsbx.com',
  'fb.com',
  'meta.com',
  'threads.net',
  'recaptcha.net',
  'pki.goog',
  'messenger.com',
  'vk.com',
  'id.vk.com',
  'oauth.vk.com',
  'vk.ru',
  'userapi.com',
  'vk-cdn.net',
  'pr.social',
  'aviso.bz',
  'seo-fast.top',
  'vboost.ru',
  'vktarget.ru',
  'turboabonnes.com',
  'x.com',
  'twitter.com',
  'tiktok.com',
  'reddit.com',
  'ok.ru',
  'telegram.org',
  't.me',
  'appleid.apple.com',
];

const AD_TRACKER_DOMAINS = [
  'popads.net',
  'propellerads.com',
  'exoclick.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'doubleclick.net',
  'googlesyndication.com',
  'google-analytics.com',
  'googletagmanager.com',
  'mc.yandex.ru',
  'an.yandex.ru',
  'adnxs.com',
];

const DESKTOP_CHROME_UA =
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`;

const DEFAULT_MOBILE_CHROME_UA = DESKTOP_CHROME_UA;

function alignUaToEmbeddedChrome(rawUa, desktopSite, site, stealth) {
  if (!desktopSite && isAndroidMobileSite(site)) {
    const identity = buildAndroidIdentity(
      { site, desktopSite: false, stealth: { ...(stealth || {}), customUserAgent: rawUa } },
      CHROME_VERSION
    );
    if (identity?.userAgent) return identity.userAgent;
  }
  // All other platforms match the real Windows Chromium runtime (Win32 + Windows userAgentData + Hardware WebGL)
  return DESKTOP_CHROME_UA;
}

function findHeaderKey(headers, targetLower) {
  if (!headers) return null;
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === targetLower) return key;
  }
  return null;
}

function isOAuthPopupUrl(url) {
  const lower = String(url || '').toLowerCase();
  return (
    lower.includes('accounts.google.com/') ||
    lower.includes('myaccount.google.com/') ||
    lower.includes('accounts.youtube.com/') ||
    lower.includes('id.vk.com/') ||
    lower.includes('oauth.vk.com/') ||
    lower.includes('login.vk.com/') ||
    lower.includes('facebook.com/dialog/oauth') ||
    lower.includes('facebook.com/login') ||
    lower.includes('m.facebook.com/login') ||
    (lower.includes('facebook.com/v') && lower.includes('/dialog/oauth')) ||
    lower.includes('api.instagram.com/oauth') ||
    lower.includes('instagram.com/oauth') ||
    lower.includes('instagram.com/accounts/') ||
    lower.includes('instagram.com/challenge/') ||
    lower.includes('accountscenter.instagram.com/') ||
    lower.includes('accountscenter.facebook.com/') ||
    lower.includes('accounts.meta.com/') ||
    lower.includes('auth.meta.com/') ||
    lower.includes('oauth.telegram.org') ||
    lower.includes('appleid.apple.com/auth')
  );
}

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {import('node:child_process').ChildProcess | null} */
let backendProc = null;
/** @type {{ close: () => Promise<void> } | null} */
let inProcessBackend = null;

const surfEngine = new PrSocialSurfEngine({
  port: PORT,
  getPort: () => PORT,
  getMainWindow: () => mainWindow,
});

const multiEngine = new MultiPlatformEngine({
  port: PORT,
  getPort: () => PORT,
  getMainWindow: () => mainWindow,
  isSurfEngineOwning: (cfg, runtime) => surfEngine.isSurfingAllowed(cfg, runtime),
});

surfEngine.setSurfYieldCheck((cfg, runtime) => multiEngine.shouldYieldToSurfEngine(cfg, runtime));
multiEngine.onYieldToSurf = (browserId) => {
  const snap = multiEngine.getSlotSnapshot(browserId);
  if (snap) surfEngine.syncState([snap]);
};
surfEngine.onSurfYieldExpired = (browserId) => {
  const snap = surfEngine.getSlotSnapshot(browserId);
  if (snap) multiEngine.syncState([snap]);
};

let powerSaveBlockerId = null;

function syncPowerSaveBlocker(enabled) {
  try {
    if (enabled) {
      if (powerSaveBlockerId === null || !powerSaveBlocker.isStarted(powerSaveBlockerId)) {
        powerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
      }
    } else if (powerSaveBlockerId !== null) {
      if (powerSaveBlocker.isStarted(powerSaveBlockerId)) {
        powerSaveBlocker.stop(powerSaveBlockerId);
      }
      powerSaveBlockerId = null;
    }
  } catch {}
}

const blockedBatchCounts = new Map();
let blockedBatchTimer = null;

function flushBlockedBatches() {
  blockedBatchTimer = null;
  for (const [browserId, count] of blockedBatchCounts.entries()) {
    if (count > 0) {
      void multiEngine.postEvent(browserId, { action: 'blocked_ads', count });
    }
  }
  blockedBatchCounts.clear();
}

function recordPartitionBlockedRequest(browserId) {
  if (!browserId) return;
  blockedBatchCounts.set(browserId, (blockedBatchCounts.get(browserId) || 0) + 1);
  if (!blockedBatchTimer) {
    blockedBatchTimer = setTimeout(flushBlockedBatches, 1500);
  }
}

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

let lastPingError = '';

function pingBackend(targetPort = PORT, allowBootstrapFallback = false) {
  const probePath = allowBootstrapFallback ? '/api/bootstrap' : '/api/health';
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: '127.0.0.1',
        port: targetPort,
        path: probePath,
        timeout: 2500,
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          if (body.length < 262144) body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            lastPingError = `HTTP ${res.statusCode} on ${probePath}`;
            resolve(false);
            return;
          }
          try {
            const parsed = JSON.parse(body);
            if (allowBootstrapFallback) {
              resolve(Boolean(parsed && Array.isArray(parsed.slots) && parsed.systemStats));
            } else {
              resolve(Boolean(parsed && parsed.ok === true && parsed.app === '24moneybd'));
            }
          } catch (err) {
            lastPingError = `JSON parse failed (${body.length} bytes): ${err && err.message ? err.message : err}`;
            resolve(false);
          }
        });
      }
    );
    req.on('error', (err) => {
      lastPingError = err && err.code ? `${err.code}: ${err.message}` : String(err);
      resolve(false);
    });
    req.on('timeout', () => {
      lastPingError = `Request timeout (2500ms) on 127.0.0.1:${targetPort}${probePath}`;
      req.destroy();
      resolve(false);
    });
  });
}

function isTcpPortFreeOnHost(port, host) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(false));
    srv.once('listening', () => {
      srv.close(() => resolve(true));
    });
    srv.listen(port, host);
  });
}

async function isTcpPortFree(port) {
  const [freeLoopback, freeAny] = await Promise.all([
    isTcpPortFreeOnHost(port, '127.0.0.1'),
    isTcpPortFreeOnHost(port, '0.0.0.0'),
  ]);
  return freeLoopback && freeAny;
}

function allocateFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const freePort = addr && typeof addr === 'object' ? addr.port : 3000;
      srv.close(() => resolve(freePort));
    });
  });
}

async function ensureBackendRunning() {
  if (inProcessBackend) {
    return;
  }

  if (!app.isPackaged && (await pingBackend(PORT, true))) {
    APP_URL = `http://127.0.0.1:${PORT}`;
    writeStartupLog(`Attached to existing dev backend on port ${PORT}`);
    return;
  }

  if (!(await isTcpPortFree(PORT))) {
    PORT = await allocateFreePort();
    APP_URL = `http://127.0.0.1:${PORT}`;
    writeStartupLog(`Default port busy; switched to free port ${PORT}`);
  }

  const isWin = process.platform === 'win32';
  const bundledServer = path.join(ROOT_DIR, 'dist-server', 'server.mjs');
  const appDataDir = app.isPackaged
    ? path.join(app.getPath('userData'), 'data')
    : path.join(ROOT_DIR, 'data');
  const appDistDir = path.join(ROOT_DIR, 'dist');

  fs.mkdirSync(appDataDir, { recursive: true });

  const useBundled = process.env.ELECTRON_DEV !== '1' && fs.existsSync(bundledServer);
  if (useBundled) {
    process.env.PORT = String(PORT);
    process.env.NODE_ENV = 'production';
    process.env.ELECTRON_DESKTOP = '1';
    process.env.ELECTRON_IN_PROCESS = '1';
    process.env.APP_DATA_DIR = appDataDir;
    process.env.APP_DIST_DIR = appDistDir;

    writeStartupLog(`Booting bundled backend in-process ${bundledServer} on port ${PORT}`);
    const serverMod = await import(pathToFileURL(bundledServer).href);
    if (typeof serverMod.startServer !== 'function') {
      throw new Error('Bundled server module is missing startServer() export.');
    }
    inProcessBackend = await serverMod.startServer(PORT);
    APP_URL = `http://127.0.0.1:${inProcessBackend.port || PORT}`;
    writeStartupLog(`In-process backend listening on ${APP_URL}`);
    return;
  }

  const sharedEnv = {
    ...process.env,
    PORT: String(PORT),
    NODE_ENV: 'development',
    ELECTRON_DESKTOP: '1',
    APP_DATA_DIR: appDataDir,
    APP_DIST_DIR: appDistDir,
  };

  let backendExited = false;
  let backendExitCode = null;
  let backendOutput = '';

  const appendOut = (chunk) => {
    const text = String(chunk || '');
    backendOutput = (backendOutput + text).slice(-4000);
    if (text.trim()) writeStartupLog(`[backend] ${text.trim()}`);
  };

  writeStartupLog(`Spawning dev backend server.ts on port ${PORT}`);
  backendProc = spawn(isWin ? 'npx.cmd' : 'npx', ['tsx', path.join(ROOT_DIR, 'server.ts')], {
    cwd: ROOT_DIR,
    env: sharedEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: isWin,
    windowsHide: true,
  });

  backendProc.stdout?.on('data', appendOut);
  backendProc.stderr?.on('data', appendOut);

  backendProc.on('error', (err) => {
    backendExited = true;
    appendOut(`spawn error: ${err.message}`);
  });

  backendProc.on('exit', (code) => {
    backendExited = true;
    backendExitCode = code;
    if (code !== 0 && code !== null) {
      writeStartupLog(`Backend exited early with code ${code}`);
      console.error(`[24moneybd] Backend server exited with code ${code}`);
    }
    backendProc = null;
  });

  lastPingError = '';
  for (let i = 0; i < 60; i++) {
    if (await pingBackend(PORT, false)) return;
    if (backendExited) {
      throw new Error(
        `Backend exited (code ${backendExitCode}) on port ${PORT}.\n\n${backendOutput || 'No console output'}`
      );
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  if (backendProc) {
    try {
      backendProc.kill();
    } catch {}
    backendProc = null;
  }
  throw new Error(
    `Local automation backend failed to respond on port ${PORT}.\nPing detail: ${lastPingError || 'none'}\n\n${backendOutput || ''}`
  );
}

const domReadyWebviews = new WeakSet();
const partitionApplyQueues = new Map();
const lastAppliedProxyRules = new Map();

function applyMobileDeviceEmulation(contents, desktopSite) {
  // Note: 411dp Android viewport scaling is handled reliably via webview.setZoomFactor(fitScale)
  // + Android Mobile UA + Sec-CH-UA-Mobile Client Hints.
  // Calling enableDeviceEmulation with viewSize {0,0} or prior to dom-ready crashes Chromium 148+
  // (Electron 45) natively in C++ on Windows. Only enable DevTools metrics override when explicitly
  // requested AND after dom-ready with positive non-zero dimensions.
  if (process.env.ENABLE_DEVICE_EMULATION !== '1') return;
  if (!contents || contents.isDestroyed() || !domReadyWebviews.has(contents)) return;
  try {
    if (desktopSite) {
      contents.disableDeviceEmulation();
    } else {
      contents.enableDeviceEmulation({
        screenPosition: 'mobile',
        screenSize: { width: 411, height: 914 },
        viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: 1.75,
        viewSize: { width: 411, height: 914 },
        fitToView: false,
        scale: 1,
      });
    }
  } catch {}
}

function applyPartitionConfig(payload) {
  if (!payload || !isValidPartition(payload.partition)) {
    return Promise.reject(new Error('Invalid partition identifier'));
  }
  const partition = payload.partition;
  const prevQueue = partitionApplyQueues.get(partition) || Promise.resolve();
  const nextTask = prevQueue
    .catch(() => {})
    .then(() => applyPartitionConfigSerial(payload));
  partitionApplyQueues.set(partition, nextTask);
  return nextTask;
}

const androidEmulationState = new WeakMap();

async function syncAndroidEmulationForWebContents(wc, cfg, allowDeviceMetrics = false) {
  if (!wc || wc.isDestroyed()) return;
  const identity = cfg?.androidIdentity || null;
  const prevState = androidEmulationState.get(wc) || null;
  const isDomReady = domReadyWebviews.has(wc);

  if (!identity) {
    if (!prevState) return;
    try {
      const dbg = wc.debugger;
      if (dbg && dbg.isAttached()) {
        if (prevState.scriptId) {
          await dbg.sendCommand('Page.removeScriptToEvaluateOnNewDocument', {
            identifier: prevState.scriptId,
          }).catch(() => {});
        }
        await dbg.sendCommand('Emulation.clearDeviceMetricsOverride').catch(() => {});
        await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});
        await dbg.sendCommand('Emulation.setUserAgentOverride', {
          userAgent: DESKTOP_CHROME_UA,
          acceptLanguage: 'en-US,en;q=0.9',
          platform: 'Win32',
        }).catch(() => {});
        if (prevState.attachedByUs && dbg.isAttached()) {
          try {
            dbg.detach();
          } catch {}
        }
      }
      wc.setUserAgent(DESKTOP_CHROME_UA, 'en-US,en;q=0.9');
    } catch {}
    androidEmulationState.delete(wc);
    return;
  }

  const needsMetrics = Boolean(allowDeviceMetrics && isDomReady);
  if (
    prevState &&
    prevState.signature === identity.signature &&
    (!needsMetrics || prevState.metricsApplied)
  ) {
    return;
  }

  try {
    wc.setUserAgent(identity.userAgent, 'en-US,en;q=0.9');
    const dbg = wc.debugger;
    let attachedByUs = Boolean(prevState?.attachedByUs);
    if (!dbg.isAttached()) {
      dbg.attach('1.3');
      attachedByUs = true;
    }

    const signatureChanged = !prevState || prevState.signature !== identity.signature;
    let scriptId = prevState?.scriptId || null;

    if (signatureChanged) {
      await dbg.sendCommand('Emulation.setTouchEmulationEnabled', {
        enabled: true,
        maxTouchPoints: identity.maxTouchPoints,
      }).catch(() => {});

      await dbg.sendCommand('Emulation.setUserAgentOverride', {
        userAgent: identity.userAgent,
        acceptLanguage: 'en-US,en;q=0.9',
        platform: identity.platform,
        userAgentMetadata: {
          brands: identity.brands,
          fullVersionList: identity.fullVersionList,
          fullVersion: identity.chromeVersion,
          platform: identity.osPlatform,
          platformVersion: identity.platformVersion,
          architecture: identity.architecture,
          bitness: identity.bitness,
          model: identity.model,
          mobile: true,
          wow64: false,
        },
      }).catch(() => {});

      await dbg.sendCommand('Page.enable').catch(() => {});
      if (scriptId) {
        await dbg.sendCommand('Page.removeScriptToEvaluateOnNewDocument', {
          identifier: scriptId,
        }).catch(() => {});
        scriptId = null;
      }

      const scriptSource = buildAndroidMainWorldInjectionScript(identity);
      if (scriptSource) {
        const added = await dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument', {
          source: scriptSource,
        }).catch(() => null);
        scriptId = added?.identifier || null;
        if (isDomReady) {
          await dbg.sendCommand('Runtime.evaluate', {
            expression: scriptSource,
            silent: true,
          }).catch(() => {});
        }
      }
    }

    let metricsApplied = Boolean(prevState?.metricsApplied && !signatureChanged);
    if (needsMetrics) {
      await dbg.sendCommand('Emulation.setDeviceMetricsOverride', {
        width: Math.max(360, Number(identity.viewportWidth) || 411),
        height: Math.max(640, Number(identity.viewportHeight) || 914),
        deviceScaleFactor: Math.max(1.5, Number(identity.dpr) || 2),
        mobile: true,
        dontSetVisibleSize: true,
        screenWidth: Math.max(360, Number(identity.viewportWidth) || 411),
        screenHeight: Math.max(640, Number(identity.viewportHeight) || 914),
        screenOrientation: {
          type: 'portraitPrimary',
          angle: 0,
        },
      }).catch(() => {});
      metricsApplied = true;
    }

    androidEmulationState.set(wc, {
      signature: identity.signature,
      scriptId,
      attachedByUs,
      metricsApplied,
    });
  } catch {}
}

function buildResolvedPartitionConfig(payload, prev = {}) {
  const partition = payload.partition;
  const desktopSite = Boolean(payload.desktopSite);
  const site = payload.site || prev.site || 'PR_SOCIAL';
  const stealth = payload.stealth && typeof payload.stealth === 'object' ? payload.stealth : prev.stealth || null;
  const rawUa = desktopSite
    ? DESKTOP_CHROME_UA
    : payload.userAgent || prev.userAgent || DEFAULT_MOBILE_CHROME_UA;
  const androidIdentity = buildAndroidIdentity(
    {
      site,
      desktopSite,
      stealth: { ...(stealth || {}), customUserAgent: rawUa },
    },
    CHROME_VERSION
  );

  return {
    partition,
    browserId: payload.browserId || partition.replace(/^persist:/, ''),
    site,
    stealth,
    androidIdentity,
    userAgent: androidIdentity
      ? androidIdentity.userAgent
      : alignUaToEmbeddedChrome(rawUa, desktopSite, site, stealth),
    desktopSite,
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
}

function ensureSessionHooks(partition, ses) {
  if (configuredSessions.has(partition)) return;
  configuredSessions.add(partition);

  ses.webRequest.onBeforeSendHeaders({ urls: ['*://*/*'] }, (details, callback) => {
    const cfg = partitionConfigs.get(partition);
    const headers = { ...details.requestHeaders };
    if (cfg) {
      const uaKey = findHeaderKey(headers, 'user-agent');
      if (!uaKey) {
        headers['User-Agent'] = cfg.userAgent;
      } else if (headers[uaKey] !== cfg.userAgent) {
        headers[uaKey] = cfg.userAgent;
      }

      if (cfg.androidIdentity) {
        const aid = cfg.androidIdentity;
        const chUaKey = findHeaderKey(headers, 'sec-ch-ua');
        headers[chUaKey || 'Sec-CH-UA'] = aid.secChUa;
        const chMobileKey = findHeaderKey(headers, 'sec-ch-ua-mobile');
        headers[chMobileKey || 'Sec-CH-UA-Mobile'] = aid.secChUaMobile;
        const chPlatformKey = findHeaderKey(headers, 'sec-ch-ua-platform');
        headers[chPlatformKey || 'Sec-CH-UA-Platform'] = aid.secChUaPlatform;

        const chFullKey = findHeaderKey(headers, 'sec-ch-ua-full-version-list');
        if (chFullKey) headers[chFullKey] = aid.secChUaFullVersionList;
        const chPlatVerKey = findHeaderKey(headers, 'sec-ch-ua-platform-version');
        if (chPlatVerKey) headers[chPlatVerKey] = aid.secChUaPlatformVersion;
        const chModelKey = findHeaderKey(headers, 'sec-ch-ua-model');
        if (chModelKey) headers[chModelKey] = aid.secChUaModel;
        const chArchKey = findHeaderKey(headers, 'sec-ch-ua-arch');
        if (chArchKey) headers[chArchKey] = '"arm"';
        const chBitnessKey = findHeaderKey(headers, 'sec-ch-ua-bitness');
        if (chBitnessKey) headers[chBitnessKey] = '"64"';
        const chWow64Key = findHeaderKey(headers, 'sec-ch-ua-wow64');
        if (chWow64Key) headers[chWow64Key] = '?0';
        const chFormFactorsKey = findHeaderKey(headers, 'sec-ch-ua-form-factors');
        if (chFormFactorsKey) headers[chFormFactorsKey] = '"Mobile"';
      } else {
        // Keep HTTP Sec-CH-UA* 100% consistent with JS navigator.userAgentData for Windows profiles;
        // only strip any explicit Electron/app token if Chromium emits one.
        const chUaKey = findHeaderKey(headers, 'sec-ch-ua');
        if (chUaKey && typeof headers[chUaKey] === 'string' && /electron|24moneybd/i.test(headers[chUaKey])) {
          headers[chUaKey] = `"Chromium";v="${CHROME_MAJOR}", "Not(A:Brand";v="24"`;
        }
        const chUaFullKey = findHeaderKey(headers, 'sec-ch-ua-full-version-list');
        if (
          chUaFullKey &&
          typeof headers[chUaFullKey] === 'string' &&
          /electron|24moneybd/i.test(headers[chUaFullKey])
        ) {
          headers[chUaFullKey] = `"Chromium";v="${CHROME_VERSION}", "Not(A:Brand";v="24.0.0.0"`;
        }
        const chMobileKey = findHeaderKey(headers, 'sec-ch-ua-mobile');
        if (chMobileKey && headers[chMobileKey] !== '?0') {
          headers[chMobileKey] = '?0';
        }
        const chPlatformKey = findHeaderKey(headers, 'sec-ch-ua-platform');
        if (chPlatformKey && headers[chPlatformKey] !== '"Windows"') {
          headers[chPlatformKey] = '"Windows"';
        }
      }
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
    const blockedByAdGuard =
      cfg.adBlockerEnabled && AD_TRACKER_DOMAINS.some((d) => lower.includes(d));
    const blockedByLiteMode =
      cfg.liteModeEnabled &&
      (details.resourceType === 'font' ||
        details.resourceType === 'ping' ||
        details.resourceType === 'cspReport');

    if (blockedByAdGuard || blockedByLiteMode) {
      recordPartitionBlockedRequest(cfg.browserId);
      callback({ cancel: true });
      return;
    }

    callback({ cancel: false });
  });

  // Allow safe playback permissions (fullscreen, mediaKeySystem) and deny stalling prompts
  try {
    ses.setPermissionRequestHandler((_wc, permission, callback) => {
      const allowList = new Set([
        'fullscreen',
        'mediaKeySystem',
        'pointerLock',
        'clipboard-sanitized-write',
        'storage-access',
        'top-level-storage-access',
      ]);
      callback(allowList.has(permission));
    });
  } catch {}

  // Promote non-auth session cookies to 30-day persistent cookies ONLY on non-challenge/non-social-auth
  // domains, and NEVER mutate CHIPS partitioned (`partitionKey`) or `__Host-`/`__Secure-` cookies.
  const NO_COOKIE_MUTATION_SUFFIXES = [
    'google.com',
    'gstatic.com',
    'googleapis.com',
    'recaptcha.net',
    'youtube.com',
    'instagram.com',
    'facebook.com',
    'facebook.net',
    'fbcdn.net',
    'fbsbx.com',
    'meta.com',
    'threads.net',
    'cloudflare.com',
    'pr.social',
    'hcaptcha.com',
    'tiktok.com',
    'x.com',
    'twitter.com',
    'vk.com',
    'vk.ru',
  ];
  const promotingKeys = new Set();
  ses.cookies.on('changed', (_event, cookie, cause, removed) => {
    if (removed || !cookie || !cookie.session || cookie.expirationDate || !cookie.value) return;
    if (cause === 'overwrite' || cause === 'expired' || cause === 'expired-overwrite') return;
    if (cookie.partitionKey || cookie.sameSite === 'no_restriction') return;

    const nameStr = String(cookie.name || '');
    if (nameStr.startsWith('__Host-') || nameStr.startsWith('__Secure-')) return;

    const domainClean = String(cookie.domain || '').replace(/^\./, '').toLowerCase();
    if (!domainClean) return;
    if (
      NO_COOKIE_MUTATION_SUFFIXES.some(
        (sfx) => domainClean === sfx || domainClean.endsWith(`.${sfx}`)
      )
    ) {
      return;
    }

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

async function applyPartitionConfigSerial(payload) {
  const partition = payload.partition;
  const ses = session.fromPartition(partition);

  const prev = partitionConfigs.get(partition) || {};
  const next = buildResolvedPartitionConfig(payload, prev);
  const prevWasAndroid = Boolean(prev.androidIdentity);
  const nextIsAndroid = Boolean(next.androidIdentity);
  const identityModeChanged =
    prevWasAndroid !== nextIsAndroid ||
    (nextIsAndroid && prev.androidIdentity?.signature !== next.androidIdentity?.signature);

  partitionConfigs.set(partition, next);

  // 1. Apply profile User-Agent (Real Android Mobile Chrome for Aviso/SEO-Fast, Desktop Chrome for others)
  ses.setUserAgent(next.userAgent, 'en-US,en;q=0.9');

  // 2. Attach per-session request filter, Client-Hints alignment, and cookie preservation SYNCHRONOUSLY
  //    before any async setProxy() call so the very first guest navigation is clean.
  ensureSessionHooks(partition, ses);

  // 3. Apply strictly isolated proxy to THIS partition only (avoid redundant resets on identical rule)
  const targetProxyRule =
    next.proxyEnabled && next.proxyHost && next.proxyPort
      ? `${['http', 'https', 'socks5'].includes(next.proxyProtocol) ? next.proxyProtocol : 'socks5'}://${next.proxyHost}:${next.proxyPort}`
      : 'direct://';

  if (lastAppliedProxyRules.get(partition) !== targetProxyRule) {
    lastAppliedProxyRules.set(partition, targetProxyRule);
    if (targetProxyRule === 'direct://') {
      await ses.setProxy({ proxyRules: 'direct://' });
    } else {
      await ses.setProxy({
        proxyRules: targetProxyRule,
        proxyBypassRules: '<local>',
      });
    }
  }

  // 4. Update EVERY live <webview> guest on this partition immediately (even while initial load is in flight)
  for (const wc of webContents.getAllWebContents()) {
    if (!wc.isDestroyed() && wc.getType() === 'webview' && wc.session === ses) {
      try {
        wc.setWebRTCIPHandlingPolicy(
          next.proxyEnabled ? 'disable_non_proxied_udp' : 'default'
        );
        wc.setUserAgent(next.userAgent, 'en-US,en;q=0.9');
        const isReady = domReadyWebviews.has(wc);
        if (isReady) {
          applyMobileDeviceEmulation(wc, next.desktopSite);
        }
        const syncTask = syncAndroidEmulationForWebContents(wc, next, isReady);
        if (identityModeChanged && isReady) {
          const curUrl = String(wc.getURL() || '');
          if (/^https?:\/\//i.test(curUrl)) {
            void syncTask.finally(() => {
              try {
                if (!wc.isDestroyed() && !wc.isLoadingMainFrame()) {
                  wc.reloadIgnoringCache();
                }
              } catch {}
            });
          }
        }
      } catch {}
    }
  }

  return { ok: true, partition };
}

let attachLogCount = 0;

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
      sandbox: false,
      webviewTag: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [`--webview-preload=${WEBVIEW_PRELOAD_URL}`],
    },
  });

  try {
    mainWindow.webContents.setBackgroundThrottling(false);
  } catch {}

  // Prevent main shell itself from opening external popup windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Intercept every <webview> attachment BEFORE its first network request
  mainWindow.webContents.on('will-attach-webview', (_event, webPreferences, params) => {
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.plugins = true;
    webPreferences.backgroundThrottling = false;
    webPreferences.preload = path.join(__dirname, 'webview-preload.cjs');

    if (attachLogCount < 3) {
      attachLogCount++;
      writeStartupLog(`will-attach-webview #${attachLogCount}: partition=${params.partition || 'none'}`);
    }

    const partition = params.partition;
    if (isValidPartition(partition) && !partitionConfigs.has(partition)) {
      const browserId = partition.replace(/^persist:/, '');
      const hasAndroidAttr = Boolean(params.useragent && /android/i.test(params.useragent));
      const preliminarySite = hasAndroidAttr ? 'AVISO' : 'PR_SOCIAL';
      const ua = alignUaToEmbeddedChrome(params.useragent || DEFAULT_MOBILE_CHROME_UA, false, preliminarySite);
      const prelimPayload = {
        partition,
        browserId,
        site: preliminarySite,
        userAgent: ua,
        desktopSite: false,
        adBlockerEnabled: true,
        liteModeEnabled: false,
        proxyEnabled: false,
      };
      // Register HTTP header & UA hooks SYNCHRONOUSLY before request #1 leaves Chromium
      const prelimResolved = buildResolvedPartitionConfig(prelimPayload, {});
      partitionConfigs.set(partition, prelimResolved);
      try {
        const ses = session.fromPartition(partition);
        ses.setUserAgent(prelimResolved.userAgent, 'en-US,en;q=0.9');
        ensureSessionHooks(partition, ses);
      } catch {}
      void applyPartitionConfig(prelimPayload);
    }
  });

  mainWindow.webContents.on('did-attach-webview', (_event, guestWc) => {
    if (attachLogCount <= 3) {
      writeStartupLog(`did-attach-webview id=${guestWc.id}`);
    }
    try {
      for (const cfg of partitionConfigs.values()) {
        if (session.fromPartition(cfg.partition) === guestWc.session && cfg.androidIdentity) {
          guestWc.setUserAgent(cfg.userAgent, 'en-US,en;q=0.9');
          void syncAndroidEmulationForWebContents(guestWc, cfg, false);
          break;
        }
      }
    } catch {}
    guestWc.on('render-process-gone', (_ev, details) => {
      if (details.reason !== 'clean-exit') {
        writeStartupLog(`webview[${guestWc.id}] render-process-gone: ${details.reason} (${details.exitCode})`);
      }
    });
  });

  mainWindow.once('ready-to-show', () => {
    writeStartupLog('Main window ready-to-show');
  });

  mainWindow.webContents.once('did-finish-load', () => {
    writeStartupLog(`Main window did-finish-load (${APP_URL})`);
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    if (errorCode === -3) return;
    writeStartupLog(`Main window did-fail-load (${errorCode}): ${errorDescription} -> ${validatedURL}`);
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    writeStartupLog(`Main window render-process-gone: ${details.reason} (${details.exitCode})`);
    if (details.reason !== 'clean-exit') {
      showFatalErrorDialog(
        '24moneybd - Renderer Crash',
        new Error(`Renderer terminated (${details.reason}, exitCode=${details.exitCode})`)
      );
    }
  });

  mainWindow.loadURL(APP_URL).catch((err) => {
    writeStartupLog(`Failed to load UI (${APP_URL}): ${err && err.message ? err.message : err}`);
    console.error('[24moneybd] Failed to load UI:', err);
  });

  // Stop active <webview> guests cleanly before closing to avoid Windows OOPiF teardown crashes
  mainWindow.on('close', () => {
    writeStartupLog('Main window closing - stopping active webviews');
    try {
      for (const wc of webContents.getAllWebContents()) {
        if (!wc.isDestroyed() && wc.getType() === 'webview') {
          wc.stop();
        }
      }
    } catch {}
  });

  mainWindow.on('closed', () => {
    writeStartupLog('Main window closed');
    mainWindow = null;
  });
}

// Chromium flags: Captcha-safe stealth (`navigator.webdriver = false`), muted autoplay, zero bg throttling
app.userAgentFallback = DEFAULT_MOBILE_CHROME_UA;
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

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

  try {
    contents.setBackgroundThrottling(false);
  } catch {}

  const findMatchedCfg = () => {
    for (const cfg of partitionConfigs.values()) {
      if (session.fromPartition(cfg.partition) === contents.session) {
        return cfg;
      }
    }
    return null;
  };

  contents.on('did-start-navigation', (_ev, _url, _isInPlace, isMainFrame) => {
    if (!isMainFrame || contents.isDestroyed()) return;
    const matchedCfg = findMatchedCfg();
    if (matchedCfg?.androidIdentity) {
      try {
        contents.setUserAgent(matchedCfg.userAgent, 'en-US,en;q=0.9');
      } catch {}
      void syncAndroidEmulationForWebContents(contents, matchedCfg, false);
    }
  });

  contents.on('did-finish-load', () => {
    if (contents.isDestroyed()) return;
    try {
      contents.setBackgroundThrottling(false);
    } catch {}
  });

  contents.on('dom-ready', () => {
    if (contents.isDestroyed()) return;
    domReadyWebviews.add(contents);
    const matchedCfg = findMatchedCfg();
    const ua = matchedCfg?.userAgent || DEFAULT_MOBILE_CHROME_UA;
    try {
      contents.setBackgroundThrottling(false);
      contents.setUserAgent(ua, 'en-US,en;q=0.9');
      contents.setWebRTCIPHandlingPolicy(
        matchedCfg?.proxyEnabled ? 'disable_non_proxied_udp' : 'default'
      );
    } catch {}
    applyMobileDeviceEmulation(contents, Boolean(matchedCfg?.desktopSite));
    if (matchedCfg?.androidIdentity) {
      void syncAndroidEmulationForWebContents(contents, matchedCfg, true);
    }
  });

  const resolveBrowserId = () => {
    for (const cfg of partitionConfigs.values()) {
      if (session.fromPartition(cfg.partition) === contents.session) {
        return cfg.browserId;
      }
    }
    return '';
  };

  // Allow OAuth popups (Continue with Google / Facebook) with window.opener intact;
  // route regular target="_blank" / window.open links into Tab 2 of THAT SAME profile
  contents.setWindowOpenHandler(({ url, disposition }) => {
    if (/^https?:\/\//i.test(url)) {
      const matchedBrowserId = resolveBrowserId();
      const autoActive = Boolean(matchedBrowserId && multiEngine.isSessionActive(matchedBrowserId));
      if (isOAuthPopupUrl(url) && !(autoActive && /instagram\.com/i.test(url))) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 460,
            height: 760,
            parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
            autoHideMenuBar: true,
            backgroundColor: '#070A11',
            webPreferences: {
              session: contents.session,
              nodeIntegration: false,
              contextIsolation: true,
              sandbox: true,
            },
          },
        };
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (matchedBrowserId) {
          surfEngine.notePopupIntercepted(matchedBrowserId);
          multiEngine.notePopupIntercepted(matchedBrowserId, url);
          mainWindow.webContents.send('desktop:webview-popup', {
            browserId: matchedBrowserId,
            url,
            source: disposition === 'new-window' ? 'window.open' : 'target_blank',
          });
        }
      }
    }
    return { action: 'deny' };
  });

  // Native right-click browser context menu (Back, Forward, Reload, Open link in new tab, Copy/Paste)
  contents.on('context-menu', (_ev, params) => {
    const template = [
      { label: 'Back', enabled: contents.canGoBack(), click: () => contents.goBack() },
      { label: 'Forward', enabled: contents.canGoForward(), click: () => contents.goForward() },
      { label: 'Reload', click: () => contents.reload() },
      { type: 'separator' },
    ];
    if (params.linkURL && /^https?:\/\//i.test(params.linkURL)) {
      template.push({
        label: 'Open Link in New Tab',
        click: () => {
          const matchedBrowserId = resolveBrowserId();
          if (matchedBrowserId && mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('desktop:webview-popup', {
              browserId: matchedBrowserId,
              url: params.linkURL,
              source: 'target_blank',
            });
          }
        },
      });
      template.push({ type: 'separator' });
    }
    if (params.isEditable) {
      template.push(
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      );
    } else if (params.selectionText) {
      template.push({ role: 'copy' }, { role: 'selectAll' });
    }
    const menu = Menu.buildFromTemplate(template);
    menu.popup({ window: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined });
  });
});

// IPC API exposed safely via preload.cjs
ipcMain.handle('desktop:info', () => ({
  isElectron: true,
  platform: process.platform,
  electronVersion: process.versions.electron,
  chromeVersion: process.versions.chrome,
  webviewPreloadUrl: WEBVIEW_PRELOAD_URL,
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

ipcMain.handle('desktop:register-webview', (_ev, payload) => {
  if (payload && typeof payload.browserId === 'string' && typeof payload.webContentsId === 'number') {
    surfEngine.registerWebview(payload);
    multiEngine.registerWebview(payload);
  }
  return { ok: true };
});

ipcMain.handle('desktop:unregister-webview', (_ev, payload) => {
  if (payload && typeof payload.browserId === 'string') {
    surfEngine.unregisterWebview(payload);
    multiEngine.unregisterWebview(payload);
  }
  return { ok: true };
});

ipcMain.on('desktop:get-android-fingerprint', (event, pageHref) => {
  try {
    const lower = String(pageHref || '').toLowerCase();
    if (
      lower.includes('challenges.cloudflare.com') ||
      lower.includes('recaptcha') ||
      lower.includes('hcaptcha.com') ||
      lower.includes('/cdn-cgi/')
    ) {
      event.returnValue = '';
      return;
    }
    const senderSes = event.sender?.session;
    for (const cfg of partitionConfigs.values()) {
      if (session.fromPartition(cfg.partition) === senderSes) {
        event.returnValue = cfg.androidIdentity
          ? buildAndroidMainWorldInjectionScript(cfg.androidIdentity)
          : '';
        return;
      }
    }
  } catch {}
  event.returnValue = '';
});

ipcMain.handle('desktop:sync-surfing', (_ev, payload) => {
  if (payload && typeof payload === 'object') {
    if (payload.settings && typeof payload.settings.backgroundKeepAlive === 'boolean') {
      syncPowerSaveBlocker(payload.settings.backgroundKeepAlive);
    }
    if (Array.isArray(payload.slots)) {
      for (const slot of payload.slots) {
        const cfg = slot?.config;
        if (!cfg || !isValidPartition(cfg.partition)) continue;
        const prev = partitionConfigs.get(cfg.partition);
        if (
          !prev ||
          prev.site !== cfg.site ||
          prev.desktopSite !== Boolean(cfg.desktopSite) ||
          prev.stealth?.buildCode !== cfg.stealth?.buildCode ||
          prev.stealth?.customUserAgent !== cfg.stealth?.customUserAgent
        ) {
          void applyPartitionConfig({
            partition: cfg.partition,
            browserId: cfg.browserId,
            site: cfg.site,
            stealth: cfg.stealth,
            userAgent: cfg.stealth?.customUserAgent || cfg.stealth?.userAgent || '',
            desktopSite: Boolean(cfg.desktopSite),
            adBlockerEnabled: payload.settings?.adBlockerEnabled ?? true,
            liteModeEnabled: payload.settings?.liteModeEnabled ?? false,
            proxyEnabled: Boolean(cfg.proxyConfig?.enabled && cfg.proxyConfig?.connected),
            proxyProtocol: cfg.proxyConfig?.protocol || 'socks5',
            proxyHost: cfg.proxyConfig?.host || '',
            proxyPort: cfg.proxyConfig?.port || '',
            proxyUsername: cfg.proxyConfig?.username || '',
            proxyPassword: cfg.proxyConfig?.password || '',
          });
        }
      }
      multiEngine.syncState(payload.slots, payload.settings);
      surfEngine.syncState(payload.slots, payload.settings);
    }
  }
  return { ok: true };
});

ipcMain.handle('desktop:find-in-page', async (_ev, payload) => {
  const browserId = typeof payload?.browserId === 'string' ? payload.browserId : '';
  const query = typeof payload?.query === 'string' ? payload.query.trim() : '';
  if (!browserId || !query) return { activeMatchOrdinal: 0, matches: 0 };

  const wc = multiEngine.getTab1(browserId) || multiEngine.getTab2(browserId);
  if (!wc || wc.isDestroyed()) return { activeMatchOrdinal: 0, matches: 0 };

  return new Promise((resolve) => {
    let settled = false;
    const onFound = (_event, result) => {
      if (!settled && result && result.finalUpdate) {
        settled = true;
        wc.removeListener('found-in-page', onFound);
        resolve({
          activeMatchOrdinal: result.activeMatchOrdinal || 0,
          matches: result.matches || 0,
        });
      }
    };
    wc.on('found-in-page', onFound);
    setTimeout(() => {
      if (!settled) {
        settled = true;
        wc.removeListener('found-in-page', onFound);
        resolve({ activeMatchOrdinal: 0, matches: 0 });
      }
    }, 1500);

    try {
      wc.findInPage(query, {
        forward: payload?.forward !== false,
        findNext: Boolean(payload?.findNext),
      });
    } catch {
      if (!settled) {
        settled = true;
        wc.removeListener('found-in-page', onFound);
        resolve({ activeMatchOrdinal: 0, matches: 0 });
      }
    }
  });
});

ipcMain.handle('desktop:stop-find', (_ev, browserId) => {
  if (typeof browserId !== 'string' || !browserId) return { ok: true };
  for (const wc of [multiEngine.getTab1(browserId), multiEngine.getTab2(browserId)]) {
    if (wc && !wc.isDestroyed()) {
      try {
        wc.stopFindInPage('clearSelection');
      } catch {}
    }
  }
  return { ok: true };
});

const authWindows = new Map();
const chromeCookieWatchers = new Map();

function fetchJsonFromBackend(urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port: PORT,
        path: urlPath,
        timeout: 2500,
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(raw));
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('timeout')));
  });
}

async function syncCookiesFromRealChrome(browserId, partition) {
  if (!browserId || !isValidPartition(partition)) {
    return { ok: false, syncedCount: 0, hasInstagramAuth: false };
  }
  try {
    const data = await fetchJsonFromBackend(`/api/chrome/${encodeURIComponent(browserId)}/cookies`);
    const list = Array.isArray(data?.cookies) ? data.cookies : [];
    if (list.length === 0) {
      return { ok: false, syncedCount: 0, hasInstagramAuth: false };
    }

    const ses = session.fromPartition(partition);
    let syncedCount = 0;
    let hasInstagramAuth = false;

    for (const c of list) {
      if (!c || !c.name || typeof c.value !== 'string' || !c.domain) continue;
      const rawDomain = String(c.domain).trim();
      const domainClean = rawDomain.replace(/^\./, '').toLowerCase();
      if (!domainClean) continue;
      const cookiePath = c.path && String(c.path).startsWith('/') ? String(c.path) : '/';
      const secure = Boolean(c.secure || c.name.startsWith('__Host-') || c.name.startsWith('__Secure-'));
      const url = `${secure ? 'https' : 'http'}://${domainClean}${cookiePath}`;

      if (
        (domainClean === 'instagram.com' || domainClean.endsWith('.instagram.com')) &&
        (c.name === 'sessionid' || c.name === 'ds_user_id') &&
        c.value.length > 0
      ) {
        hasInstagramAuth = true;
      }

      const details = {
        url,
        name: String(c.name),
        value: c.value,
        path: cookiePath,
        secure,
        httpOnly: Boolean(c.httpOnly),
      };
      if (!c.name.startsWith('__Host-') && rawDomain.startsWith('.')) {
        details.domain = rawDomain;
      }
      if (typeof c.expires === 'number' && Number.isFinite(c.expires) && c.expires > 0) {
        details.expirationDate = c.expires;
      }
      const ss = String(c.sameSite || '').toLowerCase();
      if (ss === 'none' && secure) {
        details.sameSite = 'no_restriction';
      } else if (ss === 'lax') {
        details.sameSite = 'lax';
      } else if (ss === 'strict') {
        details.sameSite = 'strict';
      }

      try {
        await ses.cookies.set(details);
        syncedCount += 1;
      } catch {}
    }

    await ses.cookies.flushStore().catch(() => {});
    return { ok: syncedCount > 0, syncedCount, hasInstagramAuth };
  } catch {
    return { ok: false, syncedCount: 0, hasInstagramAuth: false };
  }
}

function stopChromeCookieWatcher(browserId) {
  const existing = chromeCookieWatchers.get(browserId);
  if (existing) {
    clearInterval(existing);
    chromeCookieWatchers.delete(browserId);
  }
}

ipcMain.handle('desktop:open-auth-window', async (_ev, payload) => {
  const browserId = typeof payload?.browserId === 'string' ? payload.browserId : '';
  const partition =
    typeof payload?.partition === 'string' && isValidPartition(payload.partition)
      ? payload.partition
      : isValidPartition(`persist:${browserId}`)
        ? `persist:${browserId}`
        : '';
  const targetUrl =
    typeof payload?.url === 'string' && /^https?:\/\//i.test(payload.url)
      ? payload.url
      : 'https://www.instagram.com/accounts/login/';

  if (!browserId || !partition) {
    return { ok: false, error: 'Invalid browser profile' };
  }

  const existingWin = authWindows.get(browserId);
  if (existingWin && !existingWin.isDestroyed()) {
    if (existingWin.isMinimized()) existingWin.restore();
    existingWin.focus();
    if (targetUrl && existingWin.webContents.getURL() !== targetUrl) {
      void existingWin.loadURL(targetUrl).catch(() => {});
    }
    return { ok: true, reused: true };
  }

  const cfg = partitionConfigs.get(partition);
  const ses = session.fromPartition(partition);
  const authWin = new BrowserWindow({
    width: 480,
    height: 820,
    minWidth: 420,
    minHeight: 680,
    title: `Login · ${browserId.toUpperCase()} (100% Native Scale)`,
    parent: mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined,
    autoHideMenuBar: true,
    backgroundColor: '#FFFFFF',
    webPreferences: {
      partition,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      plugins: true,
      backgroundThrottling: false,
    },
  });

  authWindows.set(browserId, authWin);

  const wc = authWin.webContents;
  try {
    wc.setUserAgent(cfg?.userAgent || DESKTOP_CHROME_UA, 'en-US,en;q=0.9');
    wc.setWebRTCIPHandlingPolicy(cfg?.proxyEnabled ? 'disable_non_proxied_udp' : 'default');
    wc.setZoomFactor(1);
    if (cfg?.androidIdentity) {
      void syncAndroidEmulationForWebContents(wc, cfg);
    }
  } catch {}

  wc.on('dom-ready', () => {
    try {
      domReadyWebviews.add(wc);
      wc.setZoomFactor(1);
      const latestCfg = partitionConfigs.get(partition) || cfg;
      if (latestCfg?.androidIdentity) {
        void syncAndroidEmulationForWebContents(wc, latestCfg, true);
      }
    } catch {}
  });

  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 460,
          height: 760,
          parent: authWin,
          autoHideMenuBar: true,
          webPreferences: {
            partition,
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            plugins: true,
          },
        },
      };
    }
    return { action: 'deny' };
  });

  wc.on('context-menu', (_ev2, params) => {
    const template = [
      { label: 'Back', enabled: wc.canGoBack(), click: () => wc.goBack() },
      { label: 'Reload', click: () => wc.reload() },
      { type: 'separator' },
    ];
    if (params.isEditable) {
      template.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' });
    } else if (params.selectionText) {
      template.push({ role: 'copy' }, { role: 'selectAll' });
    }
    Menu.buildFromTemplate(template).popup({ window: authWin });
  });

  let completedNotified = false;
  const isIgTarget = /(instagram\.com|facebook\.com|meta\.com)/i.test(targetUrl);
  const isPrSocialTarget = /pr\.social/i.test(targetUrl);

  const checkAuthDone = async (navUrl) => {
    if (completedNotified || authWin.isDestroyed()) return;
    try {
      if (isIgTarget) {
        const current = String(navUrl || '');
        const igCookies = await ses.cookies.get({ domain: 'instagram.com' });
        const hasIgSession = igCookies.some(
          (c) => (c.name === 'sessionid' || c.name === 'ds_user_id') && c.value
        );
        const isStillOnChallenge = /\/(accounts|challenge|auth_platform|login|checkpoint)/i.test(current);
        if (hasIgSession && !isStillOnChallenge) {
          completedNotified = true;
          await ses.cookies.flushStore().catch(() => {});
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('desktop:auth-window-done', {
              browserId,
              url: navUrl || targetUrl,
              loggedIn: true,
            });
          }
          setTimeout(() => {
            if (!authWin.isDestroyed()) authWin.close();
          }, 700);
        }
      }
    } catch {}
  };

  let prSocialCfWatcher = null;
  if (isPrSocialTarget) {
    let sawPrSocialCheck = false;
    prSocialCfWatcher = setInterval(async () => {
      if (completedNotified || authWin.isDestroyed()) return;
      try {
        if (wc.isLoadingMainFrame()) return;
        const w = await wc.executeJavaScript(INSPECT_CLOUDFLARE_WIDGET_SCRIPT, true).catch(() => null);
        if (w && w.open) {
          sawPrSocialCheck = true;
          return;
        }
        if (sawPrSocialCheck && w && !w.open) {
          completedNotified = true;
          clearInterval(prSocialCfWatcher);
          prSocialCfWatcher = null;
          await new Promise((r) => setTimeout(r, 550));
          await ses.cookies.flushStore().catch(() => {});
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('desktop:auth-window-done', {
              browserId,
              url: wc.getURL() || targetUrl,
              loggedIn: true,
              cloudflareCleared: true,
            });
          }
          setTimeout(() => {
            if (!authWin.isDestroyed()) authWin.close();
          }, 450);
        }
      } catch {}
    }, 650);
  }

  wc.on('did-navigate', (_e, navUrl) => {
    void checkAuthDone(navUrl);
  });
  wc.on('did-navigate-in-page', (_e, navUrl) => {
    void checkAuthDone(navUrl);
  });

  authWin.on('closed', () => {
    if (prSocialCfWatcher) {
      clearInterval(prSocialCfWatcher);
      prSocialCfWatcher = null;
    }
    authWindows.delete(browserId);
    void ses.cookies.flushStore().catch(() => {});
    if (!completedNotified && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('desktop:auth-window-done', {
        browserId,
        url: targetUrl,
        loggedIn: false,
      });
    }
  });

  void authWin.loadURL(targetUrl).catch(() => {});
  return { ok: true, reused: false };
});

ipcMain.handle('desktop:sync-chrome-cookies', async (_ev, payload) => {
  const browserId = typeof payload?.browserId === 'string' ? payload.browserId : '';
  const partition =
    typeof payload?.partition === 'string' && isValidPartition(payload.partition)
      ? payload.partition
      : isValidPartition(`persist:${browserId}`)
        ? `persist:${browserId}`
        : '';
  const watch = Boolean(payload?.watch);
  if (!browserId || !partition) {
    return { ok: false, syncedCount: 0, hasInstagramAuth: false };
  }

  const immediate = await syncCookiesFromRealChrome(browserId, partition);
  if (immediate.ok && immediate.hasInstagramAuth && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:chrome-cookies-synced', {
      browserId,
      syncedCount: immediate.syncedCount,
      hasInstagramAuth: true,
    });
    stopChromeCookieWatcher(browserId);
    return immediate;
  }

  if (watch) {
    stopChromeCookieWatcher(browserId);
    const startedAt = Date.now();
    let lastSyncedCount = immediate.syncedCount;
    const timer = setInterval(() => {
      if (Date.now() - startedAt > 5 * 60 * 1000) {
        stopChromeCookieWatcher(browserId);
        return;
      }
      void syncCookiesFromRealChrome(browserId, partition).then((res) => {
        if (!res.ok) return;
        if (res.hasInstagramAuth || (res.syncedCount > lastSyncedCount && res.syncedCount >= 3)) {
          lastSyncedCount = res.syncedCount;
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('desktop:chrome-cookies-synced', {
              browserId,
              syncedCount: res.syncedCount,
              hasInstagramAuth: res.hasInstagramAuth,
            });
          }
          if (res.hasInstagramAuth) {
            stopChromeCookieWatcher(browserId);
          }
        }
      });
    }, 2500);
    chromeCookieWatchers.set(browserId, timer);
  }

  return immediate;
});

async function ensureAndShowMainWindow() {
  writeStartupLog('ensureAndShowMainWindow: starting backend...');
  await ensureBackendRunning();
  if (!mainWindow || mainWindow.isDestroyed()) {
    writeStartupLog('ensureAndShowMainWindow: creating BrowserWindow...');
    createMainWindow();
  } else {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
writeStartupLog(`requestSingleInstanceLock -> ${gotSingleInstanceLock}`);
if (!gotSingleInstanceLock) {
  try {
    dialog.showErrorBox(
      '24moneybd - Already Running',
      'Another 24moneybd process is still running in the background.\n\nPlease close it from Windows Task Manager (Ctrl+Shift+Esc -> End Task on 24moneybd) and open the app again.'
    );
  } catch {}
  app.exit(0);
} else {
  app.on('second-instance', () => {
    writeStartupLog('second-instance event received');
    void ensureAndShowMainWindow().catch((err) => {
      showFatalErrorDialog('24moneybd - Window Restore Error', err);
    });
  });

  app.whenReady().then(async () => {
    writeStartupLog('app.whenReady resolved');
    syncPowerSaveBlocker(true);
    try {
      await ensureAndShowMainWindow();
    } catch (err) {
      const msg = err && err.stack ? err.stack : err && err.message ? err.message : String(err);
      writeStartupLog(`Fatal desktop bootstrap error: ${msg}`);
      console.error('[24moneybd] Fatal desktop bootstrap error:', err);
      try {
        dialog.showErrorBox(
          '24moneybd - Startup Error',
          `The desktop engine could not start:\n\n${msg}\n\nLog: ${path.join(
            app.getPath('userData'),
            'desktop-startup.log'
          )}`
        );
      } catch {}
      app.exit(1);
    }
  });
}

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

async function shutdownRuntimeResources() {
  clearInterval(cookieFlushInterval);
  if (blockedBatchTimer) clearTimeout(blockedBatchTimer);
  for (const id of Array.from(chromeCookieWatchers.keys())) {
    stopChromeCookieWatcher(id);
  }
  for (const win of Array.from(authWindows.values())) {
    try {
      if (win && !win.isDestroyed()) win.close();
    } catch {}
  }
  authWindows.clear();
  syncPowerSaveBlocker(false);
  surfEngine.destroy();
  multiEngine.destroy();
  await flushAllPartitionCookies().catch(() => {});
  if (inProcessBackend) {
    try {
      await inProcessBackend.close();
    } catch {}
    inProcessBackend = null;
  }
  if (backendProc) {
    try {
      backendProc.kill();
    } catch {}
    backendProc = null;
  }
}

// Periodically flush all partition cookie jars to disk so unexpected power-off never drops logins
const cookieFlushInterval = setInterval(() => {
  void flushAllPartitionCookies();
}, 30000);

app.on('window-all-closed', () => {
  writeStartupLog('app window-all-closed');
  void shutdownRuntimeResources().finally(() => {
    if (process.platform !== 'darwin') {
      app.exit(0);
    }
  });
});

let isQuittingAfterFlush = false;
app.on('before-quit', (event) => {
  if (!isQuittingAfterFlush) {
    event.preventDefault();
    isQuittingAfterFlush = true;
    writeStartupLog('app before-quit flushing runtime resources');
    void shutdownRuntimeResources().finally(() => {
      app.exit(0);
    });
  }
});

app.on('quit', (_event, exitCode) => {
  writeStartupLog(`app quit (exitCode=${exitCode})`);
});
