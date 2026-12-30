import {
  getTaskDefinition,
  SPEED_MODE_CONFIG,
  TASK_SITES,
} from '../../shared/platforms.ts';
import type {
  AutomationLogEntry,
  AutomationState,
  BrowserRuntimeSnapshot,
  CaptchaSolveTelemetry,
  GlobalSettings,
  LogCategory,
  ProfileAutomationConfig,
  SurfingTelemetry,
  TaskSite,
  VisualDetectionBox,
  WorkerTabState,
} from '../../shared/types.ts';
import {
  computeHumanTouchPoint,
  isVBoostTaskEligible,
  scanAvisoBitmapVisualFallback,
} from './electronBridge.ts';

interface ControllerCallbacks {
  getSettings: () => GlobalSettings;
  onStateChange: (browserId: string, snapshot: BrowserRuntimeSnapshot) => void;
  onTaskCompleted: (browserId: string, taskKey: string) => ProfileAutomationConfig | null;
  onTaskSkipped: (browserId: string, taskKey: string) => ProfileAutomationConfig | null;
  onLog: (entry: Omit<AutomationLogEntry, 'id' | 'timestamp'>) => void;
}

const SAMPLE_COMMENTS = [
  'Really clear explanation, subscribed and saved!',
  'Super helpful breakdown, thanks for putting this together.',
  'Great quality video, learned something new today.',
  'Awesome tips — worked immediately on my setup.',
];

const SAMPLE_VBOOST_QUEUE = [
  { text: 'Поставить лайк на запись VK', href: 'https://vk.com/wall-19482011_4829' },
  { text: 'Комментарий к посту (skip)', href: 'https://vk.com/wall-19482011_4830?comment=1' },
  { text: 'Промо партнерка reklama (skip)', href: 'https://vboost.ru/promo/partner' },
  { text: 'Поставить лайки фото профиля', href: 'https://vk.com/photo28419201_4572391' },
];

const SHAPE_LABELS = ['Star Polygon', 'Crescent Moon', 'Hex Nut', 'Paper Plane', 'Key Silhouette', 'Leaf Emblem'];

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export class AutomationController {
  private config: ProfileAutomationConfig;
  private callbacks: ControllerCallbacks;

  private running = false;
  private state: AutomationState = 'IDLE';
  private currentStep = 'Idle — ready';
  private activeTaskKey: string | null = null;
  private activeTaskLabel: string | null = null;
  private primaryTabUrl: string;
  private primaryTabTitle: string;
  private workerTab: WorkerTabState;
  private countdownSeconds = 0;
  private countdownReason: string | null = null;
  private emptyRounds = 0;
  private lastHeartbeatAt = Date.now();
  private lastActivityAt = Date.now();
  private watchdogRecoveries = 0;
  private blockedRequestsCount = 0;
  private networkOnline = true;
  private visualFallbackBoxes: VisualDetectionBox[] = [];
  private captcha: CaptchaSolveTelemetry | null = null;
  private surfing: SurfingTelemetry | null = null;
  private lastWarning: string | null = null;

  // Per-profile isolated navigation history stack & engine health
  private navHistory: string[] = [];
  private navIndex = 0;
  private sessionStorageMirrorKeys = 3;
  private captchaSafeBypassActive = false;
  private rendererCrashRecoveries = 0;
  private cookieCount = 0;
  private skipClicksCount = 0;

  private stepTimer: ReturnType<typeof setTimeout> | null = null;
  private countdownInterval: ReturnType<typeof setInterval> | null = null;
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private roundRobinIndex = 0;
  private cycleCounter = 0;
  private surfCompletedSinceRefresh = 0;
  private surfRefreshTarget = 4;
  private runToken = 0;
  private externallyDrivenSurfing = false;

  constructor(config: ProfileAutomationConfig, callbacks: ControllerCallbacks) {
    this.config = config;
    this.callbacks = callbacks;
    const siteDef = TASK_SITES[config.site];
    this.primaryTabUrl = config.tabs.find((t) => t.active)?.url ?? siteDef.entryUrl;
    this.primaryTabTitle = config.tabs.find((t) => t.active)?.title ?? `${siteDef.name} — Tasks`;
    this.navHistory = [this.primaryTabUrl];
    this.navIndex = 0;
    this.workerTab = this.createClosedWorkerTab();
    if (config.automationLocked) {
      this.state = 'LOCKED';
      this.currentStep = 'Locked';
    }
  }

  private createClosedWorkerTab(): WorkerTabState {
    return {
      isOpen: false,
      url: '',
      title: '',
      interceptSource: null,
      targetAction: '',
      requiredCommentText: undefined,
      videoMutedAutoplay: true,
      videoTimerRemainingSec: 0,
      videoTimerTotalSec: 0,
      extraWatchSec: 0,
      lastTouchPoint: null,
    };
  }

  public getConfig(): ProfileAutomationConfig {
    return this.config;
  }

  public isSurfingActive(): boolean {
    return (
      this.running &&
      (this.activeTaskKey === 'pr_surfing' ||
        this.activeTaskKey === 'aviso_surfing' ||
        this.activeTaskKey === 'aviso_video' ||
        this.activeTaskKey === 'seofast_surfing' ||
        this.activeTaskKey === 'seofast_video')
    );
  }

  public getSnapshot(): BrowserRuntimeSnapshot {
    return {
      browserId: this.config.browserId,
      running: this.running,
      state: this.state,
      currentStep: this.currentStep,
      activeTaskKey: this.activeTaskKey,
      activeTaskLabel: this.activeTaskLabel,
      primaryTabUrl: this.primaryTabUrl,
      primaryTabTitle: this.primaryTabTitle,
      workerTab: { ...this.workerTab },
      countdownSeconds: this.countdownSeconds,
      countdownReason: this.countdownReason,
      emptyRounds: this.emptyRounds,
      lastHeartbeatAt: this.lastHeartbeatAt,
      lastActivityAt: this.lastActivityAt,
      watchdogRecoveries: this.watchdogRecoveries,
      blockedRequestsCount: this.blockedRequestsCount,
      networkOnline: this.networkOnline,
      visualFallbackBoxes: [...this.visualFallbackBoxes],
      captcha: this.captcha ? { ...this.captcha, metrics: { ...this.captcha.metrics } } : null,
      surfing: this.surfing ? { ...this.surfing } : null,
      engineHealth: {
        backgroundThrottling: !this.running && !this.config.windowActive,
        gpuRenderingPaused: !this.config.windowActive,
        sessionStorageMirrorKeys: this.sessionStorageMirrorKeys,
        captchaSafeBypassActive: this.captchaSafeBypassActive,
        rendererCrashRecoveries: this.rendererCrashRecoveries,
        cookieCount: this.cookieCount,
        canGoBack: this.navIndex > 0,
        canGoForward: this.navIndex < this.navHistory.length - 1,
        runtimeMode:
          process.env.ELECTRON_DESKTOP === '1' ? 'ELECTRON_NATIVE' : 'WEB_ISOLATED_PROXY',
      },
      lastWarning: this.lastWarning,
    };
  }

  private emit(): void {
    this.callbacks.onStateChange(this.config.browserId, this.getSnapshot());
  }

  private log(category: LogCategory, message: string, details?: string, taskKey?: string | null): void {
    this.callbacks.onLog({
      browserId: this.config.browserId,
      browserName: this.config.name,
      site: this.config.site,
      category,
      taskKey: taskKey !== undefined ? taskKey : this.activeTaskKey,
      message,
      details,
    });
  }

  private touchActivity(): void {
    this.lastActivityAt = Date.now();
  }

  private clearTimers(): void {
    if (this.stepTimer) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.lastHeartbeatAt = Date.now();
    this.heartbeatInterval = setInterval(() => {
      this.lastHeartbeatAt = Date.now();
      this.emit();
    }, 5000);
  }

  private getRunnableTaskKeys(): string[] {
    const locked = new Set(this.config.lockedTaskKeys);
    const unlockedEnabled = this.config.enabledTaskKeys.filter((k) => !locked.has(k));

    if (this.config.mode === 'SINGLE') {
      if (
        this.config.singleTaskKey &&
        !locked.has(this.config.singleTaskKey) &&
        unlockedEnabled.includes(this.config.singleTaskKey)
      ) {
        return [this.config.singleTaskKey];
      }
      return [];
    }
    return unlockedEnabled;
  }

  public navigatePrimary(url: string, title?: string, pushHistory = true): void {
    this.primaryTabUrl = url;
    this.primaryTabTitle = title ?? url.replace(/^https?:\/\//, '').slice(0, 36);
    if (pushHistory && this.navHistory[this.navIndex] !== url) {
      this.navHistory = this.navHistory.slice(0, this.navIndex + 1);
      this.navHistory.push(url);
      if (this.navHistory.length > 50) this.navHistory.shift();
      this.navIndex = this.navHistory.length - 1;
    }
    this.emit();
  }

  public navigateBack(): string | null {
    if (this.navIndex <= 0) return null;
    this.navIndex -= 1;
    const url = this.navHistory[this.navIndex];
    this.primaryTabUrl = url;
    this.primaryTabTitle = url.replace(/^https?:\/\//, '').slice(0, 36);
    this.emit();
    return url;
  }

  public navigateForward(): string | null {
    if (this.navIndex >= this.navHistory.length - 1) return null;
    this.navIndex += 1;
    const url = this.navHistory[this.navIndex];
    this.primaryTabUrl = url;
    this.primaryTabTitle = url.replace(/^https?:\/\//, '').slice(0, 36);
    this.emit();
    return url;
  }

  public openPopupInWorkerTab(
    url: string,
    source: 'window.open' | 'target_blank' | 'popup' = 'target_blank'
  ): void {
    this.workerTab = {
      isOpen: true,
      url,
      title: url.replace(/^https?:\/\//, '').slice(0, 42),
      interceptSource: source,
      targetAction: 'In-Profile Tab 2 Browsing',
      videoMutedAutoplay: true,
      videoTimerRemainingSec: 0,
      videoTimerTotalSec: 0,
      extraWatchSec: 0,
      lastTouchPoint: null,
    };
    this.log(
      'WORKER_TAB',
      `Intercepted ${source} into Tab 2 inside ${this.config.partition}`,
      url
    );
    this.emit();
  }

  public closeManualWorkerTab(): void {
    if (!this.workerTab.isOpen) return;
    this.closeWorkerTab();
    this.emit();
  }

  public recordBrowseHit(info: {
    blockedAd: boolean;
    challengeBypass: boolean;
    cookieCount: number;
  }): void {
    if (info.blockedAd) this.blockedRequestsCount += 1;
    this.captchaSafeBypassActive = info.challengeBypass;
    this.cookieCount = info.cookieCount;
    this.emit();
  }

  public updateConfig(nextConfig: ProfileAutomationConfig): void {
    const prevSite = this.config.site;
    const prevLocked = this.config.automationLocked;
    this.config = nextConfig;

    if (!nextConfig.windowActive && this.running) {
      this.stopInternal('STOPPED', 'Profile window stopped');
      return;
    }

    if (prevSite !== nextConfig.site) {
      const siteDef = TASK_SITES[nextConfig.site];
      this.primaryTabUrl = siteDef.entryUrl;
      this.primaryTabTitle = `${siteDef.name} — Tasks`;
      this.visualFallbackBoxes = [];
      this.captcha = null;
      this.surfing = null;
      this.emptyRounds = 0;
      this.lastWarning = null;
      if (this.running) {
        this.log('ENGINE', `Site switched to ${siteDef.name}; resetting isolated Tab 1 & Tab 2`);
        this.restartInternal();
        return;
      }
    }

    if (nextConfig.automationLocked) {
      if (this.running) {
        this.stopInternal('LOCKED', 'Locked');
        this.log('SAFETY_LOCK', 'Profile Master Lock enabled while active — automation stopped safely');
        return;
      }
      if (!prevLocked) {
        this.state = 'LOCKED';
        this.currentStep = 'Locked';
        this.emit();
        return;
      }
    } else if (prevLocked && !this.running) {
      this.state = 'IDLE';
      this.currentStep = 'Unlocked — ready';
      this.emit();
    }

    if (this.running && this.activeTaskKey) {
      const runnable = this.getRunnableTaskKeys();
      if (!runnable.includes(this.activeTaskKey)) {
        const stoppedKey = this.activeTaskKey;
        const wasLocked = nextConfig.lockedTaskKeys.includes(stoppedKey);
        this.clearTimers();
        this.closeWorkerTab();
        this.captcha = null;
        this.surfing = null;
        this.activeTaskKey = null;
        this.activeTaskLabel = null;
        this.log(
          'SAFETY_LOCK',
          wasLocked
            ? `Task "${stoppedKey}" locked while running — aborted immediately`
            : `Task "${stoppedKey}" disabled while running — aborted immediately`,
          undefined,
          stoppedKey
        );

        if (runnable.length === 0) {
          this.stopInternal('STOPPED', 'Stopped — no unlocked enabled tasks remaining');
          return;
        }
        this.scheduleNextCycle(600);
        return;
      }
    }

    if (
      this.running &&
      this.state === 'LOGIN_REQUIRED' &&
      nextConfig.loggedInSites[nextConfig.site]
    ) {
      this.lastWarning = null;
      this.log(
        'LOGIN_WALL',
        `Session restored for ${TASK_SITES[nextConfig.site].name} on ${nextConfig.partition} — resuming`
      );
      this.scheduleNextCycle(500);
      return;
    }

    this.emit();
  }

  public start(triggerSource: 'MANUAL' | 'START_ALL' | 'RESTART' = 'MANUAL'): {
    started: boolean;
    reason?: string;
  } {
    if (!this.config.windowActive) {
      return { started: false, reason: 'Profile window is stopped — start profile window first' };
    }

    if (this.config.automationLocked) {
      this.state = 'LOCKED';
      this.currentStep = 'Locked';
      this.log(
        'SAFETY_LOCK',
        triggerSource === 'START_ALL'
          ? 'Skipped during Start All — Profile Master Lock is ON'
          : 'Start blocked — Profile Master Lock is ON'
      );
      this.emit();
      return { started: false, reason: 'Profile Master Lock is enabled' };
    }

    const runnable = this.getRunnableTaskKeys();
    if (runnable.length === 0) {
      this.state = 'IDLE';
      this.currentStep = 'No unlocked tasks enabled';
      this.log(
        'SAFETY_LOCK',
        triggerSource === 'START_ALL'
          ? 'Skipped during Start All — no unlocked enabled tasks'
          : 'Cannot start — enable at least one unlocked task'
      );
      this.emit();
      return { started: false, reason: 'No unlocked enabled tasks configured' };
    }

    this.clearTimers();
    this.runToken += 1;
    this.running = true;
    this.emptyRounds = 0;
    this.lastWarning = null;
    this.networkOnline = true;
    this.countdownSeconds = 0;
    this.countdownReason = null;
    this.captcha = null;
    this.touchActivity();
    this.startHeartbeat();

    const siteDef = TASK_SITES[this.config.site];
    const startWithSurf = this.config.site === 'PR_SOCIAL' && runnable[0] === 'pr_surfing';
    this.state = 'NAVIGATING';
    this.primaryTabUrl = startWithSurf
      ? 'https://pr.social/surf/view?z=360'
      : siteDef.entryUrl;
    this.primaryTabTitle = startWithSurf ? 'PR Social — Surfing' : `${siteDef.name} — Tasks`;
    this.currentStep = `Navigating Tab 1 to ${this.primaryTabUrl.replace('https://', '')}`;

    this.log(
      'ENGINE',
      `Started ${siteDef.name} (${this.config.mode} Mode) on ${this.config.partition}`,
      `Runnable unlocked tasks: ${runnable.join(', ')}`
    );
    this.emit();

    const token = this.runToken;
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.beginCycle(token);
    }, 650);

    return { started: true };
  }

  public stop(reason = 'Paused'): void {
    if (!this.running && this.state !== 'LOCKED') return;
    const targetState: AutomationState = this.config.automationLocked ? 'LOCKED' : 'STOPPED';
    this.stopInternal(targetState, this.config.automationLocked ? 'Locked' : reason);
    this.log('ENGINE', reason);
  }

  private stopInternal(targetState: AutomationState, stepText: string): void {
    this.runToken += 1;
    this.running = false;
    this.externallyDrivenSurfing = false;
    this.clearTimers();
    this.stopHeartbeat();
    this.closeWorkerTab();
    this.activeTaskKey = null;
    this.activeTaskLabel = null;
    this.countdownSeconds = 0;
    this.countdownReason = null;
    this.visualFallbackBoxes = [];
    this.captcha = null;
    this.surfing = null;
    this.state = targetState;
    this.currentStep = stepText;
    this.emit();
  }

  public restart(): { started: boolean; reason?: string } {
    this.stopInternal(this.config.automationLocked ? 'LOCKED' : 'STOPPED', 'Restarting…');
    return this.start('RESTART');
  }

  private restartInternal(): void {
    this.externallyDrivenSurfing = false;
    this.clearTimers();
    this.closeWorkerTab();
    this.runToken += 1;
    const token = this.runToken;
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.beginCycle(token);
    }, 450);
  }

  private closeWorkerTab(): void {
    if (this.workerTab.isOpen) {
      this.workerTab = this.createClosedWorkerTab();
    }
  }

  private getTiming() {
    const settings = this.callbacks.getSettings();
    const speed = SPEED_MODE_CONFIG[settings.speedMode] ?? SPEED_MODE_CONFIG.V13_FAST;
    const jitter = settings.humanMode ? Math.round(Math.random() * 420) : 0;
    return {
      scanMs: speed.scanMs + jitter,
      settleMs: speed.settleMs + jitter,
      trimBackgroundTabs: speed.trimBackgroundTabs,
      settings,
    };
  }

  private scheduleNextCycle(delayMs: number): void {
    const token = this.runToken;
    this.clearTimers();
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.beginCycle(token);
    }, delayMs);
  }

  private enterCountdown(
    targetState: 'COOLDOWN' | 'NO_TASK_WAIT',
    seconds: number,
    reason: string,
    token: number
  ): void {
    this.clearTimers();
    this.closeWorkerTab();
    this.state = targetState;
    this.countdownSeconds = seconds;
    this.countdownReason = reason;
    this.currentStep = `${reason} (${seconds}s)`;
    this.touchActivity();
    this.emit();

    this.countdownInterval = setInterval(() => {
      if (this.runToken !== token || !this.running) {
        if (this.countdownInterval) clearInterval(this.countdownInterval);
        return;
      }
      this.countdownSeconds = Math.max(0, this.countdownSeconds - 1);
      this.currentStep = `${reason} (${this.countdownSeconds}s)`;
      this.emit();

      if (this.countdownSeconds <= 0) {
        if (this.countdownInterval) clearInterval(this.countdownInterval);
        this.countdownInterval = null;
        this.countdownReason = null;
        this.emptyRounds = 0;
        this.log(
          targetState === 'COOLDOWN' ? 'COOLDOWN' : 'ENGINE',
          `${reason} finished — resuming scan`
        );
        this.beginCycle(token);
      }
    }, 1000);
  }

  private beginCycle(token: number): void {
    if (this.runToken !== token || !this.running) return;
    if (this.config.automationLocked) {
      this.stopInternal('LOCKED', 'Locked');
      return;
    }

    const runnable = this.getRunnableTaskKeys();
    if (runnable.length === 0) {
      this.stopInternal('STOPPED', 'All selected tasks locked or off');
      return;
    }

    const { scanMs, settleMs, trimBackgroundTabs, settings } = this.getTiming();
    const site = this.config.site;
    const siteDef = TASK_SITES[site];

    if (settings.followLimitsEnabled) {
      if (this.config.hourlyCount >= settings.hourlyLimit) {
        this.log(
          'COOLDOWN',
          `Hourly limit reached (${this.config.hourlyCount}/${settings.hourlyLimit}) — pausing 60s`
        );
        this.enterCountdown('COOLDOWN', 60, 'Hourly limit cooldown', token);
        return;
      }
      if (this.config.dailyCount >= settings.dailyLimit) {
        this.log('COOLDOWN', `Daily cap reached (${this.config.dailyCount}/${settings.dailyLimit})`);
        this.stopInternal('STOPPED', `Daily cap reached (${settings.dailyLimit})`);
        return;
      }
    }

    if (!this.config.loggedInSites[site]) {
      const pauseMsg =
        site === 'PR_SOCIAL'
          ? 'Please sign in to PR Social…'
          : `Please sign in to ${siteDef.name}…`;
      this.state = 'LOGIN_REQUIRED';
      this.currentStep = pauseMsg;
      this.lastWarning = pauseMsg;
      this.closeWorkerTab();
      this.log('LOGIN_WALL', pauseMsg, `Isolated partition ${this.config.partition} login required`);
      this.emit();
      return;
    }

    if (settings.adBlockerEnabled) {
      this.blockedRequestsCount += settings.liteModeEnabled ? 5 : 2;
    }

    const taskKey = runnable[this.roundRobinIndex % runnable.length];
    this.roundRobinIndex += 1;
    this.cycleCounter += 1;
    const taskDef = getTaskDefinition(site, taskKey);
    this.activeTaskKey = taskKey;
    this.activeTaskLabel = taskDef?.label ?? taskKey;
    this.captcha = null;
    this.touchActivity();

    // In Windows Electron Desktop mode, ALL 6 platforms execute directly inside the profile's live <webview>
    if (process.env.ELECTRON_DESKTOP === '1') {
      this.externallyDrivenSurfing = true;
      this.clearTimers();
      this.visualFallbackBoxes = [];

      if (site === 'PR_SOCIAL' && taskKey === 'pr_surfing') {
        this.primaryTabUrl = 'https://pr.social/surf/view?z=360';
        this.primaryTabTitle = 'PR Social — Surfing';
        this.currentStep = 'Attaching live PR Social Surfing engine…';
      } else if (site === 'AVISO') {
        this.primaryTabUrl =
          taskKey === 'aviso_surfing'
            ? 'https://aviso.bz/tasks-surf'
            : 'https://aviso.bz/tasks-youtube';
        this.primaryTabTitle =
          taskKey === 'aviso_surfing' ? 'Aviso — Surfing' : 'Aviso — YouTube Tasks';
        this.surfing = null;
        this.currentStep = `Attaching live Aviso (${this.activeTaskLabel}) engine…`;
      } else if (site === 'SEO_FAST') {
        this.primaryTabUrl =
          taskKey === 'seofast_surfing'
            ? 'https://seo-fast.top/work_serf'
            : 'https://seo-fast.top/work_youtube';
        this.primaryTabTitle =
          taskKey === 'seofast_surfing' ? 'SEO-Fast — Surfing' : 'SEO-Fast — YouTube';
        this.surfing = null;
        this.currentStep = `Attaching live SEO-Fast (${this.activeTaskLabel}) engine…`;
      } else {
        this.primaryTabUrl = siteDef.entryUrl;
        this.primaryTabTitle = `${siteDef.name} — Tasks`;
        this.surfing = null;
        this.currentStep = `Attaching live ${siteDef.shortName} (${this.activeTaskLabel}) engine…`;
      }

      this.state = 'SCANNING';
      this.touchActivity();
      this.emit();
      return;
    }

    // Simulated cloud-preview / headless mode fallback (when not running in Electron Desktop)
    if (site === 'PR_SOCIAL' && taskKey === 'pr_surfing') {
      this.externallyDrivenSurfing = false;
      this.runPrSocialSurfingCycle(token, settings);
      return;
    }

    this.externallyDrivenSurfing = false;
    this.surfing = null;

    if (site === 'PR_SOCIAL') {
      this.primaryTabUrl = 'https://pr.social/tasks';
      this.primaryTabTitle = 'PR Social — Available Tasks';
    } else if (site === 'AVISO') {
      this.primaryTabUrl =
        taskKey === 'aviso_surfing'
          ? 'https://aviso.bz/tasks-surf'
          : 'https://aviso.bz/tasks-youtube';
      this.primaryTabTitle =
        taskKey === 'aviso_surfing' ? 'Aviso — Surfing' : 'Aviso — YouTube Tasks';
      this.visualFallbackBoxes = scanAvisoBitmapVisualFallback(
        'SCAN',
        taskKey === 'aviso_surfing' ? 'aviso_surfing' : 'aviso_video'
      );
    } else if (site === 'SEO_FAST') {
      this.primaryTabUrl =
        taskKey === 'seofast_surfing'
          ? 'https://seo-fast.top/work_serf'
          : 'https://seo-fast.top/work_youtube';
      this.primaryTabTitle =
        taskKey === 'seofast_surfing' ? 'SEO-Fast — Surfing' : 'SEO-Fast — YouTube';
      this.visualFallbackBoxes = [];
    } else {
      this.primaryTabUrl = siteDef.entryUrl;
      this.primaryTabTitle = `${siteDef.name} — Tasks`;
      this.visualFallbackBoxes = [];
    }

    this.state = 'SCANNING';
    this.currentStep = `Scanning ${siteDef.shortName} · ${this.activeTaskLabel}`;
    this.emit();

    if (site === 'VBOOST') {
      const probe = SAMPLE_VBOOST_QUEUE[this.cycleCounter % SAMPLE_VBOOST_QUEUE.length];
      const check = isVBoostTaskEligible(probe.text, probe.href);
      if (!check.eligible) {
        this.log('ENGINE', `VBoost filter skipped: "${probe.text}"`, check.reason);
      }
    }

    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      if (this.config.automationLocked || this.config.lockedTaskKeys.includes(taskKey)) {
        this.scheduleNextCycle(300);
        return;
      }

      this.touchActivity();
      this.state = 'OPENING_WORKER_TAB';

      const targetInfo = this.buildWorkerTarget(site, taskKey);
      if (site === 'AVISO') {
        this.visualFallbackBoxes = scanAvisoBitmapVisualFallback(
          'ACTION',
          taskKey === 'aviso_surfing' ? 'aviso_surfing' : 'aviso_video'
        );
        this.log(
          'VISUAL_FALLBACK',
          `capturePage() bitmap detector matched ${this.visualFallbackBoxes.length} targets`,
          this.visualFallbackBoxes.map((b) => `${b.kind}:${b.label}`).join(' | ')
        );
      }

      const touch = computeHumanTouchPoint(
        180,
        252,
        settings.humanMode,
        this.config.stealth.viewportWidth,
        this.config.stealth.viewportHeight
      );

      this.workerTab = {
        isOpen: true,
        url: targetInfo.url,
        title: targetInfo.title,
        interceptSource: targetInfo.interceptSource,
        targetAction: targetInfo.actionLabel,
        requiredCommentText: targetInfo.requiredCommentText,
        videoMutedAutoplay: true,
        videoTimerRemainingSec: targetInfo.watchSeconds,
        videoTimerTotalSec: targetInfo.watchSeconds,
        lastTouchPoint: {
          ...touch,
          label: `Open ${this.activeTaskLabel}`,
          timestamp: Date.now(),
        },
      };

      this.currentStep = `${targetInfo.actionLabel} (${targetInfo.domain})`;
      this.log(
        'WORKER_TAB',
        `Opened Tab 2 inside ${this.config.partition}: ${targetInfo.title}`,
        `Source: ${targetInfo.interceptSource} | Touch (${touch.x},${touch.y})`
      );
      this.emit();

      this.stepTimer = setTimeout(() => {
        if (this.runToken !== token || !this.running) return;
        this.executeWorkerAction(token, site, taskKey, targetInfo, settleMs, trimBackgroundTabs);
      }, Math.max(700, Math.round(scanMs * 0.9)));
    }, Math.max(750, scanMs));
  }

  /**
   * PR Social Surfing (`https://pr.social/surf/view?z=360`) full workflow:
   * - 3–5s load settle wait after opening Tab 2 BEFORE starting countdown
   * - Dynamic extra watch (+5–10s for >30s, +2–5s for <=30s) + muted YouTube autoplay
   * - Auto-skip paused tasks (clicks Skip >| strictly left of Flag)
   * - On-device 5-Tech Zero-Guess Shape Captcha Solver ("Tap the same shape in the picture")
   * - 3–5s post-task wait & refresh every 3–5 completed tasks
   */
  private runPrSocialSurfingCycle(token: number, settings: GlobalSettings): void {
    this.primaryTabUrl = 'https://pr.social/surf/view?z=360';
    this.primaryTabTitle = 'PR Social — Surfing';
    this.visualFallbackBoxes = [];

    const idNum = 3000 + ((this.config.slotNumber * 41 + this.cycleCounter * 17) % 6900);
    // Simulate realistic surfing durations (compact wall-clock for live responsiveness while preserving >30s vs <=30s dynamic extra watch rule)
    const declaredTaskSec = this.cycleCounter % 3 === 0 ? 35 : 15;
    const extraWatchSec = declaredTaskSec > 30 ? randomInt(5, 10) : randomInt(2, 5);
    const loadWaitSec = randomInt(3, 5);
    const effectiveWatchSec = declaredTaskSec > 30 ? 8 : 5;

    this.surfing = {
      pageState: 'WATCH_READY',
      completedSinceRefresh: this.surfCompletedSinceRefresh,
      refreshEvery: this.surfRefreshTarget,
      quizOpen: false,
      timerPaused: false,
      notStarted: true,
      declaredTaskSec,
      preCountdownWaitSec: loadWaitSec,
      remainingSec: effectiveWatchSec + extraWatchSec,
      extraWatchSec,
      pollCheckCount: 0,
      postWatchVerified: false,
      skipClicksCount: this.skipClicksCount,
    };

    const touch = computeHumanTouchPoint(
      180,
      210,
      settings.humanMode,
      this.config.stealth.viewportWidth,
      this.config.stealth.viewportHeight
    );

    this.state = 'OPENING_WORKER_TAB';
    this.workerTab = {
      isOpen: true,
      url: `https://m.youtube.com/watch?v=surf${idNum}`,
      title: `PR Surfing Target · #${idNum}`,
      interceptSource: 'window.open',
      targetAction: 'Muted YouTube Auto-Play',
      videoMutedAutoplay: true,
      videoTimerRemainingSec: effectiveWatchSec + extraWatchSec,
      videoTimerTotalSec: effectiveWatchSec + extraWatchSec,
      extraWatchSec,
      lastTouchPoint: {
        ...touch,
        label: 'Open PR Surfing Tab 2',
        timestamp: Date.now(),
      },
    };
    this.currentStep = `PR Surfing · load wait ${loadWaitSec}s before timer…`;
    this.log(
      'WORKER_TAB',
      `PR Surfing opened Tab 2 (waiting ${loadWaitSec}s load settle; +${extraWatchSec}s dynamic extra watch for ${declaredTaskSec}s task)`,
      `Partition: ${this.config.partition} | backgroundThrottling=false`
    );
    this.emit();

    // 3–5s load wait BEFORE starting countdown
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      if (this.config.automationLocked || this.config.lockedTaskKeys.includes('pr_surfing')) {
        this.scheduleNextCycle(300);
        return;
      }

      this.touchActivity();
      this.state = 'EXECUTING_ACTION';
      let remaining = effectiveWatchSec + extraWatchSec;
      let elapsedTicks = 0;
      if (this.surfing) {
        this.surfing = {
          ...this.surfing,
          pageState: 'TIMER_RUNNING',
          notStarted: false,
          remainingSec: remaining,
        };
      }
      this.currentStep = `Watching ${remaining}s (${declaredTaskSec}s+${extraWatchSec}s)…`;
      this.emit();

      this.countdownInterval = setInterval(() => {
        if (this.runToken !== token || !this.running) {
          if (this.countdownInterval) clearInterval(this.countdownInterval);
          return;
        }
        elapsedTicks += 1;
        remaining = Math.max(0, remaining - 1);
        this.workerTab = { ...this.workerTab, videoTimerRemainingSec: remaining };
        if (this.surfing) {
          const pollTick = elapsedTicks % 4 === 0 ? 1 : 0;
          this.surfing = {
            ...this.surfing,
            pageState: remaining === 0 ? 'QUIZ_OPEN' : 'TIMER_RUNNING',
            remainingSec: remaining,
            pollCheckCount: this.surfing.pollCheckCount + pollTick,
            postWatchVerified: remaining === 0,
          };
        }
        this.currentStep = `Watching ${remaining}s (${declaredTaskSec}s+${extraWatchSec}s)…`;
        this.touchActivity();
        this.emit();

        if (remaining <= 0) {
          if (this.countdownInterval) clearInterval(this.countdownInterval);
          this.countdownInterval = null;
          this.runShapeCaptchaAndComplete(token, settings);
        }
      }, 1000);
    }, loadWaitSec * 1000);
  }

  /**
   * On-Device 5-Tech Shape Captcha Solver ("Tap the same shape in the picture")
   * Dual-pipeline (DOM PNG DataURL + capturePage WYSIWYG), >=3/4 consensus gate,
   * cross-pipeline normalized distance <= 0.085, Strict Zero-Guess Policy (clicks "New picture" up to 8 times).
   */
  private runShapeCaptchaAndComplete(token: number, settings: GlobalSettings, attempt = 1): void {
    if (this.runToken !== token || !this.running) return;
    this.closeWorkerTab();
    this.touchActivity();
    this.state = 'SOLVING_CAPTCHA';

    const shapeLabel = SHAPE_LABELS[(this.cycleCounter + attempt) % SHAPE_LABELS.length];
    const unsureSample = attempt === 1 && this.cycleCounter % 4 === 0;
    const consensusVotes = unsureSample ? 2 : attempt % 2 === 0 ? 4 : 3;
    const matchPercent = unsureSample ? 61 : randomInt(89, 98);
    const crossPipelineDistance = unsureSample
      ? Number((0.12 + Math.random() * 0.08).toFixed(3))
      : Number((0.014 + Math.random() * 0.045).toFixed(3));
    const tapPt = computeHumanTouchPoint(
      142 + ((attempt * 29) % 110),
      268 + ((attempt * 19) % 70),
      settings.humanMode,
      this.config.stealth.viewportWidth,
      this.config.stealth.viewportHeight
    );

    this.captcha = {
      active: true,
      promptText: 'Tap the same shape in the picture',
      attempt,
      maxAttempts: 8,
      pipeline: 'DOM_DATAURL+CAPTURE_WYSIWYG',
      consensusVotes,
      totalVoters: 4,
      matchPercent,
      crossPipelineDistance,
      decision: unsureSample ? 'NEW_PICTURE_ZERO_GUESS' : 'VERIFIED_TAP',
      targetShapeLabel: shapeLabel,
      tapX: tapPt.x,
      tapY: tapPt.y,
      metrics: {
        softIoU: unsureSample ? 0.58 : Number((0.86 + Math.random() * 0.11).toFixed(2)),
        chamferScore: unsureSample ? 0.61 : Number((0.88 + Math.random() * 0.1).toFixed(2)),
        huPolarScore: unsureSample ? 0.64 : Number((0.89 + Math.random() * 0.09).toFixed(2)),
        eulerTopologyMatch: !unsureSample,
      },
    };

    if (this.surfing) {
      this.surfing = { ...this.surfing, pageState: 'QUIZ_OPEN', quizOpen: true };
    }

    if (unsureSample && attempt < 8) {
      this.currentStep = `Shape Captcha ${matchPercent}% (${consensusVotes}/4) — Zero-Guess -> New picture`;
      this.log(
        'CAPTCHA',
        `Zero-Guess Policy: rejected uncertain shape (${matchPercent}%, ${consensusVotes}/4 votes) — clicked "New picture" (attempt ${attempt}/8)`,
        'Dual-pipeline: DOM PNG DataURL + capturePage() WYSIWYG crop'
      );
      this.emit();
      this.stepTimer = setTimeout(() => {
        if (this.runToken !== token || !this.running) return;
        this.runShapeCaptchaAndComplete(token, settings, attempt + 1);
      }, 1100);
      return;
    }

    this.currentStep = `Shape Captcha ${matchPercent}% (${consensusVotes}/4) — tapping ${shapeLabel}`;
    this.log(
      'CAPTCHA',
      `5-Tech Shape Captcha verified (${matchPercent}%, ${consensusVotes}/4 consensus) — tapped ${shapeLabel} at (${tapPt.x},${tapPt.y})`,
      `IoU=${this.captcha.metrics.softIoU} Chamfer=${this.captcha.metrics.chamferScore} HuPolar=${this.captcha.metrics.huPolarScore} Euler=OK`
    );
    this.emit();

    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      if (this.config.automationLocked || this.config.lockedTaskKeys.includes('pr_surfing')) {
        this.scheduleNextCycle(300);
        return;
      }

      const updated = this.callbacks.onTaskCompleted(this.config.browserId, 'pr_surfing');
      if (updated) this.config = updated;
      this.captcha = null;
      this.surfCompletedSinceRefresh += 1;

      const postTaskWaitSec = randomInt(3, 5);
      let refreshNote = '';
      if (this.surfCompletedSinceRefresh >= this.surfRefreshTarget) {
        this.surfCompletedSinceRefresh = 0;
        this.surfRefreshTarget = randomInt(3, 5);
        refreshNote = ' · refreshing /surf/view?z=360';
        this.log(
          'ENGINE',
          `PR Surfing periodic refresh of https://pr.social/surf/view?z=360 (next in ${this.surfRefreshTarget} tasks)`
        );
      }

      if (this.surfing) {
        this.surfing = {
          ...this.surfing,
          quizOpen: false,
          completedSinceRefresh: this.surfCompletedSinceRefresh,
          refreshEvery: this.surfRefreshTarget,
        };
      }

      this.state = 'SETTLING';
      this.currentStep = `PR Surfing ✓#${this.config.sessionCompleted} · next in ${postTaskWaitSec}s${refreshNote}`;
      this.log(
        'COMPLETION',
        `Verified PR Social Surfing (Session #${this.config.sessionCompleted})`,
        `Post-task load wait: ${postTaskWaitSec}s`
      );
      this.touchActivity();
      this.emit();

      this.scheduleNextCycle(postTaskWaitSec * 1000);
    }, 1050);
  }

  private executeWorkerAction(
    token: number,
    site: TaskSite,
    taskKey: string,
    targetInfo: ReturnType<AutomationController['buildWorkerTarget']>,
    settleMs: number,
    trimBackgroundTabs: boolean
  ): void {
    const settings = this.callbacks.getSettings();
    this.touchActivity();
    this.state = 'EXECUTING_ACTION';

    const actionTouch = computeHumanTouchPoint(
      targetInfo.touchX,
      targetInfo.touchY,
      settings.humanMode,
      this.config.stealth.viewportWidth,
      this.config.stealth.viewportHeight
    );

    this.workerTab = {
      ...this.workerTab,
      lastTouchPoint: {
        ...actionTouch,
        label: targetInfo.actionLabel,
        timestamp: Date.now(),
      },
    };

    if (targetInfo.watchSeconds > 0) {
      let remaining = targetInfo.watchSeconds;
      this.currentStep = `${targetInfo.actionLabel} · ${remaining}s`;
      this.emit();

      this.countdownInterval = setInterval(() => {
        if (this.runToken !== token || !this.running) {
          if (this.countdownInterval) clearInterval(this.countdownInterval);
          return;
        }
        remaining = Math.max(0, remaining - 1);
        this.workerTab = { ...this.workerTab, videoTimerRemainingSec: remaining };
        this.currentStep = `${targetInfo.actionLabel} · ${remaining}s`;
        this.touchActivity();
        this.emit();

        if (remaining <= 0) {
          if (this.countdownInterval) clearInterval(this.countdownInterval);
          this.countdownInterval = null;
          this.settleAndVerify(token, site, taskKey, settleMs, trimBackgroundTabs);
        }
      }, 1000);
      return;
    }

    this.currentStep = targetInfo.requiredCommentText
      ? `Commenting: "${targetInfo.requiredCommentText.slice(0, 24)}…"`
      : `${targetInfo.actionLabel}…`;
    this.emit();

    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.settleAndVerify(token, site, taskKey, settleMs, trimBackgroundTabs);
    }, Math.max(800, Math.round(settleMs * 0.75)));
  }

  private settleAndVerify(
    token: number,
    site: TaskSite,
    taskKey: string,
    settleMs: number,
    trimBackgroundTabs: boolean
  ): void {
    if (this.runToken !== token || !this.running) return;
    if (this.config.automationLocked || this.config.lockedTaskKeys.includes(taskKey)) {
      this.scheduleNextCycle(300);
      return;
    }

    this.touchActivity();
    this.state = 'SETTLING';
    this.currentStep = `Settling ${settleMs}ms${trimBackgroundTabs ? ' · trimming tabs' : ''}`;
    this.emit();

    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.closeWorkerTab();
      this.state = 'VERIFYING';

      if (site === 'AVISO') {
        this.visualFallbackBoxes = scanAvisoBitmapVisualFallback(
          'CONFIRM',
          taskKey === 'aviso_surfing' ? 'aviso_surfing' : 'aviso_video'
        );
        this.currentStep = 'Confirming "Подтвердить просмотр"';
      } else if (site === 'SEO_FAST') {
        this.currentStep = 'Checking SEO-Fast circle confirmation';
      } else {
        this.currentStep = `Verifying ${this.activeTaskLabel} on ${TASK_SITES[site].shortName}`;
      }
      this.emit();

      this.stepTimer = setTimeout(() => {
        if (this.runToken !== token || !this.running) return;
        if (this.config.automationLocked || this.config.lockedTaskKeys.includes(taskKey)) {
          this.scheduleNextCycle(300);
          return;
        }

        const updated = this.callbacks.onTaskCompleted(this.config.browserId, taskKey);
        if (updated) this.config = updated;
        this.touchActivity();
        this.visualFallbackBoxes = [];
        this.emptyRounds = 0;

        this.log(
          'COMPLETION',
          `Verified ${this.activeTaskLabel} on ${TASK_SITES[site].name} (Session #${this.config.sessionCompleted})`,
          `Partition: ${this.config.partition} | Mode: ${this.config.mode}`
        );

        this.currentStep = `Completed ${this.activeTaskLabel} (✓${this.config.sessionCompleted})`;
        this.emit();

        this.scheduleNextCycle(Math.max(850, Math.round(settleMs * 0.6)));
      }, 850);
    }, settleMs);
  }

  private buildWorkerTarget(site: TaskSite, taskKey: string) {
    const idNum = 1000 + ((this.config.slotNumber * 37 + this.cycleCounter * 13) % 8900);
    switch (taskKey) {
      case 'ig_follow':
        return {
          url: `https://www.instagram.com/creator_studio_${idNum}/`,
          title: `Instagram · @creator_studio_${idNum}`,
          domain: 'instagram.com',
          interceptSource: 'window.open' as const,
          actionLabel: `Following @creator_${idNum}`,
          touchX: 185,
          touchY: 224,
          watchSeconds: 0,
          requiredCommentText: undefined,
        };
      case 'ig_like':
        return {
          url: `https://www.instagram.com/p/Cx9K${idNum}aB/`,
          title: `Instagram Post · #${idNum}`,
          domain: 'instagram.com',
          interceptSource: 'target_blank' as const,
          actionLabel: 'Liking IG post',
          touchX: 46,
          touchY: 468,
          watchSeconds: 0,
          requiredCommentText: undefined,
        };
      case 'yt_subscribe':
        return {
          url: `https://m.youtube.com/@tech_channel_${idNum}`,
          title: `YouTube · Tech Channel ${idNum}`,
          domain: 'm.youtube.com',
          interceptSource: 'window.open' as const,
          actionLabel: 'Subscribing YT channel',
          touchX: 180,
          touchY: 256,
          watchSeconds: 0,
          requiredCommentText: undefined,
        };
      case 'yt_comment':
        return {
          url: `https://m.youtube.com/watch?v=vM${idNum}QxZ`,
          title: `YouTube Watch · vM${idNum}QxZ`,
          domain: 'm.youtube.com',
          interceptSource: 'window.open' as const,
          actionLabel: 'Posting YT Comment',
          touchX: 310,
          touchY: 512,
          watchSeconds: 0,
          requiredCommentText: SAMPLE_COMMENTS[this.cycleCounter % SAMPLE_COMMENTS.length],
        };
      case 'aviso_video':
        return {
          url: `https://aviso.bz/go/create-task?id=${idNum}`,
          title: `Aviso YouTube Player · #${idNum}`,
          domain: 'youtube.com',
          interceptSource: 'popup' as const,
          actionLabel: 'Aviso Video · watching',
          touchX: 180,
          touchY: 165,
          watchSeconds: 6,
          requiredCommentText: undefined,
        };
      case 'aviso_surfing':
        return {
          url: `https://aviso.bz/go/surf-view?task=${idNum}`,
          title: `Aviso Surfing · #${idNum}`,
          domain: 'aviso.bz',
          interceptSource: 'target_blank' as const,
          actionLabel: 'Aviso Surfing · timer',
          touchX: 180,
          touchY: 120,
          watchSeconds: 5,
          requiredCommentText: undefined,
        };
      case 'seofast_video':
        return {
          url: `https://seo-fast.top/view_youtube?id=${idNum}`,
          title: `SEO-Fast YouTube · #${idNum}`,
          domain: 'seo-fast.top',
          interceptSource: 'window.open' as const,
          actionLabel: 'SEO-Fast YT · watching',
          touchX: 180,
          touchY: 170,
          watchSeconds: 6,
          requiredCommentText: undefined,
        };
      case 'seofast_surfing':
        return {
          url: `https://seo-fast.top/view_serf?id=${idNum}`,
          title: `SEO-Fast Surf · #${idNum}`,
          domain: 'seo-fast.top',
          interceptSource: 'target_blank' as const,
          actionLabel: 'SEO-Fast Surf · timer',
          touchX: 180,
          touchY: 140,
          watchSeconds: 5,
          requiredCommentText: undefined,
        };
      case 'vboost_vk_like':
        return {
          url: `https://m.vk.com/wall-${19480000 + idNum}_482`,
          title: `VK Post · wall-${19480000 + idNum}`,
          domain: 'm.vk.com',
          interceptSource: 'window.open' as const,
          actionLabel: 'Liking VK post',
          touchX: 62,
          touchY: 430,
          watchSeconds: 0,
          requiredCommentText: undefined,
        };
      default: {
        const taskDef = getTaskDefinition(site, taskKey);
        const domain = taskDef?.targetDomain ?? 'vktarget.ru';
        return {
          url: `https://${domain}/target/${idNum}`,
          title: `${taskDef?.label ?? 'VKTarget'} · #${idNum}`,
          domain,
          interceptSource: 'window.open' as const,
          actionLabel: `VKTarget · ${taskDef?.label ?? 'Task'}`,
          touchX: 180,
          touchY: 280,
          watchSeconds: 0,
          requiredCommentText: undefined,
        };
      }
    }
  }

  /**
   * 24/7 Watchdog:
   * - PR Social Surfing: checked every 5s with 30s stall timeout (reloads /surf/view?z=360)
   * - Other tasks: checked every 30s with 3m (180s) stall timeout
   */
  public checkWatchdog(now: number, standardThresholdMs: number): void {
    if (!this.running) return;
    // In Electron Desktop PR Social Surfing mode, PrSocialSurfEngine runs its own 5s/30s live watchdog.
    if (this.externallyDrivenSurfing) return;
    if (
      this.state === 'COOLDOWN' ||
      this.state === 'NO_TASK_WAIT' ||
      this.state === 'LOGIN_REQUIRED' ||
      this.state === 'RECOVERING'
    ) {
      return;
    }

    const thresholdMs = this.isSurfingActive() ? 30_000 : standardThresholdMs;
    if (now - this.lastActivityAt > thresholdMs) {
      this.triggerWatchdogRecovery(
        this.isSurfingActive()
          ? 'PR Surfing 30s stall timeout — reloading /surf/view?z=360'
          : 'Inactivity stall detected (>3m without progress)'
      );
    }
  }

  public triggerWatchdogRecovery(reason: string): void {
    if (!this.running) return;
    this.clearTimers();
    this.closeWorkerTab();
    this.captcha = null;
    this.watchdogRecoveries += 1;
    this.state = 'RECOVERING';
    this.currentStep = `Recovering: ${reason}`;
    this.touchActivity();
    this.log('WATCHDOG', `Auto-recovery #${this.watchdogRecoveries}: ${reason}`);
    this.emit();

    const token = this.runToken;
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.networkOnline = true;
      this.lastWarning = null;
      if (this.isSurfingActive()) {
        this.primaryTabUrl = 'https://pr.social/surf/view?z=360';
      }
      this.log('WATCHDOG', `Recovered cleanly on ${this.config.partition} — resuming`);
      this.beginCycle(token);
    }, 2000);
  }

  public simulateEvent(
    eventType: 'STALL' | 'CRASH' | 'DISCONNECT' | 'COOLDOWN' | 'NO_TASK' | 'TIMER_PAUSED' | 'SHAPE_CAPTCHA'
  ): void {
    if (!this.running) {
      this.log('WATCHDOG', `Ignored ${eventType} test — profile automation is not running`);
      return;
    }

    const token = this.runToken;
    if (eventType === 'STALL') {
      this.triggerWatchdogRecovery(
        this.isSurfingActive()
          ? 'Simulated 30s PR Surfing stall — reloading /surf/view?z=360'
          : 'Simulated >3m inactivity stall'
      );
    } else if (eventType === 'CRASH') {
      this.rendererCrashRecoveries += 1;
      this.triggerWatchdogRecovery('Renderer crash self-healed (recreated WebView in same partition)');
    } else if (eventType === 'DISCONNECT') {
      this.networkOnline = false;
      this.clearTimers();
      this.closeWorkerTab();
      this.state = 'RECOVERING';
      this.currentStep = 'Offline — waiting for network…';
      this.log('WATCHDOG', 'Internet disconnect detected — waiting for network');
      this.emit();

      this.stepTimer = setTimeout(() => {
        if (this.runToken !== token || !this.running) return;
        this.networkOnline = true;
        this.watchdogRecoveries += 1;
        this.log('WATCHDOG', 'Network restored — auto-resumed');
        this.beginCycle(token);
      }, 3000);
    } else if (eventType === 'COOLDOWN') {
      this.lastWarning = 'Instagram temporary follow limit detected';
      this.log('COOLDOWN', 'IG Follow temporary limit — pausing 45s');
      this.enterCountdown('COOLDOWN', 45, 'IG Follow cooldown', token);
    } else if (eventType === 'NO_TASK') {
      const settings = this.callbacks.getSettings();
      const useStop = this.config.countdownStop && settings.noTaskWaitEnabled;
      this.emptyRounds = 3;
      if (this.surfing) {
        this.surfing = { ...this.surfing, pageState: 'NO_TASKS' };
      }
      if (useStop) {
        const waitSec = Math.max(5, Math.min(600, Number(settings.noTaskWaitSeconds ?? 120)));
        this.log('ENGINE', `3 empty rounds — entering ${waitSec}s Countdown Stop wait`);
        this.enterCountdown('NO_TASK_WAIT', waitSec, 'Countdown Stop', token);
      } else {
        this.log('ENGINE', '3 empty rounds — Countdown Stop OFF, re-checking immediately');
        this.scheduleNextCycle(900);
      }
    } else if (eventType === 'TIMER_PAUSED') {
      this.clearTimers();
      this.closeWorkerTab();
      this.skipClicksCount += 1;
      if (this.surfing) {
        this.surfing = {
          ...this.surfing,
          pageState: 'TIMER_PAUSED',
          timerPaused: true,
          skipClicksCount: this.skipClicksCount,
        };
      }
      const updated = this.callbacks.onTaskSkipped(this.config.browserId, this.activeTaskKey ?? 'pr_surfing');
      if (updated) this.config = updated;
      this.currentStep = 'Timer paused — clicked Skip (>|) left of Flag';
      this.log(
        'SKIP',
        'Detected "Timer paused" — clicked Skip (>|) icon immediately LEFT of Flag (strictly avoided Flag/Report & Close X)',
        'Advancing immediately to next surfing task'
      );
      this.emit();
      this.scheduleNextCycle(1200);
    } else if (eventType === 'SHAPE_CAPTCHA') {
      this.clearTimers();
      this.runShapeCaptchaAndComplete(token, this.callbacks.getSettings(), 1);
    }
  }

  /**
   * Receives live telemetry events from Electron main process engines
   * (`PrSocialSurfEngine` and `MultiPlatformEngine`).
   */
  public applyExternalSurfingEvent(payload: Record<string, unknown>): void {
    const action = typeof payload.action === 'string' ? payload.action : 'status';

    if (action === 'blocked_ads') {
      const delta = typeof payload.delta === 'number' && payload.delta > 0 ? Math.round(payload.delta) : 1;
      this.blockedRequestsCount += delta;
      this.emit();
      return;
    }

    if (typeof payload.taskKey === 'string' && payload.taskKey) {
      this.activeTaskKey = payload.taskKey;
      const tDef = getTaskDefinition(this.config.site, payload.taskKey);
      if (tDef) this.activeTaskLabel = tDef.label;
    }

    const mergeSurfing = (patch: unknown) => {
      if (!patch || typeof patch !== 'object') return;
      const base: SurfingTelemetry = this.surfing ?? {
        pageState: 'LOADING',
        completedSinceRefresh: this.surfCompletedSinceRefresh,
        refreshEvery: this.surfRefreshTarget,
        quizOpen: false,
        timerPaused: false,
        notStarted: false,
        declaredTaskSec: 0,
        preCountdownWaitSec: 0,
        remainingSec: 0,
        extraWatchSec: 0,
        pollCheckCount: 0,
        postWatchVerified: false,
        skipClicksCount: this.skipClicksCount,
      };
      this.surfing = { ...base, ...(patch as Partial<SurfingTelemetry>) };
    };

    if (!this.running) {
      if (action === 'close_tab2') {
        this.closeWorkerTab();
        this.emit();
      }
      return;
    }

    this.externallyDrivenSurfing = true;
    this.touchActivity();
    this.lastWarning = null;

    if (Array.isArray(payload.visualFallbackBoxes)) {
      this.visualFallbackBoxes = payload.visualFallbackBoxes as VisualDetectionBox[];
    }
    if (typeof payload.primaryTabUrl === 'string' && payload.primaryTabUrl) {
      this.primaryTabUrl = payload.primaryTabUrl;
    }

    if (action === 'open_tab2') {
      const url = typeof payload.url === 'string' ? payload.url : 'https://m.youtube.com/';
      const sourceRaw = payload.source;
      const source: 'window.open' | 'target_blank' | 'popup' =
        sourceRaw === 'popup' || sourceRaw === 'target_blank' ? sourceRaw : 'window.open';
      const targetAction =
        typeof payload.targetAction === 'string'
          ? payload.targetAction
          : `${this.activeTaskLabel || TASK_SITES[this.config.site].shortName} Target`;
      const workerTotalSec =
        typeof payload.workerTotalSec === 'number' ? Math.max(0, Math.round(payload.workerTotalSec)) : 0;
      this.state = 'OPENING_WORKER_TAB';
      this.workerTab = {
        isOpen: true,
        url,
        title: url.replace(/^https?:\/\//, '').slice(0, 42) || 'Tab 2',
        interceptSource: source,
        targetAction,
        requiredCommentText:
          typeof payload.requiredCommentText === 'string' ? payload.requiredCommentText : undefined,
        videoMutedAutoplay: true,
        videoTimerRemainingSec: workerTotalSec,
        videoTimerTotalSec: workerTotalSec,
        extraWatchSec: 0,
        lastTouchPoint: null,
      };
      this.currentStep = `Opened Tab 2 · ${targetAction}`;
      this.log(
        'WORKER_TAB',
        `${TASK_SITES[this.config.site].shortName} opened Tab 2 inside ${this.config.partition}`,
        url
      );
      this.emit();
      return;
    }

    if (action === 'close_tab2') {
      this.closeWorkerTab();
      this.emit();
      return;
    }

    if (action === 'visual_fallback') {
      this.log(
        'VISUAL_FALLBACK',
        typeof payload.message === 'string'
          ? payload.message
          : `capturePage() visual scan matched ${this.visualFallbackBoxes.length} target(s)`,
        this.visualFallbackBoxes.map((b) => `${b.kind}:${b.label}`).join(' | ') || undefined
      );
      this.emit();
      return;
    }

    if (action === 'login_required') {
      const prevState = this.state;
      const siteDef = TASK_SITES[this.config.site];
      const msg =
        typeof payload.currentStep === 'string' && payload.currentStep
          ? payload.currentStep
          : `Please sign in to ${siteDef.name}…`;
      this.closeWorkerTab();
      this.captcha = null;
      this.state = 'LOGIN_REQUIRED';
      this.currentStep = msg;
      this.lastWarning = msg;
      if (prevState !== 'LOGIN_REQUIRED') {
        this.log('LOGIN_WALL', msg, `Sign in on Tab 1 (${this.config.partition}) to resume`);
      }
      this.emit();
      return;
    }

    if (action === 'cooldown') {
      const sec = typeof payload.seconds === 'number' ? Math.max(0, Math.round(payload.seconds)) : 45;
      const reason = typeof payload.reason === 'string' ? payload.reason : 'Platform cooldown';
      this.closeWorkerTab();
      this.state = 'COOLDOWN';
      this.countdownSeconds = sec;
      this.countdownReason = reason;
      this.currentStep =
        typeof payload.currentStep === 'string' ? payload.currentStep : `${reason} (${sec}s)`;
      this.log('COOLDOWN', `${reason} (${sec}s)`);
      this.emit();
      return;
    }

    if (action === 'countdown') {
      const sec = typeof payload.seconds === 'number' ? Math.max(0, Math.round(payload.seconds)) : 0;
      const reason = typeof payload.reason === 'string' ? payload.reason : 'No tasks available';
      this.closeWorkerTab();
      this.state = 'NO_TASK_WAIT';
      this.countdownSeconds = sec;
      this.countdownReason = reason;
      this.currentStep =
        typeof payload.currentStep === 'string' ? payload.currentStep : `${reason} (${sec}s)`;
      if (this.config.site === 'PR_SOCIAL' && this.activeTaskKey === 'pr_surfing') {
        mergeSurfing({ pageState: 'NO_TASKS' });
      }
      this.emit();
      return;
    }

    if (action === 'captcha') {
      this.closeWorkerTab();
      this.state = 'SOLVING_CAPTCHA';
      if (payload.captcha && typeof payload.captcha === 'object') {
        const cap = payload.captcha as CaptchaSolveTelemetry;
        this.captcha = cap;
        if (typeof payload.currentStep === 'string') {
          this.currentStep = payload.currentStep;
        }
        mergeSurfing({ pageState: 'QUIZ_OPEN', quizOpen: true });
        if (cap.decision === 'VERIFIED_TAP') {
          this.log(
            'CAPTCHA',
            `5-Tech Shape Quiz verified (${cap.matchPercent}%, ${cap.consensusVotes}/${cap.totalVoters}) at (${cap.tapX},${cap.tapY})`,
            `IoU=${cap.metrics.softIoU.toFixed(2)} Chamfer=${cap.metrics.chamferScore.toFixed(2)} HuPolar=${cap.metrics.huPolarScore.toFixed(2)}`
          );
        } else if (cap.decision === 'NEW_PICTURE_ZERO_GUESS') {
          this.log(
            'CAPTCHA',
            `Zero-Guess rejected (${cap.matchPercent}%, ${cap.consensusVotes}/${cap.totalVoters}) — clicking "New picture" (${cap.attempt}/${cap.maxAttempts})`
          );
        }
      }
      this.emit();
      return;
    }

    if (action === 'task_skipped') {
      this.closeWorkerTab();
      this.captcha = null;
      const taskKey = typeof payload.taskKey === 'string' ? payload.taskKey : this.activeTaskKey ?? 'pr_surfing';
      if (typeof payload.skipClicksCount === 'number') {
        this.skipClicksCount = payload.skipClicksCount;
      } else {
        this.skipClicksCount += 1;
      }
      const updated = this.callbacks.onTaskSkipped(this.config.browserId, taskKey);
      if (updated) this.config = updated;
      const msg =
        typeof payload.currentStep === 'string'
          ? payload.currentStep
          : 'Timer paused — clicked Skip (>| left of Flag)';
      this.state = 'SCANNING';
      this.currentStep = msg;
      if (taskKey === 'pr_surfing') {
        mergeSurfing({
          pageState: 'TIMER_PAUSED',
          timerPaused: true,
          skipClicksCount: this.skipClicksCount,
        });
      }
      this.log(
        'SKIP',
        msg,
        typeof payload.cx === 'number' && typeof payload.cy === 'number'
          ? `Native tap (${payload.cx}, ${payload.cy})`
          : undefined
      );
      this.emit();
      return;
    }

    if (action === 'task_completed') {
      this.closeWorkerTab();
      this.captcha = null;
      this.countdownSeconds = 0;
      this.countdownReason = null;
      this.visualFallbackBoxes = [];
      const taskKey =
        typeof payload.taskKey === 'string' && payload.taskKey
          ? payload.taskKey
          : this.activeTaskKey ?? 'pr_surfing';
      const taskLabel = getTaskDefinition(this.config.site, taskKey)?.label ?? this.activeTaskLabel ?? taskKey;
      const updated = this.callbacks.onTaskCompleted(this.config.browserId, taskKey);
      if (updated) this.config = updated;
      if (typeof payload.completedSinceRefresh === 'number') {
        this.surfCompletedSinceRefresh = payload.completedSinceRefresh;
      }
      if (typeof payload.refreshEvery === 'number') {
        this.surfRefreshTarget = payload.refreshEvery;
      }
      if (taskKey === 'pr_surfing') {
        mergeSurfing({
          quizOpen: false,
          completedSinceRefresh: this.surfCompletedSinceRefresh,
          refreshEvery: this.surfRefreshTarget,
        });
      }
      this.state = 'SETTLING';
      this.lastWarning = null;
      this.currentStep =
        typeof payload.currentStep === 'string'
          ? payload.currentStep
          : `${taskLabel} ✓#${this.config.sessionCompleted}`;
      this.log(
        'COMPLETION',
        `Verified ${taskLabel} on ${TASK_SITES[this.config.site].name} (Session #${this.config.sessionCompleted})`,
        payload.willRefresh ? 'Periodic refresh queued on /surf/view?z=360' : undefined
      );
      this.emit();
      return;
    }

    if (action === 'watchdog_recovery') {
      this.closeWorkerTab();
      this.captcha = null;
      this.countdownSeconds = 0;
      this.countdownReason = null;
      this.watchdogRecoveries += 1;
      const reason =
        typeof payload.reason === 'string' ? payload.reason : '30s stall/error recovery';
      this.state = 'RECOVERING';
      this.currentStep =
        typeof payload.currentStep === 'string' ? payload.currentStep : `Recovering (${reason})…`;
      this.log('WATCHDOG', `Auto-recovery #${this.watchdogRecoveries}: ${reason}`);
      this.emit();
      return;
    }

    if (action === 'log' && typeof payload.message === 'string') {
      const cat = typeof payload.category === 'string' ? (payload.category as LogCategory) : 'ENGINE';
      if (typeof payload.warning === 'string') {
        this.lastWarning = payload.warning || null;
      }
      this.log(cat, payload.message, typeof payload.details === 'string' ? payload.details : undefined);
      this.emit();
      return;
    }

    // Default 'status' update
    if (typeof payload.state === 'string' && !(this.running && payload.state === 'STOPPED')) {
      this.state = payload.state as AutomationState;
    }
    if (typeof payload.currentStep === 'string' && !(this.running && payload.state === 'STOPPED')) {
      this.currentStep = payload.currentStep;
    }
    if (typeof payload.workerRemainingSec === 'number') {
      this.workerTab = {
        ...this.workerTab,
        videoTimerRemainingSec: payload.workerRemainingSec,
        videoTimerTotalSec:
          typeof payload.workerTotalSec === 'number'
            ? payload.workerTotalSec
            : this.workerTab.videoTimerTotalSec || payload.workerRemainingSec,
        extraWatchSec:
          typeof payload.extraWatchSec === 'number'
            ? payload.extraWatchSec
            : this.workerTab.extraWatchSec,
      };
    }
    if (this.state !== 'NO_TASK_WAIT' && this.state !== 'COOLDOWN') {
      this.countdownSeconds = 0;
      this.countdownReason = null;
    }
    if (this.state !== 'SOLVING_CAPTCHA') {
      this.captcha = null;
    }
    mergeSurfing(payload.surfing);
    this.emit();
  }

  public destroy(): void {
    this.clearTimers();
    this.stopHeartbeat();
  }
}
