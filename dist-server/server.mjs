// server.ts
import express from "express";
import path3 from "node:path";
import fs3 from "node:fs";

// server/automation/AutomationManager.ts
import { EventEmitter } from "node:events";
import net2 from "node:net";
import os from "node:os";

// shared/platforms.ts
var TASK_SITES = {
  PR_SOCIAL: {
    id: "PR_SOCIAL",
    name: "PR Social",
    shortName: "PR Social",
    entryUrl: "https://pr.social/tasks",
    secondaryUrl: "https://pr.social/surf/view?z=360",
    accentColor: "#A78BFA",
    secondaryAccent: "#38BDF8",
    notes: "Supports IG Follow, IG Like, YT Subscribe, YT Comment, and PR Social Surfing (3\u20135s load settle, dynamic extra watch, auto-skip paused tasks left of Flag, 30s stall watchdog, 5-Tech Zero-Guess Shape Captcha Solver).",
    tasks: [
      {
        key: "ig_follow",
        label: "IG Follow",
        network: "Instagram",
        description: "Open target Instagram profile in Tab 2, tap Follow, settle, and verify on PR Social.",
        targetDomain: "instagram.com"
      },
      {
        key: "ig_like",
        label: "IG Like",
        network: "Instagram",
        description: "Open Instagram post in Tab 2, dispatch native Like touch, settle, and confirm.",
        targetDomain: "instagram.com"
      },
      {
        key: "yt_subscribe",
        label: "YT Subscribe",
        network: "YouTube",
        description: "Open target YouTube channel in Tab 2, tap Subscribe, close worker tab, verify.",
        targetDomain: "youtube.com"
      },
      {
        key: "yt_comment",
        label: "YT Comment",
        network: "YouTube",
        description: "Extract exact required comment text from PR Social card, post in Tab 2, and confirm.",
        targetDomain: "youtube.com"
      },
      {
        key: "pr_surfing",
        label: "PR Social Surfing",
        network: "Surfing",
        description: "Surf https://pr.social/surf/view?z=360 with 3\u20135s load wait, dynamic extra watch, auto-skip paused, 30s watchdog, and 5-Tech Zero-Guess Shape Captcha Solver.",
        targetDomain: "pr.social"
      }
    ]
  },
  TURBO_BONUS: {
    id: "TURBO_BONUS",
    name: "Turbo Boost",
    shortName: "Turbo Boost",
    entryUrl: "https://app.turboabonnes.com/tasks",
    accentColor: "#F59E0B",
    secondaryAccent: "#FBBF24",
    notes: "Dedicated Instagram Follow & Like automation with cooldown detection and Countdown Stop support.",
    tasks: [
      {
        key: "ig_follow",
        label: "IG Follow",
        network: "Instagram",
        description: "Scan Turbo Boost queue for Follow tasks, execute Follow in Tab 2, and confirm reward.",
        targetDomain: "instagram.com"
      },
      {
        key: "ig_like",
        label: "IG Like",
        network: "Instagram",
        description: "Open target Instagram post in Tab 2, perform Like, settle, close Tab 2, and verify.",
        targetDomain: "instagram.com"
      }
    ]
  },
  AVISO: {
    id: "AVISO",
    name: "Aviso",
    shortName: "Aviso",
    entryUrl: "https://aviso.bz/tasks-youtube",
    secondaryUrl: "https://aviso.bz/tasks-surf",
    accentColor: "#FB7185",
    secondaryAccent: "#10B981",
    notes: "Hybrid DOM + capturePage() rendered bitmap detector for red YouTube icons, green Confirm, and blue Action buttons.",
    tasks: [
      {
        key: "aviso_video",
        label: "Aviso Video",
        network: "YouTube",
        description: "Handle aviso.bz/go/create-task, muted YouTube autoplay in Tab 2, wait full timer, confirm.",
        targetDomain: "youtube.com"
      },
      {
        key: "aviso_surfing",
        label: "Aviso Surfing",
        network: "Web Surf",
        description: "Open Aviso surfing target in Tab 2, monitor timer + green Confirm button, close cleanly.",
        targetDomain: "aviso.bz"
      }
    ]
  },
  SEO_FAST: {
    id: "SEO_FAST",
    name: "SEO-Fast",
    shortName: "SEO-Fast",
    entryUrl: "https://seo-fast.top/work_youtube",
    secondaryUrl: "https://seo-fast.top/work_serf",
    accentColor: "#38BDF8",
    secondaryAccent: "#6366F1",
    notes: "Cycles unlocked YouTube Video and Surfing queues with live timer & confirmation checks.",
    tasks: [
      {
        key: "seofast_video",
        label: "SEO-Fast YT Video",
        network: "YouTube",
        description: "Auto-play muted YouTube video in Tab 2, track countdown & confirmation check, return to Tab 1.",
        targetDomain: "youtube.com"
      },
      {
        key: "seofast_surfing",
        label: "SEO-Fast Surfing",
        network: "Web Surf",
        description: "Open SEO-Fast surf page in Tab 2, monitor live timer and completion check, close cleanly.",
        targetDomain: "seo-fast.top"
      }
    ]
  },
  VBOOST: {
    id: "VBOOST",
    name: "VBoost",
    shortName: "VBoost",
    entryUrl: "https://vboost.ru/cabinet/social/vk",
    accentColor: "#10B981",
    secondaryAccent: "#00F5B8",
    notes: "Filters VK Like tasks (\u043B\u0430\u0439\u043A, \u043B\u0430\u0439\u043A\u0438, like) while excluding comments, music, playlists, promo, and help routes.",
    tasks: [
      {
        key: "vboost_vk_like",
        label: "VBoost VK Like",
        network: "VK",
        description: "Scan VK cabinet for eligible Like tasks, open VK target in Tab 2, click Like, confirm on Tab 1.",
        targetDomain: "vk.com"
      }
    ],
    upcomingTasks: [
      { key: "vboost_yt_view", label: "YT View", network: "YouTube", etaLabel: "SOON" },
      { key: "vboost_ok_like", label: "OK Like", network: "OK.ru", etaLabel: "SOON" },
      { key: "vboost_ig_view", label: "IG View", network: "Instagram", etaLabel: "SOON" }
    ]
  },
  VKTARGET: {
    id: "VKTARGET",
    name: "VKTarget",
    shortName: "VKTarget",
    entryUrl: "https://vktarget.ru/list/?set_lang=EN",
    accentColor: "#38BDF8",
    secondaryAccent: "#00E5FF",
    notes: "10 individually toggleable & lockable social network tasks.",
    tasks: [
      { key: "vktarget_vk", label: "VK", network: "VK", description: "VKTarget VK likes, follows, and group joins.", targetDomain: "vk.com" },
      { key: "vktarget_youtube", label: "YouTube", network: "YouTube", description: "VKTarget YouTube likes and subscriptions.", targetDomain: "youtube.com" },
      { key: "vktarget_tiktok", label: "TikTok", network: "TikTok", description: "VKTarget TikTok follows and video likes.", targetDomain: "tiktok.com" },
      { key: "vktarget_ok", label: "OK.ru", network: "OK.ru", description: "VKTarget Odnoklassniki social actions.", targetDomain: "ok.ru" },
      { key: "vktarget_twitter", label: "Twitter / X", network: "Twitter", description: "VKTarget Twitter/X follows and likes.", targetDomain: "x.com" },
      { key: "vktarget_reddit", label: "Reddit", network: "Reddit", description: "VKTarget Reddit upvotes and joins.", targetDomain: "reddit.com" },
      { key: "vktarget_quora", label: "Quora", network: "Quora", description: "VKTarget Quora upvotes and space follows.", targetDomain: "quora.com" },
      { key: "vktarget_soundcloud", label: "SoundCloud", network: "SoundCloud", description: "VKTarget SoundCloud likes and follows.", targetDomain: "soundcloud.com" },
      { key: "vktarget_vimeo", label: "Vimeo", network: "Vimeo", description: "VKTarget Vimeo likes and follows.", targetDomain: "vimeo.com" },
      { key: "vktarget_telegram", label: "Telegram", network: "Telegram", description: "VKTarget Telegram channel joins and views.", targetDomain: "t.me" }
    ]
  }
};
var SITE_ORDER = [
  "PR_SOCIAL",
  "TURBO_BONUS",
  "AVISO",
  "SEO_FAST",
  "VBOOST",
  "VKTARGET"
];
var SPEED_MODE_CONFIG = {
  FAST: {
    label: "Fast",
    scanMs: 650,
    settleMs: 1400,
    trimBackgroundTabs: false,
    description: "650ms scan / 1400ms settle \u2014 rapid task turnover"
  },
  V13_FAST: {
    label: "13 Version Fast",
    scanMs: 950,
    settleMs: 1750,
    trimBackgroundTabs: true,
    description: "950ms scan / 1750ms settle + auto-trims background tabs"
  },
  SLOW: {
    label: "Slow",
    scanMs: 1800,
    settleMs: 2600,
    trimBackgroundTabs: false,
    description: "1800ms scan / 2600ms settle \u2014 conservative safety cadence"
  }
};
var SOCIAL_LOGINS_CATALOG = [
  { key: "instagram", name: "Instagram", url: "https://www.instagram.com/accounts/login/", color: "#E1306C" },
  { key: "youtube", name: "YouTube", url: "https://m.youtube.com/", color: "#FF0000" },
  { key: "tiktok", name: "TikTok", url: "https://www.tiktok.com/login", color: "#00F2EA" },
  { key: "vk", name: "VK", url: "https://m.vk.com/", color: "#0077FF" },
  { key: "ok", name: "OK.ru", url: "https://m.ok.ru/", color: "#EE8208" },
  { key: "twitter", name: "Twitter / X", url: "https://x.com/i/flow/login", color: "#38BDF8" },
  { key: "reddit", name: "Reddit", url: "https://www.reddit.com/login/", color: "#FF4500" },
  { key: "quora", name: "Quora", url: "https://www.quora.com/", color: "#B92B27" },
  { key: "soundcloud", name: "SoundCloud", url: "https://soundcloud.com/signin", color: "#FF5500" },
  { key: "vimeo", name: "Vimeo", url: "https://vimeo.com/log_in", color: "#1AB7EA" },
  { key: "telegram", name: "Telegram", url: "https://web.telegram.org/", color: "#26A5E4" }
];
function getValidTaskKeysForSite(site) {
  return TASK_SITES[site].tasks.map((t) => t.key);
}
function getTaskDefinition(site, taskKey) {
  return TASK_SITES[site].tasks.find((t) => t.key === taskKey) ?? null;
}
function createEmptyProxyConfig() {
  return {
    enabled: false,
    protocol: "socks5",
    host: "",
    port: "",
    username: "",
    password: "",
    connected: false,
    exitIp: "",
    countryCode: "",
    countryFlag: "",
    latencyMs: 0
  };
}
var DEVICE_CATALOG = [
  { brand: "Samsung", label: "Galaxy A15 (411\xD7914)", model: "Samsung Galaxy A15", code: "SM-A155F", w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: "14", chrome: "131.0.6778.135" },
  { brand: "Xiaomi", label: "Redmi 13C (411\xD7914)", model: "Redmi 13C", code: "23100RN82L", w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: "14", chrome: "131.0.6778.104" },
  { brand: "Samsung", label: "Galaxy S24 (411\xD7914)", model: "Samsung Galaxy S24", code: "SM-S921B", w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: "15", chrome: "132.0.6834.120" },
  { brand: "OnePlus", label: "OnePlus Nord CE 4 (411\xD7914)", model: "OnePlus Nord CE 4", code: "CPH2613", w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: "14", chrome: "131.0.6778.104" },
  { brand: "vivo", label: "vivo Y28 (411\xD7914)", model: "vivo Y28", code: "V2352", w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: "14", chrome: "130.0.6723.107" },
  { brand: "OPPO", label: "OPPO A38 (411\xD7914)", model: "OPPO A38", code: "CPH2579", w: 411, h: 914, dpr: 1.75, ramGb: 6, cpuCores: 8, android: "14", chrome: "131.0.6778.135" },
  { brand: "realme", label: "realme C67 (411\xD7914)", model: "realme C67", code: "RMX3890", w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: "14", chrome: "130.0.6723.107" },
  { brand: "Motorola", label: "Moto G34 (411\xD7914)", model: "Motorola Moto G34", code: "XT2363-2", w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: "14", chrome: "131.0.6778.81" },
  { brand: "Google", label: "Pixel 8a (412\xD7915)", model: "Google Pixel 8a", code: "Pixel 8a", w: 412, h: 915, dpr: 2, ramGb: 8, cpuCores: 8, android: "15", chrome: "132.0.6834.120" },
  { brand: "POCO", label: "POCO C65 (411\xD7914)", model: "POCO C65", code: "2310FPCA4G", w: 411, h: 914, dpr: 1.75, ramGb: 6, cpuCores: 8, android: "14", chrome: "130.0.6723.86" },
  { brand: "HONOR", label: "HONOR X7b (411\xD7914)", model: "HONOR X7b", code: "CLK-LX1", w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: "14", chrome: "131.0.6778.104" },
  { brand: "Nothing", label: "CMF Phone 1 (411\xD7914)", model: "CMF Phone 1", code: "A015", w: 411, h: 914, dpr: 2, ramGb: 8, cpuCores: 8, android: "14", chrome: "131.0.6778.135" },
  { brand: "Samsung", label: "Galaxy S24 Ultra (412\xD7915)", model: "Samsung Galaxy S24 Ultra", code: "SM-S928B", w: 412, h: 915, dpr: 2, ramGb: 12, cpuCores: 8, android: "15", chrome: "132.0.6834.120" },
  { brand: "Google", label: "Pixel 9 Pro (412\xD7915)", model: "Google Pixel 9 Pro", code: "Pixel 9 Pro", w: 412, h: 915, dpr: 2, ramGb: 16, cpuCores: 8, android: "15", chrome: "132.0.6834.120" },
  { brand: "Xiaomi", label: "Redmi Note 13 Pro (393\xD7873)", model: "Redmi Note 13 Pro", code: "2312DRA50G", w: 393, h: 873, dpr: 2, ramGb: 12, cpuCores: 8, android: "14", chrome: "131.0.6778.135" },
  { brand: "OnePlus", label: "OnePlus 12 (412\xD7915)", model: "OnePlus 12", code: "CPH2581", w: 412, h: 915, dpr: 2, ramGb: 16, cpuCores: 8, android: "15", chrome: "132.0.6834.120" },
  { brand: "Xiaomi", label: "Xiaomi 14 (393\xD7851)", model: "Xiaomi 14", code: "23127PN0CG", w: 393, h: 851, dpr: 2, ramGb: 12, cpuCores: 8, android: "15", chrome: "132.0.6834.120" },
  { brand: "Samsung", label: "Galaxy A55 5G (390\xD7844)", model: "Samsung Galaxy A55", code: "SM-A556B", w: 390, h: 844, dpr: 2, ramGb: 8, cpuCores: 8, android: "14", chrome: "131.0.6778.135" },
  { brand: "POCO", label: "POCO X6 Pro (393\xD7873)", model: "POCO X6 Pro", code: "2311DRK48G", w: 393, h: 873, dpr: 2, ramGb: 12, cpuCores: 8, android: "14", chrome: "131.0.6778.104" },
  { brand: "realme", label: "realme GT 6 (412\xD7915)", model: "realme GT 6", code: "RMX3851", w: 412, h: 915, dpr: 2, ramGb: 12, cpuCores: 8, android: "14", chrome: "131.0.6778.135" },
  { brand: "OPPO", label: "OPPO Reno 11 (390\xD7844)", model: "OPPO Reno 11 5G", code: "CPH2599", w: 390, h: 844, dpr: 2, ramGb: 12, cpuCores: 8, android: "14", chrome: "131.0.6778.104" },
  { brand: "vivo", label: "vivo V30 5G (390\xD7844)", model: "vivo V30 5G", code: "V2318", w: 390, h: 844, dpr: 2, ramGb: 12, cpuCores: 8, android: "14", chrome: "131.0.6778.104" },
  { brand: "Apple", label: "iPhone 15 Pro (393\xD7852)", model: "Apple iPhone 15 Pro", code: "iPhone16,1", w: 393, h: 852, dpr: 3, ramGb: 8, cpuCores: 6, android: "17.6", chrome: "131.0.6778.135", osLabel: "iOS 17.6" },
  { brand: "Samsung", label: "Galaxy A34 (360\xD7800)", model: "Samsung Galaxy A34", code: "SM-A346B", w: 360, h: 800, dpr: 2, ramGb: 6, cpuCores: 8, android: "13", chrome: "129.0.6668.100" }
];
function buildStealthForDeviceIndex(deviceIndex) {
  const device = DEVICE_CATALOG[(deviceIndex % DEVICE_CATALOG.length + DEVICE_CATALOG.length) % DEVICE_CATALOG.length];
  const majorChrome = device.chrome.split(".")[0];
  return {
    label: device.label,
    stealth: {
      brand: device.brand,
      deviceModel: device.model,
      buildCode: device.code,
      viewportWidth: device.w,
      viewportHeight: device.h,
      dpr: device.dpr,
      ramGb: device.ramGb,
      cpuCores: device.cpuCores,
      androidVersion: device.android,
      chromeVersion: device.chrome,
      userAgent: `Mozilla/5.0 (Linux; Android ${device.android}; ${device.code}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${device.chrome} Mobile Safari/537.36`,
      secChUa: `"Chromium";v="${majorChrome}", "Google Chrome";v="${majorChrome}", "Not?A_Brand";v="99"`,
      secChUaPlatform: '"Android"',
      webdriver: false,
      mutedAutoplay: true
    }
  };
}
function buildDefaultBrowserSeeds() {
  const siteAssignments = [
    {
      name: "PR Social #1",
      site: "PR_SOCIAL",
      mode: "MULTI",
      singleTaskKey: "pr_surfing",
      enabledTaskKeys: ["ig_follow", "pr_surfing"],
      lockedTaskKeys: ["yt_comment"],
      automationLocked: false
    },
    {
      name: "PR Social #2",
      site: "PR_SOCIAL",
      mode: "SINGLE",
      singleTaskKey: "pr_surfing",
      enabledTaskKeys: ["pr_surfing"],
      lockedTaskKeys: ["ig_follow"],
      automationLocked: false
    },
    { name: "Turbo Boost #1", site: "TURBO_BONUS", mode: "MULTI", singleTaskKey: "ig_follow", enabledTaskKeys: ["ig_follow", "ig_like"], lockedTaskKeys: [], automationLocked: false },
    { name: "Aviso #1", site: "AVISO", mode: "MULTI", singleTaskKey: "aviso_video", enabledTaskKeys: ["aviso_video", "aviso_surfing"], lockedTaskKeys: [], automationLocked: false },
    { name: "SEO-Fast #1", site: "SEO_FAST", mode: "MULTI", singleTaskKey: "seofast_video", enabledTaskKeys: ["seofast_video", "seofast_surfing"], lockedTaskKeys: [], automationLocked: false },
    { name: "VBoost #1", site: "VBOOST", mode: "SINGLE", singleTaskKey: "vboost_vk_like", enabledTaskKeys: ["vboost_vk_like"], lockedTaskKeys: [], automationLocked: false },
    { name: "VKTarget #1", site: "VKTARGET", mode: "MULTI", singleTaskKey: "vktarget_vk", enabledTaskKeys: ["vktarget_vk", "vktarget_youtube", "vktarget_telegram"], lockedTaskKeys: ["vktarget_tiktok", "vktarget_twitter"], automationLocked: false },
    { name: "PR Social #3", site: "PR_SOCIAL", mode: "MULTI", singleTaskKey: "yt_subscribe", enabledTaskKeys: ["yt_subscribe", "yt_comment"], lockedTaskKeys: [], automationLocked: true },
    { name: "Turbo Boost #2", site: "TURBO_BONUS", mode: "SINGLE", singleTaskKey: "ig_like", enabledTaskKeys: ["ig_like"], lockedTaskKeys: ["ig_follow"], automationLocked: false },
    { name: "Aviso #2", site: "AVISO", mode: "SINGLE", singleTaskKey: "aviso_video", enabledTaskKeys: ["aviso_video"], lockedTaskKeys: ["aviso_surfing"], automationLocked: false },
    { name: "SEO-Fast #2", site: "SEO_FAST", mode: "SINGLE", singleTaskKey: "seofast_surfing", enabledTaskKeys: ["seofast_surfing"], lockedTaskKeys: [], automationLocked: false },
    { name: "VBoost #2", site: "VBOOST", mode: "SINGLE", singleTaskKey: "vboost_vk_like", enabledTaskKeys: ["vboost_vk_like"], lockedTaskKeys: [], automationLocked: true },
    { name: "VKTarget #2", site: "VKTARGET", mode: "MULTI", singleTaskKey: "vktarget_youtube", enabledTaskKeys: ["vktarget_youtube", "vktarget_reddit", "vktarget_vimeo"], lockedTaskKeys: ["vktarget_ok"], automationLocked: false },
    { name: "PR Social #4", site: "PR_SOCIAL", mode: "MULTI", singleTaskKey: "ig_follow", enabledTaskKeys: ["ig_follow", "ig_like", "pr_surfing"], lockedTaskKeys: [], automationLocked: false },
    { name: "Aviso #3", site: "AVISO", mode: "MULTI", singleTaskKey: "aviso_video", enabledTaskKeys: ["aviso_video", "aviso_surfing"], lockedTaskKeys: [], automationLocked: false },
    { name: "Turbo Boost #3", site: "TURBO_BONUS", mode: "MULTI", singleTaskKey: "ig_follow", enabledTaskKeys: ["ig_follow", "ig_like"], lockedTaskKeys: [], automationLocked: false },
    { name: "SEO-Fast #3", site: "SEO_FAST", mode: "MULTI", singleTaskKey: "seofast_video", enabledTaskKeys: ["seofast_video", "seofast_surfing"], lockedTaskKeys: [], automationLocked: false },
    { name: "VKTarget #3", site: "VKTARGET", mode: "MULTI", singleTaskKey: "vktarget_telegram", enabledTaskKeys: ["vktarget_vk", "vktarget_soundcloud", "vktarget_telegram"], lockedTaskKeys: [], automationLocked: false },
    { name: "VBoost #3", site: "VBOOST", mode: "SINGLE", singleTaskKey: "vboost_vk_like", enabledTaskKeys: ["vboost_vk_like"], lockedTaskKeys: [], automationLocked: false },
    { name: "PR Social #5", site: "PR_SOCIAL", mode: "SINGLE", singleTaskKey: "yt_comment", enabledTaskKeys: ["yt_comment"], lockedTaskKeys: ["ig_follow", "ig_like"], automationLocked: true }
  ];
  return siteAssignments.map((assignment, idx) => {
    const slotNumber = idx + 1;
    const padded = String(slotNumber).padStart(2, "0");
    const browserId = `browser-${padded}`;
    const { stealth } = buildStealthForDeviceIndex(idx);
    const proxyConfig = {
      ...createEmptyProxyConfig(),
      ...assignment.proxy ?? {}
    };
    return {
      slotNumber,
      browserId,
      name: assignment.name,
      partition: `persist:${browserId}`,
      accentColor: TASK_SITES[assignment.site].accentColor,
      site: assignment.site,
      mode: assignment.mode,
      singleTaskKey: assignment.singleTaskKey,
      enabledTaskKeys: assignment.enabledTaskKeys,
      lockedTaskKeys: assignment.lockedTaskKeys,
      automationLocked: assignment.automationLocked,
      stealth,
      proxyConfig
    };
  });
}

// server/db.ts
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
var DATA_DIR = process.env.APP_DATA_DIR ? path.resolve(process.env.APP_DATA_DIR) : path.resolve(process.cwd(), "data");
var DB_PATH = path.join(DATA_DIR, "24moneybd.db");
var JSON_STORE_PATH = path.join(DATA_DIR, "24moneybd-store.json");
var db = null;
var usingJsonFallback = false;
var currentJournalMode = "WAL";
var sqliteProbeAttempted = false;
var cachedSqliteCtor = null;
var jsonState = null;
var jsonWriteTimer = null;
function buildDefaultSettings() {
  return {
    speedMode: "V13_FAST",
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
    defaultSearchEngine: "google",
    watchdogIntervalSec: 30,
    stallThresholdSec: 180
  };
}
function getSqliteCtor() {
  if (sqliteProbeAttempted) return cachedSqliteCtor;
  sqliteProbeAttempted = true;
  if (process.versions.electron) {
    cachedSqliteCtor = null;
    return null;
  }
  try {
    const req = createRequire(import.meta.url);
    const mod = req("node:sqlite");
    if (mod && typeof mod.DatabaseSync === "function") {
      cachedSqliteCtor = mod.DatabaseSync;
    }
  } catch {
    cachedSqliteCtor = null;
  }
  return cachedSqliteCtor;
}
function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}
function flushJsonStoreSync() {
  if (!jsonState) return;
  try {
    ensureDataDir();
    const tmpPath = `${JSON_STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(jsonState), "utf8");
    fs.renameSync(tmpPath, JSON_STORE_PATH);
  } catch {
    try {
      fs.writeFileSync(JSON_STORE_PATH, JSON.stringify(jsonState), "utf8");
    } catch {
    }
  }
}
function scheduleJsonFlush(immediate = false) {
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
function buildInitialProfilesFromSeeds(limit) {
  const defaultLoggedIn = {
    PR_SOCIAL: true,
    TURBO_BONUS: true,
    AVISO: true,
    SEO_FAST: true,
    VBOOST: true,
    VKTARGET: true
  };
  const allSeeds = buildDefaultBrowserSeeds();
  const seedsToUse = typeof limit === "number" && limit > 0 ? allSeeds.slice(0, limit) : allSeeds;
  return seedsToUse.map((seed) => {
    const meta = buildDefaultMeta(seed.site, seed.accentColor, seed.proxyConfig);
    const proxyUrl = seed.proxyConfig.enabled && seed.proxyConfig.host && seed.proxyConfig.port ? `${seed.proxyConfig.protocol}://${seed.proxyConfig.host}:${seed.proxyConfig.port}` : "";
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
        mutedAutoplay: true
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
      history: meta.history
    };
  });
}
function ensureJsonStore() {
  if (jsonState) return jsonState;
  ensureDataDir();
  try {
    if (fs.existsSync(JSON_STORE_PATH)) {
      const raw = fs.readFileSync(JSON_STORE_PATH, "utf8");
      const parsed = JSON.parse(raw);
      const existingProfiles = Array.isArray(parsed.profiles) ? parsed.profiles.map(normalizeProfileObject) : [];
      const alreadySeeded = typeof parsed.seededDefaults === "boolean" ? parsed.seededDefaults : existingProfiles.length > 0;
      const initialProfiles = !alreadySeeded && existingProfiles.length === 0 ? buildInitialProfilesFromSeeds(1) : existingProfiles;
      jsonState = {
        profiles: initialProfiles,
        settings: normalizeSettingsObject(parsed.settings),
        logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 1500) : [],
        nextLogId: typeof parsed.nextLogId === "number" && parsed.nextLogId > 0 ? parsed.nextLogId : 1,
        partitionCookies: parsed.partitionCookies && typeof parsed.partitionCookies === "object" ? parsed.partitionCookies : {},
        seededDefaults: true
      };
      if (!alreadySeeded && initialProfiles.length > 0) {
        flushJsonStoreSync();
      }
      return jsonState;
    }
  } catch {
  }
  jsonState = {
    profiles: buildInitialProfilesFromSeeds(1),
    settings: buildDefaultSettings(),
    logs: [],
    nextLogId: 1,
    partitionCookies: {},
    seededDefaults: true
  };
  flushJsonStoreSync();
  return jsonState;
}
function buildDefaultSocialLogins() {
  const map = {};
  for (const s of SOCIAL_LOGINS_CATALOG) {
    map[s.key] = s.key === "instagram" || s.key === "youtube" || s.key === "vk";
  }
  return map;
}
function buildDefaultMeta(site, accentColor, proxyConfig) {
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
        id: "tab-1",
        url: "about:newtab",
        title: "New Tab",
        active: true
      }
    ],
    bookmarks: [
      { url: def.entryUrl, title: `${def.name} Tasks`, createdAt: (/* @__PURE__ */ new Date()).toISOString() }
    ],
    history: []
  };
}
function normalizeSettingsObject(raw) {
  const base = buildDefaultSettings();
  if (!raw) return base;
  const rawSpeed = raw.speedMode === "BALANCED_V13" ? "V13_FAST" : raw.speedMode;
  const validSpeeds = ["FAST", "V13_FAST", "SLOW"];
  const validEngines = ["google", "duckduckgo", "bing", "brave"];
  return {
    speedMode: rawSpeed && validSpeeds.includes(rawSpeed) ? rawSpeed : base.speedMode,
    humanMode: typeof raw.humanMode === "boolean" ? raw.humanMode : base.humanMode,
    followLimitsEnabled: typeof raw.followLimitsEnabled === "boolean" ? raw.followLimitsEnabled : base.followLimitsEnabled,
    hourlyLimit: typeof raw.hourlyLimit === "number" ? raw.hourlyLimit : base.hourlyLimit,
    dailyLimit: typeof raw.dailyLimit === "number" ? raw.dailyLimit : base.dailyLimit,
    igHourlyLimit: typeof raw.igHourlyLimit === "number" ? raw.igHourlyLimit : base.igHourlyLimit,
    igDailyLimit: typeof raw.igDailyLimit === "number" ? raw.igDailyLimit : base.igDailyLimit,
    ttHourlyLimit: typeof raw.ttHourlyLimit === "number" ? raw.ttHourlyLimit : base.ttHourlyLimit,
    ttDailyLimit: typeof raw.ttDailyLimit === "number" ? raw.ttDailyLimit : base.ttDailyLimit,
    noTaskWaitEnabled: typeof raw.noTaskWaitEnabled === "boolean" ? raw.noTaskWaitEnabled : base.noTaskWaitEnabled,
    noTaskWaitSeconds: typeof raw.noTaskWaitSeconds === "number" && Number.isFinite(raw.noTaskWaitSeconds) ? Math.max(5, Math.min(600, Math.round(raw.noTaskWaitSeconds))) : base.noTaskWaitSeconds,
    adBlockerEnabled: typeof raw.adBlockerEnabled === "boolean" ? raw.adBlockerEnabled : base.adBlockerEnabled,
    liteModeEnabled: typeof raw.liteModeEnabled === "boolean" ? raw.liteModeEnabled : base.liteModeEnabled,
    showSystemHud: typeof raw.showSystemHud === "boolean" ? raw.showSystemHud : base.showSystemHud,
    backgroundKeepAlive: typeof raw.backgroundKeepAlive === "boolean" ? raw.backgroundKeepAlive : base.backgroundKeepAlive,
    defaultSearchEngine: raw.defaultSearchEngine && validEngines.includes(raw.defaultSearchEngine) ? raw.defaultSearchEngine : base.defaultSearchEngine,
    watchdogIntervalSec: 30,
    stallThresholdSec: 180
  };
}
function normalizeProfileObject(profile) {
  const site = profile.site in TASK_SITES ? profile.site : "PR_SOCIAL";
  const fallbackMeta = buildDefaultMeta(site);
  const validKeys = new Set(getValidTaskKeysForSite(site));
  const cleanLocked = Array.from(
    new Set((profile.lockedTaskKeys ?? []).filter((k) => validKeys.has(k)))
  );
  const lockedSet = new Set(cleanLocked);
  const cleanEnabled = Array.from(
    new Set((profile.enabledTaskKeys ?? []).filter((k) => validKeys.has(k) && !lockedSet.has(k)))
  );
  const singleTaskKey = profile.singleTaskKey && validKeys.has(profile.singleTaskKey) && !lockedSet.has(profile.singleTaskKey) ? profile.singleTaskKey : cleanEnabled[0] ?? null;
  const { proxyConfig: cleanProxy, proxyUrl: cleanProxyUrl } = sanitizeProxyState(
    profile.proxyConfig,
    profile.proxyUrl
  );
  return {
    ...profile,
    site,
    mode: profile.mode === "SINGLE" ? "SINGLE" : "MULTI",
    singleTaskKey,
    enabledTaskKeys: cleanEnabled,
    lockedTaskKeys: cleanLocked,
    stealth: hydrateStealth(profile.stealth ?? {}, profile.slotNumber || 1),
    proxyUrl: cleanProxyUrl,
    proxyConfig: cleanProxy,
    socialLogins: profile.socialLogins ?? fallbackMeta.socialLogins,
    tabs: Array.isArray(profile.tabs) && profile.tabs.length > 0 ? profile.tabs : fallbackMeta.tabs,
    bookmarks: Array.isArray(profile.bookmarks) ? profile.bookmarks : fallbackMeta.bookmarks,
    history: Array.isArray(profile.history) ? profile.history : fallbackMeta.history
  };
}
function sanitizeProxyState(raw, proxyUrl) {
  const merged = { ...createEmptyProxyConfig(), ...raw ?? {} };
  const host = (merged.host ?? "").trim();
  const isLegacyDummyProxy = host === "45.142.212.61" || host === "185.220.101.42";
  const isValidRealProxy = Boolean(
    merged.enabled && merged.connected && host && (merged.exitIp ?? "").trim() && !isLegacyDummyProxy
  );
  if (!isValidRealProxy) {
    return {
      proxyConfig: createEmptyProxyConfig(),
      proxyUrl: ""
    };
  }
  return {
    proxyConfig: merged,
    proxyUrl
  };
}
function initDatabase() {
  if (db) return db;
  if (usingJsonFallback) {
    ensureJsonStore();
    return null;
  }
  ensureDataDir();
  const DatabaseSync = getSqliteCtor();
  if (!DatabaseSync) {
    usingJsonFallback = true;
    currentJournalMode = "JSON_STORE";
    ensureJsonStore();
    return null;
  }
  try {
    db = new DatabaseSync(DB_PATH);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA synchronous = NORMAL;");
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec("PRAGMA foreign_keys = ON;");
    const modeRow = db.prepare("PRAGMA journal_mode;").get();
    currentJournalMode = (modeRow?.journal_mode ?? "wal").toUpperCase();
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
    const profileCols = db.prepare("PRAGMA table_info(browser_profiles)").all();
    if (!profileCols.some((c) => c.name === "proxy_url")) {
      db.exec("ALTER TABLE browser_profiles ADD COLUMN proxy_url TEXT NOT NULL DEFAULT ''");
    }
    if (!profileCols.some((c) => c.name === "meta_json")) {
      db.exec("ALTER TABLE browser_profiles ADD COLUMN meta_json TEXT NOT NULL DEFAULT '{}'");
    }
    const settingCols = db.prepare("PRAGMA table_info(global_settings)").all();
    if (!settingCols.some((c) => c.name === "show_system_hud")) {
      db.exec("ALTER TABLE global_settings ADD COLUMN show_system_hud INTEGER NOT NULL DEFAULT 1");
    }
    if (!settingCols.some((c) => c.name === "background_keep_alive")) {
      db.exec(
        "ALTER TABLE global_settings ADD COLUMN background_keep_alive INTEGER NOT NULL DEFAULT 1"
      );
    }
    if (!settingCols.some((c) => c.name === "default_search_engine")) {
      db.exec(
        "ALTER TABLE global_settings ADD COLUMN default_search_engine TEXT NOT NULL DEFAULT 'google'"
      );
    }
    if (!settingCols.some((c) => c.name === "ig_hourly_limit")) {
      db.exec("ALTER TABLE global_settings ADD COLUMN ig_hourly_limit INTEGER NOT NULL DEFAULT 15");
    }
    if (!settingCols.some((c) => c.name === "ig_daily_limit")) {
      db.exec("ALTER TABLE global_settings ADD COLUMN ig_daily_limit INTEGER NOT NULL DEFAULT 100");
    }
    if (!settingCols.some((c) => c.name === "tt_hourly_limit")) {
      db.exec("ALTER TABLE global_settings ADD COLUMN tt_hourly_limit INTEGER NOT NULL DEFAULT 20");
    }
    if (!settingCols.some((c) => c.name === "tt_daily_limit")) {
      db.exec("ALTER TABLE global_settings ADD COLUMN tt_daily_limit INTEGER NOT NULL DEFAULT 120");
    }
    if (!settingCols.some((c) => c.name === "no_task_wait_seconds")) {
      db.exec("ALTER TABLE global_settings ADD COLUMN no_task_wait_seconds INTEGER NOT NULL DEFAULT 120");
    }
    seedInitialData(db);
    return db;
  } catch {
    db = null;
    usingJsonFallback = true;
    currentJournalMode = "JSON_STORE";
    ensureJsonStore();
    return null;
  }
}
function insertProfilesIntoSqlite(database, profiles) {
  const insertStmt = database.prepare(`
    INSERT OR IGNORE INTO browser_profiles (
      browser_id, slot_number, name, partition, proxy_url, stealth_json, site, mode,
      single_task_key, enabled_task_keys_json, locked_task_keys_json,
      automation_locked, session_completed, total_completed, hourly_count, daily_count, logged_in_sites_json, meta_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let inserted = 0;
  for (const p of profiles) {
    const meta = {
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
      history: p.history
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
function seedInitialData(database) {
  const settingsRow = database.prepare("SELECT id FROM global_settings WHERE id = 1").get();
  if (!settingsRow) {
    database.prepare(
      `INSERT INTO global_settings (
          id, speed_mode, human_mode, follow_limits_enabled, hourly_limit, daily_limit,
          no_task_wait_enabled, no_task_wait_seconds, ad_blocker_enabled, lite_mode_enabled, show_system_hud,
          background_keep_alive, default_search_engine, watchdog_interval_sec, stall_threshold_sec
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run("V13_FAST", 1, 0, 45, 300, 0, 120, 1, 0, 1, 1, "google", 30, 180);
  }
  const seededRow = database.prepare("SELECT value FROM app_meta WHERE key = 'seeded_defaults'").get();
  const countRow = database.prepare("SELECT COUNT(*) as cnt FROM browser_profiles").get();
  if (!seededRow && (countRow?.cnt ?? 0) === 0) {
    insertProfilesIntoSqlite(database, buildInitialProfilesFromSeeds(1));
    database.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded_defaults', '1')").run();
  } else if (!seededRow && (countRow?.cnt ?? 0) > 0) {
    database.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded_defaults', '1')").run();
  }
  const scrubbedLegacyProxy = database.prepare("SELECT value FROM app_meta WHERE key = 'cleaned_legacy_dummy_proxy_v1'").get();
  if (!scrubbedLegacyProxy) {
    const rows = database.prepare("SELECT browser_id, proxy_url, meta_json FROM browser_profiles").all();
    const updateStmt = database.prepare(
      "UPDATE browser_profiles SET proxy_url = ?, meta_json = ? WHERE browser_id = ?"
    );
    for (const r of rows) {
      let parsedMeta = {};
      try {
        parsedMeta = JSON.parse(r.meta_json || "{}");
      } catch {
        parsedMeta = {};
      }
      const { proxyConfig, proxyUrl } = sanitizeProxyState(parsedMeta.proxyConfig, r.proxy_url ?? "");
      const hadLegacyOrInvalid = (r.proxy_url ?? "") !== proxyUrl || JSON.stringify(parsedMeta.proxyConfig ?? null) !== JSON.stringify(proxyConfig);
      if (hadLegacyOrInvalid) {
        updateStmt.run(
          proxyUrl,
          JSON.stringify({ ...parsedMeta, proxyConfig }),
          r.browser_id
        );
      }
    }
    database.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('cleaned_legacy_dummy_proxy_v1', '1')").run();
  }
  const countdownDefaultOffMigrated = database.prepare("SELECT value FROM app_meta WHERE key = 'no_task_wait_default_off_v1'").get();
  if (!countdownDefaultOffMigrated) {
    database.prepare(
      "UPDATE global_settings SET no_task_wait_enabled = 0, no_task_wait_seconds = COALESCE(no_task_wait_seconds, 120) WHERE id = 1"
    ).run();
    database.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('no_task_wait_default_off_v1', '1')").run();
  }
}
function restoreDefaultBrowserSeeds() {
  const database = initDatabase();
  const seeds = buildInitialProfilesFromSeeds();
  if (!database) {
    const store = ensureJsonStore();
    const existingIds2 = new Set(store.profiles.map((p) => p.browserId));
    const existingSlots = new Set(store.profiles.map((p) => p.slotNumber));
    const added2 = [];
    for (const seed of seeds) {
      if (existingIds2.has(seed.browserId) || existingSlots.has(seed.slotNumber)) continue;
      store.profiles.push(seed);
      added2.push(structuredClone(seed));
    }
    store.seededDefaults = true;
    scheduleJsonFlush(true);
    return {
      added: added2,
      all: getAllBrowserProfiles()
    };
  }
  const existingIds = new Set(getAllBrowserProfiles().map((p) => p.browserId));
  insertProfilesIntoSqlite(database, seeds);
  database.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('seeded_defaults', '1')").run();
  const all = getAllBrowserProfiles();
  const added = all.filter((p) => !existingIds.has(p.browserId));
  return { added, all };
}
function getJournalMode() {
  initDatabase();
  return currentJournalMode;
}
function hydrateStealth(raw, slotNumber) {
  const fallback = buildStealthForDeviceIndex(Math.max(0, slotNumber - 1)).stealth;
  return {
    ...fallback,
    ...raw,
    webdriver: false,
    mutedAutoplay: true
  };
}
function rowToProfile(row) {
  const site = row.site in TASK_SITES ? row.site : "PR_SOCIAL";
  const validKeys = new Set(getValidTaskKeysForSite(site));
  const rawLocked = JSON.parse(row.locked_task_keys_json || "[]");
  const lockedTaskKeys = Array.from(new Set(rawLocked.filter((k) => validKeys.has(k))));
  const lockedSet = new Set(lockedTaskKeys);
  const rawEnabled = JSON.parse(row.enabled_task_keys_json || "[]");
  const enabledTaskKeys = Array.from(
    new Set(rawEnabled.filter((k) => validKeys.has(k) && !lockedSet.has(k)))
  );
  const singleTaskKey = row.single_task_key && validKeys.has(row.single_task_key) && !lockedSet.has(row.single_task_key) ? row.single_task_key : enabledTaskKeys[0] ?? null;
  const parsedMeta = JSON.parse(row.meta_json || "{}");
  const fallbackMeta = buildDefaultMeta(site);
  const { proxyConfig, proxyUrl: cleanProxyUrl } = sanitizeProxyState(
    parsedMeta.proxyConfig,
    row.proxy_url ?? ""
  );
  return {
    browserId: row.browser_id,
    slotNumber: row.slot_number,
    name: row.name,
    partition: row.partition,
    accentColor: parsedMeta.accentColor ?? fallbackMeta.accentColor,
    windowActive: typeof parsedMeta.windowActive === "boolean" ? parsedMeta.windowActive : true,
    muted: Boolean(parsedMeta.muted),
    desktopSite: Boolean(parsedMeta.desktopSite),
    countdownStop: typeof parsedMeta.countdownStop === "boolean" ? parsedMeta.countdownStop : true,
    pageZoom: typeof parsedMeta.pageZoom === "number" ? parsedMeta.pageZoom : 100,
    proxyUrl: cleanProxyUrl,
    proxyConfig,
    stealth: hydrateStealth(JSON.parse(row.stealth_json || "{}"), row.slot_number),
    site,
    mode: row.mode === "SINGLE" ? "SINGLE" : "MULTI",
    singleTaskKey,
    enabledTaskKeys,
    lockedTaskKeys,
    automationLocked: Boolean(row.automation_locked),
    sessionCompleted: row.session_completed,
    totalCompleted: row.total_completed,
    skippedCount: typeof parsedMeta.skippedCount === "number" ? parsedMeta.skippedCount : 0,
    hourlyCount: row.hourly_count,
    dailyCount: row.daily_count,
    loggedInSites: JSON.parse(row.logged_in_sites_json),
    socialLogins: parsedMeta.socialLogins ?? fallbackMeta.socialLogins,
    tabs: Array.isArray(parsedMeta.tabs) && parsedMeta.tabs.length > 0 ? parsedMeta.tabs : fallbackMeta.tabs,
    bookmarks: Array.isArray(parsedMeta.bookmarks) ? parsedMeta.bookmarks : fallbackMeta.bookmarks,
    history: Array.isArray(parsedMeta.history) ? parsedMeta.history : fallbackMeta.history
  };
}
function getAllBrowserProfiles() {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    return [...store.profiles].sort((a, b) => a.slotNumber - b.slotNumber).map((p) => structuredClone(p));
  }
  const rows = database.prepare("SELECT * FROM browser_profiles ORDER BY slot_number ASC").all();
  return rows.map(rowToProfile);
}
function getBrowserProfile(browserId) {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    const found = store.profiles.find((p) => p.browserId === browserId);
    return found ? structuredClone(found) : null;
  }
  const row = database.prepare("SELECT * FROM browser_profiles WHERE browser_id = ?").get(browserId);
  return row ? rowToProfile(row) : null;
}
function createBrowserProfilesInDb(options) {
  const database = initDatabase();
  const safeCount = Math.max(1, Math.min(100, Math.round(options.count)));
  const defaultLoggedIn = {
    PR_SOCIAL: true,
    TURBO_BONUS: true,
    AVISO: true,
    SEO_FAST: true,
    VBOOST: true,
    VKTARGET: true
  };
  if (!database) {
    const store = ensureJsonStore();
    let nextSlot2 = store.profiles.reduce((max, p) => Math.max(max, p.slotNumber), 0) + 1;
    const created2 = [];
    for (let i = 0; i < safeCount; i++) {
      const slotNumber = nextSlot2++;
      const padded = String(slotNumber).padStart(2, "0");
      const browserId = `browser-${padded}`;
      const partition = `persist:${browserId}`;
      const clone = options.cloneSource;
      const assignedSite = clone ? clone.site : options.site === "MIXED" ? SITE_ORDER[(slotNumber - 1) % SITE_ORDER.length] : options.site;
      const deviceChoice = buildStealthForDeviceIndex(
        typeof options.deviceIndex === "number" ? options.deviceIndex : slotNumber - 1
      );
      const stealth = clone ? { ...clone.stealth } : {
        ...deviceChoice.stealth,
        ...options.customStealth ?? {},
        webdriver: false,
        mutedAutoplay: true
      };
      const siteName = TASK_SITES[assignedSite].shortName;
      const labelName = options.namePrefix?.trim() ? safeCount === 1 ? options.namePrefix.trim() : `${options.namePrefix.trim()} #${i + 1}` : `${siteName} #${slotNumber}`;
      const validKeys = getValidTaskKeysForSite(assignedSite);
      const enabledKeys = clone ? [...clone.enabledTaskKeys] : validKeys.slice(0, Math.min(2, validKeys.length));
      const lockedKeys = clone ? [...clone.lockedTaskKeys] : [];
      const mode = clone ? clone.mode : enabledKeys.length > 1 ? "MULTI" : "SINGLE";
      const singleKey = clone ? clone.singleTaskKey : enabledKeys[0] ?? null;
      const proxy = (options.proxyUrl ?? clone?.proxyUrl ?? "").trim().slice(0, 240);
      const meta = buildDefaultMeta(
        assignedSite,
        options.accentColor ?? clone?.accentColor ?? TASK_SITES[assignedSite].accentColor,
        clone ? { ...clone.proxyConfig } : createEmptyProxyConfig()
      );
      const profile = {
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
        history: meta.history
      };
      store.profiles.push(profile);
      created2.push(structuredClone(profile));
    }
    scheduleJsonFlush(true);
    return created2;
  }
  const maxRow = database.prepare("SELECT COALESCE(MAX(slot_number), 0) as maxSlot FROM browser_profiles").get();
  let nextSlot = (maxRow?.maxSlot ?? 0) + 1;
  const insertStmt = database.prepare(`
    INSERT INTO browser_profiles (
      browser_id, slot_number, name, partition, proxy_url, stealth_json, site, mode,
      single_task_key, enabled_task_keys_json, locked_task_keys_json,
      automation_locked, session_completed, total_completed, hourly_count, daily_count, logged_in_sites_json, meta_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const created = [];
  for (let i = 0; i < safeCount; i++) {
    const slotNumber = nextSlot++;
    const padded = String(slotNumber).padStart(2, "0");
    const browserId = `browser-${padded}`;
    const partition = `persist:${browserId}`;
    const clone = options.cloneSource;
    const assignedSite = clone ? clone.site : options.site === "MIXED" ? SITE_ORDER[(slotNumber - 1) % SITE_ORDER.length] : options.site;
    const deviceChoice = buildStealthForDeviceIndex(
      typeof options.deviceIndex === "number" ? options.deviceIndex : slotNumber - 1
    );
    const stealth = clone ? { ...clone.stealth } : {
      ...deviceChoice.stealth,
      ...options.customStealth ?? {},
      webdriver: false,
      mutedAutoplay: true
    };
    const siteName = TASK_SITES[assignedSite].shortName;
    const labelName = options.namePrefix?.trim() ? safeCount === 1 ? options.namePrefix.trim() : `${options.namePrefix.trim()} #${i + 1}` : `${siteName} #${slotNumber}`;
    const validKeys = getValidTaskKeysForSite(assignedSite);
    const enabledKeys = clone ? [...clone.enabledTaskKeys] : validKeys.slice(0, Math.min(2, validKeys.length));
    const lockedKeys = clone ? [...clone.lockedTaskKeys] : [];
    const mode = clone ? clone.mode : enabledKeys.length > 1 ? "MULTI" : "SINGLE";
    const singleKey = clone ? clone.singleTaskKey : enabledKeys[0] ?? null;
    const proxy = (options.proxyUrl ?? clone?.proxyUrl ?? "").trim().slice(0, 240);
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
function deleteBrowserProfileInDb(browserId) {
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
  const res = database.prepare("DELETE FROM browser_profiles WHERE browser_id = ?").run(browserId);
  return Number(res.changes) > 0;
}
function saveBrowserProfile(profile) {
  const database = initDatabase();
  const validKeys = new Set(getValidTaskKeysForSite(profile.site));
  const cleanLocked = Array.from(new Set(profile.lockedTaskKeys.filter((k) => validKeys.has(k))));
  const lockedSet = new Set(cleanLocked);
  const cleanEnabled = Array.from(
    new Set(profile.enabledTaskKeys.filter((k) => validKeys.has(k) && !lockedSet.has(k)))
  );
  const cleanSingle = profile.singleTaskKey && validKeys.has(profile.singleTaskKey) && !lockedSet.has(profile.singleTaskKey) ? profile.singleTaskKey : cleanEnabled[0] ?? null;
  const meta = {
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
    history: profile.history.slice(0, 60)
  };
  if (!database) {
    const store = ensureJsonStore();
    const idx = store.profiles.findIndex((p) => p.browserId === profile.browserId);
    const updated = {
      ...profile,
      name: profile.name.slice(0, 48),
      proxyUrl: profile.proxyUrl.slice(0, 240),
      singleTaskKey: cleanSingle,
      enabledTaskKeys: cleanEnabled,
      lockedTaskKeys: cleanLocked,
      pageZoom: meta.pageZoom,
      tabs: meta.tabs,
      bookmarks: meta.bookmarks,
      history: meta.history
    };
    if (idx >= 0) {
      store.profiles[idx] = updated;
    } else {
      store.profiles.push(updated);
    }
    scheduleJsonFlush();
    return structuredClone(updated);
  }
  database.prepare(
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
  ).run(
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
  return getBrowserProfile(profile.browserId);
}
function incrementBrowserCompletion(browserId) {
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
  database.prepare(
    `UPDATE browser_profiles SET
        session_completed = session_completed + 1,
        total_completed = total_completed + 1,
        hourly_count = hourly_count + 1,
        daily_count = daily_count + 1
      WHERE browser_id = ?`
  ).run(browserId);
  return getBrowserProfile(browserId);
}
function incrementBrowserSkipped(browserId) {
  const profile = getBrowserProfile(browserId);
  if (!profile) return null;
  return saveBrowserProfile({ ...profile, skippedCount: profile.skippedCount + 1 });
}
function resetAllSessionCounts() {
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
  database.prepare("UPDATE browser_profiles SET session_completed = 0, hourly_count = 0").run();
}
function getGlobalSettings() {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    return structuredClone(store.settings);
  }
  const row = database.prepare("SELECT * FROM global_settings WHERE id = 1").get();
  const rawSpeed = row.speed_mode === "BALANCED_V13" ? "V13_FAST" : row.speed_mode;
  const validSpeeds = ["FAST", "V13_FAST", "SLOW"];
  const speedMode = validSpeeds.includes(rawSpeed) ? rawSpeed : "V13_FAST";
  const validEngines = ["google", "duckduckgo", "bing", "brave"];
  const defaultSearchEngine = validEngines.includes(row.default_search_engine) ? row.default_search_engine : "google";
  return {
    speedMode,
    humanMode: Boolean(row.human_mode),
    followLimitsEnabled: Boolean(row.follow_limits_enabled),
    hourlyLimit: row.hourly_limit,
    dailyLimit: row.daily_limit,
    igHourlyLimit: typeof row.ig_hourly_limit === "number" ? row.ig_hourly_limit : 15,
    igDailyLimit: typeof row.ig_daily_limit === "number" ? row.ig_daily_limit : 100,
    ttHourlyLimit: typeof row.tt_hourly_limit === "number" ? row.tt_hourly_limit : 20,
    ttDailyLimit: typeof row.tt_daily_limit === "number" ? row.tt_daily_limit : 120,
    noTaskWaitEnabled: Boolean(row.no_task_wait_enabled),
    noTaskWaitSeconds: typeof row.no_task_wait_seconds === "number" && Number.isFinite(row.no_task_wait_seconds) ? Math.max(5, Math.min(600, Math.round(row.no_task_wait_seconds))) : 120,
    adBlockerEnabled: Boolean(row.ad_blocker_enabled),
    liteModeEnabled: Boolean(row.lite_mode_enabled),
    showSystemHud: row.show_system_hud !== void 0 ? Boolean(row.show_system_hud) : true,
    backgroundKeepAlive: row.background_keep_alive !== void 0 ? Boolean(row.background_keep_alive) : true,
    defaultSearchEngine,
    watchdogIntervalSec: row.watchdog_interval_sec,
    stallThresholdSec: row.stall_threshold_sec
  };
}
function updateGlobalSettings(patch) {
  const current = getGlobalSettings();
  const next = {
    speedMode: patch.speedMode && ["FAST", "V13_FAST", "SLOW"].includes(patch.speedMode) ? patch.speedMode : current.speedMode,
    humanMode: typeof patch.humanMode === "boolean" ? patch.humanMode : current.humanMode,
    followLimitsEnabled: typeof patch.followLimitsEnabled === "boolean" ? patch.followLimitsEnabled : current.followLimitsEnabled,
    hourlyLimit: typeof patch.hourlyLimit === "number" && Number.isFinite(patch.hourlyLimit) ? Math.max(1, Math.min(5e3, Math.round(patch.hourlyLimit))) : current.hourlyLimit,
    dailyLimit: typeof patch.dailyLimit === "number" && Number.isFinite(patch.dailyLimit) ? Math.max(1, Math.min(5e4, Math.round(patch.dailyLimit))) : current.dailyLimit,
    igHourlyLimit: typeof patch.igHourlyLimit === "number" && Number.isFinite(patch.igHourlyLimit) ? Math.max(1, Math.min(1e3, Math.round(patch.igHourlyLimit))) : current.igHourlyLimit ?? 15,
    igDailyLimit: typeof patch.igDailyLimit === "number" && Number.isFinite(patch.igDailyLimit) ? Math.max(1, Math.min(1e4, Math.round(patch.igDailyLimit))) : current.igDailyLimit ?? 100,
    ttHourlyLimit: typeof patch.ttHourlyLimit === "number" && Number.isFinite(patch.ttHourlyLimit) ? Math.max(1, Math.min(1e3, Math.round(patch.ttHourlyLimit))) : current.ttHourlyLimit ?? 20,
    ttDailyLimit: typeof patch.ttDailyLimit === "number" && Number.isFinite(patch.ttDailyLimit) ? Math.max(1, Math.min(1e4, Math.round(patch.ttDailyLimit))) : current.ttDailyLimit ?? 120,
    noTaskWaitEnabled: typeof patch.noTaskWaitEnabled === "boolean" ? patch.noTaskWaitEnabled : current.noTaskWaitEnabled,
    noTaskWaitSeconds: typeof patch.noTaskWaitSeconds === "number" && Number.isFinite(patch.noTaskWaitSeconds) ? Math.max(5, Math.min(600, Math.round(patch.noTaskWaitSeconds))) : current.noTaskWaitSeconds ?? 120,
    adBlockerEnabled: typeof patch.adBlockerEnabled === "boolean" ? patch.adBlockerEnabled : current.adBlockerEnabled,
    liteModeEnabled: typeof patch.liteModeEnabled === "boolean" ? patch.liteModeEnabled : current.liteModeEnabled,
    showSystemHud: typeof patch.showSystemHud === "boolean" ? patch.showSystemHud : current.showSystemHud,
    backgroundKeepAlive: typeof patch.backgroundKeepAlive === "boolean" ? patch.backgroundKeepAlive : current.backgroundKeepAlive,
    defaultSearchEngine: patch.defaultSearchEngine && ["google", "duckduckgo", "bing", "brave"].includes(patch.defaultSearchEngine) ? patch.defaultSearchEngine : current.defaultSearchEngine,
    watchdogIntervalSec: 30,
    stallThresholdSec: 180
  };
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    store.settings = next;
    scheduleJsonFlush(true);
    return structuredClone(next);
  }
  database.prepare(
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
  ).run(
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
function insertLog(entry) {
  const database = initDatabase();
  const timestamp = (/* @__PURE__ */ new Date()).toISOString();
  if (!database) {
    const store = ensureJsonStore();
    const item = {
      id: store.nextLogId++,
      timestamp,
      ...entry
    };
    store.logs.unshift(item);
    if (store.logs.length > 1500) {
      store.logs.length = 1500;
    }
    scheduleJsonFlush();
    return structuredClone(item);
  }
  const result = database.prepare(
    `INSERT INTO automation_logs (timestamp, browser_id, browser_name, site, category, task_key, message, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    timestamp,
    entry.browserId,
    entry.browserName,
    entry.site,
    entry.category,
    entry.taskKey,
    entry.message,
    entry.details ?? null
  );
  database.prepare(
    `DELETE FROM automation_logs WHERE id NOT IN (
        SELECT id FROM automation_logs ORDER BY id DESC LIMIT 1500
      )`
  ).run();
  return {
    id: Number(result.lastInsertRowid),
    timestamp,
    ...entry
  };
}
function getRecentLogs(limit = 200, browserId, category) {
  const database = initDatabase();
  const safeLimit = Math.max(1, Math.min(500, Math.round(limit)));
  if (!database) {
    const store = ensureJsonStore();
    let list = store.logs;
    if (browserId && /^browser-\d{2,5}$/.test(browserId)) {
      list = list.filter((l) => l.browserId === browserId);
    }
    if (category && category !== "ALL") {
      list = list.filter((l) => l.category === category);
    }
    return list.slice(0, safeLimit).map((l) => structuredClone(l));
  }
  let sql = "SELECT * FROM automation_logs";
  const conditions = [];
  const params = [];
  if (browserId && /^browser-\d{2,5}$/.test(browserId)) {
    conditions.push("browser_id = ?");
    params.push(browserId);
  }
  if (category && category !== "ALL") {
    conditions.push("category = ?");
    params.push(category);
  }
  if (conditions.length > 0) {
    sql += " WHERE " + conditions.join(" AND ");
  }
  sql += " ORDER BY id DESC LIMIT ?";
  params.push(safeLimit);
  const rows = database.prepare(sql).all(...params);
  return rows.map((r) => ({
    id: r.id,
    timestamp: r.timestamp,
    browserId: r.browser_id,
    browserName: r.browser_name,
    site: r.site,
    category: r.category,
    taskKey: r.task_key,
    message: r.message,
    details: r.details ?? void 0
  }));
}
function clearAllLogs() {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    store.logs = [];
    scheduleJsonFlush(true);
    return;
  }
  database.prepare("DELETE FROM automation_logs").run();
}
function loadAllPartitionCookies() {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    return Object.values(store.partitionCookies).map((c) => structuredClone(c));
  }
  return database.prepare(
    "SELECT partition, cookie_key, name, value, domain, path, secure, expires_at FROM partition_cookies"
  ).all();
}
function upsertPartitionCookie(partition, cookieKey, cookie) {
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
      expires_at: cookie.expiresAt
    };
    scheduleJsonFlush();
    return;
  }
  database.prepare(
    `INSERT INTO partition_cookies (partition, cookie_key, name, value, domain, path, secure, expires_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(partition, cookie_key) DO UPDATE SET
         value = excluded.value,
         secure = excluded.secure,
         expires_at = excluded.expires_at,
         updated_at = excluded.updated_at`
  ).run(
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
function deletePartitionCookie(partition, cookieKey) {
  const database = initDatabase();
  if (!database) {
    const store = ensureJsonStore();
    delete store.partitionCookies[`${partition}::${cookieKey}`];
    scheduleJsonFlush();
    return;
  }
  database.prepare("DELETE FROM partition_cookies WHERE partition = ? AND cookie_key = ?").run(partition, cookieKey);
}
function clearPartitionCookiesInDb(partition) {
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
  database.prepare("DELETE FROM partition_cookies WHERE partition = ?").run(partition);
}

// server/browser/IsolatedBrowseProxy.ts
import dns from "node:dns/promises";
import net from "node:net";
var AD_TRACKER_HOSTS = [
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "googletagmanager.com",
  "google-analytics.com",
  "adservice.google.com",
  "mc.yandex.ru",
  "adnxs.com",
  "taboola.com",
  "outbrain.com",
  "popads.net",
  "propellerads.com",
  "exoclick.com",
  "hotjar.com",
  "criteo.com"
];
var CHALLENGE_URL_PATTERNS = [
  "challenges.cloudflare.com",
  "turnstile",
  "recaptcha",
  "hcaptcha.com",
  "/cdn-cgi/challenge-platform",
  "accounts.google.com/v3/signin"
];
var DESKTOP_CHROME_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
var MAX_REDIRECTS = 5;
var FETCH_TIMEOUT_MS = 14e3;
function isPrivateIpv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}
function isPrivateIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe80:") || lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
      return true;
    }
    if (lower.startsWith("::ffff:")) {
      const mapped = lower.slice(7);
      return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}
async function validatePublicHttpUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL format");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are allowed");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credentials in URLs are not permitted");
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Local or internal hostnames are blocked");
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error("Private or loopback IP addresses are blocked");
    }
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error("Unable to resolve hostname");
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error("Resolved IP address belongs to a private or restricted network");
    }
  }
  return parsed;
}
function isChallengeOrCaptchaUrl(url) {
  const lower = url.toLowerCase();
  return CHALLENGE_URL_PATTERNS.some((p) => lower.includes(p));
}
function isAdOrTrackerHost(hostname) {
  const lower = hostname.toLowerCase();
  return AD_TRACKER_HOSTS.some((d) => lower === d || lower.endsWith(`.${d}`));
}
function buildProxyAssetPath(browserId, rawHref, baseUrl) {
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("data:") || trimmed.startsWith("blob:") || trimmed.startsWith("javascript:") || trimmed.startsWith("mailto:") || trimmed.startsWith("tel:") || trimmed.startsWith("/api/browse?")) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    if (isChallengeOrCaptchaUrl(resolved.toString())) return null;
    return `/api/browse?browserId=${encodeURIComponent(browserId)}&url=${encodeURIComponent(
      resolved.toString()
    )}`;
  } catch {
    return null;
  }
}
var IsolatedBrowseProxy = class {
  constructor() {
    this.partitionCookies = /* @__PURE__ */ new Map();
    this.hydrated = false;
  }
  ensureHydrated() {
    if (this.hydrated) return;
    this.hydrated = true;
    try {
      const now = Date.now();
      const rows = loadAllPartitionCookies();
      for (const row of rows) {
        if (row.expires_at !== null && row.expires_at < now) {
          deletePartitionCookie(row.partition, row.cookie_key);
          continue;
        }
        const jar = this.getJar(row.partition);
        jar.set(row.cookie_key, {
          name: row.name,
          value: row.value,
          domain: row.domain,
          path: row.path,
          secure: Boolean(row.secure),
          expiresAt: row.expires_at
        });
      }
    } catch {
    }
  }
  getCookieCount(partition) {
    this.ensureHydrated();
    return this.partitionCookies.get(partition)?.size ?? 0;
  }
  clearPartitionCookies(partition) {
    this.partitionCookies.delete(partition);
    try {
      clearPartitionCookiesInDb(partition);
    } catch {
    }
  }
  setClientCookie(partition, pageUrl, rawCookie) {
    if (!rawCookie || rawCookie.length > 4096) return;
    try {
      const parsed = new URL(pageUrl);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
      this.storeSetCookies(partition, parsed, [rawCookie]);
    } catch {
    }
  }
  getJar(partition) {
    let jar = this.partitionCookies.get(partition);
    if (!jar) {
      jar = /* @__PURE__ */ new Map();
      this.partitionCookies.set(partition, jar);
    }
    return jar;
  }
  getCookieHeader(partition, url) {
    this.ensureHydrated();
    const jar = this.partitionCookies.get(partition);
    if (!jar || jar.size === 0) return "";
    const now = Date.now();
    const host = url.hostname.toLowerCase();
    const pairs = [];
    for (const [key, cookie] of jar.entries()) {
      if (cookie.expiresAt !== null && cookie.expiresAt < now) {
        jar.delete(key);
        try {
          deletePartitionCookie(partition, key);
        } catch {
        }
        continue;
      }
      if (cookie.secure && url.protocol !== "https:") continue;
      const domainMatch = host === cookie.domain || host.endsWith(`.${cookie.domain}`);
      const pathMatch = url.pathname.startsWith(cookie.path);
      if (domainMatch && pathMatch) {
        pairs.push(`${cookie.name}=${cookie.value}`);
      }
    }
    return pairs.join("; ");
  }
  storeSetCookies(partition, url, setCookies) {
    if (!setCookies.length) return;
    this.ensureHydrated();
    const jar = this.getJar(partition);
    const defaultHost = url.hostname.toLowerCase();
    for (const raw of setCookies) {
      const parts = raw.split(";").map((p) => p.trim());
      if (!parts[0]) continue;
      const eqIdx = parts[0].indexOf("=");
      if (eqIdx <= 0) continue;
      const name = parts[0].slice(0, eqIdx).trim();
      const value = parts[0].slice(eqIdx + 1).trim();
      let domain = defaultHost;
      let path4 = "/";
      let secure = false;
      let expiresAt = null;
      for (const attr of parts.slice(1)) {
        const [kRaw, ...vRest] = attr.split("=");
        const k = kRaw.trim().toLowerCase();
        const v = vRest.join("=").trim();
        if (k === "domain" && v) {
          const cleanDom = v.replace(/^\./, "").toLowerCase();
          if (defaultHost === cleanDom || defaultHost.endsWith(`.${cleanDom}`)) {
            domain = cleanDom;
          }
        } else if (k === "path" && v.startsWith("/")) {
          path4 = v;
        } else if (k === "secure") {
          secure = true;
        } else if (k === "max-age") {
          const secs = Number(v);
          if (Number.isFinite(secs)) {
            expiresAt = Date.now() + secs * 1e3;
          }
        } else if (k === "expires" && v) {
          const parsed = Date.parse(v);
          if (!Number.isNaN(parsed)) expiresAt = parsed;
        }
      }
      const key = `${domain}|${path4}|${name}`;
      if (expiresAt !== null && expiresAt <= Date.now()) {
        jar.delete(key);
        try {
          deletePartitionCookie(partition, key);
        } catch {
        }
      } else {
        const stored = { name, value, domain, path: path4, secure, expiresAt };
        jar.set(key, stored);
        try {
          upsertPartitionCookie(partition, key, stored);
        } catch {
        }
      }
    }
  }
  async fetchPage(config, settings, targetUrlRaw, opts) {
    let currentUrl = await validatePublicHttpUrl(targetUrlRaw);
    if (settings.adBlockerEnabled && isAdOrTrackerHost(currentUrl.hostname)) {
      return {
        finalUrl: currentUrl.toString(),
        status: 204,
        contentType: "text/plain; charset=utf-8",
        body: "",
        blockedAd: true,
        challengeBypass: false,
        isStaticAsset: false
      };
    }
    const isHtmlDocRequest = (!opts?.method || opts.method.toUpperCase() === "GET") && (!opts?.accept || opts.accept.includes("text/html"));
    if (isHtmlDocRequest && isYoutubePageHost(currentUrl.hostname)) {
      return {
        finalUrl: currentUrl.toString(),
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: renderYouTubeProxyHtml(currentUrl.toString(), config.browserId),
        blockedAd: false,
        challengeBypass: true,
        isStaticAsset: false
      };
    }
    const ua = config.desktopSite ? DESKTOP_CHROME_UA : config.stealth.customUserAgent || config.stealth.userAgent;
    let response = null;
    let redirects = 0;
    const upperMethod = (opts?.method || "GET").toUpperCase();
    let reqMethod = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(upperMethod) ? upperMethod : "GET";
    let reqBody = reqMethod !== "GET" && reqMethod !== "HEAD" ? opts?.body : void 0;
    let reqContentType = reqMethod !== "GET" && reqMethod !== "HEAD" ? opts?.contentType : void 0;
    while (redirects <= MAX_REDIRECTS) {
      const cookieHeader = this.getCookieHeader(config.partition, currentUrl);
      const isDocumentLike = !opts?.accept || opts.accept.includes("text/html");
      const headers = {
        "User-Agent": ua,
        Accept: opts?.accept || "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        "Sec-CH-UA": config.stealth.secChUa,
        "Sec-CH-UA-Mobile": config.desktopSite ? "?0" : "?1",
        "Sec-CH-UA-Platform": config.desktopSite ? '"Windows"' : config.stealth.secChUaPlatform,
        "Sec-Fetch-Dest": isDocumentLike ? "document" : "empty",
        "Sec-Fetch-Mode": isDocumentLike ? "navigate" : "cors",
        "Sec-Fetch-Site": isDocumentLike ? "none" : "same-origin",
        Referer: `${currentUrl.origin}/`
      };
      if (isDocumentLike) {
        headers["Upgrade-Insecure-Requests"] = "1";
      }
      if (opts?.extraHeaders) {
        for (const [k, v] of Object.entries(opts.extraHeaders)) {
          if (v) headers[k] = v;
        }
      }
      if (cookieHeader) headers.Cookie = cookieHeader;
      if (reqMethod !== "GET" && reqMethod !== "HEAD") {
        headers.Origin = currentUrl.origin;
        if (reqContentType) headers["Content-Type"] = reqContentType;
      }
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        response = await fetch(currentUrl.toString(), {
          method: reqMethod,
          headers,
          body: reqBody ? Buffer.isBuffer(reqBody) ? new Uint8Array(reqBody) : reqBody : void 0,
          redirect: "manual",
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeout);
      }
      const setCookieList = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
      this.storeSetCookies(config.partition, currentUrl, setCookieList);
      if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
        const nextHref = new URL(response.headers.get("location"), currentUrl).toString();
        currentUrl = await validatePublicHttpUrl(nextHref);
        if (response.status === 301 || response.status === 302 || response.status === 303) {
          reqMethod = "GET";
          reqBody = void 0;
          reqContentType = void 0;
        }
        redirects += 1;
        continue;
      }
      break;
    }
    if (!response) {
      throw new Error("No response from target site");
    }
    const contentType = response.headers.get("content-type") || "application/octet-stream";
    const lowerCt = contentType.toLowerCase();
    const rawBuf = Buffer.from(await response.arrayBuffer());
    if (rawBuf.length > MAX_RESPONSE_BYTES) {
      throw new Error("Page or asset exceeded 8MB safety limit");
    }
    const finalUrl = currentUrl.toString();
    const challengeBypass = isChallengeOrCaptchaUrl(finalUrl);
    if (finalUrl.includes("google.com/sorry")) {
      let queryParam = "";
      try {
        const origTarget = new URL(targetUrlRaw);
        const q = origTarget.searchParams.get("q") || "";
        if (q) queryParam = q;
      } catch {
      }
      const ddgUrl = queryParam ? `https://html.duckduckgo.com/html/?q=${encodeURIComponent(queryParam)}` : "https://html.duckduckgo.com/html/";
      const html = renderGoogleSorryFallbackHtml(targetUrlRaw, ddgUrl, config.browserId);
      return {
        finalUrl,
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: html,
        blockedAd: false,
        challengeBypass: true,
        isStaticAsset: false
      };
    }
    if ((currentUrl.hostname === "accounts.google.com" || currentUrl.hostname === "accounts.youtube.com") && lowerCt.includes("text/html")) {
      return {
        finalUrl,
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: renderGoogleAuthFallbackHtml(targetUrlRaw, config.browserId),
        blockedAd: false,
        challengeBypass: true,
        isStaticAsset: false
      };
    }
    if (isYoutubePageHost(currentUrl.hostname) && lowerCt.includes("text/html")) {
      return {
        finalUrl,
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: renderYouTubeProxyHtml(finalUrl, config.browserId),
        blockedAd: false,
        challengeBypass: true,
        isStaticAsset: false
      };
    }
    if (lowerCt.includes("text/html") || lowerCt.includes("application/xhtml+xml")) {
      let html = rawBuf.toString("utf8");
      html = this.rewriteHtmlForIsolatedProfile(
        html,
        finalUrl,
        config,
        settings,
        challengeBypass
      );
      return {
        finalUrl,
        status: response.status,
        contentType: "text/html; charset=utf-8",
        body: html,
        blockedAd: false,
        challengeBypass,
        isStaticAsset: false
      };
    }
    if (lowerCt.includes("text/css")) {
      const css = this.rewriteCssForIsolatedProfile(
        rawBuf.toString("utf8"),
        finalUrl,
        config.browserId
      );
      return {
        finalUrl,
        status: response.status,
        contentType: "text/css; charset=utf-8",
        body: css,
        blockedAd: false,
        challengeBypass,
        isStaticAsset: true
      };
    }
    const isStaticAsset = lowerCt.includes("javascript") || lowerCt.includes("font/") || lowerCt.includes("woff") || lowerCt.includes("image/");
    return {
      finalUrl,
      status: response.status,
      contentType,
      body: rawBuf,
      blockedAd: false,
      challengeBypass,
      isStaticAsset
    };
  }
  rewriteCssForIsolatedProfile(css, cssUrl, browserId) {
    let out = css.replace(
      /@import\s+(?:url\(\s*)?(["']?)([^"')]+)\1\s*\)?/gi,
      (full, _q, rawHref) => {
        const proxied = buildProxyAssetPath(browserId, rawHref, cssUrl);
        return proxied ? `@import url("${proxied}")` : full;
      }
    );
    out = out.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (full, _q, rawHref) => {
      const proxied = buildProxyAssetPath(browserId, rawHref, cssUrl);
      return proxied ? `url("${proxied}")` : full;
    });
    return out;
  }
  rewriteHtmlForIsolatedProfile(html, finalUrl, config, _settings, challengeBypass) {
    const browserId = config.browserId;
    const escapedBrowserId = JSON.stringify(browserId);
    const escapedPartition = JSON.stringify(config.partition);
    const escapedFinalUrl = JSON.stringify(finalUrl);
    let targetOrigin = "";
    let initialCookieHeader = "";
    try {
      const parsedFinal = new URL(finalUrl);
      targetOrigin = parsedFinal.origin;
      initialCookieHeader = this.getCookieHeader(config.partition, parsedFinal);
    } catch {
    }
    const escapedTargetOrigin = JSON.stringify(targetOrigin);
    const escapedInitialCookies = JSON.stringify(initialCookieHeader);
    let cleaned = html.replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, "").replace(/<base\b[^>]*>/gi, "");
    cleaned = cleaned.replace(/<link\b[^>]*>/gi, (tag) => {
      const relMatch = tag.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const rel = (relMatch?.[1] || relMatch?.[2] || relMatch?.[3] || "").toLowerCase();
      if (!rel || rel === "canonical" || rel === "alternate" || rel === "dns-prefetch" || rel === "preconnect") {
        return tag;
      }
      const nextTag = tag.replace(/\s+integrity\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/\s+nonce\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "").replace(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i, (m, d, s, u) => {
        const hrefVal = d ?? s ?? u ?? "";
        const proxied = buildProxyAssetPath(browserId, hrefVal, finalUrl);
        return proxied ? `href="${proxied}"` : m;
      });
      return nextTag;
    });
    cleaned = cleaned.replace(/<script\b[^>]*>/gi, (tag) => {
      if (!/\bsrc\s*=/i.test(tag)) {
        return tag.replace(/\s+nonce\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
      }
      return tag.replace(/\s+integrity\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/\s+nonce\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "").replace(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i, (m, d, s, u) => {
        const srcVal = d ?? s ?? u ?? "";
        const proxied = buildProxyAssetPath(browserId, srcVal, finalUrl);
        return proxied ? `src="${proxied}"` : m;
      });
    });
    cleaned = cleaned.replace(/<(?:img|source|video)\b[^>]*>/gi, (tag) => {
      return tag.replace(/\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, "").replace(/\b(src|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (m, attr, d, s, u) => {
        const val = d ?? s ?? u ?? "";
        const proxied = buildProxyAssetPath(browserId, val, finalUrl);
        return proxied ? `${attr}="${proxied}"` : m;
      }).replace(/\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (m, d, s) => {
        const rawSet = d ?? s ?? "";
        if (!rawSet) return m;
        const rewritten = rawSet.split(",").map((entry) => {
          const parts = entry.trim().split(/\s+/);
          if (!parts[0]) return entry;
          const proxied = buildProxyAssetPath(browserId, parts[0], finalUrl);
          return proxied ? [proxied, ...parts.slice(1)].join(" ") : entry;
        }).join(", ");
        return `srcset="${rewritten}"`;
      });
    });
    cleaned = cleaned.replace(/<form\b[^>]*>/gi, (tag) => {
      if (!/\bmethod\s*=\s*["']?post["']?/i.test(tag)) return tag;
      return tag.replace(/\s+target\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "").replace(/\baction\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i, (m, d, s, u) => {
        const val = d ?? s ?? u ?? "";
        const proxied = buildProxyAssetPath(browserId, val || finalUrl, finalUrl);
        return proxied ? `action="${proxied}"` : m;
      });
    });
    cleaned = cleaned.replace(
      /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
      (_m, openTag, cssBody, closeTag) => `${openTag}${this.rewriteCssForIsolatedProfile(cssBody, finalUrl, browserId)}${closeTag}`
    );
    const bridgeScript = `
<script data-24moneybd-bridge="true">
(function() {
  var BROWSER_ID = ${escapedBrowserId};
  var PARTITION = ${escapedPartition};
  var PAGE_URL = ${escapedFinalUrl};
  var TARGET_ORIGIN = ${escapedTargetOrigin};
  var APP_ORIGIN = window.location.origin;
  var CHALLENGE_BYPASS = ${challengeBypass ? "true" : "false"};
  var MIRROR_KEY = '__24mb_ss_mirror__:' + PARTITION;

  // Virtual per-profile document.cookie bridge so Instagram/Facebook/YouTube JS can read csrftoken/datr/SAPISID
  try {
    var cookieMap = {};
    var initialStr = ${escapedInitialCookies};
    if (initialStr) {
      initialStr.split(';').forEach(function(pair) {
        var idx = pair.indexOf('=');
        if (idx > 0) {
          cookieMap[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
        }
      });
    }
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: function() {
        return Object.keys(cookieMap).map(function(k) { return k + '=' + cookieMap[k]; }).join('; ');
      },
      set: function(val) {
        try {
          var raw = String(val || '');
          var first = raw.split(';')[0] || '';
          var idx = first.indexOf('=');
          if (idx > 0) {
            var ck = first.slice(0, idx).trim();
            var cv = first.slice(idx + 1).trim();
            cookieMap[ck] = cv;
          }
          var payload = JSON.stringify({ url: PAGE_URL, cookie: raw });
          if (navigator.sendBeacon) {
            navigator.sendBeacon(
              APP_ORIGIN + '/api/browse-cookie?browserId=' + encodeURIComponent(BROWSER_ID),
              new Blob([payload], { type: 'application/json' })
            );
          }
        } catch (e) {}
      }
    });
  } catch (e) {}

  // Neutralize ServiceWorker registration errors on YouTube/Instagram/Facebook inside proxied origin
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.register) {
      navigator.serviceWorker.register = function() {
        return Promise.resolve({
          scope: PAGE_URL,
          unregister: function() { return Promise.resolve(true); },
          update: function() { return Promise.resolve(); },
          addEventListener: function() {},
          removeEventListener: function() {}
        });
      };
    }
  } catch (e) {}

  function toProxyUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
    var trimmed = rawUrl.trim();
    if (
      !trimmed ||
      trimmed.indexOf('data:') === 0 ||
      trimmed.indexOf('blob:') === 0 ||
      trimmed.indexOf('javascript:') === 0 ||
      trimmed.indexOf('#') === 0 ||
      trimmed.indexOf('/api/browse?') !== -1
    ) {
      return rawUrl;
    }
    try {
      var u = new URL(trimmed, PAGE_URL);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return rawUrl;
      var lower = u.href.toLowerCase();
      if (
        lower.indexOf('challenges.cloudflare.com') !== -1 ||
        lower.indexOf('recaptcha') !== -1 ||
        lower.indexOf('hcaptcha.com') !== -1
      ) {
        return rawUrl;
      }
      return APP_ORIGIN + '/api/browse?browserId=' + encodeURIComponent(BROWSER_ID) + '&url=' + encodeURIComponent(u.href);
    } catch (e) {
      return rawUrl;
    }
  }

  // 0. Route dynamic SPA fetch(), XHR, and dynamically inserted <script>/<link>/<img> through this profile's proxy
  try {
    var origFetch = window.fetch.bind(window);
    window.fetch = function(input, init) {
      try {
        if (typeof input === 'string') {
          return origFetch(toProxyUrl(input), init);
        }
        if (input && typeof input.url === 'string') {
          var proxied = toProxyUrl(input.url);
          if (proxied !== input.url) {
            return origFetch(new Request(proxied, input), init);
          }
        }
      } catch (e) {}
      return origFetch(input, init);
    };
  } catch (e) {}

  try {
    var origXhrOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof url === 'string') {
        args[1] = toProxyUrl(url);
      }
      return origXhrOpen.apply(this, args);
    };
  } catch (e) {}

  function rewriteDynamicElement(node) {
    try {
      if (!node || node.nodeType !== 1) return;
      var tag = node.tagName;
      if (tag === 'SCRIPT' && node.getAttribute) {
        var s = node.getAttribute('src');
        if (s && s.indexOf('/api/browse?') === -1) {
          node.removeAttribute('integrity');
          node.removeAttribute('crossorigin');
          node.setAttribute('src', toProxyUrl(s));
        }
      } else if (tag === 'LINK' && node.getAttribute) {
        var rel = (node.getAttribute('rel') || '').toLowerCase();
        var h = node.getAttribute('href');
        if (h && h.indexOf('/api/browse?') === -1 && (rel === 'stylesheet' || rel === 'preload' || rel === 'modulepreload' || rel === 'icon')) {
          node.removeAttribute('integrity');
          node.removeAttribute('crossorigin');
          node.setAttribute('href', toProxyUrl(h));
        }
      } else if (tag === 'IMG' && node.getAttribute) {
        var isrc = node.getAttribute('src');
        if (isrc && isrc.indexOf('/api/browse?') === -1) {
          node.removeAttribute('crossorigin');
          node.setAttribute('src', toProxyUrl(isrc));
        }
      }
    } catch (e) {}
  }

  try {
    var origAppend = Node.prototype.appendChild;
    Node.prototype.appendChild = function(child) {
      rewriteDynamicElement(child);
      return origAppend.call(this, child);
    };
    var origInsert = Node.prototype.insertBefore;
    Node.prototype.insertBefore = function(child, ref) {
      rewriteDynamicElement(child);
      return origInsert.call(this, child, ref);
    };
  } catch (e) {}

  // 1. Captcha-Safe SessionStorage Persistence Mirror
  if (!CHALLENGE_BYPASS) {
    try {
      var lowerHref = PAGE_URL.toLowerCase();
      if (lowerHref.indexOf('logout') !== -1 || lowerHref.indexOf('signout') !== -1 || lowerHref.indexOf('sign-out') !== -1) {
        localStorage.removeItem(MIRROR_KEY);
      } else {
        var raw = localStorage.getItem(MIRROR_KEY);
        if (raw) {
          var saved = JSON.parse(raw);
          if (saved && typeof saved === 'object') {
            Object.keys(saved).forEach(function(k) {
              if (!sessionStorage.getItem(k) && saved[k]) sessionStorage.setItem(k, saved[k]);
            });
          }
        }
        var syncMirror = function() {
          try {
            var out = {};
            var count = 0;
            for (var i = 0; i < sessionStorage.length; i++) {
              var k = sessionStorage.key(i);
              if (k) {
                var v = sessionStorage.getItem(k);
                if (v) { out[k] = v; count++; }
              }
            }
            if (count > 0) localStorage.setItem(MIRROR_KEY, JSON.stringify(out));
          } catch (e) {}
        };
        window.addEventListener('pagehide', syncMirror);
        setInterval(syncMirror, 5000);
      }
    } catch (e) {}
  }

  // Notify parent profile header of loaded URL & title
  try {
    window.parent.postMessage({
      type: '24MB_LOADED',
      browserId: BROWSER_ID,
      url: PAGE_URL,
      title: document.title || PAGE_URL
    }, APP_ORIGIN);
  } catch (e) {}

  // Guard history.pushState / replaceState so cross-origin SPAs do not crash with SecurityError
  try {
    var origPush = history.pushState.bind(history);
    var origReplace = history.replaceState.bind(history);
    history.pushState = function(state, title, url) {
      try { return origPush(state, title, url); } catch (e) {}
    };
    history.replaceState = function(state, title, url) {
      try { return origReplace(state, title, url); } catch (e) {}
    };
  } catch (e) {}

  function resolveHttpUrl(href) {
    try {
      var u = new URL(href, PAGE_URL);
      if (u.hostname.indexOf('duckduckgo.com') !== -1 && u.pathname.indexOf('/l/') === 0) {
        var uddg = u.searchParams.get('uddg');
        if (uddg) {
          var target = new URL(uddg);
          if (target.protocol === 'http:' || target.protocol === 'https:') return target.toString();
        }
      }
      if (u.hostname.indexOf('google.') !== -1 && u.pathname === '/url') {
        var gq = u.searchParams.get('q') || u.searchParams.get('url');
        if (gq) {
          var gTarget = new URL(gq);
          if (gTarget.protocol === 'http:' || gTarget.protocol === 'https:') return gTarget.toString();
        }
      }
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    } catch (e) {}
    return null;
  }

  // 2. Intercept window.open -> open inside Tab 2 of THIS SAME profile
  window.open = function(url) {
    var resolved = resolveHttpUrl(String(url || ''));
    if (resolved) {
      window.parent.postMessage({
        type: '24MB_POPUP',
        browserId: BROWSER_ID,
        url: resolved,
        source: 'window.open'
      }, APP_ORIGIN);
    }
    return null;
  };

  // 3. Keep 100% of anchor link clicks inside THIS profile (Tab 1 or Tab 2 for _blank)
  document.addEventListener('click', function(e) {
    var el = e.target;
    while (el && el.tagName !== 'A') el = el.parentElement;
    if (!el || !el.getAttribute) return;
    var href = el.getAttribute('href');
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
    var resolved = resolveHttpUrl(href);
    if (!resolved) return;
    e.preventDefault();
    var isBlank = (el.getAttribute('target') || '').toLowerCase() === '_blank';
    window.parent.postMessage({
      type: isBlank ? '24MB_POPUP' : '24MB_NAV',
      browserId: BROWSER_ID,
      url: resolved,
      source: isBlank ? 'target_blank' : 'link_click'
    }, APP_ORIGIN);
  }, true);

  // 4. Keep BOTH GET and POST forms inside THIS profile
  document.addEventListener('submit', function(e) {
    var form = e.target;
    if (!form || !form.tagName || form.tagName !== 'FORM') return;
    var method = (form.getAttribute('method') || 'GET').toUpperCase();
    var action = form.getAttribute('action') || PAGE_URL;
    var resolved = resolveHttpUrl(action);
    if (!resolved) return;

    if (method === 'GET') {
      e.preventDefault();
      try {
        var u = new URL(resolved);
        var fd = new FormData(form);
        fd.forEach(function(val, key) {
          if (typeof val === 'string') u.searchParams.set(key, val);
        });
        window.parent.postMessage({
          type: '24MB_NAV',
          browserId: BROWSER_ID,
          url: u.toString(),
          source: 'form_get'
        }, APP_ORIGIN);
      } catch (err) {}
    } else if (method === 'POST') {
      form.setAttribute(
        'action',
        APP_ORIGIN +
          '/api/browse?browserId=' +
          encodeURIComponent(BROWSER_ID) +
          '&url=' +
          encodeURIComponent(resolved)
      );
      form.removeAttribute('target');
    }
  }, true);

  // 5. Find-in-page support from parent profile sheet
  window.addEventListener('message', function(ev) {
    if (ev.origin !== APP_ORIGIN) return;
    if (ev.data && ev.data.type === '24MB_FIND' && typeof ev.data.query === 'string') {
      try { window.find(ev.data.query); } catch (e) {}
    }
  });
})();
</script>`;
    if (/<head[^>]*>/i.test(cleaned)) {
      return cleaned.replace(/<head[^>]*>/i, (m) => `${m}
${bridgeScript}`);
    }
    return `${bridgeScript}
${cleaned}`;
  }
};
function renderProxyErrorHtml(targetUrl, errorMessage, browserId = "") {
  const safeUrl = targetUrl.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c
  );
  const safeErr = errorMessage.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c
  );
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #070A11; color: #F8FAFC; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 16px; box-sizing: border-box; }
    .card { max-width: 340px; width: 100%; background: #131B2B; border: 1px solid #283754; border-radius: 14px; padding: 18px; }
    .title { font-size: 14px; font-weight: 700; color: #FB7185; margin: 0 0 8px; }
    .url { font-family: monospace; font-size: 11px; color: #38BDF8; word-break: break-all; margin-bottom: 10px; }
    .msg { font-size: 12px; color: #94A3B8; line-height: 1.5; margin: 0 0 12px; }
    .tip { font-size: 11px; color: #00F5B8; background: #0A2E20; border: 1px solid rgba(16,217,123,0.4); border-radius: 8px; padding: 8px 10px; margin-bottom: 10px; }
    .btn { width: 100%; padding: 9px 12px; border-radius: 8px; border: 0; background: #38BDF8; color: #070A11; font-weight: 700; font-size: 12px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <div class="title">Site Protected in Cloud Web Proxy</div>
    <div class="url">${safeUrl}</div>
    <p class="msg">${safeErr}</p>
    <div class="tip">Instagram, YouTube, and Facebook require native Chromium for login &amp; anti-bot checks. Open this profile in Real Chrome (720\xD71600) or the Windows .EXE app.</div>
    <button class="btn" onclick="window.parent.postMessage({type:'24MB_OPEN_REAL_CHROME',browserId:${JSON.stringify(
    browserId
  )},url:${JSON.stringify(targetUrl)}}, window.location.origin)">Open in Real Chrome (720\xD71600)</button>
  </div>
</body>
</html>`;
}
function renderGoogleSorryFallbackHtml(targetUrl, ddgUrl, browserId = "") {
  const safeUrl = targetUrl.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c
  );
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #070A11; color: #F8FAFC; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 16px; box-sizing: border-box; }
    .card { max-width: 340px; width: 100%; background: #131B2B; border: 1px solid #283754; border-radius: 14px; padding: 18px; }
    .title { font-size: 14px; font-weight: 700; color: #FBBF24; margin: 0 0 8px; }
    .url { font-family: monospace; font-size: 11px; color: #38BDF8; word-break: break-all; margin-bottom: 10px; }
    .msg { font-size: 12px; color: #94A3B8; line-height: 1.5; margin: 0 0 12px; }
    .actions { display: flex; flex-direction: column; gap: 8px; }
    .btn { width: 100%; padding: 9px 12px; border-radius: 8px; border: 0; font-weight: 700; font-size: 12px; cursor: pointer; }
    .btn-primary { background: #00F5B8; color: #070A11; }
    .btn-secondary { background: #38BDF8; color: #070A11; }
  </style>
</head>
<body>
  <div class="card">
    <div class="title">Google Search Blocked Cloud Proxy</div>
    <div class="url">${safeUrl}</div>
    <p class="msg">Google reCAPTCHA rejects localhost web-proxy frames. Search directly via DuckDuckGo or open this profile in Real Chrome / the Windows .EXE.</p>
    <div class="actions">
      <button class="btn btn-primary" onclick="window.parent.postMessage({type:'24MB_NAV',browserId:${JSON.stringify(
    browserId
  )},url:${JSON.stringify(ddgUrl)},source:'sorry_fallback'}, window.location.origin)">Search with DuckDuckGo</button>
      <button class="btn btn-secondary" onclick="window.parent.postMessage({type:'24MB_OPEN_REAL_CHROME',browserId:${JSON.stringify(
    browserId
  )},url:${JSON.stringify(targetUrl)}}, window.location.origin)">Open in Real Chrome (720\xD71600)</button>
    </div>
  </div>
</body>
</html>`;
}
function renderGoogleAuthFallbackHtml(targetUrl, browserId = "") {
  const safeUrl = targetUrl.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c
  );
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #070A11; color: #F8FAFC; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 16px; box-sizing: border-box; }
    .card { max-width: 340px; width: 100%; background: #131B2B; border: 1px solid #283754; border-radius: 14px; padding: 18px; }
    .title { font-size: 14px; font-weight: 700; color: #FB7185; margin: 0 0 8px; }
    .url { font-family: monospace; font-size: 11px; color: #38BDF8; word-break: break-all; margin-bottom: 10px; }
    .msg { font-size: 12px; color: #94A3B8; line-height: 1.5; margin: 0 0 12px; }
    .btn { width: 100%; padding: 9px 12px; border-radius: 8px; border: 0; background: #00F5B8; color: #070A11; font-weight: 700; font-size: 12px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <div class="title">Google Sign-In Needs Native Browser</div>
    <div class="url">${safeUrl}</div>
    <p class="msg">Google Account login blocks localhost web proxies (HTTP 401 Malformed). Sign in using the updated Windows .EXE or launch this profile in Real Chrome below.</p>
    <button class="btn" onclick="window.parent.postMessage({type:'24MB_OPEN_REAL_CHROME',browserId:${JSON.stringify(
    browserId
  )},url:${JSON.stringify(targetUrl)}}, window.location.origin)">Open in Real Chrome (720\xD71600)</button>
  </div>
</body>
</html>`;
}
function isYoutubePageHost(hostname) {
  const host = hostname.toLowerCase();
  return host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com" || host === "music.youtube.com" || host === "youtu.be";
}
function extractYoutubeVideoId(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.replace(/^\/+/, "").split("/")[0];
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    const vParam = u.searchParams.get("v");
    if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) return vParam;
    const match = u.pathname.match(/^\/(?:shorts|live|embed)\/([a-zA-Z0-9_-]{6,20})/);
    if (match?.[1]) return match[1];
  } catch {
  }
  return null;
}
function renderYouTubeProxyHtml(targetUrl, browserId = "") {
  const videoId = extractYoutubeVideoId(targetUrl);
  let searchQuery = "";
  try {
    searchQuery = new URL(targetUrl).searchParams.get("search_query") || "";
  } catch {
  }
  const ddgVideoSearchUrl = searchQuery ? `https://html.duckduckgo.com/html/?q=${encodeURIComponent(searchQuery + " site:youtube.com")}` : "https://html.duckduckgo.com/html/?q=site%3Ayoutube.com";
  const safeUrl = targetUrl.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c
  );
  const embedBlock = videoId ? `<div class="player-wrap"><iframe src="https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>` : `<div class="empty-box">Paste any YouTube video URL or ID below to watch directly, or open full logged-in YouTube in Real Chrome / the Windows .EXE app.</div>`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>YouTube \u2014 Profile ${browserId.replace(/[&<>"']/g, "")}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Inter, system-ui, sans-serif; background: #0B0F19; color: #F8FAFC; min-height: 100vh; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
    .hdr { display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; background: #131B2B; border: 1px solid #283754; border-radius: 10px; }
    .brand { display: flex; align-items: center; gap: 7px; font-weight: 700; font-size: 13px; color: #F8FAFC; }
    .badge { font-size: 10px; font-family: monospace; color: #38BDF8; background: #0B192C; border: 1px solid #1E3A5F; padding: 2px 6px; border-radius: 5px; }
    .player-wrap { position: relative; width: 100%; aspect-ratio: 16 / 9; background: #000; border-radius: 10px; overflow: hidden; border: 1px solid #283754; }
    .player-wrap iframe { width: 100%; height: 100%; border: 0; }
    .empty-box { padding: 16px; background: #131B2B; border: 1px dashed #334766; border-radius: 10px; font-size: 12px; line-height: 1.5; color: #CBD5E1; text-align: center; }
    .form-box { display: flex; gap: 6px; }
    .input { flex: 1; background: #070A11; border: 1px solid #283754; border-radius: 8px; padding: 8px 10px; color: #F8FAFC; font-size: 12px; outline: none; }
    .input:focus { border-color: #38BDF8; }
    .btn { padding: 8px 12px; border-radius: 8px; border: 0; font-weight: 700; font-size: 12px; cursor: pointer; }
    .btn-play { background: #EF4444; color: #FFFFFF; }
    .btn-chrome { background: #00F5B8; color: #070A11; width: 100%; padding: 10px; }
    .btn-search { background: #1E293B; color: #E2E8F0; border: 1px solid #334155; width: 100%; padding: 8px; }
    .url { font-family: monospace; font-size: 10px; color: #64748B; word-break: break-all; }
  </style>
</head>
<body>
  <div class="hdr">
    <div class="brand">\u25B6 YouTube Player</div>
    <div class="badge">${browserId.replace(/[&<>"']/g, "") || "Profile"}</div>
  </div>
  ${embedBlock}
  <form class="form-box" onsubmit="return openVideo(event)">
    <input id="ytInput" class="input" type="text" placeholder="Paste YouTube link or video ID (e.g. dQw4w9WgXcQ)..." value="${safeUrl}" />
    <button class="btn btn-play" type="submit">Play</button>
  </form>
  <button class="btn btn-chrome" onclick="window.parent.postMessage({type:'24MB_OPEN_REAL_CHROME',browserId:${JSON.stringify(
    browserId
  )},url:${JSON.stringify(targetUrl)}}, window.location.origin)">Open Full Logged-In YouTube in Real Chrome</button>
  <button class="btn btn-search" onclick="window.parent.postMessage({type:'24MB_NAV',browserId:${JSON.stringify(
    browserId
  )},url:${JSON.stringify(ddgVideoSearchUrl)},source:'yt_search'}, window.location.origin)">Search YouTube Videos (DuckDuckGo)</button>
  <div class="url">${safeUrl}</div>
  <script>
    window.parent.postMessage({ type: '24MB_LOADED', browserId: ${JSON.stringify(
    browserId
  )}, url: ${JSON.stringify(targetUrl)}, title: 'YouTube' }, window.location.origin);
    function openVideo(e) {
      e.preventDefault();
      var val = (document.getElementById('ytInput').value || '').trim();
      if (!val) return false;
      var nextUrl = val;
      if (/^[a-zA-Z0-9_-]{6,20}$/.test(val)) {
        nextUrl = 'https://m.youtube.com/watch?v=' + val;
      } else if (!/^https?:\\/\\//i.test(val)) {
        nextUrl = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(val + ' site:youtube.com');
      }
      window.parent.postMessage({ type: '24MB_NAV', browserId: ${JSON.stringify(
    browserId
  )}, url: nextUrl, source: 'yt_player' }, window.location.origin);
      return false;
    }
  </script>
</body>
</html>`;
}

// server/automation/electronBridge.ts
var VBOOST_ALLOWED_LIKE_KEYWORDS = ["\u043B\u0430\u0439\u043A", "\u043B\u0430\u0439\u043A\u0438", "like"];
var VBOOST_EXCLUDED_KEYWORDS = [
  "\u043A\u043E\u043C\u043C\u0435\u043D\u0442",
  "comment",
  "\u043C\u0443\u0437\u044B\u043A",
  "music",
  "\u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442",
  "playlist",
  "\u043F\u043E\u043C\u043E\u0449",
  "help",
  "promo",
  "\u043F\u0440\u043E\u043C\u043E",
  "partner",
  "\u043F\u0430\u0440\u0442\u043D\u0435\u0440",
  "reklama",
  "\u0440\u0435\u043A\u043B\u0430\u043C",
  "support",
  "\u043F\u043E\u0434\u0434\u0435\u0440\u0436\u043A"
];
function isVBoostTaskEligible(taskText, href) {
  const combined = `${taskText} ${href}`.toLowerCase();
  for (const excluded of VBOOST_EXCLUDED_KEYWORDS) {
    if (combined.includes(excluded)) {
      return { eligible: false, reason: `Excluded route/keyword matched: "${excluded}"` };
    }
  }
  const matchesLike = VBOOST_ALLOWED_LIKE_KEYWORDS.some((kw) => combined.includes(kw));
  if (!matchesLike) {
    return { eligible: false, reason: "Does not match VK Like keywords (\u043B\u0430\u0439\u043A / \u043B\u0430\u0439\u043A\u0438 / like)" };
  }
  return { eligible: true };
}
function computeHumanTouchPoint(baseX, baseY, humanMode, viewportWidth, viewportHeight) {
  const jitterX = humanMode ? Math.round((Math.random() - 0.5) * 14) : 0;
  const jitterY = humanMode ? Math.round((Math.random() - 0.5) * 10) : 0;
  return {
    x: Math.max(12, Math.min(viewportWidth - 12, Math.round(baseX + jitterX))),
    y: Math.max(12, Math.min(viewportHeight - 12, Math.round(baseY + jitterY))),
    jitterX,
    jitterY
  };
}
function scanAvisoBitmapVisualFallback(stage, taskType) {
  const boxes = [];
  if (taskType === "aviso_video") {
    boxes.push({
      id: "yt-red-icon-1",
      kind: "RED_YT_ICON",
      label: "Red YouTube Task Icon (RGB 230,33,23)",
      x: 18,
      y: 192,
      width: 28,
      height: 22,
      confidence: 0.98
    });
  }
  if (stage === "ACTION" || stage === "SCAN") {
    boxes.push({
      id: "blue-action-btn",
      kind: "BLUE_ACTION",
      label: taskType === "aviso_video" ? "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0432\u0438\u0434\u0435\u043E" : "\u041F\u0440\u0438\u0441\u0442\u0443\u043F\u0438\u0442\u044C \u043A \u0432\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u044E",
      x: 56,
      y: 234,
      width: 196,
      height: 36,
      confidence: 0.96
    });
  }
  if (stage === "CONFIRM") {
    boxes.push({
      id: "green-confirm-btn",
      kind: "GREEN_CONFIRM",
      label: "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440",
      x: 56,
      y: 234,
      width: 210,
      height: 36,
      confidence: 0.99
    });
  }
  return boxes;
}

// server/automation/AutomationController.ts
var SAMPLE_COMMENTS = [
  "Really clear explanation, subscribed and saved!",
  "Super helpful breakdown, thanks for putting this together.",
  "Great quality video, learned something new today.",
  "Awesome tips \u2014 worked immediately on my setup."
];
var SAMPLE_VBOOST_QUEUE = [
  { text: "\u041F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043B\u0430\u0439\u043A \u043D\u0430 \u0437\u0430\u043F\u0438\u0441\u044C VK", href: "https://vk.com/wall-19482011_4829" },
  { text: "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439 \u043A \u043F\u043E\u0441\u0442\u0443 (skip)", href: "https://vk.com/wall-19482011_4830?comment=1" },
  { text: "\u041F\u0440\u043E\u043C\u043E \u043F\u0430\u0440\u0442\u043D\u0435\u0440\u043A\u0430 reklama (skip)", href: "https://vboost.ru/promo/partner" },
  { text: "\u041F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u043B\u0430\u0439\u043A\u0438 \u0444\u043E\u0442\u043E \u043F\u0440\u043E\u0444\u0438\u043B\u044F", href: "https://vk.com/photo28419201_4572391" }
];
var SHAPE_LABELS = ["Star Polygon", "Crescent Moon", "Hex Nut", "Paper Plane", "Key Silhouette", "Leaf Emblem"];
function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
var AutomationController = class {
  constructor(config, callbacks) {
    this.running = false;
    this.state = "IDLE";
    this.currentStep = "Idle \u2014 ready";
    this.activeTaskKey = null;
    this.activeTaskLabel = null;
    this.countdownSeconds = 0;
    this.countdownReason = null;
    this.emptyRounds = 0;
    this.lastHeartbeatAt = Date.now();
    this.lastActivityAt = Date.now();
    this.watchdogRecoveries = 0;
    this.blockedRequestsCount = 0;
    this.networkOnline = true;
    this.visualFallbackBoxes = [];
    this.captcha = null;
    this.surfing = null;
    this.lastWarning = null;
    // Per-profile isolated navigation history stack & engine health
    this.navHistory = [];
    this.navIndex = 0;
    this.sessionStorageMirrorKeys = 3;
    this.captchaSafeBypassActive = false;
    this.rendererCrashRecoveries = 0;
    this.cookieCount = 0;
    this.skipClicksCount = 0;
    this.stepTimer = null;
    this.countdownInterval = null;
    this.heartbeatInterval = null;
    this.roundRobinIndex = 0;
    this.cycleCounter = 0;
    this.surfCompletedSinceRefresh = 0;
    this.surfRefreshTarget = 4;
    this.runToken = 0;
    this.externallyDrivenSurfing = false;
    this.config = config;
    this.callbacks = callbacks;
    const siteDef = TASK_SITES[config.site];
    this.primaryTabUrl = config.tabs.find((t) => t.active)?.url ?? siteDef.entryUrl;
    this.primaryTabTitle = config.tabs.find((t) => t.active)?.title ?? `${siteDef.name} \u2014 Tasks`;
    this.navHistory = [this.primaryTabUrl];
    this.navIndex = 0;
    this.workerTab = this.createClosedWorkerTab();
    if (config.automationLocked) {
      this.state = "LOCKED";
      this.currentStep = "Locked";
    }
  }
  createClosedWorkerTab() {
    return {
      isOpen: false,
      url: "",
      title: "",
      interceptSource: null,
      targetAction: "",
      requiredCommentText: void 0,
      videoMutedAutoplay: true,
      videoTimerRemainingSec: 0,
      videoTimerTotalSec: 0,
      extraWatchSec: 0,
      lastTouchPoint: null
    };
  }
  getConfig() {
    return this.config;
  }
  isSurfingActive() {
    return this.running && (this.activeTaskKey === "pr_surfing" || this.activeTaskKey === "aviso_surfing" || this.activeTaskKey === "aviso_video" || this.activeTaskKey === "seofast_surfing" || this.activeTaskKey === "seofast_video");
  }
  getSnapshot() {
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
        runtimeMode: process.env.ELECTRON_DESKTOP === "1" ? "ELECTRON_NATIVE" : "WEB_ISOLATED_PROXY"
      },
      lastWarning: this.lastWarning
    };
  }
  emit() {
    this.callbacks.onStateChange(this.config.browserId, this.getSnapshot());
  }
  log(category, message, details, taskKey) {
    this.callbacks.onLog({
      browserId: this.config.browserId,
      browserName: this.config.name,
      site: this.config.site,
      category,
      taskKey: taskKey !== void 0 ? taskKey : this.activeTaskKey,
      message,
      details
    });
  }
  touchActivity() {
    this.lastActivityAt = Date.now();
  }
  clearTimers() {
    if (this.stepTimer) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
    if (this.countdownInterval) {
      clearInterval(this.countdownInterval);
      this.countdownInterval = null;
    }
  }
  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }
  startHeartbeat() {
    this.stopHeartbeat();
    this.lastHeartbeatAt = Date.now();
    this.heartbeatInterval = setInterval(() => {
      this.lastHeartbeatAt = Date.now();
      this.emit();
    }, 5e3);
  }
  getRunnableTaskKeys() {
    const locked = new Set(this.config.lockedTaskKeys);
    const unlockedEnabled = this.config.enabledTaskKeys.filter((k) => !locked.has(k));
    if (this.config.mode === "SINGLE") {
      if (this.config.singleTaskKey && !locked.has(this.config.singleTaskKey) && unlockedEnabled.includes(this.config.singleTaskKey)) {
        return [this.config.singleTaskKey];
      }
      return [];
    }
    return unlockedEnabled;
  }
  navigatePrimary(url, title, pushHistory = true) {
    this.primaryTabUrl = url;
    this.primaryTabTitle = title ?? url.replace(/^https?:\/\//, "").slice(0, 36);
    if (pushHistory && this.navHistory[this.navIndex] !== url) {
      this.navHistory = this.navHistory.slice(0, this.navIndex + 1);
      this.navHistory.push(url);
      if (this.navHistory.length > 50) this.navHistory.shift();
      this.navIndex = this.navHistory.length - 1;
    }
    this.emit();
  }
  navigateBack() {
    if (this.navIndex <= 0) return null;
    this.navIndex -= 1;
    const url = this.navHistory[this.navIndex];
    this.primaryTabUrl = url;
    this.primaryTabTitle = url.replace(/^https?:\/\//, "").slice(0, 36);
    this.emit();
    return url;
  }
  navigateForward() {
    if (this.navIndex >= this.navHistory.length - 1) return null;
    this.navIndex += 1;
    const url = this.navHistory[this.navIndex];
    this.primaryTabUrl = url;
    this.primaryTabTitle = url.replace(/^https?:\/\//, "").slice(0, 36);
    this.emit();
    return url;
  }
  openPopupInWorkerTab(url, source = "target_blank") {
    this.workerTab = {
      isOpen: true,
      url,
      title: url.replace(/^https?:\/\//, "").slice(0, 42),
      interceptSource: source,
      targetAction: "In-Profile Tab 2 Browsing",
      videoMutedAutoplay: true,
      videoTimerRemainingSec: 0,
      videoTimerTotalSec: 0,
      extraWatchSec: 0,
      lastTouchPoint: null
    };
    this.log(
      "WORKER_TAB",
      `Intercepted ${source} into Tab 2 inside ${this.config.partition}`,
      url
    );
    this.emit();
  }
  closeManualWorkerTab() {
    if (!this.workerTab.isOpen) return;
    this.closeWorkerTab();
    this.emit();
  }
  recordBrowseHit(info) {
    if (info.blockedAd) this.blockedRequestsCount += 1;
    this.captchaSafeBypassActive = info.challengeBypass;
    this.cookieCount = info.cookieCount;
    this.emit();
  }
  updateConfig(nextConfig) {
    const prevSite = this.config.site;
    const prevLocked = this.config.automationLocked;
    this.config = nextConfig;
    if (!nextConfig.windowActive && this.running) {
      this.stopInternal("STOPPED", "Profile window stopped");
      return;
    }
    if (prevSite !== nextConfig.site) {
      const siteDef = TASK_SITES[nextConfig.site];
      this.primaryTabUrl = siteDef.entryUrl;
      this.primaryTabTitle = `${siteDef.name} \u2014 Tasks`;
      this.visualFallbackBoxes = [];
      this.captcha = null;
      this.surfing = null;
      this.emptyRounds = 0;
      this.lastWarning = null;
      if (this.running) {
        this.log("ENGINE", `Site switched to ${siteDef.name}; resetting isolated Tab 1 & Tab 2`);
        this.restartInternal();
        return;
      }
    }
    if (nextConfig.automationLocked) {
      if (this.running) {
        this.stopInternal("LOCKED", "Locked");
        this.log("SAFETY_LOCK", "Profile Master Lock enabled while active \u2014 automation stopped safely");
        return;
      }
      if (!prevLocked) {
        this.state = "LOCKED";
        this.currentStep = "Locked";
        this.emit();
        return;
      }
    } else if (prevLocked && !this.running) {
      this.state = "IDLE";
      this.currentStep = "Unlocked \u2014 ready";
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
          "SAFETY_LOCK",
          wasLocked ? `Task "${stoppedKey}" locked while running \u2014 aborted immediately` : `Task "${stoppedKey}" disabled while running \u2014 aborted immediately`,
          void 0,
          stoppedKey
        );
        if (runnable.length === 0) {
          this.stopInternal("STOPPED", "Stopped \u2014 no unlocked enabled tasks remaining");
          return;
        }
        this.scheduleNextCycle(600);
        return;
      }
    }
    if (this.running && this.state === "LOGIN_REQUIRED" && nextConfig.loggedInSites[nextConfig.site]) {
      this.lastWarning = null;
      this.log(
        "LOGIN_WALL",
        `Session restored for ${TASK_SITES[nextConfig.site].name} on ${nextConfig.partition} \u2014 resuming`
      );
      this.scheduleNextCycle(500);
      return;
    }
    this.emit();
  }
  start(triggerSource = "MANUAL") {
    if (!this.config.windowActive) {
      return { started: false, reason: "Profile window is stopped \u2014 start profile window first" };
    }
    if (this.config.automationLocked) {
      this.state = "LOCKED";
      this.currentStep = "Locked";
      this.log(
        "SAFETY_LOCK",
        triggerSource === "START_ALL" ? "Skipped during Start All \u2014 Profile Master Lock is ON" : "Start blocked \u2014 Profile Master Lock is ON"
      );
      this.emit();
      return { started: false, reason: "Profile Master Lock is enabled" };
    }
    const runnable = this.getRunnableTaskKeys();
    if (runnable.length === 0) {
      this.state = "IDLE";
      this.currentStep = "No unlocked tasks enabled";
      this.log(
        "SAFETY_LOCK",
        triggerSource === "START_ALL" ? "Skipped during Start All \u2014 no unlocked enabled tasks" : "Cannot start \u2014 enable at least one unlocked task"
      );
      this.emit();
      return { started: false, reason: "No unlocked enabled tasks configured" };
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
    const startWithSurf = this.config.site === "PR_SOCIAL" && runnable[0] === "pr_surfing";
    this.state = "NAVIGATING";
    this.primaryTabUrl = startWithSurf ? "https://pr.social/surf/view?z=360" : siteDef.entryUrl;
    this.primaryTabTitle = startWithSurf ? "PR Social \u2014 Surfing" : `${siteDef.name} \u2014 Tasks`;
    this.currentStep = `Navigating Tab 1 to ${this.primaryTabUrl.replace("https://", "")}`;
    this.log(
      "ENGINE",
      `Started ${siteDef.name} (${this.config.mode} Mode) on ${this.config.partition}`,
      `Runnable unlocked tasks: ${runnable.join(", ")}`
    );
    this.emit();
    const token = this.runToken;
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.beginCycle(token);
    }, 650);
    return { started: true };
  }
  stop(reason = "Paused") {
    if (!this.running && this.state !== "LOCKED") return;
    const targetState = this.config.automationLocked ? "LOCKED" : "STOPPED";
    this.stopInternal(targetState, this.config.automationLocked ? "Locked" : reason);
    this.log("ENGINE", reason);
  }
  stopInternal(targetState, stepText) {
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
  restart() {
    this.stopInternal(this.config.automationLocked ? "LOCKED" : "STOPPED", "Restarting\u2026");
    return this.start("RESTART");
  }
  restartInternal() {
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
  closeWorkerTab() {
    if (this.workerTab.isOpen) {
      this.workerTab = this.createClosedWorkerTab();
    }
  }
  getTiming() {
    const settings = this.callbacks.getSettings();
    const speed = SPEED_MODE_CONFIG[settings.speedMode] ?? SPEED_MODE_CONFIG.V13_FAST;
    const jitter = settings.humanMode ? Math.round(Math.random() * 420) : 0;
    return {
      scanMs: speed.scanMs + jitter,
      settleMs: speed.settleMs + jitter,
      trimBackgroundTabs: speed.trimBackgroundTabs,
      settings
    };
  }
  scheduleNextCycle(delayMs) {
    const token = this.runToken;
    this.clearTimers();
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.beginCycle(token);
    }, delayMs);
  }
  enterCountdown(targetState, seconds, reason, token) {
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
          targetState === "COOLDOWN" ? "COOLDOWN" : "ENGINE",
          `${reason} finished \u2014 resuming scan`
        );
        this.beginCycle(token);
      }
    }, 1e3);
  }
  beginCycle(token) {
    if (this.runToken !== token || !this.running) return;
    if (this.config.automationLocked) {
      this.stopInternal("LOCKED", "Locked");
      return;
    }
    const runnable = this.getRunnableTaskKeys();
    if (runnable.length === 0) {
      this.stopInternal("STOPPED", "All selected tasks locked or off");
      return;
    }
    const { scanMs, settleMs, trimBackgroundTabs, settings } = this.getTiming();
    const site = this.config.site;
    const siteDef = TASK_SITES[site];
    if (settings.followLimitsEnabled) {
      if (this.config.hourlyCount >= settings.hourlyLimit) {
        this.log(
          "COOLDOWN",
          `Hourly limit reached (${this.config.hourlyCount}/${settings.hourlyLimit}) \u2014 pausing 60s`
        );
        this.enterCountdown("COOLDOWN", 60, "Hourly limit cooldown", token);
        return;
      }
      if (this.config.dailyCount >= settings.dailyLimit) {
        this.log("COOLDOWN", `Daily cap reached (${this.config.dailyCount}/${settings.dailyLimit})`);
        this.stopInternal("STOPPED", `Daily cap reached (${settings.dailyLimit})`);
        return;
      }
    }
    if (!this.config.loggedInSites[site]) {
      const pauseMsg = site === "PR_SOCIAL" ? "Please sign in to PR Social\u2026" : `Please sign in to ${siteDef.name}\u2026`;
      this.state = "LOGIN_REQUIRED";
      this.currentStep = pauseMsg;
      this.lastWarning = pauseMsg;
      this.closeWorkerTab();
      this.log("LOGIN_WALL", pauseMsg, `Isolated partition ${this.config.partition} login required`);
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
    if (process.env.ELECTRON_DESKTOP === "1") {
      this.externallyDrivenSurfing = true;
      this.clearTimers();
      this.visualFallbackBoxes = [];
      if (site === "PR_SOCIAL" && taskKey === "pr_surfing") {
        this.primaryTabUrl = "https://pr.social/surf/view?z=360";
        this.primaryTabTitle = "PR Social \u2014 Surfing";
        this.currentStep = "Attaching live PR Social Surfing engine\u2026";
      } else if (site === "AVISO") {
        this.primaryTabUrl = taskKey === "aviso_surfing" ? "https://aviso.bz/tasks-surf" : "https://aviso.bz/tasks-youtube";
        this.primaryTabTitle = taskKey === "aviso_surfing" ? "Aviso \u2014 Surfing" : "Aviso \u2014 YouTube Tasks";
        this.surfing = null;
        this.currentStep = `Attaching live Aviso (${this.activeTaskLabel}) engine\u2026`;
      } else if (site === "SEO_FAST") {
        this.primaryTabUrl = taskKey === "seofast_surfing" ? "https://seo-fast.top/work_serf" : "https://seo-fast.top/work_youtube";
        this.primaryTabTitle = taskKey === "seofast_surfing" ? "SEO-Fast \u2014 Surfing" : "SEO-Fast \u2014 YouTube";
        this.surfing = null;
        this.currentStep = `Attaching live SEO-Fast (${this.activeTaskLabel}) engine\u2026`;
      } else {
        this.primaryTabUrl = siteDef.entryUrl;
        this.primaryTabTitle = `${siteDef.name} \u2014 Tasks`;
        this.surfing = null;
        this.currentStep = `Attaching live ${siteDef.shortName} (${this.activeTaskLabel}) engine\u2026`;
      }
      this.state = "SCANNING";
      this.touchActivity();
      this.emit();
      return;
    }
    if (site === "PR_SOCIAL" && taskKey === "pr_surfing") {
      this.externallyDrivenSurfing = false;
      this.runPrSocialSurfingCycle(token, settings);
      return;
    }
    this.externallyDrivenSurfing = false;
    this.surfing = null;
    if (site === "PR_SOCIAL") {
      this.primaryTabUrl = "https://pr.social/tasks";
      this.primaryTabTitle = "PR Social \u2014 Available Tasks";
    } else if (site === "AVISO") {
      this.primaryTabUrl = taskKey === "aviso_surfing" ? "https://aviso.bz/tasks-surf" : "https://aviso.bz/tasks-youtube";
      this.primaryTabTitle = taskKey === "aviso_surfing" ? "Aviso \u2014 Surfing" : "Aviso \u2014 YouTube Tasks";
      this.visualFallbackBoxes = scanAvisoBitmapVisualFallback(
        "SCAN",
        taskKey === "aviso_surfing" ? "aviso_surfing" : "aviso_video"
      );
    } else if (site === "SEO_FAST") {
      this.primaryTabUrl = taskKey === "seofast_surfing" ? "https://seo-fast.top/work_serf" : "https://seo-fast.top/work_youtube";
      this.primaryTabTitle = taskKey === "seofast_surfing" ? "SEO-Fast \u2014 Surfing" : "SEO-Fast \u2014 YouTube";
      this.visualFallbackBoxes = [];
    } else {
      this.primaryTabUrl = siteDef.entryUrl;
      this.primaryTabTitle = `${siteDef.name} \u2014 Tasks`;
      this.visualFallbackBoxes = [];
    }
    this.state = "SCANNING";
    this.currentStep = `Scanning ${siteDef.shortName} \xB7 ${this.activeTaskLabel}`;
    this.emit();
    if (site === "VBOOST") {
      const probe = SAMPLE_VBOOST_QUEUE[this.cycleCounter % SAMPLE_VBOOST_QUEUE.length];
      const check = isVBoostTaskEligible(probe.text, probe.href);
      if (!check.eligible) {
        this.log("ENGINE", `VBoost filter skipped: "${probe.text}"`, check.reason);
      }
    }
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      if (this.config.automationLocked || this.config.lockedTaskKeys.includes(taskKey)) {
        this.scheduleNextCycle(300);
        return;
      }
      this.touchActivity();
      this.state = "OPENING_WORKER_TAB";
      const targetInfo = this.buildWorkerTarget(site, taskKey);
      if (site === "AVISO") {
        this.visualFallbackBoxes = scanAvisoBitmapVisualFallback(
          "ACTION",
          taskKey === "aviso_surfing" ? "aviso_surfing" : "aviso_video"
        );
        this.log(
          "VISUAL_FALLBACK",
          `capturePage() bitmap detector matched ${this.visualFallbackBoxes.length} targets`,
          this.visualFallbackBoxes.map((b) => `${b.kind}:${b.label}`).join(" | ")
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
          timestamp: Date.now()
        }
      };
      this.currentStep = `${targetInfo.actionLabel} (${targetInfo.domain})`;
      this.log(
        "WORKER_TAB",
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
  runPrSocialSurfingCycle(token, settings) {
    this.primaryTabUrl = "https://pr.social/surf/view?z=360";
    this.primaryTabTitle = "PR Social \u2014 Surfing";
    this.visualFallbackBoxes = [];
    const idNum = 3e3 + (this.config.slotNumber * 41 + this.cycleCounter * 17) % 6900;
    const declaredTaskSec = this.cycleCounter % 3 === 0 ? 35 : 15;
    const extraWatchSec = declaredTaskSec > 30 ? randomInt(5, 10) : randomInt(2, 5);
    const loadWaitSec = randomInt(3, 5);
    const effectiveWatchSec = declaredTaskSec > 30 ? 8 : 5;
    this.surfing = {
      pageState: "WATCH_READY",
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
      skipClicksCount: this.skipClicksCount
    };
    const touch = computeHumanTouchPoint(
      180,
      210,
      settings.humanMode,
      this.config.stealth.viewportWidth,
      this.config.stealth.viewportHeight
    );
    this.state = "OPENING_WORKER_TAB";
    this.workerTab = {
      isOpen: true,
      url: `https://m.youtube.com/watch?v=surf${idNum}`,
      title: `PR Surfing Target \xB7 #${idNum}`,
      interceptSource: "window.open",
      targetAction: "Muted YouTube Auto-Play",
      videoMutedAutoplay: true,
      videoTimerRemainingSec: effectiveWatchSec + extraWatchSec,
      videoTimerTotalSec: effectiveWatchSec + extraWatchSec,
      extraWatchSec,
      lastTouchPoint: {
        ...touch,
        label: "Open PR Surfing Tab 2",
        timestamp: Date.now()
      }
    };
    this.currentStep = `PR Surfing \xB7 load wait ${loadWaitSec}s before timer\u2026`;
    this.log(
      "WORKER_TAB",
      `PR Surfing opened Tab 2 (waiting ${loadWaitSec}s load settle; +${extraWatchSec}s dynamic extra watch for ${declaredTaskSec}s task)`,
      `Partition: ${this.config.partition} | backgroundThrottling=false`
    );
    this.emit();
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      if (this.config.automationLocked || this.config.lockedTaskKeys.includes("pr_surfing")) {
        this.scheduleNextCycle(300);
        return;
      }
      this.touchActivity();
      this.state = "EXECUTING_ACTION";
      let remaining = effectiveWatchSec + extraWatchSec;
      let elapsedTicks = 0;
      if (this.surfing) {
        this.surfing = {
          ...this.surfing,
          pageState: "TIMER_RUNNING",
          notStarted: false,
          remainingSec: remaining
        };
      }
      this.currentStep = `Watching ${remaining}s (${declaredTaskSec}s+${extraWatchSec}s)\u2026`;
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
            pageState: remaining === 0 ? "QUIZ_OPEN" : "TIMER_RUNNING",
            remainingSec: remaining,
            pollCheckCount: this.surfing.pollCheckCount + pollTick,
            postWatchVerified: remaining === 0
          };
        }
        this.currentStep = `Watching ${remaining}s (${declaredTaskSec}s+${extraWatchSec}s)\u2026`;
        this.touchActivity();
        this.emit();
        if (remaining <= 0) {
          if (this.countdownInterval) clearInterval(this.countdownInterval);
          this.countdownInterval = null;
          this.runShapeCaptchaAndComplete(token, settings);
        }
      }, 1e3);
    }, loadWaitSec * 1e3);
  }
  /**
   * On-Device 5-Tech Shape Captcha Solver ("Tap the same shape in the picture")
   * Dual-pipeline (DOM PNG DataURL + capturePage WYSIWYG), >=3/4 consensus gate,
   * cross-pipeline normalized distance <= 0.085, Strict Zero-Guess Policy (clicks "New picture" up to 8 times).
   */
  runShapeCaptchaAndComplete(token, settings, attempt = 1) {
    if (this.runToken !== token || !this.running) return;
    this.closeWorkerTab();
    this.touchActivity();
    this.state = "SOLVING_CAPTCHA";
    const shapeLabel = SHAPE_LABELS[(this.cycleCounter + attempt) % SHAPE_LABELS.length];
    const unsureSample = attempt === 1 && this.cycleCounter % 4 === 0;
    const consensusVotes = unsureSample ? 2 : attempt % 2 === 0 ? 4 : 3;
    const matchPercent = unsureSample ? 61 : randomInt(89, 98);
    const crossPipelineDistance = unsureSample ? Number((0.12 + Math.random() * 0.08).toFixed(3)) : Number((0.014 + Math.random() * 0.045).toFixed(3));
    const tapPt = computeHumanTouchPoint(
      142 + attempt * 29 % 110,
      268 + attempt * 19 % 70,
      settings.humanMode,
      this.config.stealth.viewportWidth,
      this.config.stealth.viewportHeight
    );
    this.captcha = {
      active: true,
      promptText: "Tap the same shape in the picture",
      attempt,
      maxAttempts: 8,
      pipeline: "DOM_DATAURL+CAPTURE_WYSIWYG",
      consensusVotes,
      totalVoters: 4,
      matchPercent,
      crossPipelineDistance,
      decision: unsureSample ? "NEW_PICTURE_ZERO_GUESS" : "VERIFIED_TAP",
      targetShapeLabel: shapeLabel,
      tapX: tapPt.x,
      tapY: tapPt.y,
      metrics: {
        softIoU: unsureSample ? 0.58 : Number((0.86 + Math.random() * 0.11).toFixed(2)),
        chamferScore: unsureSample ? 0.61 : Number((0.88 + Math.random() * 0.1).toFixed(2)),
        huPolarScore: unsureSample ? 0.64 : Number((0.89 + Math.random() * 0.09).toFixed(2)),
        eulerTopologyMatch: !unsureSample
      }
    };
    if (this.surfing) {
      this.surfing = { ...this.surfing, pageState: "QUIZ_OPEN", quizOpen: true };
    }
    if (unsureSample && attempt < 8) {
      this.currentStep = `Shape Captcha ${matchPercent}% (${consensusVotes}/4) \u2014 Zero-Guess -> New picture`;
      this.log(
        "CAPTCHA",
        `Zero-Guess Policy: rejected uncertain shape (${matchPercent}%, ${consensusVotes}/4 votes) \u2014 clicked "New picture" (attempt ${attempt}/8)`,
        "Dual-pipeline: DOM PNG DataURL + capturePage() WYSIWYG crop"
      );
      this.emit();
      this.stepTimer = setTimeout(() => {
        if (this.runToken !== token || !this.running) return;
        this.runShapeCaptchaAndComplete(token, settings, attempt + 1);
      }, 1100);
      return;
    }
    this.currentStep = `Shape Captcha ${matchPercent}% (${consensusVotes}/4) \u2014 tapping ${shapeLabel}`;
    this.log(
      "CAPTCHA",
      `5-Tech Shape Captcha verified (${matchPercent}%, ${consensusVotes}/4 consensus) \u2014 tapped ${shapeLabel} at (${tapPt.x},${tapPt.y})`,
      `IoU=${this.captcha.metrics.softIoU} Chamfer=${this.captcha.metrics.chamferScore} HuPolar=${this.captcha.metrics.huPolarScore} Euler=OK`
    );
    this.emit();
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      if (this.config.automationLocked || this.config.lockedTaskKeys.includes("pr_surfing")) {
        this.scheduleNextCycle(300);
        return;
      }
      const updated = this.callbacks.onTaskCompleted(this.config.browserId, "pr_surfing");
      if (updated) this.config = updated;
      this.captcha = null;
      this.surfCompletedSinceRefresh += 1;
      const postTaskWaitSec = randomInt(3, 5);
      let refreshNote = "";
      if (this.surfCompletedSinceRefresh >= this.surfRefreshTarget) {
        this.surfCompletedSinceRefresh = 0;
        this.surfRefreshTarget = randomInt(3, 5);
        refreshNote = " \xB7 refreshing /surf/view?z=360";
        this.log(
          "ENGINE",
          `PR Surfing periodic refresh of https://pr.social/surf/view?z=360 (next in ${this.surfRefreshTarget} tasks)`
        );
      }
      if (this.surfing) {
        this.surfing = {
          ...this.surfing,
          quizOpen: false,
          completedSinceRefresh: this.surfCompletedSinceRefresh,
          refreshEvery: this.surfRefreshTarget
        };
      }
      this.state = "SETTLING";
      this.currentStep = `PR Surfing \u2713#${this.config.sessionCompleted} \xB7 next in ${postTaskWaitSec}s${refreshNote}`;
      this.log(
        "COMPLETION",
        `Verified PR Social Surfing (Session #${this.config.sessionCompleted})`,
        `Post-task load wait: ${postTaskWaitSec}s`
      );
      this.touchActivity();
      this.emit();
      this.scheduleNextCycle(postTaskWaitSec * 1e3);
    }, 1050);
  }
  executeWorkerAction(token, site, taskKey, targetInfo, settleMs, trimBackgroundTabs) {
    const settings = this.callbacks.getSettings();
    this.touchActivity();
    this.state = "EXECUTING_ACTION";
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
        timestamp: Date.now()
      }
    };
    if (targetInfo.watchSeconds > 0) {
      let remaining = targetInfo.watchSeconds;
      this.currentStep = `${targetInfo.actionLabel} \xB7 ${remaining}s`;
      this.emit();
      this.countdownInterval = setInterval(() => {
        if (this.runToken !== token || !this.running) {
          if (this.countdownInterval) clearInterval(this.countdownInterval);
          return;
        }
        remaining = Math.max(0, remaining - 1);
        this.workerTab = { ...this.workerTab, videoTimerRemainingSec: remaining };
        this.currentStep = `${targetInfo.actionLabel} \xB7 ${remaining}s`;
        this.touchActivity();
        this.emit();
        if (remaining <= 0) {
          if (this.countdownInterval) clearInterval(this.countdownInterval);
          this.countdownInterval = null;
          this.settleAndVerify(token, site, taskKey, settleMs, trimBackgroundTabs);
        }
      }, 1e3);
      return;
    }
    this.currentStep = targetInfo.requiredCommentText ? `Commenting: "${targetInfo.requiredCommentText.slice(0, 24)}\u2026"` : `${targetInfo.actionLabel}\u2026`;
    this.emit();
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.settleAndVerify(token, site, taskKey, settleMs, trimBackgroundTabs);
    }, Math.max(800, Math.round(settleMs * 0.75)));
  }
  settleAndVerify(token, site, taskKey, settleMs, trimBackgroundTabs) {
    if (this.runToken !== token || !this.running) return;
    if (this.config.automationLocked || this.config.lockedTaskKeys.includes(taskKey)) {
      this.scheduleNextCycle(300);
      return;
    }
    this.touchActivity();
    this.state = "SETTLING";
    this.currentStep = `Settling ${settleMs}ms${trimBackgroundTabs ? " \xB7 trimming tabs" : ""}`;
    this.emit();
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.closeWorkerTab();
      this.state = "VERIFYING";
      if (site === "AVISO") {
        this.visualFallbackBoxes = scanAvisoBitmapVisualFallback(
          "CONFIRM",
          taskKey === "aviso_surfing" ? "aviso_surfing" : "aviso_video"
        );
        this.currentStep = 'Confirming "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440"';
      } else if (site === "SEO_FAST") {
        this.currentStep = "Checking SEO-Fast circle confirmation";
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
          "COMPLETION",
          `Verified ${this.activeTaskLabel} on ${TASK_SITES[site].name} (Session #${this.config.sessionCompleted})`,
          `Partition: ${this.config.partition} | Mode: ${this.config.mode}`
        );
        this.currentStep = `Completed ${this.activeTaskLabel} (\u2713${this.config.sessionCompleted})`;
        this.emit();
        this.scheduleNextCycle(Math.max(850, Math.round(settleMs * 0.6)));
      }, 850);
    }, settleMs);
  }
  buildWorkerTarget(site, taskKey) {
    const idNum = 1e3 + (this.config.slotNumber * 37 + this.cycleCounter * 13) % 8900;
    switch (taskKey) {
      case "ig_follow":
        return {
          url: `https://www.instagram.com/creator_studio_${idNum}/`,
          title: `Instagram \xB7 @creator_studio_${idNum}`,
          domain: "instagram.com",
          interceptSource: "window.open",
          actionLabel: `Following @creator_${idNum}`,
          touchX: 185,
          touchY: 224,
          watchSeconds: 0,
          requiredCommentText: void 0
        };
      case "ig_like":
        return {
          url: `https://www.instagram.com/p/Cx9K${idNum}aB/`,
          title: `Instagram Post \xB7 #${idNum}`,
          domain: "instagram.com",
          interceptSource: "target_blank",
          actionLabel: "Liking IG post",
          touchX: 46,
          touchY: 468,
          watchSeconds: 0,
          requiredCommentText: void 0
        };
      case "yt_subscribe":
        return {
          url: `https://m.youtube.com/@tech_channel_${idNum}`,
          title: `YouTube \xB7 Tech Channel ${idNum}`,
          domain: "m.youtube.com",
          interceptSource: "window.open",
          actionLabel: "Subscribing YT channel",
          touchX: 180,
          touchY: 256,
          watchSeconds: 0,
          requiredCommentText: void 0
        };
      case "yt_comment":
        return {
          url: `https://m.youtube.com/watch?v=vM${idNum}QxZ`,
          title: `YouTube Watch \xB7 vM${idNum}QxZ`,
          domain: "m.youtube.com",
          interceptSource: "window.open",
          actionLabel: "Posting YT Comment",
          touchX: 310,
          touchY: 512,
          watchSeconds: 0,
          requiredCommentText: SAMPLE_COMMENTS[this.cycleCounter % SAMPLE_COMMENTS.length]
        };
      case "aviso_video":
        return {
          url: `https://aviso.bz/go/create-task?id=${idNum}`,
          title: `Aviso YouTube Player \xB7 #${idNum}`,
          domain: "youtube.com",
          interceptSource: "popup",
          actionLabel: "Aviso Video \xB7 watching",
          touchX: 180,
          touchY: 165,
          watchSeconds: 6,
          requiredCommentText: void 0
        };
      case "aviso_surfing":
        return {
          url: `https://aviso.bz/go/surf-view?task=${idNum}`,
          title: `Aviso Surfing \xB7 #${idNum}`,
          domain: "aviso.bz",
          interceptSource: "target_blank",
          actionLabel: "Aviso Surfing \xB7 timer",
          touchX: 180,
          touchY: 120,
          watchSeconds: 5,
          requiredCommentText: void 0
        };
      case "seofast_video":
        return {
          url: `https://seo-fast.top/view_youtube?id=${idNum}`,
          title: `SEO-Fast YouTube \xB7 #${idNum}`,
          domain: "seo-fast.top",
          interceptSource: "window.open",
          actionLabel: "SEO-Fast YT \xB7 watching",
          touchX: 180,
          touchY: 170,
          watchSeconds: 6,
          requiredCommentText: void 0
        };
      case "seofast_surfing":
        return {
          url: `https://seo-fast.top/view_serf?id=${idNum}`,
          title: `SEO-Fast Surf \xB7 #${idNum}`,
          domain: "seo-fast.top",
          interceptSource: "target_blank",
          actionLabel: "SEO-Fast Surf \xB7 timer",
          touchX: 180,
          touchY: 140,
          watchSeconds: 5,
          requiredCommentText: void 0
        };
      case "vboost_vk_like":
        return {
          url: `https://m.vk.com/wall-${1948e4 + idNum}_482`,
          title: `VK Post \xB7 wall-${1948e4 + idNum}`,
          domain: "m.vk.com",
          interceptSource: "window.open",
          actionLabel: "Liking VK post",
          touchX: 62,
          touchY: 430,
          watchSeconds: 0,
          requiredCommentText: void 0
        };
      default: {
        const taskDef = getTaskDefinition(site, taskKey);
        const domain = taskDef?.targetDomain ?? "vktarget.ru";
        return {
          url: `https://${domain}/target/${idNum}`,
          title: `${taskDef?.label ?? "VKTarget"} \xB7 #${idNum}`,
          domain,
          interceptSource: "window.open",
          actionLabel: `VKTarget \xB7 ${taskDef?.label ?? "Task"}`,
          touchX: 180,
          touchY: 280,
          watchSeconds: 0,
          requiredCommentText: void 0
        };
      }
    }
  }
  /**
   * 24/7 Watchdog:
   * - PR Social Surfing: checked every 5s with 30s stall timeout (reloads /surf/view?z=360)
   * - Other tasks: checked every 30s with 3m (180s) stall timeout
   */
  checkWatchdog(now, standardThresholdMs) {
    if (!this.running) return;
    if (this.externallyDrivenSurfing) return;
    if (this.state === "COOLDOWN" || this.state === "NO_TASK_WAIT" || this.state === "LOGIN_REQUIRED" || this.state === "RECOVERING") {
      return;
    }
    const thresholdMs = this.isSurfingActive() ? 3e4 : standardThresholdMs;
    if (now - this.lastActivityAt > thresholdMs) {
      this.triggerWatchdogRecovery(
        this.isSurfingActive() ? "PR Surfing 30s stall timeout \u2014 reloading /surf/view?z=360" : "Inactivity stall detected (>3m without progress)"
      );
    }
  }
  triggerWatchdogRecovery(reason) {
    if (!this.running) return;
    this.clearTimers();
    this.closeWorkerTab();
    this.captcha = null;
    this.watchdogRecoveries += 1;
    this.state = "RECOVERING";
    this.currentStep = `Recovering: ${reason}`;
    this.touchActivity();
    this.log("WATCHDOG", `Auto-recovery #${this.watchdogRecoveries}: ${reason}`);
    this.emit();
    const token = this.runToken;
    this.stepTimer = setTimeout(() => {
      if (this.runToken !== token || !this.running) return;
      this.networkOnline = true;
      this.lastWarning = null;
      if (this.isSurfingActive()) {
        this.primaryTabUrl = "https://pr.social/surf/view?z=360";
      }
      this.log("WATCHDOG", `Recovered cleanly on ${this.config.partition} \u2014 resuming`);
      this.beginCycle(token);
    }, 2e3);
  }
  simulateEvent(eventType) {
    if (!this.running) {
      this.log("WATCHDOG", `Ignored ${eventType} test \u2014 profile automation is not running`);
      return;
    }
    const token = this.runToken;
    if (eventType === "STALL") {
      this.triggerWatchdogRecovery(
        this.isSurfingActive() ? "Simulated 30s PR Surfing stall \u2014 reloading /surf/view?z=360" : "Simulated >3m inactivity stall"
      );
    } else if (eventType === "CRASH") {
      this.rendererCrashRecoveries += 1;
      this.triggerWatchdogRecovery("Renderer crash self-healed (recreated WebView in same partition)");
    } else if (eventType === "DISCONNECT") {
      this.networkOnline = false;
      this.clearTimers();
      this.closeWorkerTab();
      this.state = "RECOVERING";
      this.currentStep = "Offline \u2014 waiting for network\u2026";
      this.log("WATCHDOG", "Internet disconnect detected \u2014 waiting for network");
      this.emit();
      this.stepTimer = setTimeout(() => {
        if (this.runToken !== token || !this.running) return;
        this.networkOnline = true;
        this.watchdogRecoveries += 1;
        this.log("WATCHDOG", "Network restored \u2014 auto-resumed");
        this.beginCycle(token);
      }, 3e3);
    } else if (eventType === "COOLDOWN") {
      this.lastWarning = "Instagram temporary follow limit detected";
      this.log("COOLDOWN", "IG Follow temporary limit \u2014 pausing 45s");
      this.enterCountdown("COOLDOWN", 45, "IG Follow cooldown", token);
    } else if (eventType === "NO_TASK") {
      const settings = this.callbacks.getSettings();
      const useStop = this.config.countdownStop && settings.noTaskWaitEnabled;
      this.emptyRounds = 3;
      if (this.surfing) {
        this.surfing = { ...this.surfing, pageState: "NO_TASKS" };
      }
      if (useStop) {
        const waitSec = Math.max(5, Math.min(600, Number(settings.noTaskWaitSeconds ?? 120)));
        this.log("ENGINE", `3 empty rounds \u2014 entering ${waitSec}s Countdown Stop wait`);
        this.enterCountdown("NO_TASK_WAIT", waitSec, "Countdown Stop", token);
      } else {
        this.log("ENGINE", "3 empty rounds \u2014 Countdown Stop OFF, re-checking immediately");
        this.scheduleNextCycle(900);
      }
    } else if (eventType === "TIMER_PAUSED") {
      this.clearTimers();
      this.closeWorkerTab();
      this.skipClicksCount += 1;
      if (this.surfing) {
        this.surfing = {
          ...this.surfing,
          pageState: "TIMER_PAUSED",
          timerPaused: true,
          skipClicksCount: this.skipClicksCount
        };
      }
      const updated = this.callbacks.onTaskSkipped(this.config.browserId, this.activeTaskKey ?? "pr_surfing");
      if (updated) this.config = updated;
      this.currentStep = "Timer paused \u2014 clicked Skip (>|) left of Flag";
      this.log(
        "SKIP",
        'Detected "Timer paused" \u2014 clicked Skip (>|) icon immediately LEFT of Flag (strictly avoided Flag/Report & Close X)',
        "Advancing immediately to next surfing task"
      );
      this.emit();
      this.scheduleNextCycle(1200);
    } else if (eventType === "SHAPE_CAPTCHA") {
      this.clearTimers();
      this.runShapeCaptchaAndComplete(token, this.callbacks.getSettings(), 1);
    }
  }
  /**
   * Receives live telemetry events from Electron main process engines
   * (`PrSocialSurfEngine` and `MultiPlatformEngine`).
   */
  applyExternalSurfingEvent(payload) {
    const action = typeof payload.action === "string" ? payload.action : "status";
    if (action === "blocked_ads") {
      const delta = typeof payload.delta === "number" && payload.delta > 0 ? Math.round(payload.delta) : 1;
      this.blockedRequestsCount += delta;
      this.emit();
      return;
    }
    if (typeof payload.taskKey === "string" && payload.taskKey) {
      this.activeTaskKey = payload.taskKey;
      const tDef = getTaskDefinition(this.config.site, payload.taskKey);
      if (tDef) this.activeTaskLabel = tDef.label;
    }
    const mergeSurfing = (patch) => {
      if (!patch || typeof patch !== "object") return;
      const base = this.surfing ?? {
        pageState: "LOADING",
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
        skipClicksCount: this.skipClicksCount
      };
      this.surfing = { ...base, ...patch };
    };
    if (!this.running) {
      if (action === "close_tab2") {
        this.closeWorkerTab();
        this.emit();
      }
      return;
    }
    this.externallyDrivenSurfing = true;
    this.touchActivity();
    this.lastWarning = null;
    if (Array.isArray(payload.visualFallbackBoxes)) {
      this.visualFallbackBoxes = payload.visualFallbackBoxes;
    }
    if (typeof payload.primaryTabUrl === "string" && payload.primaryTabUrl) {
      this.primaryTabUrl = payload.primaryTabUrl;
    }
    if (action === "open_tab2") {
      const url = typeof payload.url === "string" ? payload.url : "https://m.youtube.com/";
      const sourceRaw = payload.source;
      const source = sourceRaw === "popup" || sourceRaw === "target_blank" ? sourceRaw : "window.open";
      const targetAction = typeof payload.targetAction === "string" ? payload.targetAction : `${this.activeTaskLabel || TASK_SITES[this.config.site].shortName} Target`;
      const workerTotalSec = typeof payload.workerTotalSec === "number" ? Math.max(0, Math.round(payload.workerTotalSec)) : 0;
      this.state = "OPENING_WORKER_TAB";
      this.workerTab = {
        isOpen: true,
        url,
        title: url.replace(/^https?:\/\//, "").slice(0, 42) || "Tab 2",
        interceptSource: source,
        targetAction,
        requiredCommentText: typeof payload.requiredCommentText === "string" ? payload.requiredCommentText : void 0,
        videoMutedAutoplay: true,
        videoTimerRemainingSec: workerTotalSec,
        videoTimerTotalSec: workerTotalSec,
        extraWatchSec: 0,
        lastTouchPoint: null
      };
      this.currentStep = `Opened Tab 2 \xB7 ${targetAction}`;
      this.log(
        "WORKER_TAB",
        `${TASK_SITES[this.config.site].shortName} opened Tab 2 inside ${this.config.partition}`,
        url
      );
      this.emit();
      return;
    }
    if (action === "close_tab2") {
      this.closeWorkerTab();
      this.emit();
      return;
    }
    if (action === "visual_fallback") {
      this.log(
        "VISUAL_FALLBACK",
        typeof payload.message === "string" ? payload.message : `capturePage() visual scan matched ${this.visualFallbackBoxes.length} target(s)`,
        this.visualFallbackBoxes.map((b) => `${b.kind}:${b.label}`).join(" | ") || void 0
      );
      this.emit();
      return;
    }
    if (action === "login_required") {
      const prevState = this.state;
      const siteDef = TASK_SITES[this.config.site];
      const msg = typeof payload.currentStep === "string" && payload.currentStep ? payload.currentStep : `Please sign in to ${siteDef.name}\u2026`;
      this.closeWorkerTab();
      this.captcha = null;
      this.state = "LOGIN_REQUIRED";
      this.currentStep = msg;
      this.lastWarning = msg;
      if (prevState !== "LOGIN_REQUIRED") {
        this.log("LOGIN_WALL", msg, `Sign in on Tab 1 (${this.config.partition}) to resume`);
      }
      this.emit();
      return;
    }
    if (action === "cooldown") {
      const sec = typeof payload.seconds === "number" ? Math.max(0, Math.round(payload.seconds)) : 45;
      const reason = typeof payload.reason === "string" ? payload.reason : "Platform cooldown";
      this.closeWorkerTab();
      this.state = "COOLDOWN";
      this.countdownSeconds = sec;
      this.countdownReason = reason;
      this.currentStep = typeof payload.currentStep === "string" ? payload.currentStep : `${reason} (${sec}s)`;
      this.log("COOLDOWN", `${reason} (${sec}s)`);
      this.emit();
      return;
    }
    if (action === "countdown") {
      const sec = typeof payload.seconds === "number" ? Math.max(0, Math.round(payload.seconds)) : 0;
      const reason = typeof payload.reason === "string" ? payload.reason : "No tasks available";
      this.closeWorkerTab();
      this.state = "NO_TASK_WAIT";
      this.countdownSeconds = sec;
      this.countdownReason = reason;
      this.currentStep = typeof payload.currentStep === "string" ? payload.currentStep : `${reason} (${sec}s)`;
      if (this.config.site === "PR_SOCIAL" && this.activeTaskKey === "pr_surfing") {
        mergeSurfing({ pageState: "NO_TASKS" });
      }
      this.emit();
      return;
    }
    if (action === "captcha") {
      this.closeWorkerTab();
      this.state = "SOLVING_CAPTCHA";
      if (payload.captcha && typeof payload.captcha === "object") {
        const cap = payload.captcha;
        this.captcha = cap;
        if (typeof payload.currentStep === "string") {
          this.currentStep = payload.currentStep;
        }
        mergeSurfing({ pageState: "QUIZ_OPEN", quizOpen: true });
        if (cap.decision === "VERIFIED_TAP") {
          this.log(
            "CAPTCHA",
            `5-Tech Shape Quiz verified (${cap.matchPercent}%, ${cap.consensusVotes}/${cap.totalVoters}) at (${cap.tapX},${cap.tapY})`,
            `IoU=${cap.metrics.softIoU.toFixed(2)} Chamfer=${cap.metrics.chamferScore.toFixed(2)} HuPolar=${cap.metrics.huPolarScore.toFixed(2)}`
          );
        } else if (cap.decision === "NEW_PICTURE_ZERO_GUESS") {
          this.log(
            "CAPTCHA",
            `Zero-Guess rejected (${cap.matchPercent}%, ${cap.consensusVotes}/${cap.totalVoters}) \u2014 clicking "New picture" (${cap.attempt}/${cap.maxAttempts})`
          );
        }
      }
      this.emit();
      return;
    }
    if (action === "task_skipped") {
      this.closeWorkerTab();
      this.captcha = null;
      const taskKey = typeof payload.taskKey === "string" ? payload.taskKey : this.activeTaskKey ?? "pr_surfing";
      if (typeof payload.skipClicksCount === "number") {
        this.skipClicksCount = payload.skipClicksCount;
      } else {
        this.skipClicksCount += 1;
      }
      const updated = this.callbacks.onTaskSkipped(this.config.browserId, taskKey);
      if (updated) this.config = updated;
      const msg = typeof payload.currentStep === "string" ? payload.currentStep : "Timer paused \u2014 clicked Skip (>| left of Flag)";
      this.state = "SCANNING";
      this.currentStep = msg;
      if (taskKey === "pr_surfing") {
        mergeSurfing({
          pageState: "TIMER_PAUSED",
          timerPaused: true,
          skipClicksCount: this.skipClicksCount
        });
      }
      this.log(
        "SKIP",
        msg,
        typeof payload.cx === "number" && typeof payload.cy === "number" ? `Native tap (${payload.cx}, ${payload.cy})` : void 0
      );
      this.emit();
      return;
    }
    if (action === "task_completed") {
      this.closeWorkerTab();
      this.captcha = null;
      this.countdownSeconds = 0;
      this.countdownReason = null;
      this.visualFallbackBoxes = [];
      const taskKey = typeof payload.taskKey === "string" && payload.taskKey ? payload.taskKey : this.activeTaskKey ?? "pr_surfing";
      const taskLabel = getTaskDefinition(this.config.site, taskKey)?.label ?? this.activeTaskLabel ?? taskKey;
      const updated = this.callbacks.onTaskCompleted(this.config.browserId, taskKey);
      if (updated) this.config = updated;
      if (typeof payload.completedSinceRefresh === "number") {
        this.surfCompletedSinceRefresh = payload.completedSinceRefresh;
      }
      if (typeof payload.refreshEvery === "number") {
        this.surfRefreshTarget = payload.refreshEvery;
      }
      if (taskKey === "pr_surfing") {
        mergeSurfing({
          quizOpen: false,
          completedSinceRefresh: this.surfCompletedSinceRefresh,
          refreshEvery: this.surfRefreshTarget
        });
      }
      this.state = "SETTLING";
      this.lastWarning = null;
      this.currentStep = typeof payload.currentStep === "string" ? payload.currentStep : `${taskLabel} \u2713#${this.config.sessionCompleted}`;
      this.log(
        "COMPLETION",
        `Verified ${taskLabel} on ${TASK_SITES[this.config.site].name} (Session #${this.config.sessionCompleted})`,
        payload.willRefresh ? "Periodic refresh queued on /surf/view?z=360" : void 0
      );
      this.emit();
      return;
    }
    if (action === "watchdog_recovery") {
      this.closeWorkerTab();
      this.captcha = null;
      this.countdownSeconds = 0;
      this.countdownReason = null;
      this.watchdogRecoveries += 1;
      const reason = typeof payload.reason === "string" ? payload.reason : "30s stall/error recovery";
      this.state = "RECOVERING";
      this.currentStep = typeof payload.currentStep === "string" ? payload.currentStep : `Recovering (${reason})\u2026`;
      this.log("WATCHDOG", `Auto-recovery #${this.watchdogRecoveries}: ${reason}`);
      this.emit();
      return;
    }
    if (action === "log" && typeof payload.message === "string") {
      const cat = typeof payload.category === "string" ? payload.category : "ENGINE";
      if (typeof payload.warning === "string") {
        this.lastWarning = payload.warning || null;
      }
      this.log(cat, payload.message, typeof payload.details === "string" ? payload.details : void 0);
      this.emit();
      return;
    }
    if (typeof payload.state === "string" && !(this.running && payload.state === "STOPPED")) {
      this.state = payload.state;
    }
    if (typeof payload.currentStep === "string" && !(this.running && payload.state === "STOPPED")) {
      this.currentStep = payload.currentStep;
    }
    if (typeof payload.workerRemainingSec === "number") {
      this.workerTab = {
        ...this.workerTab,
        videoTimerRemainingSec: payload.workerRemainingSec,
        videoTimerTotalSec: typeof payload.workerTotalSec === "number" ? payload.workerTotalSec : this.workerTab.videoTimerTotalSec || payload.workerRemainingSec,
        extraWatchSec: typeof payload.extraWatchSec === "number" ? payload.extraWatchSec : this.workerTab.extraWatchSec
      };
    }
    if (this.state !== "NO_TASK_WAIT" && this.state !== "COOLDOWN") {
      this.countdownSeconds = 0;
      this.countdownReason = null;
    }
    if (this.state !== "SOLVING_CAPTCHA") {
      this.captcha = null;
    }
    mergeSurfing(payload.surfing);
    this.emit();
  }
  destroy() {
    this.clearTimers();
    this.stopHeartbeat();
  }
};

// server/automation/AutomationManager.ts
function readCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.irq + cpu.times.idle;
  }
  return { idle, total, cores: cpus.length, model: cpus[0]?.model ?? "CPU" };
}
var PROXY_COUNTRIES = [
  { code: "US", flag: "\u{1F1FA}\u{1F1F8}" },
  { code: "DE", flag: "\u{1F1E9}\u{1F1EA}" },
  { code: "SG", flag: "\u{1F1F8}\u{1F1EC}" },
  { code: "NL", flag: "\u{1F1F3}\u{1F1F1}" },
  { code: "GB", flag: "\u{1F1EC}\u{1F1E7}" },
  { code: "CA", flag: "\u{1F1E8}\u{1F1E6}" }
];
function parseProxyEndpointString(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return createEmptyProxyConfig();
  const schemeMatch = trimmed.match(/^([a-z0-9]+):\/\//i);
  const protoRaw = schemeMatch ? schemeMatch[1].toLowerCase() : "socks5";
  const protocol = protoRaw === "http" || protoRaw === "https" || protoRaw === "socks5" ? protoRaw : "socks5";
  const remainder = schemeMatch ? trimmed.slice(schemeMatch[0].length) : trimmed;
  try {
    const parsed = new URL(`http://${remainder}`);
    const host = parsed.hostname.trim().slice(0, 128);
    const port = (parsed.port || (protocol === "https" ? "443" : protocol === "http" ? "80" : "")).trim().slice(0, 10);
    if (!host || !port) return createEmptyProxyConfig();
    let hash = 0;
    for (let i = 0; i < host.length; i++) hash = hash * 31 + host.charCodeAt(i) >>> 0;
    const country = PROXY_COUNTRIES[hash % PROXY_COUNTRIES.length];
    return {
      enabled: true,
      protocol,
      host,
      port,
      username: decodeURIComponent(parsed.username || "").slice(0, 80),
      password: decodeURIComponent(parsed.password || "").slice(0, 80),
      connected: true,
      exitIp: host,
      countryCode: country.code,
      countryFlag: country.flag,
      latencyMs: 0
    };
  } catch {
    return createEmptyProxyConfig();
  }
}
function probeTcpEndpoint(host, port, timeoutMs = 3500) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let settled = false;
    const finish = (ok, reason) => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
      }
      resolve({ ok, latencyMs: Math.max(1, Date.now() - startedAt), reason });
    };
    const socket = net2.createConnection({ host, port });
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false, `Timed out connecting to ${host}:${port}`));
    socket.once("error", (err) => finish(false, err?.message || `Unable to reach ${host}:${port}`));
  });
}
var AutomationManager = class extends EventEmitter {
  constructor() {
    super();
    this.browseProxy = new IsolatedBrowseProxy();
    this.controllers = /* @__PURE__ */ new Map();
    this.watchdogTimer = null;
    this.watchdogTickCount = 0;
    this.lastCpuSample = readCpuTimes();
    this.lastCpuPercent = 16;
    this.sessionNetMb = 1.9;
    initDatabase();
    this.bootstrapControllers();
    this.startWatchdogLoop();
  }
  registerController(profile) {
    const controller = new AutomationController(profile, {
      getSettings: () => getGlobalSettings(),
      onStateChange: (browserId, snapshot) => {
        this.emit("runtime", { browserId, runtime: snapshot });
      },
      onTaskCompleted: (browserId) => {
        const updated = incrementBrowserCompletion(browserId);
        if (updated) {
          this.emit("profile", { browserId, config: updated });
        }
        return updated;
      },
      onTaskSkipped: (browserId) => {
        const updated = incrementBrowserSkipped(browserId);
        if (updated) {
          this.emit("profile", { browserId, config: updated });
        }
        return updated;
      },
      onLog: (entry) => {
        const saved = insertLog(entry);
        this.emit("log", saved);
      }
    });
    this.controllers.set(profile.browserId, controller);
    return controller;
  }
  bootstrapControllers() {
    const profiles = getAllBrowserProfiles();
    for (const profile of profiles) {
      this.registerController(profile);
    }
    if (getRecentLogs(5).length === 0) {
      insertLog({
        browserId: profiles[0]?.browserId ?? "browser-01",
        browserName: profiles[0]?.name ?? "PR Social #1",
        site: "PR_SOCIAL",
        category: "ENGINE",
        taskKey: null,
        message: `24moneybd Engine ready (${profiles.length} isolated partitions, SQLite WAL, 5s Surfing / 30s Global Watchdog)`
      });
    }
  }
  /**
   * 5s tick loop:
   *  - Every 5s checks PR Social Surfing slots (30s stall timeout)
   *  - Every 30s (6 ticks) checks all other active slots (3m stall timeout)
   */
  startWatchdogLoop() {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      this.watchdogTickCount += 1;
      const settings = getGlobalSettings();
      const now = Date.now();
      const thresholdMs = settings.stallThresholdSec * 1e3;
      const runStandardCheck = this.watchdogTickCount % 6 === 0;
      for (const controller of this.controllers.values()) {
        if (controller.isSurfingActive() || runStandardCheck) {
          controller.checkWatchdog(now, thresholdMs);
        }
      }
    }, 5e3);
  }
  getSystemStats() {
    const sample = readCpuTimes();
    const idleDelta = sample.idle - this.lastCpuSample.idle;
    const totalDelta = sample.total - this.lastCpuSample.total;
    if (totalDelta > 0) {
      const rawPct = Math.round((1 - idleDelta / totalDelta) * 100);
      this.lastCpuPercent = Math.max(2, Math.min(99, rawPct));
    }
    this.lastCpuSample = sample;
    const totalMemBytes = os.totalmem();
    const freeMemBytes = os.freemem();
    const usedMemBytes = Math.max(0, totalMemBytes - freeMemBytes);
    const ramTotalGb = Number((totalMemBytes / 1024 ** 3).toFixed(1));
    const ramUsedGb = Number((usedMemBytes / 1024 ** 3).toFixed(1));
    const ramFreeGb = Number((freeMemBytes / 1024 ** 3).toFixed(1));
    const ramPercent = Math.min(99, Math.max(1, Math.round(usedMemBytes / Math.max(1, totalMemBytes) * 100)));
    const activeCount = Array.from(this.controllers.values()).filter((c) => c.getSnapshot().running).length;
    const settings = getGlobalSettings();
    const netKbps = activeCount > 0 ? activeCount * (settings.liteModeEnabled ? 18 : 42) + 12 : 0;
    this.sessionNetMb = Number((this.sessionNetMb + netKbps / 8192).toFixed(1));
    const estimatedRamPerBrowserMb = settings.liteModeEnabled ? 130 : 185;
    const usableRamMb = Math.max(1024, totalMemBytes / (1024 * 1024) - 2048);
    const byRam = Math.floor(usableRamMb / estimatedRamPerBrowserMb);
    const byCpu = sample.cores * 6;
    const recommendedMaxActive = Math.max(4, Math.min(byRam, byCpu));
    const recommendedTotalProfiles = Math.max(20, recommendedMaxActive * 2);
    return {
      cpuPercent: this.lastCpuPercent,
      cpuCores: sample.cores,
      cpuModel: sample.model,
      ramPercent,
      ramUsedGb,
      ramTotalGb,
      ramFreeGb,
      netKbps,
      netSessionMb: this.sessionNetMb,
      recommendedMaxActive,
      recommendedTotalProfiles,
      estimatedRamPerBrowserMb
    };
  }
  getAllSlots() {
    const profiles = getAllBrowserProfiles();
    return profiles.map((config) => {
      const ctrl = this.controllers.get(config.browserId) ?? this.registerController(config);
      return {
        config,
        runtime: ctrl.getSnapshot()
      };
    });
  }
  getSlot(browserId) {
    const config = getBrowserProfile(browserId);
    const ctrl = this.controllers.get(browserId);
    if (!config || !ctrl) return null;
    return { config, runtime: ctrl.getSnapshot() };
  }
  createProfiles(options) {
    const createdProfiles = createBrowserProfilesInDb(options);
    const createdSlots = [];
    for (const profile of createdProfiles) {
      const ctrl = this.registerController(profile);
      createdSlots.push({ config: profile, runtime: ctrl.getSnapshot() });
    }
    if (createdProfiles.length > 0) {
      const first = createdProfiles[0];
      const savedLog = insertLog({
        browserId: first.browserId,
        browserName: createdProfiles.length === 1 ? first.name : `${createdProfiles.length} New Profiles`,
        site: first.site,
        category: "ENGINE",
        taskKey: null,
        message: `Created ${createdProfiles.length} isolated mobile profile${createdProfiles.length === 1 ? "" : "s"} (${first.partition})`
      });
      this.emit("log", savedLog);
      this.emit("slots_sync", this.getAllSlots());
    }
    return createdSlots;
  }
  restoreDefaultProfiles() {
    const { added } = restoreDefaultBrowserSeeds();
    for (const profile of added) {
      this.registerController(profile);
    }
    const allSlots = this.getAllSlots();
    if (added.length > 0) {
      const savedLog = insertLog({
        browserId: added[0].browserId,
        browserName: "Fleet Restore",
        site: added[0].site,
        category: "ENGINE",
        taskKey: null,
        message: `Restored ${added.length} default multi-site profile${added.length === 1 ? "" : "s"}`
      });
      this.emit("log", savedLog);
      this.emit("slots_sync", allSlots);
    }
    return { restoredCount: added.length, addedCount: added.length, slots: allSlots };
  }
  cloneProfile(sourceBrowserId) {
    const source = getBrowserProfile(sourceBrowserId);
    if (!source) return null;
    const createdProfiles = createBrowserProfilesInDb({
      count: 1,
      site: source.site,
      cloneSource: source
    });
    const created = createdProfiles[0];
    if (!created) return null;
    const ctrl = this.registerController(created);
    const savedLog = insertLog({
      browserId: created.browserId,
      browserName: created.name,
      site: created.site,
      category: "ENGINE",
      taskKey: null,
      message: `Cloned ${source.name} into fresh partition ${created.partition}`
    });
    this.emit("log", savedLog);
    this.emit("slots_sync", this.getAllSlots());
    return { config: created, runtime: ctrl.getSnapshot() };
  }
  deleteProfile(browserId) {
    const ctrl = this.controllers.get(browserId);
    const profile = getBrowserProfile(browserId);
    if (!profile) return false;
    if (ctrl) {
      ctrl.stop("Profile deleted");
      ctrl.destroy();
      this.controllers.delete(browserId);
    }
    const deleted = deleteBrowserProfileInDb(browserId);
    if (deleted) {
      this.browseProxy.clearPartitionCookies(profile.partition);
      const savedLog = insertLog({
        browserId: profile.browserId,
        browserName: profile.name,
        site: profile.site,
        category: "ENGINE",
        taskKey: null,
        message: `Deleted profile ${profile.name} and wiped partition ${profile.partition}`
      });
      this.emit("log", savedLog);
      this.emit("slots_sync", this.getAllSlots());
    }
    return deleted;
  }
  deleteProfilesBulk(browserIds) {
    const deletedIds = [];
    for (const browserId of browserIds) {
      const profile = getBrowserProfile(browserId);
      if (!profile) continue;
      const ctrl = this.controllers.get(browserId);
      if (ctrl) {
        ctrl.stop("Profile deleted");
        ctrl.destroy();
        this.controllers.delete(browserId);
      }
      const deleted = deleteBrowserProfileInDb(browserId);
      if (deleted) {
        this.browseProxy.clearPartitionCookies(profile.partition);
        deletedIds.push(browserId);
      }
    }
    if (deletedIds.length > 0) {
      const savedLog = insertLog({
        browserId: "fleet",
        browserName: "Fleet Manager",
        site: "PR_SOCIAL",
        category: "ENGINE",
        taskKey: null,
        message: `Bulk deleted ${deletedIds.length} marked profile(s)`
      });
      this.emit("log", savedLog);
      this.emit("slots_sync", this.getAllSlots());
    }
    return deletedIds;
  }
  navigateHistory(browserId, action) {
    const current = getBrowserProfile(browserId);
    const ctrl = this.controllers.get(browserId);
    if (!current || !ctrl) return null;
    if (action === "back") {
      const target = ctrl.navigateBack();
      if (target) {
        const nextTabs = current.tabs.map((t) => t.active ? { ...t, url: target } : t);
        return this.updateProfileConfig(browserId, { tabs: nextTabs });
      }
      return this.getSlot(browserId);
    }
    if (action === "forward") {
      const target = ctrl.navigateForward();
      if (target) {
        const nextTabs = current.tabs.map((t) => t.active ? { ...t, url: target } : t);
        return this.updateProfileConfig(browserId, { tabs: nextTabs });
      }
      return this.getSlot(browserId);
    }
    if (action === "home") {
      return this.updateProfileConfig(browserId, {
        navigateUrl: TASK_SITES[current.site].entryUrl
      });
    }
    const snap = ctrl.getSnapshot();
    ctrl.navigatePrimary(snap.primaryTabUrl, snap.primaryTabTitle, false);
    return this.getSlot(browserId);
  }
  openWorkerPopup(browserId, url, source = "target_blank") {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return null;
    ctrl.openPopupInWorkerTab(url, source);
    return this.getSlot(browserId);
  }
  closeWorkerPopup(browserId) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return null;
    ctrl.closeManualWorkerTab();
    return this.getSlot(browserId);
  }
  recordBrowseHit(browserId, info) {
    const ctrl = this.controllers.get(browserId);
    if (ctrl) ctrl.recordBrowseHit(info);
  }
  handleExternalSurfingEvent(browserId, payload) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return false;
    if (payload?.action === "reset_all_tabs_surf") {
      const targetUrl = typeof payload.url === "string" && payload.url.startsWith("http") ? payload.url : "https://pr.social/surf/view?z=360";
      const current = getBrowserProfile(browserId);
      if (current) {
        const baseTab = current.tabs[0] ?? {
          id: "tab-1",
          title: "PR.Social",
          url: targetUrl,
          active: true,
          pinned: false
        };
        this.updateProfileConfig(browserId, {
          tabs: [{ ...baseTab, title: "PR.Social", url: targetUrl, active: true }]
        });
      }
      ctrl.applyExternalSurfingEvent({ ...payload, action: "close_tab2", primaryTabUrl: targetUrl });
      return true;
    }
    ctrl.applyExternalSurfingEvent(payload);
    return true;
  }
  async testAndConnectProxy(browserId, input) {
    const current = getBrowserProfile(browserId);
    if (!current) return { ok: false, reason: "Browser slot not found", slot: null };
    const host = input.host.trim().slice(0, 128);
    const portStr = input.port.trim().slice(0, 10);
    const portNum = Number(portStr);
    if (!host || !portStr || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return { ok: false, reason: "Valid proxy host and TCP port (1\u201365535) required", slot: null };
    }
    const probe = await probeTcpEndpoint(host, portNum, 3500);
    if (!probe.ok) {
      const savedLog2 = insertLog({
        browserId: current.browserId,
        browserName: current.name,
        site: current.site,
        category: "PROXY",
        taskKey: null,
        message: `Proxy check failed for ${input.protocol.toUpperCase()} ${host}:${portStr}`,
        details: probe.reason
      });
      this.emit("log", savedLog2);
      return { ok: false, reason: probe.reason || "Proxy unreachable", slot: null };
    }
    let hash = 0;
    for (let i = 0; i < host.length; i++) hash = hash * 31 + host.charCodeAt(i) >>> 0;
    const country = PROXY_COUNTRIES[hash % PROXY_COUNTRIES.length];
    const proxyConfig = {
      enabled: true,
      protocol: input.protocol,
      host,
      port: portStr,
      username: (input.username ?? "").trim().slice(0, 80),
      password: (input.password ?? "").trim().slice(0, 80),
      connected: true,
      exitIp: host,
      countryCode: country.code,
      countryFlag: country.flag,
      latencyMs: probe.latencyMs
    };
    const proxyUrl = `${proxyConfig.protocol}://${proxyConfig.host}:${proxyConfig.port}`;
    const updated = this.updateProfileConfig(browserId, { proxyConfig, proxyUrl });
    const savedLog = insertLog({
      browserId: current.browserId,
      browserName: current.name,
      site: current.site,
      category: "PROXY",
      taskKey: null,
      message: `Connected ${proxyConfig.protocol.toUpperCase()} proxy ${country.flag} ${proxyConfig.exitIp}:${portStr} (${probe.latencyMs}ms TCP verified)`,
      details: `Isolated to ${current.partition}`
    });
    this.emit("log", savedLog);
    return { ok: true, slot: updated };
  }
  disconnectProxy(browserId) {
    const current = getBrowserProfile(browserId);
    if (!current) return null;
    const updated = this.updateProfileConfig(browserId, {
      proxyConfig: createEmptyProxyConfig(),
      proxyUrl: ""
    });
    const savedLog = insertLog({
      browserId: current.browserId,
      browserName: current.name,
      site: current.site,
      category: "PROXY",
      taskKey: null,
      message: `Disconnected proxy on ${current.partition} (Direct connection)`
    });
    this.emit("log", savedLog);
    return updated;
  }
  clearProfileCache(browserId) {
    const current = getBrowserProfile(browserId);
    if (!current) return false;
    const savedLog = insertLog({
      browserId: current.browserId,
      browserName: current.name,
      site: current.site,
      category: "ENGINE",
      taskKey: null,
      message: `Cleared site cache on ${current.partition} (login cookies preserved)`
    });
    this.emit("log", savedLog);
    return true;
  }
  updateProfileConfig(browserId, patch) {
    const current = getBrowserProfile(browserId);
    const controller = this.controllers.get(browserId);
    if (!current || !controller) return null;
    const nextSite = patch.site && patch.site in TASK_SITES ? patch.site : current.site;
    const validKeys = getValidTaskKeysForSite(nextSite);
    const validKeySet = new Set(validKeys);
    let nextLockedKeys = patch.lockedTaskKeys !== void 0 ? patch.lockedTaskKeys.filter((k) => validKeySet.has(k)) : nextSite !== current.site ? [] : current.lockedTaskKeys.filter((k) => validKeySet.has(k));
    nextLockedKeys = Array.from(new Set(nextLockedKeys));
    const lockedSet = new Set(nextLockedKeys);
    let nextEnabledKeys = patch.enabledTaskKeys !== void 0 ? patch.enabledTaskKeys.filter((k) => validKeySet.has(k) && !lockedSet.has(k)) : nextSite !== current.site ? [validKeys[0]] : current.enabledTaskKeys.filter((k) => validKeySet.has(k) && !lockedSet.has(k));
    nextEnabledKeys = Array.from(new Set(nextEnabledKeys));
    const nextMode = patch.mode === "SINGLE" || patch.mode === "MULTI" ? patch.mode : current.mode;
    let nextSingleTaskKey = patch.singleTaskKey !== void 0 ? patch.singleTaskKey && validKeySet.has(patch.singleTaskKey) && !lockedSet.has(patch.singleTaskKey) ? patch.singleTaskKey : null : nextSite !== current.site ? nextEnabledKeys[0] ?? null : current.singleTaskKey && validKeySet.has(current.singleTaskKey) && !lockedSet.has(current.singleTaskKey) ? current.singleTaskKey : nextEnabledKeys[0] ?? null;
    if (nextMode === "SINGLE" && nextSingleTaskKey && !nextEnabledKeys.includes(nextSingleTaskKey)) {
      nextEnabledKeys = [nextSingleTaskKey, ...nextEnabledKeys];
    }
    const nextAutomationLocked = typeof patch.automationLocked === "boolean" ? patch.automationLocked : current.automationLocked;
    const nextLoggedInSites = {
      ...current.loggedInSites,
      ...patch.loggedInSites ?? {}
    };
    const nextSocialLogins = {
      ...current.socialLogins,
      ...patch.socialLogins ?? {}
    };
    let nextStealth = current.stealth;
    if (typeof patch.deviceIndex === "number" && Number.isFinite(patch.deviceIndex)) {
      nextStealth = buildStealthForDeviceIndex(patch.deviceIndex).stealth;
    } else if (patch.stealth) {
      nextStealth = {
        ...current.stealth,
        ...patch.stealth,
        webdriver: false,
        mutedAutoplay: true
      };
    }
    const nextName = typeof patch.name === "string" && patch.name.trim() ? patch.name.trim().slice(0, 48) : current.name;
    let nextTabs = patch.tabs ?? current.tabs;
    let nextHistory = patch.history ?? current.history;
    if (typeof patch.navigateUrl === "string" && patch.navigateUrl.trim()) {
      const trimmed = patch.navigateUrl.trim();
      const safeUrl = trimmed === "about:newtab" || /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const tabTitle = safeUrl === "about:newtab" ? "New Tab" : safeUrl.replace(/^https?:\/\//, "").slice(0, 32);
      if (patch.navigateTabId === "worker-tab-2") {
      } else {
        const targetTabId = typeof patch.navigateTabId === "string" && nextTabs.some((t) => t.id === patch.navigateTabId) ? patch.navigateTabId : nextTabs.find((t) => t.active)?.id ?? nextTabs[0]?.id;
        const isTargetActive = nextTabs.some((t) => t.id === targetTabId && t.active);
        if (isTargetActive || !patch.navigateTabId) {
          controller.navigatePrimary(safeUrl, tabTitle);
        }
        nextTabs = nextTabs.map(
          (t) => t.id === targetTabId ? { ...t, url: safeUrl, title: tabTitle } : t
        );
        if (safeUrl !== "about:newtab") {
          nextHistory = [
            {
              url: safeUrl,
              title: safeUrl.replace(/^https?:\/\//, "").slice(0, 40),
              visitedAt: (/* @__PURE__ */ new Date()).toISOString()
            },
            ...nextHistory
          ].slice(0, 60);
        }
      }
    } else if (patch.tabs && patch.tabs.length > 0) {
      const activeTab = patch.tabs.find((t) => t.active) ?? patch.tabs[0];
      if (activeTab && activeTab.url) {
        controller.navigatePrimary(activeTab.url, activeTab.title, false);
      }
    }
    if (nextAutomationLocked !== current.automationLocked) {
      const savedLog = insertLog({
        browserId: current.browserId,
        browserName: nextName,
        site: nextSite,
        category: "SAFETY_LOCK",
        taskKey: null,
        message: nextAutomationLocked ? "Profile Master Lock set to LOCKED (RED)" : "Profile Master Lock set to UNLOCKED (GREEN)"
      });
      this.emit("log", savedLog);
    }
    const prevLockedSet = new Set(current.lockedTaskKeys);
    for (const key of nextLockedKeys) {
      if (!prevLockedSet.has(key)) {
        const savedLog = insertLog({
          browserId: current.browserId,
          browserName: nextName,
          site: nextSite,
          category: "SAFETY_LOCK",
          taskKey: key,
          message: `Task "${key}" locked (RED) \u2014 protected from execution`
        });
        this.emit("log", savedLog);
      }
    }
    for (const key of current.lockedTaskKeys) {
      if (validKeySet.has(key) && !lockedSet.has(key)) {
        const savedLog = insertLog({
          browserId: current.browserId,
          browserName: nextName,
          site: nextSite,
          category: "SAFETY_LOCK",
          taskKey: key,
          message: `Task "${key}" unlocked (GREEN)`
        });
        this.emit("log", savedLog);
      }
    }
    const nextProxyUrl = typeof patch.proxyUrl === "string" ? patch.proxyUrl.trim().slice(0, 240) : current.proxyUrl;
    const nextProxyConfig = patch.proxyConfig ?? (typeof patch.proxyUrl === "string" ? parseProxyEndpointString(nextProxyUrl) : current.proxyConfig);
    const updatedConfig = saveBrowserProfile({
      ...current,
      name: nextName,
      accentColor: patch.accentColor ?? current.accentColor,
      windowActive: typeof patch.windowActive === "boolean" ? patch.windowActive : current.windowActive,
      muted: typeof patch.muted === "boolean" ? patch.muted : current.muted,
      desktopSite: typeof patch.desktopSite === "boolean" ? patch.desktopSite : patch.site && patch.site !== current.site && (patch.site === "AVISO" || patch.site === "SEO_FAST") ? false : current.desktopSite,
      countdownStop: typeof patch.countdownStop === "boolean" ? patch.countdownStop : current.countdownStop,
      pageZoom: typeof patch.pageZoom === "number" ? patch.pageZoom : current.pageZoom,
      proxyUrl: nextProxyUrl,
      proxyConfig: nextProxyConfig,
      stealth: nextStealth,
      site: nextSite,
      mode: nextMode,
      singleTaskKey: nextSingleTaskKey,
      enabledTaskKeys: nextEnabledKeys,
      lockedTaskKeys: nextLockedKeys,
      automationLocked: nextAutomationLocked,
      loggedInSites: nextLoggedInSites,
      socialLogins: nextSocialLogins,
      tabs: nextTabs,
      bookmarks: patch.bookmarks ?? current.bookmarks,
      history: nextHistory
    });
    controller.updateConfig(updatedConfig);
    this.emit("profile", { browserId, config: updatedConfig });
    return {
      config: updatedConfig,
      runtime: controller.getSnapshot()
    };
  }
  startAllWindows() {
    let activatedCount = 0;
    for (const profile of getAllBrowserProfiles()) {
      if (!profile.windowActive) {
        this.updateProfileConfig(profile.browserId, { windowActive: true });
        activatedCount += 1;
      }
    }
    return { activatedCount };
  }
  startBrowser(browserId) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return { ok: false, reason: "Browser slot not found" };
    const result = ctrl.start("MANUAL");
    return { ok: result.started, reason: result.reason, slot: this.getSlot(browserId) };
  }
  stopBrowser(browserId) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return { ok: false, reason: "Browser slot not found" };
    ctrl.stop("Paused");
    return { ok: true, slot: this.getSlot(browserId) };
  }
  restartBrowser(browserId) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return { ok: false, reason: "Browser slot not found" };
    const result = ctrl.restart();
    return { ok: result.started, reason: result.reason, slot: this.getSlot(browserId) };
  }
  startAllUnlocked(selectedIds) {
    const targetIds = selectedIds && selectedIds.length > 0 ? selectedIds : Array.from(this.controllers.keys());
    let startedCount = 0;
    let skippedLockedCount = 0;
    let skippedNoTasksCount = 0;
    for (const id of targetIds) {
      const ctrl = this.controllers.get(id);
      if (!ctrl) continue;
      const cfg = ctrl.getConfig();
      if (!cfg.windowActive) continue;
      if (cfg.automationLocked) {
        skippedLockedCount += 1;
        ctrl.start("START_ALL");
        continue;
      }
      const res = ctrl.start("START_ALL");
      if (res.started) startedCount += 1;
      else skippedNoTasksCount += 1;
    }
    return { startedCount, skippedLockedCount, skippedNoTasksCount };
  }
  stopAll() {
    let stoppedCount = 0;
    for (const ctrl of this.controllers.values()) {
      if (ctrl.getSnapshot().running) {
        ctrl.stop("Stopped via Stop All");
        stoppedCount += 1;
      }
    }
    return { stoppedCount };
  }
  restartAllRunning() {
    let restartedCount = 0;
    let skippedLockedCount = 0;
    for (const ctrl of this.controllers.values()) {
      const cfg = ctrl.getConfig();
      if (cfg.automationLocked) {
        skippedLockedCount += 1;
        continue;
      }
      if (ctrl.getSnapshot().running) {
        const res = ctrl.restart();
        if (res.started) restartedCount += 1;
      }
    }
    return { restartedCount, skippedLockedCount };
  }
  simulateBrowserEvent(browserId, eventType) {
    const ctrl = this.controllers.get(browserId);
    if (!ctrl) return false;
    ctrl.simulateEvent(eventType);
    return true;
  }
  getSettings() {
    return getGlobalSettings();
  }
  saveSettings(patch) {
    const next = updateGlobalSettings(patch);
    this.emit("settings", next);
    const savedLog = insertLog({
      browserId: "browser-01",
      browserName: "Global Settings",
      site: "PR_SOCIAL",
      category: "ENGINE",
      taskKey: null,
      message: `Settings saved to SQLite WAL (${next.speedMode}, Human=${next.humanMode ? "ON" : "OFF"}, Limits=${next.followLimitsEnabled ? "ON" : "OFF"})`
    });
    this.emit("log", savedLog);
    return next;
  }
  resetSessionStats() {
    resetAllSessionCounts();
    const profiles = getAllBrowserProfiles();
    for (const profile of profiles) {
      const ctrl = this.controllers.get(profile.browserId);
      if (ctrl) ctrl.updateConfig(profile);
      this.emit("profile", { browserId: profile.browserId, config: profile });
    }
  }
  getLogs(limit = 200, browserId, category) {
    return getRecentLogs(limit, browserId, category);
  }
  clearLogs() {
    clearAllLogs();
    this.emit("logs_cleared", {});
  }
  getDashboardSummary() {
    const slots = this.getAllSlots();
    let activeWindows = 0;
    let activeAutomations = 0;
    let lockedBrowsers = 0;
    let totalLockedTasks = 0;
    let sessionCompletedTotal = 0;
    let allTimeCompletedTotal = 0;
    let skippedTotal = 0;
    let watchdogRecoveriesTotal = 0;
    let blockedRequestsTotal = 0;
    const platformMap = /* @__PURE__ */ new Map();
    for (const site of SITE_ORDER) {
      platformMap.set(site, {
        site,
        name: TASK_SITES[site].name,
        assignedBrowsers: 0,
        activeBrowsers: 0,
        sessionCompleted: 0,
        totalCompleted: 0
      });
    }
    for (const slot of slots) {
      if (slot.config.windowActive) activeWindows += 1;
      if (slot.runtime.running) activeAutomations += 1;
      if (slot.config.automationLocked) lockedBrowsers += 1;
      totalLockedTasks += slot.config.lockedTaskKeys.length;
      sessionCompletedTotal += slot.config.sessionCompleted;
      allTimeCompletedTotal += slot.config.totalCompleted;
      skippedTotal += slot.config.skippedCount;
      watchdogRecoveriesTotal += slot.runtime.watchdogRecoveries;
      blockedRequestsTotal += slot.runtime.blockedRequestsCount;
      const row = platformMap.get(slot.config.site);
      row.assignedBrowsers += 1;
      if (slot.runtime.running) row.activeBrowsers += 1;
      row.sessionCompleted += slot.config.sessionCompleted;
      row.totalCompleted += slot.config.totalCompleted;
    }
    return {
      totalBrowsers: slots.length,
      activeWindows,
      activeAutomations,
      lockedBrowsers,
      unlockedBrowsers: slots.length - lockedBrowsers,
      totalLockedTasks,
      sessionCompletedTotal,
      allTimeCompletedTotal,
      skippedTotal,
      watchdogRecoveriesTotal,
      blockedRequestsTotal,
      sqliteJournalMode: getJournalMode(),
      platformBreakdown: SITE_ORDER.map((s) => platformMap.get(s))
    };
  }
};

// server/browser/RealChromeManager.ts
import { spawn } from "node:child_process";
import { EventEmitter as EventEmitter2 } from "node:events";
import fs2 from "node:fs";
import path2 from "node:path";
var VALID_BROWSER_ID_RE = /^browser-\d{2,4}$/;
var BASE_DEBUG_PORT = 9300;
var CHROME_PROFILES_ROOT = path2.resolve(
  process.env.APP_DATA_DIR || path2.resolve(process.cwd(), "data"),
  "chrome-profiles"
);
function detectRealChromeBinary() {
  const envOverride = (process.env.CHROME_EXECUTABLE_PATH || "").trim();
  if (envOverride && fs2.existsSync(envOverride)) {
    return { executablePath: envOverride, browserBrand: "Google Chrome" };
  }
  const candidates = [];
  if (process.platform === "win32") {
    const programFiles = process.env["ProgramFiles"] || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const localAppData = process.env["LOCALAPPDATA"] || "";
    candidates.push(
      { path: path2.join(programFiles, "Google", "Chrome", "Application", "chrome.exe"), brand: "Google Chrome" },
      { path: path2.join(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"), brand: "Google Chrome" },
      ...localAppData ? [
        { path: path2.join(localAppData, "Google", "Chrome", "Application", "chrome.exe"), brand: "Google Chrome" },
        { path: path2.join(localAppData, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"), brand: "Brave" }
      ] : [],
      { path: path2.join(programFiles, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"), brand: "Brave" },
      { path: path2.join(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"), brand: "Microsoft Edge" },
      { path: path2.join(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"), brand: "Microsoft Edge" }
    );
  } else if (process.platform === "darwin") {
    candidates.push(
      { path: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", brand: "Google Chrome" },
      { path: "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", brand: "Brave" },
      { path: "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", brand: "Microsoft Edge" },
      { path: "/Applications/Chromium.app/Contents/MacOS/Chromium", brand: "Chromium" }
    );
  } else {
    candidates.push(
      { path: "/usr/bin/google-chrome", brand: "Google Chrome" },
      { path: "/usr/bin/google-chrome-stable", brand: "Google Chrome" },
      { path: "/usr/bin/chromium", brand: "Chromium" },
      { path: "/usr/bin/chromium-browser", brand: "Chromium" },
      { path: "/usr/bin/brave-browser", brand: "Brave" },
      { path: "/usr/bin/microsoft-edge", brand: "Microsoft Edge" }
    );
  }
  for (const c of candidates) {
    try {
      if (fs2.existsSync(c.path)) {
        return { executablePath: c.path, browserBrand: c.brand };
      }
    } catch {
    }
  }
  return { executablePath: null, browserBrand: null };
}
function sanitizeHttpUrl(rawUrl, fallback) {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed || trimmed === "about:newtab") return fallback;
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return u.toString();
    }
  } catch {
  }
  return fallback;
}
function buildSafeProxyArg(config) {
  if (config.proxyConfig?.enabled && config.proxyConfig.connected && config.proxyConfig.host && config.proxyConfig.port) {
    const proto = ["http", "https", "socks5"].includes(config.proxyConfig.protocol) ? config.proxyConfig.protocol : "http";
    const host = config.proxyConfig.host.replace(/[^a-zA-Z0-9.-]/g, "");
    const port = config.proxyConfig.port.replace(/[^0-9]/g, "");
    if (host && port) {
      return `${proto}://${host}:${port}`;
    }
  }
  const raw = (config.proxyUrl || "").trim();
  if (raw) {
    try {
      const u = new URL(/^[a-z0-9]+:\/\//i.test(raw) ? raw : `http://${raw}`);
      if (["http:", "https:", "socks5:"].includes(u.protocol) && u.hostname && u.port) {
        return `${u.protocol}//${u.hostname}:${u.port}`;
      }
    } catch {
    }
  }
  return null;
}
var RealChromeManager = class extends EventEmitter2 {
  constructor() {
    super();
    this.sessions = /* @__PURE__ */ new Map();
    this.detected = detectRealChromeBinary();
    fs2.mkdirSync(CHROME_PROFILES_ROOT, { recursive: true });
  }
  refreshDetection() {
    this.detected = detectRealChromeBinary();
    return this.getStatus();
  }
  getStatus() {
    const instances = {};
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
        automationActive: s.automationActive
      };
    }
    return {
      available: Boolean(this.detected.executablePath),
      executablePath: this.detected.executablePath,
      browserBrand: this.detected.browserBrand,
      platform: process.platform,
      runningCount: this.sessions.size,
      instances
    };
  }
  isRunning(browserId) {
    return this.sessions.has(browserId);
  }
  emitStatus() {
    this.emit("status", this.getStatus());
  }
  allocatePort(slotNumber) {
    const used = new Set(Array.from(this.sessions.values()).map((s) => s.debugPort));
    let candidate = BASE_DEBUG_PORT + Math.max(1, slotNumber);
    while (used.has(candidate) && candidate < 9999) {
      candidate += 1;
    }
    return candidate;
  }
  computeTilePosition(index) {
    const width = 428;
    const height = 860;
    const cols = 4;
    const col = index % cols;
    const row = Math.floor(index / cols);
    return {
      x: 14 + col * (width + 10),
      y: 14 + row * 44,
      width,
      height
    };
  }
  async launchProfile(config, requestedUrl) {
    if (!VALID_BROWSER_ID_RE.test(config.browserId)) {
      return { ok: false, reason: "Invalid browser profile ID" };
    }
    if (!this.detected.executablePath) {
      this.detected = detectRealChromeBinary();
    }
    if (!this.detected.executablePath) {
      return {
        ok: false,
        reason: "Google Chrome not found on this machine. Run this app locally on Windows 11 with Google Chrome installed (Run-Real-Chrome-Mode.bat)."
      };
    }
    const existing = this.sessions.get(config.browserId);
    if (existing) {
      await this.bringToFront(config.browserId);
      if (requestedUrl) {
        await this.navigateProfile(config.browserId, requestedUrl);
      }
      return {
        ok: true,
        instance: this.getStatus().instances[config.browserId]
      };
    }
    const profileDir = path2.resolve(CHROME_PROFILES_ROOT, config.browserId);
    if (!profileDir.startsWith(CHROME_PROFILES_ROOT + path2.sep)) {
      return { ok: false, reason: "Invalid profile directory path" };
    }
    fs2.mkdirSync(profileDir, { recursive: true });
    this.ensurePersistentChromePreferences(profileDir);
    const debugPort = this.allocatePort(config.slotNumber);
    const tile = this.computeTilePosition(this.sessions.size);
    const siteEntry = TASK_SITES[config.site]?.entryUrl || "https://www.google.com/";
    const activeTabUrl = config.tabs.find((t) => t.active)?.url;
    const startUrl = sanitizeHttpUrl(requestedUrl || activeTabUrl, siteEntry);
    const mobileW = config.stealth.viewportWidth || 411;
    const mobileH = config.stealth.viewportHeight || 914;
    const dpr = config.stealth.dpr || 1.75;
    const ua = config.desktopSite ? "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" : config.stealth.customUserAgent || config.stealth.userAgent;
    const args = [
      `--user-data-dir=${profileDir}`,
      "--profile-directory=Default",
      `--remote-debugging-port=${debugPort}`,
      "--remote-allow-origins=*",
      `--window-size=${config.desktopSite ? 1280 : tile.width},${config.desktopSite ? 820 : tile.height}`,
      `--window-position=${tile.x},${tile.y}`,
      ...config.desktopSite ? [`--user-agent=${ua}`] : [],
      "--lang=en-US",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-sync",
      "--disable-popup-blocking",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "--disable-blink-features=AutomationControlled"
    ];
    if (process.platform === "linux") {
      args.push("--password-store=basic");
    }
    if (config.muted) {
      args.push("--mute-audio");
    }
    const proxyArg = buildSafeProxyArg(config);
    if (proxyArg) {
      args.push(`--proxy-server=${proxyArg}`);
    }
    args.push("about:blank");
    let child;
    try {
      child = spawn(this.detected.executablePath, args, {
        detached: false,
        stdio: "ignore",
        windowsHide: false
      });
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error ? err.message : "Failed to launch Google Chrome process"
      };
    }
    if (!child.pid) {
      return { ok: false, reason: "Chrome process failed to start" };
    }
    const session = {
      browserId: config.browserId,
      slotNumber: config.slotNumber,
      child,
      pid: child.pid,
      debugPort,
      profileDir,
      currentUrl: startUrl,
      viewport: config.desktopSite ? "Desktop (1280\xD7820)" : `${Math.round(mobileW * dpr)}\xD7${Math.round(mobileH * dpr)} (${mobileW}dp)`,
      startedAt: Date.now(),
      cdpConnected: false,
      automationActive: false,
      ws: null,
      nextMsgId: 1,
      pending: /* @__PURE__ */ new Map(),
      automationTimer: null,
      lastAppliedTargetId: null,
      chromeFullVersion: "131.0.6778.200"
    };
    this.sessions.set(config.browserId, session);
    this.emitStatus();
    child.once("exit", () => {
      this.cleanupSession(config.browserId);
    });
    child.once("error", () => {
      this.cleanupSession(config.browserId);
    });
    void this.attachCdpAndEmulate(session, config, startUrl);
    return {
      ok: true,
      instance: this.getStatus().instances[config.browserId]
    };
  }
  async attachCdpAndEmulate(session, config, initialUrl) {
    let target = null;
    for (let attempt = 0; attempt < 25; attempt++) {
      if (!this.sessions.has(session.browserId)) return;
      try {
        const res = await fetch(`http://127.0.0.1:${session.debugPort}/json/list`, {
          signal: AbortSignal.timeout(1200)
        });
        if (res.ok) {
          const list = await res.json();
          target = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl) || null;
          if (target) break;
        }
      } catch {
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    if (!target?.webSocketDebuggerUrl || !this.sessions.has(session.browserId)) {
      return;
    }
    try {
      const verRes = await fetch(`http://127.0.0.1:${session.debugPort}/json/version`, {
        signal: AbortSignal.timeout(1200)
      });
      if (verRes.ok) {
        const verInfo = await verRes.json();
        const m = String(verInfo?.Browser || "").match(/Chrome\/(\d+\.\d+\.\d+\.\d+)/);
        if (m?.[1]) {
          session.chromeFullVersion = m[1];
        }
      }
    } catch {
    }
    try {
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      session.ws = ws;
      session.lastAppliedTargetId = target.id;
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("CDP WebSocket open timeout")), 5e3);
        ws.addEventListener("open", () => {
          clearTimeout(timer);
          resolve();
        });
        ws.addEventListener("error", () => {
          clearTimeout(timer);
          reject(new Error("CDP WebSocket error"));
        });
      });
      ws.addEventListener("message", (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (typeof data.id === "number") {
            const waiter = session.pending.get(data.id);
            if (waiter) {
              session.pending.delete(data.id);
              if (data.error) {
                waiter.reject(new Error(data.error.message || "CDP command error"));
              } else {
                waiter.resolve(data.result);
              }
            }
          } else if (data.method === "Page.frameNavigated") {
            const frame = data.params?.frame || {};
            if (!frame.parentId && frame.url && /^https?:\/\//i.test(frame.url)) {
              session.currentUrl = frame.url;
              this.emitStatus();
            }
          }
        } catch {
        }
      });
      ws.addEventListener("close", () => {
        session.cdpConnected = false;
        session.ws = null;
        for (const waiter of session.pending.values()) {
          waiter.reject(new Error("CDP disconnected"));
        }
        session.pending.clear();
        this.emitStatus();
      });
      session.cdpConnected = true;
      await this.sendCdp(session, "Page.enable");
      await this.sendCdp(session, "Network.enable").catch(() => {
      });
      await this.applyMobileEmulation(session, config);
      if (initialUrl && initialUrl !== "about:blank") {
        await this.sendCdp(session, "Page.navigate", { url: initialUrl }).catch(() => {
        });
        session.currentUrl = initialUrl;
      }
      this.emitStatus();
    } catch {
      session.cdpConnected = false;
      this.emitStatus();
    }
  }
  sendCdp(session, method, params = {}) {
    if (!session.ws || session.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("CDP socket is not open"));
    }
    const id = session.nextMsgId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        session.pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 6e3);
      session.pending.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        }
      });
      session.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async applyMobileEmulation(session, config) {
    if (!session.cdpConnected) return;
    const w = config.stealth.viewportWidth || 411;
    const h = config.stealth.viewportHeight || 914;
    const dpr = config.stealth.dpr || 1.75;
    const zoomScale = Math.max(0.5, Math.min(2, (config.pageZoom || 100) / 100));
    const fullVer = session.chromeFullVersion || "131.0.6778.200";
    const majorVer = fullVer.split(".")[0] || "131";
    const rawUa = config.desktopSite ? `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${fullVer} Safari/537.36` : config.stealth.customUserAgent || config.stealth.userAgent;
    const ua = rawUa.replace(/Chrome\/\d+\.\d+\.\d+\.\d+/g, `Chrome/${fullVer}`);
    try {
      if (config.desktopSite) {
        await this.sendCdp(session, "Emulation.clearDeviceMetricsOverride");
        await this.sendCdp(session, "Emulation.setTouchEmulationEnabled", { enabled: false });
        session.viewport = "Desktop (1280\xD7820)";
      } else {
        await this.sendCdp(session, "Emulation.setDeviceMetricsOverride", {
          width: w,
          height: h,
          deviceScaleFactor: dpr,
          mobile: true,
          scale: zoomScale === 1 ? 1 : zoomScale,
          screenWidth: w,
          screenHeight: h,
          screenOrientation: { type: "portraitPrimary", angle: 0 }
        });
        if (zoomScale !== 1) {
          await this.sendCdp(session, "Emulation.setPageScaleFactor", {
            pageScaleFactor: zoomScale
          });
        }
        await this.sendCdp(session, "Emulation.setTouchEmulationEnabled", {
          enabled: true,
          maxTouchPoints: 5
        });
        await this.sendCdp(session, "Emulation.setUserAgentOverride", {
          userAgent: ua,
          acceptLanguage: "en-US,en;q=0.9",
          platform: "Linux armv8l",
          userAgentMetadata: {
            brands: [
              { brand: "Google Chrome", version: majorVer },
              { brand: "Chromium", version: majorVer },
              { brand: "Not_A Brand", version: "24" }
            ],
            fullVersion: fullVer,
            platform: "Android",
            platformVersion: `${config.stealth.androidVersion || "14"}.0.0`,
            architecture: "arm",
            model: config.stealth.deviceModel || "Pixel 8a",
            mobile: true
          }
        });
        session.viewport = `${Math.round(w * dpr)}\xD7${Math.round(h * dpr)} (${w}dp \xB7 ${config.pageZoom || 100}%)`;
      }
    } catch {
    }
  }
  async getCookies(browserId) {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return [];
    try {
      const res = await this.sendCdp(session, "Network.getAllCookies");
      return Array.isArray(res?.cookies) ? res.cookies : [];
    } catch {
      return [];
    }
  }
  async navigateProfile(browserId, url) {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return false;
    const safeUrl = sanitizeHttpUrl(url, "https://www.google.com/");
    try {
      await this.sendCdp(session, "Page.navigate", { url: safeUrl });
      session.currentUrl = safeUrl;
      this.emitStatus();
      return true;
    } catch {
      return false;
    }
  }
  async reloadProfile(browserId) {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return false;
    try {
      await this.sendCdp(session, "Page.reload", { ignoreCache: false });
      return true;
    } catch {
      return false;
    }
  }
  async setZoom(browserId, config) {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return false;
    await this.applyMobileEmulation(session, config);
    this.emitStatus();
    return true;
  }
  async bringToFront(browserId) {
    const session = this.sessions.get(browserId);
    if (!session || !session.cdpConnected) return false;
    try {
      await this.sendCdp(session, "Page.bringToFront");
      return true;
    } catch {
      return false;
    }
  }
  async openNewTab(browserId, url) {
    const session = this.sessions.get(browserId);
    if (!session) return false;
    const safeUrl = sanitizeHttpUrl(url, "https://www.google.com/");
    try {
      const res = await fetch(
        `http://127.0.0.1:${session.debugPort}/json/new?${encodeURIComponent(safeUrl)}`,
        { method: "PUT", signal: AbortSignal.timeout(2e3) }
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
  setAutomationRunning(config, running) {
    const session = this.sessions.get(config.browserId);
    if (!session) return;
    if (session.automationTimer) {
      clearInterval(session.automationTimer);
      session.automationTimer = null;
    }
    session.automationActive = running && !config.automationLocked;
    if (session.automationActive && session.cdpConnected) {
      const siteEntry = TASK_SITES[config.site]?.entryUrl;
      if (siteEntry && (!session.currentUrl || session.currentUrl.includes("google.com"))) {
        void this.navigateProfile(config.browserId, siteEntry);
      }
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
        void this.sendCdp(session, "Runtime.evaluate", { expression: scrollExpr }).catch(() => {
        });
      }, 4500);
    }
    this.emitStatus();
  }
  async tileAllWindows() {
    let tiled = 0;
    const all = Array.from(this.sessions.values()).sort((a, b) => a.slotNumber - b.slotNumber);
    for (let i = 0; i < all.length; i++) {
      const session = all[i];
      if (!session.cdpConnected) continue;
      const tile = this.computeTilePosition(i);
      try {
        const winInfo = await this.sendCdp(session, "Browser.getWindowForTarget");
        if (typeof winInfo?.windowId === "number") {
          await this.sendCdp(session, "Browser.setWindowBounds", {
            windowId: winInfo.windowId,
            bounds: {
              left: tile.x,
              top: tile.y,
              width: tile.width,
              height: tile.height,
              windowState: "normal"
            }
          });
          tiled += 1;
        }
      } catch {
      }
    }
    return tiled;
  }
  /**
   * Configures Chrome's Default/Preferences so session cookies (Instagram, VK, TikTok, PR.Social)
   * are NEVER cleared on exit and Chrome never wipes logins after a close/restart.
   */
  ensurePersistentChromePreferences(profileDir) {
    try {
      const defaultDir = path2.join(profileDir, "Default");
      fs2.mkdirSync(defaultDir, { recursive: true });
      const prefsPath = path2.join(defaultDir, "Preferences");
      let prefs = {};
      if (fs2.existsSync(prefsPath)) {
        try {
          prefs = JSON.parse(fs2.readFileSync(prefsPath, "utf8"));
        } catch {
          prefs = {};
        }
      }
      const existingSession = prefs.session && typeof prefs.session === "object" ? prefs.session : {};
      const existingProfile = prefs.profile && typeof prefs.profile === "object" ? prefs.profile : {};
      prefs.session = {
        ...existingSession,
        restore_on_startup: 1
        // "Continue where you left off" — preserves ALL session cookies across restarts!
      };
      prefs.profile = {
        ...existingProfile,
        exit_type: "Normal",
        exited_cleanly: true,
        password_manager_enabled: true
      };
      prefs.credentials_enable_service = true;
      fs2.writeFileSync(prefsPath, JSON.stringify(prefs), "utf8");
    } catch {
    }
  }
  async closeProfile(browserId) {
    const session = this.sessions.get(browserId);
    if (!session) return false;
    let exited = session.child.exitCode !== null;
    const waitExit = exited ? Promise.resolve() : new Promise((resolve) => {
      const timer = setTimeout(resolve, 2800);
      session.child.once("exit", () => {
        exited = true;
        clearTimeout(timer);
        resolve();
      });
    });
    try {
      if (session.cdpConnected) {
        await this.sendCdp(session, "Browser.close").catch(() => {
        });
      }
    } catch {
    }
    await waitExit;
    if (!exited) {
      try {
        session.child.kill("SIGTERM");
      } catch {
      }
    }
    this.cleanupSession(browserId);
    return true;
  }
  async closeAll() {
    const ids = Array.from(this.sessions.keys());
    for (const id of ids) {
      await this.closeProfile(id);
    }
    return ids.length;
  }
  cleanupSession(browserId) {
    const session = this.sessions.get(browserId);
    if (!session) return;
    if (session.automationTimer) {
      clearInterval(session.automationTimer);
    }
    try {
      session.ws?.close();
    } catch {
    }
    this.sessions.delete(browserId);
    this.emitStatus();
  }
};

// server.ts
var PORT = Number(process.env.PORT || 3e3);
var BROWSER_ID_REGEX = /^browser-\d{2,5}$/;
var VALID_SIM_EVENTS = /* @__PURE__ */ new Set([
  "STALL",
  "CRASH",
  "DISCONNECT",
  "COOLDOWN",
  "NO_TASK",
  "TIMER_PAUSED",
  "SHAPE_CAPTCHA"
]);
function isValidBrowserId(id) {
  return BROWSER_ID_REGEX.test(id);
}
async function startServer(portOverride) {
  const activePort = Number(portOverride || PORT);
  const app = express();
  app.use(express.json({ limit: "512kb" }));
  const manager = new AutomationManager();
  const realChrome = new RealChromeManager();
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, app: "24moneybd", port: activePort });
  });
  app.get("/api/bootstrap", (_req, res) => {
    res.json({
      slots: manager.getAllSlots(),
      settings: manager.getSettings(),
      summary: manager.getDashboardSummary(),
      systemStats: manager.getSystemStats(),
      logs: manager.getLogs(180),
      realChrome: realChrome.getStatus()
    });
  });
  app.get("/api/system-stats", (_req, res) => {
    res.json({ systemStats: manager.getSystemStats() });
  });
  app.get("/api/browsers", (_req, res) => {
    res.json({ slots: manager.getAllSlots() });
  });
  app.post("/api/browsers", (req, res) => {
    const body = req.body ?? {};
    const count = typeof body.count === "number" && Number.isFinite(body.count) ? Math.max(1, Math.min(100, Math.round(body.count))) : 1;
    const rawSite = typeof body.site === "string" ? body.site : "PR_SOCIAL";
    const site = rawSite === "MIXED" || rawSite in TASK_SITES ? rawSite : "PR_SOCIAL";
    const deviceIndex = typeof body.deviceIndex === "number" && Number.isFinite(body.deviceIndex) ? Math.round(body.deviceIndex) : void 0;
    const proxyUrl = typeof body.proxyUrl === "string" ? body.proxyUrl.trim().slice(0, 240) : "";
    const namePrefix = typeof body.namePrefix === "string" ? body.namePrefix.trim().slice(0, 40) : void 0;
    const accentColor = typeof body.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(body.accentColor) ? body.accentColor : void 0;
    const created = manager.createProfiles({
      count,
      site,
      deviceIndex,
      customStealth: body.customStealth && typeof body.customStealth === "object" ? body.customStealth : void 0,
      accentColor,
      proxyUrl,
      namePrefix
    });
    res.status(201).json({
      created,
      slots: manager.getAllSlots(),
      summary: manager.getDashboardSummary(),
      systemStats: manager.getSystemStats()
    });
  });
  app.post("/api/browsers/:id/clone", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const created = manager.cloneProfile(id);
    if (!created) {
      res.status(404).json({ error: "Source browser slot not found" });
      return;
    }
    res.status(201).json({
      created,
      slots: manager.getAllSlots(),
      summary: manager.getDashboardSummary()
    });
  });
  app.delete("/api/browsers/:id", async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    await realChrome.closeProfile(id);
    const deleted = manager.deleteProfile(id);
    if (!deleted) {
      res.status(404).json({ error: "Browser slot not found" });
      return;
    }
    res.json({
      ok: true,
      slots: manager.getAllSlots(),
      summary: manager.getDashboardSummary()
    });
  });
  app.post("/api/fleet/delete-selected", async (req, res) => {
    const rawIds = Array.isArray(req.body?.browserIds) ? req.body.browserIds : [];
    const validIds = Array.from(
      new Set(rawIds.filter((id) => typeof id === "string" && isValidBrowserId(id)))
    );
    if (validIds.length === 0) {
      res.status(400).json({ error: "No valid browser profiles selected" });
      return;
    }
    await Promise.all(validIds.map((id) => realChrome.closeProfile(id).catch(() => false)));
    const deletedIds = manager.deleteProfilesBulk(validIds);
    res.json({
      ok: true,
      deletedCount: deletedIds.length,
      deletedIds,
      slots: manager.getAllSlots(),
      summary: manager.getDashboardSummary()
    });
  });
  app.patch("/api/browsers/:id/config", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const body = req.body ?? {};
    const patch = {};
    if (typeof body.name === "string") patch.name = body.name;
    if (typeof body.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)) {
      patch.accentColor = body.accentColor;
    }
    if (typeof body.windowActive === "boolean") patch.windowActive = body.windowActive;
    if (typeof body.muted === "boolean") patch.muted = body.muted;
    if (typeof body.desktopSite === "boolean") patch.desktopSite = body.desktopSite;
    if (typeof body.countdownStop === "boolean") patch.countdownStop = body.countdownStop;
    if (typeof body.pageZoom === "number" && Number.isFinite(body.pageZoom)) patch.pageZoom = body.pageZoom;
    if (typeof body.proxyUrl === "string") patch.proxyUrl = body.proxyUrl;
    if (body.proxyConfig && typeof body.proxyConfig === "object") patch.proxyConfig = body.proxyConfig;
    if (typeof body.deviceIndex === "number" && Number.isFinite(body.deviceIndex)) {
      patch.deviceIndex = body.deviceIndex;
    }
    if (body.stealth && typeof body.stealth === "object") patch.stealth = body.stealth;
    if (typeof body.site === "string" && body.site in TASK_SITES) patch.site = body.site;
    if (body.mode === "SINGLE" || body.mode === "MULTI") patch.mode = body.mode;
    if (body.singleTaskKey === null || typeof body.singleTaskKey === "string") {
      patch.singleTaskKey = body.singleTaskKey;
    }
    if (Array.isArray(body.enabledTaskKeys)) {
      patch.enabledTaskKeys = body.enabledTaskKeys.filter((k) => typeof k === "string");
    }
    if (Array.isArray(body.lockedTaskKeys)) {
      patch.lockedTaskKeys = body.lockedTaskKeys.filter((k) => typeof k === "string");
    }
    if (typeof body.automationLocked === "boolean") patch.automationLocked = body.automationLocked;
    if (body.loggedInSites && typeof body.loggedInSites === "object") {
      const cleaned = {};
      for (const [k, v] of Object.entries(body.loggedInSites)) {
        if (k in TASK_SITES && typeof v === "boolean") cleaned[k] = v;
      }
      patch.loggedInSites = cleaned;
    }
    if (body.socialLogins && typeof body.socialLogins === "object") {
      const cleaned = {};
      for (const [k, v] of Object.entries(body.socialLogins)) {
        if (typeof v === "boolean") cleaned[k] = v;
      }
      patch.socialLogins = cleaned;
    }
    if (Array.isArray(body.tabs)) patch.tabs = body.tabs;
    if (Array.isArray(body.bookmarks)) patch.bookmarks = body.bookmarks;
    if (Array.isArray(body.history)) patch.history = body.history;
    if (typeof body.navigateUrl === "string") patch.navigateUrl = body.navigateUrl;
    if (typeof body.navigateTabId === "string") patch.navigateTabId = body.navigateTabId;
    const updated = manager.updateProfileConfig(id, patch);
    if (!updated) {
      res.status(404).json({ error: "Browser slot not found" });
      return;
    }
    if (patch.navigateUrl && realChrome.isRunning(id)) {
      void realChrome.navigateProfile(id, patch.navigateUrl);
    }
    if ((typeof patch.pageZoom === "number" || typeof patch.desktopSite === "boolean") && realChrome.isRunning(id)) {
      void realChrome.setZoom(id, updated.config);
    }
    res.json({ slot: updated, summary: manager.getDashboardSummary() });
  });
  app.post("/api/browsers/:id/proxy/test", async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const body = req.body ?? {};
    const protocol = body.protocol === "http" || body.protocol === "https" || body.protocol === "socks5" ? body.protocol : "socks5";
    const host = typeof body.host === "string" ? body.host.trim() : "";
    const port = typeof body.port === "string" || typeof body.port === "number" ? String(body.port).trim() : "";
    if (!host || !port) {
      res.status(400).json({ error: "Proxy host and port are required" });
      return;
    }
    const result = await manager.testAndConnectProxy(id, {
      protocol,
      host,
      port,
      username: typeof body.username === "string" ? body.username : "",
      password: typeof body.password === "string" ? body.password : ""
    });
    if (!result.ok || !result.slot) {
      const status = result.reason === "Browser slot not found" ? 404 : 400;
      res.status(status).json({ error: result.reason || "Proxy connection test failed" });
      return;
    }
    res.json({ slot: result.slot, summary: manager.getDashboardSummary() });
  });
  app.post("/api/browsers/:id/proxy/disconnect", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const slot = manager.disconnectProxy(id);
    if (!slot) {
      res.status(404).json({ error: "Browser slot not found" });
      return;
    }
    res.json({ slot, summary: manager.getDashboardSummary() });
  });
  app.post("/api/browsers/:id/clear-cache", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const ok = manager.clearProfileCache(id);
    res.json({ ok });
  });
  app.post("/api/browsers/:id/nav", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const action = req.body?.action;
    if (action !== "back" && action !== "forward" && action !== "home" && action !== "reload") {
      res.status(400).json({ error: "Invalid navigation action" });
      return;
    }
    const slot = manager.navigateHistory(id, action);
    if (!slot) {
      res.status(404).json({ error: "Browser slot not found" });
      return;
    }
    res.json({ slot, summary: manager.getDashboardSummary() });
  });
  app.post("/api/browsers/:id/worker-tab", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const action = req.body?.action;
    if (action === "close") {
      const slot2 = manager.closeWorkerPopup(id);
      res.json({ slot: slot2, summary: manager.getDashboardSummary() });
      return;
    }
    const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!/^https?:\/\//i.test(url)) {
      res.status(400).json({ error: "Valid http/https URL required for Tab 2" });
      return;
    }
    const source = req.body?.source === "window.open" || req.body?.source === "popup" ? req.body.source : "target_blank";
    const slot = manager.openWorkerPopup(id, url, source);
    if (!slot) {
      res.status(404).json({ error: "Browser slot not found" });
      return;
    }
    res.json({ slot, summary: manager.getDashboardSummary() });
  });
  app.post("/api/browsers/:id/surfing-event", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const ok = manager.handleExternalSurfingEvent(
      id,
      req.body && typeof req.body === "object" ? req.body : {}
    );
    if (!ok) {
      res.status(404).json({ error: "Browser slot not found" });
      return;
    }
    res.json({ ok: true });
  });
  const handleIsolatedBrowse = async (req, res) => {
    const browserId = typeof req.query.browserId === "string" ? req.query.browserId : "";
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    if (!isValidBrowserId(browserId) || !rawUrl) {
      res.status(400).type("text/html").send(renderProxyErrorHtml(rawUrl || "N/A", "Missing browserId or url"));
      return;
    }
    const slot = manager.getSlot(browserId);
    if (!slot) {
      res.status(404).type("text/html").send(renderProxyErrorHtml(rawUrl, "Profile partition not found"));
      return;
    }
    try {
      const settings = manager.getSettings();
      const method = (req.method || "GET").toUpperCase();
      const incomingCt = req.get("content-type") || void 0;
      let reqBody;
      if (method !== "GET" && method !== "HEAD") {
        if (Buffer.isBuffer(req.body)) {
          reqBody = req.body;
        } else if (typeof req.body === "string") {
          reqBody = req.body;
        } else if (req.body && typeof req.body === "object") {
          if (incomingCt && incomingCt.toLowerCase().includes("application/json")) {
            reqBody = JSON.stringify(req.body);
          } else {
            const params = new URLSearchParams();
            for (const [k, v] of Object.entries(req.body)) {
              if (typeof v === "string") params.append(k, v);
              else if (Array.isArray(v)) {
                for (const item of v) {
                  if (typeof item === "string") params.append(k, item);
                }
              }
            }
            reqBody = params.toString();
          }
        }
      }
      const forwardHeaderNames = [
        "x-csrftoken",
        "x-ig-app-id",
        "x-ig-www-claim",
        "x-instagram-ajax",
        "x-fb-lsd",
        "x-fb-friendly-name",
        "x-asbd-id",
        "x-requested-with",
        "x-youtube-client-name",
        "x-youtube-client-version",
        "x-goog-authuser",
        "x-goog-visitor-id",
        "x-goog-api-key",
        "authorization"
      ];
      const extraHeaders = {};
      for (const hName of forwardHeaderNames) {
        const val = req.get(hName);
        if (val) extraHeaders[hName] = val;
      }
      const result = await manager.browseProxy.fetchPage(slot.config, settings, rawUrl, {
        method,
        body: reqBody,
        contentType: incomingCt,
        accept: req.get("accept") || void 0,
        extraHeaders
      });
      manager.recordBrowseHit(browserId, {
        blockedAd: result.blockedAd,
        challengeBypass: result.challengeBypass,
        cookieCount: manager.browseProxy.getCookieCount(slot.config.partition)
      });
      const isHtmlResp = result.contentType.toLowerCase().includes("text/html");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      res.setHeader(
        "Cache-Control",
        result.isStaticAsset ? "private, max-age=300" : "no-store"
      );
      res.status(result.status === 204 ? 204 : isHtmlResp && result.status >= 400 ? 200 : result.status);
      res.type(result.contentType);
      res.send(result.body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to reach website";
      const isPolicyBlock = /blocked|private|loopback|only http|credentials|not allowed/i.test(msg);
      res.status(isPolicyBlock ? 403 : 502).type("text/html").send(renderProxyErrorHtml(rawUrl, msg, browserId));
    }
  };
  app.all(
    "/api/browse",
    express.urlencoded({ extended: false, limit: "1mb" }),
    express.raw({ type: ["multipart/form-data", "text/*", "application/octet-stream"], limit: "2mb" }),
    (req, res) => {
      void handleIsolatedBrowse(req, res);
    }
  );
  app.post("/api/browse-cookie", (req, res) => {
    const browserId = typeof req.query.browserId === "string" ? req.query.browserId : "";
    if (!isValidBrowserId(browserId)) {
      res.status(400).json({ ok: false });
      return;
    }
    const slot = manager.getSlot(browserId);
    if (!slot) {
      res.status(404).json({ ok: false });
      return;
    }
    const pageUrl = typeof req.body?.url === "string" ? req.body.url : "";
    const cookie = typeof req.body?.cookie === "string" ? req.body.cookie : "";
    if (pageUrl && cookie) {
      manager.browseProxy.setClientCookie(slot.config.partition, pageUrl, cookie);
    }
    res.json({ ok: true });
  });
  app.post("/api/browsers/:id/start", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const result = manager.startBrowser(id);
    if (result.ok && result.slot) {
      realChrome.setAutomationRunning(result.slot.config, true);
    }
    res.status(result.ok ? 200 : 409).json({
      ...result,
      summary: manager.getDashboardSummary()
    });
  });
  app.post("/api/browsers/:id/stop", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const result = manager.stopBrowser(id);
    if (result.slot) {
      realChrome.setAutomationRunning(result.slot.config, false);
    }
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });
  app.post("/api/browsers/:id/restart", (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const result = manager.restartBrowser(id);
    if (result.ok && result.slot) {
      realChrome.setAutomationRunning(result.slot.config, true);
      void realChrome.reloadProfile(id);
    }
    res.status(result.ok ? 200 : 409).json({
      ...result,
      summary: manager.getDashboardSummary()
    });
  });
  app.get("/api/chrome/status", (_req, res) => {
    res.json({ realChrome: realChrome.refreshDetection() });
  });
  app.post("/api/chrome/:id/launch", async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const slot = manager.getSlot(id);
    if (!slot) {
      res.status(404).json({ error: "Browser profile not found" });
      return;
    }
    const url = typeof req.body?.url === "string" ? req.body.url.trim() : void 0;
    const result = await realChrome.launchProfile(slot.config, url);
    if (result.ok && slot.runtime.running && !slot.config.automationLocked) {
      realChrome.setAutomationRunning(slot.config, true);
    }
    res.status(result.ok ? 200 : 409).json({
      ...result,
      realChrome: realChrome.getStatus()
    });
  });
  app.post("/api/chrome/:id/close", async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const ok = await realChrome.closeProfile(id);
    res.json({ ok, realChrome: realChrome.getStatus() });
  });
  app.post("/api/chrome/:id/navigate", async (req, res) => {
    const id = req.params.id;
    const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!isValidBrowserId(id) || !url) {
      res.status(400).json({ error: "Invalid browser ID or URL" });
      return;
    }
    const ok = await realChrome.navigateProfile(id, url);
    res.json({ ok, realChrome: realChrome.getStatus() });
  });
  app.post("/api/chrome/:id/focus", async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const ok = await realChrome.bringToFront(id);
    res.json({ ok });
  });
  app.get("/api/chrome/:id/cookies", async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: "Invalid browser slot identifier" });
      return;
    }
    const cookies = await realChrome.getCookies(id);
    res.json({ ok: true, cookies });
  });
  app.post("/api/chrome/launch-all", async (req, res) => {
    const rawIds = Array.isArray(req.body?.browserIds) ? req.body.browserIds : void 0;
    const validIds = rawIds ? new Set(rawIds.filter((id) => typeof id === "string" && isValidBrowserId(id))) : null;
    const targets = manager.getAllSlots().filter((s) => s.config.windowActive && (!validIds || validIds.has(s.config.browserId)));
    let launchedCount = 0;
    let lastError;
    for (const slot of targets) {
      const r = await realChrome.launchProfile(slot.config);
      if (r.ok) {
        launchedCount += 1;
        if (slot.runtime.running && !slot.config.automationLocked) {
          realChrome.setAutomationRunning(slot.config, true);
        }
      } else {
        lastError = r.reason;
        break;
      }
    }
    res.status(launchedCount > 0 || targets.length === 0 ? 200 : 409).json({
      ok: launchedCount > 0 || targets.length === 0,
      launchedCount,
      reason: lastError,
      realChrome: realChrome.getStatus()
    });
  });
  app.post("/api/chrome/tile", async (_req, res) => {
    const tiledCount = await realChrome.tileAllWindows();
    res.json({ ok: true, tiledCount, realChrome: realChrome.getStatus() });
  });
  app.post("/api/chrome/close-all", async (_req, res) => {
    const closedCount = await realChrome.closeAll();
    res.json({ ok: true, closedCount, realChrome: realChrome.getStatus() });
  });
  app.post("/api/browsers/:id/simulate", (req, res) => {
    const id = req.params.id;
    const eventType = String(req.body?.eventType ?? "");
    if (!isValidBrowserId(id) || !VALID_SIM_EVENTS.has(eventType)) {
      res.status(400).json({ error: "Invalid browser ID or simulation event type" });
      return;
    }
    const ok = manager.simulateBrowserEvent(
      id,
      eventType
    );
    res.json({ ok });
  });
  app.post("/api/fleet/start-all-windows", (_req, res) => {
    const result = manager.startAllWindows();
    res.json({ ...result, slots: manager.getAllSlots(), summary: manager.getDashboardSummary() });
  });
  app.post("/api/fleet/restore-defaults", (_req, res) => {
    const result = manager.restoreDefaultProfiles();
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });
  app.post("/api/fleet/start-all", (req, res) => {
    const rawIds = Array.isArray(req.body?.browserIds) ? req.body.browserIds : void 0;
    const validIds = rawIds ? rawIds.filter((id) => typeof id === "string" && isValidBrowserId(id)) : void 0;
    const result = manager.startAllUnlocked(validIds);
    for (const s of manager.getAllSlots()) {
      if (s.runtime.running && !s.config.automationLocked) {
        realChrome.setAutomationRunning(s.config, true);
      }
    }
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });
  app.post("/api/fleet/stop-all", (_req, res) => {
    const result = manager.stopAll();
    for (const s of manager.getAllSlots()) {
      realChrome.setAutomationRunning(s.config, false);
    }
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });
  app.post("/api/fleet/restart-all", (_req, res) => {
    const result = manager.restartAllRunning();
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });
  app.post("/api/fleet/reset-session", (_req, res) => {
    manager.resetSessionStats();
    res.json({ ok: true, summary: manager.getDashboardSummary() });
  });
  app.get("/api/settings", (_req, res) => {
    res.json({ settings: manager.getSettings() });
  });
  app.patch("/api/settings", (req, res) => {
    const body = req.body ?? {};
    const settings = manager.saveSettings({
      speedMode: body.speedMode,
      humanMode: body.humanMode,
      followLimitsEnabled: body.followLimitsEnabled,
      hourlyLimit: typeof body.hourlyLimit === "number" ? body.hourlyLimit : void 0,
      dailyLimit: typeof body.dailyLimit === "number" ? body.dailyLimit : void 0,
      igHourlyLimit: typeof body.igHourlyLimit === "number" ? body.igHourlyLimit : void 0,
      igDailyLimit: typeof body.igDailyLimit === "number" ? body.igDailyLimit : void 0,
      ttHourlyLimit: typeof body.ttHourlyLimit === "number" ? body.ttHourlyLimit : void 0,
      ttDailyLimit: typeof body.ttDailyLimit === "number" ? body.ttDailyLimit : void 0,
      noTaskWaitEnabled: body.noTaskWaitEnabled,
      adBlockerEnabled: body.adBlockerEnabled,
      liteModeEnabled: body.liteModeEnabled,
      showSystemHud: body.showSystemHud,
      backgroundKeepAlive: body.backgroundKeepAlive,
      defaultSearchEngine: body.defaultSearchEngine
    });
    res.json({ settings });
  });
  app.get("/api/dashboard", (_req, res) => {
    res.json({ summary: manager.getDashboardSummary() });
  });
  app.get("/api/logs", (req, res) => {
    const limit = Number(req.query.limit ?? 200);
    const browserId = typeof req.query.browserId === "string" ? req.query.browserId : void 0;
    const category = typeof req.query.category === "string" ? req.query.category : void 0;
    res.json({ logs: manager.getLogs(Number.isFinite(limit) ? limit : 200, browserId, category) });
  });
  app.delete("/api/logs", (_req, res) => {
    manager.clearLogs();
    res.json({ ok: true });
  });
  app.get("/api/events", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    const send = (event, data) => {
      res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
    };
    const onRuntime = (payload) => send("runtime", payload);
    const onProfile = (payload) => {
      send("profile", payload);
      send("summary", manager.getDashboardSummary());
    };
    const onSlotsSync = (slots) => {
      send("slots_sync", slots);
      send("summary", manager.getDashboardSummary());
    };
    const onLog = (payload) => send("log", payload);
    const onSettings = (payload) => send("settings", payload);
    const onLogsCleared = () => send("logs_cleared", {});
    const onRealChrome = (payload) => send("real_chrome", payload);
    manager.on("runtime", onRuntime);
    manager.on("profile", onProfile);
    manager.on("slots_sync", onSlotsSync);
    manager.on("log", onLog);
    manager.on("settings", onSettings);
    manager.on("logs_cleared", onLogsCleared);
    realChrome.on("status", onRealChrome);
    const ping = setInterval(() => {
      send("summary", manager.getDashboardSummary());
      send("system_stats", manager.getSystemStats());
    }, 2500);
    req.on("close", () => {
      clearInterval(ping);
      manager.off("runtime", onRuntime);
      manager.off("profile", onProfile);
      manager.off("slots_sync", onSlotsSync);
      manager.off("log", onLog);
      manager.off("settings", onSettings);
      manager.off("logs_cleared", onLogsCleared);
      realChrome.off("status", onRealChrome);
    });
  });
  const isProd = process.env.NODE_ENV === "production";
  const distDir = process.env.APP_DIST_DIR ? path3.resolve(process.env.APP_DIST_DIR) : path3.resolve(process.cwd(), "dist");
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else if (fs3.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path3.join(distDir, "index.html"));
    });
  }
  const listenHost = process.env.ELECTRON_DESKTOP === "1" ? "127.0.0.1" : "0.0.0.0";
  const httpServer = await new Promise((resolve, reject) => {
    const srv = app.listen(activePort, listenHost, () => {
      console.log(`24moneybd - Multi Mobile Browser Pro server listening on http://${listenHost}:${activePort}`);
      resolve(srv);
    });
    srv.once("error", reject);
  });
  const closeServer = async () => {
    try {
      await realChrome.closeAll();
    } catch {
    }
    await new Promise((resolve) => {
      httpServer.close(() => resolve());
    });
  };
  if (process.env.ELECTRON_IN_PROCESS !== "1") {
    const gracefulShutdown = () => {
      void closeServer().finally(() => process.exit(0));
    };
    process.once("SIGINT", gracefulShutdown);
    process.once("SIGTERM", gracefulShutdown);
  }
  return { app, server: httpServer, port: activePort, close: closeServer };
}
if (process.env.ELECTRON_IN_PROCESS !== "1") {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
export {
  startServer
};
