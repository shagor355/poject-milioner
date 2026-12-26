import type { GlobalSettings, ProfileAutomationConfig, SurfingPageState } from '../shared/types.ts';
import {
  buildSessionStorageMirrorScript,
  configureIsolatedPartition,
  type ElectronSessionLike,
} from './sessionIsolation.ts';

export interface ElectronWebContentsLike {
  loadURL: (url: string) => Promise<void>;
  executeJavaScript: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>;
  sendInputEvent: (event: Record<string, unknown>) => void;
  setBackgroundThrottling: (allowed: boolean) => void;
  setAudioMuted: (muted: boolean) => void;
  setZoomFactor: (factor: number) => void;
  goBack: () => void;
  goForward: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  reload: () => void;
  findInPage: (text: string) => void;
  getURL: () => string;
  focus: () => void;
  setWindowOpenHandler: (
    handler: (details: { url: string; disposition: string }) => { action: 'deny' | 'allow' }
  ) => void;
  on: (event: string, listener: (...args: unknown[]) => void) => void;
  destroy: () => void;
}

export interface InspectedSurfingPageState {
  state: SurfingPageState;
  cx: number;
  cy: number;
  openHref: string | null;
  isYoutube: boolean;
  declaredSeconds: number;
  remainingSec: number;
  quizOpen: boolean;
  timerPaused: boolean;
  notStarted: boolean;
}

/**
 * Lightweight DOM inspection script executed on Tab 1 of an isolated profile.
 * Detects WATCH_READY, TIMER_RUNNING, TIMER_PAUSED (EN & RU), QUIZ_OPEN, NO_TASKS, LOADING, LOGIN_REQUIRED.
 */
export const TAB1_DOM_INSPECT_SCRIPT = `
(() => {
  const bodyText = (document.body?.innerText || '').toLowerCase();
  const url = location.href.toLowerCase();
  if (/\\/(login|signin|auth)\\b/.test(url) && document.querySelector('input[type="password"]')) {
    return { state: 'LOGIN_REQUIRED', cx: 0, cy: 0, openHref: null, isYoutube: false, declaredSeconds: 0, remainingSec: 0, quizOpen: false, timerPaused: false, notStarted: false };
  }

  const quizOpen =
    bodyText.includes('tap the same shape') ||
    bodyText.includes('pass the check to keep') ||
    bodyText.includes('same shape in the picture');
  if (quizOpen) {
    return { state: 'QUIZ_OPEN', cx: 0, cy: 0, openHref: null, isYoutube: false, declaredSeconds: 0, remainingSec: 0, quizOpen: true, timerPaused: false, notStarted: false };
  }

  const timerPaused =
    bodyText.includes('timer paused') ||
    bodyText.includes('timer is paused') ||
    bodyText.includes('таймер приостановлен');
  if (timerPaused) {
    return { state: 'TIMER_PAUSED', cx: 0, cy: 0, openHref: null, isYoutube: false, declaredSeconds: 0, remainingSec: 0, quizOpen: false, timerPaused: true, notStarted: false };
  }

  const noTasks =
    bodyText.includes('no tasks') ||
    bodyText.includes('no more') ||
    bodyText.includes('no ads') ||
    bodyText.includes('come back later') ||
    bodyText.includes('nothing to surf') ||
    bodyText.includes('all tasks completed');
  if (noTasks) {
    return { state: 'NO_TASKS', cx: 0, cy: 0, openHref: null, isYoutube: false, declaredSeconds: 0, remainingSec: 0, quizOpen: false, timerPaused: false, notStarted: false };
  }

  const buttons = Array.from(document.querySelectorAll('a, button, [role="button"]'));
  const cta = buttons.find((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 24 || r.height < 18) return false;
    const t = (el.textContent || '').trim().toLowerCase();
    return (
      t.includes('open the video') ||
      t.includes('open the website') ||
      t.includes('open the site') ||
      t.includes('watch the video') ||
      t.includes('приступить к просмотру')
    );
  });

  const secMatch = bodyText.match(/\\b(\\d{1,3})\\s*(?:sec|seconds|s|сек)\\b/i);
  const parsedSec = secMatch ? Math.max(5, Math.min(900, Number(secMatch[1]))) : 20;
  const notStarted = bodyText.includes('not started yet');

  if (cta) {
    const rect = cta.getBoundingClientRect();
    const href = cta.getAttribute('href') || null;
    const isYoutube = /youtube|youtu\\.be|video/i.test((cta.textContent || '') + ' ' + (href || ''));
    return {
      state: 'WATCH_READY',
      cx: Math.round(rect.left + rect.width / 2),
      cy: Math.round(rect.top + rect.height / 2),
      openHref: href,
      isYoutube,
      declaredSeconds: parsedSec,
      remainingSec: parsedSec,
      quizOpen: false,
      timerPaused: false,
      notStarted,
    };
  }

  if (secMatch) {
    return {
      state: 'TIMER_RUNNING',
      cx: 0,
      cy: 0,
      openHref: null,
      isYoutube: false,
      declaredSeconds: parsedSec,
      remainingSec: parsedSec,
      quizOpen: false,
      timerPaused: false,
      notStarted,
    };
  }

  return { state: 'LOADING', cx: 0, cy: 0, openHref: null, isYoutube: false, declaredSeconds: 0, remainingSec: 0, quizOpen: false, timerPaused: false, notStarted: false };
})();
`;

/**
 * Strictly locates the Skip (>|) icon immediately to the LEFT of the Flag icon
 * in the surfing footer, explicitly forbidding Flag/Report or Close (X) clicks.
 */
export const FIND_SKIP_LEFT_OF_FLAG_SCRIPT = `
(() => {
  const icons = Array.from(document.querySelectorAll('button, a, [role="button"]')).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 16 && r.height >= 16 && r.top > window.innerHeight * 0.55;
  });
  const flagEl = icons.find((el) => /flag|report|жалоб/i.test((el.getAttribute('aria-label') || '') + ' ' + el.innerHTML));
  if (!flagEl) return null;
  const flagRect = flagEl.getBoundingClientRect();
  const leftNeighbors = icons
    .filter((el) => {
      if (el === flagEl) return false;
      const lbl = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '')).toLowerCase();
      if (lbl.includes('flag') || lbl.includes('report') || lbl.includes('close')) return false;
      const r = el.getBoundingClientRect();
      return r.right <= flagRect.left + 8 && Math.abs(r.top - flagRect.top) < 24;
    })
    .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);

  const skipEl = leftNeighbors[0];
  if (!skipEl) return null;
  const sr = skipEl.getBoundingClientRect();
  return { cx: Math.round(sr.left + sr.width / 2), cy: Math.round(sr.top + sr.height / 2) };
})();
`;

export const MUTED_YOUTUBE_AUTOPLAY_SCRIPT = `
(() => {
  const videos = Array.from(document.querySelectorAll('video'));
  for (const v of videos) {
    try {
      v.muted = true;
      v.playsInline = true;
      if (v.paused) v.play().catch(() => {});
    } catch {}
  }
  const bigBtn = document.querySelector('.ytp-large-play-button, button[aria-label*="Play"]');
  if (bigBtn && videos.some((v) => v.paused)) {
    try { bigBtn.click(); } catch {}
  }
})();
`;

/**
 * Per-Profile Isolated Tab Manager & Crash Self-Healer for Windows 11 Electron.
 * Owns Tab 1 (Primary), User Tabs (+), and Tab 2 (Ephemeral Worker/Popup Tab)
 * strictly inside `persist:browser-XX`.
 */
export class ProfileTabManager {
  public readonly browserId: string;
  public readonly partition: string;
  private tab1: ElectronWebContentsLike | null = null;
  private tab2Worker: ElectronWebContentsLike | null = null;
  private userTabs = new Map<string, ElectronWebContentsLike>();
  private lastPrimaryUrl: string;
  private crashRecoveries = 0;

  constructor(
    private profile: ProfileAutomationConfig,
    private createWebContents: (partition: string) => ElectronWebContentsLike,
    private getSession: (partition: string) => ElectronSessionLike,
    private onLog: (msg: string) => void
  ) {
    this.browserId = profile.browserId;
    this.partition = profile.partition;
    this.lastPrimaryUrl = profile.tabs.find((t) => t.active)?.url ?? 'https://pr.social/tasks';
  }

  public async initialize(settings: GlobalSettings): Promise<void> {
    const ses = this.getSession(this.partition);
    await configureIsolatedPartition(ses, this.profile, settings);
    this.spawnPrimaryTab(this.lastPrimaryUrl);
  }

  private spawnPrimaryTab(url: string): void {
    const wc = this.createWebContents(this.partition);
    this.tab1 = wc;
    wc.setBackgroundThrottling(false);
    wc.setAudioMuted(this.profile.muted);
    wc.setZoomFactor(this.profile.pageZoom / 100);

    // 100% in-profile popup routing -> NEVER spawn external Windows Chrome/Edge
    wc.setWindowOpenHandler(({ url: targetUrl }) => {
      if (/^https?:\/\//i.test(targetUrl)) {
        this.openWorkerTab(targetUrl);
      }
      return { action: 'deny' };
    });

    // Inject Captcha-Safe SessionStorage Mirror at document start
    wc.on('dom-ready', () => {
      wc.executeJavaScript(buildSessionStorageMirrorScript(this.partition)).catch(() => {});
    });

    // Renderer Crash Self-Healing inside the SAME partition
    wc.on('render-process-gone', () => {
      this.crashRecoveries += 1;
      const restoreUrl = this.lastPrimaryUrl;
      this.onLog(
        `Renderer crashed on ${this.partition} — self-healing #${this.crashRecoveries} and restoring ${restoreUrl}`
      );
      try {
        wc.destroy();
      } catch {}
      this.tab1 = null;
      this.spawnPrimaryTab(restoreUrl);
    });

    wc.loadURL(url).catch(() => {});
  }

  public openWorkerTab(url: string): ElectronWebContentsLike {
    this.closeWorkerTab();
    const wc = this.createWebContents(this.partition);
    this.tab2Worker = wc;
    wc.setBackgroundThrottling(false);
    wc.setAudioMuted(true); // Always mute worker/video tabs cleanly
    wc.setZoomFactor(this.profile.pageZoom / 100);
    wc.setWindowOpenHandler(({ url: nestedUrl }) => {
      if (/^https?:\/\//i.test(nestedUrl)) wc.loadURL(nestedUrl).catch(() => {});
      return { action: 'deny' };
    });
    wc.loadURL(url).catch(() => {});
    return wc;
  }

  public closeWorkerTab(): void {
    if (!this.tab2Worker) return;
    try {
      this.tab2Worker.destroy();
    } catch {}
    this.tab2Worker = null;
    // Immediately restore focus to Tab 1 so site receives genuine visibilitychange event
    this.tab1?.focus();
  }

  public dispatchTrustedClick(target: 'TAB1' | 'TAB2', x: number, y: number): void {
    const wc = target === 'TAB1' ? this.tab1 : this.tab2Worker;
    if (!wc) return;
    wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
  }

  public async inspectTab1(): Promise<InspectedSurfingPageState | null> {
    if (!this.tab1) return null;
    return this.tab1.executeJavaScript<InspectedSurfingPageState>(TAB1_DOM_INSPECT_SCRIPT);
  }

  public async clickSkipLeftOfFlag(): Promise<boolean> {
    if (!this.tab1) return false;
    const coords = await this.tab1.executeJavaScript<{ cx: number; cy: number } | null>(
      FIND_SKIP_LEFT_OF_FLAG_SCRIPT
    );
    if (!coords) return false;
    this.dispatchTrustedClick('TAB1', coords.cx, coords.cy);
    return true;
  }

  public async ensureWorkerYouTubeAutoplay(): Promise<void> {
    if (!this.tab2Worker) return;
    await this.tab2Worker.executeJavaScript(MUTED_YOUTUBE_AUTOPLAY_SCRIPT).catch(() => {});
  }

  public computeDynamicExtraWatchSec(declaredSec: number): number {
    if (declaredSec > 30) {
      return Math.floor(Math.random() * 6) + 5; // 5–10s
    }
    return Math.floor(Math.random() * 4) + 2; // 2–5s
  }

  public destroy(): void {
    this.closeWorkerTab();
    for (const wc of this.userTabs.values()) {
      try {
        wc.destroy();
      } catch {}
    }
    this.userTabs.clear();
    if (this.tab1) {
      try {
        this.tab1.destroy();
      } catch {}
      this.tab1 = null;
    }
  }
}
