export type TaskSite =
  | 'PR_SOCIAL'
  | 'TURBO_BONUS'
  | 'AVISO'
  | 'SEO_FAST'
  | 'VBOOST'
  | 'VKTARGET';

export type AutomationMode = 'SINGLE' | 'MULTI';

export type SpeedMode = 'FAST' | 'V13_FAST' | 'SLOW';

export type SearchEngine = 'google' | 'duckduckgo' | 'bing' | 'brave';

export type AutomationState =
  | 'IDLE'
  | 'NAVIGATING'
  | 'SCANNING'
  | 'OPENING_WORKER_TAB'
  | 'EXECUTING_ACTION'
  | 'SOLVING_CAPTCHA'
  | 'SETTLING'
  | 'VERIFYING'
  | 'COOLDOWN'
  | 'NO_TASK_WAIT'
  | 'LOGIN_REQUIRED'
  | 'RECOVERING'
  | 'LOCKED'
  | 'STOPPED';

export type LogCategory =
  | 'COMPLETION'
  | 'CAPTCHA'
  | 'SKIP'
  | 'SAFETY_LOCK'
  | 'COOLDOWN'
  | 'WATCHDOG'
  | 'LOGIN_WALL'
  | 'WORKER_TAB'
  | 'VISUAL_FALLBACK'
  | 'PROXY'
  | 'ENGINE'
  | 'ERROR';

export interface TaskDefinition {
  key: string;
  label: string;
  network: string;
  description: string;
  targetDomain: string;
}

export interface UpcomingTaskDefinition {
  key: string;
  label: string;
  network: string;
  etaLabel: string;
}

export interface SiteDefinition {
  id: TaskSite;
  name: string;
  shortName: string;
  entryUrl: string;
  secondaryUrl?: string;
  accentColor: string;
  secondaryAccent: string;
  tasks: TaskDefinition[];
  upcomingTasks?: UpcomingTaskDefinition[];
  notes: string;
}

export interface DeviceStealthProfile {
  brand: string;
  deviceModel: string;
  buildCode: string;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  ramGb: number;
  cpuCores: number;
  androidVersion: string;
  chromeVersion: string;
  userAgent: string;
  customUserAgent?: string;
  secChUa: string;
  secChUaPlatform: string;
  webdriver: false;
  mutedAutoplay: true;
}

export interface ProfileProxyConfig {
  enabled: boolean;
  protocol: 'http' | 'https' | 'socks5';
  host: string;
  port: string;
  username: string;
  password: string;
  connected: boolean;
  exitIp: string;
  countryCode: string;
  countryFlag: string;
  latencyMs: number;
}

export interface BrowserTabItem {
  id: string;
  url: string;
  title: string;
  active: boolean;
  isWorker?: boolean;
}

export interface BookmarkItem {
  url: string;
  title: string;
  createdAt: string;
}

export interface HistoryItem {
  url: string;
  title: string;
  visitedAt: string;
}

export interface ProfileAutomationConfig {
  browserId: string;
  slotNumber: number;
  name: string;
  partition: string;
  accentColor: string;
  windowActive: boolean;
  muted: boolean;
  desktopSite: boolean;
  countdownStop: boolean;
  pageZoom: number;
  proxyUrl: string;
  proxyConfig: ProfileProxyConfig;
  stealth: DeviceStealthProfile;
  site: TaskSite;
  mode: AutomationMode;
  singleTaskKey: string | null;
  enabledTaskKeys: string[];
  lockedTaskKeys: string[];
  automationLocked: boolean;
  sessionCompleted: number;
  totalCompleted: number;
  skippedCount: number;
  hourlyCount: number;
  dailyCount: number;
  loggedInSites: Record<TaskSite, boolean>;
  socialLogins: Record<string, boolean>;
  tabs: BrowserTabItem[];
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
}

export interface SystemStats {
  cpuPercent: number;
  cpuCores: number;
  cpuModel: string;
  ramPercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramFreeGb: number;
  netKbps: number;
  netSessionMb: number;
  recommendedMaxActive: number;
  recommendedTotalProfiles: number;
  estimatedRamPerBrowserMb: number;
}

export interface WorkerTabState {
  isOpen: boolean;
  url: string;
  title: string;
  interceptSource: 'window.open' | 'target_blank' | 'popup' | null;
  targetAction: string;
  requiredCommentText?: string;
  videoMutedAutoplay: boolean;
  videoTimerRemainingSec: number;
  videoTimerTotalSec: number;
  extraWatchSec?: number;
  lastTouchPoint: {
    x: number;
    y: number;
    jitterX: number;
    jitterY: number;
    label: string;
    timestamp: number;
  } | null;
}

export interface VisualDetectionBox {
  id: string;
  kind: 'RED_YT_ICON' | 'GREEN_CONFIRM' | 'BLUE_ACTION';
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
}

export type SurfingPageState =
  | 'WATCH_READY'
  | 'TIMER_RUNNING'
  | 'TIMER_PAUSED'
  | 'QUIZ_OPEN'
  | 'NO_TASKS'
  | 'LOADING'
  | 'LOGIN_REQUIRED';

export interface CaptchaSolveTelemetry {
  active: boolean;
  promptText: string;
  attempt: number;
  maxAttempts: number;
  pipeline: 'DOM_DATAURL+CAPTURE_WYSIWYG';
  consensusVotes: number;
  totalVoters: number;
  matchPercent: number;
  crossPipelineDistance: number;
  decision: 'SCANNING' | 'VERIFIED_TAP' | 'NEW_PICTURE_ZERO_GUESS';
  targetShapeLabel: string;
  tapX: number;
  tapY: number;
  metrics: {
    softIoU: number;
    chamferScore: number;
    huPolarScore: number;
    eulerTopologyMatch: boolean;
  };
}

export interface SurfingTelemetry {
  pageState: SurfingPageState;
  completedSinceRefresh: number;
  refreshEvery: number;
  quizOpen: boolean;
  timerPaused: boolean;
  notStarted: boolean;
  declaredTaskSec: number;
  preCountdownWaitSec: number;
  remainingSec: number;
  extraWatchSec: number;
  pollCheckCount: number;
  postWatchVerified: boolean;
  skipClicksCount: number;
}

export interface ProfileEngineHealth {
  backgroundThrottling: boolean;
  gpuRenderingPaused: boolean;
  sessionStorageMirrorKeys: number;
  captchaSafeBypassActive: boolean;
  rendererCrashRecoveries: number;
  cookieCount: number;
  canGoBack: boolean;
  canGoForward: boolean;
  runtimeMode: 'ELECTRON_NATIVE' | 'WEB_ISOLATED_PROXY';
}

export interface BrowserRuntimeSnapshot {
  browserId: string;
  running: boolean;
  state: AutomationState;
  currentStep: string;
  activeTaskKey: string | null;
  activeTaskLabel: string | null;
  primaryTabUrl: string;
  primaryTabTitle: string;
  workerTab: WorkerTabState;
  countdownSeconds: number;
  countdownReason: string | null;
  emptyRounds: number;
  lastHeartbeatAt: number;
  lastActivityAt: number;
  watchdogRecoveries: number;
  blockedRequestsCount: number;
  networkOnline: boolean;
  visualFallbackBoxes: VisualDetectionBox[];
  captcha: CaptchaSolveTelemetry | null;
  surfing: SurfingTelemetry | null;
  engineHealth: ProfileEngineHealth;
  lastWarning: string | null;
}

export interface BrowserSlotFull {
  config: ProfileAutomationConfig;
  runtime: BrowserRuntimeSnapshot;
}

export interface GlobalSettings {
  speedMode: SpeedMode;
  humanMode: boolean;
  followLimitsEnabled: boolean;
  hourlyLimit: number;
  dailyLimit: number;
  igHourlyLimit?: number;
  igDailyLimit?: number;
  ttHourlyLimit?: number;
  ttDailyLimit?: number;
  noTaskWaitEnabled: boolean;
  noTaskWaitSeconds?: number;
  adBlockerEnabled: boolean;
  liteModeEnabled: boolean;
  showSystemHud: boolean;
  backgroundKeepAlive: boolean;
  defaultSearchEngine: SearchEngine;
  watchdogIntervalSec: number;
  stallThresholdSec: number;
}

export interface AutomationLogEntry {
  id: number;
  timestamp: string;
  browserId: string;
  browserName: string;
  site: TaskSite;
  category: LogCategory;
  taskKey: string | null;
  message: string;
  details?: string;
}

export interface DashboardSummary {
  totalBrowsers: number;
  activeWindows: number;
  activeAutomations: number;
  lockedBrowsers: number;
  unlockedBrowsers: number;
  totalLockedTasks: number;
  sessionCompletedTotal: number;
  allTimeCompletedTotal: number;
  skippedTotal: number;
  watchdogRecoveriesTotal: number;
  blockedRequestsTotal: number;
  sqliteJournalMode: string;
  platformBreakdown: Array<{
    site: TaskSite;
    name: string;
    assignedBrowsers: number;
    activeBrowsers: number;
    sessionCompleted: number;
    totalCompleted: number;
  }>;
}

export interface RealChromeInstanceInfo {
  browserId: string;
  pid: number;
  debugPort: number;
  cdpConnected: boolean;
  profileDir: string;
  currentUrl: string;
  viewport: string;
  startedAt: number;
  automationActive: boolean;
}

export interface RealChromeStatus {
  available: boolean;
  executablePath: string | null;
  browserBrand: 'Google Chrome' | 'Microsoft Edge' | 'Brave' | 'Chromium' | null;
  platform: string;
  runningCount: number;
  instances: Record<string, RealChromeInstanceInfo>;
}
