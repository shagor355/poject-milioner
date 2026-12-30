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
  const href = String(window.location.href || '');
  if (!/^https?:\/\//i.test(href)) return;

  // Scoped Android Mobile fingerprint backup (active ONLY when main process marks this partition as AVISO / SEO_FAST mobile)
  try {
    const { ipcRenderer, webFrame } = require('electron');
    if (ipcRenderer && webFrame) {
      const fpScript = ipcRenderer.sendSync('desktop:get-android-fingerprint', href);
      if (typeof fpScript === 'string' && fpScript.length > 0) {
        void webFrame.executeJavaScript(fpScript, true).catch(() => {});
      }
    }
  } catch {}

  const CHALLENGE_PATTERNS = [
    'challenges.cloudflare.com',
    'cloudflare',
    'turnstile',
    'recaptcha',
    'hcaptcha.com',
    '/cdn-cgi/',
    'accounts.google.com',
    'accounts.youtube.com',
    'mail.google.com',
    'id.vk.com',
    'oauth.vk.com',
    'login.vk.com',
    'instagram.com/accounts',
    'instagram.com/challenge',
    'instagram.com/auth_platform',
    'accountscenter.instagram.com',
    'accounts.meta.com',
    'meta.com',
    'facebook.com/login',
    'facebook.com/checkpoint',
    'facebook.net',
    'fbsbx.com',
    'pr.social',
    'aviso.bz/login',
    'tiktok.com/login',
    'x.com/i/flow',
  ];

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

  // Background Watch-Timer & Video Playback Keep-Alive:
  // Keeps YouTube videos and timer pages running even if Windows is minimized or occluded.
  // Strictly SKIP pr.social/surf (which requires real visibilitychange for Tab 1 <-> Tab 2 & quiz trigger)
  // and auth/challenge domains (already exited above).
  const KEEP_VISIBLE_HOSTS = [
    'youtube.com',
    'youtu.be',
    'aviso.bz',
    'seo-fast.top',
    'vboost.ru',
    'vktarget.ru',
    'turboabonnes.com',
  ];
  let hostClean = '';
  try {
    hostClean = String(window.location.hostname || '').toLowerCase();
  } catch {}

  const isKeepAliveTarget =
    KEEP_VISIBLE_HOSTS.some((h) => hostClean === h || hostClean.endsWith(`.${h}`)) &&
    !/pr\.social/i.test(hostClean);

  if (isKeepAliveTarget) {
    try {
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => false,
      });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      document.hasFocus = () => true;
    } catch {}
  }
})();
