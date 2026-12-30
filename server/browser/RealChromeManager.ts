import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ProfileAutomationConfig,
  RealChromeInstanceInfo,
  RealChromeStatus,
} from '../../shared/types.ts';
import { TASK_SITES } from '../../shared/platforms.ts';

interface ChromeTarget {
  id: string;
  type: string;
  title: string;
  url: string;
  webSocketDebuggerUrl?: string;
}

interface ManagedChromeSession {
  browserId: string;
  slotNumber: number;
  child: ChildProcess;
  pid: number;
  debugPort: number;
  profileDir: string;
  currentUrl: string;
  viewport: string;
  startedAt: number;
  cdpConnected: boolean;
  automationActive: boolean;
  ws: WebSocket | null;
  nextMsgId: number;
  pending: Map<number, { resolve: (val: unknown) => void; reject: (err: Error) => void }>;
  automationTimer: ReturnType<typeof setInterval> | null;
  lastAppliedTargetId: string | null;
  chromeFullVersion: string;
}

const VALID_BROWSER_ID_RE = /^browser-\d{2,4}$/;
const BASE_DEBUG_PORT = 9300;
const CHROME_PROFILES_ROOT = path.resolve(
  process.env.APP_DATA_DIR || path.resolve(process.cwd(), 'data'),
  'chrome-profiles'
);

function detectRealChromeBinary(): {
  executablePath: string | null;
  browserBrand: RealChromeStatus['browserBrand'];
} {
  const envOverride = (process.env.CHROME_EXECUTABLE_PATH || '').trim();
  if (envOverride && fs.existsSync(envOverride)) {
    return { executablePath: envOverride, browserBrand: 'Google Chrome' };
  }

  const candidates: Array<{ path: string; brand: NonNullable<RealChromeStatus['browserBrand']> }> = [];

  if (process.platform === 'win32') {
    const programFiles = process.env['ProgramFiles'] || 'C:\\Program Files';
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const localAppData = process.env['LOCALAPPDATA'] || '';

    candidates.push(
      { path: path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'), brand: 'Google Chrome' },
      { path: path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'), brand: 'Google Chrome' },
      ...(localAppData
        ? [
            { path: path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'), brand: 'Google Chrome' as const },
            { path: path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'), brand: 'Brave' as const },
          ]
        : []),
      { path: path.join(programFiles, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'), brand: 'Brave' },
      { path: path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), brand: 'Microsoft Edge' },
      { path: path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), brand: 'Microsoft Edge' }
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      { path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', brand: 'Google Chrome' },
      { path: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser', brand: 'Brave' },
      { path: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', brand: 'Microsoft Edge' },
      { path: '/Applications/Chromium.app/Contents/MacOS/Chromium', brand: 'Chromium' }
    );
  } else {
    candidates.push(
      { path: '/usr/bin/google-chrome', brand: 'Google Chrome' },
      { path: '/usr/bin/google-chrome-stable', brand: 'Google Chrome' },
      { path: '/usr/bin/chromium', brand: 'Chromium' },
      { path: '/usr/bin/chromium-browser', brand: 'Chromium' },
      { path: '/usr/bin/brave-browser', brand: 'Brave' },
      { path: '/usr/bin/microsoft-edge', brand: 'Microsoft Edge' }
    );
  }

  for (const c of candidates) {
    try {
      if (fs.existsSync(c.path)) {
        return { executablePath: c.path, browserBrand: c.brand };
      }
    } catch {}
  }
  return { executablePath: null, browserBrand: null };
}

function sanitizeHttpUrl(rawUrl: string | undefined, fallback: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed === 'about:newtab') return fallback;
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return u.toString();
    }
  } catch {}
  return fallback;
}

function buildSafeProxyArg(config: ProfileAutomationConfig): string | null {
  if (config.proxyConfig?.enabled && config.proxyConfig.connected && config.proxyConfig.host && config.proxyConfig.port) {
    const proto = ['http', 'https', 'socks5'].includes(config.proxyConfig.protocol)
      ? config.proxyConfig.protocol
      : 'http';
    const host = config.proxyConfig.host.replace(/[^a-zA-Z0-9.-]/g, '');
    const port = config.proxyConfig.port.replace(/[^0-9]/g, '');
    if (host && port) {
      return `${proto}://${host}:${port}`;
    }
  }
  const raw = (config.proxyUrl || '').trim();
  if (raw) {
    try {
      const u = new URL(/^[a-z0-9]+:\/\//i.test(raw) ? raw : `http://${raw}`);
      if (['http:', 'https:', 'socks5:'].includes(u.protocol) && u.hostname && u.port) {
        return `${u.protocol}//${u.hostname}:${u.port}`;
      }
    } catch {}
  }
  return null;
}

/**
 * Native Google Chrome Multi-Profile Launcher + Chrome DevTools Protocol (CDP) Mobile Controller.
 *
 * Launches REAL installed Google Chrome windows directly on Windows 11 (or macOS/Linux) with:
 * - Strictly isolated `--user-data-dir` per profile (`data/chrome-profiles/browser-XX`)
 * - Exact 720x1600 HD+ Mobile Chrome emulation (`360x800 CSS @ 2x DPR`, touch emulation, Android 14 UA)
 * - Auto-tiled side-by-side phone windows on screen
 * - Real CDP navigation, new tabs, stealth script injection, and live automation loop
 */
export class RealChromeManager extends EventEmitter {
  private sessions = new Map<string, ManagedChromeSession>();
  private detected = detectRealChromeBinary();

  constructor() {
    super();
    fs.mkdirSync(CHROME_PROFILES_ROOT, { recursive: true });
  }

  public refreshDetection(): RealChromeStatus {
    this.detected = detectRealChromeBinary();
    return this.getStatus();
  }

  public getStatus(): RealChromeStatus {
    const instances: Record<string, RealChromeInstanceInfo> = {};
    for (const [id, s] of this.sessions.entries()) {
      instances[id] = {
        browserId: s.browserId,
        pid: s.pid,
        debugPort: s.debugPort,
        cdpConnected: s.cdpConnected,
        profileDir: s.profileDir,
        currentUrl: s.currentUrl,
        viewport: s.viewport,
        startedAt: s.startedAt,
        automationActive: s.automationActive,
      };
    }
    return {
      available: Boolean(this.detected.executablePath),
      executablePath: this.detected.executablePath,
      browserBrand: this.detected.browserBrand,
      platform: process.platform,
      runningCount: this.sessions.size,
      instances,
    };
  }

  public isRunning(browserId: string): boolean {
    return this.sessions.has(browserId);
  }

  private emitStatus(): void {
    this.emit('status', this.getStatus());
  }

  private allocatePort(slotNumber: number): number {
    const used = new Set(Array.from(this.sessions.values()).map((s) => s.debugPort));
    let candidate = BASE_DEBUG_PORT + Math.max(1, slotNumber);
    while (used.has(candidate) && candidate < 9999) {
      candidate += 1;
    }
    return candidate;
  }

  private computeTilePosition(index: number): { x: number; y: number; width: number; height: number } {
    // Compact mobile phone window width scaled neatly for 411dp Android density (720x1600)
    const width = 428;
    const height = 860;
    const cols = 4;
    const col = index % cols;
    const row = Math.floor(index / cols);
    return {
      x: 14 + col * (width + 10),
      y: 14 + row * 44,
      width,
      height,
    };
  }

  public async launchProfile(
    config: ProfileAutomationConfig,
    requestedUrl?: string
  ): Promise<{ ok: boolean; reason?: string; instance?: RealChromeInstanceInfo }> {
    if (!VALID_BROWSER_ID_RE.test(config.browserId)) {
      return { ok: false, reason: 'Invalid browser profile ID' };
    }

    // Re-check binary if not yet detected
    if (!this.detected.executablePath) {
      this.detected = detectRealChromeBinary();
    }
    if (!this.detected.executablePath) {
      return {
        ok: false,
        reason:
          'Google Chrome not found on this machine. Run this app locally on Windows 11 with Google Chrome installed (Run-Real-Chrome-Mode.bat).',
      };
    }

    // If already running, focus window and navigate if URL requested
    const existing = this.sessions.get(config.browserId);
    if (existing) {
      await this.bringToFront(config.browserId);
      if (requestedUrl) {
        await this.navigateProfile(config.browserId, requestedUrl);
      }
      return {
        ok: true,
        instance: this.getStatus().instances[config.browserId],
      };
    }

    const profileDir = path.resolve(CHROME_PROFILES_ROOT, config.browserId);
    if (!profileDir.startsWith(CHROME_PROFILES_ROOT + path.sep)) {
      return { ok: false, reason: 'Invalid profile directory path' };
    }
    fs.mkdirSync(profileDir, { recursive: true });
    this.ensurePersistentChromePreferences(profileDir);

    const debugPort = this.allocatePort(config.slotNumber);
    const tile = this.computeTilePosition(this.sessions.size);
    const siteEntry = TASK_SITES[config.site]?.entryUrl || 'https://www.google.com/';
    const activeTabUrl = config.tabs.find((t) => t.active)?.url;
    const startUrl = sanitizeHttpUrl(requestedUrl || activeTabUrl, siteEntry);

    const mobileW = config.stealth.viewportWidth || 411;
    const mobileH = config.stealth.viewportHeight || 914;
    const dpr = config.stealth.dpr || 1.75;
    const ua = config.desktopSite
      ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      : config.stealth.customUserAgent || config.stealth.userAgent;

    const args: string[] = [
      `--user-data-dir=${profileDir}`,
      '--profile-directory=Default',
      `--remote-debugging-port=${debugPort}`,
      '--remote-allow-origins=*',
      `--window-size=${config.desktopSite ? 1280 : tile.width},${config.desktopSite ? 820 : tile.height}`,
      `--window-position=${tile.x},${tile.y}`,
      ...(config.desktopSite ? [`--user-agent=${ua}`] : []),
      '--lang=en-US',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
      '--disable-popup-blocking',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      '--disable-blink-features=AutomationControlled',
    ];

    // Use native DPAPI cookie encryption on Windows; only use basic store on Linux headless environments
    if (process.platform === 'linux') {
      args.push('--password-store=basic');
    }

    if (config.muted) {
      args.push('--mute-audio');
    }

    const proxyArg = buildSafeProxyArg(config);
    if (proxyArg) {
      args.push(`--proxy-server=${proxyArg}`);
    }

    // Open blank page first so CDP attaches exact mobile/UA overrides BEFORE the first HTTP request
    args.push('about:blank');

    let child: ChildProcess;
    try {
      child = spawn(this.detected.executablePath, args, {
        detached: false,
        stdio: 'ignore',
        windowsHide: false,
      });
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error ? err.message : 'Failed to launch Google Chrome process',
      };
    }

    if (!child.pid) {
      return { ok: false, reason: 'Chrome process failed to start' };
    }

    const session: ManagedChromeSession = {
      browserId: config.browserId,
      slotNumber: config.slotNumber,
      child,
      pid: child.pid,
      debugPort,
      profileDir,
      currentUrl: startUrl,
      viewport: config.desktopSite
        ? 'Desktop (1280×820)'
        : `${Math.round(mobileW * dpr)}×${Math.round(mobileH * dpr)} (${mobileW}dp)`,
      startedAt: Date.now(),
      cdpConnected: false,
      automationActive: false,
      ws: null,
      nextMsgId: 1,
      pending: new Map(),
      automationTimer: null,
      lastAppliedTargetId: null,
      chromeFullVersion: '131.0.6778.200',
    };

    this.sessions.set(config.browserId, session);
    this.emitStatus();

    child.once('exit', () => {
      this.cleanupSession(config.browserId);
    });
    child.once('error', () => {
      this.cleanupSession(config.browserId);
    });

    // Attach CDP asynchronously to apply clean mobile/desktop emulation BEFORE navigating to startUrl
    void this.attachCdpAndEmulate(session, config, startUrl);

    return {
      ok: true,
      instance: this.getStatus().instances[config.browserId],
    };
  }

  private async attachCdpAndEmulate(
    session: ManagedChromeSession,
    config: ProfileAutomationConfig,
    initialUrl?: string
  ): Promise<void> {
    // Poll Chrome's /json/list endpoint for up to 10 seconds
    let target: ChromeTarget | null = null;
    for (let attempt = 0; attempt < 25; attempt++) {
      if (!this.sessions.has(session.browserId)) return;
      try {
        const res = await fetch(`http://127.0.0.1:${session.debugPort}/json/list`, {
          signal: AbortSignal.timeout(1200),
        });
        if (res.ok) {
          const list = (await res.json()) as ChromeTarget[];
          target =
            list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl) ||
            null;
          if (target) break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 400));
    }

    if (!target?.webSocketDebuggerUrl || !this.sessions.has(session.browserId)) {
      return;
    }

    try {
      const verRes = await fetch(`http://127.0.0.1:${session.debugPort}/json/version`, {
        signal: AbortSignal.timeout(1200),
      });
      if (verRes.ok) {
        const verInfo = (await verRes.json()) as { Browser?: string };
        const m = String(verInfo?.Browser || '').match(/Chrome\/(\d+\.\d+\.\d+\.\d+)/);
        if (m?.[1]) {
          session.chromeFullVersion = m[1];
        }
      }
    } catch {}

    try {
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      session.ws = ws;
      session.lastAppliedTargetId = target.id;

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('CDP WebSocket open timeout')), 5000);
        ws.addEventListener('open', () => {
          clearTimeout(timer);
          resolve();
        });
        ws.addEventListener('error', () => {
          clearTimeout(timer);
          reject(new Error('CDP WebSocket error'));
        });
      });

      ws.addEventListener('message', (event) => {
        try {
          const data = JSON.parse(String(event.data)) as {
            id?: number;
            method?: string;
            params?: Record<string, unknown>;
            result?: unknown;
            error?: { message?: string };
          };
          if (typeof data.id === 'number') {
            const waiter = session.pending.get(data.id);
            if (waiter) {
              session.pending.delete(data.id);
              if (data.error) {
                waiter.reject(new Error(data.error.message || 'CDP command error'));
              } else {
                waiter.resolve(data.result);
              }
            }
          } else if (data.method === 'Page.frameNavigated') {
            const frame = (data.params?.frame || {}) as { url?: string; parentId?: string };
            if (!frame.parentId && frame.url && /^https?:\/\//i.test(frame.url)) {
              session.currentUrl = frame.url;
              this.emitStatus();
            }
          }
        } catch {}
      });

      ws.addEventListener('close', () => {
        session.cdpConnected = false;
        session.ws = null;
        for (const waiter of session.pending.values()) {
          waiter.reject(new Error('CDP disconnected'));
        }
        session.pending.clear();
        this.emitStatus();
      });

      session.cdpConnected = true;
      await this.sendCdp(session, 'Page.enable');
      await this.sendCdp(session, 'Network.enable').catch(() => {});
      await this.applyMobileEmulation(session, config);
      if (initialUrl && initialUrl !== 'about:blank') {
        await this.sendCdp(session, 'Page.navigate', { url: initialUrl }).catch(() => {});
        session.currentUrl = initialUrl;
      }
      this.emitStatus();
    } catch {
      session.cdpConnected = false;
      this.emitStatus();
    }
  }

  private sendCdp(
    session: ManagedChromeSession,
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<unknown> {
    if (!session.ws || session.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP socket is not open'));
    }
    const id = session.nextMsgId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        session.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 6000);
      session.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      session.ws!.send(JSON.stringify({ id, method, params }));
    });
  }

  public async applyMobileEmulation(
    session: ManagedChromeSession,
    config: ProfileAutomationConfig
  ): Promise<void> {
    if (!session.cdpConnected) return;

    // Android 411dp Smallest Width on 720x1600 HD+ physical screen (411x914 CSS @ 1.75x DPR)
    const w = config.stealth.viewportWidth || 411;
    const h = config.stealth.viewportHeight || 914;
    const dpr = config.stealth.dpr || 1.75;
    const zoomScale = Math.max(0.5, Math.min(2, (config.pageZoom || 100) / 100));
    const fullVer = session.chromeFullVersion || '131.0.6778.200';
    const majorVer = fullVer.split('.')[0] || '131';
    const rawUa = config.desktopSite
      ? `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${fullVer} Safari/537.36`
      : config.stealth.customUserAgent || config.stealth.userAgent;
    const ua = rawUa.replace(/Chrome\/\d+\.\d+\.\d+\.\d+/g, `Chrome/${fullVer}`);

    try {
      if (config.desktopSite) {
        await this.sendCdp(session, 'Emulation.clearDeviceMetricsOverride');
        await this.sendCdp(session, 'Emulation.setTouchEmulationEnabled', { enabled: false });
        session.viewport = 'Desktop (1280×820)';
      } else {
        await this.sendCdp(session, 'Emulation.setDeviceMetricsOverride', {
          width: w,
          height: h,
          deviceScaleFactor: dpr,
          mobile: true,
          scale: zoomScale === 1 ? 1 : zoomScale,
          screenWidth: w,
          screenHeight: h,
          screenOrientation: { type: 'portraitPrimary', angle: 0 },
        });
        if (zoomScale !== 1) {
          await this.sendCdp(session, 'Emulation.setPageScaleFactor', {
            pageScaleFactor: zoomScale,
          });
        }
        await this.sendCdp(session, 'Emulation.setTouchEmulationEnabled', {
          enabled: true,
          maxTouchPoints: 5,
        });
        await this.sendCdp(session, 'Emulation.setUserAgentOverride', {
          userAgent: ua,
          acceptLanguage: 'en-US,en;q=0.9',
          platform: 'Linux armv8l',
          userAgentMetadata: {
            brands: [
              { brand: 'Google Chrome', version: majorVer },
              { brand: 'Chromium', version: majorVer },
              { brand: 'Not_A Brand', version: '24' },
            ],
            fullVersion: fullVer,
            platform: 'Android',
            platformVersion: `${config.stealth.androidVersion || '14'}.0.0`,
            architecture: 'arm',
            model: config.stealth.deviceModel || 'Pixel 8a',
            mobile: true,
          },
        });
        session.viewport = `${Math.round(w * dpr)}×${Math.round(h * dpr)} (${w}dp · ${config.pageZoom || 100}%)`;
      }
    } catch {}
  }

  public async getCookies(browserId: string): Promise<
    Array<{
      name: string;
      value: string;
      domain: string;
      path: string;
      expires?: number;
      httpOnly?: boolean;
      secure?: boolean;
      sameSite?: string;
    }>
  > {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return [];
    try {
      const res = (await this.sendCdp(session, 'Network.getAllCookies')) as {
        cookies?: Array<{
          name: string;
          value: string;
          domain: string;
          path: string;
          expires?: number;
          httpOnly?: boolean;
          secure?: boolean;
          sameSite?: string;
        }>;
      };
      return Array.isArray(res?.cookies) ? res.cookies : [];
    } catch {
      return [];
    }
  }

  public async navigateProfile(browserId: string, url: string): Promise<boolean> {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return false;
    const safeUrl = sanitizeHttpUrl(url, 'https://www.google.com/');
    try {
      await this.sendCdp(session, 'Page.navigate', { url: safeUrl });
      session.currentUrl = safeUrl;
      this.emitStatus();
      return true;
    } catch {
      return false;
    }
  }

  public async reloadProfile(browserId: string): Promise<boolean> {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return false;
    try {
      await this.sendCdp(session, 'Page.reload', { ignoreCache: false });
      return true;
    } catch {
      return false;
    }
  }

  public async setZoom(browserId: string, config: ProfileAutomationConfig): Promise<boolean> {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return false;
    await this.applyMobileEmulation(session, config);
    this.emitStatus();
    return true;
  }

  public async bringToFront(browserId: string): Promise<boolean> {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return false;
    try {
      await this.sendCdp(session, 'Page.bringToFront');
      return true;
    } catch {
      return false;
    }
  }

  public async openNewTab(browserId: string, url: string): Promise<boolean> {
    const session = this.sessions.get(browserId);
    if (!session) return false;
    const safeUrl = sanitizeHttpUrl(url, 'https://www.google.com/');
    try {
      const res = await fetch(
        `http://127.0.0.1:${session.debugPort}/json/new?${encodeURIComponent(safeUrl)}`,
        { method: 'PUT', signal: AbortSignal.timeout(2000) }
      );
      return res.ok;
    } catch {
      return false;
    }
  }

  /**
   * Starts or stops real in-Chrome CDP automation (human scrolling, focus, task-page activity)
   * when the profile's Automation engine is started/stopped.
   */
  public setAutomationRunning(config: ProfileAutomationConfig, running: boolean): void {
    const session = this.sessions.get(config.browserId);
    if (!session) return;

    if (session.automationTimer) {
      clearInterval(session.automationTimer);
      session.automationTimer = null;
    }
    session.automationActive = running && !config.automationLocked;

    if (session.automationActive && session.cdpConnected) {
      const siteEntry = TASK_SITES[config.site]?.entryUrl;
      // If currently sitting on Google or blank page, navigate to the configured earning site
      if (siteEntry && (!session.currentUrl || session.currentUrl.includes('google.com'))) {
        void this.navigateProfile(config.browserId, siteEntry);
      }

      // Run human-paced mobile scroll / viewport keep-alive pulse every 4.5s inside real Chrome
      session.automationTimer = setInterval(() => {
        if (!session.cdpConnected || !session.automationActive) return;
        const deltaY = 120 + Math.floor(Math.random() * 240);
        const scrollExpr = `
          (function(){
            try {
              const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
              const nextY = window.scrollY + ${deltaY} > maxY ? 0 : window.scrollY + ${deltaY};
              window.scrollTo({ top: nextY, behavior: 'smooth' });
            } catch (e) {}
          })();
        `;
        void this.sendCdp(session, 'Runtime.evaluate', { expression: scrollExpr }).catch(() => {});
      }, 4500);
    }

    this.emitStatus();
  }

  public async tileAllWindows(): Promise<number> {
    let tiled = 0;
    const all = Array.from(this.sessions.values()).sort((a, b) => a.slotNumber - b.slotNumber);
    for (let i = 0; i < all.length; i++) {
      const session = all[i];
      if (!session.cdpConnected) continue;
      const tile = this.computeTilePosition(i);
      try {
        const winInfo = (await this.sendCdp(session, 'Browser.getWindowForTarget')) as {
          windowId?: number;
        };
        if (typeof winInfo?.windowId === 'number') {
          await this.sendCdp(session, 'Browser.setWindowBounds', {
            windowId: winInfo.windowId,
            bounds: {
              left: tile.x,
              top: tile.y,
              width: tile.width,
              height: tile.height,
              windowState: 'normal',
            },
          });
          tiled += 1;
        }
      } catch {}
    }
    return tiled;
  }

  /**
   * Configures Chrome's Default/Preferences so session cookies (Instagram, VK, TikTok, PR.Social)
   * are NEVER cleared on exit and Chrome never wipes logins after a close/restart.
   */
  private ensurePersistentChromePreferences(profileDir: string): void {
    try {
      const defaultDir = path.join(profileDir, 'Default');
      fs.mkdirSync(defaultDir, { recursive: true });
      const prefsPath = path.join(defaultDir, 'Preferences');
      let prefs: Record<string, unknown> = {};
      if (fs.existsSync(prefsPath)) {
        try {
          prefs = JSON.parse(fs.readFileSync(prefsPath, 'utf8')) as Record<string, unknown>;
        } catch {
          prefs = {};
        }
      }
      const existingSession =
        prefs.session && typeof prefs.session === 'object'
          ? (prefs.session as Record<string, unknown>)
          : {};
      const existingProfile =
        prefs.profile && typeof prefs.profile === 'object'
          ? (prefs.profile as Record<string, unknown>)
          : {};

      prefs.session = {
        ...existingSession,
        restore_on_startup: 1, // "Continue where you left off" — preserves ALL session cookies across restarts!
      };
      prefs.profile = {
        ...existingProfile,
        exit_type: 'Normal',
        exited_cleanly: true,
        password_manager_enabled: true,
      };
      prefs.credentials_enable_service = true;

      fs.writeFileSync(prefsPath, JSON.stringify(prefs), 'utf8');
    } catch {}
  }

  public async closeProfile(browserId: string): Promise<boolean> {
    const session = this.sessions.get(browserId);
    if (!session) return false;

    let exited = session.child.exitCode !== null;
    const waitExit = exited
      ? Promise.resolve()
      : new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 2800);
          session.child.once('exit', () => {
            exited = true;
            clearTimeout(timer);
            resolve();
          });
        });

    try {
      if (session.cdpConnected) {
        // Ask Chrome gracefully to flush Cookies SQLite WAL & LocalStorage to disk before exiting
        await this.sendCdp(session, 'Browser.close').catch(() => {});
      }
    } catch {}

    await waitExit;
    if (!exited) {
      try {
        session.child.kill('SIGTERM');
      } catch {}
    }
    this.cleanupSession(browserId);
    return true;
  }

  public async closeAll(): Promise<number> {
    const ids = Array.from(this.sessions.keys());
    for (const id of ids) {
      await this.closeProfile(id);
    }
    return ids.length;
  }

  private cleanupSession(browserId: string): void {
    const session = this.sessions.get(browserId);
    if (!session) return;
    if (session.automationTimer) {
      clearInterval(session.automationTimer);
    }
    try {
      session.ws?.close();
    } catch {}
    this.sessions.delete(browserId);
    this.emitStatus();
  }
}
