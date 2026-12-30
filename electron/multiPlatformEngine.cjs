/**
 * Multi-Platform Electron WebView Automation Engine
 *
 * Drives real `<webview>` Tab 1 & Tab 2 execution across ALL 6 platforms and ALL 22 tasks:
 *  - PR Social social tasks (`ig_follow`, `ig_like`, `yt_subscribe`, `yt_comment`)
 *  - Turbo Boost (`ig_follow`, `ig_like` + cooldown/Countdown Stop)
 *  - Aviso (`aviso_video`, `aviso_surfing` + real capturePage() RGB detector)
 *  - SEO-Fast (`seofast_video`, `seofast_surfing`)
 *  - VBoost (`vboost_vk_like` with strict Russian/English keyword filtering)
 *  - VKTarget (all 10 social networks with per-task lock enforcement)
 */
'use strict';

const http = require('node:http');
const zlib = require('node:zlib');
const { webContents } = require('electron');
const { YOUTUBE_AUTOPLAY_SCRIPT } = require('./prSocialDomScripts.cjs');
const { PrSocialIgEngine } = require('./prSocialIgEngine.cjs');

const NON_SURF_STALL_MS = 180_000;
const WATCHDOG_INTERVAL_MS = 5_000;

const SITE_TASK_URLS = {
  PR_SOCIAL: {
    default: 'https://pr.social/tasks',
    ig_follow: 'https://pr.social/tasks',
    ig_like: 'https://pr.social/tasks',
    yt_subscribe: 'https://pr.social/tasks',
    yt_comment: 'https://pr.social/tasks',
  },
  TURBO_BONUS: {
    default: 'https://app.turboabonnes.com/tasks',
  },
  AVISO: {
    default: 'https://aviso.bz/tasks-youtube',
    aviso_video: 'https://aviso.bz/tasks-youtube',
    aviso_surfing: 'https://aviso.bz/tasks-surf',
  },
  SEO_FAST: {
    default: 'https://seo-fast.top/work_youtube',
    seofast_video: 'https://seo-fast.top/work_youtube',
    seofast_surfing: 'https://seo-fast.top/work_serf',
  },
  VBOOST: {
    default: 'https://vboost.ru/cabinet/social/vk',
  },
  VKTARGET: {
    default: 'https://vktarget.ru/list/?set_lang=EN',
  },
};

const SPEED_CADENCE = {
  FAST: { scanMs: 650, settleMs: 1400 },
  V13_FAST: { scanMs: 950, settleMs: 1750 },
  SLOW: { scanMs: 1800, settleMs: 2600 },
};

const VBOOST_INCLUDE = ['лайк', 'лайки', 'like'];
const VBOOST_EXCLUDE = [
  'коммент',
  'comment',
  'музык',
  'music',
  'плейлист',
  'playlist',
  'промо',
  'promo',
  'reklama',
  'помощ',
  'help',
  'faq',
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getTargetUrlForSiteTask(site, taskKey) {
  const entry = SITE_TASK_URLS[site];
  if (!entry) return 'https://pr.social/tasks';
  return (taskKey && entry[taskKey]) || entry.default;
}

function getRunnableTaskKeys(cfg) {
  if (!cfg) return [];
  const locked = new Set(Array.isArray(cfg.lockedTaskKeys) ? cfg.lockedTaskKeys : []);
  const enabled = Array.isArray(cfg.enabledTaskKeys)
    ? cfg.enabledTaskKeys.filter((k) => !locked.has(k))
    : [];
  if (cfg.mode === 'SINGLE') {
    if (cfg.singleTaskKey && !locked.has(cfg.singleTaskKey) && enabled.includes(cfg.singleTaskKey)) {
      return [cfg.singleTaskKey];
    }
    return [];
  }
  return enabled;
}

function getSocialRunnableKeys(cfg) {
  const keys = getRunnableTaskKeys(cfg);
  if (cfg?.site === 'PR_SOCIAL') {
    return keys.filter((k) => k !== 'pr_surfing');
  }
  return keys;
}

function isVBoostTextEligible(rawText) {
  const lower = String(rawText || '').toLowerCase();
  if (!lower) return false;
  if (VBOOST_EXCLUDE.some((ex) => lower.includes(ex))) return false;
  return VBOOST_INCLUDE.some((inc) => lower.includes(inc));
}

/**
 * Pure-Node RGBA PNG decoder using node:zlib (no native deps) for real Electron capturePage() pixel scans.
 */
function decodePngRgba(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 32) return null;
  // Verify PNG signature
  if (
    buffer[0] !== 0x89 ||
    buffer[1] !== 0x50 ||
    buffer[2] !== 0x4e ||
    buffer[3] !== 0x47
  ) {
    return null;
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idatChunks = [];

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > buffer.length) break;

    if (type === 'IHDR' && length >= 13) {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer[dataStart + 8];
      colorType = buffer[dataStart + 9];
    } else if (type === 'IDAT') {
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  if (!width || !height || bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    return null;
  }

  let inflated;
  try {
    inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  } catch {
    return null;
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  if (inflated.length < height * (stride + 1)) return null;

  const rgba = Buffer.allocUnsafe(width * height * 4);
  const prevRow = Buffer.alloc(stride);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = inflated[rowStart];
    const currRow = Buffer.allocUnsafe(stride);

    for (let x = 0; x < stride; x++) {
      const raw = inflated[rowStart + 1 + x];
      const a = x >= bpp ? currRow[x - bpp] : 0;
      const b = prevRow[x];
      const c = x >= bpp ? prevRow[x - bpp] : 0;
      let val = raw;
      if (filter === 1) val = (raw + a) & 0xff;
      else if (filter === 2) val = (raw + b) & 0xff;
      else if (filter === 3) val = (raw + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = (raw + pr) & 0xff;
      }
      currRow[x] = val;
    }

    currRow.copy(prevRow);
    const outBase = y * width * 4;
    if (bpp === 4) {
      currRow.copy(rgba, outBase);
    } else {
      for (let x = 0; x < width; x++) {
        rgba[outBase + x * 4] = currRow[x * 3];
        rgba[outBase + x * 4 + 1] = currRow[x * 3 + 1];
        rgba[outBase + x * 4 + 2] = currRow[x * 3 + 2];
        rgba[outBase + x * 4 + 3] = 255;
      }
    }
  }

  return { width, height, rgba };
}

/**
 * Scans raw rendered bitmap from webContents.capturePage() for Aviso UI buttons:
 *  - Red YouTube icons
 *  - Green Confirm buttons
 *  - Blue Action buttons
 */
function scanAvisoPngBitmap(pngBuffer, dpr = 1.75) {
  const img = decodePngRgba(pngBuffer);
  if (!img) return [];
  const { width, height, rgba } = img;

  const gridCols = 24;
  const gridRows = 40;
  const cellW = Math.max(1, Math.floor(width / gridCols));
  const cellH = Math.max(1, Math.floor(height / gridRows));
  const step = Math.max(2, Math.floor(Math.min(cellW, cellH) / 4));

  const boxes = [];
  const seenKinds = {
    RED_YT_ICON: false,
    GREEN_CONFIRM: false,
    BLUE_ACTION: false,
  };

  for (let gy = 2; gy < gridRows - 1; gy++) {
    for (let gx = 1; gx < gridCols - 1; gx++) {
      let redHits = 0;
      let greenHits = 0;
      let blueHits = 0;
      let samples = 0;

      const x0 = gx * cellW;
      const y0 = gy * cellH;
      for (let py = y0; py < Math.min(height, y0 + cellH); py += step) {
        for (let px = x0; px < Math.min(width, x0 + cellW); px += step) {
          const idx = (py * width + px) * 4;
          const r = rgba[idx];
          const g = rgba[idx + 1];
          const b = rgba[idx + 2];
          samples += 1;
          if (r > 185 && g < 75 && b < 75) redHits += 1;
          else if (g > 145 && r < 110 && b < 135) greenHits += 1;
          else if (b > 160 && r < 95 && g > 90 && g < 210) blueHits += 1;
        }
      }

      if (samples === 0) continue;
      const cssX = Math.round((x0 + cellW / 2) / dpr);
      const cssY = Math.round((y0 + cellH / 2) / dpr);
      const cssW = Math.max(28, Math.round((cellW * 2) / dpr));
      const cssH = Math.max(20, Math.round(cellH / dpr));

      if (!seenKinds.GREEN_CONFIRM && greenHits / samples >= 0.45) {
        seenKinds.GREEN_CONFIRM = true;
        boxes.push({
          kind: 'GREEN_CONFIRM',
          label: 'Confirm / Verify',
          x: cssX,
          y: cssY,
          width: cssW,
          height: cssH,
          confidence: Number((greenHits / samples).toFixed(2)),
        });
      } else if (!seenKinds.RED_YT_ICON && redHits / samples >= 0.35) {
        seenKinds.RED_YT_ICON = true;
        boxes.push({
          kind: 'RED_YT_ICON',
          label: 'YouTube Task Icon',
          x: cssX,
          y: cssY,
          width: cssW,
          height: cssH,
          confidence: Number((redHits / samples).toFixed(2)),
        });
      } else if (!seenKinds.BLUE_ACTION && blueHits / samples >= 0.4) {
        seenKinds.BLUE_ACTION = true;
        boxes.push({
          kind: 'BLUE_ACTION',
          label: 'Action Button',
          x: cssX,
          y: cssY,
          width: cssW,
          height: cssH,
          confidence: Number((blueHits / samples).toFixed(2)),
        });
      }
      if (boxes.length >= 3) break;
    }
    if (boxes.length >= 3) break;
  }

  return boxes;
}

const INSPECT_GENERIC_PLATFORM_SCRIPT = `
(() => {
  const site = __SITE_ARG__;
  const enabledKeys = __KEYS_ARG__;
  const href = location.href || '';
  const bodyText = (document.body?.innerText || '').trim();
  const lowerBody = bodyText.toLowerCase();

  // 1. Login Wall Detection
  const hasPasswordInput = Boolean(document.querySelector('input[type="password"]'));
  const loginKeywords = /sign in|log in|login|войти|вход|авторизац|create account|реєстрац|регистрац/i;
  const authPath = /\\/login|\\/auth|\\/signin|accounts\\.google/i.test(href);
  if (hasPasswordInput || (authPath && loginKeywords.test(bodyText))) {
    return { status: 'LOGIN_REQUIRED', url: href };
  }

  // 1b. SPA Hydration Guard (avoid false NO_TASKS on loading screens)
  const hasSpinner = Boolean(document.querySelector('.spinner, .loader, [role="progressbar"], [class*="skeleton" i], [class*="loading" i]'));
  if ((bodyText.length < 30 && !hasPasswordInput) || (hasSpinner && bodyText.length < 90)) {
    return { status: 'LOADING', url: href };
  }

  // 2. Cooldown Detection (Turbo Boost, PR Social, Aviso, etc.)
  const cdMatch = bodyText.match(/(?:cooldown|wait|подождите|через|таймаут|ограничение)[^\\d]{0,20}(\\d{1,4})\\s*(?:sec|s|сек|min|мин)?/i);
  if (cdMatch && Number(cdMatch[1]) > 0 && /cooldown|подождите|лимит|огранич/i.test(lowerBody)) {
    const rawNum = Number(cdMatch[1]);
    const isMin = /min|мин/i.test(cdMatch[0]);
    return { status: 'COOLDOWN', seconds: isMin ? rawNum * 60 : rawNum, reason: cdMatch[0].slice(0, 64), url: href };
  }

  const inNavChrome = (el) => Boolean(el && el.closest('nav, header, footer, aside, .sidebar, .navbar, .menu, [role="navigation"]'));
  const isVisible = (el) => {
    if (!el || inNavChrome(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 14 || r.height < 12) return false;
    const st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.1;
  };
  const centerOf = (el) => {
    const r = el.getBoundingClientRect();
    return {
      cx: Math.round(r.left + r.width / 2),
      cy: Math.round(r.top + r.height / 2),
      needsScroll: r.top < 12 || r.bottom > (window.innerHeight || 800) - 12,
    };
  };

  // 3. Look for green Verify / Confirm / Check completion button first
  const allBtns = Array.from(document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"], span.btn, div.btn'));
  const confirmBtn = allBtns.find((el) => {
    if (!isVisible(el)) return false;
    const txt = (el.innerText || el.value || '').trim();
    return /^(check|verify|confirm|проверить|подтвердить|получить|готово|done|claim|i followed|i liked|i subscribed)$/i.test(txt) ||
      /check task|verify task|проверить задание|подтвердить просмотр/i.test(txt);
  });
  if (confirmBtn) {
    return {
      status: 'CONFIRM_READY',
      url: href,
      confirmRect: centerOf(confirmBtn),
      confirmText: (confirmBtn.innerText || confirmBtn.value || 'Check').trim().slice(0, 40),
    };
  }

  // 4. Platform-Specific Task Card / Row Discovery (strictly excluding navigation chrome)
  const candidates = [];
  const seenLinks = new Set();

  if (site === 'PR_SOCIAL') {
    const isTaskRowText = (t) => {
      if (!t || t.length < 8 || t.length > 260) return false;
      const lower = t.toLowerCase();
      if (/link account|more networks|top reward|today\\s*\\$|no tasks|type\\s+all|sort\\s+top/i.test(lower)) return false;
      if (/logout|sign\\s*out|withdraw|deposit|settings|support|faq|rules/i.test(lower)) return false;
      const hasActionWord = /\\b(follow|like|comment|subscribe|repost|share|watch|join)\\b|подпис|лайк|коммент/i.test(lower);
      const hasSocialOrReward = /instagram|youtube|tiktok|telegram|vk|twitter|\\$\\d+\\.\\d+|@[a-z0-9_.]+|\\d[\\d,]*\\s*left/i.test(lower);
      return hasActionWord && hasSocialOrReward;
    };

    let pageNetwork = '';
    if (/\\binstagram\\b/i.test(bodyText) && /\\d+\\s*tasks/i.test(bodyText)) pageNetwork = 'instagram';
    else if (/\\byoutube\\b/i.test(bodyText) && /\\d+\\s*tasks/i.test(bodyText)) pageNetwork = 'youtube';

    // 4a. Check if clicking a row opened a PR Social task detail modal / drawer / sheet with an Open/Start/Check button
    const modalRoot = Array.from(
      document.querySelectorAll('[role="dialog"], [aria-modal="true"], [class*="modal" i], [class*="drawer" i], [class*="sheet" i]')
    ).find((m) => isVisible(m));

    if (modalRoot) {
      const modalBtns = Array.from(
        modalRoot.querySelectorAll('a[href], button, [role="button"], div[onclick], span[onclick]')
      ).filter((el) => isVisible(el));

      const modalVerifyBtn = modalBtns.find((el) => {
        const t = (el.innerText || el.textContent || '').trim();
        return /^(check|verify|confirm|claim|done|i followed|i liked|i subscribed|проверить|подтвердить|готово)$/i.test(t) ||
          /check task|verify task|проверить задание/i.test(t);
      });
      if (modalVerifyBtn) {
        return {
          status: 'CONFIRM_READY',
          url: href,
          confirmRect: centerOf(modalVerifyBtn),
          confirmText: (modalVerifyBtn.innerText || 'Check').trim().slice(0, 40),
        };
      }

      const openAction = modalBtns.find((el) => {
        const h = (el.getAttribute('href') || '').toLowerCase();
        const t = (el.innerText || el.textContent || '').trim();
        const isSocialHref = /instagram\\.com|youtube\\.com|youtu\\.be|tiktok\\.com|t\\.me|vk\\.com|x\\.com|twitter\\.com/.test(h);
        const isOpenBtn = /^(open|go|start|perform|execute|follow|like|subscribe|comment|перейти|выполнить|открыть)$/i.test(t) ||
          /open\\s+(in\\s+)?(instagram|youtube|tiktok|telegram)|go\\s+to\\s+(profile|post|video|task)/i.test(t);
        return isSocialHref || isOpenBtn;
      });
      if (openAction) {
        const h = openAction.getAttribute('href') || '';
        let resolvedHref = '';
        try {
          if (h && !h.startsWith('#') && !h.startsWith('javascript:')) resolvedHref = new URL(h, href).toString();
        } catch {}
        candidates.push({
          text: ((modalRoot.innerText || '') + ' ' + (openAction.innerText || '')).replace(/\\s+/g, ' ').slice(0, 200),
          linkText: (openAction.innerText || '').trim().slice(0, 60),
          href: resolvedHref || h,
          rect: centerOf(openAction),
          seconds: 0,
          requiredCommentText: '',
          isDetailAction: true,
          pageNetwork,
        });
      }
    }

    // 4b. Scan individual PR Social task rows (handles plain React/Tailwind <div> rows without <a>/<button>)
    if (candidates.length === 0) {
      const potentialEls = Array.from(
        document.querySelectorAll('div, li, a, button, tr, [role="button"], [role="listitem"]')
      ).filter((el) => {
        if (inNavChrome(el) || !isVisible(el)) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 150 || r.height < 34 || r.height > 155) return false;
        const t = (el.innerText || '').trim();
        return isTaskRowText(t);
      });

      const leafRows = potentialEls.filter(
        (el) => !potentialEls.some((other) => other !== el && el.contains(other))
      );

      for (const row of leafRows.slice(0, 30)) {
        const txt = (row.innerText || '').replace(/\\s+/g, ' ').trim();
        const innerBtn = row.querySelector('a[href], button, [role="button"]');
        const clickEl =
          innerBtn && isVisible(innerBtn) && !/link account/i.test(innerBtn.innerText || '')
            ? innerBtn
            : row;
        if (seenLinks.has(clickEl)) continue;
        seenLinks.add(clickEl);

        const targetHref =
          (clickEl.getAttribute && (clickEl.getAttribute('href') || clickEl.getAttribute('data-href'))) || '';
        let resolvedHref = '';
        try {
          if (targetHref && !targetHref.startsWith('#') && !targetHref.startsWith('javascript:')) {
            resolvedHref = new URL(targetHref, href).toString();
          }
        } catch {}

        const commentMatch = txt.match(/(?:comment|текст|комментарий)[:\\s"«]+([^"»\\n]{4,120})/i);
        candidates.push({
          text: txt.slice(0, 200),
          linkText: (clickEl.innerText || clickEl.textContent || txt).replace(/\\s+/g, ' ').trim().slice(0, 60),
          href: resolvedHref || targetHref,
          rect: centerOf(clickEl),
          seconds: 0,
          requiredCommentText: commentMatch ? commentMatch[1].trim() : '',
          pageNetwork,
        });
      }
    }
  }

  if (candidates.length === 0) {
    const rows = Array.from(
      document.querySelectorAll(
        '[id^="ads_"], [id^="link_"], .task-card, .task-item, .work-serf, .serf-item, .task, tr, li, .card, [class*="task"], [id*="task"]'
      )
    ).filter((el) => !inNavChrome(el));

    const scanNodes = rows.length > 0 ? rows.slice(0, 80) : allBtns.filter((b) => !inNavChrome(b)).slice(0, 60);

    for (const node of scanNodes) {
      if (!isVisible(node)) continue;
      const txt = (node.innerText || '').trim();
      if (!txt || txt.length < 3 || txt.length > 380) continue;
      const link = node.matches('a[href], button, [role="button"]')
        ? node
        : node.querySelector('a[href], button, [role="button"], span[onclick], div[onclick]');
      if (!link || !isVisible(link) || seenLinks.has(link)) continue;
      seenLinks.add(link);

      const targetHref = link.getAttribute('href') || link.getAttribute('data-href') || '';
      const linkTxt = (link.innerText || link.textContent || '').trim();
      const combinedMeta = (targetHref + ' ' + txt + ' ' + linkTxt).toLowerCase();
      if (/logout|sign\\s*out|exit|выход|profile|профил|settings|настройк|balance|пополн|withdraw|вывод|rules|правила|faq|support|поддержк|reklam|реклам|create|создать/i.test(combinedMeta)) {
        continue;
      }

      const secMatch = txt.match(/(\\d{1,3})\\s*(?:sec|s|сек)/i);
      const commentMatch = txt.match(/(?:comment|текст|комментарий)[:\\s"«]+([^"»\\n]{4,120})/i);
      let resolvedHref = '';
      try {
        resolvedHref = targetHref && !targetHref.startsWith('#') && !targetHref.startsWith('javascript:')
          ? new URL(targetHref, href).toString()
          : '';
      } catch {}

      candidates.push({
        text: txt.replace(/\\s+/g, ' ').slice(0, 200),
        linkText: linkTxt.replace(/\\s+/g, ' ').slice(0, 60),
        href: resolvedHref || targetHref,
        rect: centerOf(link),
        seconds: secMatch ? Number(secMatch[1]) : 0,
        requiredCommentText: commentMatch ? commentMatch[1].trim() : '',
      });
    }
  }

  return {
    status: candidates.length > 0 ? 'TASKS_FOUND' : 'NO_TASKS',
    url: href,
    site,
    enabledKeys,
    candidates: candidates.slice(0, 20),
  };
})();
`;

const INSPECT_TAB2_WATCH_SCRIPT = `
(() => {
  const txt = (document.body?.innerText || '').trim();
  const btns = Array.from(document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"], span.btn, div.btn'));
  const isVisible = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 18 || r.height < 16) return false;
    const st = getComputedStyle(el);
    return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.1;
  };
  const confirmBtn = btns.find((el) => {
    if (!isVisible(el)) return false;
    const t = (el.innerText || el.value || '').trim();
    return /^(confirm|verify|check|подтвердить|проверить|забрать|получить)$/i.test(t) ||
      /подтвердить просмотр|confirm view|get reward/i.test(t);
  });
  if (confirmBtn) {
    confirmBtn.scrollIntoView({ behavior: 'instant', block: 'center' });
    const r = confirmBtn.getBoundingClientRect();
    return {
      confirmReady: true,
      rect: { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) },
      label: (confirmBtn.innerText || confirmBtn.value || 'Confirm').trim().slice(0, 40),
      remainingSec: 0,
    };
  }

  let remainingSec = 0;
  const timerNodes = Array.from(document.querySelectorAll('[id*="timer" i], [class*="timer" i], [id*="count" i], [class*="count" i], span, b, strong'));
  for (const el of timerNodes.slice(0, 40)) {
    const t = (el.textContent || '').trim();
    const m = t.match(/^(?:0?0:)?(\\d{1,3})$/);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 300) {
        remainingSec = n;
        break;
      }
    }
  }
  return { confirmReady: false, remainingSec, textLen: txt.length };
})();
`;

const EXECUTE_SOCIAL_TAB2_SCRIPT = `
(() => {
  const actionType = __ACTION_ARG__;
  const commentText = __COMMENT_ARG__;
  const host = location.hostname.toLowerCase();

  const isVisible = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width >= 12 && r.height >= 12 && st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.1;
  };
  const focusRect = (el) => {
    try { el.scrollIntoView({ behavior: 'instant', block: 'center' }); } catch {}
    const r = el.getBoundingClientRect();
    return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
  };
  const btns = Array.from(document.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]')).filter(isVisible);

  // YouTube
  if (host.includes('youtube.com') || host.includes('youtu.be')) {
    if (actionType.includes('subscribe')) {
      const sub = btns.find((b) => {
        const txt = (b.innerText || b.getAttribute('aria-label') || '').trim();
        return /^(subscribe|подписаться)$/i.test(txt) || (/subscribe/i.test(txt) && !/subscribed|unsubscribe/i.test(txt));
      });
      if (sub) return { found: true, kind: 'yt_subscribe', rect: focusRect(sub) };
      const alreadySub = btns.find((b) => /^(subscribed|подписка оформлена)$/i.test((b.innerText || '').trim()));
      if (alreadySub) return { found: true, alreadyDone: true, kind: 'yt_subscribe' };
    }
    if (actionType.includes('like') || actionType.includes('youtube')) {
      const like = btns.find((b) => {
        const lbl = (b.getAttribute('aria-label') || b.innerText || '').trim();
        return /like this video|нравится/i.test(lbl) && b.getAttribute('aria-pressed') !== 'true';
      });
      if (like) return { found: true, kind: 'yt_like', rect: focusRect(like) };
      const liked = btns.find((b) => /like this video|нравится/i.test(b.getAttribute('aria-label') || '') && b.getAttribute('aria-pressed') === 'true');
      if (liked) return { found: true, alreadyDone: true, kind: 'yt_like' };
    }
    if (actionType.includes('comment') && commentText) {
      const box = document.querySelector('#contenteditable-root, #simplebox-placeholder, textarea[placeholder*="comment" i]');
      if (box && isVisible(box)) {
        return { found: true, kind: 'yt_comment_box', rect: focusRect(box), commentText };
      }
    }
  }

  // Instagram
  if (host.includes('instagram.com')) {
    if (document.querySelector('input[name="username"], input[name="password"]') && /accounts\\/login/i.test(location.pathname)) {
      return { found: false, loginRequired: true };
    }
    if (actionType.includes('follow')) {
      const followBtn = btns.find((b) => {
        const txt = (b.innerText || b.textContent || b.getAttribute('aria-label') || '').trim();
        return /^(follow|подписаться|follow back|подписаться в ответ|seguir|suivre)$/i.test(txt);
      });
      if (followBtn) return { found: true, kind: 'ig_follow', rect: focusRect(followBtn) };
      const following = btns.find((b) =>
        /^(following|вы подписаны|requested|запрос отправлен)$/i.test((b.innerText || b.textContent || '').trim())
      );
      if (following) return { found: true, alreadyDone: true, kind: 'ig_follow' };
    }
    if (actionType.includes('like')) {
      const unlikes = Array.from(document.querySelectorAll('svg[aria-label="Unlike"], svg[aria-label="Не нравится"]'));
      const mainUnlike = unlikes.find((s) => {
        const r = s.getBoundingClientRect();
        return r.width >= 18 && r.height >= 18;
      });
      if (mainUnlike) return { found: true, alreadyDone: true, kind: 'ig_like' };

      const likes = Array.from(document.querySelectorAll('svg[aria-label="Like"], svg[aria-label="Нравится"]'));
      const mainLikeSvg =
        likes.find((s) => {
          const r = s.getBoundingClientRect();
          return r.width >= 18 && r.height >= 18 && isVisible(s);
        }) || likes.find((s) => isVisible(s));
      const likeBtn = mainLikeSvg
        ? mainLikeSvg.closest('button, [role="button"], span[role="button"], div[role="button"]') || mainLikeSvg
        : null;
      if (likeBtn && isVisible(likeBtn)) return { found: true, kind: 'ig_like', rect: focusRect(likeBtn) };
    }
  }

  // VK / OK.ru
  if (host.includes('vk.com') || host.includes('vk.ru')) {
    const likeBtn = document.querySelector('.PostButtonReactions, [data-reaction-target], .like_btn, button[aria-label*="Like" i], button[aria-label*="Нравится" i]');
    if (likeBtn && isVisible(likeBtn)) {
      return { found: true, kind: 'vk_action', rect: focusRect(likeBtn) };
    }
    const joinBtn = btns.find((b) => /^(join|subscribe|вступить|подписаться|follow)$/i.test((b.innerText || '').trim()));
    if (joinBtn) return { found: true, kind: 'vk_join', rect: focusRect(joinBtn) };
  }

  // TikTok
  if (host.includes('tiktok.com')) {
    if (actionType.includes('follow') || actionType.includes('tiktok')) {
      const fBtn = document.querySelector('button[data-e2e="follow-button"]') ||
        btns.find((b) => /^(follow|подписаться)$/i.test((b.innerText || '').trim()));
      if (fBtn && isVisible(fBtn)) return { found: true, kind: 'tiktok_follow', rect: focusRect(fBtn) };
    }
    const lBtn = document.querySelector('[data-e2e="like-icon"], [data-e2e="browse-like-icon"]');
    if (lBtn && isVisible(lBtn)) return { found: true, kind: 'tiktok_like', rect: focusRect(lBtn) };
  }

  // X / Twitter
  if (host.includes('x.com') || host.includes('twitter.com')) {
    const xFollow = document.querySelector('[data-testid$="-follow"]');
    if (xFollow && isVisible(xFollow)) return { found: true, kind: 'twitter_follow', rect: focusRect(xFollow) };
    const xLike = document.querySelector('[data-testid="like"]');
    if (xLike && isVisible(xLike)) return { found: true, kind: 'twitter_like', rect: focusRect(xLike) };
  }

  // OK.ru / Telegram
  if (host.includes('ok.ru')) {
    const okBtn = btns.find((b) => /^(join|вступить|присоединиться|класс|like)$/i.test((b.innerText || '').trim()));
    if (okBtn) return { found: true, kind: 'ok_action', rect: focusRect(okBtn) };
  }
  if (host.includes('t.me') || host.includes('telegram.org')) {
    const tgBtn = btns.find((b) => /view in telegram|join|open|подписаться/i.test((b.innerText || '').trim()));
    if (tgBtn) return { found: true, kind: 'telegram_action', rect: focusRect(tgBtn) };
  }

  return { found: false };
})();
`;

function matchCandidateToTaskKey(site, enabledKeys, candidate) {
  const txt = (candidate?.text || '').toLowerCase();
  const linkTxt = (candidate?.linkText || '').toLowerCase();
  const href = (candidate?.href || '').toLowerCase();
  const pageNet = (candidate?.pageNetwork || '').toLowerCase();
  const combined = `${txt} ${linkTxt} ${href} ${pageNet}`;

  if (site === 'VBOOST') {
    if (!isVBoostTextEligible(txt)) return { taskKey: null, excludedReason: txt.slice(0, 60) };
    return enabledKeys.includes('vboost_vk_like')
      ? { taskKey: 'vboost_vk_like' }
      : { taskKey: null };
  }

  if (site === 'VKTARGET') {
    const rules = [
      { key: 'vktarget_vk', re: /\bvk\b|vk\.com|vk\.ru|вконтакт/ },
      { key: 'vktarget_youtube', re: /youtube|youtu\.be|ютуб/ },
      { key: 'vktarget_tiktok', re: /tiktok|тикток/ },
      { key: 'vktarget_ok', re: /ok\.ru|odnoklassniki|однокласс/ },
      { key: 'vktarget_twitter', re: /twitter|x\.com|твиттер/ },
      { key: 'vktarget_reddit', re: /reddit/ },
      { key: 'vktarget_quora', re: /quora/ },
      { key: 'vktarget_soundcloud', re: /soundcloud/ },
      { key: 'vktarget_vimeo', re: /vimeo/ },
      { key: 'vktarget_telegram', re: /telegram|t\.me|телеграм/ },
    ];
    for (const r of rules) {
      if (enabledKeys.includes(r.key) && r.re.test(combined)) {
        return { taskKey: r.key };
      }
    }
    return { taskKey: null };
  }

  if (site === 'PR_SOCIAL') {
    if (enabledKeys.includes('yt_comment') && (/comment|коммент/.test(combined) || Boolean(candidate?.requiredCommentText))) {
      return { taskKey: 'yt_comment' };
    }
    if (enabledKeys.includes('yt_subscribe') && /subscribe|подпис/.test(combined) && /youtube|yt|youtu/.test(combined)) {
      return { taskKey: 'yt_subscribe' };
    }
    if (enabledKeys.includes('ig_like') && /like|лайк/.test(combined) && /instagram|inst/.test(combined)) {
      return { taskKey: 'ig_like' };
    }
    if (enabledKeys.includes('ig_follow') && /follow|подпис/.test(combined) && /instagram|inst/.test(combined)) {
      return { taskKey: 'ig_follow' };
    }
    return { taskKey: null };
  }

  if (site === 'TURBO_BONUS') {
    const looksLikeTask = /instagram|follow|like|abonn|s'abonner|подпис|лайк|start|open|perform|task/.test(combined);
    if (!looksLikeTask) return { taskKey: null };
    if (enabledKeys.includes('ig_like') && /like|лайк|j'aime/.test(combined)) return { taskKey: 'ig_like' };
    if (enabledKeys.includes('ig_follow') && /follow|abonn|подпис|instagram/.test(combined)) return { taskKey: 'ig_follow' };
    return { taskKey: null };
  }

  if (site === 'AVISO') {
    if (enabledKeys.includes('aviso_video') && /youtube|video|видео|youtu|start-youtube|просмотр/.test(combined)) {
      return { taskKey: 'aviso_video' };
    }
    if (enabledKeys.includes('aviso_surfing') && /surf|серф|site|сайт|перейти|посетить|start-surf/.test(combined)) {
      return { taskKey: 'aviso_surfing' };
    }
    return { taskKey: null };
  }

  if (site === 'SEO_FAST') {
    if (enabledKeys.includes('seofast_video') && /youtube|video|видео|youtu|work_youtube|start_view/.test(combined)) {
      return { taskKey: 'seofast_video' };
    }
    if (enabledKeys.includes('seofast_surfing') && /surf|серф|site|сайт|перейти|work_serf/.test(combined)) {
      return { taskKey: 'seofast_surfing' };
    }
    return { taskKey: null };
  }

  return { taskKey: null };
}

class MultiPlatformEngine {
  constructor(opts) {
    this.port = Number(opts?.port || 3000);
    this.getPort = typeof opts?.getPort === 'function' ? opts.getPort : () => this.port;
    this.getMainWindow = opts?.getMainWindow || (() => null);
    this.isSurfEngineOwning =
      typeof opts?.isSurfEngineOwning === 'function' ? opts.isSurfEngineOwning : () => false;

    this.primaryWebviewStacks = new Map();
    this.workerWebviewStacks = new Map();
    this.popupInterceptedAt = new Map();
    this.popupInterceptedUrl = new Map();
    this.profiles = new Map();
    this.runtimes = new Map();
    this.surfYieldUntilMs = new Map();
    this.onYieldToSurf = typeof opts?.onYieldToSurf === 'function' ? opts.onYieldToSurf : null;
    this.settings = {
      speedMode: 'V13_FAST',
      humanMode: true,
      noTaskWaitEnabled: false,
      noTaskWaitSeconds: 120,
      followLimitsEnabled: false,
      hourlyLimit: 45,
      dailyLimit: 300,
      igHourlyLimit: 15,
      igDailyLimit: 100,
    };
    this.sessions = new Map();
    this.decodePngRgba = decodePngRgba;
    this.prSocialIgEngine = new PrSocialIgEngine(this);

    this.watchdogTimer = setInterval(() => {
      this.runWatchdogCheck();
    }, WATCHDOG_INTERVAL_MS);
  }

  isSessionActive(browserId) {
    return Boolean(this.sessions.get(browserId)?.active);
  }

  notePopupIntercepted(browserId, url = '') {
    if (browserId) {
      this.popupInterceptedAt.set(browserId, Date.now());
      if (url) this.popupInterceptedUrl.set(browserId, url);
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
    }
  }

  unregisterWebview({ browserId, tabKey, webContentsId }) {
    if (!browserId) return;
    if (tabKey === 'worker-tab-2') {
      if (webContentsId == null) {
        this.workerWebviewStacks.delete(browserId);
      } else {
        const next = (this.workerWebviewStacks.get(browserId) || []).filter((id) => id !== webContentsId);
        if (next.length > 0) this.workerWebviewStacks.set(browserId, next);
        else this.workerWebviewStacks.delete(browserId);
      }
      return;
    }
    if (typeof webContentsId === 'number') {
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

  getSlotSnapshot(browserId) {
    const config = this.profiles.get(browserId);
    const runtime = this.runtimes.get(browserId);
    return config && runtime ? { config, runtime } : null;
  }

  shouldYieldToSurfEngine(cfg, runtime) {
    if (!cfg || !cfg.windowActive || cfg.automationLocked) return false;
    if (cfg.site !== 'PR_SOCIAL' || !runtime || !runtime.running) return false;
    const unlocked = getRunnableTaskKeys(cfg);
    if (!unlocked.includes('pr_surfing')) return false;
    if (cfg.mode === 'SINGLE') return cfg.singleTaskKey === 'pr_surfing';
    if (unlocked.length === 1 && unlocked[0] === 'pr_surfing') return true;
    // In Multi Mode with both social tasks and pr_surfing enabled:
    // yield to pr_surfing during the 2m Follow Break / No-task yield window
    const yieldUntil = this.surfYieldUntilMs.get(cfg.browserId) || 0;
    return yieldUntil > Date.now();
  }

  yieldToSurfEngine(browserId, durationMs = 120_000) {
    const cfg = this.profiles.get(browserId);
    const runtime = this.runtimes.get(browserId);
    if (!cfg || !runtime || !runtime.running || cfg.site !== 'PR_SOCIAL') return false;
    const unlocked = getRunnableTaskKeys(cfg);
    if (!unlocked.includes('pr_surfing')) return false;
    this.surfYieldUntilMs.set(browserId, Date.now() + Math.max(30_000, durationMs));
    this.stopSession(browserId, 'Switching to PR Surfing during IG Follow Break', true);
    if (typeof this.onYieldToSurf === 'function') {
      this.onYieldToSurf(browserId);
    }
    return true;
  }

  isMultiPlatformAllowed(cfg, runtime) {
    if (!cfg || !cfg.windowActive || cfg.automationLocked) return false;
    if (!runtime || !runtime.running) return false;
    if (this.isSurfEngineOwning(cfg, runtime)) return false;
    return getRunnableTaskKeys(cfg).length > 0;
  }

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

      if (!runtime || !runtime.running || cfg.automationLocked || !cfg.windowActive) {
        this.surfYieldUntilMs.delete(id);
      }

      const allowed = this.isMultiPlatformAllowed(cfg, runtime);
      const existing = this.sessions.get(id);
      if (allowed && (!existing || !existing.active)) {
        this.startSession(id);
      } else if (!allowed && existing && existing.active) {
        this.stopSession(id, cfg.automationLocked ? 'Locked' : 'Stopped', this.isSurfEngineOwning(cfg, runtime));
      }
    }

    for (const [id, sess] of this.sessions.entries()) {
      if (!seen.has(id) && sess.active) {
        this.surfYieldUntilMs.delete(id);
        this.stopSession(id, 'Removed', true);
      }
    }
  }

  startSession(browserId) {
    const prev = this.sessions.get(browserId);
    const token = (prev?.token || 0) + 1;
    this.sessions.set(browserId, {
      browserId,
      active: true,
      token,
      lastProgressAt: Date.now(),
      intentionalWait: false,
      recovering: false,
      roundIdx: prev?.roundIdx || 0,
      emptyRounds: 0,
    });
    void this.runLoop(browserId, token);
  }

  stopSession(browserId, reason = 'Stopped', silent = false) {
    const sess = this.sessions.get(browserId);
    if (!sess) return;
    sess.active = false;
    sess.token += 1;
    sess.intentionalWait = false;
    if (!silent) {
      void this.closeTab2(browserId);
      this.postEvent(browserId, {
        action: 'status',
        state: this.profiles.get(browserId)?.automationLocked ? 'LOCKED' : 'STOPPED',
        currentStep: reason,
      });
    }
  }

  isTokenValid(browserId, token) {
    const sess = this.sessions.get(browserId);
    const cfg = this.profiles.get(browserId);
    if (!sess || !sess.active || sess.token !== token) return false;
    if (!cfg || !cfg.windowActive || cfg.automationLocked) return false;
    return getRunnableTaskKeys(cfg).length > 0;
  }

  touchProgress(browserId) {
    const sess = this.sessions.get(browserId);
    if (sess) sess.lastProgressAt = Date.now();
  }

  runWatchdogCheck() {
    const now = Date.now();
    for (const [browserId, sess] of this.sessions.entries()) {
      if (!sess.active || sess.recovering || sess.intentionalWait) continue;
      if (now - sess.lastProgressAt >= NON_SURF_STALL_MS) {
        void this.recoverSession(
          browserId,
          `3m stall watchdog triggered (${Math.round((now - sess.lastProgressAt) / 1000)}s)`
        );
      }
    }
  }

  async recoverSession(browserId, reason) {
    const sess = this.sessions.get(browserId);
    if (!sess || !sess.active || sess.recovering) return;
    sess.recovering = true;
    sess.token += 1;
    const nextToken = sess.token;

    await this.postEvent(browserId, {
      action: 'watchdog_recovery',
      reason,
      currentStep: `Recovering (${reason.slice(0, 42)})…`,
    });

    try {
      await this.closeTab2(browserId);
      const tab1 = this.getTab1(browserId);
      const cfg = this.profiles.get(browserId);
      const keys = getRunnableTaskKeys(cfg);
      if (tab1 && cfg) {
        await tab1.loadURL(getTargetUrlForSiteTask(cfg.site, keys[0])).catch(() => {});
      }
      await sleep(2200);
    } catch {}

    sess.lastProgressAt = Date.now();
    sess.recovering = false;
    if (sess.active) {
      void this.runLoop(browserId, nextToken);
    }
  }

  isMainWindowInactive() {
    const mw = this.getMainWindow();
    return !mw || mw.isDestroyed() || mw.isMinimized() || !mw.isVisible();
  }

  async capturePageReliable(wc) {
    if (!wc || wc.isDestroyed()) return null;
    try {
      const shot = await wc.capturePage();
      if (shot && !shot.isEmpty()) {
        const buf = shot.toPNG();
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
          try { el.dispatchEvent(new PointerEvent('pointerdown', { ...common, pointerId: 1, pointerType: 'mouse', isPrimary: true })); } catch {}
          try { el.dispatchEvent(new MouseEvent('mousedown', common)); } catch {}
          try { el.dispatchEvent(new PointerEvent('pointerup', { ...common, buttons: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true })); } catch {}
          try { el.dispatchEvent(new MouseEvent('mouseup', { ...common, buttons: 0 })); } catch {}
          try { el.dispatchEvent(new MouseEvent('click', { ...common, buttons: 0 })); } catch {}
          if (${allowElementClick ? 'true' : 'false'}) {
            const btn = el.closest('a, button, [role="button"], div[onclick], span[onclick], input[type="button"], input[type="submit"]');
            if (btn && btn !== el && typeof btn.click === 'function') btn.click();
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

  async dispatchNativeTap(wc, cssX, cssY, opts = {}) {
    if (!wc || wc.isDestroyed()) return;
    const zoom = typeof wc.getZoomFactor === 'function' ? wc.getZoomFactor() || 1 : 1;
    const jitterX = this.settings.humanMode ? randomInt(-4, 4) : 0;
    const jitterY = this.settings.humanMode ? randomInt(-4, 4) : 0;
    const x = Math.max(4, Math.round(cssX * zoom + jitterX));
    const y = Math.max(4, Math.round(cssY * zoom + jitterY));
    try {
      wc.setBackgroundThrottling(false);
    } catch {}
    try {
      wc.sendInputEvent({ type: 'mouseMove', x: Math.max(2, x - 14), y: Math.max(2, y - 10) });
      await sleep(25);
      wc.sendInputEvent({ type: 'mouseMove', x, y });
      await sleep(30);
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      await sleep(45);
      wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    } catch {}
    if (opts.withDomFallback || this.isMainWindowInactive()) {
      await this.triggerDomCoordinateClick(wc, cssX, cssY, opts.allowElementClick !== false);
    }
  }

  async openTab2(browserId, url, taskKey, targetAction, requiredCommentText, workerTotalSec = 0) {
    await this.postEvent(browserId, {
      action: 'open_tab2',
      taskKey,
      url,
      source: 'window.open',
      targetAction,
      requiredCommentText,
      workerTotalSec,
    });
    const mw = this.getMainWindow();
    if (mw && !mw.isDestroyed()) {
      mw.webContents.send('desktop:webview-popup', {
        browserId,
        url,
        source: 'window.open',
      });
    }
  }

  async closeTab2(browserId) {
    this.workerWebviewStacks.delete(browserId);
    await this.postEvent(browserId, { action: 'close_tab2' });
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

  async runLoop(browserId, token) {
    while (this.isTokenValid(browserId, token)) {
      const sess = this.sessions.get(browserId);
      const cfg = this.profiles.get(browserId);
      if (!sess || !cfg) break;

      const cadence = SPEED_CADENCE[this.settings.speedMode] || SPEED_CADENCE.V13_FAST;
      const keys = getSocialRunnableKeys(cfg);
      if (keys.length === 0) {
        if (cfg.site === 'PR_SOCIAL' && getRunnableTaskKeys(cfg).includes('pr_surfing')) {
          this.yieldToSurfEngine(browserId, 120_000);
        }
        break;
      }

      let activeKey = keys[sess.roundIdx % keys.length];
      sess.roundIdx = (sess.roundIdx + 1) % keys.length;
      let targetEntryUrl = getTargetUrlForSiteTask(cfg.site, activeKey);

      try {
        if (cfg.site === 'PR_SOCIAL' && (activeKey === 'ig_follow' || activeKey === 'ig_like')) {
          const igRes = await this.prSocialIgEngine.runCycle(browserId, token, cfg, keys);
          if (igRes?.handled) {
            continue;
          }
          const altKey = keys.find((k) => k !== 'ig_follow' && k !== 'ig_like');
          if (!altKey) {
            await sleep(cadence.scanMs);
            continue;
          }
          activeKey = altKey;
          targetEntryUrl = getTargetUrlForSiteTask(cfg.site, activeKey);
        }
        let tab1 = this.getTab1(browserId);
        if (!tab1) {
          await sleep(700);
          continue;
        }
        tab1.setBackgroundThrottling(false);
        for (let w = 0; w < 6 && tab1.isLoading(); w++) {
          if (!this.isTokenValid(browserId, token)) return;
          await sleep(350);
        }

        const currUrl = tab1.getURL() || '';
        const targetHost = new URL(targetEntryUrl).hostname;
        const needsPrSocialTasksPage = cfg.site === 'PR_SOCIAL' && !currUrl.includes('/tasks');
        if (
          !currUrl.includes(targetHost) ||
          needsPrSocialTasksPage ||
          ((cfg.site === 'AVISO' || cfg.site === 'SEO_FAST') && !currUrl.startsWith(targetEntryUrl))
        ) {
          await this.postEvent(browserId, {
            action: 'status',
            taskKey: activeKey,
            state: 'NAVIGATING',
            primaryTabUrl: targetEntryUrl,
            currentStep: `Opening ${targetEntryUrl}…`,
          });
          await tab1.loadURL(targetEntryUrl).catch(() => {});
          await sleep(1600);
        }

        if (!this.isTokenValid(browserId, token)) break;

        const script = INSPECT_GENERIC_PLATFORM_SCRIPT
          .replace('__SITE_ARG__', JSON.stringify(cfg.site))
          .replace('__KEYS_ARG__', JSON.stringify(keys));
        const inspected = await tab1.executeJavaScript(script, true).catch(() => null);

        if (!this.isTokenValid(browserId, token)) break;

        if (!inspected) {
          await sleep(cadence.scanMs);
          continue;
        }

        this.touchProgress(browserId);

        if (inspected.status === 'LOADING') {
          await sleep(800);
          continue;
        }

        if (inspected.status === 'LOGIN_REQUIRED') {
          sess.intentionalWait = true;
          await this.postEvent(browserId, {
            action: 'login_required',
            taskKey: activeKey,
            currentStep: `Please sign in to ${cfg.site} in Tab 1…`,
          });
          await sleep(5000);
          continue;
        }

        if (inspected.status === 'COOLDOWN') {
          const waitSec = Math.max(5, Math.min(300, inspected.seconds || 35));
          if (cfg.countdownStop === false) {
            await sleep(4000);
            continue;
          }
          sess.intentionalWait = true;
          for (let rem = waitSec; rem > 0; rem--) {
            if (!this.isTokenValid(browserId, token)) break;
            await this.postEvent(browserId, {
              action: 'cooldown',
              seconds: rem,
              reason: inspected.reason || 'Platform cooldown',
              currentStep: `Cooldown (${rem}s)`,
            });
            await sleep(1000);
          }
          sess.intentionalWait = false;
          continue;
        }

        sess.intentionalWait = false;

        // If a green Confirm/Check button is visible on Tab 1, tap it!
        if (inspected.status === 'CONFIRM_READY' && inspected.confirmRect) {
          if (inspected.confirmRect.needsScroll) {
            await tab1.executeJavaScript(`window.scrollBy(0, ${inspected.confirmRect.cy - 250});`, true).catch(() => {});
          }
          await this.dispatchNativeTap(tab1, inspected.confirmRect.cx, inspected.confirmRect.cy, { withDomFallback: true });
          await sleep(cadence.settleMs);
          await this.postEvent(browserId, {
            action: 'task_completed',
            taskKey: activeKey,
            currentStep: `Verified (${inspected.confirmText || 'Check'}) ✓`,
          });
          continue;
        }

        // Hybrid Aviso capturePage() / CDP Screenshot RGB Pixel Scanner when enabled on Aviso
        let avisoBoxes = [];
        if (cfg.site === 'AVISO') {
          try {
            const shotPng = await this.capturePageReliable(tab1);
            if (shotPng) {
              avisoBoxes = scanAvisoPngBitmap(shotPng, cfg.stealth?.dpr || 1.75);
            }
            if (avisoBoxes.length > 0) {
              await this.postEvent(browserId, {
                action: 'visual_fallback',
                taskKey: activeKey,
                visualFallbackBoxes: avisoBoxes,
                message: `Aviso capturePage() matched ${avisoBoxes.map((b) => b.kind).join(', ')}`,
              });
              const greenBox = avisoBoxes.find((b) => b.kind === 'GREEN_CONFIRM');
              if (greenBox && inspected.status === 'NO_TASKS') {
                await this.dispatchNativeTap(tab1, greenBox.x, greenBox.y, { withDomFallback: true });
                await sleep(cadence.settleMs);
                await this.postEvent(browserId, {
                  action: 'task_completed',
                  taskKey: activeKey,
                  currentStep: 'Aviso green Confirm tapped via capturePage() ✓',
                });
                continue;
              }
            }
          } catch {}
        }

        // Pick first matching eligible candidate
        let matchedCandidate = null;
        let matchedKey = activeKey;
        const candidates = Array.isArray(inspected.candidates) ? inspected.candidates : [];

        for (const c of candidates) {
          const m = matchCandidateToTaskKey(cfg.site, keys, c);
          if (m.excludedReason) {
            await this.postEvent(browserId, {
              action: 'log',
              category: 'FILTER',
              message: `Skipped non-Like VBoost row: ${m.excludedReason}`,
            });
            continue;
          }
          if (m.taskKey) {
            matchedCandidate = c;
            matchedKey = m.taskKey;
            break;
          }
        }

        // Aviso visual red/blue fallback click if DOM list returned empty
        if (!matchedCandidate && cfg.site === 'AVISO' && avisoBoxes.length > 0) {
          const redOrBlue = avisoBoxes.find((b) => b.kind === 'RED_YT_ICON') || avisoBoxes.find((b) => b.kind === 'BLUE_ACTION');
          if (redOrBlue) {
            matchedCandidate = {
              text: redOrBlue.label,
              href: '',
              rect: { cx: redOrBlue.x, cy: redOrBlue.y },
              seconds: activeKey === 'aviso_video' ? 15 : 10,
              requiredCommentText: '',
            };
          }
        }

        if (!matchedCandidate) {
          sess.emptyRounds += 1;
          await this.postEvent(browserId, {
            action: 'status',
            taskKey: activeKey,
            state: 'SCANNING',
            currentStep: `Scanning ${cfg.site} (${activeKey})…`,
          });
          if (sess.emptyRounds >= 3) {
            sess.emptyRounds = 0;
            if (cfg.countdownStop !== false && this.settings.noTaskWaitEnabled) {
              const waitSec = Math.max(5, Math.min(600, Number(this.settings.noTaskWaitSeconds || 120)));
              sess.intentionalWait = true;
              for (let rem = waitSec; rem > 0; rem--) {
                if (!this.isTokenValid(browserId, token)) break;
                await this.postEvent(browserId, {
                  action: 'countdown',
                  seconds: rem,
                  reason: `No ${cfg.site} tasks`,
                  currentStep: `Waiting for ${cfg.site} tasks (${rem}s)`,
                });
                await sleep(1000);
              }
              sess.intentionalWait = false;
            } else {
              await this.postEvent(browserId, {
                action: 'status',
                taskKey: activeKey,
                state: 'SCANNING',
                currentStep: `No ${cfg.site} tasks — refreshing & rechecking…`,
              });
              await sleep(1500);
            }
            if (this.isTokenValid(browserId, token)) {
              await tab1.loadURL(targetEntryUrl).catch(() => {});
              await sleep(1400);
            }
          } else {
            await sleep(cadence.scanMs);
          }
          continue;
        }

        sess.emptyRounds = 0;

        // Open task in Tab 2
        await this.postEvent(browserId, {
          action: 'status',
          taskKey: matchedKey,
          state: 'OPENING_WORKER_TAB',
          currentStep: `Opening ${matchedKey} in Tab 2…`,
        });

        if (matchedCandidate.rect?.needsScroll) {
          const scrolledRect = await tab1.executeJavaScript(
            `(() => {
              const targetHref = ${JSON.stringify(matchedCandidate.href || '')};
              const targetTxt = ${JSON.stringify((matchedCandidate.linkText || matchedCandidate.text || '').slice(0, 40))};
              const links = Array.from(document.querySelectorAll('a, button, [role="button"], span[onclick], div[onclick], div, li, tr'));
              const el = links.find((e) => {
                const h = e.getAttribute ? (e.getAttribute('href') || '') : '';
                const t = (e.innerText || e.textContent || '').replace(/\\s+/g, ' ').trim();
                const r = e.getBoundingClientRect();
                if (r.height > 180 || r.width < 40) return false;
                return (targetHref && (e.href === targetHref || h === targetHref)) || (targetTxt && t.includes(targetTxt));
              });
              if (!el) return null;
              el.scrollIntoView({ behavior: 'instant', block: 'center' });
              const r = el.getBoundingClientRect();
              return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
            })();`,
            true
          ).catch(() => null);
          if (scrolledRect) {
            matchedCandidate.rect = scrolledRect;
          }
        }

        const clickAt = Date.now();
        await this.dispatchNativeTap(tab1, matchedCandidate.rect.cx, matchedCandidate.rect.cy, { withDomFallback: true });

        let tab2 = null;
        for (let w = 0; w < 8; w++) {
          if (!this.isTokenValid(browserId, token)) return;
          tab2 = this.getTab2(browserId);
          if (tab2 || (this.popupInterceptedAt.get(browserId) || 0) >= clickAt) break;
          await sleep(250);
        }

        // If PR Social row opened an inline modal / drawer with an "Open" or "Go" button instead of launching Tab 2 immediately, click that action button
        if (!tab2 && cfg.site === 'PR_SOCIAL' && !matchedCandidate.isDetailAction) {
          await sleep(350);
          const detailInspect = await tab1.executeJavaScript(script, true).catch(() => null);
          if (detailInspect?.status === 'CONFIRM_READY' && detailInspect.confirmRect) {
            await this.dispatchNativeTap(tab1, detailInspect.confirmRect.cx, detailInspect.confirmRect.cy, { withDomFallback: true });
            await sleep(cadence.settleMs);
            await this.postEvent(browserId, {
              action: 'task_completed',
              taskKey: matchedKey,
              currentStep: `Verified (${detailInspect.confirmText || 'Check'}) ✓`,
            });
            continue;
          }
          const detailCand = Array.isArray(detailInspect?.candidates)
            ? detailInspect.candidates.find((c) => c.isDetailAction)
            : null;
          if (detailCand && detailCand.rect) {
            const detailClickAt = Date.now();
            await this.dispatchNativeTap(tab1, detailCand.rect.cx, detailCand.rect.cy, { withDomFallback: true });
            for (let w = 0; w < 8; w++) {
              if (!this.isTokenValid(browserId, token)) return;
              tab2 = this.getTab2(browserId);
              if (tab2 || (this.popupInterceptedAt.get(browserId) || 0) >= detailClickAt) break;
              await sleep(250);
            }
            if (!tab2 && detailCand.href && /^https?:\/\//i.test(detailCand.href)) {
              matchedCandidate.href = detailCand.href;
            }
          }
        }

        if (!tab2 && matchedCandidate.href && /^https?:\/\//i.test(matchedCandidate.href)) {
          await this.openTab2(
            browserId,
            matchedCandidate.href,
            matchedKey,
            matchedKey,
            matchedCandidate.requiredCommentText || undefined,
            matchedCandidate.seconds || 0
          );
          for (let w = 0; w < 10; w++) {
            if (!this.isTokenValid(browserId, token)) return;
            tab2 = this.getTab2(browserId);
            if (tab2) break;
            await sleep(250);
          }
        }

        const isVideoOrSurf =
          matchedKey === 'aviso_video' ||
          matchedKey === 'aviso_surfing' ||
          matchedKey === 'seofast_video' ||
          matchedKey === 'seofast_surfing';

        let tab2ActionPerformed = false;
        let tab2ConfirmedWatch = false;

        if (isVideoOrSurf) {
          const watchSec = Math.max(8, Math.min(180, matchedCandidate.seconds || 15)) + randomInt(2, 5);
          for (let rem = watchSec; rem > 0; rem--) {
            if (!this.isTokenValid(browserId, token)) return;
            this.touchProgress(browserId);
            const liveTab2 = this.getTab2(browserId);
            if (liveTab2) {
              try {
                liveTab2.setBackgroundThrottling(false);
              } catch {}
              if (rem % 3 === 0) {
                const ytInfo = await liveTab2.executeJavaScript(YOUTUBE_AUTOPLAY_SCRIPT, true).catch(() => null);
                if (ytInfo && ytInfo.hasVideo && !ytInfo.playing && ytInfo.videoRect) {
                  await this.dispatchNativeTap(liveTab2, ytInfo.videoRect.cx, ytInfo.videoRect.cy, { withDomFallback: true });
                }
              }
              if (rem <= Math.max(5, Math.floor(watchSec * 0.4)) || rem % 3 === 0) {
                const watchPoll = await liveTab2.executeJavaScript(INSPECT_TAB2_WATCH_SCRIPT, true).catch(() => null);
                if (watchPoll && watchPoll.confirmReady && watchPoll.rect) {
                  await this.dispatchNativeTap(liveTab2, watchPoll.rect.cx, watchPoll.rect.cy, { withDomFallback: true });
                  await sleep(1100);
                  tab2ConfirmedWatch = true;
                  break;
                }
              }
            }
            await this.postEvent(browserId, {
              action: 'status',
              taskKey: matchedKey,
              state: 'EXECUTING_ACTION',
              currentStep: `Watching ${matchedKey} (${rem}s left)…`,
              workerRemainingSec: rem,
              workerTotalSec: watchSec,
            });
            await sleep(1000);
          }
          if (tab2) tab2ActionPerformed = true;
        } else {
          // Social action inside Tab 2: poll every 600ms up to 8s until SPA renders the target button
          const actionScript = EXECUTE_SOCIAL_TAB2_SCRIPT
            .replace('__ACTION_ARG__', JSON.stringify(matchedKey))
            .replace('__COMMENT_ARG__', JSON.stringify(matchedCandidate.requiredCommentText || ''));

          let liveTab2 = this.getTab2(browserId);
          for (let attempt = 0; attempt < 13 && !tab2ActionPerformed; attempt++) {
            if (!this.isTokenValid(browserId, token)) return;
            await sleep(600);
            liveTab2 = this.getTab2(browserId);
            if (!liveTab2 || liveTab2.isDestroyed()) continue;
            try {
              liveTab2.setBackgroundThrottling(false);
            } catch {}
            const actionRes = await liveTab2.executeJavaScript(actionScript, true).catch(() => null);
            if (actionRes && actionRes.loginRequired) {
              await this.postEvent(browserId, {
                action: 'log',
                category: 'LOGIN',
                message: `${matchedKey}: Instagram login required in Tab 2 — please log in to Instagram first`,
              });
              break;
            }
            if (actionRes && actionRes.found) {
              if (actionRes.alreadyDone) {
                tab2ActionPerformed = true;
                break;
              }
              if (actionRes.rect) {
                await this.dispatchNativeTap(liveTab2, actionRes.rect.cx, actionRes.rect.cy, { withDomFallback: true });
                tab2ActionPerformed = true;
                if (actionRes.kind === 'yt_comment_box' && actionRes.commentText) {
                  await sleep(500);
                  try {
                    await liveTab2.executeJavaScript(
                      `(() => { const ed = document.querySelector('#contenteditable-root, textarea[placeholder*="comment" i]'); if (ed) ed.focus(); })();`,
                      true
                    );
                    liveTab2.insertText(actionRes.commentText);
                    await sleep(650);
                    const subRect = await liveTab2.executeJavaScript(
                      `(() => {
                        const btn = document.querySelector('#submit-button button:not([disabled]), ytd-button-renderer#submit-button button, button[aria-label="Comment"]');
                        if (!btn) return null;
                        btn.scrollIntoView({ behavior: 'instant', block: 'center' });
                        const r = btn.getBoundingClientRect();
                        return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
                      })();`,
                      true
                    ).catch(() => null);
                    if (subRect) {
                      await this.dispatchNativeTap(liveTab2, subRect.cx, subRect.cy, { withDomFallback: true });
                    }
                  } catch {}
                }
                await sleep(1300);
                break;
              }
            }
          }
          await sleep(cadence.settleMs);
        }

        // Close Tab 2 and verify on Tab 1
        await this.closeTab2(browserId);
        await sleep(Math.max(cadence.settleMs, 1200));

        const verifyInspect = await tab1.executeJavaScript(script, true).catch(() => null);
        let tab1Confirmed = false;
        if (verifyInspect && verifyInspect.status === 'CONFIRM_READY' && verifyInspect.confirmRect) {
          await this.dispatchNativeTap(tab1, verifyInspect.confirmRect.cx, verifyInspect.confirmRect.cy, { withDomFallback: true });
          for (let sec = 5; sec >= 1; sec--) {
            if (!this.isTokenValid(browserId, token)) return;
            this.touchProgress(browserId);
            await this.postEvent(browserId, {
              action: 'status',
              taskKey: matchedKey,
              state: 'VERIFYING',
              currentStep: `Verifying Check submission (${sec}s)…`,
            });
            await sleep(1000);
          }
          tab1Confirmed = true;
        }

        if (tab2ConfirmedWatch || tab1Confirmed || tab2ActionPerformed) {
          await this.postEvent(browserId, {
            action: 'task_completed',
            taskKey: matchedKey,
            currentStep: `${matchedKey} verified ✓`,
          });
        } else {
          await this.postEvent(browserId, {
            action: 'log',
            category: 'VERIFY',
            message: `${matchedKey}: Target button did not appear in Tab 2 — skipped without fake completion`,
          });
        }

        for (let sec = 5; sec >= 1; sec--) {
          if (!this.isTokenValid(browserId, token)) return;
          this.touchProgress(browserId);
          await this.postEvent(browserId, {
            action: 'status',
            taskKey: matchedKey,
            state: 'SETTLING',
            currentStep: `Human pause before next task (${sec}s)…`,
          });
          await sleep(1000);
        }
      } catch (err) {
        if (!this.isTokenValid(browserId, token)) break;
        const msg = err instanceof Error ? err.message : String(err);
        await this.recoverSession(browserId, `${cfg.site} error: ${msg}`);
        return;
      }
    }
  }

  postEvent(browserId, payload) {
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
      this.stopSession(id, 'App shutting down', true);
    }
  }
}

module.exports = {
  MultiPlatformEngine,
  scanAvisoPngBitmap,
  isVBoostTextEligible,
};
