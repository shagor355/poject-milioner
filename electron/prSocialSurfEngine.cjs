/**
 * Production-Grade PR Social Surfing Automation Engine (Per-Profile Isolated Runtime).
 *
 * Runs directly inside Windows Desktop Electron Main Process (`webContents` native control),
 * driving Tab 1 (`https://pr.social/surf/view?z=360`) and Tab 2 (`worker-tab-2`) inside each
 * profile's isolated `persist:browser-XX` session partition with zero external AI calls.
 */
'use strict';

const http = require('node:http');
const { webContents } = require('electron');
const {
  INSPECT_SURF_PAGE_SCRIPT,
  INSPECT_SURF_TIMER_ONLY_SCRIPT,
  FIND_SKIP_BUTTON_SCRIPT,
  INSPECT_SURF_QUIZ_SCRIPT,
  CLICK_NEW_PICTURE_SCRIPT,
  YOUTUBE_AUTOPLAY_SCRIPT,
  INSPECT_CLOUDFLARE_WIDGET_SCRIPT,
  RESTORE_TURNSTILE_MODAL_SCRIPT,
} = require('./prSocialDomScripts.cjs');
const { PrSocialSurfQuizSolver } = require('./PrSocialSurfQuizSolver.cjs');
const { solveInTabCloudflarePersistently } = require('./cloudflareTurnstileSolver.cjs');

const TARGET_SURF_URL = 'https://pr.social/surf/view?z=360';
const STALL_TIMEOUT_MS = 30_000;
const WATCHDOG_INTERVAL_MS = 5_000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function isPrSocialSurfUrl(url) {
  try {
    const u = new URL(String(url || ''));
    return u.hostname.toLowerCase().endsWith('pr.social') && u.pathname.startsWith('/surf');
  } catch {
    return false;
  }
}

class PrSocialSurfEngine {
  constructor(opts) {
    this.port = Number(opts?.port || 3000);
    this.getPort = typeof opts?.getPort === 'function' ? opts.getPort : () => this.port;
    this.getMainWindow = opts?.getMainWindow || (() => null);
    this.quizSolver = new PrSocialSurfQuizSolver();

    // webContentsId stacks keyed by browserId (`browser-01`, ...) so Grid + Full view switches cleanly
    this.primaryWebviewStacks = new Map(); // browserId -> number[]
    this.workerWebviewStacks = new Map(); // browserId -> number[]
    this.popupInterceptedAt = new Map(); // browserId -> number

    // Latest synced profile configs & global settings from UI/server
    this.profiles = new Map(); // browserId -> ProfileAutomationConfig
    this.runtimes = new Map(); // browserId -> BrowserRuntimeSnapshot
    this.surfYieldCheck = null;
    this.onSurfYieldExpired = null;
    this.settings = {
      humanMode: true,
      noTaskWaitEnabled: false,
      noTaskWaitSeconds: 120,
    };

    // Active per-profile surfing sessions
    this.sessions = new Map(); // browserId -> SessionState

    this.watchdogTimer = setInterval(() => {
      this.runWatchdogCheck();
    }, WATCHDOG_INTERVAL_MS);
  }

  setSurfYieldCheck(fn) {
    this.surfYieldCheck = typeof fn === 'function' ? fn : null;
  }

  notePopupIntercepted(browserId) {
    if (browserId) {
      this.popupInterceptedAt.set(browserId, Date.now());
    }
  }

  registerWebview({ browserId, tabKey, webContentsId }) {
    if (!browserId || typeof webContentsId !== 'number') return;
    if (tabKey === 'worker-tab-2') {
      const stack = (this.workerWebviewStacks.get(browserId) || []).filter((id) => id !== webContentsId);
      stack.push(webContentsId);
      this.workerWebviewStacks.set(browserId, stack);
      const wc = this.getWebContents(webContentsId);
      if (wc) {
        try {
          wc.setBackgroundThrottling(false);
          wc.setAudioMuted(true);
        } catch {}
      }
      return;
    }

    const stack = (this.primaryWebviewStacks.get(browserId) || []).filter((id) => id !== webContentsId);
    stack.push(webContentsId);
    this.primaryWebviewStacks.set(browserId, stack);
    const wc = this.getWebContents(webContentsId);
    if (wc) {
      try {
        wc.setBackgroundThrottling(false);
      } catch {}
      if (!wc.__24mbSurfCrashBound) {
        wc.__24mbSurfCrashBound = true;
        wc.on('render-process-gone', () => {
          const sess = this.sessions.get(browserId);
          if (sess && sess.active) {
            void this.recoverSession(browserId, 'Renderer process crashed — resetting all tabs');
          }
        });
        wc.on('did-fail-load', (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
          if (!isMainFrame || errorCode === -3) return;
          const sess = this.sessions.get(browserId);
          if (sess && sess.active && !sess.recovering) {
            void this.recoverSession(browserId, `Page load error (${errorCode}: ${errorDescription || 'failed'})`);
          }
        });
      }
    }
  }

  unregisterWebview({ browserId, tabKey, webContentsId }) {
    if (!browserId) return;
    if (tabKey === 'worker-tab-2') {
      if (webContentsId == null) {
        this.workerWebviewStacks.delete(browserId);
        return;
      }
      const next = (this.workerWebviewStacks.get(browserId) || []).filter((id) => id !== webContentsId);
      if (next.length > 0) this.workerWebviewStacks.set(browserId, next);
      else this.workerWebviewStacks.delete(browserId);
    } else if (typeof webContentsId === 'number') {
      const next = (this.primaryWebviewStacks.get(browserId) || []).filter((id) => id !== webContentsId);
      if (next.length > 0) this.primaryWebviewStacks.set(browserId, next);
      else this.primaryWebviewStacks.delete(browserId);
    }
  }

  getWebContents(id) {
    if (typeof id !== 'number') return null;
    try {
      const wc = webContents.fromId(id);
      if (wc && !wc.isDestroyed()) return wc;
    } catch {}
    return null;
  }

  getTab1(browserId) {
    const stack = this.primaryWebviewStacks.get(browserId);
    if (!stack || stack.length === 0) return null;
    for (let i = stack.length - 1; i >= 0; i--) {
      const wc = this.getWebContents(stack[i]);
      if (wc) return wc;
    }
    return null;
  }

  getTab2(browserId) {
    const stack = this.workerWebviewStacks.get(browserId);
    if (!stack || stack.length === 0) return null;
    for (let i = stack.length - 1; i >= 0; i--) {
      const wc = this.getWebContents(stack[i]);
      if (wc) return wc;
    }
    return null;
  }

  /**
   * Syncs active profile lock/running states and starts/stops PR Social Surfing per profile.
   */
  syncState(slots, settings) {
    if (settings && typeof settings === 'object') {
      this.settings = { ...this.settings, ...settings };
    }
    if (!Array.isArray(slots)) return;

    const seen = new Set();
    for (const slot of slots) {
      const cfg = slot?.config;
      const runtime = slot?.runtime;
      if (!cfg?.browserId) continue;
      const id = cfg.browserId;
      seen.add(id);
      this.profiles.set(id, cfg);
      if (runtime) this.runtimes.set(id, runtime);

      const shouldRun = this.isSurfingAllowed(cfg, runtime);
      const existing = this.sessions.get(id);

      if (shouldRun && (!existing || !existing.active)) {
        this.startSession(id);
      } else if (!shouldRun && existing && existing.active) {
        const silentYield = Boolean(runtime?.running && cfg.windowActive && !cfg.automationLocked);
        this.stopSession(
          id,
          cfg.automationLocked
            ? 'Master lock enabled — surfing paused'
            : cfg.lockedTaskKeys?.includes('pr_surfing')
              ? 'pr_surfing task locked — stopped'
              : 'Stopped',
          silentYield
        );
      }
    }

    for (const [id, sess] of this.sessions.entries()) {
      if (!seen.has(id) && sess.active) {
        this.stopSession(id, 'Profile removed');
      }
    }
  }

  isSurfingAllowed(cfg, runtime) {
    if (!cfg || !cfg.windowActive) return false;
    if (cfg.automationLocked) return false;
    if (cfg.site !== 'PR_SOCIAL') return false;
    if (Array.isArray(cfg.lockedTaskKeys) && cfg.lockedTaskKeys.includes('pr_surfing')) {
      return false;
    }
    if (!runtime || !runtime.running) return false;
    if (cfg.mode === 'SINGLE') {
      return cfg.singleTaskKey === 'pr_surfing';
    }
    if (!Array.isArray(cfg.enabledTaskKeys) || !cfg.enabledTaskKeys.includes('pr_surfing')) {
      return false;
    }
    if (typeof this.surfYieldCheck === 'function') {
      return Boolean(this.surfYieldCheck(cfg, runtime));
    }
    return true;
  }

  startSession(browserId) {
    const prev = this.sessions.get(browserId);
    const token = (prev?.token || 0) + 1;
    const sess = {
      browserId,
      active: true,
      token,
      lastProgressAt: Date.now(),
      intentionalWait: false,
      busyInTask: false,
      recovering: false,
      completedSinceRefresh: prev?.completedSinceRefresh || 0,
      refreshEvery: prev?.refreshEvery || randomInt(3, 5),
      emptyRounds: 0,
      skipClicksCount: prev?.skipClicksCount || 0,
    };
    this.sessions.set(browserId, sess);
    void this.runLoop(browserId, token);
  }

  stopSession(browserId, reason = 'Stopped', silent = false) {
    const sess = this.sessions.get(browserId);
    if (!sess) return;
    sess.active = false;
    sess.token += 1;
    sess.intentionalWait = false;
    void this.closeTab2(browserId);
    if (!silent) {
      this.postSurfingEvent(browserId, {
        action: 'status',
        state: this.profiles.get(browserId)?.automationLocked ? 'LOCKED' : 'STOPPED',
        currentStep: reason,
      });
    }
  }

  touchProgress(browserId) {
    const sess = this.sessions.get(browserId);
    if (sess) sess.lastProgressAt = Date.now();
  }

  isTokenValid(browserId, token) {
    const sess = this.sessions.get(browserId);
    const cfg = this.profiles.get(browserId);
    if (!sess || !sess.active || sess.token !== token) return false;
    if (!cfg || cfg.automationLocked || !cfg.windowActive) return false;
    if (cfg.site !== 'PR_SOCIAL') return false;
    if (Array.isArray(cfg.lockedTaskKeys) && cfg.lockedTaskKeys.includes('pr_surfing')) {
      return false;
    }
    return true;
  }

  isMainWindowInactive() {
    const mw = this.getMainWindow();
    return !mw || mw.isDestroyed() || mw.isMinimized() || !mw.isVisible();
  }

  /**
   * Captures a reliable PNG buffer even if capturePage() returns a blank frame in minimized/background state
   * by falling back to CDP Page.captureScreenshot.
   */
  async capturePageReliable(wc) {
    if (!wc || wc.isDestroyed()) return null;
    try {
      const nativeImg = await wc.capturePage();
      if (nativeImg && !nativeImg.isEmpty()) {
        const buf = nativeImg.toPNG();
        if (buf && buf.length > 3500) return buf;
      }
    } catch {}
    try {
      const dbg = wc.debugger;
      const wasAttached = dbg.isAttached();
      if (!wasAttached) dbg.attach('1.3');
      const res = await dbg.sendCommand('Page.captureScreenshot', { format: 'png' });
      if (!wasAttached && dbg.isAttached()) {
        try {
          dbg.detach();
        } catch {}
      }
      if (res && typeof res.data === 'string' && res.data.length > 0) {
        return Buffer.from(res.data, 'base64');
      }
    } catch {}
    return null;
  }

  /**
   * Dispatches exact CSS coordinate PointerEvent + MouseEvent via userGesture=true.
   * Preserves exact clientX/clientY for <canvas> / <img> shape quizzes and interactive buttons.
   */
  async triggerDomCoordinateClick(wc, cssX, cssY, allowElementClick = true) {
    if (!wc || wc.isDestroyed()) return false;
    const x = Math.round(cssX);
    const y = Math.round(cssY);
    try {
      const clicked = await wc.executeJavaScript(
        `(() => {
          const x = ${x};
          const y = ${y};
          const el = document.elementFromPoint(x, y);
          if (!el) return false;
          const common = {
            bubbles: true,
            cancelable: true,
            composed: true,
            view: window,
            clientX: x,
            clientY: y,
            screenX: x,
            screenY: y,
            button: 0,
            buttons: 1
          };
          try {
            el.dispatchEvent(new PointerEvent('pointerdown', { ...common, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
          } catch {}
          try {
            el.dispatchEvent(new MouseEvent('mousedown', common));
          } catch {}
          try {
            el.dispatchEvent(new PointerEvent('pointerup', { ...common, buttons: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
          } catch {}
          try {
            el.dispatchEvent(new MouseEvent('mouseup', { ...common, buttons: 0 }));
          } catch {}
          try {
            el.dispatchEvent(new MouseEvent('click', { ...common, buttons: 0 }));
          } catch {}
          if (${allowElementClick ? 'true' : 'false'}) {
            const btn = el.closest('a, button, [role="button"], div[onclick], span[onclick]');
            if (btn && btn !== el && typeof btn.click === 'function') {
              btn.click();
            }
          }
          return true;
        })();`,
        true
      );
      return Boolean(clicked);
    } catch {
      return false;
    }
  }

  /**
   * Trusted native input click/tap converted via webContents zoomFactor.
   * Does not steal OS/cross-profile focus; falls back cleanly in minimized/background state.
   */
  async dispatchNativeTap(wc, cssX, cssY, maxJitter = 3, opts = {}) {
    if (!wc || wc.isDestroyed()) return;
    const zoom = typeof wc.getZoomFactor === 'function' ? wc.getZoomFactor() || 1 : 1;
    const jitterX = this.settings.humanMode && maxJitter > 0 ? randomInt(-maxJitter, maxJitter) : 0;
    const jitterY = this.settings.humanMode && maxJitter > 0 ? randomInt(-maxJitter, maxJitter) : 0;
    const x = Math.max(4, Math.round(cssX * zoom + jitterX));
    const y = Math.max(4, Math.round(cssY * zoom + jitterY));

    try {
      wc.setBackgroundThrottling(false);
    } catch {}

    try {
      wc.sendInputEvent({ type: 'mouseMove', x, y });
      await sleep(35);
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      await sleep(45);
      wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    } catch {}

    if (opts.withDomFallback && this.isMainWindowInactive()) {
      await this.triggerDomCoordinateClick(wc, cssX, cssY, opts.allowElementClick !== false);
    }
  }

  /**
   * Native tap first; if Tab 1 is hidden behind Tab 2 or minimized and no popup/reaction fired within 260ms,
   * execute a userGesture coordinate + DOM click at the exact button coordinates.
   */
  async tapButtonWithGestureFallback(browserId, wc, cssX, cssY, forceDomOnNoPopup = true) {
    if (!wc || wc.isDestroyed()) return false;
    const beforeAt = Date.now();
    await this.dispatchNativeTap(wc, cssX, cssY);
    await sleep(260);
    const interceptedAt = this.popupInterceptedAt.get(browserId) || 0;
    if (interceptedAt >= beforeAt) {
      return true;
    }
    if (!forceDomOnNoPopup) return false;
    return await this.triggerDomCoordinateClick(wc, cssX, cssY, true);
  }

  /**
   * 5-second background watchdog: triggers 30-second stall/error recovery automatically.
   */
  runWatchdogCheck() {
    const now = Date.now();
    for (const [browserId, sess] of this.sessions.entries()) {
      if (!sess.active || sess.recovering || sess.intentionalWait) continue;
      const cfg = this.profiles.get(browserId);
      if (!cfg || cfg.automationLocked || !cfg.windowActive) continue;

      if (now - sess.lastProgressAt >= STALL_TIMEOUT_MS) {
        void this.recoverSession(
          browserId,
          `30s stall watchdog triggered (no progress for ${Math.round((now - sess.lastProgressAt) / 1000)}s)`
        );
      }
    }
  }

  async resetAllTabsAndReopenSurf(browserId, tab1, reason = 'Resetting all tabs') {
    const sess = this.sessions.get(browserId);
    try {
      await this.closeTab2(browserId);
      await this.postSurfingEvent(browserId, {
        action: 'reset_all_tabs_surf',
        url: TARGET_SURF_URL,
        reason,
      });

      const targetTab = tab1 && !tab1.isDestroyed() ? tab1 : this.getTab1(browserId);
      if (targetTab && !targetTab.isDestroyed()) {
        try {
          targetTab.focus();
        } catch {}
        await targetTab.loadURL('about:blank').catch(() => {});
        await sleep(450);
        if (!targetTab.isDestroyed()) {
          await targetTab.loadURL(TARGET_SURF_URL).catch(() => {});
          await sleep(1800);
        }
      }
    } catch {}

    if (sess) {
      sess.emptyRounds = 0;
      sess.busyInTask = false;
      sess.intentionalWait = false;
      sess.lastProgressAt = Date.now();
    }
  }

  async recoverSession(browserId, reason) {
    const sess = this.sessions.get(browserId);
    if (!sess || !sess.active || sess.recovering) return;
    sess.recovering = true;
    sess.intentionalWait = false;
    sess.token += 1;
    const nextToken = sess.token;

    this.postSurfingEvent(browserId, {
      action: 'watchdog_recovery',
      reason,
      currentStep: `Error recovery — closing all tabs & reopening surfing (${reason.slice(0, 36)})…`,
    });

    await this.resetAllTabsAndReopenSurf(browserId, this.getTab1(browserId), reason);

    sess.lastProgressAt = Date.now();
    sess.recovering = false;
    if (sess.active) {
      void this.runLoop(browserId, nextToken);
    }
  }

  async openTab2(browserId, url, source = 'window.open', targetAction = 'PR Surfing Target') {
    await this.postSurfingEvent(browserId, {
      action: 'open_tab2',
      url,
      source,
      targetAction,
    });
    const mw = this.getMainWindow();
    if (mw && !mw.isDestroyed()) {
      mw.webContents.send('desktop:webview-popup', {
        browserId,
        url,
        source,
      });
    }
  }

  async closeTab2(browserId) {
    this.workerWebviewStacks.delete(browserId);
    await this.postSurfingEvent(browserId, { action: 'close_tab2' });
    const tab1 = this.getTab1(browserId);
    if (tab1 && !tab1.isDestroyed()) {
      try {
        tab1.setBackgroundThrottling(false);
        await tab1.executeJavaScript(
          `try { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); } catch {}`
        );
      } catch {}
    }
  }

  async inspectTab1(browserId) {
    const tab1 = this.getTab1(browserId);
    if (!tab1) return null;
    try {
      return await tab1.executeJavaScript(INSPECT_SURF_PAGE_SCRIPT, true);
    } catch {
      return null;
    }
  }

  async inspectTab1TimerOnly(browserId) {
    const tab1 = this.getTab1(browserId);
    if (!tab1) return null;
    try {
      return await tab1.executeJavaScript(INSPECT_SURF_TIMER_ONLY_SCRIPT, true);
    } catch {
      return null;
    }
  }

  async ensureTab1OnSurfPage(browserId, token) {
    let tab1 = this.getTab1(browserId);
    for (let i = 0; i < 12 && !tab1; i++) {
      if (!this.isTokenValid(browserId, token)) return null;
      await sleep(400);
      tab1 = this.getTab1(browserId);
    }
    if (!tab1) return null;

    for (let w = 0; w < 6 && tab1.isLoading(); w++) {
      if (!this.isTokenValid(browserId, token)) return null;
      await sleep(350);
    }
    const currentUrl = tab1.getURL() || '';
    if (!isPrSocialSurfUrl(currentUrl)) {
      await this.postSurfingEvent(browserId, {
        action: 'status',
        state: 'NAVIGATING',
        currentStep: 'Opening https://pr.social/surf/view?z=360…',
      });
      await tab1.loadURL(TARGET_SURF_URL).catch(() => {});
      await sleep(1600);
    }
    return tab1;
  }

  async runLoop(browserId, token) {
    let loadingRetries = 0;
    let stuckReloadUsed = false;

    while (this.isTokenValid(browserId, token)) {
      const sess = this.sessions.get(browserId);
      if (!sess) break;
      sess.busyInTask = false;

      // Clean yield back to MultiPlatformEngine when 2m Follow Break yield expires between tasks
      const curCfg = this.profiles.get(browserId);
      const curRt = this.runtimes.get(browserId);
      if (curCfg && curRt && !this.isSurfingAllowed(curCfg, curRt)) {
        sess.active = false;
        sess.token += 1;
        await this.closeTab2(browserId);
        if (typeof this.onSurfYieldExpired === 'function') {
          this.onSurfYieldExpired(browserId);
        }
        break;
      }

      try {
        const tab1 = await this.ensureTab1OnSurfPage(browserId, token);
        if (!tab1) {
          await sleep(1000);
          continue;
        }
        tab1.setBackgroundThrottling(false);

        const inspected = await this.inspectTab1(browserId);
        if (!this.isTokenValid(browserId, token)) break;

        if (!inspected || inspected.state === 'LOADING') {
          this.touchProgress(browserId);
          loadingRetries += 1;
          await this.postSurfingEvent(browserId, {
            action: 'status',
            state: 'SCANNING',
            currentStep: 'Waiting for PR Social card hydration…',
            surfing: {
              pageState: 'LOADING',
              completedSinceRefresh: sess.completedSinceRefresh,
              refreshEvery: sess.refreshEvery,
            },
          });
          if (loadingRetries >= 10 && !stuckReloadUsed) {
            stuckReloadUsed = true;
            loadingRetries = 0;
            await tab1.loadURL(TARGET_SURF_URL).catch(() => {});
            await sleep(2200);
          } else if (loadingRetries >= 10 && stuckReloadUsed) {
            await this.recoverSession(browserId, 'Surfing page failed to hydrate after reload');
            return;
          } else {
            await sleep(900);
          }
          continue;
        }

        loadingRetries = 0;
        stuckReloadUsed = false;
        this.touchProgress(browserId);

        if (inspected.state === 'LOGIN_REQUIRED') {
          sess.intentionalWait = true;
          await this.closeTab2(browserId);
          await this.postSurfingEvent(browserId, {
            action: 'login_required',
            currentStep: 'Please sign in to PR Social…',
          });
          await sleep(5000);
          continue;
        }

        sess.intentionalWait = false;

        if (inspected.state === 'CLOUDFLARE_OPEN' || inspected.cloudflareOpen) {
          sess.busyInTask = true;
          const passed = await this.handleCloudflareCheck(browserId, token, tab1);
          sess.busyInTask = false;
          if (passed) {
            await sleep(600);
          }
          continue;
        }

        if (inspected.state === 'NO_TASKS') {
          sess.emptyRounds += 1;
          if (sess.emptyRounds < 3) {
            await this.postSurfingEvent(browserId, {
              action: 'status',
              state: 'SCANNING',
              currentStep: `No surfing tasks (${sess.emptyRounds}/3) — rechecking…`,
              surfing: { pageState: 'NO_TASKS' },
            });
            await sleep(4000);
            continue;
          }

          const cfg = this.profiles.get(browserId);
          const useCountdown = (!cfg || cfg.countdownStop !== false) && Boolean(this.settings.noTaskWaitEnabled);
          if (!useCountdown) {
            await this.postSurfingEvent(browserId, {
              action: 'status',
              state: 'SCANNING',
              currentStep: 'No surfing tasks — quick refresh & recheck…',
              surfing: { pageState: 'NO_TASKS' },
            });
            await sleep(2000);
            sess.emptyRounds = 0;
            this.touchProgress(browserId);
            if (this.isTokenValid(browserId, token)) {
              await tab1.loadURL(TARGET_SURF_URL).catch(() => {});
              await sleep(1600);
            }
            continue;
          }

          sess.intentionalWait = true;
          const waitSec = Math.max(5, Math.min(600, Number(this.settings.noTaskWaitSeconds || 120)));
          for (let rem = waitSec; rem > 0; rem--) {
            if (!this.isTokenValid(browserId, token)) break;
            await this.postSurfingEvent(browserId, {
              action: 'countdown',
              state: 'NO_TASK_WAIT',
              seconds: rem,
              reason: 'No surfing tasks',
              currentStep: `No surfing tasks (${rem}s)`,
            });
            await sleep(1000);
          }
          sess.intentionalWait = false;
          sess.emptyRounds = 0;
          this.touchProgress(browserId);
          if (this.isTokenValid(browserId, token)) {
            await tab1.loadURL(TARGET_SURF_URL).catch(() => {});
            await sleep(2000);
          }
          continue;
        }

        sess.emptyRounds = 0;

        if (inspected.state === 'QUIZ_OPEN') {
          sess.busyInTask = true;
          const solved = await this.handleShapeQuiz(browserId, token);
          if (solved) {
            await this.finishCompletedTask(browserId, token, tab1);
          }
          sess.busyInTask = false;
          continue;
        }

        if (inspected.state === 'TIMER_PAUSED') {
          sess.busyInTask = true;
          await this.handlePausedTimerSkip(browserId, token, tab1);
          sess.busyInTask = false;
          continue;
        }

        if (inspected.state === 'WATCH_READY' || inspected.state === 'TIMER_RUNNING') {
          sess.busyInTask = true;
          await this.handleWatchAndSolve(browserId, token, tab1, inspected);
          sess.busyInTask = false;
        }
      } catch (err) {
        sess.busyInTask = false;
        if (!this.isTokenValid(browserId, token)) break;
        const msg = err instanceof Error ? err.message : String(err);
        await this.recoverSession(browserId, `Surfing exception: ${msg}`);
        return;
      }
    }
  }

  async handlePausedTimerSkip(browserId, token, tab1) {
    const sess = this.sessions.get(browserId);
    if (!sess) return;

    await this.closeTab2(browserId);
    this.touchProgress(browserId);

    const skipCoords = await tab1.executeJavaScript(FIND_SKIP_BUTTON_SCRIPT, true).catch(() => null);
    if (!skipCoords) {
      await this.recoverSession(browserId, 'Timer paused — Skip button (>| left of Flag) not found');
      return;
    }

    sess.skipClicksCount += 1;
    await this.dispatchNativeTap(tab1, skipCoords.cx, skipCoords.cy, 2, { withDomFallback: true });
    await sleep(300);
    const checkAfterSkip = await this.inspectTab1(browserId);
    if (checkAfterSkip && checkAfterSkip.state === 'TIMER_PAUSED') {
      await this.triggerDomCoordinateClick(tab1, skipCoords.cx, skipCoords.cy, true);
    }
    await this.postSurfingEvent(browserId, {
      action: 'task_skipped',
      tier: skipCoords.tier,
      cx: skipCoords.cx,
      cy: skipCoords.cy,
      skipClicksCount: sess.skipClicksCount,
      currentStep: `Timer paused — clicked Skip (>| Tier ${skipCoords.tier})`,
    });

    // Wait until page leaves TIMER_PAUSED / LOADING
    for (let i = 0; i < 10; i++) {
      if (!this.isTokenValid(browserId, token)) return;
      await sleep(750);
      const next = await this.inspectTab1(browserId);
      if (next && next.state !== 'TIMER_PAUSED' && next.state !== 'LOADING') {
        this.touchProgress(browserId);
        return;
      }
    }
  }

  async resolveFallbackButtonsSequentially(browserId, token, tab1, initialInspect) {
    if (!this.isTokenValid(browserId, token)) return;
    await sleep(350);
    if (!this.isTokenValid(browserId, token)) return;

    const snap1 = (await this.inspectTab1(browserId)) || initialInspect;
    if (
      !snap1 ||
      snap1.state === 'QUIZ_OPEN' ||
      snap1.state === 'TIMER_PAUSED' ||
      snap1.state === 'NO_TASKS' ||
      snap1.state === 'LOGIN_REQUIRED'
    ) {
      return;
    }

    const buttons1 = Array.isArray(snap1.ctaButtons) ? snap1.ctaButtons : [];
    if (buttons1.length === 0) return;

    const btn1 = buttons1[0];
    this.touchProgress(browserId);
    await this.postSurfingEvent(browserId, {
      action: 'status',
      state: 'OPENING_WORKER_TAB',
      currentStep:
        buttons1.length >= 2
          ? 'Fallback modal — clicking Open button 1/2…'
          : 'Fallback modal — clicking Open button…',
    });

    await this.tapButtonWithGestureFallback(browserId, tab1, btn1.cx, btn1.cy);
    await sleep(randomInt(950, 1300));
    if (!this.isTokenValid(browserId, token)) return;

    const snap2 = await this.inspectTab1(browserId);
    if (
      snap2 &&
      snap2.state !== 'QUIZ_OPEN' &&
      snap2.state !== 'TIMER_PAUSED' &&
      snap2.state !== 'NO_TASKS' &&
      snap2.state !== 'LOGIN_REQUIRED'
    ) {
      const buttons2 = Array.isArray(snap2.ctaButtons) ? snap2.ctaButtons : [];
      const shouldClickSecond =
        (snap2.fallbackModalOpen || buttons2.length > 0) &&
        (buttons1.length >= 2 || buttons2.length > 0);

      if (shouldClickSecond) {
        let btn2 = null;
        if (buttons2.length >= 2) {
          // Prefer the 2nd (right-hand) button, or farthest from btn1
          btn2 =
            buttons2
              .slice()
              .sort(
                (a, b) =>
                  Math.hypot(b.cx - btn1.cx, b.cy - btn1.cy) -
                  Math.hypot(a.cx - btn1.cx, a.cy - btn1.cy)
              )[0] || buttons2[1];
        } else if (buttons2.length === 1) {
          btn2 = buttons2[0];
        } else if (buttons1.length >= 2) {
          btn2 = buttons1[1];
        }

        if (btn2) {
          this.touchProgress(browserId);
          await this.postSurfingEvent(browserId, {
            action: 'status',
            state: 'OPENING_WORKER_TAB',
            currentStep: 'Fallback modal — clicking Open button 2/2…',
          });
          await this.tapButtonWithGestureFallback(browserId, tab1, btn2.cx, btn2.cy);
          await sleep(randomInt(950, 1300));
        }
      }
    }

    if (!this.getTab2(browserId)) {
      const fallbackHref =
        btn1.href ||
        buttons1.find((b) => b.href && /^https?:\/\//i.test(b.href))?.href ||
        null;
      if (fallbackHref && /^https?:\/\//i.test(fallbackHref)) {
        await this.openTab2(
          browserId,
          fallbackHref,
          'window.open',
          btn1.isYoutube ? 'Muted YouTube Auto-Play' : 'PR Surfing Target'
        );
      }
    }
  }

  async handleWatchAndSolve(browserId, token, tab1, inspected) {
    const sess = this.sessions.get(browserId);
    if (!sess) return;

    const declaredSec = Math.max(5, Math.min(900, inspected.declaredSeconds || 20));
    const isYoutube = Boolean(inspected.isYoutube);

    if (inspected.state === 'WATCH_READY') {
      if (inspected.fallbackModalOpen) {
        await this.resolveFallbackButtonsSequentially(browserId, token, tab1, inspected);
      } else {
        await this.postSurfingEvent(browserId, {
          action: 'status',
          state: 'OPENING_WORKER_TAB',
          currentStep: `Clicking ${inspected.promptText || 'Open task'} (${declaredSec}s)…`,
          surfing: {
            pageState: 'WATCH_READY',
            declaredTaskSec: declaredSec,
            remainingSec: declaredSec,
            completedSinceRefresh: sess.completedSinceRefresh,
            refreshEvery: sess.refreshEvery,
          },
        });

        // Click orange CTA button natively; fallback cleanly to coordinate DOM click or openHref in background/minimized
        const clickStartedAt = Date.now();
        await this.dispatchNativeTap(tab1, inspected.cx, inspected.cy, 3, { withDomFallback: true });

        let tab2Appeared = false;
        for (let i = 0; i < 6; i++) {
          if (!this.isTokenValid(browserId, token)) return;
          const interceptedAt = this.popupInterceptedAt.get(browserId) || 0;
          if (this.getTab2(browserId) || interceptedAt >= clickStartedAt) {
            tab2Appeared = true;
            break;
          }
          if (i === 2) {
            await this.triggerDomCoordinateClick(tab1, inspected.cx, inspected.cy, true);
          }
          await sleep(220);
        }

        // Wait briefly for PR Social to either start countdown OR show "The browser did not open a new tab" (2-button fallback modal)
        await sleep(750);
        if (!this.isTokenValid(browserId, token)) return;

        const afterClick = await this.inspectTab1(browserId);
        if (
          afterClick &&
          (afterClick.fallbackModalOpen ||
            (afterClick.state === 'WATCH_READY' &&
              Array.isArray(afterClick.ctaButtons) &&
              afterClick.ctaButtons.length > 0))
        ) {
          await this.resolveFallbackButtonsSequentially(browserId, token, tab1, afterClick);
        } else if (!tab2Appeared && !this.getTab2(browserId)) {
          if (inspected.openHref && /^https?:\/\//i.test(inspected.openHref)) {
            await this.openTab2(
              browserId,
              inspected.openHref,
              'window.open',
              isYoutube ? 'Muted YouTube Auto-Play' : 'PR Surfing Target'
            );
          } else {
            await tab1
              .executeJavaScript(`
                (() => {
                  const btns = Array.from(document.querySelectorAll('a, button, [role="button"], div[onclick], span[onclick]'));
                  const target = btns.find((el) => /open the video|open the website|open the site|watch the video|приступить/i.test(el.innerText || ''));
                  if (target) target.click();
                })();
              `, true)
              .catch(() => {});
          }
          for (let i = 0; i < 10; i++) {
            if (!this.isTokenValid(browserId, token)) return;
            if (this.getTab2(browserId)) break;
            await sleep(250);
          }
        }
      }
    }

    this.touchProgress(browserId);

    // Pre-countdown load wait (random 3–5 seconds BEFORE starting main countdown)
    const loadWaitSec = randomInt(3, 5);
    for (let s = loadWaitSec; s > 0; s--) {
      if (!this.isTokenValid(browserId, token)) return;
      this.touchProgress(browserId);
      const settlePoll = await this.inspectTab1TimerOnly(browserId);
      if (settlePoll && (settlePoll.fallbackModalOpen || (settlePoll.ctaCount > 0 && settlePoll.remainingSec === 0))) {
        await this.resolveFallbackButtonsSequentially(browserId, token, tab1, null);
      }
      const tab1LiveSec = settlePoll && settlePoll.remainingSec > 0 ? settlePoll.remainingSec : declaredSec;
      await this.postSurfingEvent(browserId, {
        action: 'status',
        state: 'OPENING_WORKER_TAB',
        currentStep: `Loading target site (${s}s pre-timer settle)…`,
        workerRemainingSec: tab1LiveSec,
        workerTotalSec: tab1LiveSec,
        surfing: {
          pageState: 'WATCH_READY',
          preCountdownWaitSec: s,
          declaredTaskSec: declaredSec,
          remainingSec: tab1LiveSec,
        },
      });
      await sleep(1000);
    }

    // Dynamic extra watch buffer: >30s => +5..10s, <=30s => +2..5s
    const extraWatchSec = declaredSec > 30 ? randomInt(5, 10) : randomInt(2, 5);
    let totalWatchSec = declaredSec + extraWatchSec;
    let remaining = totalWatchSec;
    let elapsedSec = 0;
    let consecutivePauseChecks = 0;
    let lastTab1Remaining = declaredSec;
    let tab1LiveRemaining = 0;
    let lastTimerDecreaseAt = Date.now();
    let pollChecks = 0;
    let fallbackFixAttempts = 0;
    let earlyQuiz = false;

    while (remaining > 0) {
      if (!this.isTokenValid(browserId, token)) return;
      this.touchProgress(browserId);

      // YouTube muted auto-play on Tab 2 + native video tap fallback if Tab 1 says "not started yet"
      if (elapsedSec % 3 === 0) {
        const tab2 = this.getTab2(browserId);
        if (tab2) {
          try {
            tab2.setBackgroundThrottling(false);
          } catch {}
          const ytInfo = await tab2.executeJavaScript(YOUTUBE_AUTOPLAY_SCRIPT, true).catch(() => null);
          if (ytInfo && ytInfo.hasVideo && !ytInfo.playing && ytInfo.videoRect && elapsedSec >= 3) {
            await this.dispatchNativeTap(tab2, ytInfo.videoRect.cx, ytInfo.videoRect.cy);
          }
        }
      }

      // Poll Tab 1 at 2s, then every 3s (and every second during last 3s)
      if (elapsedSec === 2 || (elapsedSec > 0 && (elapsedSec % 3 === 0 || remaining <= 3))) {
        pollChecks += 1;
        const poll = await this.inspectTab1TimerOnly(browserId);
        if (poll) {
          if (poll.cloudflareOpen) {
            await this.handleCloudflareCheck(browserId, token, tab1);
            lastTimerDecreaseAt = Date.now();
          }
          if (poll.quizOpen) {
            earlyQuiz = true;
            await sleep(1500);
            break;
          }

          if ((poll.fallbackModalOpen || (poll.ctaCount > 0 && poll.remainingSec === 0 && elapsedSec >= 3)) && fallbackFixAttempts < 2) {
            fallbackFixAttempts += 1;
            await this.resolveFallbackButtonsSequentially(browserId, token, tab1, null);
          }

          if (poll.timerPaused) {
            if (elapsedSec >= 6) consecutivePauseChecks += 1;
            if (consecutivePauseChecks >= 2) {
              await this.closeTab2(browserId);
              await this.handlePausedTimerSkip(browserId, token, tab1);
              return;
            }
          } else {
            consecutivePauseChecks = 0;
          }

          if (poll.remainingSec > 0) {
            tab1LiveRemaining = poll.remainingSec;
            if (poll.remainingSec < lastTab1Remaining) {
              lastTab1Remaining = poll.remainingSec;
              lastTimerDecreaseAt = Date.now();
              // Sync remaining if Tab 1 still needs slightly more time + remaining extra buffer
              if (poll.remainingSec + 1 > remaining) {
                remaining = poll.remainingSec + Math.min(extraWatchSec, 3);
              }
            } else if (Date.now() - lastTimerDecreaseAt >= STALL_TIMEOUT_MS) {
              await this.recoverSession(
                browserId,
                `Tab 1 timer frozen at ${poll.remainingSec}s for 30s`
              );
              return;
            }
          } else {
            tab1LiveRemaining = 0;
            if (poll.notStarted) {
              const tab2 = this.getTab2(browserId);
              if (tab2) {
                const ytInfo = await tab2.executeJavaScript(YOUTUBE_AUTOPLAY_SCRIPT, true).catch(() => null);
                if (ytInfo?.videoRect) {
                  await this.dispatchNativeTap(tab2, ytInfo.videoRect.cx, ytInfo.videoRect.cy);
                }
              }
            }
          }
        }
      } else if (tab1LiveRemaining > 0) {
        tab1LiveRemaining = Math.max(0, tab1LiveRemaining - 1);
      }

      const stepLabel =
        tab1LiveRemaining > 0
          ? `PR ${tab1LiveRemaining}s · Watching ${remaining}s (${declaredSec}s + ${extraWatchSec}s)…`
          : `Watching ${remaining}s (${declaredSec}s + ${extraWatchSec}s buffer)…`;

      await this.postSurfingEvent(browserId, {
        action: 'status',
        state: 'EXECUTING_ACTION',
        currentStep: stepLabel,
        workerRemainingSec: remaining,
        workerTotalSec: totalWatchSec,
        extraWatchSec,
        surfing: {
          pageState: 'TIMER_RUNNING',
          declaredTaskSec: declaredSec,
          remainingSec: tab1LiveRemaining > 0 ? tab1LiveRemaining : remaining,
          extraWatchSec,
          pollCheckCount: pollChecks,
        },
      });

      await sleep(1000);
      elapsedSec += 1;
      remaining -= 1;
    }

    // Post-watch timer guard before closing Tab 2
    if (!earlyQuiz) {
      for (let g = 0; g < 6; g++) {
        if (!this.isTokenValid(browserId, token)) return;
        const guard = await this.inspectTab1TimerOnly(browserId);
        if (guard?.cloudflareOpen) {
          await this.handleCloudflareCheck(browserId, token, tab1);
        }
        if (!guard || guard.quizOpen || guard.remainingSec <= 0) break;
        if (guard.timerPaused) {
          await this.closeTab2(browserId);
          await this.handlePausedTimerSkip(browserId, token, tab1);
          return;
        }
        await this.postSurfingEvent(browserId, {
          action: 'status',
          state: 'EXECUTING_ACTION',
          currentStep: `PR timer ${guard.remainingSec}s remaining…`,
          workerRemainingSec: guard.remainingSec,
          surfing: { pageState: 'TIMER_RUNNING', remainingSec: guard.remainingSec },
        });
        const tab2 = this.getTab2(browserId);
        if (tab2 && guard.notStarted) {
          const ytInfo = await tab2.executeJavaScript(YOUTUBE_AUTOPLAY_SCRIPT, true).catch(() => null);
          if (ytInfo?.videoRect) {
            await this.dispatchNativeTap(tab2, ytInfo.videoRect.cx, ytInfo.videoRect.cy);
          }
        }
        await sleep(1000);
      }
    }

    await this.postSurfingEvent(browserId, {
      action: 'status',
      state: 'VERIFYING',
      currentStep: 'Timer finished — closing Tab 2 and restoring focus…',
      surfing: { postWatchVerified: true, remainingSec: 0 },
    });

    await this.closeTab2(browserId);
    this.touchProgress(browserId);

    // Wait briefly for PR Social visibilitychange -> Quiz OR Cloudflare check modal to open
    let quizFound = false;
    let cloudflareFound = false;
    for (let w = 0; w < 14; w++) {
      if (!this.isTokenValid(browserId, token)) return;
      await sleep(350);
      const stateAfter = await this.inspectTab1(browserId);
      if (stateAfter?.state === 'CLOUDFLARE_OPEN' || stateAfter?.cloudflareOpen) {
        cloudflareFound = true;
        break;
      }
      if (stateAfter?.state === 'QUIZ_OPEN' || stateAfter?.quizOpen) {
        quizFound = true;
        break;
      }
      if (stateAfter?.state === 'TIMER_PAUSED') {
        await this.handlePausedTimerSkip(browserId, token, tab1);
        return;
      }
      if (stateAfter?.state === 'WATCH_READY') {
        // Next task already loaded directly without quiz
        return;
      }
    }

    if (cloudflareFound) {
      const cfPassed = await this.handleCloudflareCheck(browserId, token, tab1);
      if (cfPassed) {
        await sleep(500);
        const afterCf = await this.inspectTab1(browserId);
        if (afterCf?.state === 'QUIZ_OPEN' || afterCf?.quizOpen) {
          quizFound = true;
        } else if (afterCf?.state !== 'WATCH_READY' && afterCf?.state !== 'NO_TASKS') {
          await this.finishCompletedTask(browserId, token, tab1);
          return;
        }
      }
    }

    if (quizFound) {
      const solved = await this.handleShapeQuiz(browserId, token);
      if (solved) {
        await this.finishCompletedTask(browserId, token, tab1);
      }
    }
  }

  /**
   * Automated Cloudflare Turnstile human-check solver ("Confirm that you are not a robot"):
   * Moves native Chromium pointer along a human trajectory and clicks the Turnstile checkbox
   * (including cross-origin `challenges.cloudflare.com` iframes via `mainFrame.framesInSubtree`).
   */
  async inspectCloudflareChildFrame(tab1) {
    try {
      const frames = tab1?.mainFrame?.framesInSubtree;
      if (!Array.isArray(frames)) return null;
      const cfFrame = frames.find((f) => {
        const u = String(f.url || '').toLowerCase();
        return u.includes('challenges.cloudflare.com') || u.includes('turnstile');
      });
      if (!cfFrame) return null;
      const res = await cfFrame
        .executeJavaScript(
          `(() => {
            const text = (document.body?.innerText || '').toLowerCase();
            const verifying = text.includes('verifying') || text.includes('checking');
            const success = text.includes('success') || text.includes('verified');
            const cb = document.querySelector('input[type="checkbox"], [role="checkbox"], .cb-lb, #challenge-stage label, label');
            const r = cb ? cb.getBoundingClientRect() : null;
            return {
              verifying,
              success,
              hasCheckbox: Boolean(r && r.width > 4 && r.height > 4),
              relCx: r ? Math.round(r.left + Math.min(20, Math.max(12, r.width * 0.2))) : null,
              relCy: r ? Math.round(r.top + r.height / 2) : null,
            };
          })();`,
          true
        )
        .catch(() => null);
      return res;
    } catch {
      return null;
    }
  }

  async performHumanTurnstileClick(tab1, targetX, targetY) {
    if (!tab1 || tab1.isDestroyed()) return;
    const zoom = typeof tab1.getZoomFactor === 'function' ? tab1.getZoomFactor() || 1 : 1;
    const x = Math.max(6, Math.round(targetX * zoom));
    const y = Math.max(6, Math.round(targetY * zoom));
    try {
      tab1.setBackgroundThrottling(false);
    } catch {}

    const startX = Math.max(10, x + randomInt(45, 95));
    const startY = Math.max(10, y + randomInt(-40, 45));
    try {
      const steps = 5;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const curX = Math.round(startX + (x - startX) * t + (i < steps ? randomInt(-2, 2) : 0));
        const curY = Math.round(startY + (y - startY) * t + (i < steps ? randomInt(-2, 2) : 0));
        tab1.sendInputEvent({ type: 'mouseMove', x: curX, y: curY });
        await sleep(randomInt(24, 42));
      }
      await sleep(randomInt(85, 145));
      tab1.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      await sleep(randomInt(55, 95));
      tab1.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    } catch {}
  }

  async handleCloudflareCheck(browserId, token, tab1) {
    if (!tab1 || tab1.isDestroyed()) return false;
    await this.closeTab2(browserId);

    const sess = this.sessions.get(browserId);
    if (sess) sess.intentionalWait = true;
    try {
      const res = await solveInTabCloudflarePersistently({
        wc: tab1,
        getMainWindow: this.getMainWindow,
        browserId,
        inspectScript: INSPECT_CLOUDFLARE_WIDGET_SCRIPT,
        restoreScript: RESTORE_TURNSTILE_MODAL_SCRIPT,
        targetUrl: TARGET_SURF_URL,
        maxDurationMs: 60_000,
        isActive: () => this.isTokenValid(browserId, token),
        touch: () => this.touchProgress(browserId),
        postEvent: (evt) => this.postSurfingEvent(browserId, evt),
      });

      if (res?.solved && this.isTokenValid(browserId, token)) {
        await this.postSurfingEvent(browserId, {
          action: 'status',
          state: 'VERIFYING',
          currentStep: 'Cloudflare human check passed ✓',
        });
        await sleep(500);
        return true;
      }

      if (!res?.solved && this.isTokenValid(browserId, token)) {
        await this.postSurfingEvent(browserId, {
          action: 'status',
          state: 'VERIFYING',
          currentStep: res?.timedOut
            ? 'CF 1m timeout — closing all tabs & opening fresh surfing page…'
            : 'CF verification failed — closing all tabs & opening fresh surfing page…',
        });
        await this.resetAllTabsAndReopenSurf(
          browserId,
          tab1,
          res?.timedOut ? 'Cloudflare 60s timeout' : 'Cloudflare verification error'
        );
      }

      return false;
    } finally {
      if (sess) sess.intentionalWait = false;
      this.touchProgress(browserId);
    }
  }

  /**
   * 6. On-Device Multi-Tech Shape Quiz Solver ("Tap the same shape in the picture")
   */
  async handleShapeQuiz(browserId, token) {
    const tab1 = this.getTab1(browserId);
    if (!tab1) return false;

    await this.closeTab2(browserId);

    // Poll every 250ms until both target shape card & puzzle picture are rendered, then settle 350-550ms
    let quizDom = null;
    for (let w = 0; w < 20; w++) {
      if (!this.isTokenValid(browserId, token)) return false;
      quizDom = await tab1.executeJavaScript(INSPECT_SURF_QUIZ_SCRIPT, true).catch(() => null);
      if (quizDom && quizDom.ready) break;
      await sleep(250);
    }

    if (!quizDom || !quizDom.ready) {
      await this.recoverSession(browserId, 'Shape quiz visual assets failed to appear');
      return false;
    }

    await sleep(randomInt(350, 550));

    for (let attempt = 1; attempt <= 8; attempt++) {
      if (!this.isTokenValid(browserId, token)) return false;
      this.touchProgress(browserId);

      quizDom = await tab1.executeJavaScript(INSPECT_SURF_QUIZ_SCRIPT, true).catch(() => null);
      if (!quizDom || !quizDom.ready) {
        const recheck = await this.inspectTab1(browserId);
        if (recheck && !recheck.quizOpen && recheck.state !== 'LOADING') {
          return true;
        }
        await sleep(300);
        continue;
      }

      // Capture WYSIWYG PNG screenshot of Tab 1 (with CDP Page.captureScreenshot fallback when minimized/occluded)
      const pagePngBuffer = await this.capturePageReliable(tab1);

      const solveRes = await this.quizSolver.solveDualPipeline({
        targetDataUrl: quizDom.targetDataUrl,
        puzzleDataUrl: quizDom.puzzleDataUrl,
        pagePngBuffer,
        targetRatios: quizDom.targetBox,
        puzzleRatios: quizDom.puzzleBox,
      });

      const best = solveRes.best;
      const pct = best ? Math.round(best.confidence * 100) : 0;
      const votes = best ? best.techAgreement : 0;
      const tapCssX = Math.round(
        quizDom.puzzleBox.left + (solveRes.tapNormX || 0) * quizDom.puzzleBox.width
      );
      const tapCssY = Math.round(
        quizDom.puzzleBox.top + (solveRes.tapNormY || 0) * quizDom.puzzleBox.height
      );

      await this.postSurfingEvent(browserId, {
        action: 'captcha',
        captcha: {
          active: true,
          promptText: 'Tap the same shape in the picture',
          attempt,
          maxAttempts: 8,
          pipeline: 'WYSIWYG+DOM_CV',
          consensusVotes: votes,
          totalVoters: 4,
          matchPercent: pct,
          crossPipelineDistance: solveRes.crossPipelineDistance,
          decision: solveRes.verified ? 'VERIFIED_TAP' : 'NEW_PICTURE_ZERO_GUESS',
          targetShapeLabel: solveRes.verified ? 'Matched Shape' : 'Uncertain — refreshing',
          tapX: tapCssX,
          tapY: tapCssY,
          metrics: {
            softIoU: best?.bestIouDice || 0,
            chamferScore: best?.bestChamfer || 0,
            huPolarScore: best?.huPolarScore || 0,
            eulerTopologyMatch: Boolean(best?.eulerMatch),
          },
        },
        currentStep: solveRes.verified
          ? `Shape Quiz ${pct}% (${votes}/4) — tapping verified target`
          : `Zero-Guess (${votes}/4, ${pct}%) — New picture (${attempt}/8)`,
      });

      if (!solveRes.verified) {
        if (attempt < 8) {
          await this.requestNewSurfQuizPictureAndWait(browserId, token, tab1, quizDom.puzzleSignature);
          continue;
        }
        await this.recoverSession(browserId, 'Exhausted 8 Zero-Guess New picture attempts');
        return false;
      }

      // Brief natural human pause (280–460ms) then dispatch native tap at verified shape centroid
      await sleep(randomInt(280, 460));
      await this.dispatchNativeTap(tab1, tapCssX, tapCssY, 1, {
        withDomFallback: true,
        allowElementClick: false,
      });
      this.touchProgress(browserId);

      // Fast poll (every 250ms up to 2.5s) to confirm quiz modal closes; dispatch DOM coordinate fallback if still open
      let domTapRetried = false;
      for (let v = 0; v < 10; v++) {
        if (!this.isTokenValid(browserId, token)) return false;
        await sleep(250);
        const after = await this.inspectTab1(browserId);
        if (after && !after.quizOpen && after.state !== 'LOADING') {
          if (after.state === 'TIMER_PAUSED') {
            await this.handlePausedTimerSkip(browserId, token, tab1);
            return false;
          }
          if (after.state === 'LOGIN_REQUIRED') {
            return false;
          }
          return true;
        }
        if (v === 2 && !domTapRetried && after && after.quizOpen) {
          domTapRetried = true;
          await this.triggerDomCoordinateClick(tab1, tapCssX, tapCssY, false);
        }
      }

      // If modal remained open after tap, switch picture cleanly before retrying
      if (attempt < 8) {
        await this.requestNewSurfQuizPictureAndWait(browserId, token, tab1, quizDom.puzzleSignature);
      } else {
        await this.recoverSession(browserId, 'Quiz modal stayed open after 8 attempts — resetting');
        return false;
      }
    }

    return false;
  }

  async requestNewSurfQuizPicture(browserId, tab1) {
    if (!tab1 || tab1.isDestroyed()) return false;
    const newPicBtn = await tab1.executeJavaScript(CLICK_NEW_PICTURE_SCRIPT, true).catch(() => null);
    if (!newPicBtn) return false;
    await this.tapButtonWithGestureFallback(browserId, tab1, newPicBtn.cx, newPicBtn.cy);
    return true;
  }

  async requestNewSurfQuizPictureAndWait(browserId, token, tab1, prevSignature) {
    await this.requestNewSurfQuizPicture(browserId, tab1);
    for (let i = 0; i < 7; i++) {
      if (!this.isTokenValid(browserId, token)) return;
      await sleep(220);
      const nextDom = await tab1.executeJavaScript(INSPECT_SURF_QUIZ_SCRIPT, true).catch(() => null);
      if (nextDom && nextDom.ready && prevSignature && nextDom.puzzleSignature !== prevSignature) {
        await sleep(180);
        return;
      }
    }
  }

  async finishCompletedTask(browserId, token, tab1) {
    const sess = this.sessions.get(browserId);
    if (!sess) return;

    sess.completedSinceRefresh += 1;
    const postTaskWaitSec = randomInt(3, 5);
    const shouldRefresh = sess.completedSinceRefresh >= sess.refreshEvery;
    if (shouldRefresh) {
      sess.completedSinceRefresh = 0;
      sess.refreshEvery = randomInt(3, 5);
    }

    await this.postSurfingEvent(browserId, {
      action: 'task_completed',
      completedSinceRefresh: sess.completedSinceRefresh,
      refreshEvery: sess.refreshEvery,
      postTaskWaitSec,
      willRefresh: shouldRefresh,
      currentStep: `PR Surfing ✓ · waiting ${postTaskWaitSec}s${shouldRefresh ? ' · refreshing page' : ''}`,
    });

    for (let s = postTaskWaitSec; s > 0; s--) {
      if (!this.isTokenValid(browserId, token)) return;
      this.touchProgress(browserId);
      await this.postSurfingEvent(browserId, {
        action: 'status',
        state: 'SETTLING',
        currentStep: `Task complete · next surfing task in ${s}s…`,
      });
      await sleep(1000);
    }

    if (shouldRefresh && this.isTokenValid(browserId, token) && tab1 && !tab1.isDestroyed()) {
      this.touchProgress(browserId);
      await tab1.loadURL(TARGET_SURF_URL).catch(() => {});
      await sleep(1800);
    }
  }

  postSurfingEvent(browserId, payload) {
    return new Promise((resolve) => {
      const body = JSON.stringify(payload || {});
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: this.getPort(),
          path: `/api/browsers/${encodeURIComponent(browserId)}/surfing-event`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
          },
          timeout: 2000,
        },
        (res) => {
          res.resume();
          resolve(true);
        }
      );
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
      req.write(body);
      req.end();
    });
  }

  destroy() {
    clearInterval(this.watchdogTimer);
    for (const id of Array.from(this.sessions.keys())) {
      this.stopSession(id, 'App shutting down');
    }
    this.quizSolver.destroy();
  }
}

module.exports = {
  PrSocialSurfEngine,
  TARGET_SURF_URL,
  isPrSocialSurfUrl,
};
