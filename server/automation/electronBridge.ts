import type { DeviceStealthProfile, VisualDetectionBox } from '../../shared/types.ts';

/**
 * Electron / Chromium Native Integration Specification & Runtime Adapter.
 * Defines the exact partition-isolated WebContents contracts for:
 *  - persist:browser-01 .. persist:browser-20 session isolation
 *  - Two-Tab Worker interception (setWindowOpenHandler -> internal Tab 2)
 *  - Trusted native input dispatch (webContents.sendInputEvent / CDP Input.dispatchTouchEvent)
 *  - webContents.capturePage() bitmap visual fallback scanning (Aviso RGB detector)
 *  - webRequest.onBeforeRequest ad/tracker blocking & Lite Data Saver filters
 */

export interface NativeInputPoint {
  x: number;
  y: number;
  jitterX: number;
  jitterY: number;
}

export const AD_TRACKER_URL_PATTERNS: readonly string[] = [
  '*://*.doubleclick.net/*',
  '*://*.googlesyndication.com/*',
  '*://*.google-analytics.com/*',
  '*://*.googletagmanager.com/*',
  '*://mc.yandex.ru/*',
  '*://an.yandex.ru/*',
  '*://*.facebook.net/*',
  '*://*.adnxs.com/*',
  '*://*.taboola.com/*',
  '*://*.outbrain.com/*',
  '*://*.popads.net/*',
  '*://*.propellerads.com/*',
];

export const VBOOST_ALLOWED_LIKE_KEYWORDS = ['лайк', 'лайки', 'like'] as const;

export const VBOOST_EXCLUDED_KEYWORDS = [
  'коммент',
  'comment',
  'музык',
  'music',
  'плейлист',
  'playlist',
  'помощ',
  'help',
  'promo',
  'промо',
  'partner',
  'партнер',
  'reklama',
  'реклам',
  'support',
  'поддержк',
] as const;

export function isVBoostTaskEligible(taskText: string, href: string): {
  eligible: boolean;
  reason?: string;
} {
  const combined = `${taskText} ${href}`.toLowerCase();
  for (const excluded of VBOOST_EXCLUDED_KEYWORDS) {
    if (combined.includes(excluded)) {
      return { eligible: false, reason: `Excluded route/keyword matched: "${excluded}"` };
    }
  }
  const matchesLike = VBOOST_ALLOWED_LIKE_KEYWORDS.some((kw) => combined.includes(kw));
  if (!matchesLike) {
    return { eligible: false, reason: 'Does not match VK Like keywords (лайк / лайки / like)' };
  }
  return { eligible: true };
}

export function buildStealthPreloadScript(stealth: DeviceStealthProfile): string {
  return [
    `Object.defineProperty(navigator, 'webdriver', { get: () => false });`,
    `Object.defineProperty(navigator, 'platform', { get: () => 'Linux armv8l' });`,
    `Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });`,
    `Object.defineProperty(window, 'devicePixelRatio', { get: () => ${stealth.dpr} });`,
  ].join('\n');
}

export function computeHumanTouchPoint(
  baseX: number,
  baseY: number,
  humanMode: boolean,
  viewportWidth: number,
  viewportHeight: number
): NativeInputPoint {
  const jitterX = humanMode ? Math.round((Math.random() - 0.5) * 14) : 0;
  const jitterY = humanMode ? Math.round((Math.random() - 0.5) * 10) : 0;
  return {
    x: Math.max(12, Math.min(viewportWidth - 12, Math.round(baseX + jitterX))),
    y: Math.max(12, Math.min(viewportHeight - 12, Math.round(baseY + jitterY))),
    jitterX,
    jitterY,
  };
}

/**
 * Simulated bitmap scan matching Electron webContents.capturePage().toBitmap()
 * RGB thresholds for Aviso's bright-red YouTube icons (#E62117 / R>200, G<65, B<65),
 * green Confirm ("Подтвердить просмотр") buttons, and blue Action ("Открыть видео" /
 * "Приступить к выполнению") buttons.
 */
export function scanAvisoBitmapVisualFallback(
  stage: 'SCAN' | 'ACTION' | 'CONFIRM',
  taskType: 'aviso_video' | 'aviso_surfing'
): VisualDetectionBox[] {
  const boxes: VisualDetectionBox[] = [];

  if (taskType === 'aviso_video') {
    boxes.push({
      id: 'yt-red-icon-1',
      kind: 'RED_YT_ICON',
      label: 'Red YouTube Task Icon (RGB 230,33,23)',
      x: 18,
      y: 192,
      width: 28,
      height: 22,
      confidence: 0.98,
    });
  }

  if (stage === 'ACTION' || stage === 'SCAN') {
    boxes.push({
      id: 'blue-action-btn',
      kind: 'BLUE_ACTION',
      label: taskType === 'aviso_video' ? 'Открыть видео' : 'Приступить к выполнению',
      x: 56,
      y: 234,
      width: 196,
      height: 36,
      confidence: 0.96,
    });
  }

  if (stage === 'CONFIRM') {
    boxes.push({
      id: 'green-confirm-btn',
      kind: 'GREEN_CONFIRM',
      label: 'Подтвердить просмотр',
      x: 56,
      y: 234,
      width: 210,
      height: 36,
      confidence: 0.99,
    });
  }

  return boxes;
}
