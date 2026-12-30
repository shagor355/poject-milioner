/**
 * Production-Grade PR.social Instagram Follow & Like Automation Engine
 *
 * Implements the full `https://pr.social/tasks` Instagram workflow:
 *  - Page health & `/my-tasks` SPA drift recovery + non-English detection
 *  - Instagram network filter switching + 5-min Follow-Break -> Likes fallback
 *  - FollowLimitManager (hourly/daily caps, OFF/Unlimited by default)
 *  - Smallest-card task scanner, missed-task guard & modal "Next task" chaining
 *  - Isolated Tab 2 Overlay WebView (45s timeout + NonCancellable reset)
 *  - Zero-Undo protection, safe-band scroll, single native tap, PNG bitmap red-heart
 *    pixel verification (`R>170, G<100, B<115`), 1x JS fallback & 1.6s hold-verify
 *  - Auto-cancel on broken/login/rate-limit, 4m IG cooldown, 2-5 task periodic refresh
 *  - Task handle/signature deduplication so completed/skipped tasks never repeat
 */
'use strict';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

class FollowLimitManager {
  constructor() {
    this.followTimestamps = new Map();
  }

  prune(browserId, now = Date.now()) {
    const list = this.followTimestamps.get(browserId) || [];
    const cutoff24h = now - 24 * 60 * 60 * 1000;
    const pruned = list.filter((ts) => ts >= cutoff24h);
    this.followTimestamps.set(browserId, pruned);
    return pruned;
  }

  recordFollow(browserId) {
    const now = Date.now();
    const list = this.prune(browserId, now);
    list.push(now);
    this.followTimestamps.set(browserId, list);
  }

  getCounts(browserId, now = Date.now()) {
    const list = this.prune(browserId, now);
    const cutoff1h = now - 60 * 60 * 1000;
    let hourlyCount = 0;
    let oldestInHour = now;
    for (const ts of list) {
      if (ts >= cutoff1h) {
        hourlyCount += 1;
        if (ts < oldestInHour) oldestInHour = ts;
      }
    }
    return {
      hourlyCount,
      dailyCount: list.length,
      oldestInHour,
    };
  }

  canFollow(browserId, settings) {
    const now = Date.now();
    const { hourlyCount, dailyCount, oldestInHour } = this.getCounts(browserId, now);
    if (!settings || !settings.followLimitsEnabled) {
      return { allowed: true, hourlyCount, dailyCount };
    }
    const hourlyCap = Number(settings.igHourlyLimit ?? settings.hourlyLimit ?? 0);
    const dailyCap = Number(settings.igDailyLimit ?? settings.dailyLimit ?? 0);

    if (hourlyCap > 0 && hourlyCount >= hourlyCap) {
      const waitMs = Math.max(30_000, oldestInHour + 60 * 60 * 1000 - now);
      return {
        allowed: false,
        reason: `Follow limit reached (${hourlyCount}/${hourlyCap}/hr)`,
        cooldownSec: Math.min(300, Math.ceil(waitMs / 1000)),
        hourlyCount,
        dailyCount,
      };
    }
    if (dailyCap > 0 && dailyCount >= dailyCap) {
      return {
        allowed: false,
        reason: `Daily follow limit reached (${dailyCount}/${dailyCap}/day)`,
        cooldownSec: 300,
        hourlyCount,
        dailyCount,
      };
    }
    return { allowed: true, hourlyCount, dailyCount };
  }
}

class PrSocialIgEngine {
  constructor(hostEngine) {
    this.host = hostEngine;
    this.followLimits = new FollowLimitManager();
    this.igStates = new Map();
  }

  getState(browserId) {
    let st = this.igStates.get(browserId);
    if (!st) {
      st = {
        igFollowPauseActive: false,
        igFollowRecheckUntilMs: 0,
        igCooldownUntilMs: 0,
        checkedTasksSinceRefresh: 0,
        refreshEveryThreshold: randomInt(2, 5),
        lastRefreshAt: 0,
        consecutiveEmptyScans: 0,
        nonEnglishWarned: false,
        recentHandledTasks: new Map(),
        lastTappedCardSig: '',
        lastTappedCardCount: 0,
        ownAccountHandle: '',
        lastOpenedTargetUrl: '',
        typeFilterMode: '',
        hydratingRetries: 0,
        consecutiveErrors: 0,
      };
      this.igStates.set(browserId, st);
    }
    return st;
  }

  resetBrowserState(browserId) {
    this.igStates.delete(browserId);
  }

  extractTaskSignatures(textOrUrl, ownHandle = '') {
    const raw = String(textOrUrl || '').trim();
    if (!raw) return [];
    const sigs = [];
    const own = String(ownHandle || '').replace(/^@/, '').trim().toLowerCase();
    // Strip own ACCOUNT @handle and top header "N tasks · @handle" before extracting target handles
    const cleanedRaw = raw
      .replace(/account\s+@[a-z0-9_.]{2,40}/gi, ' ')
      .replace(/\d+\s+tasks\s*·\s*@[a-z0-9_.]{2,40}/gi, ' ');
    const lower = cleanedRaw.toLowerCase();

    const handleMatches = lower.matchAll(/@([a-z0-9_.]{2,40})/gi);
    for (const m of handleMatches) {
      const h = (m[1] || '').toLowerCase();
      if (h && h !== own) {
        sigs.push(`@${h}`);
        break;
      }
    }

    const urlMatch = raw.match(/(?:https?:\/\/)?(?:www\.)?instagram\.com\/[^\s"'<>]+/i);
    if (urlMatch) {
      try {
        const norm = /^https?:\/\//i.test(urlMatch[0]) ? urlMatch[0] : `https://${urlMatch[0]}`;
        const u = new URL(norm);
        const cleanPath = (u.pathname || '').toLowerCase().replace(/\/+$/, '');
        if (cleanPath && cleanPath !== '/') {
          sigs.push(`ig:${cleanPath}`);
        }
      } catch {}
    }

    const normalized = lower
      .replace(/\b\d[\d,]*\s*left\b/g, '')
      .replace(/\$\d+\.\d+/g, '')
      .replace(/\b(in progress|on review|reward|places left|started|today|\d{1,2}:\d{2})\b/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 96);
    if (normalized.length >= 16 && !/^follow on instagram$|^like on instagram$/i.test(normalized)) {
      sigs.push(`txt:${normalized}`);
    }
    return Array.from(new Set(sigs));
  }

  pruneHandledTasks(st, ttlMs = 15 * 60 * 1000) {
    const now = Date.now();
    if (!st.recentHandledTasks) {
      st.recentHandledTasks = new Map();
    }
    for (const [k, ts] of st.recentHandledTasks.entries()) {
      if (now - ts > ttlMs) {
        st.recentHandledTasks.delete(k);
      }
    }
    return Array.from(st.recentHandledTasks.keys());
  }

  recordHandledTask(st, ...inputs) {
    if (!st.recentHandledTasks) {
      st.recentHandledTasks = new Map();
    }
    const now = Date.now();
    for (const inp of inputs) {
      for (const sig of this.extractTaskSignatures(inp, st.ownAccountHandle)) {
        st.recentHandledTasks.set(sig, now);
      }
    }
    if (st.recentHandledTasks.size > 200) {
      const oldestKey = st.recentHandledTasks.keys().next().value;
      if (oldestKey) st.recentHandledTasks.delete(oldestKey);
    }
  }

  isRecentlyHandled(st, ...inputs) {
    this.pruneHandledTasks(st);
    for (const inp of inputs) {
      for (const sig of this.extractTaskSignatures(inp, st.ownAccountHandle)) {
        if (st.recentHandledTasks.has(sig)) return true;
      }
    }
    return false;
  }

  async dispatchSingleNativeTap(wc, cx, cy) {
    if (!wc || wc.isDestroyed()) return;
    const zoom = typeof wc.getZoomFactor === 'function' ? wc.getZoomFactor() || 1 : 1;
    const jitterX = this.host.settings?.humanMode ? randomInt(-3, 3) : 0;
    const jitterY = this.host.settings?.humanMode ? randomInt(-3, 3) : 0;
    const x = Math.max(4, Math.round(cx * zoom + jitterX));
    const y = Math.max(4, Math.round(cy * zoom + jitterY));
    try {
      wc.setBackgroundThrottling(false);
    } catch {}

    const inactive = typeof this.host.isMainWindowInactive === 'function' && this.host.isMainWindowInactive();
    if (inactive && typeof this.host.triggerDomCoordinateClick === 'function') {
      // In minimized/background mode, trigger one clean synthetic pointer/click sequence at (cx, cy)
      await this.host.triggerDomCoordinateClick(wc, cx, cy, false);
      return;
    }

    try {
      wc.sendInputEvent({ type: 'mouseMove', x: Math.max(2, x - 12), y: Math.max(2, y - 8) });
      await sleep(25);
      wc.sendInputEvent({ type: 'mouseMove', x, y });
      await sleep(30);
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      await sleep(45);
      wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    } catch {}
  }

  async inspectTaskPageHealth(tab1) {
    const res = await tab1
      .executeJavaScript(
        `(() => {
          const href = location.href || '';
          const ready = document.readyState || '';
          const bodyText = (document.body?.innerText || '').trim();
          const lower = bodyText.toLowerCase();
          const hasPassword = Boolean(document.querySelector('input[type="password"]'));
          const authPath = /\\/login|\\/auth|\\/signin/i.test(href);
          if (hasPassword || (authPath && /sign in|log in|login|войти/i.test(bodyText))) {
            return { ok: false, status: 'LOGIN_REQUIRED', href };
          }
          const isMyTasksDrift =
            /\\/my-tasks/i.test(href) ||
            (/last 30 days/i.test(lower) && (/on review/i.test(lower) || /rejected/i.test(lower)));
          if (isMyTasksDrift) {
            return { ok: false, status: 'DRIFT_MY_TASKS', href };
          }
          const hasSpinner = Boolean(
            document.querySelector('.spinner, .loader, [role="progressbar"], [class*="skeleton" i]')
          );
          if (ready !== 'complete' || bodyText.length < 20 || (hasSpinner && bodyText.length < 70)) {
            return { ok: false, status: 'HYDRATING', href, ready };
          }
          const hasEnglishTasks =
            /follow on |like on |no tasks|tasks|today\\s*\\$/i.test(lower);
          const hasCyrillicOrNonEn =
            /[а-яё]{4,}/i.test(bodyText) && !/follow on instagram|like on instagram/i.test(lower);
          return {
            ok: true,
            status: 'HEALTHY',
            href,
            nonEnglish: hasCyrillicOrNonEn || (!hasEnglishTasks && bodyText.length > 80 && /zadani|podpis|layk|задан|подпис|лайк/i.test(lower)),
          };
        })();`,
        true
      )
      .catch(() => null);
    return res || { ok: false, status: 'HYDRATING', href: '' };
  }

  async safeRefreshTasksPage(tab1, st) {
    const now = Date.now();
    const waitElapsed = now - st.lastRefreshAt;
    if (waitElapsed < 1400) {
      await sleep(1400 - waitElapsed);
    }
    st.lastRefreshAt = Date.now();
    st.lastTappedCardSig = '';
    st.lastTappedCardCount = 0;
    st.hydratingRetries = 0;
    st.typeFilterMode = '';

    const currentUrl = typeof tab1.getURL === 'function' ? tab1.getURL() || '' : '';
    if (currentUrl.includes('pr.social/tasks') && typeof tab1.reloadIgnoringCache === 'function') {
      try {
        tab1.reloadIgnoringCache();
      } catch {
        await tab1.loadURL('https://pr.social/tasks').catch(() => {});
      }
    } else {
      await tab1.loadURL('https://pr.social/tasks').catch(() => {});
    }

    for (let i = 0; i < 14; i++) {
      await sleep(250);
      const health = await this.inspectTaskPageHealth(tab1);
      if (health.status !== 'HYDRATING') break;
    }
    // Always switch back to the Instagram section after refresh
    await this.switchPrSocialFilter(tab1, 'instagram');
  }

  async switchPrSocialFilter(tab1, network = 'instagram') {
    const checkOrClick = async (mode) => {
      return tab1
        .executeJavaScript(
          `(() => {
            const net = ${JSON.stringify(network)};
            const mode = ${JSON.stringify(mode)};
            const bodyText = (document.body?.innerText || '').toLowerCase();
            const urlHasNet = new RegExp('[?&]net=' + net + '(?:&|$)', 'i').test(location.search || '');
            const headerHasNet =
              new RegExp(net + '\\\\s*(?:\\\\n|·)\\\\s*(?:\\\\d+\\\\s*tasks\\\\s*·\\\\s*@|@)', 'i').test(bodyText) &&
              !/all\\s+networks\\s*\\n\\s*\\d+\\s+tasks/i.test(bodyText);

            const ownMatch = bodyText.match(/(?:\\d+\\s*tasks\\s*·\\s*@|account\\s+@)([a-z0-9_.]{2,40})/i);
            const ownHandle = ownMatch ? ownMatch[1].toLowerCase() : '';

            const isTabVisible = (el) => {
              const r = el.getBoundingClientRect();
              if (r.width < 20 || r.height < 16 || r.top > 280) return false;
              const st = getComputedStyle(el);
              return st.display !== 'none' && st.visibility !== 'hidden';
            };

            const selectors = [
              '.scope button.sl[data-net="' + net + '"]',
              '[data-net="' + net + '"]',
              '[data-macrodroid="' + net + 'x"]',
              'button, a, [role="button"], [role="tab"]'
            ];
            let target = null;
            for (const sel of selectors) {
              const list = Array.from(document.querySelectorAll(sel));
              target = list.find((el) => {
                if (!isTabVisible(el)) return false;
                if (sel !== 'button, a, [role="button"], [role="tab"]') return true;
                const t = (el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim().toLowerCase();
                if (t === net || t.startsWith(net + ' ') || t.includes(net + ' ·')) return true;
                const img = el.querySelector('img');
                const imgMeta = img ? ((img.getAttribute('alt') || '') + ' ' + (img.getAttribute('src') || '')).toLowerCase() : '';
                return imgMeta.includes(net);
              });
              if (target) break;
            }

            // Fallback for PR.social square icon tab strip ([All] [YT 0] [IG 51] [TT 6] [+20])
            if (!target && net === 'instagram') {
              const topButtons = Array.from(document.querySelectorAll('button, a, [role="button"], [role="tab"]')).filter(isTabVisible);
              const allBtn = topButtons.find((el) => /^all$/i.test((el.innerText || '').trim()));
              if (allBtn && allBtn.parentElement) {
                const siblings = Array.from(allBtn.parentElement.children).filter(isTabVisible);
                // Instagram SVG has a camera square + circle OR sits at index 2 after All and YouTube
                target =
                  siblings.find((el) => el !== allBtn && Boolean(el.querySelector('svg circle')) && /^\\d+$/.test((el.innerText || '').trim())) ||
                  (siblings.length >= 4 && /^\\d+$/.test((siblings[2]?.innerText || '').trim()) ? siblings[2] : null);
              }
            }

            if (!target) {
              return { active: urlHasNet || headerHasNet, found: false, ownHandle };
            }
            const cls = (target.className || '').toLowerCase();
            const isActive =
              /\\b(active|on|selected|cur)\\b/.test(cls) ||
              target.getAttribute('aria-pressed') === 'true' ||
              target.getAttribute('aria-selected') === 'true' ||
              urlHasNet ||
              headerHasNet;
            if (isActive) return { active: true, found: true, ownHandle };
            if (mode === 'js') {
              target.click();
            }
            const r = target.getBoundingClientRect();
            return {
              active: false,
              found: true,
              ownHandle,
              cx: Math.round(r.left + r.width / 2),
              cy: Math.round(r.top + r.height / 2),
            };
          })();`,
          true
        )
        .catch(() => null);
    };

    const first = await checkOrClick('js');
    if (!first) return { active: false, ownHandle: '' };
    if (!first.found || first.active) return { active: Boolean(first.active), ownHandle: first.ownHandle || '' };
    await sleep(320);
    const verify1 = await checkOrClick('check');
    if (verify1?.active) return { active: true, ownHandle: verify1.ownHandle || first.ownHandle || '' };
    if (verify1?.found && typeof verify1.cx === 'number') {
      await this.dispatchSingleNativeTap(tab1, verify1.cx, verify1.cy);
      await sleep(350);
      const verify2 = await checkOrClick('check');
      return { active: Boolean(verify2?.active), ownHandle: verify2?.ownHandle || first.ownHandle || '' };
    }
    return { active: false, ownHandle: first.ownHandle || '' };
  }

  async hasIgFollowBreakBanner(tab1) {
    const res = await tab1
      .executeJavaScript(
        `(() => {
          const text = (document.body?.innerText || '').toLowerCase();
          const phrases = [
            'a break to keep your accounts safe',
            'social networks restrict accounts that do too much in an hour',
            'tasks open in portions',
            'next ones open when the timer ends',
            'hourly limit reached',
            'daily limit reached',
            'instagram is slowing down the follows',
            'follow tasks are paused',
            'your follows are being checked',
          ];
          const matched = phrases.find((p) => text.includes(p));
          if (matched) return { paused: true, reason: matched };
          if (text.includes('follows · instagram') && /break|pause|safe|limit|slow|checked|portion|timer/i.test(text)) {
            return { paused: true, reason: 'follows · instagram pause notice' };
          }
          return { paused: false, reason: '' };
        })();`,
        true
      )
      .catch(() => null);
    return res || { paused: false, reason: '' };
  }

  async inspectAndOpenTypeFilter(tab1, wantLikesOnly) {
    const trigger = await tab1
      .executeJavaScript(
        `(() => {
          const wantLikes = ${wantLikesOnly ? 'true' : 'false'};
          const els = Array.from(document.querySelectorAll('button, [role="button"], select, div'));
          const matches = els.filter((el) => {
            if (el.closest('[role="dialog"], [aria-modal="true"], nav, header, footer')) return false;
            const r = el.getBoundingClientRect();
            if (r.width < 55 || r.width > 300 || r.height < 26 || r.height > 90 || r.top < 60 || r.top > 520) return false;
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) <= 0.1) return false;
            const t = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
            if (!t || t.length > 40) return false;
            if (/\\bsort\\b|top\\s*reward/i.test(t)) return false;
            return /^type\\b/.test(t) || t.includes('type all') || t.includes('type likes') || t.includes('type only likes');
          });
          matches.sort((a, b) => {
            const ra = a.getBoundingClientRect();
            const rb = b.getBoundingClientRect();
            return ra.width * ra.height - rb.width * rb.height;
          });
          const candidate = matches[0];
          if (!candidate) return { found: false };
          const txt = (candidate.innerText || candidate.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase();
          if (wantLikes && /\\blikes?\\b/.test(txt) && !/\\ball\\b/.test(txt)) {
            return { found: true, alreadySet: true };
          }
          if (!wantLikes && /\\ball\\b/.test(txt) && !/\\blikes?\\b/.test(txt)) {
            return { found: true, alreadySet: true };
          }
          candidate.click();
          const r = candidate.getBoundingClientRect();
          return {
            found: true,
            alreadySet: false,
            cx: Math.round(r.left + r.width / 2),
            cy: Math.round(r.top + r.height / 2),
          };
        })();`,
        true
      )
      .catch(() => null);

    if (!trigger || !trigger.found) return { opened: false, alreadySet: false };
    if (trigger.alreadySet) return { opened: false, alreadySet: true };
    await sleep(240);
    const sheetOpen = await tab1
      .executeJavaScript(
        `(() => {
          const dlg = document.querySelector('[role="dialog"], [aria-modal="true"]');
          if (dlg && /all|likes|follow|type/i.test((dlg.innerText || '').toLowerCase())) return true;
          return /type of task|all types|only likes/i.test((document.body?.innerText || '').toLowerCase());
        })();`,
        true
      )
      .catch(() => false);
    if (!sheetOpen && typeof trigger.cx === 'number') {
      await this.dispatchSingleNativeTap(tab1, trigger.cx, trigger.cy);
      await sleep(260);
    }
    return { opened: true, alreadySet: false };
  }

  async selectTypeOptionInSheet(tab1, wantLikesOnly) {
    const res = await tab1
      .executeJavaScript(
        `(() => {
          const wantLikes = ${wantLikesOnly ? 'true' : 'false'};
          const targetRe = wantLikes
            ? /^(?:only\\s+)?likes?(?:\\s*\\d+)?$/i
            : /^(?:all(?:\\s+types)?)(?:\\s*\\d+)?$/i;
          const dialogRoot = document.querySelector('[role="dialog"], [aria-modal="true"]');
          const scope = dialogRoot || document;
          const nodes = Array.from(scope.querySelectorAll('button, [role="button"], [role="menuitem"], [role="option"], li, label, div, span'));
          const matches = nodes.filter((el) => {
            if (!dialogRoot && el.closest('nav, header, footer')) return false;
            const r = el.getBoundingClientRect();
            if (r.width < 40 || r.height < 22 || r.height > 92) return false;
            if (!dialogRoot && r.top < 200) return false;
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) <= 0.1) return false;
            const t = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
            if (!t || t.length > 36) return false;
            return targetRe.test(t);
          });
          matches.sort((a, b) => {
            const ra = a.getBoundingClientRect();
            const rb = b.getBoundingClientRect();
            return ra.width * ra.height - rb.width * rb.height;
          });
          const opt = matches[0];
          if (!opt) return { found: false };
          opt.click();
          const r = opt.getBoundingClientRect();
          return {
            found: true,
            cx: Math.round(r.left + r.width / 2),
            cy: Math.round(r.top + r.height / 2),
          };
        })();`,
        true
      )
      .catch(() => null);

    if (res && res.found && typeof res.cx === 'number') {
      await sleep(160);
      await this.dispatchSingleNativeTap(tab1, res.cx, res.cy);
      await sleep(340);
      return true;
    }
    return false;
  }

  async scanPrSocialTasks(tab1, allowedPhrases, excludedKeys = []) {
    if (!Array.isArray(allowedPhrases) || allowedPhrases.length === 0) {
      return { status: 'COOLDOWN_5M', cards: [] };
    }
    const res = await tab1
      .executeJavaScript(
        `(() => {
          const allowed = ${JSON.stringify(allowedPhrases.map((p) => p.toLowerCase()))};
          const excluded = new Set(${JSON.stringify(Array.isArray(excludedKeys) ? excludedKeys : [])});
          const bodyText = (document.body?.innerText || '').toLowerCase();
          const missedPhrases = [
            'all places are taken',
            'someone took the last place',
            'this task was just taken',
            'pick another one',
          ];
          if (missedPhrases.some((m) => bodyText.includes(m)) && !document.querySelector('[role="dialog"], [aria-modal="true"]')) {
            return { status: 'MISSED_TASK', cards: [] };
          }

          const inDialogOrNav = (el) =>
            Boolean(el.closest('[role="dialog"], [aria-modal="true"], nav, header, footer, aside'));
          const isVisible = (el) => {
            if (!el || inDialogOrNav(el)) return false;
            if (el.disabled || el.getAttribute('aria-disabled') === 'true') return false;
            const r = el.getBoundingClientRect();
            if (r.width < 60 || r.height < 28) return false;
            const st = getComputedStyle(el);
            return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.1;
          };

          const all = Array.from(document.querySelectorAll('div, li, a, button, tr, [role="button"], [role="listitem"]'));
          const matched = [];
          for (const el of all) {
            if (!isVisible(el)) continue;
            const t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
            if (!t || t.length < 10 || t.length > 260) continue;
            const lower = t.toLowerCase();
            if (/link account|more networks|top reward|today\\s*\\$|type\\s+all|sort\\s+top/i.test(lower)) continue;
            const phrase = allowed.find((p) => lower.includes(p));
            if (!phrase) continue;
            const r = el.getBoundingClientRect();
            const area = r.width * r.height;
            if (area <= 40 || r.height > 170) continue;
            const handleMatch = lower.match(/@([a-z0-9_.]{2,40})/i);
            const handleSig = handleMatch ? '@' + handleMatch[1].toLowerCase() : '';
            const normSig = 'txt:' + lower
              .replace(/\\b\\d[\\d,]*\\s*left\\b/g, '')
              .replace(/\\$\\d+\\.\\d+/g, '')
              .replace(/\\s+/g, ' ')
              .trim()
              .slice(0, 96);
            matched.push({
              el,
              phrase,
              text: t.slice(0, 180),
              handleSig,
              normSig,
              area,
              cx: Math.round(r.left + r.width / 2),
              cy: Math.round(r.top + r.height / 2),
              needsScroll: r.top < 36 || r.bottom > (window.innerHeight || 800) - 24,
            });
          }

          // Filter out container wrappers that contain smaller matching cards, then sort smallest area first
          const smallestFirst = matched
            .filter((item) => !matched.some((other) => other !== item && item.el.contains(other.el)))
            .sort((a, b) => a.area - b.area);

          const freshCards = smallestFirst.filter((c) => {
            if (c.handleSig && excluded.has(c.handleSig)) return false;
            if (c.normSig && excluded.has(c.normSig)) return false;
            return true;
          });

          if (freshCards.length > 0) {
            const top = freshCards[0];
            return {
              status: 'FOUND',
              cards: freshCards.slice(0, 8).map((c) => ({
                phrase: c.phrase,
                text: c.text,
                area: Math.round(c.area),
                cx: c.cx,
                cy: c.cy,
                needsScroll: c.needsScroll,
              })),
              best: {
                phrase: top.phrase,
                text: top.text,
                cx: top.cx,
                cy: top.cy,
                needsScroll: top.needsScroll,
              },
            };
          }

          if (smallestFirst.length > 0) {
            return { status: 'ALL_HANDLED', cards: [] };
          }

          if (bodyText.includes('no tasks')) {
            return { status: 'EMPTY', cards: [] };
          }
          return { status: 'EMPTY', cards: [] };
        })();`,
        true
      )
      .catch(() => null);

    return res || { status: 'EMPTY', cards: [] };
  }

  async checkMissedOrNextTaskModal(tab1) {
    const res = await tab1
      .executeJavaScript(
        `(() => {
          const vh = window.innerHeight || 800;
          const modals = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], [class*="modal" i], [class*="sheet" i], [class*="drawer" i]'))
            .filter((m) => {
              const r = m.getBoundingClientRect();
              const st = getComputedStyle(m);
              return r.width > 120 && r.height > 80 && r.bottom > 20 && r.top < vh - 20 && st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.1;
            });
          const modal = modals.length > 0 ? modals[modals.length - 1] : document.body;
          const lower = (modal.innerText || '').toLowerCase();
          const missedPhrases = [
            'all places are taken',
            'someone took the last place',
            'this task was just taken',
            'pick another one',
          ];
          const missed = missedPhrases.some((p) => lower.includes(p));
          const btns = Array.from(modal.querySelectorAll('button, a, [role="button"]')).filter((b) => {
            const r = b.getBoundingClientRect();
            const st = getComputedStyle(b);
            return r.width >= 20 && r.height >= 20 && st.display !== 'none' && st.visibility !== 'hidden';
          });
          const nextBtn = btns.find((b) => /^next\\s+task/i.test((b.innerText || '').replace(/\\s+/g, ' ').trim()));
          const waitMatch = lower.match(/next task in\\s*(\\d{1,2})\\s*s/);
          return {
            missed,
            hasNextTask: Boolean(nextBtn && !nextBtn.disabled),
            nextWaitSec: waitMatch ? Number(waitMatch[1]) : 0,
          };
        })();`,
        true
      )
      .catch(() => null);
    return res || { missed: false, hasNextTask: false, nextWaitSec: 0 };
  }

  async inspectPrSocialModalState(tab1) {
    const res = await tab1
      .executeJavaScript(
        `(() => {
          const vh = window.innerHeight || 800;
          const modals = Array.from(
            document.querySelectorAll('[role="dialog"], [aria-modal="true"], [class*="modal" i], [class*="sheet" i], [class*="drawer" i]')
          ).filter((m) => {
            const r = m.getBoundingClientRect();
            const st = getComputedStyle(m);
            return r.width > 140 && r.height > 90 && r.bottom > 20 && r.top < vh - 20 && st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.1;
          });
          const modal = modals.length > 0 ? modals[modals.length - 1] : null;
          if (!modal) return { isOpen: false, modalState: 'EMPTY_MODAL' };

          const text = (modal.innerText || '').trim();
          const lower = text.toLowerCase();
          const rectOf = (el) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
          };
          const btns = Array.from(modal.querySelectorAll('button, a, [role="button"]')).filter((el) => {
            const r = el.getBoundingClientRect();
            const st = getComputedStyle(el);
            return r.width >= 18 && r.height >= 18 && st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.1;
          });

          const startBtn = btns.find((b) => /^start(\\s*·|\\s|$|→|›)/i.test((b.innerText || '').trim()));
          const nextBtn = btns.find((b) => /^next\\s+task/i.test((b.innerText || '').replace(/\\s+/g, ' ').trim()));
          const waitMatch = lower.match(/next task in\\s*(\\d{1,2})\\s*s/);
          const checkInMatch = lower.match(/check\\s+in\\s+(\\d{1,2})\\s*s/);
          const checkBtn = btns.find((b) => {
            const t = (b.innerText || '').replace(/\\s+/g, ' ').trim();
            if (/checking/i.test(t) || /check\\s+in\\s+\\d+/i.test(t) || b.disabled) return false;
            return /^(check(\\s+my)?(\\s+(follow|like|task))?|verify(\\s+task)?)$/i.test(t);
          });
          const cancelBtn = btns.find((b) => {
            const t = (b.innerText || '').trim();
            return !/yes,?\\s*cancel/i.test(t) && /cancel(\\s+task)?/i.test(t);
          });
          const yesCancelBtn = btns.find((b) => /yes,?\\s*cancel/i.test((b.innerText || '').trim()));
          const closeBtn = btns.find((b) => {
            const t = (b.innerText || b.getAttribute('aria-label') || '').trim();
            const r = b.getBoundingClientRect();
            return /^[×✕x]$/i.test(t) || /close/i.test(t) || (r.width <= 44 && r.height <= 44 && b.querySelector('svg') && r.top < 220);
          });

          const missed = [
            'all places are taken',
            'someone took the last place',
            'this task was just taken',
            'pick another one',
          ].some((p) => lower.includes(p));

          const completed = [
            'sent for review',
            'on review',
            'done, we check it soon',
            'approved',
            'reward credited',
          ].some((p) => lower.includes(p));

          const ownMatch = lower.match(/account\\s+@([a-z0-9_.]{2,40})/i);
          const ownHandle = ownMatch ? ownMatch[1].toLowerCase() : '';
          const headerPart = lower.split(/\\breward\\b/)[0] || lower;
          const targetMatches = Array.from(headerPart.matchAll(/@([a-z0-9_.]{2,40})/gi)).map((m) => m[1].toLowerCase());
          const targetHandle = targetMatches.find((h) => h && h !== ownHandle) || '';

          let modalState = 'EMPTY_MODAL';
          if (startBtn) modalState = 'START_READY';
          else if (waitMatch) modalState = 'NEXT_TASK_WAIT';
          else if (nextBtn && !nextBtn.disabled) modalState = 'NEXT_TASK_READY';
          else if (missed) modalState = 'MISSED_NO_NEXT';
          else if (checkBtn || checkInMatch || cancelBtn || yesCancelBtn || completed) modalState = 'IN_PROGRESS';

          return {
            isOpen: true,
            modalState,
            waitSec: waitMatch ? Number(waitMatch[1]) : 0,
            checkWaitSec: checkInMatch ? Number(checkInMatch[1]) : 0,
            missed,
            completed,
            checking: /checking\\.{1,3}/i.test(lower),
            targetHandle,
            ownHandle,
            startRect: rectOf(startBtn),
            nextRect: rectOf(nextBtn),
            checkRect: rectOf(checkBtn),
            cancelRect: rectOf(cancelBtn),
            yesCancelRect: rectOf(yesCancelBtn),
            closeRect: rectOf(closeBtn),
            textSnippet: text.replace(/\\s+/g, ' ').slice(0, 180),
          };
        })();`,
        true
      )
      .catch(() => null);
    return res || { isOpen: false, modalState: 'EMPTY_MODAL' };
  }

  async clickStartButton(tab1, browserId = null) {
    const info = await this.inspectPrSocialModalState(tab1);
    if (!info.isOpen || !info.startRect) return false;
    if (browserId) {
      this.host.popupInterceptedUrl?.delete(browserId);
      this.host.popupInterceptedAt?.delete(browserId);
    }
    const inactive = typeof this.host.isMainWindowInactive === 'function' && this.host.isMainWindowInactive();
    if (inactive) {
      await tab1
        .executeJavaScript(
          `(() => {
            const vh = window.innerHeight || 800;
            const modals = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], [class*="modal" i], [class*="sheet" i], [class*="drawer" i]'))
              .filter((m) => {
                const r = m.getBoundingClientRect();
                const st = getComputedStyle(m);
                return r.width > 140 && r.height > 90 && r.bottom > 20 && r.top < vh - 20 && st.display !== 'none' && st.visibility !== 'hidden';
              });
            const modal = modals.length > 0 ? modals[modals.length - 1] : null;
            if (!modal) return false;
            const btn = Array.from(modal.querySelectorAll('button, a, [role="button"]')).find((b) =>
              /^start(\\s*·|\\s|$|→|›)/i.test((b.innerText || '').trim())
            );
            if (!btn) return false;
            btn.click();
            return true;
          })();`,
          true
        )
        .catch(() => false);
    } else {
      await this.dispatchSingleNativeTap(tab1, info.startRect.cx, info.startRect.cy);
    }
    return true;
  }

  async clickCloseOrNextTaskModal(tab1, preferCloseX = false, browserId = null) {
    const info = await this.inspectPrSocialModalState(tab1);
    if (!info.isOpen) return false;
    if (browserId) {
      this.host.popupInterceptedUrl?.delete(browserId);
      this.host.popupInterceptedAt?.delete(browserId);
    }
    if (info.modalState === 'NEXT_TASK_WAIT' && info.waitSec > 0 && !preferCloseX) {
      await sleep(Math.min(4500, info.waitSec * 1000 + 200));
    }
    const fresh = await this.inspectPrSocialModalState(tab1);
    const target = preferCloseX
      ? fresh.closeRect || fresh.nextRect
      : fresh.nextRect || fresh.closeRect;
    if (!target) return false;
    await this.dispatchSingleNativeTap(tab1, target.cx, target.cy);
    await sleep(320);
    return true;
  }

  async clickNextTaskInModal(tab1, browserId = null) {
    if (browserId) {
      this.host.popupInterceptedUrl?.delete(browserId);
      this.host.popupInterceptedAt?.delete(browserId);
    }
    for (let attempt = 0; attempt < 6; attempt++) {
      const info = await this.inspectPrSocialModalState(tab1);
      if (!info.isOpen) return false;
      if (info.modalState === 'NEXT_TASK_WAIT') {
        await sleep(Math.min(3500, Math.max(500, info.waitSec * 1000 + 180)));
        continue;
      }
      if (info.nextRect) {
        const prevSnippet = info.textSnippet || '';
        const prevHandle = info.targetHandle || '';
        await this.dispatchSingleNativeTap(tab1, info.nextRect.cx, info.nextRect.cy);
        for (let p = 0; p < 12; p++) {
          await sleep(250);
          const nextInfo = await this.inspectPrSocialModalState(tab1);
          if (!nextInfo.isOpen || nextInfo.modalState === 'EMPTY_MODAL') return false;
          const handleChanged = nextInfo.targetHandle && prevHandle && nextInfo.targetHandle !== prevHandle;
          const snippetChanged = nextInfo.textSnippet && nextInfo.textSnippet !== prevSnippet;
          if ((handleChanged || snippetChanged) && !nextInfo.checking) {
            return true;
          }
        }
        return true;
      }
      await sleep(260);
    }
    return false;
  }

  async findExternalSocialLink(tab1, interceptedUrl = '', targetHandle = '', lastOpenedTargetUrl = '') {
    const normalizeValidIgUrl = (raw) => {
      if (!raw || typeof raw !== 'string') return '';
      const trimmed = raw.trim().replace(/[),.;]+$/, '');
      if (!trimmed || trimmed.includes('...') || trimmed.includes('…')) return '';
      if (!/instagram\.com/i.test(trimmed)) return '';
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed.replace(/^\/+/, '')}`;
      try {
        const u = new URL(normalized);
        if (!u.hostname.toLowerCase().includes('instagram.com')) return '';
        if (!u.pathname || u.pathname === '/') return '';
        return u.toString();
      } catch {
        return '';
      }
    };

    const modalLinkRaw = await tab1
      .executeJavaScript(
        `(() => {
          const vh = window.innerHeight || 800;
          const modals = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], [class*="modal" i], [class*="sheet" i], [class*="drawer" i]'))
            .filter((m) => {
              const r = m.getBoundingClientRect();
              const st = getComputedStyle(m);
              return r.width > 140 && r.height > 90 && r.bottom > 20 && r.top < vh - 20 && st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.1;
            });
          const modal = modals.length > 0 ? modals[modals.length - 1] : null;
          if (!modal) return '';

          const anchors = Array.from(modal.querySelectorAll('a[href]'));
          for (const a of anchors) {
            const h = a.getAttribute('href') || '';
            if (/instagram\\.com\\/[a-z0-9_.]/i.test(h) && !h.includes('...') && !h.includes('…')) {
              return a.href || h;
            }
          }
          const txt = modal.innerText || '';
          const match = txt.match(/(?:https?:\\/\\/)?(?:www\\.)?instagram\\.com\\/[a-z0-9_./?=&%-]+/i);
          if (match && !match[0].includes('...') && !match[0].includes('…')) {
            return match[0];
          }
          return '';
        })();`,
        true
      )
      .catch(() => '');

    const fromModal = normalizeValidIgUrl(modalLinkRaw);
    const fromIntercept = normalizeValidIgUrl(interceptedUrl);
    const cleanHandle = String(targetHandle || '').replace(/^@/, '').trim().toLowerCase();

    const matchesExpectedHandle = (urlStr) => {
      if (!urlStr) return false;
      if (!cleanHandle) return true;
      try {
        const p = new URL(urlStr).pathname.toLowerCase().replace(/^\/+|\/+$/g, '');
        if (/^(p|reel|reels|tv)\//i.test(p)) return true;
        return p.split('/')[0] === cleanHandle;
      } catch {
        return false;
      }
    };

    // Always prefer modal's live displayed URL when it matches targetHandle or when interceptedUrl is stale
    if (fromModal && (matchesExpectedHandle(fromModal) || !fromIntercept)) {
      return fromModal;
    }
    if (fromIntercept) {
      if (lastOpenedTargetUrl && fromIntercept === lastOpenedTargetUrl && cleanHandle && !matchesExpectedHandle(fromIntercept)) {
        return fromModal || '';
      }
      if (!cleanHandle || matchesExpectedHandle(fromIntercept)) {
        return fromIntercept;
      }
    }
    return fromModal || fromIntercept || '';
  }

  reconcileInstagramActionFromUrl(url) {
    try {
      const u = new URL(url);
      const p = (u.pathname || '').toLowerCase();
      if (/^\/(p|reel|reels|tv)\//i.test(p) || /\/(p|reel|reels|tv)\//i.test(p)) {
        return 'IG_LIKE';
      }
    } catch {}
    return 'IG_FOLLOW';
  }

  async clickCancelTask(tab1) {
    const info = await this.inspectPrSocialModalState(tab1);
    if (!info.isOpen) return false;
    if (info.yesCancelRect) return this.clickConfirmCancelTask(tab1);
    if (!info.cancelRect) return false;
    await this.dispatchSingleNativeTap(tab1, info.cancelRect.cx, info.cancelRect.cy);
    await sleep(450);
    return true;
  }

  async clickConfirmCancelTask(tab1) {
    for (let i = 0; i < 6; i++) {
      const confirm = await tab1
        .executeJavaScript(
          `(() => {
            const btns = Array.from(document.querySelectorAll('button, a, [role="button"]')).filter((b) => {
              const r = b.getBoundingClientRect();
              const st = getComputedStyle(b);
              return r.width >= 30 && r.height >= 20 && st.display !== 'none' && st.visibility !== 'hidden';
            });
            const yes = btns.find((b) => /yes,?\\s*cancel\\s*it|confirm\\s*cancel|^yes$/i.test((b.innerText || '').replace(/\\s+/g, ' ').trim()));
            if (!yes) return null;
            const r = yes.getBoundingClientRect();
            yes.click();
            return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2) };
          })();`,
          true
        )
        .catch(() => null);
      if (confirm) {
        await sleep(300);
        return true;
      }
      await sleep(300);
    }
    return false;
  }

  async autoCancelOpenTask(tab1) {
    await this.clickCancelTask(tab1);
    await this.clickConfirmCancelTask(tab1);
    await sleep(450);
  }

  async performHumanGentleScroll(overlayWv) {
    await overlayWv
      .executeJavaScript(
        `(() => {
          try {
            window.scrollBy({ top: 140, behavior: 'smooth' });
            setTimeout(() => {
              try { window.scrollBy({ top: -65, behavior: 'smooth' }); } catch {}
            }, 420);
          } catch {}
        })();`,
        true
      )
      .catch(() => {});
  }

  async scrollPageStep(overlayWv, dy) {
    const clamped = Math.max(-420, Math.min(420, Math.round(dy)));
    await overlayWv
      .executeJavaScript(`window.scrollBy({ top: ${clamped}, behavior: 'instant' });`, true)
      .catch(() => {});
  }

  async inspectAndActInstagram(overlayWv, isLike, autoClick = false) {
    const res = await overlayWv
      .executeJavaScript(
        `(() => {
          const isLike = ${isLike ? 'true' : 'false'};
          const autoClick = ${autoClick ? 'true' : 'false'};
          const bodyText = (document.body?.innerText || '').trim();
          const lower = bodyText.toLowerCase();
          const path = (location.pathname || '').toLowerCase();

          // Step A — Error & Guard Checks
          const brokenPhrases = [
            "sorry, this page isn't available",
            "profile isn't available",
            "post isn't available",
            "link may be broken",
            "user not found",
            "this account is private",
            "к сожалению, эта страница недоступна",
            "профиль недоступен",
            "публикация недоступна",
            "пользователь не найден",
            "это закрытый аккаунт",
          ];
          if (brokenPhrases.some((p) => lower.includes(p))) {
            return { status: 'BROKEN', reason: 'Unavailable or private page' };
          }

          if (
            lower.includes('we limit how often you can do certain things') ||
            lower.includes('we restrict certain activity') ||
            lower.includes('action blocked') ||
            (lower.includes('try again later') && lower.includes('restrict'))
          ) {
            return { status: 'RATE_LIMIT', reason: 'Instagram rate limit / restriction' };
          }

          const hasHeaderOrArticle = Boolean(document.querySelector('header, article'));
          const hasLoginInputs = Boolean(
            document.querySelector('input[name="username"], input[name="password"]')
          );
          if (!hasHeaderOrArticle && (hasLoginInputs || (/log in|sign up|войти/i.test(lower) && /password|пароль/i.test(lower)))) {
            return { status: 'LOGIN_WALL' };
          }

          const inNav = (el) => Boolean(el && el.closest('nav'));
          const isVisible = (el) => {
            if (!el || inNav(el)) return false;
            const r = el.getBoundingClientRect();
            if (r.width < 12 || r.height < 12) return false;
            const st = getComputedStyle(el);
            return st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0.1;
          };
          const isHeartRed = (el) => {
            if (!el) return false;
            const candidates = [el, el.querySelector('path'), el.closest('button, [role="button"]')].filter(Boolean);
            for (const c of candidates) {
              const st = getComputedStyle(c);
              for (const prop of [st.color, st.fill, st.stroke]) {
                const m = String(prop || '').match(/rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)/i);
                if (m) {
                  const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
                  if (r > 170 && g < 100 && b < 115) return true;
                }
              }
            }
            return false;
          };

          const allBtns = Array.from(document.querySelectorAll('button, a, [role="button"], span[role="button"], div[role="button"]')).filter(isVisible);

          if (isLike && !/\\/(p|reel|reels|tv)\\//.test(path)) {
            const hasFollowBtn = allBtns.some((b) => /^(follow|follow back|подписаться)$/i.test((b.innerText || '').trim()));
            if (hasFollowBtn) {
              return { status: 'WRONG_PAGE', reason: 'Expected post/reel URL but landed on profile page' };
            }
          }

          const vh = window.innerHeight || 760;
          const safeTop = 52;
          const safeBottom = vh - 115;

          // Step B — Zero-Undo Check
          if (isLike) {
            const svgs = Array.from(document.querySelectorAll('svg')).filter(isVisible);
            const alreadyLiked = svgs.find((svg) => {
              const r = svg.getBoundingClientRect();
              if (r.width < 16) return false;
              const aria = (svg.getAttribute('aria-label') || '').trim().toLowerCase();
              const title = (svg.querySelector('title')?.textContent || '').trim().toLowerCase();
              const btn = svg.closest('button, [role="button"]');
              const pressed = btn && btn.getAttribute('aria-pressed') === 'true';
              return aria === 'unlike' || aria === 'не нравится' || title === 'unlike' || pressed || isHeartRed(svg);
            });
            if (alreadyLiked) {
              return { status: 'ALREADY_DONE', kind: 'IG_LIKE' };
            }

            // Step C & D — Main Post/Reel Heart
            const likeSvgs = svgs.filter((svg) => {
              const aria = (svg.getAttribute('aria-label') || '').trim().toLowerCase();
              const title = (svg.querySelector('title')?.textContent || '').trim().toLowerCase();
              return aria === 'like' || aria === 'нравится' || title === 'like';
            });
            const preferredSvg =
              likeSvgs.find((s) => s.getBoundingClientRect().width >= 18) || likeSvgs[0];
            if (!preferredSvg) return { status: 'NOT_FOUND' };

            const tapTarget =
              preferredSvg.closest('button, [role="button"], span[role="button"], div[role="button"]') ||
              preferredSvg;
            const tr = tapTarget.getBoundingClientRect();
            const sr = preferredSvg.getBoundingClientRect();
            if (tr.top < safeTop || tr.bottom > safeBottom) {
              const dy = tr.top < safeTop ? tr.top - safeTop - 40 : tr.bottom - safeBottom + 50;
              return { status: 'NEED_SCROLL', dy: Math.round(dy), tapTargetText: 'Like' };
            }
            if (autoClick) {
              tapTarget.click();
            }
            return {
              status: 'READY',
              kind: 'IG_LIKE',
              cx: Math.round(tr.left + tr.width / 2),
              cy: Math.round(tr.top + tr.height / 2),
              iconCx: Math.round(sr.left + sr.width / 2),
              iconCy: Math.round(sr.top + sr.height / 2),
            };
          } else {
            // IG_FOLLOW Zero-Undo Check
            const alreadyFollowing = allBtns.find((b) =>
              /^(following|requested|подписки|вы подписаны|запрос отправлен)$/i.test(
                (b.innerText || b.textContent || '').trim()
              )
            );
            if (alreadyFollowing) {
              return { status: 'ALREADY_DONE', kind: 'IG_FOLLOW' };
            }

            const followBtn = allBtns.find((b) => {
              const t = (b.innerText || b.textContent || b.getAttribute('aria-label') || '').trim();
              return /^(follow|follow back|подписаться|подписаться в ответ|seguir|suivre)$/i.test(t);
            });
            if (!followBtn) return { status: 'NOT_FOUND' };
            const r = followBtn.getBoundingClientRect();
            if (r.top < safeTop || r.bottom > safeBottom) {
              const dy = r.top < safeTop ? r.top - safeTop - 40 : r.bottom - safeBottom + 50;
              return { status: 'NEED_SCROLL', dy: Math.round(dy), tapTargetText: 'Follow' };
            }
            if (autoClick) {
              followBtn.click();
            }
            return {
              status: 'READY',
              kind: 'IG_FOLLOW',
              cx: Math.round(r.left + r.width / 2),
              cy: Math.round(r.top + r.height / 2),
            };
          }
        })();`,
        true
      )
      .catch(() => null);

    return res || { status: 'NOT_FOUND' };
  }

  async confirmInstagramState(overlayWv, isLike) {
    const res = await overlayWv
      .executeJavaScript(
        `(() => {
          const isLike = ${isLike ? 'true' : 'false'};
          const lower = (document.body?.innerText || '').toLowerCase();
          if (
            lower.includes('we limit how often you can do certain things') ||
            lower.includes('we restrict certain activity') ||
            lower.includes('action blocked')
          ) {
            return { confirmed: false, rateLimited: true, stillUnclicked: false };
          }
          const inNav = (el) => Boolean(el && el.closest('nav'));
          const isVisible = (el) => {
            if (!el || inNav(el)) return false;
            const r = el.getBoundingClientRect();
            const st = getComputedStyle(el);
            return r.width >= 12 && r.height >= 12 && st.display !== 'none' && st.visibility !== 'hidden';
          };
          const isHeartRed = (el) => {
            if (!el) return false;
            const candidates = [el, el.querySelector('path'), el.closest('button, [role="button"]')].filter(Boolean);
            for (const c of candidates) {
              const st = getComputedStyle(c);
              for (const prop of [st.color, st.fill, st.stroke]) {
                const m = String(prop || '').match(/rgba?\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*,\\s*(\\d+)/i);
                if (m && Number(m[1]) > 170 && Number(m[2]) < 100 && Number(m[3]) < 115) return true;
              }
            }
            return false;
          };

          if (isLike) {
            const svgs = Array.from(document.querySelectorAll('svg')).filter(isVisible);
            const liked = svgs.some((s) => {
              if (s.getBoundingClientRect().width < 16) return false;
              const aria = (s.getAttribute('aria-label') || '').trim().toLowerCase();
              const title = (s.querySelector('title')?.textContent || '').trim().toLowerCase();
              const pressed = s.closest('button, [role="button"]')?.getAttribute('aria-pressed') === 'true';
              return aria === 'unlike' || aria === 'не нравится' || title === 'unlike' || pressed || isHeartRed(s);
            });
            if (liked) return { confirmed: true, rateLimited: false, stillUnclicked: false };
            const unclicked = svgs.some((s) => {
              const aria = (s.getAttribute('aria-label') || '').trim().toLowerCase();
              return aria === 'like' || aria === 'нравится';
            });
            return { confirmed: false, rateLimited: false, stillUnclicked: unclicked };
          } else {
            const btns = Array.from(document.querySelectorAll('button, [role="button"]')).filter(isVisible);
            const confirmed = btns.some((b) =>
              /^(following|requested|подписки|вы подписаны|запрос отправлен)$/i.test((b.innerText || '').trim())
            );
            if (confirmed) return { confirmed: true, rateLimited: false, stillUnclicked: false };
            const stillUnclicked = btns.some((b) =>
              /^(follow|follow back|подписаться|подписаться в ответ)$/i.test((b.innerText || '').trim())
            );
            return { confirmed: false, rateLimited: false, stillUnclicked };
          }
        })();`,
        true
      )
      .catch(() => null);
    return res || { confirmed: false, rateLimited: false, stillUnclicked: false };
  }

  async verifyHeartRedBitmap(overlayWv, iconCx, iconCy, dpr = 1.75) {
    if (!overlayWv || overlayWv.isDestroyed() || typeof iconCx !== 'number' || typeof iconCy !== 'number') {
      return false;
    }
    try {
      const pngBuf = await this.host.capturePageReliable(overlayWv);
      if (!pngBuf) return false;
      const img = this.host.decodePngRgba(pngBuf);
      if (!img) return false;
      const { width, height, rgba } = img;
      const zoom = typeof overlayWv.getZoomFactor === 'function' ? overlayWv.getZoomFactor() || 1 : 1;
      const scale = dpr * zoom;
      const offsets = [
        [0, 0],
        [-3, 0],
        [3, 0],
        [0, -3],
        [0, 3],
      ];
      let redHits = 0;
      for (const [dx, dy] of offsets) {
        const px = Math.max(0, Math.min(width - 1, Math.round((iconCx + dx) * scale)));
        const py = Math.max(0, Math.min(height - 1, Math.round((iconCy + dy) * scale)));
        const idx = (py * width + px) * 4;
        const r = rgba[idx];
        const g = rgba[idx + 1];
        const b = rgba[idx + 2];
        if (r > 170 && g < 100 && b < 115) redHits += 1;
      }
      return redHits >= 1;
    } catch {
      return false;
    }
  }

  async executeOverlayInstagramAction(browserId, token, targetUrl, isLike, dpr = 1.75) {
    const taskKey = isLike ? 'ig_like' : 'ig_follow';
    let wantPath = '';
    try {
      wantPath = (new URL(targetUrl).pathname || '').replace(/\/+$/, '').toLowerCase();
    } catch {}

    const existingTab2 = this.host.getTab2(browserId);
    let reuseExisting = false;
    if (existingTab2 && !existingTab2.isDestroyed()) {
      try {
        const curr = new URL(existingTab2.getURL() || '');
        const currPath = (curr.pathname || '').replace(/\/+$/, '').toLowerCase();
        if (curr.hostname.includes('instagram.com') && wantPath && currPath === wantPath) {
          reuseExisting = true;
        }
      } catch {}
    }
    if (!reuseExisting) {
      await this.host.openTab2(browserId, targetUrl, taskKey, taskKey, undefined, 0);
    }

    const runCore = async () => {
      let overlayWv = null;
      let forcedNav = false;
      for (let w = 0; w < 24; w++) {
        if (!this.host.isTokenValid(browserId, token)) return 'ABORTED';
        overlayWv = this.host.getTab2(browserId);
        if (overlayWv && !overlayWv.isDestroyed()) {
          let currPath = '';
          let currHost = '';
          try {
            const u = new URL(overlayWv.getURL() || '');
            currHost = u.hostname.toLowerCase();
            currPath = (u.pathname || '').replace(/\/+$/, '').toLowerCase();
          } catch {}
          const urlMatches = currHost.includes('instagram.com') && (!wantPath || currPath === wantPath);
          if (urlMatches && !overlayWv.isLoading()) break;
          const wrongIgPath = currHost.includes('instagram.com') && wantPath && currPath && currPath !== wantPath;
          if (!urlMatches && !forcedNav && (wrongIgPath || (w >= 4 && !overlayWv.isLoading()))) {
            forcedNav = true;
            await overlayWv.loadURL(targetUrl).catch(() => {});
          }
        }
        await sleep(250);
      }
      if (!overlayWv || overlayWv.isDestroyed()) return 'BROKEN_OR_FAILED';

      try {
        overlayWv.setBackgroundThrottling(false);
      } catch {}

      // Phase 2 (Task caught): Full calm human settle + gentle read/scroll on Instagram
      await sleep(randomInt(1300, 1950));
      await this.performHumanGentleScroll(overlayWv);
      await sleep(this.host.settings?.humanMode ? randomInt(1300, 1950) : randomInt(850, 1250));

      // Inspect & safe viewport scroll (up to 7 steps)
      let inspectRes = null;
      for (let scrollStep = 0; scrollStep < 8; scrollStep++) {
        if (!this.host.isTokenValid(browserId, token)) return 'ABORTED';
        inspectRes = await this.inspectAndActInstagram(overlayWv, isLike, false);
        if (inspectRes.status === 'NEED_SCROLL') {
          if (scrollStep < 7) {
            await this.scrollPageStep(overlayWv, inspectRes.dy);
            await sleep(340);
            continue;
          }
          await overlayWv
            .executeJavaScript(
              `(() => {
                const btn = document.querySelector('svg[aria-label="Like"], button');
                if (btn) btn.scrollIntoView({ block: 'center', behavior: 'instant' });
              })();`,
              true
            )
            .catch(() => {});
          await sleep(340);
          inspectRes = await this.inspectAndActInstagram(overlayWv, isLike, false);
        }
        if (inspectRes.status !== 'NOT_FOUND' || scrollStep >= 4) break;
        await sleep(500);
      }

      if (!inspectRes) return 'BROKEN_OR_FAILED';
      if (inspectRes.status === 'BROKEN' || inspectRes.status === 'WRONG_PAGE' || inspectRes.status === 'NOT_FOUND') {
        return 'BROKEN_OR_FAILED';
      }
      if (inspectRes.status === 'RATE_LIMIT') return 'RATE_LIMITED';
      if (inspectRes.status === 'LOGIN_WALL') return 'LOGIN_REQUIRED';
      if (inspectRes.status === 'ALREADY_DONE') return 'SUCCESS';

      // Step D — Calm human hesitation before single native tap (no double-click)
      await sleep(randomInt(550, 950));
      if (typeof inspectRes.cx === 'number' && typeof inspectRes.cy === 'number') {
        await this.dispatchSingleNativeTap(overlayWv, inspectRes.cx, inspectRes.cy);
      }

      let confirmed = false;
      let stillUnclicked = false;
      const pollDeadline = Date.now() + 4500;
      while (Date.now() < pollDeadline) {
        if (!this.host.isTokenValid(browserId, token)) return 'ABORTED';
        await sleep(500);
        const st = await this.confirmInstagramState(overlayWv, isLike);
        if (st.rateLimited) return 'RATE_LIMITED';
        const bitmapRed =
          isLike && typeof inspectRes.iconCx === 'number'
            ? await this.verifyHeartRedBitmap(overlayWv, inspectRes.iconCx, inspectRes.iconCy, dpr)
            : false;
        if (st.confirmed || bitmapRed) {
          confirmed = true;
          break;
        }
        stillUnclicked = st.stillUnclicked;
      }

      // Single JS fallback ONLY if still clearly unclicked and not red after ~4.5s
      if (!confirmed && stillUnclicked) {
        await sleep(450);
        await this.inspectAndActInstagram(overlayWv, isLike, true);
        const fbDeadline = Date.now() + 2800;
        while (Date.now() < fbDeadline) {
          if (!this.host.isTokenValid(browserId, token)) return 'ABORTED';
          await sleep(500);
          const st2 = await this.confirmInstagramState(overlayWv, isLike);
          if (st2.rateLimited) return 'RATE_LIMITED';
          const bitmapRed2 =
            isLike && typeof inspectRes.iconCx === 'number'
              ? await this.verifyHeartRedBitmap(overlayWv, inspectRes.iconCx, inspectRes.iconCy, dpr)
              : false;
          if (st2.confirmed || bitmapRed2) {
            confirmed = true;
            break;
          }
        }
      }

      if (!confirmed) return 'BROKEN_OR_FAILED';

      // Hold-Verify (2.0s) like a real human so Instagram commits Follow/Like before closing Tab 2
      await sleep(2000);
      const holdSt = await this.confirmInstagramState(overlayWv, isLike);
      if (holdSt.rateLimited) return 'RATE_LIMITED';
      const holdBitmapRed =
        isLike && typeof inspectRes.iconCx === 'number'
          ? await this.verifyHeartRedBitmap(overlayWv, inspectRes.iconCx, inspectRes.iconCy, dpr)
          : false;
      if (holdSt.confirmed || holdBitmapRed) return 'SUCCESS';
      return 'BROKEN_OR_FAILED';
    };

    try {
      const timeoutPromise = sleep(45_000).then(() => 'BROKEN_OR_FAILED');
      return await Promise.race([runCore(), timeoutPromise]);
    } finally {
      // Guaranteed NonCancellable cleanup: close & reset Overlay WebView
      await this.host.closeTab2(browserId);
    }
  }

  async clickVerifyCheckButton(tab1) {
    const info = await this.inspectPrSocialModalState(tab1);
    if (!info.isOpen) return { clicked: false, completed: false };
    if (info.completed) return { clicked: false, completed: true };
    if (info.checking) return { clicked: false, completed: false, checking: true };
    if (!info.checkRect) return { clicked: false, completed: false };
    await this.dispatchSingleNativeTap(tab1, info.checkRect.cx, info.checkRect.cy);
    return { clicked: true, completed: false };
  }

  async verifyTaskOnMain(tab1, browserId, token, actionKey) {
    let tappedOnce = false;
    let checkClickedAt = 0;
    let retriedOnce = false;
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if (!this.host.isTokenValid(browserId, token)) {
        return { verified: false, aborted: true };
      }
      this.host.touchProgress(browserId);
      const info = await this.inspectPrSocialModalState(tab1);
      if (info.missed) return { verified: false, missed: true };

      // Wait calmly if PR.social shows "Check in X s" countdown button
      if (!tappedOnce && info.checkWaitSec > 0 && !info.checkRect) {
        await this.host.postEvent(browserId, {
          action: 'status',
          taskKey: actionKey,
          state: 'VERIFYING',
          currentStep: `Check ready in ${info.checkWaitSec}s…`,
        });
        await sleep(Math.min(1200, Math.max(450, info.checkWaitSec * 400)));
        continue;
      }

      // Click Check button once if present and not already spinning (full calm human pace)
      if (!tappedOnce && info.checkRect && !info.checking) {
        await sleep(randomInt(650, 950));
        await this.dispatchSingleNativeTap(tab1, info.checkRect.cx, info.checkRect.cy);
        tappedOnce = true;
        checkClickedAt = Date.now();
        // Wait a full 5 seconds AFTER clicking Check so PR.social registers & credits the task
        for (let sec = 5; sec >= 1; sec--) {
          if (!this.host.isTokenValid(browserId, token)) {
            return { verified: false, aborted: true };
          }
          this.host.touchProgress(browserId);
          await this.host.postEvent(browserId, {
            action: 'status',
            taskKey: actionKey,
            state: 'VERIFYING',
            currentStep: `Verifying Check submission (${sec}s)…`,
          });
          await sleep(1000);
        }
        continue;
      }

      const elapsedAfterCheck = tappedOnce ? Date.now() - checkClickedAt : 0;
      if (info.checking) {
        await sleep(500);
        continue;
      }
      if (info.completed && (!tappedOnce || elapsedAfterCheck >= 4500)) {
        return { verified: true, reason: 'PR.social review/reward confirmed' };
      }
      if (!info.isOpen && (!tappedOnce || elapsedAfterCheck >= 4500)) {
        return { verified: true, reason: 'Task modal closed after completion' };
      }
      if ((info.modalState === 'NEXT_TASK_READY' || info.modalState === 'NEXT_TASK_WAIT') && (!tappedOnce || elapsedAfterCheck >= 4500)) {
        return { verified: true, reason: 'Next task prompt ready' };
      }
      if (tappedOnce && !retriedOnce && info.isOpen && info.checkRect && !info.completed && elapsedAfterCheck >= 5000) {
        retriedOnce = true;
        await this.dispatchSingleNativeTap(tab1, info.checkRect.cx, info.checkRect.cy);
        await sleep(3000);
        continue;
      }
      if (tappedOnce && elapsedAfterCheck >= 5000) {
        return { verified: true, reason: 'Check submitted & settled (5s)' };
      }
      await sleep(400);
    }
    return { verified: tappedOnce, reason: tappedOnce ? 'Check submitted' : 'Verify button missing' };
  }

  async recoverFromError(tab1, browserId, st, err) {
    const msg = err instanceof Error ? err.message : String(err || 'Unexpected error');
    st.consecutiveErrors = (st.consecutiveErrors || 0) + 1;
    const hostSess = this.host.sessions?.get(browserId);
    if (hostSess) hostSess.intentionalWait = false;
    try {
      await this.host.closeTab2(browserId);
    } catch {}
    if (tab1 && !tab1.isDestroyed()) {
      try {
        await this.clickCloseOrNextTaskModal(tab1, true, browserId);
      } catch {}
    }
    await this.host.postEvent(browserId, {
      action: 'log',
      category: 'RECOVERY',
      message: `PR.social IG auto-recovering (#${st.consecutiveErrors}): ${msg}`,
    });
    await this.host.postEvent(browserId, {
      action: 'status',
      state: 'NAVIGATING',
      currentStep: `Recovering from error — resuming…`,
    });
    if (tab1 && !tab1.isDestroyed()) {
      try {
        await this.safeRefreshTasksPage(tab1, st);
      } catch {}
    }
    await sleep(Math.min(4000, 700 * st.consecutiveErrors));
  }

  async runCycle(browserId, token, cfg, keys) {
    const tab1 = this.host.getTab1(browserId);
    if (!tab1 || tab1.isDestroyed()) {
      await sleep(500);
      return { handled: true };
    }

    const st = this.getState(browserId);
    const now = Date.now();
    const igFollowEnabled = keys.includes('ig_follow');
    const igLikeEnabled = keys.includes('ig_like');
    if (!igFollowEnabled && !igLikeEnabled) {
      return { handled: false };
    }

    try {

    // 4-minute IG Rate-Limit cooldown check
    if (st.igCooldownUntilMs > now) {
      const rem = Math.max(1, Math.ceil((st.igCooldownUntilMs - now) / 1000));
      const hostSess = this.host.sessions?.get(browserId);
      if (hostSess) hostSess.intentionalWait = true;
      await this.host.postEvent(browserId, {
        action: 'cooldown',
        seconds: rem,
        reason: 'Instagram rate-limit cooldown (4m)',
        currentStep: `IG Cooldown (${rem}s)`,
      });
      await sleep(1000);
      if (hostSess && st.igCooldownUntilMs <= Date.now()) hostSess.intentionalWait = false;
      return { handled: true };
    }
    const hostSessClear = this.host.sessions?.get(browserId);
    if (hostSessClear) hostSessClear.intentionalWait = false;

    // 2-minute Follow-Break recheck expiration: refresh & check if Follow tasks reopened
    if (st.igFollowPauseActive && st.igFollowRecheckUntilMs > 0 && now >= st.igFollowRecheckUntilMs) {
      st.igFollowPauseActive = false;
      st.igFollowRecheckUntilMs = 0;
      await this.host.postEvent(browserId, {
        action: 'status',
        taskKey: 'ig_follow',
        state: 'NAVIGATING',
        currentStep: '2m limit check — refreshing to verify IG Follow…',
      });
      await this.safeRefreshTasksPage(tab1, st);
    }

    // While paused on Follow Break (within 2m window) and Likes aren't enabled, yield smoothly to other tasks
    if (
      st.igFollowPauseActive &&
      st.igFollowRecheckUntilMs > Date.now() &&
      !igLikeEnabled &&
      cfg.mode === 'MULTI' &&
      keys.some((k) => k !== 'ig_follow' && k !== 'ig_like')
    ) {
      return { handled: false };
    }

    // Ensure Tab 1 is on https://pr.social/tasks
    const currUrl = tab1.getURL() || '';
    if (!currUrl.includes('pr.social/tasks')) {
      await this.host.postEvent(browserId, {
        action: 'status',
        taskKey: igFollowEnabled ? 'ig_follow' : 'ig_like',
        state: 'NAVIGATING',
        primaryTabUrl: 'https://pr.social/tasks',
        currentStep: 'Opening https://pr.social/tasks…',
      });
      await tab1.loadURL('https://pr.social/tasks').catch(() => {});
      await sleep(1500);
    }

    // 1. Page Health & Drift Protection
    const health = await this.inspectTaskPageHealth(tab1);
    if (health.status === 'LOGIN_REQUIRED') {
      await this.host.postEvent(browserId, {
        action: 'login_required',
        taskKey: igFollowEnabled ? 'ig_follow' : 'ig_like',
        currentStep: 'Please sign in to PR Social…',
      });
      await sleep(5000);
      return { handled: true };
    }
    if (health.status === 'DRIFT_MY_TASKS') {
      await this.host.postEvent(browserId, {
        action: 'status',
        state: 'NAVIGATING',
        primaryTabUrl: 'https://pr.social/tasks',
        currentStep: 'Recovered from /my-tasks drift -> pr.social/tasks',
      });
      await this.safeRefreshTasksPage(tab1, st);
      return { handled: true };
    }
      if (health.status === 'HYDRATING') {
        st.hydratingRetries = (st.hydratingRetries || 0) + 1;
        if (st.hydratingRetries >= 8) {
          st.hydratingRetries = 0;
          await this.safeRefreshTasksPage(tab1, st);
        } else {
          await sleep(350);
        }
        return { handled: true };
      }
      st.hydratingRetries = 0;
      if (health.nonEnglish && !st.nonEnglishWarned) {
        st.nonEnglishWarned = true;
        await this.host.postEvent(browserId, {
          action: 'log',
          category: 'ENGINE',
          message: 'Non-English PR.social interface detected — switch PR.social language to English for best Follow/Like accuracy',
          warning: 'Non-English PR.social language detected — switch site to English',
        });
      } else if (!health.nonEnglish && st.nonEnglishWarned) {
        st.nonEnglishWarned = false;
      }

      // 2. Network Filter Switching + Follow-Break Detection -> 2m limit check / Likes & other tasks fallback
      const filterInfo = await this.switchPrSocialFilter(tab1, 'instagram');
      if (filterInfo?.ownHandle) {
        st.ownAccountHandle = filterInfo.ownHandle;
      }
      const breakCheck = await this.hasIgFollowBreakBanner(tab1);
      if (breakCheck.paused && !st.igFollowPauseActive) {
        st.igFollowPauseActive = true;
        st.igFollowRecheckUntilMs = Date.now() + 2 * 60 * 1000;
        await this.host.postEvent(browserId, {
          action: 'log',
          category: 'COOLDOWN',
          message: `IG Follow Break detected (${breakCheck.reason}) — checking limit every 2m & running other enabled tasks`,
        });
      }

      // Determine allowed phrases considering locks, FollowLimitManager, and Follow-Break
      const followLimitCheck = igFollowEnabled
        ? this.followLimits.canFollow(browserId, this.host.settings)
        : { allowed: false };
      const canDoFollow = igFollowEnabled && !st.igFollowPauseActive && followLimitCheck.allowed;
      const canDoLike = igLikeEnabled;
      const otherSocialTasksExist = keys.some((k) => k !== 'ig_follow' && k !== 'ig_like');
      const surfingUnlocked =
        cfg.mode === 'MULTI' &&
        Array.isArray(cfg.enabledTaskKeys) &&
        cfg.enabledTaskKeys.includes('pr_surfing') &&
        !(Array.isArray(cfg.lockedTaskKeys) && cfg.lockedTaskKeys.includes('pr_surfing'));

      const allowedPhrases = [];
      if (canDoFollow) allowedPhrases.push('follow on instagram');
      if (canDoLike) allowedPhrases.push('like on instagram');

      if (allowedPhrases.length === 0) {
        // Yield immediately to other enabled social automations (e.g. YouTube) when Follow is paused
        if (cfg.mode === 'MULTI' && otherSocialTasksExist) {
          return { handled: false };
        }
        // Yield cleanly to PR Surfing for 2 minutes if enabled & unlocked in Multi Mode
        if (surfingUnlocked && typeof this.host.yieldToSurfEngine === 'function') {
          const yieldMs = Math.max(
            30_000,
            st.igFollowRecheckUntilMs > Date.now() ? st.igFollowRecheckUntilMs - Date.now() : 120_000
          );
          if (this.host.yieldToSurfEngine(browserId, yieldMs)) {
            return { handled: true };
          }
        }
        // Only IG Follow enabled: visible 2-minute (120s) countdown, then refresh & recheck limit!
        const waitSec =
          !followLimitCheck.allowed && followLimitCheck.cooldownSec
            ? Math.min(120, Math.max(10, followLimitCheck.cooldownSec))
            : st.igFollowRecheckUntilMs > Date.now()
              ? Math.min(120, Math.max(5, Math.ceil((st.igFollowRecheckUntilMs - Date.now()) / 1000)))
              : 120;
        const hostSess = this.host.sessions?.get(browserId);
        if (hostSess) hostSess.intentionalWait = true;
        for (let rem = waitSec; rem > 0; rem--) {
          if (!this.host.isTokenValid(browserId, token)) {
            if (hostSess) hostSess.intentionalWait = false;
            return { handled: true };
          }
          this.host.touchProgress(browserId);
          await this.host.postEvent(browserId, {
            action: 'cooldown',
            seconds: rem,
            reason: followLimitCheck.reason || 'IG Follow Break — checking limit in 2m',
            currentStep: `IG Follow Break (${rem}s) — refreshing in ${rem}s`,
          });
          await sleep(1000);
        }
        if (hostSess) hostSess.intentionalWait = false;
        st.igFollowPauseActive = false;
        st.igFollowRecheckUntilMs = 0;
        await this.safeRefreshTasksPage(tab1, st);
        return { handled: true };
      }

      // Enforce Type -> All -> Likes when running IG Likes only (single Like, Follow locked/off, or Follow-Break)
      if (canDoLike && !canDoFollow) {
        const opened = await this.inspectAndOpenTypeFilter(tab1, true);
        if (opened.opened) {
          const picked = await this.selectTypeOptionInSheet(tab1, true);
          if (picked) st.typeFilterMode = 'likes';
        } else if (opened.alreadySet) {
          st.typeFilterMode = 'likes';
        }
      } else if (canDoFollow && st.typeFilterMode === 'likes') {
        const opened = await this.inspectAndOpenTypeFilter(tab1, false);
        if (opened.opened) {
          const picked = await this.selectTypeOptionInSheet(tab1, false);
          if (picked) st.typeFilterMode = 'all';
        } else if (opened.alreadySet) {
          st.typeFilterMode = 'all';
        }
      }

      // Periodic refresh every 2–5 tasks/attempts (returns directly into Instagram section)
      if (st.checkedTasksSinceRefresh >= st.refreshEveryThreshold) {
        await this.host.postEvent(browserId, {
          action: 'status',
          taskKey: canDoFollow ? 'ig_follow' : 'ig_like',
          state: 'NAVIGATING',
          currentStep: `Refreshing Instagram section after ${st.checkedTasksSinceRefresh} tasks…`,
        });
        await this.clickCloseOrNextTaskModal(tab1, true, browserId);
        st.checkedTasksSinceRefresh = 0;
        st.refreshEveryThreshold = randomInt(2, 5);
        await this.safeRefreshTasksPage(tab1, st);
        return { handled: true };
      }

      // 3. Scan for smallest matching PR.social card (Phase 1: Fast scan & catch)
      const excludedKeys = this.pruneHandledTasks(st);
      const scan = await this.scanPrSocialTasks(tab1, allowedPhrases, excludedKeys);
      if (scan.status === 'COOLDOWN_5M') {
        await this.host.postEvent(browserId, {
          action: 'cooldown',
          seconds: 300,
          reason: 'IG Follow Break (5m recheck)',
        });
        await sleep(1000);
        return { handled: true };
      }
      if (scan.status === 'MISSED_TASK') {
        await this.safeRefreshTasksPage(tab1, st);
        return { handled: true };
      }
      if (scan.status === 'ALL_HANDLED') {
        st.consecutiveEmptyScans += 1;
        await tab1.executeJavaScript(`window.scrollBy(0, 320);`, true).catch(() => {});
        await sleep(320);
        if (st.consecutiveEmptyScans >= 2) {
          st.consecutiveEmptyScans = 0;
          await this.safeRefreshTasksPage(tab1, st);
        }
        return { handled: true };
      }
      if (scan.status === 'EMPTY' || !scan.best) {
        st.consecutiveEmptyScans += 1;
        await this.host.postEvent(browserId, {
          action: 'status',
          taskKey: canDoFollow ? 'ig_follow' : 'ig_like',
          state: 'SCANNING',
          currentStep: `Scanning PR.social IG tasks (${st.consecutiveEmptyScans}/3)…`,
        });
        if (st.consecutiveEmptyScans >= 3) {
          st.consecutiveEmptyScans = 0;
          const otherTasksExist = keys.some((k) => k !== 'ig_follow' && k !== 'ig_like');
          if (cfg.mode === 'MULTI' && otherTasksExist) {
            return { handled: false };
          }
          if (surfingUnlocked && typeof this.host.yieldToSurfEngine === 'function') {
            const yieldMs = Math.max(
              30_000,
              st.igFollowPauseActive && st.igFollowRecheckUntilMs > Date.now()
                ? st.igFollowRecheckUntilMs - Date.now()
                : 120_000
            );
            if (this.host.yieldToSurfEngine(browserId, yieldMs)) {
              return { handled: true };
            }
          }
          const useCountdown = cfg.countdownStop !== false && Boolean(this.host.settings?.noTaskWaitEnabled);
          if (useCountdown) {
            const waitSec = Math.max(5, Math.min(600, Number(this.host.settings?.noTaskWaitSeconds || 120)));
            const hostSess = this.host.sessions?.get(browserId);
            if (hostSess) hostSess.intentionalWait = true;
            for (let rem = waitSec; rem > 0; rem--) {
              if (!this.host.isTokenValid(browserId, token)) {
                if (hostSess) hostSess.intentionalWait = false;
                return { handled: true };
              }
              await this.host.postEvent(browserId, {
                action: 'countdown',
                seconds: rem,
                reason: 'No PR_SOCIAL IG tasks',
                currentStep: `Waiting for PR Social IG tasks (${rem}s)`,
              });
              await sleep(1000);
            }
            if (hostSess) hostSess.intentionalWait = false;
          } else {
            await this.host.postEvent(browserId, {
              action: 'status',
              taskKey: canDoFollow ? 'ig_follow' : 'ig_like',
              state: 'SCANNING',
              currentStep: 'No IG tasks — quick refresh & recheck…',
            });
            await sleep(1000);
          }
          await this.safeRefreshTasksPage(tab1, st);
        } else {
          await sleep(320);
        }
        return { handled: true };
      }

      st.consecutiveEmptyScans = 0;
      st.consecutiveErrors = 0;
      this.host.touchProgress(browserId);

      const cardSig = this.extractTaskSignatures(scan.best.text, st.ownAccountHandle)[0] || scan.best.text;
      if (st.lastTappedCardSig === cardSig) {
        st.lastTappedCardCount += 1;
        if (st.lastTappedCardCount >= 2) {
          this.recordHandledTask(st, scan.best.text);
          st.lastTappedCardSig = '';
          st.lastTappedCardCount = 0;
          return { handled: true };
        }
      } else {
        st.lastTappedCardSig = cardSig;
        st.lastTappedCardCount = 1;
      }

      // Phase 1 (Catching): Fast tap on discovered task card
      await sleep(randomInt(80, 150));
      let tapCx = scan.best.cx;
      let tapCy = scan.best.cy;
      if (scan.best.needsScroll) {
        await tab1
          .executeJavaScript(`window.scrollBy(0, ${scan.best.cy - 260});`, true)
          .catch(() => {});
        await sleep(180);
        const rescanned = await this.scanPrSocialTasks(tab1, allowedPhrases, excludedKeys);
        if (rescanned.status === 'FOUND' && rescanned.best) {
          tapCx = rescanned.best.cx;
          tapCy = rescanned.best.cy;
        }
      }
      await this.dispatchSingleNativeTap(tab1, tapCx, tapCy);
      await sleep(randomInt(200, 320));

      // 4. Execute Modal Chain (fast while catching -> full calm human once task link opens)
      let repeatGuardSkips = 0;
      let lastModalChainSource = scan.best?.text || '';
      while (this.host.isTokenValid(browserId, token)) {
        this.host.touchProgress(browserId);

        // Periodic refresh every 2–5 tasks / task-catch attempts
        if (st.checkedTasksSinceRefresh >= st.refreshEveryThreshold) {
          await this.host.postEvent(browserId, {
            action: 'status',
            taskKey: canDoFollow ? 'ig_follow' : 'ig_like',
            state: 'NAVIGATING',
            currentStep: `Refreshing Instagram section after ${st.checkedTasksSinceRefresh} tasks…`,
          });
          await this.clickCloseOrNextTaskModal(tab1, true, browserId);
          st.checkedTasksSinceRefresh = 0;
          st.refreshEveryThreshold = randomInt(2, 5);
          await this.safeRefreshTasksPage(tab1, st);
          break;
        }

        const modal = await this.inspectPrSocialModalState(tab1);
        if (modal.ownHandle) {
          st.ownAccountHandle = modal.ownHandle;
        }
        if (!modal.isOpen || modal.modalState === 'EMPTY_MODAL') {
          break;
        }

        if (modal.modalState === 'NEXT_TASK_WAIT') {
          await sleep(Math.min(2500, Math.max(300, modal.waitSec * 1000 + 150)));
          continue;
        }

        if (modal.modalState === 'NEXT_TASK_READY') {
          if (modal.missed) {
            this.recordHandledTask(st, modal.targetHandle ? `@${modal.targetHandle}` : '', modal.textSnippet);
            st.checkedTasksSinceRefresh += 1;
            await this.host.postEvent(browserId, {
              action: 'status',
              taskKey: canDoFollow ? 'ig_follow' : 'ig_like',
              state: 'SCANNING',
              currentStep: 'All places taken — fast Next task →',
            });
            if (st.checkedTasksSinceRefresh >= st.refreshEveryThreshold) {
              await this.clickCloseOrNextTaskModal(tab1, true, browserId);
              st.checkedTasksSinceRefresh = 0;
              st.refreshEveryThreshold = randomInt(2, 5);
              await this.safeRefreshTasksPage(tab1, st);
              break;
            }
          }
          await sleep(randomInt(100, 180));
          const chained = await this.clickNextTaskInModal(tab1, browserId);
          lastModalChainSource = '';
          if (!chained) break;
          await sleep(randomInt(160, 260));
          continue;
        }

        if (modal.modalState === 'MISSED_NO_NEXT') {
          this.recordHandledTask(st, lastModalChainSource, modal.targetHandle ? `@${modal.targetHandle}` : '', modal.textSnippet);
          st.checkedTasksSinceRefresh += 1;
          await this.clickCloseOrNextTaskModal(tab1, true, browserId);
          break;
        }

        const preMissed = await this.checkMissedOrNextTaskModal(tab1);
        if (preMissed.missed) {
          this.recordHandledTask(st, lastModalChainSource, modal.targetHandle ? `@${modal.targetHandle}` : '', modal.textSnippet);
          st.checkedTasksSinceRefresh += 1;
          if (st.checkedTasksSinceRefresh >= st.refreshEveryThreshold) {
            await this.clickCloseOrNextTaskModal(tab1, true, browserId);
            st.checkedTasksSinceRefresh = 0;
            st.refreshEveryThreshold = randomInt(2, 5);
            await this.safeRefreshTasksPage(tab1, st);
            break;
          }
          if (preMissed.hasNextTask) {
            await sleep(140);
            await this.clickNextTaskInModal(tab1, browserId);
            lastModalChainSource = '';
            continue;
          }
          await this.clickCloseOrNextTaskModal(tab1, true, browserId);
          break;
        }

        // Guard against repeating the exact same task inside the modal chain
        const modalCheckKey = modal.targetHandle ? `@${modal.targetHandle}` : modal.textSnippet;
        if (modal.modalState === 'START_READY' && modalCheckKey && this.isRecentlyHandled(st, modalCheckKey)) {
          repeatGuardSkips += 1;
          st.checkedTasksSinceRefresh += 1;
          if (repeatGuardSkips <= 2 && st.checkedTasksSinceRefresh < st.refreshEveryThreshold && (await this.clickNextTaskInModal(tab1, browserId))) {
            lastModalChainSource = '';
            await sleep(randomInt(160, 260));
            continue;
          }
          await this.clickCloseOrNextTaskModal(tab1, true, browserId);
          await this.safeRefreshTasksPage(tab1, st);
          break;
        }
        repeatGuardSkips = 0;

        // Mark current task as handled so it cannot be picked again on subsequent scans/modals
        this.recordHandledTask(st, lastModalChainSource, modal.targetHandle ? `@${modal.targetHandle}` : '', modal.textSnippet);

        // Ensure no stale Tab 2 remains before clicking Start
        await this.host.closeTab2(browserId);

        // Phase 1 (Fast catch): Tap Start immediately & capture THIS task's exact Instagram URL
        const clickAt = Date.now();
        if (modal.modalState === 'START_READY') {
          await sleep(randomInt(90, 160));
          await this.clickStartButton(tab1, browserId);
          for (let w = 0; w < 8; w++) {
            await sleep(180);
            const gotPopup = (this.host.popupInterceptedAt.get(browserId) || 0) >= clickAt && Boolean(this.host.popupInterceptedUrl?.get(browserId));
            const probe = await this.findExternalSocialLink(tab1, '', modal.targetHandle, st.lastOpenedTargetUrl);
            if (gotPopup || probe) break;
          }
        }

        const postMissed = await this.checkMissedOrNextTaskModal(tab1);
        if (postMissed.missed) {
          st.checkedTasksSinceRefresh += 1;
          if (postMissed.hasNextTask && st.checkedTasksSinceRefresh < st.refreshEveryThreshold) {
            await this.clickNextTaskInModal(tab1, browserId);
            lastModalChainSource = '';
            continue;
          }
          await this.clickCloseOrNextTaskModal(tab1, true, browserId);
          break;
        }

        const interceptedUrl =
          (this.host.popupInterceptedAt.get(browserId) || 0) >= clickAt
            ? this.host.popupInterceptedUrl?.get(browserId) || ''
            : '';
        const targetUrl = await this.findExternalSocialLink(tab1, interceptedUrl, modal.targetHandle, st.lastOpenedTargetUrl);
        if (!targetUrl) {
          st.checkedTasksSinceRefresh += 1;
          await this.autoCancelOpenTask(tab1);
          if (!(await this.clickNextTaskInModal(tab1, browserId))) break;
          lastModalChainSource = '';
          continue;
        }

        st.lastOpenedTargetUrl = targetUrl;
        this.recordHandledTask(st, targetUrl);

        // Reconcile IG_FOLLOW vs IG_LIKE from actual resolved URL
        const actionType = this.reconcileInstagramActionFromUrl(targetUrl);
        const actionIsLike = actionType === 'IG_LIKE';
        const actionKey = actionIsLike ? 'ig_like' : 'ig_follow';

        const actionAllowed = actionIsLike
          ? igLikeEnabled
          : igFollowEnabled && !st.igFollowPauseActive && this.followLimits.canFollow(browserId, this.host.settings).allowed;

        if (!actionAllowed) {
          st.checkedTasksSinceRefresh += 1;
          await this.autoCancelOpenTask(tab1);
          if (!(await this.clickNextTaskInModal(tab1, browserId))) break;
          lastModalChainSource = '';
          continue;
        }

        // Phase 2 (Task caught): Full human-paced execution inside Instagram & verification
        await this.host.postEvent(browserId, {
          action: 'status',
          taskKey: actionKey,
          state: 'OPENING_WORKER_TAB',
          currentStep: `Caught IG ${actionIsLike ? 'Like' : 'Follow'} (${modal.targetHandle ? '@' + modal.targetHandle : 'task'}) — human mode…`,
        });

        const outcome = await this.executeOverlayInstagramAction(
          browserId,
          token,
          targetUrl,
          actionIsLike,
          cfg.stealth?.dpr || 1.75
        );

        if (outcome === 'ABORTED') return { handled: true };
        st.checkedTasksSinceRefresh += 1;
        st.consecutiveErrors = 0;

        if (outcome === 'SUCCESS') {
          if (!actionIsLike) {
            this.followLimits.recordFollow(browserId);
          }
          // Calm human settle after returning from Instagram before tapping Check
          await sleep(randomInt(850, 1300));
          const verify = await this.verifyTaskOnMain(tab1, browserId, token, actionKey);
          if (verify.aborted) return { handled: true };
          if (verify.missed) {
            await sleep(250);
            if (!(await this.clickNextTaskInModal(tab1, browserId))) break;
            lastModalChainSource = '';
            continue;
          }
          if (verify.verified) {
            await this.host.postEvent(browserId, {
              action: 'task_completed',
              taskKey: actionKey,
              currentStep: `${actionIsLike ? 'IG Like' : 'IG Follow'} verified ✓`,
            });
          } else {
            await this.autoCancelOpenTask(tab1);
            await this.host.postEvent(browserId, {
              action: 'task_skipped',
              taskKey: actionKey,
              currentStep: `${actionKey} verification failed — cancelled`,
            });
          }
        } else if (outcome === 'RATE_LIMITED') {
          st.igCooldownUntilMs = Date.now() + 4 * 60 * 1000;
          await this.autoCancelOpenTask(tab1);
          await this.host.postEvent(browserId, {
            action: 'cooldown',
            seconds: 240,
            reason: 'Instagram rate limit / restriction (4m)',
            currentStep: 'IG Rate-Limited — 4m Cooldown',
          });
          break;
        } else if (outcome === 'LOGIN_REQUIRED') {
          await this.autoCancelOpenTask(tab1);
          for (let rem = 20; rem > 0; rem--) {
            if (!this.host.isTokenValid(browserId, token)) return { handled: true };
            await this.host.postEvent(browserId, {
              action: 'login_required',
              taskKey: actionKey,
              currentStep: `Sign in to Instagram (${rem}s retry)`,
            });
            await sleep(1000);
          }
          break;
        } else {
          // BROKEN_OR_FAILED
          await this.autoCancelOpenTask(tab1);
          await this.host.postEvent(browserId, {
            action: 'task_skipped',
            taskKey: actionKey,
            currentStep: `${actionKey}: Broken/unavailable — auto-cancelled`,
          });
        }

        // Calm human breather after completing a task before chaining to Next task
        if (outcome === 'SUCCESS') {
          for (let sec = 3; sec >= 1; sec--) {
            if (!this.host.isTokenValid(browserId, token)) return { handled: true };
            this.host.touchProgress(browserId);
            await this.host.postEvent(browserId, {
              action: 'status',
              taskKey: actionKey,
              state: 'SETTLING',
              currentStep: `Human pause · Next task in ${sec}s…`,
            });
            await sleep(1000);
          }
        } else {
          await sleep(250);
        }

        // Chain directly to Next task inside modal if below 2-5 task/attempt refresh threshold
        if (st.checkedTasksSinceRefresh < st.refreshEveryThreshold) {
          if (!(await this.clickNextTaskInModal(tab1, browserId))) break;
          lastModalChainSource = '';
          await sleep(randomInt(160, 260));
        } else {
          await this.clickCloseOrNextTaskModal(tab1, true, browserId);
          st.checkedTasksSinceRefresh = 0;
          st.refreshEveryThreshold = randomInt(2, 5);
          await this.safeRefreshTasksPage(tab1, st);
          break;
        }
      }

      return { handled: true };
    } catch (err) {
      if (!this.host.isTokenValid(browserId, token)) return { handled: true };
      await this.recoverFromError(tab1, browserId, st, err);
      return { handled: true };
    }
  }
}

module.exports = {
  PrSocialIgEngine,
  FollowLimitManager,
};
