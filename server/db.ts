import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { DatabaseSync as NodeSqliteDatabaseSync } from 'node:sqlite';
import {
  buildDefaultBrowserSeeds,
  buildStealthForDeviceIndex,
  createEmptyProxyConfig,
  getValidTaskKeysForSite,
  SITE_ORDER,
  SOCIAL_LOGINS_CATALOG,
  TASK_SITES,
} from '../shared/platforms.ts';
import type {
  AutomationLogEntry,
  BookmarkItem,
  BrowserTabItem,
  DeviceStealthProfile,
  GlobalSettings,
  HistoryItem,
  LogCategory,
  ProfileAutomationConfig,
  ProfileProxyConfig,
  SearchEngine,
  SpeedMode,
  TaskSite,
} from '../shared/types.ts';

const DATA_DIR = process.env.APP_DATA_DIR
  ? path.resolve(process.env.APP_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, '24moneybd.db');
const JSON_STORE_PATH = path.join(DATA_DIR, '24moneybd-store.json');

type SqliteCtor = new (location: string) => NodeSqliteDatabaseSync;

let db: NodeSqliteDatabaseSync | null = null;
let usingJsonFallback = false;
let currentJournalMode = 'WAL';
let sqliteProbeAttempted = false;
let cachedSqliteCtor: SqliteCtor | null = null;

interface JsonStoreState {
  profiles: ProfileAutomationConfig[];
  settings: GlobalSettings;
  logs: AutomationLogEntry[];
  nextLogId: number;
  partitionCookies: Record<string, PersistedCookieRow>;
  seededDefaults?: boolean;
}

let jsonState: JsonStoreState | null = null;
let jsonWriteTimer: ReturnType<typeof setTimeout> | null = null;

function buildDefaultSettings(): GlobalSettings {
  return {
    speedMode: 'V13_FAST',
    humanMode: true,
    followLimitsEnabled: false,
    hourlyLimit: 45,
    dailyLimit: 300,
    igHourlyLimit: 15,
    igDailyLimit: 100,
    ttHourlyLimit: 20,
    ttDailyLimit: 120,
    noTaskWaitEnabled: false,
    noTaskWaitSeconds: 120,
    adBlockerEnabled: true,
    liteModeEnabled: false,
    showSystemHud: true,
    backgroundKeepAlive: true,
    defaultSearchEngine: 'google',
    watchdogIntervalSec: 30,
    stallThresholdSec: 180,
  };
}

function getSqliteCtor(): SqliteCtor | null {
  if (sqliteProbeAttempted) return cachedSqliteCtor;
  sqliteProbeAttempted = true;
  if (process.versions.electron) {
    cachedSqliteCtor = null;
    return null;
  }
  try {
    const req = createRequire(import.meta.url);
    const mod = req('node:sqlite') as { DatabaseSync?: SqliteCtor };
    if (mod && typeof mod.DatabaseSync === 'function') {
      cachedSqliteCtor = mod.DatabaseSync;
    }
  } catch {
    cachedSqliteCtor = null;
  }
  return cachedSqliteCtor;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function flushJsonStoreSync(): void {
  if (!jsonState) return;
  try {
    ensureDataDir();
    const tmpPath = `${JSON_STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(jsonState), 'utf8');
    fs.renameSync(tmpPath, JSON_STORE_PATH);
  } catch {
    try {
      fs.writeFileSync(JSON_STORE_PATH, JSON.stringify(jsonState), 'utf8');
    } catch {}
  }
}

function scheduleJsonFlush(immediate = false): void {
  if (immediate) {
    if (jsonWriteTimer) {
      clearTimeout(jsonWriteTimer);
      jsonWriteTimer = null;
    }
    flushJsonStoreSync();
    return;
  }
  if (jsonWriteTimer) return;
  jsonWriteTimer = setTimeout(() => {
    jsonWriteTimer = null;
    flushJsonStoreSync();
  }, 150);
}

function buildInitialProfilesFromSeeds(limit?: number): ProfileAutomationConfig[] {
  const defaultLoggedIn: Record<TaskSite, boolean> = {
    PR_SOCIAL: true,
    TURBO_BONUS: true,
    AVISO: true,
    SEO_FAST: true,
    VBOOST: true,
    VKTARGET: true,
  };
  const allSeeds = buildDefaultBrowserSeeds();
  const seedsToUse = typeof limit === 'number' && limit > 0 ? allSeeds.slice(0, limit) : allSeeds;
  return seedsToUse.map((seed) => {
    const meta = buildDefaultMeta(seed.site, seed.accentColor, seed.proxyConfig);
    const proxyUrl =
      seed.proxyConfig.enabled && seed.proxyConfig.host && seed.proxyConfig.port
        ? `${seed.proxyConfig.protocol}://${seed.proxyConfig.host}:${seed.proxyConfig.port}`
        : '';
    return {
      browserId: seed.browserId,
      slotNumber: seed.slotNumber,
      name: seed.name,
      partition: seed.partition,
      accentColor: meta.accentColor,
      windowActive: true,
      muted: false,
      desktopSite: false,
      countdownStop: true,
      pageZoom: 100,
      proxyUrl,
      proxyConfig: seed.proxyConfig,
      stealth: {
        ...seed.stealth,
        webdriver: false,
        mutedAutoplay: true,
      },
      site: seed.site,
      mode: seed.mode,
      singleTaskKey: seed.singleTaskKey,
      enabledTaskKeys: [...seed.enabledTaskKeys],
      lockedTaskKeys: [...seed.lockedTaskKeys],
      automationLocked: seed.automationLocked,
      sessionCompleted: 0,
      totalCompleted: 0,
      skippedCount: 0,
      hourlyCount: 0,
      dailyCount: 0,
      loggedInSites: { ...defaultLoggedIn },
      socialLogins: meta.socialLogins,
      tabs: meta.tabs,
      bookmarks: meta.bookmarks,
      history: meta.history,
    };
  });
}

function ensureJsonStore(): JsonStoreState {
  if (jsonState) return jsonState;
  ensureDataDir();
  try {
    if (fs.existsSync(JSON_STORE_PATH)) {
      const raw = fs.readFileSync(JSON_STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<JsonStoreState>;
      const existingProfiles = Array.isArray(parsed.profiles)
        ? parsed.profiles.map(normalizeProfileObject)
        : [];
      const alreadySeeded =
        typeof parsed.seededDefaults === 'boolean'
          ? parsed.seededDefaults
          : existingProfiles.length > 0;
      const initialProfiles =
        !alreadySeeded && existingProfiles.length === 0
          ? buildInitialProfilesFromSeeds(1)
          : existingProfiles;
      jsonState = {
        profiles: initialProfiles,
        settings: normalizeSettingsObject(parsed.settings),
        logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 1500) : [],
        nextLogId: typeof parsed.nextLogId === 'number' && parsed.nextLogId > 0 ? parsed.nextLogId : 1,
        partitionCookies:
          parsed.partitionCookies && typeof parsed.partitionCookies === 'object'
            ? parsed.partitionCookies
            : {},
        seededDefaults: true,
      };
      if (!alreadySeeded && initialProfiles.length > 0) {
        flushJsonStoreSync();
      }
      return jsonState;
    }
  } catch {}

  jsonState = {
    profiles: buildInitialProfilesFromSeeds(1),
    settings: buildDefaultSettings(),
    logs: [],
    nextLogId: 1,
    partitionCookies: {},
    seededDefaults: true,
  };
  flushJsonStoreSync();
  return jsonState;
}

interface ProfileMetaJson {
  accentColor: string;
  windowActive: boolean;
  muted: boolean;
  desktopSite: boolean;
  countdownStop: boolean;
  pageZoom: number;
  skippedCount: number;
  proxyConfig: ProfileProxyConfig;
  socialLogins: Record<string, boolean>;
  tabs: BrowserTabItem[];
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
}

function buildDefaultSocialLogins(): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  for (const s of SOCIAL_LOGINS_CATALOG) {
    map[s.key] = s.key === 'instagram' || s.key === 'youtube' || s.key === 'vk';
  }
  return map;
}

function buildDefaultMeta(
  site: TaskSite,
  accentColor?: string,
  proxyConfig?: ProfileProxyConfig
): ProfileMetaJson {
  const def = TASK_SITES[site];
  return {
    accentColor: accentColor ?? def.accentColor,
    windowActive: true,
    muted: false,
    desktopSite: false,
    countdownStop: true,
    pageZoom: 100,
    skippedCount: 0,
    proxyConfig: proxyConfig ?? createEmptyProxyConfig(),
    socialLogins: buildDefaultSocialLogins(),
    tabs: [
      {
        id: 'tab-1',
        url: 'about:newtab',
        title: 'New Tab',
        active: true,
      },
    ],
    bookmarks: [
      { url: def.entryUrl, title: `${def.name} Tasks`, createdAt: new Date().toISOString() },
    ],
    history: [],
  };
}

function normalizeSettingsObject(raw?: Partial<GlobalSettings>): GlobalSettings {
  const base = buildDefaultSettings();
  if (!raw) return base;
  const rawSpeed = (raw.speedMode as string) === 'BALANCED_V13' ? 'V13_FAST' : raw.speedMode;
  const validSpeeds: SpeedMode[] = ['FAST', 'V13_FAST', 'SLOW'];
  const validEngines: SearchEngine[] = ['google', 'duckduckgo', 'bing', 'brave'];
  return {
    speedMode: rawSpeed && validSpeeds.includes(rawSpeed) ? rawSpeed : base.speedMode,
    humanMode: typeof raw.humanMode === 'boolean' ? raw.humanMode : base.humanMode,
    followLimitsEnabled:
      typeof raw.followLimitsEnabled === 'boolean'
        ? raw.followLimitsEnabled
        : base.followLimitsEnabled,
    hourlyLimit: typeof raw.hourlyLimit === 'number' ? raw.hourlyLimit : base.hourlyLimit,
    dailyLimit: typeof raw.dailyLimit === 'number' ? raw.dailyLimit : base.dailyLimit,
    igHourlyLimit: typeof raw.igHourlyLimit === 'number' ? raw.igHourlyLimit : base.igHourlyLimit,
    igDailyLimit: typeof raw.igDailyLimit === 'number' ? raw.igDailyLimit : base.igDailyLimit,
    ttHourlyLimit: typeof raw.ttHourlyLimit === 'number' ? raw.ttHourlyLimit : base.ttHourlyLimit,
    ttDailyLimit: typeof raw.ttDailyLimit === 'number' ? raw.ttDailyLimit : base.ttDailyLimit,
    noTaskWaitEnabled:
      typeof raw.noTaskWaitEnabled === 'boolean' ? raw.noTaskWaitEnabled : base.noTaskWaitEnabled,
    noTaskWaitSeconds:
      typeof raw.noTaskWaitSeconds === 'number' && Number.isFinite(raw.noTaskWaitSeconds)
        ? Math.max(5, Math.min(600, Math.round(raw.noTaskWaitSeconds)))
        : base.noTaskWaitSeconds,
    adBlockerEnabled:
      typeof raw.adBlockerEnabled === 'boolean' ? raw.adBlockerEnabled : base.adBlockerEnabled,
    liteModeEnabled:
      typeof raw.liteModeEnabled === 'boolean' ? raw.liteModeEnabled : base.liteModeEnabled,
    showSystemHud:
      typeof raw.showSystemHud === 'boolean' ? raw.showSystemHud : base.showSystemHud,
    backgroundKeepAlive:
      typeof raw.backgroundKeepAlive === 'boolean'
        ? raw.backgroundKeepAlive
        : base.backgroundKeepAlive,
    defaultSearchEngine:
      raw.defaultSearchEngine && validEngines.includes(raw.defaultSearchEngine)
        ? raw.defaultSearchEngine
        : base.defaultSearchEngine,
    watchdogIntervalSec: 30,
    stallThresholdSec: 180,
  };
}

function normalizeProfileObject(profile: ProfileAutomationConfig): ProfileAutomationConfig {
  const site = (profile.site in TASK_SITES ? profile.site : 'PR_SOCIAL') as TaskSite;
  const fallbackMeta = buildDefaultMeta(site);
  const validKeys = new Set(getValidTaskKeysForSite(site));
  const cleanLocked = Array.from(
    new Set((profile.lockedTaskKeys ?? []).filter((k) => validKeys.has(k)))
  );
  const lockedSet = new Set(cleanLocked);
  const cleanEnabled = Array.from(
    new Set((profile.enabledTaskKeys ?? []).filter((k) => validKeys.has(k) && !lockedSet.has(k)))
  );
  const singleTaskKey =
    profile.singleTaskKey &&
    validKeys.has(profile.singleTaskKey) &&
    !lockedSet.has(profile.singleTaskKey)
      ? profile.singleTaskKey
      : cleanEnabled[0] ?? null;

  const { proxyConfig: cleanProxy, proxyUrl: cleanProxyUrl } = sanitizeProxyState(
    profile.proxyConfig,
    profile.proxyUrl
  );

  return {
    ...profile,
    site,
    mode: profile.mode === 'SINGLE' ? 'SINGLE' : 'MULTI',
    singleTaskKey,
    enabledTaskKeys: cleanEnabled,
    lockedTaskKeys: cleanLocked,
    stealth: hydrateStealth(profile.stealth ?? {}, profile.slotNumber || 1),
    proxyUrl: cleanProxyUrl,
    proxyConfig: cleanProxy,
    socialLogins: profile.socialLogins ?? fallbackMeta.socialLogins,
    tabs: Array.isArray(profile.tabs) && profile.tabs.length > 0 ? profile.tabs : fallbackMeta.tabs,
    bookmarks: Array.isArray(profile.bookmarks) ? profile.bookmarks : fallbackMeta.bookmarks,
    history: Array.isArray(profile.history) ? profile.history : fallbackMeta.history,
  };
}

function sanitizeProxyState(
  raw: Partial<ProfileProxyConfig> | undefined,
  proxyUrl: string
): { proxyConfig: ProfileProxyConfig; proxyUrl: string } {
  const merged = { ...createEmptyProxyConfig(), ...(raw ?? {}) };
  const host = (merged.host ?? '').trim();
  const isLegacyDummyProxy = host === '45.142.212.61' || host === '185.220.101.42';
  const isValidRealProxy = Boolean(
    merged.enabled && merged.connected && host && (merged.exitIp ?? '').trim() && !isLegacyDummyProxy
  );
  if (!isValidRealProxy) {
    return {
      proxyConfig: createEmptyProxyConfig(),
      proxyUrl: '',
    };
  }
  return {
    proxyConfig: merged,
    proxyUrl,
  };
}

export function initDatabase(): NodeSqliteDatabaseSync | null {
  if (db) return db;
  if (usingJsonFallback) {
    ensureJsonStore();
    return null;
  }

  ensureDataDir();
  const DatabaseSync = getSqliteCtor();
  if (!DatabaseSync) {
    usingJsonFallback = true;
    currentJournalMode = 'JSON_STORE';
    ensureJsonStore();
    return null;
  }

  try {
    db = new DatabaseSync(DB_PATH);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA foreign_keys = ON;');

    const modeRow = db.prepare('PRAGMA journal_mode;').get() as
      | { journal_mode?: string }
      | undefined;
    currentJournalMode = (modeRow?.journal_mode ?? 'wal').toUpperCase();

    db.exec(`
      CREATE TABLE IF NOT EXISTS browser_profiles (
        browser_id TEXT PRIMARY KEY,
        slot_number INTEGER NOT NULL UNIQUE,
        name TEXT NOT NULL,
        partition TEXT NOT NULL UNIQUE,
        proxy_url TEXT NOT NULL DEFAULT '',
        stealth_json TEXT NOT NULL,
        site TEXT NOT NULL,
        mode TEXT NOT NULL,
        single_task_key TEXT,
        enabled_task_keys_json TEXT NOT NULL,
        locked_task_keys_json TEXT NOT NULL,
        automation_locked INTEGER NOT NULL DEFAULT 0,
        session_completed INTEGER NOT NULL DEFAULT 0,
        total_completed INTEGER NOT NULL DEFAULT 0,
        hourly_count INTEGER NOT NULL DEFAULT 0,
        daily_count INTEGER NOT NULL DEFAULT 0,
        logged_in_sites_json TEXT NOT NULL,
        meta_json TEXT NOT NULL DEFAULT '{}'
      );

      CREATE TABLE IF NOT EXISTS global_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        speed_mode TEXT NOT NULL DEFAULT 'V13_FAST',
        human_mode INTEGER NOT NULL DEFAULT 1,
        follow_limits_enabled INTEGER NOT NULL DEFAULT 0,
        hourly_limit INTEGER NOT NULL DEFAULT 45,
        daily_limit INTEGER NOT NULL DEFAULT 300,
        no_task_wait_enabled INTEGER NOT NULL DEFAULT 0,
        no_task_wait_seconds INTEGER NOT NULL DEFAULT 120,
        ad_blocker_enabled INTEGER NOT NULL DEFAULT 1,
        lite_mode_enabled INTEGER NOT NULL DEFAULT 0,
        show_system_hud INTEGER NOT NULL DEFAULT 1,
        background_keep_alive INTEGER NOT NULL DEFAULT 1,
        default_search_engine TEXT NOT NULL DEFAULT 'google',
        watchdog_interval_sec INTEGER NOT NULL DEFAULT 30,
        stall_threshold_sec INTEGER NOT NULL DEFAULT 180
      );

      CREATE TABLE IF NOT EXISTS automation_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp TEXT NOT NULL,
        browser_id TEXT NOT NULL,
        browser_name TEXT NOT NULL,
        site TEXT NOT NULL,
        category TEXT NOT NULL,
        task_key TEXT,
        message TEXT NOT NULL,
        details TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_logs_browser_id ON automation_logs(browser_id);
      CREATE INDEX IF NOT EXISTS idx_logs_category ON automation_logs(category);

      CREATE TABLE IF NOT EXISTS partition_cookies (
        partition TEXT NOT NULL,
        cookie_key TEXT NOT NULL,
        name TEXT NOT NULL,
        value TEXT NOT NULL,
        domain TEXT NOT NULL,
        path TEXT NOT NULL,
        secure INTEGER NOT NULL DEFAULT 0,
        expires_at INTEGER,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (partition, cookie_key)
      );
      CREATE INDEX IF NOT EXISTS idx_partition_cookies_part ON partition_cookies(partition);

      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);

    const profileCols = db.prepare('PRAGMA table_info(browser_profiles)').all() as Array<{
      name: string;
    }>;
    if (!profileCols.some((c) => c.name === 'proxy_url')) {
      db.exec("ALTER TABLE browser_profiles ADD COLUMN proxy_url TEXT NOT NULL DEFAULT ''");
    }
    if (!profileCols.some((c) => c.name === 'meta_json')) {
      db.exec("ALTER TABLE browser_profiles ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'");
    }

    const settingCols = db.prepare('PRAGMA table_info(global_settings)').all() as Array<{
      name: string;
    }>;
    if (!settingCols.some((c) => c.name === 'show_system_hud')) {
      db.exec('ALTER TABLE global_settings ADD COLUMN show_system_hud INTEGER NOT NULL DEFAULT 1');
    }
    if (!settingCols.some((c) => c.name === 'background_keep_alive')) {
      db.exec(
        'ALTER TABLE global_settings ADD COLUMN background_keep_alive INTEGER NOT NULL DEFAULT 1'
      );
    }
    if (!settingCols.some((c) => c.name === 'default_search_engine')) {
      db.exec(
        "ALTER TABLE global_settings ADD COLUMN default_search_engine TEXT NOT NULL DEFAULT 'google'"
      );
    }
    if (!settingCols.some((c) => c.name === 'ig_hourly_limit')) {
      db.exec('ALTER TABLE global_settings ADD COLUMN ig_hourly_limit INTEGER NOT NULL DEFAULT 15');
    }
    if (!settingCols.some((c) => c.name === 'ig_daily_limit')) {
      db.exec('ALTER TABLE global_settings ADD COLUMN ig_daily_limit INTEGER NOT NULL DEFAULT 100');
    }
    if (!settingCols.some((c) => c.name === 'tt_hourly_limit')) {
      db.exec('ALTER TABLE global_settings ADD COLUMN tt_hourly_limit INTEGER NOT NULL DEFAULT 20');
    }
    if (!settingCols.some((c) => c.name === 'tt_daily_limit')) {
      db.exec('ALTER TABLE global_settings ADD COLUMN tt_daily_limit INTEGER NOT NULL DEFAULT 120');
    }
    if (!settingCols.some((c) => c.name === 'no_task_wait_seconds')) {
      db.exec('ALTER TABLE global_settings ADD COLUMN no_task_wait_seconds INTEGER NOT NULL DEFAULT 120');
    }

    seedInitialData(db);
    return db;
  } catch {
    db = null;
    usingJsonFallback = true;
    currentJournalMode = 'JSON_STORE';
    ensureJsonStore();
    return null;
  }
}

function insertProfilesIntoSqlite(
  database: NodeSqliteDatabaseSync,
  profiles: ProfileAutomationConfig[]
): number {
  const insertStmt = database.prepare(`
    INSERT OR IGNORE INTO browser_profiles (
      browser_id, slot_number, name, partition, proxy_url, stealth_json, site, mode,
      single_task_key, enabled_task_keys_json, locked_task_keys_json,
      automation_locked, session_completed, total_completed, hourly_count, daily_count, logged_in_sites_json, meta_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let inserted = 0;
  for (const p of profiles) {
    const meta: ProfileMetaJson = {
      accentColor: p.accentColor,
      windowActive: p.windowActive,
      muted: p.muted,
      desktopSite: p.desktopSite,
      countdownStop: p.countdownStop,
      pageZoom: p.pageZoom,
      skippedCount: p.skippedCount,
      proxyConfig: p.proxyConfig,
      socialLogins: p.socialLogins,
      tabs: p.tabs,
      bookmarks: p.bookmarks,
      history: p.history,
    };
    const res = insertStmt.run(
      p.browserId,
      p.slotNumber,
      p.name.slice(0, 48),
      p.partition,
      p.proxyUrl.slice(0, 240),
      JSON.stringify(p.stealth),
      p.site,
      p.mode,
      p.singleTaskKey,
      JSON.stringify(p.enabledTaskKeys),
      JSON.stringify(p.lockedTaskKeys),
      p.automationLocked ? 1 : 0,
      p.sessionCompleted,
      p.totalCompleted,
      p.hourlyCount,
      p.dailyCount,
      JSON.stringify(p.loggedInSites),
      JSON.stringify(meta)
    );
    if (Number(res.changes) > 0) inserted += 1;
  }
  return inserted;
}

function seedInitialData(database: NodeSqliteDatabaseSync): void {
  const settingsRow = database.prepare('SELECT id FROM global_settings WHERE id = 1').get();
  if (!settingsRow) {
    database
      .prepare(
        `INSERT INTO global_settings (
          id, speed_mode, human_mode, follow_limits_enabled, hourly_limit, daily_limit,
          no_task_wait_enabled, no_task_wait_seconds, ad_blocker_enabled, lite_mode_enabled, show_system_hud,
          background_keep_alive, default_search_engine, watchdog_interval_sec, stall_threshold_sec
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run('V13_FAST', 1, 0, 45, 300, 0, 120, 1, 0, 1, 1, 'google', 30, 180);
  }

  const seededRow = database
    .prepare("SELECT value FROM app_meta WHERE key = 'seeded_defaults'")
    .get() as { value?: string } | undefined;
  const countRow = database
    .prepare('SELECT COUNT(*) as cnt FROM browser_profiles')
    .get() as { cnt: number };

  if (!seededRow && (countRow?.cnt ?? 0) === 0) {
    insertProfilesIntoSqlite(database, buildInitialProfilesFromSeeds(1));
    database
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded_defaults', '1')")
      .run();
  } else if (!seededRow && (countRow?.cnt ?? 0) > 0) {
    database
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded_defaults', '1')")
      .run();
  }

  const scrubbedLegacyProxy = database
    .prepare("SELECT value FROM app_meta WHERE key = 'cleaned_legacy_dummy_proxy_v1'")
    .get() as { value?: string } | undefined;
  if (!scrubbedLegacyProxy) {
    const rows = database
      .prepare('SELECT browser_id, proxy_url, meta_json FROM browser_profiles')
      .all() as Array<{ browser_id: string; proxy_url?: string; meta_json?: string }>;
    const updateStmt = database.prepare(
      'UPDATE browser_profiles SET proxy_url = ?, meta_json = ? WHERE browser_id = ?'
    );
    for (const r of rows) {
      let parsedMeta: Partial<ProfileMetaJson> = {};
      try {
        parsedMeta = JSON.parse(r.meta_json || '{}') as Partial<ProfileMetaJson>;
      } catch {
        parsedMeta = {};
      }
      const { proxyConfig, proxyUrl } = sanitizeProxyState(parsedMeta.proxyConfig, r.proxy_url ?? '');
      const hadLegacyOrInvalid =
        (r.proxy_url ?? '') !== proxyUrl ||
        JSON.stringify(parsedMeta.proxyConfig ?? null) !== JSON.stringify(proxyConfig);
      if (hadLegacyOrInvalid) {
        updateStmt.run(
          proxyUrl,
          JSON.stringify({ ...parsedMeta, proxyConfig }),
          r.browser_id
        );
      }
    }
    database
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('cleaned_legacy_dummy_proxy_v1', '1')")
      .run();
  }

  const countdownDefaultOffMigrated = database
    .prepare("SELECT value FROM app_meta WHERE key = 'no_task_wait_default_off_v1'")
    .get() as { value?: string } | undefined;
  if (!countdownDefaultOffMigrated) {
    database
      .prepare(
        'UPDATE global_settings SET no_task_wait_enabled = 0, no_task_wait_seconds = COALESCE(no_task_wait_seconds, 120) WHERE id = 1'
      )
      .run();
    database
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('no_task_wait_default_off_v1', '1')")
      .run();
  }
}

export function restoreDefaultBrowserSeeds(): {
  added: ProfileAutomationConfig[];
  all: ProfileAutomationConfig[];
} {
  const database = initDatabase();
  const seeds = buildInitialProfilesFromSeeds();

  if (!database) {
    const store = ensureJsonStore();
    const existingIds = new Set(store.profiles.map((p) => p.browserId));
    const existingSlots = new Set(store.profiles.map((p) => p.slotNumber));
    const added: ProfileAutomationConfig[] = [];
    for (const seed of seeds) {
      if (existingIds.has(seed.browserId) || existingSlots.has(seed.slotNumber)) continue;
      store.profiles.push(seed);
      added.push(structuredClone(seed));
    }
    store.seededDefaults = true;
    scheduleJsonFlush(true);
    return {
      added,
      all: getAllBrowserProfiles(),
    };
  }

  const existingIds = new Set(getAllBrowserProfiles().map((p) => p.browserId));
  insertProfilesIntoSqlite(database, seeds);
  database
    .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded_defaults', '1')")
    .run();
  const all = getAllBrowserProfiles();
  const added = all.filter((p) => !existingIds.has(p.browserId));
  return { added, all };
}

export function getJournalMode(): string {
  initDatabase();
  return currentJournalMode;
}

interface ProfileRow {
  browser_id: string;
  slot_number: number;
  name: string;
  partition: string;
  proxy_url?: string;
  stealth_json: string;
  site: string;
  mode: string;
  single_task_key: string | null;
  enabled_task_keys_json: string;
  locked_task_keys_json: string;
  automation_locked: number;
  session_completed: number;
  total_completed: number;
  hourly_count: number;
  daily_count: number;
  logged_in_sites_json: string;
  meta_json?: string;
}

function hydrateStealth(raw: Partial<DeviceStealthProfile>, slotNumber: number): DeviceStealthProfile {
  const fallback = buildStealthForDeviceIndex(Math.max(0, slotNumber - 1)).stealth;
  return {
    ...fallback,
    ...raw,
    webdriver: false,
    mutedAutoplay: true,
  };
}

function rowToProfile(row: ProfileRow): ProfileAutomationConfig {
  const site = (row.site in TASK_SITES ? row.site : 'PR_SOCIAL') as TaskSite;
  const validKeys = new Set(getValidTaskKeysForSite(site));
  const rawLocked: string[] = JSON.parse(row.locked_task_keys_json || '[]');
  const lockedTaskKeys = Array.from(new Set(rawLocked.filter((k) => validKeys.has(k))));
  const lockedSet = new Set(lockedTaskKeys);

  const rawEnabled: string[] = JSON.parse(row.enabled_task_keys_json || '[]');
  const enabledTaskKeys = Array.from(
    new Set(rawEnabled.filter((k) => validKeys.has(k) && !lockedSet.has(k)))
  );

  const singleTaskKey =
    row.single_task_key && validKeys.has(row.single_task_key) && !lockedSet.has(row.single_task_key)
      ? row.single_task_key
      : enabledTaskKeys[0] ?? null;

  const parsedMeta: Partial<ProfileMetaJson> = JSON.parse(row.meta_json || '{}');
  const fallbackMeta = buildDefaultMeta(site);

  const { proxyConfig, proxyUrl: cleanProxyUrl } = sanitizeProxyState(
    parsedMeta.proxyConfig,
    row.proxy_url ?? ''
  );

  return {
    browserId: row.browser_id,
    slotNumber: row.slot_number,
    name: row.name,
    partition: row.partition,
    accentColor: parsedMeta.accentColor ?? fallbackMeta.accentColor,
    windowActive: typeof parsedMeta.windowActive === 'boolean' ? parsedMeta.windowActive : true,
    muted: Boolean(parsedMeta.muted),
    desktopSite: Boolean(parsedMeta.desktopSite),
    countdownStop: typeof parsedMeta.countdownStop === 'boolean' ? parsedMeta.countdownStop : true,
    pageZoom: typeof parsedMeta.pageZoom === 'number' ? parsedMeta.pageZoom : 100,
    proxyUrl: cleanProxyUrl,
    proxyConfig,
    stealth: hydrateStealth(JSON.parse(row.stealth_json || '{}'), row.slot_number),
    site,
    mode: row.mode === 'SINGLE' ? 'SINGLE' : 'MULTI',
    singleTaskKey,
    enabledTaskKeys,
    lockedTaskKeys,
    automationLocked: Boolean(row.automation_locked),
    sessionCompleted: row.session_completed,
    totalCompleted: row.total_completed,
    skippedCount: typeof parsedMeta.skippedCount === 'number' ? parsedMeta.skippedCount : 0,
    hourlyCount: row.hourly_count,
    dailyCount: row.daily_count,
    loggedInSites: JSON.parse(row.logged_in_sites_json),
    socialLogins: parsedMeta.socialLogins ?? fallbackMeta.socialLogins,
    tabs: Array.isArray(parsedMeta.tabs) && parsedMeta.tabs.length > 0 ? parsedMeta.tabs : fallbackMeta.tabs,
    bookmarks: Array.isArray(parsedMeta.bookmarks) ? parsedMeta.bookmarks : fallbackMeta.bookmarks,
    history: Array.isArray(parsedMeta.history) ? parsedMeta.history : fallbackMeta.history,
  };
}

export function getAllBrowserProfiles(): ProfileAutomationConfig[] {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    return [...store.profiles]
      .sort((a, b) => a.slotNumber - b.slotNumber)
      .map((p) => structuredClone(p));
  }
  const rows = database
    .prepare('SELECT * FROM browser_profiles ORDER BY slot_number ASC')
    .all() as unknown as ProfileRow[];
  return rows.map(rowToProfile);
}

export function getBrowserProfile(browserId: string): ProfileAutomationConfig | null {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    const found = store.profiles.find((p) => p.browserId === browserId);
    return found ? structuredClone(found) : null;
  }
  const row = database
    .prepare('SELECT * FROM browser_profiles WHERE browser_id = ?')
    .get(browserId) as unknown as ProfileRow | undefined;
  return row ? rowToProfile(row) : null;
}

export function createBrowserProfilesInDb(options: {
  count: number;
  site: TaskSite | 'MIXED';
  deviceIndex?: number;
  customStealth?: Partial<DeviceStealthProfile>;
  accentColor?: string;
  proxyUrl?: string;
  namePrefix?: string;
  cloneSource?: ProfileAutomationConfig | null;
}): ProfileAutomationConfig[] {
  const database = initDatabase();
  const safeCount = Math.max(1, Math.min(100, Math.round(options.count)));
  const defaultLoggedIn: Record<TaskSite, boolean> = {
    PR_SOCIAL: true,
    TURBO_BONUS: true,
    AVISO: true,
    SEO_FAST: true,
    VBOOST: true,
    VKTARGET: true,
  };

  if (!database) {
    const store = ensureJsonStore();
    let nextSlot = store.profiles.reduce((max, p) => Math.max(max, p.slotNumber), 0) + 1;
    const created: ProfileAutomationConfig[] = [];

    for (let i = 0; i < safeCount; i++) {
      const slotNumber = nextSlot++;
      const padded = String(slotNumber).padStart(2, '0');
      const browserId = `browser-${padded}`;
      const partition = `persist:${browserId}`;
      const clone = options.cloneSource;
      const assignedSite: TaskSite = clone
        ? clone.site
        : options.site === 'MIXED'
          ? SITE_ORDER[(slotNumber - 1) % SITE_ORDER.length]
          : options.site;

      const deviceChoice = buildStealthForDeviceIndex(
        typeof options.deviceIndex === 'number' ? options.deviceIndex : slotNumber - 1
      );
      const stealth: DeviceStealthProfile = clone
        ? { ...clone.stealth }
        : {
            ...deviceChoice.stealth,
            ...(options.customStealth ?? {}),
            webdriver: false,
            mutedAutoplay: true,
          };

      const siteName = TASK_SITES[assignedSite].shortName;
      const labelName = options.namePrefix?.trim()
        ? safeCount === 1
          ? options.namePrefix.trim()
          : `${options.namePrefix.trim()} #${i + 1}`
        : `${siteName} #${slotNumber}`;

      const validKeys = getValidTaskKeysForSite(assignedSite);
      const enabledKeys = clone
        ? [...clone.enabledTaskKeys]
        : validKeys.slice(0, Math.min(2, validKeys.length));
      const lockedKeys = clone ? [...clone.lockedTaskKeys] : [];
      const mode = clone ? clone.mode : enabledKeys.length > 1 ? 'MULTI' : 'SINGLE';
      const singleKey = clone ? clone.singleTaskKey : enabledKeys[0] ?? null;
      const proxy = (options.proxyUrl ?? clone?.proxyUrl ?? '').trim().slice(0, 240);
      const meta = buildDefaultMeta(
        assignedSite,
        options.accentColor ?? clone?.accentColor ?? TASK_SITES[assignedSite].accentColor,
        clone ? { ...clone.proxyConfig } : createEmptyProxyConfig()
      );

      const profile: ProfileAutomationConfig = {
        browserId,
        slotNumber,
        name: labelName.slice(0, 48),
        partition,
        accentColor: meta.accentColor,
        windowActive: meta.windowActive,
        muted: meta.muted,
        desktopSite: meta.desktopSite,
        countdownStop: meta.countdownStop,
        pageZoom: meta.pageZoom,
        proxyUrl: proxy,
        proxyConfig: meta.proxyConfig,
        stealth,
        site: assignedSite,
        mode,
        singleTaskKey: singleKey,
        enabledTaskKeys: enabledKeys,
        lockedTaskKeys: lockedKeys,
        automationLocked: Boolean(clone?.automationLocked),
        sessionCompleted: 0,
        totalCompleted: 0,
        skippedCount: 0,
        hourlyCount: 0,
        dailyCount: 0,
        loggedInSites: { ...defaultLoggedIn },
        socialLogins: meta.socialLogins,
        tabs: meta.tabs,
        bookmarks: meta.bookmarks,
        history: meta.history,
      };

      store.profiles.push(profile);
      created.push(structuredClone(profile));
    }
    scheduleJsonFlush(true);
    return created;
  }

  const maxRow = database
    .prepare('SELECT COALESCE(MAX(slot_number), 0) as maxSlot FROM browser_profiles')
    .get() as { maxSlot: number };

  let nextSlot = (maxRow?.maxSlot ?? 0) + 1;

  const insertStmt = database.prepare(`
    INSERT INTO browser_profiles (
      browser_id, slot_number, name, partition, proxy_url, stealth_json, site, mode,
      single_task_key, enabled_task_keys_json, locked_task_keys_json,
      automation_locked, session_completed, total_completed, hourly_count, daily_count, logged_in_sites_json, meta_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const created: ProfileAutomationConfig[] = [];
  for (let i = 0; i < safeCount; i++) {
    const slotNumber = nextSlot++;
    const padded = String(slotNumber).padStart(2, '0');
    const browserId = `browser-${padded}`;
    const partition = `persist:${browserId}`;

    const clone = options.cloneSource;
    const assignedSite: TaskSite = clone
      ? clone.site
      : options.site === 'MIXED'
        ? SITE_ORDER[(slotNumber - 1) % SITE_ORDER.length]
        : options.site;

    const deviceChoice = buildStealthForDeviceIndex(
      typeof options.deviceIndex === 'number' ? options.deviceIndex : slotNumber - 1
    );
    const stealth: DeviceStealthProfile = clone
      ? { ...clone.stealth }
      : {
          ...deviceChoice.stealth,
          ...(options.customStealth ?? {}),
          webdriver: false,
          mutedAutoplay: true,
        };

    const siteName = TASK_SITES[assignedSite].shortName;
    const labelName = options.namePrefix?.trim()
      ? safeCount === 1
        ? options.namePrefix.trim()
        : `${options.namePrefix.trim()} #${i + 1}`
      : `${siteName} #${slotNumber}`;

    const validKeys = getValidTaskKeysForSite(assignedSite);
    const enabledKeys = clone
      ? [...clone.enabledTaskKeys]
      : validKeys.slice(0, Math.min(2, validKeys.length));
    const lockedKeys = clone ? [...clone.lockedTaskKeys] : [];
    const mode = clone ? clone.mode : enabledKeys.length > 1 ? 'MULTI' : 'SINGLE';
    const singleKey = clone ? clone.singleTaskKey : enabledKeys[0] ?? null;
    const proxy = (options.proxyUrl ?? clone?.proxyUrl ?? '').trim().slice(0, 240);
    const meta = buildDefaultMeta(
      assignedSite,
      options.accentColor ?? clone?.accentColor ?? TASK_SITES[assignedSite].accentColor,
      clone ? { ...clone.proxyConfig } : createEmptyProxyConfig()
    );

    insertStmt.run(
      browserId,
      slotNumber,
      labelName.slice(0, 48),
      partition,
      proxy,
      JSON.stringify(stealth),
      assignedSite,
      mode,
      singleKey,
      JSON.stringify(enabledKeys),
      JSON.stringify(lockedKeys),
      clone?.automationLocked ? 1 : 0,
      0,
      0,
      0,
      0,
      JSON.stringify(defaultLoggedIn),
      JSON.stringify(meta)
    );

    const profile = getBrowserProfile(browserId);
    if (profile) created.push(profile);
  }

  return created;
}

export function deleteBrowserProfileInDb(browserId: string): boolean {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    const before = store.profiles.length;
    store.profiles = store.profiles.filter((p) => p.browserId !== browserId);
    if (store.profiles.length !== before) {
      scheduleJsonFlush(true);
      return true;
    }
    return false;
  }
  const res = database
    .prepare('DELETE FROM browser_profiles WHERE browser_id = ?')
    .run(browserId);
  return Number(res.changes) > 0;
}

export function saveBrowserProfile(profile: ProfileAutomationConfig): ProfileAutomationConfig {
  const database = initDatabase();
  const validKeys = new Set(getValidTaskKeysForSite(profile.site));
  const cleanLocked = Array.from(new Set(profile.lockedTaskKeys.filter((k) => validKeys.has(k))));
  const lockedSet = new Set(cleanLocked);
  const cleanEnabled = Array.from(
    new Set(profile.enabledTaskKeys.filter((k) => validKeys.has(k) && !lockedSet.has(k)))
  );
  const cleanSingle =
    profile.singleTaskKey && validKeys.has(profile.singleTaskKey) && !lockedSet.has(profile.singleTaskKey)
      ? profile.singleTaskKey
      : cleanEnabled[0] ?? null;

  const meta: ProfileMetaJson = {
    accentColor: profile.accentColor,
    windowActive: profile.windowActive,
    muted: profile.muted,
    desktopSite: profile.desktopSite,
    countdownStop: profile.countdownStop,
    pageZoom: Math.max(50, Math.min(200, Math.round(profile.pageZoom))),
    skippedCount: profile.skippedCount,
    proxyConfig: profile.proxyConfig,
    socialLogins: profile.socialLogins,
    tabs: profile.tabs.slice(0, 12),
    bookmarks: profile.bookmarks.slice(0, 50),
    history: profile.history.slice(0, 60),
  };

  if (!database) {
    const store = ensureJsonStore();
    const idx = store.profiles.findIndex((p) => p.browserId === profile.browserId);
    const updated: ProfileAutomationConfig = {
      ...profile,
      name: profile.name.slice(0, 48),
      proxyUrl: profile.proxyUrl.slice(0, 240),
      singleTaskKey: cleanSingle,
      enabledTaskKeys: cleanEnabled,
      lockedTaskKeys: cleanLocked,
      pageZoom: meta.pageZoom,
      tabs: meta.tabs,
      bookmarks: meta.bookmarks,
      history: meta.history,
    };
    if (idx >= 0) {
      store.profiles[idx] = updated;
    } else {
      store.profiles.push(updated);
    }
    scheduleJsonFlush();
    return structuredClone(updated);
  }

  database
    .prepare(
      `UPDATE browser_profiles SET
        name = ?,
        proxy_url = ?,
        stealth_json = ?,
        site = ?,
        mode = ?,
        single_task_key = ?,
        enabled_task_keys_json = ?,
        locked_task_keys_json = ?,
        automation_locked = ?,
        session_completed = ?,
        total_completed = ?,
        hourly_count = ?,
        daily_count = ?,
        logged_in_sites_json = ?,
        meta_json = ?
      WHERE browser_id = ?`
    )
    .run(
      profile.name.slice(0, 48),
      profile.proxyUrl.slice(0, 240),
      JSON.stringify(profile.stealth),
      profile.site,
      profile.mode,
      cleanSingle,
      JSON.stringify(cleanEnabled),
      JSON.stringify(cleanLocked),
      profile.automationLocked ? 1 : 0,
      profile.sessionCompleted,
      profile.totalCompleted,
      profile.hourlyCount,
      profile.dailyCount,
      JSON.stringify(profile.loggedInSites),
      JSON.stringify(meta),
      profile.browserId
    );

  return getBrowserProfile(profile.browserId)!;
}

export function incrementBrowserCompletion(browserId: string): ProfileAutomationConfig | null {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    const found = store.profiles.find((p) => p.browserId === browserId);
    if (!found) return null;
    found.sessionCompleted += 1;
    found.totalCompleted += 1;
    found.hourlyCount += 1;
    found.dailyCount += 1;
    scheduleJsonFlush();
    return structuredClone(found);
  }
  database
    .prepare(
      `UPDATE browser_profiles SET
        session_completed = session_completed + 1,
        total_completed = total_completed + 1,
        hourly_count = hourly_count + 1,
        daily_count = daily_count + 1
      WHERE browser_id = ?`
    )
    .run(browserId);
  return getBrowserProfile(browserId);
}

export function incrementBrowserSkipped(browserId: string): ProfileAutomationConfig | null {
  const profile = getBrowserProfile(browserId);
  if (!profile) return null;
  return saveBrowserProfile({ ...profile, skippedCount: profile.skippedCount + 1 });
}

export function resetAllSessionCounts(): void {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    for (const p of store.profiles) {
      p.sessionCompleted = 0;
      p.hourlyCount = 0;
    }
    scheduleJsonFlush();
    return;
  }
  database.prepare('UPDATE browser_profiles SET session_completed = 0, hourly_count = 0').run();
}

interface SettingsRow {
  speed_mode: string;
  human_mode: number;
  follow_limits_enabled: number;
  hourly_limit: number;
  daily_limit: number;
  ig_hourly_limit?: number;
  ig_daily_limit?: number;
  tt_hourly_limit?: number;
  tt_daily_limit?: number;
  no_task_wait_enabled: number;
  no_task_wait_seconds?: number;
  ad_blocker_enabled: number;
  lite_mode_enabled: number;
  show_system_hud?: number;
  background_keep_alive?: number;
  default_search_engine?: string;
  watchdog_interval_sec: number;
  stall_threshold_sec: number;
}

export function getGlobalSettings(): GlobalSettings {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    return structuredClone(store.settings);
  }
  const row = database
    .prepare('SELECT * FROM global_settings WHERE id = 1')
    .get() as unknown as SettingsRow;

  const rawSpeed = row.speed_mode === 'BALANCED_V13' ? 'V13_FAST' : row.speed_mode;
  const validSpeeds: SpeedMode[] = ['FAST', 'V13_FAST', 'SLOW'];
  const speedMode = validSpeeds.includes(rawSpeed as SpeedMode)
    ? (rawSpeed as SpeedMode)
    : 'V13_FAST';

  const validEngines: SearchEngine[] = ['google', 'duckduckgo', 'bing', 'brave'];
  const defaultSearchEngine = validEngines.includes(row.default_search_engine as SearchEngine)
    ? (row.default_search_engine as SearchEngine)
    : 'google';

  return {
    speedMode,
    humanMode: Boolean(row.human_mode),
    followLimitsEnabled: Boolean(row.follow_limits_enabled),
    hourlyLimit: row.hourly_limit,
    dailyLimit: row.daily_limit,
    igHourlyLimit: typeof row.ig_hourly_limit === 'number' ? row.ig_hourly_limit : 15,
    igDailyLimit: typeof row.ig_daily_limit === 'number' ? row.ig_daily_limit : 100,
    ttHourlyLimit: typeof row.tt_hourly_limit === 'number' ? row.tt_hourly_limit : 20,
    ttDailyLimit: typeof row.tt_daily_limit === 'number' ? row.tt_daily_limit : 120,
    noTaskWaitEnabled: Boolean(row.no_task_wait_enabled),
    noTaskWaitSeconds:
      typeof row.no_task_wait_seconds === 'number' && Number.isFinite(row.no_task_wait_seconds)
        ? Math.max(5, Math.min(600, Math.round(row.no_task_wait_seconds)))
        : 120,
    adBlockerEnabled: Boolean(row.ad_blocker_enabled),
    liteModeEnabled: Boolean(row.lite_mode_enabled),
    showSystemHud: row.show_system_hud !== undefined ? Boolean(row.show_system_hud) : true,
    backgroundKeepAlive:
      row.background_keep_alive !== undefined ? Boolean(row.background_keep_alive) : true,
    defaultSearchEngine,
    watchdogIntervalSec: row.watchdog_interval_sec,
    stallThresholdSec: row.stall_threshold_sec,
  };
}

export function updateGlobalSettings(patch: Partial<GlobalSettings>): GlobalSettings {
  const current = getGlobalSettings();
  const next: GlobalSettings = {
    speedMode:
      patch.speedMode && ['FAST', 'V13_FAST', 'SLOW'].includes(patch.speedMode)
        ? patch.speedMode
        : current.speedMode,
    humanMode: typeof patch.humanMode === 'boolean' ? patch.humanMode : current.humanMode,
    followLimitsEnabled:
      typeof patch.followLimitsEnabled === 'boolean'
        ? patch.followLimitsEnabled
        : current.followLimitsEnabled,
    hourlyLimit:
      typeof patch.hourlyLimit === 'number' && Number.isFinite(patch.hourlyLimit)
        ? Math.max(1, Math.min(5000, Math.round(patch.hourlyLimit)))
        : current.hourlyLimit,
    dailyLimit:
      typeof patch.dailyLimit === 'number' && Number.isFinite(patch.dailyLimit)
        ? Math.max(1, Math.min(50000, Math.round(patch.dailyLimit)))
        : current.dailyLimit,
    igHourlyLimit:
      typeof patch.igHourlyLimit === 'number' && Number.isFinite(patch.igHourlyLimit)
        ? Math.max(1, Math.min(1000, Math.round(patch.igHourlyLimit)))
        : current.igHourlyLimit ?? 15,
    igDailyLimit:
      typeof patch.igDailyLimit === 'number' && Number.isFinite(patch.igDailyLimit)
        ? Math.max(1, Math.min(10000, Math.round(patch.igDailyLimit)))
        : current.igDailyLimit ?? 100,
    ttHourlyLimit:
      typeof patch.ttHourlyLimit === 'number' && Number.isFinite(patch.ttHourlyLimit)
        ? Math.max(1, Math.min(1000, Math.round(patch.ttHourlyLimit)))
        : current.ttHourlyLimit ?? 20,
    ttDailyLimit:
      typeof patch.ttDailyLimit === 'number' && Number.isFinite(patch.ttDailyLimit)
        ? Math.max(1, Math.min(10000, Math.round(patch.ttDailyLimit)))
        : current.ttDailyLimit ?? 120,
    noTaskWaitEnabled:
      typeof patch.noTaskWaitEnabled === 'boolean'
        ? patch.noTaskWaitEnabled
        : current.noTaskWaitEnabled,
    noTaskWaitSeconds:
      typeof patch.noTaskWaitSeconds === 'number' && Number.isFinite(patch.noTaskWaitSeconds)
        ? Math.max(5, Math.min(600, Math.round(patch.noTaskWaitSeconds)))
        : current.noTaskWaitSeconds ?? 120,
    adBlockerEnabled:
      typeof patch.adBlockerEnabled === 'boolean'
        ? patch.adBlockerEnabled
        : current.adBlockerEnabled,
    liteModeEnabled:
      typeof patch.liteModeEnabled === 'boolean'
        ? patch.liteModeEnabled
        : current.liteModeEnabled,
    showSystemHud:
      typeof patch.showSystemHud === 'boolean' ? patch.showSystemHud : current.showSystemHud,
    backgroundKeepAlive:
      typeof patch.backgroundKeepAlive === 'boolean'
        ? patch.backgroundKeepAlive
        : current.backgroundKeepAlive,
    defaultSearchEngine:
      patch.defaultSearchEngine &&
      ['google', 'duckduckgo', 'bing', 'brave'].includes(patch.defaultSearchEngine)
        ? patch.defaultSearchEngine
        : current.defaultSearchEngine,
    watchdogIntervalSec: 30,
    stallThresholdSec: 180,
  };

  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    store.settings = next;
    scheduleJsonFlush(true);
    return structuredClone(next);
  }

  database
    .prepare(
      `UPDATE global_settings SET
        speed_mode = ?,
        human_mode = ?,
        follow_limits_enabled = ?,
        hourly_limit = ?,
        daily_limit = ?,
        ig_hourly_limit = ?,
        ig_daily_limit = ?,
        tt_hourly_limit = ?,
        tt_daily_limit = ?,
        no_task_wait_enabled = ?,
        no_task_wait_seconds = ?,
        ad_blocker_enabled = ?,
        lite_mode_enabled = ?,
        show_system_hud = ?,
        background_keep_alive = ?,
        default_search_engine = ?,
        watchdog_interval_sec = ?,
        stall_threshold_sec = ?
      WHERE id = 1`
    )
    .run(
      next.speedMode,
      next.humanMode ? 1 : 0,
      next.followLimitsEnabled ? 1 : 0,
      next.hourlyLimit,
      next.dailyLimit,
      next.igHourlyLimit ?? 15,
      next.igDailyLimit ?? 100,
      next.ttHourlyLimit ?? 20,
      next.ttDailyLimit ?? 120,
      next.noTaskWaitEnabled ? 1 : 0,
      next.noTaskWaitSeconds ?? 120,
      next.adBlockerEnabled ? 1 : 0,
      next.liteModeEnabled ? 1 : 0,
      next.showSystemHud ? 1 : 0,
      next.backgroundKeepAlive ? 1 : 0,
      next.defaultSearchEngine,
      next.watchdogIntervalSec,
      next.stallThresholdSec
    );

  return getGlobalSettings();
}

interface LogRow {
  id: number;
  timestamp: string;
  browser_id: string;
  browser_name: string;
  site: string;
  category: string;
  task_key: string | null;
  message: string;
  details: string | null;
}

export function insertLog(entry: Omit<AutomationLogEntry, 'id' | 'timestamp'>): AutomationLogEntry {
  const database = initDatabase();
  const timestamp = new Date().toISOString();
  if (!database) {
    const store = ensureJsonStore();
    const item: AutomationLogEntry = {
      id: store.nextLogId++,
      timestamp,
      ...entry,
    };
    store.logs.unshift(item);
    if (store.logs.length > 1500) {
      store.logs.length = 1500;
    }
    scheduleJsonFlush();
    return structuredClone(item);
  }

  const result = database
    .prepare(
      `INSERT INTO automation_logs (timestamp, browser_id, browser_name, site, category, task_key, message, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      timestamp,
      entry.browserId,
      entry.browserName,
      entry.site,
      entry.category,
      entry.taskKey,
      entry.message,
      entry.details ?? null
    );

  database
    .prepare(
      `DELETE FROM automation_logs WHERE id NOT IN (
        SELECT id FROM automation_logs ORDER BY id DESC LIMIT 1500
      )`
    )
    .run();

  return {
    id: Number(result.lastInsertRowid),
    timestamp,
    ...entry,
  };
}

export function getRecentLogs(limit = 200, browserId?: string, category?: string): AutomationLogEntry[] {
  const database = initDatabase();
  const safeLimit = Math.max(1, Math.min(500, Math.round(limit)));
  if (!database) {
    const store = ensureJsonStore();
    let list = store.logs;
    if (browserId && /^browser-\d{2,5}$/.test(browserId)) {
      list = list.filter((l) => l.browserId === browserId);
    }
    if (category && category !== 'ALL') {
      list = list.filter((l) => l.category === category);
    }
    return list.slice(0, safeLimit).map((l) => structuredClone(l));
  }

  let sql = 'SELECT * FROM automation_logs';
  const conditions: string[] = [];
  const params: Array<string | number> = [];

  if (browserId && /^browser-\d{2,5}$/.test(browserId)) {
    conditions.push('browser_id = ?');
    params.push(browserId);
  }
  if (category && category !== 'ALL') {
    conditions.push('category = ?');
    params.push(category);
  }
  if (conditions.length > 0) {
    sql += ' WHERE ' + conditions.join(' AND ');
  }
  sql += ' ORDER BY id DESC LIMIT ?';
  params.push(safeLimit);

  const rows = database.prepare(sql).all(...params) as unknown as LogRow[];
  return rows.map((r) => ({
    id: r.id,
    timestamp: r.timestamp,
    browserId: r.browser_id,
    browserName: r.browser_name,
    site: r.site as TaskSite,
    category: r.category as LogCategory,
    taskKey: r.task_key,
    message: r.message,
    details: r.details ?? undefined,
  }));
}

export function clearAllLogs(): void {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    store.logs = [];
    scheduleJsonFlush(true);
    return;
  }
  database.prepare('DELETE FROM automation_logs').run();
}

export interface PersistedCookieRow {
  partition: string;
  cookie_key: string;
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: number;
  expires_at: number | null;
}

export function loadAllPartitionCookies(): PersistedCookieRow[] {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    return Object.values(store.partitionCookies).map((c) => structuredClone(c));
  }
  return database
    .prepare(
      'SELECT partition, cookie_key, name, value, domain, path, secure, expires_at FROM partition_cookies'
    )
    .all() as unknown as PersistedCookieRow[];
}

export function upsertPartitionCookie(
  partition: string,
  cookieKey: string,
  cookie: {
    name: string;
    value: string;
    domain: string;
    path: string;
    secure: boolean;
    expiresAt: number | null;
  }
): void {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    store.partitionCookies[`${partition}::${cookieKey}`] = {
      partition,
      cookie_key: cookieKey,
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      path: cookie.path,
      secure: cookie.secure ? 1 : 0,
      expires_at: cookie.expiresAt,
    };
    scheduleJsonFlush();
    return;
  }
  database
    .prepare(
      `INSERT INTO partition_cookies (partition, cookie_key, name, value, domain, path, secure, expires_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(partition, cookie_key) DO UPDATE SET
         value = excluded.value,
         secure = excluded.secure,
         expires_at = excluded.expires_at,
         updated_at = excluded.updated_at`
    )
    .run(
      partition,
      cookieKey,
      cookie.name,
      cookie.value,
      cookie.domain,
      cookie.path,
      cookie.secure ? 1 : 0,
      cookie.expiresAt,
      Date.now()
    );
}

export function deletePartitionCookie(partition: string, cookieKey: string): void {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    delete store.partitionCookies[`${partition}::${cookieKey}`];
    scheduleJsonFlush();
    return;
  }
  database
    .prepare('DELETE FROM partition_cookies WHERE partition = ? AND cookie_key = ?')
    .run(partition, cookieKey);
}

export function clearPartitionCookiesInDb(partition: string): void {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    const prefix = `${partition}::`;
    for (const k of Object.keys(store.partitionCookies)) {
      if (k.startsWith(prefix)) {
        delete store.partitionCookies[k];
      }
    }
    scheduleJsonFlush(true);
    return;
  }
  database.prepare('DELETE FROM partition_cookies WHERE partition = ?').run(partition);
}
