/**
 * Exact DOM Inspection & Interaction Scripts for PR Social Surfing (`pr.social/surf*`).
 * Executed via webContents.executeJavaScript inside isolated profile partitions.
 */
'use strict';

const INSPECT_SURF_PAGE_SCRIPT = `
(() => {
  const url = String(location.href || '');
  const lowerUrl = url.toLowerCase();
  const bodyTextRaw = document.body ? (document.body.innerText || '') : '';
  const bodyText = bodyTextRaw.toLowerCase();

  // 1. Login wall detection
  if (
    (/\\/(login|signin|auth|account\\/login)\\b/i.test(lowerUrl) ||
      (bodyText.includes('sign in') && bodyText.includes('password'))) &&
    document.querySelector('input[type="password"]')
  ) {
    return {
      state: 'LOGIN_REQUIRED',
      url,
      cx: 0,
      cy: 0,
      openHref: null,
      isYoutube: false,
      declaredSeconds: 0,
      remainingSec: 0,
      quizOpen: false,
      timerPaused: false,
      notStarted: false,
      fallbackModalOpen: false,
      ctaButtons: [],
      promptText: 'Please sign in to PR Social…',
    };
  }

  // 2. Cloudflare Turnstile / Robot verification modal detection (priority over background card/timer)
  const cfIframe = Array.from(document.querySelectorAll('iframe')).find((fr) => {
    const src = (fr.getAttribute('src') || fr.src || '').toLowerCase();
    const title = (fr.getAttribute('title') || '').toLowerCase();
    if (!src.includes('challenges.cloudflare.com') && !src.includes('turnstile') && !title.includes('cloudflare')) {
      return false;
    }
    const r = fr.getBoundingClientRect();
    return r.width > 40 && r.height > 20;
  });
  const cfHostEl = document.querySelector(
    '.cf-turnstile, [data-sitekey], [id^="cf-chl-widget"], input[name="cf-turnstile-response"]'
  );
  const cfHostRect = cfHostEl ? cfHostEl.getBoundingClientRect() : null;
  const cloudflareOpen =
    Boolean(cfIframe) ||
    bodyText.includes('confirm that you are not a robot') ||
    bodyText.includes('confirm you are not a robot') ||
    bodyText.includes('подтвердите, что вы не робот') ||
    (bodyText.includes('waits for the check') && bodyText.includes('pass it now')) ||
    Boolean(cfHostRect && cfHostRect.height > 20 && bodyText.includes('pass the check'));
  if (cloudflareOpen) {
    return {
      state: 'CLOUDFLARE_OPEN',
      url,
      cx: 0,
      cy: 0,
      openHref: null,
      isYoutube: false,
      declaredSeconds: 0,
      remainingSec: 0,
      quizOpen: false,
      cloudflareOpen: true,
      timerPaused: false,
      notStarted: false,
      fallbackModalOpen: false,
      ctaButtons: [],
      promptText: 'Confirm that you are not a robot',
    };
  }

  // 3. Shape Quiz detection
  const quizOpen =
    bodyText.includes('tap the same shape') ||
    bodyText.includes('pass the check to keep') ||
    bodyText.includes('same shape in the picture') ||
    bodyText.includes('нажмите на такую же фигуру') ||
    bodyText.includes('выберите такую же фигуру');
  if (quizOpen) {
    return {
      state: 'QUIZ_OPEN',
      url,
      cx: 0,
      cy: 0,
      openHref: null,
      isYoutube: false,
      declaredSeconds: 0,
      remainingSec: 0,
      quizOpen: true,
      cloudflareOpen: false,
      timerPaused: false,
      notStarted: false,
      fallbackModalOpen: false,
      ctaButtons: [],
      promptText: 'Tap the same shape in the picture',
    };
  }

  // 3. Paused timer detection
  const timerPaused =
    bodyText.includes('timer paused') ||
    bodyText.includes('timer is paused') ||
    bodyText.includes('таймер на паузе') ||
    bodyText.includes('таймер приостановлен');
  if (timerPaused) {
    return {
      state: 'TIMER_PAUSED',
      url,
      cx: 0,
      cy: 0,
      openHref: null,
      isYoutube: false,
      declaredSeconds: 0,
      remainingSec: 0,
      quizOpen: false,
      timerPaused: true,
      notStarted: false,
      fallbackModalOpen: false,
      ctaButtons: [],
      promptText: 'Timer paused',
    };
  }

  const fallbackModalOpen =
    bodyText.includes('did not open a new tab') ||
    bodyText.includes('open the site with this link') ||
    bodyText.includes('open the video with this link') ||
    bodyText.includes('браузер не открыл') ||
    bodyText.includes('откройте сайт по этой ссылке');

  // Helper: parse countdown (supports integer, "20s", "20 sec", and "0:20" / "01:15")
  const parseTimerToken = (raw, minSec = 1, maxSec = 900) => {
    const txt = String(raw || '').trim();
    if (!txt || /[$€₽%.,]/.test(txt)) return 0;
    const mmss = txt.match(/^(\\d{1,2}):(\\d{2})$/);
    if (mmss) {
      const total = Number(mmss[1]) * 60 + Number(mmss[2]);
      if (total >= minSec && total <= maxSec) return total;
    }
    const pure = txt.match(/^(\\d{1,3})$/);
    if (pure) {
      const val = Number(pure[1]);
      if (val >= minSec && val <= maxSec) return val;
    }
    const withUnit = txt.match(/^(\\d{1,3})\\s*(?:s|sec|secs|seconds|с|сек)\\.?$/i);
    if (withUnit) {
      const val = Number(withUnit[1]);
      if (val >= minSec && val <= maxSec) return val;
    }
    return 0;
  };

  const parseCountdownSeconds = (minSec = 5) => {
    const vh = window.innerHeight || 914;
    const bottomNodes = Array.from(
      document.querySelectorAll('span, div, p, strong, b, svg text, circle + text')
    ).filter((el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.15) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.top >= vh * 0.35 && r.bottom <= vh + 8;
    });

    for (const el of bottomNodes) {
      const val = parseTimerToken(el.textContent, minSec, 900);
      if (val > 0) return val;
    }

    const badgeNodes = Array.from(
      document.querySelectorAll('[class*="timer" i], [class*="count" i], [class*="progress" i], svg text')
    );
    for (const el of badgeNodes) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const val = parseTimerToken(el.textContent, minSec, 900);
      if (val > 0) return val;
    }

    const secMatch = bodyText.match(/\\b(\\d{1,3})\\s*(?:sec|seconds|сек)\\b/i);
    if (secMatch) {
      const val = Number(secMatch[1]);
      if (val >= minSec && val <= 900) return val;
    }
    return 0;
  };

  const parsedCountdown = parseCountdownSeconds(5);
  const notStarted = bodyText.includes('not started yet') || bodyText.includes('еще не запущен');

  // 4. WATCH_READY: locate ALL visible, enabled CTA buttons (supports 1 or 2 buttons in fallback modal)
  const ctaLabels = [
    'open the video',
    'open the website',
    'open the site',
    'open video',
    'open site',
    'open link',
    'watch the video',
    'приступить к просмотру',
    'открыть видео',
    'открыть сайт',
  ];

  const isElementVisibleEnabled = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.15) {
      return false;
    }
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
    if (style.pointerEvents === 'none') return false;
    const r = el.getBoundingClientRect();
    return r.width >= 24 && r.height >= 18 && r.bottom > 0 && r.top < window.innerHeight;
  };

  const rawBtns = Array.from(document.querySelectorAll('a, button, [role="button"], div[onclick], span[onclick]')).filter(
    (el) => {
      if (!isElementVisibleEnabled(el)) return false;
      const t = (el.innerText || el.textContent || '').trim().toLowerCase();
      if (!t || t.length > 48) return false;
      return ctaLabels.some((lbl) => t.includes(lbl));
    }
  );

  // Deduplicate nested wrappers while keeping distinct side-by-side buttons
  const uniqueBtns = rawBtns.filter((el) => {
    return !rawBtns.some((other) => other !== el && el.contains(other));
  });

  const ctaButtons = uniqueBtns
    .map((el) => {
      const r = el.getBoundingClientRect();
      const rawHref = el.getAttribute('href') || el.getAttribute('data-href') || el.getAttribute('data-url') || null;
      let resolvedHref = null;
      try {
        resolvedHref =
          rawHref && !rawHref.startsWith('#') && !rawHref.startsWith('javascript:')
            ? new URL(rawHref, url).toString()
            : null;
      } catch {
        resolvedHref = null;
      }
      const text = (el.innerText || el.textContent || '').trim().toLowerCase();
      const isYoutube =
        text.includes('video') ||
        text.includes('видео') ||
        /youtube\\.com|youtu\\.be/i.test(resolvedHref || '') ||
        bodyText.includes('open the video');
      return {
        cx: Math.round(r.left + r.width / 2),
        cy: Math.round(r.top + r.height / 2),
        text,
        href: resolvedHref,
        isYoutube,
      };
    })
    .sort((a, b) => (Math.abs(a.cy - b.cy) <= 18 ? a.cx - b.cx : a.cy - b.cy));

  if (ctaButtons.length > 0) {
    const primary = ctaButtons[0];
    return {
      state: 'WATCH_READY',
      url,
      cx: primary.cx,
      cy: primary.cy,
      openHref: primary.href,
      isYoutube: primary.isYoutube || ctaButtons.some((b) => b.isYoutube),
      declaredSeconds: parsedCountdown >= 5 ? parsedCountdown : 20,
      remainingSec: parsedCountdown >= 5 ? parsedCountdown : 20,
      quizOpen: false,
      timerPaused: false,
      notStarted,
      fallbackModalOpen,
      ctaButtons,
      promptText: primary.text,
    };
  }

  // 5. TIMER_RUNNING: active countdown without enabled open button
  if (parsedCountdown >= 5) {
    return {
      state: 'TIMER_RUNNING',
      url,
      cx: 0,
      cy: 0,
      openHref: null,
      isYoutube: false,
      declaredSeconds: parsedCountdown,
      remainingSec: parsedCountdown,
      quizOpen: false,
      timerPaused: false,
      notStarted,
      fallbackModalOpen,
      ctaButtons: [],
      promptText: 'Timer active',
    };
  }

  // 6. NO_TASKS check (only after checking active buttons/timers)
  const noTasksPhrases = [
    'no tasks',
    'no more',
    'no ads',
    'no sites',
    'no available',
    'come back later',
    'nothing to surf',
    'all tasks completed',
    'hourly limit',
    'daily limit',
    'нет доступных',
    'задания закончились',
  ];
  if (noTasksPhrases.some((p) => bodyText.includes(p))) {
    return {
      state: 'NO_TASKS',
      url,
      cx: 0,
      cy: 0,
      openHref: null,
      isYoutube: false,
      declaredSeconds: 0,
      remainingSec: 0,
      quizOpen: false,
      timerPaused: false,
      notStarted: false,
      fallbackModalOpen: false,
      ctaButtons: [],
      promptText: 'No tasks available',
    };
  }

  // 7. LOADING: SPA card still hydrating
  return {
    state: 'LOADING',
    url,
    cx: 0,
    cy: 0,
    openHref: null,
    isYoutube: false,
    declaredSeconds: 0,
    remainingSec: 0,
    quizOpen: false,
    timerPaused: false,
    notStarted: false,
    fallbackModalOpen,
    ctaButtons: [],
    promptText: 'Loading surfing card…',
  };
})();
`;

const INSPECT_SURF_TIMER_ONLY_SCRIPT = `
(() => {
  const url = String(location.href || '');
  const bodyText = (document.body?.innerText || '').toLowerCase();
  const cfIframe = Array.from(document.querySelectorAll('iframe')).find((fr) => {
    const src = (fr.getAttribute('src') || fr.src || '').toLowerCase();
    const title = (fr.getAttribute('title') || '').toLowerCase();
    if (!src.includes('challenges.cloudflare.com') && !src.includes('turnstile') && !title.includes('cloudflare')) {
      return false;
    }
    const r = fr.getBoundingClientRect();
    return r.width > 40 && r.height > 20;
  });
  const cloudflareOpen =
    Boolean(cfIframe) ||
    bodyText.includes('confirm that you are not a robot') ||
    bodyText.includes('confirm you are not a robot') ||
    bodyText.includes('подтвердите, что вы не робот') ||
    (bodyText.includes('waits for the check') && bodyText.includes('pass it now'));
  const quizOpen =
    bodyText.includes('tap the same shape') ||
    bodyText.includes('pass the check to keep') ||
    bodyText.includes('same shape in the picture') ||
    bodyText.includes('нажмите на такую же фигуру');
  const timerPaused =
    bodyText.includes('timer paused') ||
    bodyText.includes('timer is paused') ||
    bodyText.includes('таймер на паузе') ||
    bodyText.includes('таймер приостановлен');
  const notStarted =
    bodyText.includes('not started yet') ||
    bodyText.includes('еще не запущен');
  const fallbackModalOpen =
    bodyText.includes('did not open a new tab') ||
    bodyText.includes('open the site with this link') ||
    bodyText.includes('open the video with this link') ||
    bodyText.includes('браузер не открыл') ||
    bodyText.includes('откройте сайт по этой ссылке');

  const ctaLabels = [
    'open the video',
    'open the website',
    'open the site',
    'open video',
    'open site',
    'open link',
    'watch the video',
    'приступить к просмотру',
    'открыть видео',
    'открыть сайт',
  ];
  const rawBtns = Array.from(document.querySelectorAll('a, button, [role="button"], div[onclick], span[onclick]')).filter(
    (el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.15) return false;
      if (el.disabled || el.getAttribute('aria-disabled') === 'true' || style.pointerEvents === 'none') return false;
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 18 || r.bottom <= 0 || r.top >= window.innerHeight) return false;
      const t = (el.innerText || el.textContent || '').trim().toLowerCase();
      return t.length > 0 && t.length <= 48 && ctaLabels.some((lbl) => t.includes(lbl));
    }
  );
  const ctaButtons = rawBtns
    .filter((el) => !rawBtns.some((other) => other !== el && el.contains(other)))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
    })
    .sort((a, b) => (Math.abs(a.cy - b.cy) <= 18 ? a.cx - b.cx : a.cy - b.cy));

  const parseTimerToken = (raw) => {
    const txt = String(raw || '').trim();
    if (!txt || /[$€₽%.,]/.test(txt)) return 0;
    const mmss = txt.match(/^(\\d{1,2}):(\\d{2})$/);
    if (mmss) {
      const total = Number(mmss[1]) * 60 + Number(mmss[2]);
      if (total >= 1 && total <= 900) return total;
    }
    const m = txt.match(/^(\\d{1,3})(?:\\s*(?:s|sec|secs|seconds|с|сек)\\.?)?$/i);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 900) return n;
    }
    return 0;
  };

  let remainingSec = 0;
  const vh = window.innerHeight || 914;
  const nodes = Array.from(document.querySelectorAll('span, div, p, strong, b, svg text, [class*="timer" i], [class*="count" i]'));
  for (const el of nodes) {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.15) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.top < vh * 0.35) continue;
    const val = parseTimerToken(el.textContent);
    if (val > 0) {
      remainingSec = val;
      break;
    }
  }
  if (remainingSec === 0) {
    const m2 = bodyText.match(/\\b(\\d{1,3})\\s*(?:sec|seconds|сек)\\b/i);
    if (m2) {
      const n = Number(m2[1]);
      if (n >= 1 && n <= 900) remainingSec = n;
    }
  }

  return {
    cloudflareOpen,
    quizOpen,
    timerPaused,
    notStarted,
    fallbackModalOpen,
    ctaCount: ctaButtons.length,
    ctaButtons,
    remainingSec,
    url,
  };
})();
`;

/**
 * 3-Tier Auto-Skip lookup strictly targeting the Skip (>|) icon immediately LEFT of Flag
 * in the bottom surfing footer bar (top >= 55% of viewport height).
 * Strictly forbids clicking flag, report, complaint, close, dismiss, or exit.
 */
const FIND_SKIP_BUTTON_SCRIPT = `
(() => {
  const vh = window.innerHeight || 914;
  const vw = window.innerWidth || 411;

  const isForbidden = (el) => {
    const meta = (
      (el.getAttribute('aria-label') || '') + ' ' +
      (el.getAttribute('title') || '') + ' ' +
      (el.getAttribute('data-testid') || '') + ' ' +
      (el.className || '') + ' ' +
      (el.textContent || '') + ' ' +
      (el.innerHTML || '')
    ).toLowerCase();
    return (
      meta.includes('flag') ||
      meta.includes('report') ||
      meta.includes('complaint') ||
      meta.includes('жалоб') ||
      meta.includes('close') ||
      meta.includes('dismiss') ||
      meta.includes('exit') ||
      meta.includes('закрыт')
    );
  };

  const clickable = Array.from(document.querySelectorAll('button, a, [role="button"], [tabindex], svg'))
    .map((node) => (node.tagName.toLowerCase() === 'svg' ? node.closest('button, a, [role="button"], div') || node : node))
    .filter((el, idx, arr) => arr.indexOf(el) === idx)
    .filter((el) => {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.15) return false;
      const r = el.getBoundingClientRect();
      return (
        r.width >= 14 &&
        r.height >= 14 &&
        r.width <= 84 &&
        r.height <= 84 &&
        r.top >= vh * 0.55 &&
        r.bottom <= vh + 4
      );
    });

  // Tier 1: Explicit semantic match for Skip / Next (never forbidden)
  const tier1 = clickable.find((el) => {
    if (isForbidden(el)) return false;
    const meta = (
      (el.getAttribute('aria-label') || '') + ' ' +
      (el.getAttribute('title') || '') + ' ' +
      (el.getAttribute('data-testid') || '') + ' ' +
      (el.textContent || '')
    ).toLowerCase();
    return (
      (meta.includes('skip') || meta.includes('next') || meta.includes('пропуст')) &&
      el.getBoundingClientRect().left >= vw * 0.35
    );
  });
  if (tier1) {
    const r = tier1.getBoundingClientRect();
    return { tier: 1, cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
  }

  // Tier 2: Locate Flag / Report / Complaint icon, then pick clickable icon directly to its LEFT on same horizontal row
  const flagEl = clickable.find((el) => {
    const meta = (
      (el.getAttribute('aria-label') || '') + ' ' +
      (el.getAttribute('title') || '') + ' ' +
      (el.className || '') + ' ' +
      (el.innerHTML || '')
    ).toLowerCase();
    return meta.includes('flag') || meta.includes('report') || meta.includes('complaint') || meta.includes('жалоб');
  });

  if (flagEl) {
    const fr = flagEl.getBoundingClientRect();
    const fCy = fr.top + fr.height / 2;
    const leftNeighbor = clickable
      .filter((el) => {
        if (el === flagEl || isForbidden(el)) return false;
        const r = el.getBoundingClientRect();
        const cy = r.top + r.height / 2;
        return r.right <= fr.left + 12 && Math.abs(cy - fCy) <= 28;
      })
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];

    if (leftNeighbor) {
      const r = leftNeighbor.getBoundingClientRect();
      return { tier: 2, cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
    }
  }

  // Tier 3: Horizontal row cluster fallback for [Skip, Flag, Close] in bottom-right surfing footer
  const rightIcons = clickable
    .filter((el) => el.getBoundingClientRect().left >= vw * 0.45)
    .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);

  for (let i = 0; i < rightIcons.length; i++) {
    const anchor = rightIcons[i];
    const ar = anchor.getBoundingClientRect();
    const aCy = ar.top + ar.height / 2;
    const rowCluster = rightIcons.filter((el) => {
      const r = el.getBoundingClientRect();
      return Math.abs((r.top + r.height / 2) - aCy) <= 22;
    });
    if (rowCluster.length >= 3) {
      const candidate = rowCluster[0]; // Leftmost icon in [Skip, Flag, Close]
      if (candidate && !isForbidden(candidate)) {
        const r = candidate.getBoundingClientRect();
        return { tier: 3, cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
      }
    }
  }

  return null;
})();
`;

/**
 * Inspects the Shape Verification Quiz modal:
 * Extracts direct PNG DataURLs (where accessible) AND exact visualViewport ratios { lRatio, tRatio, rRatio, bRatio }
 * for both the small Target shape card and the large Puzzle picture.
 */
const INSPECT_SURF_QUIZ_SCRIPT = `
(() => {
  const vw = (window.visualViewport && window.visualViewport.width) || window.innerWidth || 411;
  const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 914;
  const vLeft = (window.visualViewport && window.visualViewport.offsetLeft) || 0;
  const vTop = (window.visualViewport && window.visualViewport.offsetTop) || 0;

  const toRatios = (r) => ({
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    lRatio: Math.max(0, Math.min(1, (r.left - vLeft) / vw)),
    tRatio: Math.max(0, Math.min(1, (r.top - vTop) / vh)),
    rRatio: Math.max(0, Math.min(1, (r.right - vLeft) / vw)),
    bRatio: Math.max(0, Math.min(1, (r.bottom - vTop) / vh)),
  });

  const isVisibleEl = (el) => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.15) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 18 || r.height < 18) return false;
    if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) return false;
    if (el.tagName.toLowerCase() === 'img' && (!el.complete || el.naturalWidth === 0)) return false;
    return true;
  };

  const quizPhrases = [
    'tap the same shape',
    'pass the check to keep',
    'same shape in the picture',
    'нажмите на такую же фигуру',
    'выберите такую же фигуру',
  ];

  // Find deepest visible element containing quiz prompt text (prioritize "tap the same shape")
  let promptEl = null;
  let promptRank = 99;
  const textCandidates = Array.from(document.querySelectorAll('h1, h2, h3, h4, p, span, div, label, strong'));
  for (const el of textCandidates) {
    if (!isVisibleEl(el)) continue;
    const txt = (el.innerText || el.textContent || '').trim().toLowerCase();
    if (!txt || txt.length > 220) continue;
    const isExactTap =
      txt.includes('tap the same shape') ||
      txt.includes('same shape in the picture') ||
      txt.includes('нажмите на такую же фигуру') ||
      txt.includes('выберите такую же фигуру');
    const isQuizPhrase = isExactTap || quizPhrases.some((ph) => txt.includes(ph));
    if (!isQuizPhrase) continue;
    const rank = isExactTap ? 0 : 1;
    const r = el.getBoundingClientRect();
    const area = r.width * r.height;
    const curArea = promptEl ? promptEl.getBoundingClientRect().width * promptEl.getBoundingClientRect().height : Infinity;
    if (rank < promptRank || (rank === promptRank && (promptEl?.contains(el) || area < curArea))) {
      promptEl = el;
      promptRank = rank;
    }
  }

  // Walk up from promptEl to locate the smallest quiz modal container holding >= 2 distinct media items
  let scopeRoot = document.body;
  if (promptEl) {
    let cur = promptEl;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const r = cur.getBoundingClientRect();
      const mediaInside = Array.from(cur.querySelectorAll('img, canvas, svg')).filter((m) => {
        if (!isVisibleEl(m)) return false;
        if (m.closest('button, a, [role="button"]')) return false;
        const mr = m.getBoundingClientRect();
        return mr.width >= 20 && mr.height >= 20;
      });
      const hasLargePuzzle = mediaInside.some((m) => {
        const mr = m.getBoundingClientRect();
        return mr.width >= 110 && mr.height >= 90;
      });
      if (hasLargePuzzle && mediaInside.length >= 2 && r.width >= 160 && r.height >= 160) {
        scopeRoot = cur;
        break;
      }
      cur = cur.parentElement;
    }
  }

  const collectMedia = (root) =>
    Array.from(root.querySelectorAll('img, canvas, svg')).filter((el) => {
      if (!isVisibleEl(el)) return false;
      // Ignore small UI icons inside buttons/links (e.g. close X, refresh icon)
      if (el.closest('button, a, [role="button"]')) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 20) return false;
      return true;
    });

  let mediaEls = collectMedia(scopeRoot);
  if (mediaEls.length < 2 && scopeRoot !== document.body) {
    mediaEls = collectMedia(document.body);
  }
  if (mediaEls.length < 2) {
    return { ready: false };
  }

  // Deduplicate nested media (e.g. svg inside canvas wrapper) and prioritize <img> / <canvas> for puzzle
  const ranked = mediaEls
    .map((el) => {
      const r = el.getBoundingClientRect();
      const tag = el.tagName.toLowerCase();
      return { el, r, tag, area: r.width * r.height };
    })
    .sort((a, b) => b.area - a.area);

  const puzzleItem =
    ranked.find((item) => (item.tag === 'img' || item.tag === 'canvas') && item.r.width >= 110 && item.r.height >= 90) ||
    ranked.find((item) => item.r.width >= 110 && item.r.height >= 90);

  if (!puzzleItem) {
    return { ready: false };
  }

  // Verify puzzle center is not hidden behind an unrelated overlay
  try {
    const pCx = Math.round(puzzleItem.r.left + puzzleItem.r.width / 2);
    const pCy = Math.round(puzzleItem.r.top + puzzleItem.r.height / 2);
    const topEl = document.elementFromPoint(pCx, pCy);
    if (topEl && scopeRoot !== document.body && !scopeRoot.contains(topEl) && !puzzleItem.el.contains(topEl)) {
      return { ready: false };
    }
  } catch {}

  const promptRect = promptEl ? promptEl.getBoundingClientRect() : null;
  const targetCandidates = ranked.filter(
    (item) =>
      item.el !== puzzleItem.el &&
      !puzzleItem.el.contains(item.el) &&
      !item.el.contains(puzzleItem.el) &&
      item.r.width >= 20 &&
      item.r.height >= 20 &&
      item.r.width <= 150 &&
      item.r.height <= 150 &&
      item.area < puzzleItem.area * 0.45
  );

  if (targetCandidates.length === 0) {
    return { ready: false };
  }

  // Pick the target shape closest to the quiz prompt / directly above the puzzle picture
  targetCandidates.sort((a, b) => {
    const score = (it) => {
      let s = 0;
      const cx = it.r.left + it.r.width / 2;
      const cy = it.r.top + it.r.height / 2;
      if (cy <= puzzleItem.r.top + 30) s -= 400;
      if (it.tag === 'img' || it.tag === 'canvas') s -= 120;
      if (promptRect) {
        const px = promptRect.left + promptRect.width / 2;
        const py = promptRect.top + promptRect.height / 2;
        s += Math.hypot(cx - px, cy - py);
      } else {
        const pux = puzzleItem.r.left + puzzleItem.r.width / 2;
        const puy = puzzleItem.r.top;
        s += Math.hypot(cx - pux, cy - puy);
      }
      return s;
    };
    return score(a) - score(b);
  });

  const targetItem = targetCandidates[0];

  const extractPngDataUrl = (el) => {
    try {
      const tag = el.tagName.toLowerCase();
      if (tag === 'canvas') {
        return el.toDataURL('image/png');
      }
      if (tag === 'img') {
        const src = String(el.currentSrc || el.src || '');
        if (src.startsWith('data:image/png')) return src;
        const c = document.createElement('canvas');
        c.width = el.naturalWidth || Math.round(el.getBoundingClientRect().width);
        c.height = el.naturalHeight || Math.round(el.getBoundingClientRect().height);
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(el, 0, 0, c.width, c.height);
          return c.toDataURL('image/png');
        }
      }
    } catch {}
    return null;
  };

  const targetDataUrl = extractPngDataUrl(targetItem.el);
  const puzzleDataUrl = extractPngDataUrl(puzzleItem.el);
  const tSrc = String(targetItem.el.currentSrc || targetItem.el.src || '').slice(0, 120);
  const pSrc = String(puzzleItem.el.currentSrc || puzzleItem.el.src || '').slice(0, 120);
  const puzzleSignature =
    tSrc + '|' + pSrc + '|' + (targetDataUrl ? targetDataUrl.slice(-48) : '') + '|' + (puzzleDataUrl ? puzzleDataUrl.slice(-48) : '');

  return {
    ready: true,
    targetDataUrl,
    puzzleDataUrl,
    puzzleSignature,
    targetBox: toRatios(targetItem.r),
    puzzleBox: toRatios(puzzleItem.r),
  };
})();
`;

const CLICK_NEW_PICTURE_SCRIPT = `
(() => {
  const vw = window.innerWidth || 411;
  const vh = window.innerHeight || 914;
  const candidates = Array.from(document.querySelectorAll('button, a, [role="button"], span, div')).filter((el) => {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 0.15) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 16 || r.height > 68 || r.width > vw * 0.88) return false;
    if (r.bottom <= 0 || r.top >= vh) return false;
    const t = (el.innerText || el.textContent || '').trim().toLowerCase();
    if (!t || t.length > 42) return false;
    return t.includes('new picture') || t.includes('другая картинка') || t.includes('обновить картинку');
  });
  if (candidates.length === 0) return null;
  // Pick the tightest leaf button/link element (never an outer modal wrapper)
  candidates.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const tagScore = (el) => /^(a|button)$/i.test(el.tagName) ? 0 : 1;
    return tagScore(a) - tagScore(b) || (ra.width * ra.height) - (rb.width * rb.height);
  });
  const target = candidates[0];
  const r = target.getBoundingClientRect();
  return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
})();
`;

const YOUTUBE_AUTOPLAY_SCRIPT = `
(() => {
  const videos = Array.from(document.querySelectorAll('video'));
  let playing = false;
  let videoRect = null;

  for (const v of videos) {
    try {
      v.muted = true;
      v.playsInline = true;
      const r = v.getBoundingClientRect();
      if (r.width >= 60 && r.height >= 40 && !videoRect) {
        videoRect = { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
      }
      if (!v.paused && v.readyState >= 2) {
        playing = true;
      } else {
        v.play().catch(() => {});
      }
    } catch {}
  }

  if (!playing) {
    const playBtn = document.querySelector(
      '.ytp-large-play-button, .ytp-play-button, button[aria-label*="Play" i], button[aria-label*="Воспроизвести" i]'
    );
    if (playBtn) {
      const pr = playBtn.getBoundingClientRect();
      if (pr.width >= 16 && pr.height >= 16) {
        try { playBtn.click(); } catch {}
        if (!videoRect) {
          videoRect = { cx: Math.round(pr.left + pr.width / 2), cy: Math.round(pr.top + pr.height / 2) };
        }
      }
    }
  }

  return { hasVideo: videos.length > 0, playing, videoRect };
})();
`;

const INSPECT_CLOUDFLARE_WIDGET_SCRIPT = `
(() => {
  const vw = window.innerWidth || 411;
  const vh = window.innerHeight || 914;
  const bodyText = (document.body?.innerText || '').toLowerCase();
  const respInput = document.querySelector(
    'input[name="cf-turnstile-response"], textarea[name="cf-turnstile-response"]'
  );
  const hasResponseToken = Boolean(respInput && String(respInput.value || '').trim().length > 12);

  const iframes = Array.from(document.querySelectorAll('iframe')).filter((fr) => {
    const src = (fr.getAttribute('src') || fr.src || '').toLowerCase();
    const title = (fr.getAttribute('title') || '').toLowerCase();
    return src.includes('challenges.cloudflare.com') || src.includes('turnstile') || title.includes('cloudflare');
  });
  const visibleIframe = iframes.find((fr) => {
    const r = fr.getBoundingClientRect();
    return r.width > 40 && r.height > 20;
  });

  // Walk direct / shadow hosts for Turnstile (handles closed Shadow DOM wrappers cleanly)
  const rawHost = document.querySelector(
    '.cf-turnstile, [data-sitekey], [id^="cf-chl-widget"], input[name="cf-turnstile-response"]'
  );
  let hostEl = rawHost ? (rawHost.tagName === 'INPUT' ? rawHost.parentElement : rawHost) : null;
  if (hostEl) {
    const hr = hostEl.getBoundingClientRect();
    if (hr.width > 340 || hr.height < 40) {
      const innerCard = Array.from(hostEl.querySelectorAll('div, iframe')).find((d) => {
        const dr = d.getBoundingClientRect();
        return dr.width >= 240 && dr.width <= 330 && dr.height >= 48 && dr.height <= 96;
      });
      if (innerCard) hostEl = innerCard;
    }
  }

  // Locate the "Confirm that you are not a robot" bottom sheet / modal if present
  let modalEl = null;
  const modalCandidates = Array.from(document.querySelectorAll('div, section, dialog, [role="dialog"]'));
  for (const el of modalCandidates) {
    const t = (el.innerText || '').toLowerCase();
    if (!t.includes('not a robot') && !t.includes('waits for the check') && !t.includes('вы не робот')) continue;
    const r = el.getBoundingClientRect();
    if (r.width >= 200 && r.height >= 90 && r.height <= vh * 0.72) {
      if (!modalEl || r.width * r.height < modalEl.getBoundingClientRect().width * modalEl.getBoundingClientRect().height) {
        modalEl = el;
      }
    }
  }

  const targetBoxEl = visibleIframe || hostEl;
  const isModalVisible =
    Boolean(visibleIframe) ||
    Boolean(modalEl) ||
    bodyText.includes('confirm that you are not a robot') ||
    bodyText.includes('confirm you are not a robot') ||
    bodyText.includes('подтвердите, что вы не робот') ||
    (bodyText.includes('waits for the check') && bodyText.includes('pass it now')) ||
    (Boolean(hostEl) && hostEl.getBoundingClientRect().height > 20 && bodyText.includes('pass the check'));

  if (!isModalVisible) {
    return { open: false, hasResponseToken };
  }

  const scrollTarget = targetBoxEl || modalEl;
  if (scrollTarget) {
    const r1 = scrollTarget.getBoundingClientRect();
    if (r1.top < 12 || r1.bottom > vh - 8) {
      try {
        scrollTarget.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      } catch {}
    }
  }

  const mR = modalEl ? modalEl.getBoundingClientRect() : null;
  const modalRect = mR && mR.width >= 180 && mR.height >= 70
    ? { left: mR.left, top: mR.top, width: mR.width, height: mR.height }
    : { left: 0, top: Math.round(vh * 0.56), width: vw, height: Math.round(vh * 0.44) };

  if (targetBoxEl) {
    const r = targetBoxEl.getBoundingClientRect();
    if (r.width >= 180 && r.height >= 40) {
      const clipped = r.left < 2 || r.width < 200;
      const widgetLeft = r.width > 335 ? Math.max(r.left, Math.round((vw - 300) / 2)) : r.left;
      const widgetWidth = r.width > 335 ? Math.min(300, vw - 16) : r.width;
      const rawCx =
        widgetLeft >= 0
          ? widgetLeft + Math.min(30, Math.max(24, Math.round(widgetWidth * 0.095)))
          : Math.max(18, Math.round((widgetLeft + widgetWidth) * 0.12));
      const cx = Math.max(14, Math.min(vw - 24, Math.round(rawCx)));
      const cy = Math.max(20, Math.min(vh - 16, Math.round(r.top + r.height / 2)));
      return {
        open: true,
        foundWidget: true,
        clipped,
        hasResponseToken,
        cx,
        cy,
        vw,
        vh,
        rect: { left: r.left, top: r.top, width: r.width, height: r.height },
        modalRect,
        iframeSrc: visibleIframe ? (visibleIframe.getAttribute('src') || visibleIframe.src || '') : '',
      };
    }
  }

  // Fallback when Turnstile iframe is hidden inside closed Shadow DOM: let bitmap scanner inspect full modal bottom half
  return {
    open: true,
    foundWidget: false,
    hasResponseToken,
    vw,
    vh,
    rect: modalRect,
    modalRect,
    cx: Math.round(Math.max(16, (vw - 300) / 2 + 28)),
    cy: Math.round(modalRect.top + modalRect.height * 0.78),
  };
})();
`;

const RESTORE_TURNSTILE_MODAL_SCRIPT = `(() => true)();`;

module.exports = {
  INSPECT_SURF_PAGE_SCRIPT,
  INSPECT_SURF_TIMER_ONLY_SCRIPT,
  FIND_SKIP_BUTTON_SCRIPT,
  INSPECT_SURF_QUIZ_SCRIPT,
  CLICK_NEW_PICTURE_SCRIPT,
  YOUTUBE_AUTOPLAY_SCRIPT,
  INSPECT_CLOUDFLARE_WIDGET_SCRIPT,
  RESTORE_TURNSTILE_MODAL_SCRIPT,
};
