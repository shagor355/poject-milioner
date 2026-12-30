import type {
  DeviceStealthProfile,
  ProfileProxyConfig,
  SiteDefinition,
  TaskSite,
} from './types.ts';

export const ACCENT_PALETTE: string[] = [
  '#38BDF8', // Electric Cyan
  '#A78BFA', // Violet Glow
  '#00F5B8', // Neon Teal
  '#F59E0B', // Luxury Amber
  '#FB7185', // Signal Rose
  '#10B981', // Neon Emerald
  '#00E5FF', // Neon Cyan Beam
  '#6366F1', // Electric Indigo
];

export const TASK_SITES: Record<TaskSite, SiteDefinition> = {
  PR_SOCIAL: {
    id: 'PR_SOCIAL',
    name: 'PR Social',
    shortName: 'PR Social',
    entryUrl: 'https://pr.social/tasks',
    secondaryUrl: 'https://pr.social/surf/view?z=360',
    accentColor: '#A78BFA',
    secondaryAccent: '#38BDF8',
    notes:
      'Supports IG Follow, IG Like, YT Subscribe, YT Comment, and PR Social Surfing (3–5s load settle, dynamic extra watch, auto-skip paused tasks left of Flag, 30s stall watchdog, 5-Tech Zero-Guess Shape Captcha Solver).',
    tasks: [
      {
        key: 'ig_follow',
        label: 'IG Follow',
        network: 'Instagram',
        description: 'Open target Instagram profile in Tab 2, tap Follow, settle, and verify on PR Social.',
        targetDomain: 'instagram.com',
      },
      {
        key: 'ig_like',
        label: 'IG Like',
        network: 'Instagram',
        description: 'Open Instagram post in Tab 2, dispatch native Like touch, settle, and confirm.',
        targetDomain: 'instagram.com',
      },
      {
        key: 'yt_subscribe',
        label: 'YT Subscribe',
        network: 'YouTube',
        description: 'Open target YouTube channel in Tab 2, tap Subscribe, close worker tab, verify.',
        targetDomain: 'youtube.com',
      },
      {
        key: 'yt_comment',
        label: 'YT Comment',
        network: 'YouTube',
        description: 'Extract exact required comment text from PR Social card, post in Tab 2, and confirm.',
        targetDomain: 'youtube.com',
      },
      {
        key: 'pr_surfing',
        label: 'PR Social Surfing',
        network: 'Surfing',
        description:
          'Surf https://pr.social/surf/view?z=360 with 3–5s load wait, dynamic extra watch, auto-skip paused, 30s watchdog, and 5-Tech Zero-Guess Shape Captcha Solver.',
        targetDomain: 'pr.social',
      },
    ],
  },
  TURBO_BONUS: {
    id: 'TURBO_BONUS',
    name: 'Turbo Boost',
    shortName: 'Turbo Boost',
    entryUrl: 'https://app.turboabonnes.com/tasks',
    accentColor: '#F59E0B',
    secondaryAccent: '#FBBF24',
    notes: 'Dedicated Instagram Follow & Like automation with cooldown detection and Countdown Stop support.',
    tasks: [
      {
        key: 'ig_follow',
        label: 'IG Follow',
        network: 'Instagram',
        description: 'Scan Turbo Boost queue for Follow tasks, execute Follow in Tab 2, and confirm reward.',
        targetDomain: 'instagram.com',
      },
      {
        key: 'ig_like',
        label: 'IG Like',
        network: 'Instagram',
        description: 'Open target Instagram post in Tab 2, perform Like, settle, close Tab 2, and verify.',
        targetDomain: 'instagram.com',
      },
    ],
  },
  AVISO: {
    id: 'AVISO',
    name: 'Aviso',
    shortName: 'Aviso',
    entryUrl: 'https://aviso.bz/tasks-youtube',
    secondaryUrl: 'https://aviso.bz/tasks-surf',
    accentColor: '#FB7185',
    secondaryAccent: '#10B981',
    notes: 'Hybrid DOM + capturePage() rendered bitmap detector for red YouTube icons, green Confirm, and blue Action buttons.',
    tasks: [
      {
        key: 'aviso_video',
        label: 'Aviso Video',
        network: 'YouTube',
        description: 'Handle aviso.bz/go/create-task, muted YouTube autoplay in Tab 2, wait full timer, confirm.',
        targetDomain: 'youtube.com',
      },
      {
        key: 'aviso_surfing',
        label: 'Aviso Surfing',
        network: 'Web Surf',
        description: 'Open Aviso surfing target in Tab 2, monitor timer + green Confirm button, close cleanly.',
        targetDomain: 'aviso.bz',
      },
    ],
  },
  SEO_FAST: {
    id: 'SEO_FAST',
    name: 'SEO-Fast',
    shortName: 'SEO-Fast',
    entryUrl: 'https://seo-fast.top/work_youtube',
    secondaryUrl: 'https://seo-fast.top/work_serf',
    accentColor: '#38BDF8',
    secondaryAccent: '#6366F1',
    notes: 'Cycles unlocked YouTube Video and Surfing queues with live timer & confirmation checks.',
    tasks: [
      {
        key: 'seofast_video',
        label: 'SEO-Fast YT Video',
        network: 'YouTube',
        description: 'Auto-play muted YouTube video in Tab 2, track countdown & confirmation check, return to Tab 1.',
        targetDomain: 'youtube.com',
      },
      {
        key: 'seofast_surfing',
        label: 'SEO-Fast Surfing',
        network: 'Web Surf',
        description: 'Open SEO-Fast surf page in Tab 2, monitor live timer and completion check, close cleanly.',
        targetDomain: 'seo-fast.top',
      },
    ],
  },
  VBOOST: {
    id: 'VBOOST',
    name: 'VBoost',
    shortName: 'VBoost',
    entryUrl: 'https://vboost.ru/cabinet/social/vk',
    accentColor: '#10B981',
    secondaryAccent: '#00F5B8',
    notes: 'Filters VK Like tasks (лайк, лайки, like) while excluding comments, music, playlists, promo, and help routes.',
    tasks: [
      {
        key: 'vboost_vk_like',
        label: 'VBoost VK Like',
        network: 'VK',
        description: 'Scan VK cabinet for eligible Like tasks, open VK target in Tab 2, click Like, confirm on Tab 1.',
        targetDomain: 'vk.com',
      },
    ],
    upcomingTasks: [
      { key: 'vboost_yt_view', label: 'YT View', network: 'YouTube', etaLabel: 'SOON' },
      { key: 'vboost_ok_like', label: 'OK Like', network: 'OK.ru', etaLabel: 'SOON' },
      { key: 'vboost_ig_view', label: 'IG View', network: 'Instagram', etaLabel: 'SOON' },
    ],
  },
  VKTARGET: {
    id: 'VKTARGET',
    name: 'VKTarget',
    shortName: 'VKTarget',
    entryUrl: 'https://vktarget.ru/list/?set_lang=EN',
    accentColor: '#38BDF8',
    secondaryAccent: '#00E5FF',
    notes: '10 individually toggleable & lockable social network tasks.',
    tasks: [
      { key: 'vktarget_vk', label: 'VK', network: 'VK', description: 'VKTarget VK likes, follows, and group joins.', targetDomain: 'vk.com' },
      { key: 'vktarget_youtube', label: 'YouTube', network: 'YouTube', description: 'VKTarget YouTube likes and subscriptions.', targetDomain: 'youtube.com' },
      { key: 'vktarget_tiktok', label: 'TikTok', network: 'TikTok', description: 'VKTarget TikTok follows and video likes.', targetDomain: 'tiktok.com' },
      { key: 'vktarget_ok', label: 'OK.ru', network: 'OK.ru', description: 'VKTarget Odnoklassniki social actions.', targetDomain: 'ok.ru' },
      { key: 'vktarget_twitter', label: 'Twitter / X', network: 'Twitter', description: 'VKTarget Twitter/X follows and likes.', targetDomain: 'x.com' },
      { key: 'vktarget_reddit', label: 'Reddit', network: 'Reddit', description: 'VKTarget Reddit upvotes and joins.', targetDomain: 'reddit.com' },
      { key: 'vktarget_quora', label: 'Quora', network: 'Quora', description: 'VKTarget Quora upvotes and space follows.', targetDomain: 'quora.com' },
      { key: 'vktarget_soundcloud', label: 'SoundCloud', network: 'SoundCloud', description: 'VKTarget SoundCloud likes and follows.', targetDomain: 'soundcloud.com' },
      { key: 'vktarget_vimeo', label: 'Vimeo', network: 'Vimeo', description: 'VKTarget Vimeo likes and follows.', targetDomain: 'vimeo.com' },
      { key: 'vktarget_telegram', label: 'Telegram', network: 'Telegram', description: 'VKTarget Telegram channel joins and views.', targetDomain: 't.me' },
    ],
  },
};

export const SITE_ORDER: TaskSite[] = [
  'PR_SOCIAL',
  'TURBO_BONUS',
  'AVISO',
  'SEO_FAST',
  'VBOOST',
  'VKTARGET',
];

export const SPEED_MODE_CONFIG = {
  FAST: {
    label: 'Fast',
    scanMs: 650,
    settleMs: 1400,
    trimBackgroundTabs: false,
    description: '650ms scan / 1400ms settle — rapid task turnover',
  },
  V13_FAST: {
    label: '13 Version Fast',
    scanMs: 950,
    settleMs: 1750,
    trimBackgroundTabs: true,
    description: '950ms scan / 1750ms settle + auto-trims background tabs',
  },
  SLOW: {
    label: 'Slow',
    scanMs: 1800,
    settleMs: 2600,
    trimBackgroundTabs: false,
    description: '1800ms scan / 2600ms settle — conservative safety cadence',
  },
} as const;

export const SOCIAL_LOGINS_CATALOG = [
  { key: 'instagram', name: 'Instagram', url: 'https://www.instagram.com/accounts/login/', color: '#E1306C' },
  { key: 'youtube', name: 'YouTube', url: 'https://m.youtube.com/', color: '#FF0000' },
  { key: 'tiktok', name: 'TikTok', url: 'https://www.tiktok.com/login', color: '#00F2EA' },
  { key: 'vk', name: 'VK', url: 'https://m.vk.com/', color: '#0077FF' },
  { key: 'ok', name: 'OK.ru', url: 'https://m.ok.ru/', color: '#EE8208' },
  { key: 'twitter', name: 'Twitter / X', url: 'https://x.com/i/flow/login', color: '#38BDF8' },
  { key: 'reddit', name: 'Reddit', url: 'https://www.reddit.com/login/', color: '#FF4500' },
  { key: 'quora', name: 'Quora', url: 'https://www.quora.com/', color: '#B92B27' },
  { key: 'soundcloud', name: 'SoundCloud', url: 'https://soundcloud.com/signin', color: '#FF5500' },
  { key: 'vimeo', name: 'Vimeo', url: 'https://vimeo.com/log_in', color: '#1AB7EA' },
  { key: 'telegram', name: 'Telegram', url: 'https://web.telegram.org/', color: '#26A5E4' },
] as const;

export function getValidTaskKeysForSite(site: TaskSite): string[] {
  return TASK_SITES[site].tasks.map((t) => t.key);
}

export function getTaskDefinition(site: TaskSite, taskKey: string) {
  return TASK_SITES[site].tasks.find((t) => t.key === taskKey) ?? null;
}

export function createEmptyProxyConfig(): ProfileProxyConfig {
  return {
    enabled: false,
    protocol: 'socks5',
    host: '',
    port: '',
    username: '',
    password: '',
    connected: false,
    exitIp: '',
    countryCode: '',
    countryFlag: '',
    latencyMs: 0,
  };
}

export const DEVICE_CATALOG: Array<{
  brand: string;
  label: string;
  model: string;
  code: string;
  w: number;
  h: number;
  dpr: number;
  ramGb: number;
  cpuCores: number;
  android: string;
  chrome: string;
  osLabel?: string;
}> = [
  { brand: 'Samsung', label: 'Galaxy A15 (411×914)', model: 'Samsung Galaxy A15', code: 'SM-A155F', w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: '14', chrome: '131.0.6778.135' },
  { brand: 'Xiaomi', label: 'Redmi 13C (411×914)', model: 'Redmi 13C', code: '23100RN82L', w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: '14', chrome: '131.0.6778.104' },
  { brand: 'Samsung', label: 'Galaxy S24 (411×914)', model: 'Samsung Galaxy S24', code: 'SM-S921B', w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: '15', chrome: '132.0.6834.120' },
  { brand: 'OnePlus', label: 'OnePlus Nord CE 4 (411×914)', model: 'OnePlus Nord CE 4', code: 'CPH2613', w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: '14', chrome: '131.0.6778.104' },
  { brand: 'vivo', label: 'vivo Y28 (411×914)', model: 'vivo Y28', code: 'V2352', w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: '14', chrome: '130.0.6723.107' },
  { brand: 'OPPO', label: 'OPPO A38 (411×914)', model: 'OPPO A38', code: 'CPH2579', w: 411, h: 914, dpr: 1.75, ramGb: 6, cpuCores: 8, android: '14', chrome: '131.0.6778.135' },
  { brand: 'realme', label: 'realme C67 (411×914)', model: 'realme C67', code: 'RMX3890', w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: '14', chrome: '130.0.6723.107' },
  { brand: 'Motorola', label: 'Moto G34 (411×914)', model: 'Motorola Moto G34', code: 'XT2363-2', w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: '14', chrome: '131.0.6778.81' },
  { brand: 'Google', label: 'Pixel 8a (412×915)', model: 'Google Pixel 8a', code: 'Pixel 8a', w: 412, h: 915, dpr: 2.0, ramGb: 8, cpuCores: 8, android: '15', chrome: '132.0.6834.120' },
  { brand: 'POCO', label: 'POCO C65 (411×914)', model: 'POCO C65', code: '2310FPCA4G', w: 411, h: 914, dpr: 1.75, ramGb: 6, cpuCores: 8, android: '14', chrome: '130.0.6723.86' },
  { brand: 'HONOR', label: 'HONOR X7b (411×914)', model: 'HONOR X7b', code: 'CLK-LX1', w: 411, h: 914, dpr: 1.75, ramGb: 8, cpuCores: 8, android: '14', chrome: '131.0.6778.104' },
  { brand: 'Nothing', label: 'CMF Phone 1 (411×914)', model: 'CMF Phone 1', code: 'A015', w: 411, h: 914, dpr: 2.0, ramGb: 8, cpuCores: 8, android: '14', chrome: '131.0.6778.135' },
  { brand: 'Samsung', label: 'Galaxy S24 Ultra (412×915)', model: 'Samsung Galaxy S24 Ultra', code: 'SM-S928B', w: 412, h: 915, dpr: 2.0, ramGb: 12, cpuCores: 8, android: '15', chrome: '132.0.6834.120' },
  { brand: 'Google', label: 'Pixel 9 Pro (412×915)', model: 'Google Pixel 9 Pro', code: 'Pixel 9 Pro', w: 412, h: 915, dpr: 2.0, ramGb: 16, cpuCores: 8, android: '15', chrome: '132.0.6834.120' },
  { brand: 'Xiaomi', label: 'Redmi Note 13 Pro (393×873)', model: 'Redmi Note 13 Pro', code: '2312DRA50G', w: 393, h: 873, dpr: 2.0, ramGb: 12, cpuCores: 8, android: '14', chrome: '131.0.6778.135' },
  { brand: 'OnePlus', label: 'OnePlus 12 (412×915)', model: 'OnePlus 12', code: 'CPH2581', w: 412, h: 915, dpr: 2.0, ramGb: 16, cpuCores: 8, android: '15', chrome: '132.0.6834.120' },
  { brand: 'Xiaomi', label: 'Xiaomi 14 (393×851)', model: 'Xiaomi 14', code: '23127PN0CG', w: 393, h: 851, dpr: 2.0, ramGb: 12, cpuCores: 8, android: '15', chrome: '132.0.6834.120' },
  { brand: 'Samsung', label: 'Galaxy A55 5G (390×844)', model: 'Samsung Galaxy A55', code: 'SM-A556B', w: 390, h: 844, dpr: 2.0, ramGb: 8, cpuCores: 8, android: '14', chrome: '131.0.6778.135' },
  { brand: 'POCO', label: 'POCO X6 Pro (393×873)', model: 'POCO X6 Pro', code: '2311DRK48G', w: 393, h: 873, dpr: 2.0, ramGb: 12, cpuCores: 8, android: '14', chrome: '131.0.6778.104' },
  { brand: 'realme', label: 'realme GT 6 (412×915)', model: 'realme GT 6', code: 'RMX3851', w: 412, h: 915, dpr: 2.0, ramGb: 12, cpuCores: 8, android: '14', chrome: '131.0.6778.135' },
  { brand: 'OPPO', label: 'OPPO Reno 11 (390×844)', model: 'OPPO Reno 11 5G', code: 'CPH2599', w: 390, h: 844, dpr: 2.0, ramGb: 12, cpuCores: 8, android: '14', chrome: '131.0.6778.104' },
  { brand: 'vivo', label: 'vivo V30 5G (390×844)', model: 'vivo V30 5G', code: 'V2318', w: 390, h: 844, dpr: 2.0, ramGb: 12, cpuCores: 8, android: '14', chrome: '131.0.6778.104' },
  { brand: 'Apple', label: 'iPhone 15 Pro (393×852)', model: 'Apple iPhone 15 Pro', code: 'iPhone16,1', w: 393, h: 852, dpr: 3.0, ramGb: 8, cpuCores: 6, android: '17.6', chrome: '131.0.6778.135', osLabel: 'iOS 17.6' },
  { brand: 'Samsung', label: 'Galaxy A34 (360×800)', model: 'Samsung Galaxy A34', code: 'SM-A346B', w: 360, h: 800, dpr: 2.0, ramGb: 6, cpuCores: 8, android: '13', chrome: '129.0.6668.100' },
];

export function buildStealthForDeviceIndex(deviceIndex: number): {
  label: string;
  stealth: DeviceStealthProfile;
} {
  const device =
    DEVICE_CATALOG[((deviceIndex % DEVICE_CATALOG.length) + DEVICE_CATALOG.length) % DEVICE_CATALOG.length];
  const majorChrome = device.chrome.split('.')[0];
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
      mutedAutoplay: true,
    },
  };
}

export interface DefaultBrowserSeed {
  slotNumber: number;
  browserId: string;
  name: string;
  partition: string;
  accentColor: string;
  site: TaskSite;
  mode: 'SINGLE' | 'MULTI';
  singleTaskKey: string | null;
  enabledTaskKeys: string[];
  lockedTaskKeys: string[];
  automationLocked: boolean;
  stealth: DeviceStealthProfile;
  proxyConfig: ProfileProxyConfig;
}

export function buildDefaultBrowserSeeds(): DefaultBrowserSeed[] {
  const siteAssignments: Array<{
    name: string;
    site: TaskSite;
    mode: 'SINGLE' | 'MULTI';
    singleTaskKey: string | null;
    enabledTaskKeys: string[];
    lockedTaskKeys: string[];
    automationLocked: boolean;
    proxy?: Partial<ProfileProxyConfig>;
  }> = [
    {
      name: 'PR Social #1',
      site: 'PR_SOCIAL',
      mode: 'MULTI',
      singleTaskKey: 'pr_surfing',
      enabledTaskKeys: ['ig_follow', 'pr_surfing'],
      lockedTaskKeys: ['yt_comment'],
      automationLocked: false,
    },
    {
      name: 'PR Social #2',
      site: 'PR_SOCIAL',
      mode: 'SINGLE',
      singleTaskKey: 'pr_surfing',
      enabledTaskKeys: ['pr_surfing'],
      lockedTaskKeys: ['ig_follow'],
      automationLocked: false,
    },
    { name: 'Turbo Boost #1', site: 'TURBO_BONUS', mode: 'MULTI', singleTaskKey: 'ig_follow', enabledTaskKeys: ['ig_follow', 'ig_like'], lockedTaskKeys: [], automationLocked: false },
    { name: 'Aviso #1', site: 'AVISO', mode: 'MULTI', singleTaskKey: 'aviso_video', enabledTaskKeys: ['aviso_video', 'aviso_surfing'], lockedTaskKeys: [], automationLocked: false },
    { name: 'SEO-Fast #1', site: 'SEO_FAST', mode: 'MULTI', singleTaskKey: 'seofast_video', enabledTaskKeys: ['seofast_video', 'seofast_surfing'], lockedTaskKeys: [], automationLocked: false },
    { name: 'VBoost #1', site: 'VBOOST', mode: 'SINGLE', singleTaskKey: 'vboost_vk_like', enabledTaskKeys: ['vboost_vk_like'], lockedTaskKeys: [], automationLocked: false },
    { name: 'VKTarget #1', site: 'VKTARGET', mode: 'MULTI', singleTaskKey: 'vktarget_vk', enabledTaskKeys: ['vktarget_vk', 'vktarget_youtube', 'vktarget_telegram'], lockedTaskKeys: ['vktarget_tiktok', 'vktarget_twitter'], automationLocked: false },
    { name: 'PR Social #3', site: 'PR_SOCIAL', mode: 'MULTI', singleTaskKey: 'yt_subscribe', enabledTaskKeys: ['yt_subscribe', 'yt_comment'], lockedTaskKeys: [], automationLocked: true },
    { name: 'Turbo Boost #2', site: 'TURBO_BONUS', mode: 'SINGLE', singleTaskKey: 'ig_like', enabledTaskKeys: ['ig_like'], lockedTaskKeys: ['ig_follow'], automationLocked: false },
    { name: 'Aviso #2', site: 'AVISO', mode: 'SINGLE', singleTaskKey: 'aviso_video', enabledTaskKeys: ['aviso_video'], lockedTaskKeys: ['aviso_surfing'], automationLocked: false },
    { name: 'SEO-Fast #2', site: 'SEO_FAST', mode: 'SINGLE', singleTaskKey: 'seofast_surfing', enabledTaskKeys: ['seofast_surfing'], lockedTaskKeys: [], automationLocked: false },
    { name: 'VBoost #2', site: 'VBOOST', mode: 'SINGLE', singleTaskKey: 'vboost_vk_like', enabledTaskKeys: ['vboost_vk_like'], lockedTaskKeys: [], automationLocked: true },
    { name: 'VKTarget #2', site: 'VKTARGET', mode: 'MULTI', singleTaskKey: 'vktarget_youtube', enabledTaskKeys: ['vktarget_youtube', 'vktarget_reddit', 'vktarget_vimeo'], lockedTaskKeys: ['vktarget_ok'], automationLocked: false },
    { name: 'PR Social #4', site: 'PR_SOCIAL', mode: 'MULTI', singleTaskKey: 'ig_follow', enabledTaskKeys: ['ig_follow', 'ig_like', 'pr_surfing'], lockedTaskKeys: [], automationLocked: false },
    { name: 'Aviso #3', site: 'AVISO', mode: 'MULTI', singleTaskKey: 'aviso_video', enabledTaskKeys: ['aviso_video', 'aviso_surfing'], lockedTaskKeys: [], automationLocked: false },
    { name: 'Turbo Boost #3', site: 'TURBO_BONUS', mode: 'MULTI', singleTaskKey: 'ig_follow', enabledTaskKeys: ['ig_follow', 'ig_like'], lockedTaskKeys: [], automationLocked: false },
    { name: 'SEO-Fast #3', site: 'SEO_FAST', mode: 'MULTI', singleTaskKey: 'seofast_video', enabledTaskKeys: ['seofast_video', 'seofast_surfing'], lockedTaskKeys: [], automationLocked: false },
    { name: 'VKTarget #3', site: 'VKTARGET', mode: 'MULTI', singleTaskKey: 'vktarget_telegram', enabledTaskKeys: ['vktarget_vk', 'vktarget_soundcloud', 'vktarget_telegram'], lockedTaskKeys: [], automationLocked: false },
    { name: 'VBoost #3', site: 'VBOOST', mode: 'SINGLE', singleTaskKey: 'vboost_vk_like', enabledTaskKeys: ['vboost_vk_like'], lockedTaskKeys: [], automationLocked: false },
    { name: 'PR Social #5', site: 'PR_SOCIAL', mode: 'SINGLE', singleTaskKey: 'yt_comment', enabledTaskKeys: ['yt_comment'], lockedTaskKeys: ['ig_follow', 'ig_like'], automationLocked: true },
  ];

  return siteAssignments.map((assignment, idx) => {
    const slotNumber = idx + 1;
    const padded = String(slotNumber).padStart(2, '0');
    const browserId = `browser-${padded}`;
    const { stealth } = buildStealthForDeviceIndex(idx);
    const proxyConfig: ProfileProxyConfig = {
      ...createEmptyProxyConfig(),
      ...(assignment.proxy ?? {}),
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
      proxyConfig,
    };
  });
}
