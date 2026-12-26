/**
 * Document-start Captcha-Safe SessionStorage Persistence Mirror for each isolated `<webview>`.
 *
 * - Zero destructive prototype overrides on Canvas, WebGL, Navigator, or Screen.
 * - Automatically skips Cloudflare Turnstile, reCAPTCHA, hCaptcha, and Google Sign-In challenge URLs.
 * - Mirrors non-empty HTTP/HTTPS sessionStorage keys into that partition's isolated localStorage
 *   so CSRF/auth tokens survive app restarts or renderer crashes.
 * - Automatically wipes the mirror on explicit logout URLs.
 */
'use strict';

(() => {
  const CHALLENGE_PATTERNS = [
    'challenges.cloudflare.com',
    'turnstile',
    'recaptcha',
    'hcaptcha.com',
    '/cdn-cgi/challenge-platform',
    'accounts.google.com/v3/signin',
  ];

  const href = String(window.location.href || '');
  if (!/^https?:\/\//i.test(href)) return;

  const lower = href.toLowerCase();
  if (CHALLENGE_PATTERNS.some((p) => lower.includes(p))) return;

  const MIRROR_KEY = '__24mb_desktop_ss_mirror__';

  if (/\b(logout|signout|sign-out|log-out)\b/i.test(lower)) {
    try {
      window.localStorage.removeItem(MIRROR_KEY);
    } catch {}
    return;
  }

  try {
    const raw = window.localStorage.getItem(MIRROR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.length > 0 && !window.sessionStorage.getItem(k)) {
            window.sessionStorage.setItem(k, v);
          }
        }
      }
    }
  } catch {}

  const syncMirror = () => {
    try {
      const out = {};
      let count = 0;
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (!k) continue;
        const v = window.sessionStorage.getItem(k);
        if (v && v.length > 0) {
          out[k] = v;
          count++;
        }
      }
      if (count > 0) {
        window.localStorage.setItem(MIRROR_KEY, JSON.stringify(out));
      }
    } catch {}
  };

  window.addEventListener('pagehide', syncMirror);
  window.addEventListener('beforeunload', syncMirror);
  window.setInterval(syncMirror, 4000);
})();
