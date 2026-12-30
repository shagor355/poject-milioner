import dns from 'node:dns/promises';
import net from 'node:net';
import type { GlobalSettings, ProfileAutomationConfig } from '../../shared/types.ts';
import {
  clearPartitionCookiesInDb,
  deletePartitionCookie,
  loadAllPartitionCookies,
  upsertPartitionCookie,
} from '../db.ts';

interface StoredCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure: boolean;
  expiresAt: number | null;
}

const AD_TRACKER_HOSTS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'googletagmanager.com',
  'google-analytics.com',
  'adservice.google.com',
  'mc.yandex.ru',
  'adnxs.com',
  'taboola.com',
  'outbrain.com',
  'popads.net',
  'propellerads.com',
  'exoclick.com',
  'hotjar.com',
  'criteo.com',
];

const CHALLENGE_URL_PATTERNS = [
  'challenges.cloudflare.com',
  'turnstile',
  'recaptcha',
  'hcaptcha.com',
  '/cdn-cgi/challenge-platform',
  'accounts.google.com/v3/signin',
];

const DESKTOP_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_RESPONSE_BYTES = 8 * 1024 * 1024; // 8 MB safety limit
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 14_000;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe80:') || lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true; // link-local
    }
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

export async function validatePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials in URLs are not permitted');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Local or internal hostnames are blocked');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Private or loopback IP addresses are blocked');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Unable to resolve hostname');
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Resolved IP address belongs to a private or restricted network');
    }
  }
  return parsed;
}

export function isChallengeOrCaptchaUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return CHALLENGE_URL_PATTERNS.some((p) => lower.includes(p));
}

export function isAdOrTrackerHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return AD_TRACKER_HOSTS.some((d) => lower === d || lower.endsWith(`.${d}`));
}

function buildProxyAssetPath(browserId: string, rawHref: string, baseUrl: string): string | null {
  const trimmed = rawHref.trim();
  if (
    !trimmed ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('tel:') ||
    trimmed.startsWith('/api/browse?')
  ) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return null;
    if (isChallengeOrCaptchaUrl(resolved.toString())) return null;
    return `/api/browse?browserId=${encodeURIComponent(browserId)}&url=${encodeURIComponent(
      resolved.toString()
    )}`;
  } catch {
    return null;
  }
}

/**
 * Strictly isolated per-partition cookie jar & SSRF-hardened live browser fetcher.
 * Every partition (`persist:browser-XX`) keeps its own cookies with zero cross-profile leakage.
 */
export class IsolatedBrowseProxy {
  private partitionCookies = new Map<string, Map<string, StoredCookie>>();
  private hydrated = false;

  private ensureHydrated(): void {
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
          expiresAt: row.expires_at,
        });
      }
    } catch {}
  }

  public getCookieCount(partition: string): number {
    this.ensureHydrated();
    return this.partitionCookies.get(partition)?.size ?? 0;
  }

  public clearPartitionCookies(partition: string): void {
    this.partitionCookies.delete(partition);
    try {
      clearPartitionCookiesInDb(partition);
    } catch {}
  }

  public setClientCookie(partition: string, pageUrl: string, rawCookie: string): void {
    if (!rawCookie || rawCookie.length > 4096) return;
    try {
      const parsed = new URL(pageUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      this.storeSetCookies(partition, parsed, [rawCookie]);
    } catch {}
  }

  private getJar(partition: string): Map<string, StoredCookie> {
    let jar = this.partitionCookies.get(partition);
    if (!jar) {
      jar = new Map();
      this.partitionCookies.set(partition, jar);
    }
    return jar;
  }

  private getCookieHeader(partition: string, url: URL): string {
    this.ensureHydrated();
    const jar = this.partitionCookies.get(partition);
    if (!jar || jar.size === 0) return '';
    const now = Date.now();
    const host = url.hostname.toLowerCase();
    const pairs: string[] = [];

    for (const [key, cookie] of jar.entries()) {
      if (cookie.expiresAt !== null && cookie.expiresAt < now) {
        jar.delete(key);
        try {
          deletePartitionCookie(partition, key);
        } catch {}
        continue;
      }
      if (cookie.secure && url.protocol !== 'https:') continue;
      const domainMatch = host === cookie.domain || host.endsWith(`.${cookie.domain}`);
      const pathMatch = url.pathname.startsWith(cookie.path);
      if (domainMatch && pathMatch) {
        pairs.push(`${cookie.name}=${cookie.value}`);
      }
    }
    return pairs.join('; ');
  }

  private storeSetCookies(partition: string, url: URL, setCookies: string[]): void {
    if (!setCookies.length) return;
    this.ensureHydrated();
    const jar = this.getJar(partition);
    const defaultHost = url.hostname.toLowerCase();

    for (const raw of setCookies) {
      const parts = raw.split(';').map((p) => p.trim());
      if (!parts[0]) continue;
      const eqIdx = parts[0].indexOf('=');
      if (eqIdx <= 0) continue;
      const name = parts[0].slice(0, eqIdx).trim();
      const value = parts[0].slice(eqIdx + 1).trim();

      let domain = defaultHost;
      let path = '/';
      let secure = false;
      let expiresAt: number | null = null;

      for (const attr of parts.slice(1)) {
        const [kRaw, ...vRest] = attr.split('=');
        const k = kRaw.trim().toLowerCase();
        const v = vRest.join('=').trim();
        if (k === 'domain' && v) {
          const cleanDom = v.replace(/^\./, '').toLowerCase();
          if (defaultHost === cleanDom || defaultHost.endsWith(`.${cleanDom}`)) {
            domain = cleanDom;
          }
        } else if (k === 'path' && v.startsWith('/')) {
          path = v;
        } else if (k === 'secure') {
          secure = true;
        } else if (k === 'max-age') {
          const secs = Number(v);
          if (Number.isFinite(secs)) {
            expiresAt = Date.now() + secs * 1000;
          }
        } else if (k === 'expires' && v) {
          const parsed = Date.parse(v);
          if (!Number.isNaN(parsed)) expiresAt = parsed;
        }
      }

      const key = `${domain}|${path}|${name}`;
      if (expiresAt !== null && expiresAt <= Date.now()) {
        jar.delete(key);
        try {
          deletePartitionCookie(partition, key);
        } catch {}
      } else {
        // Persist even session-only cookies (expiresAt: null) so social accounts stay logged in across restarts
        const stored: StoredCookie = { name, value, domain, path, secure, expiresAt };
        jar.set(key, stored);
        try {
          upsertPartitionCookie(partition, key, stored);
        } catch {}
      }
    }
  }

  public async fetchPage(
    config: ProfileAutomationConfig,
    settings: GlobalSettings,
    targetUrlRaw: string,
    opts?: {
      method?: string;
      body?: string | Buffer;
      contentType?: string;
      accept?: string;
      extraHeaders?: Record<string, string>;
    }
  ): Promise<{
    finalUrl: string;
    status: number;
    contentType: string;
    body: Buffer | string;
    blockedAd: boolean;
    challengeBypass: boolean;
    isStaticAsset: boolean;
  }> {
    let currentUrl = await validatePublicHttpUrl(targetUrlRaw);

    if (settings.adBlockerEnabled && isAdOrTrackerHost(currentUrl.hostname)) {
      return {
        finalUrl: currentUrl.toString(),
        status: 204,
        contentType: 'text/plain; charset=utf-8',
        body: '',
        blockedAd: true,
        challengeBypass: false,
        isStaticAsset: false,
      };
    }

    const isHtmlDocRequest =
      (!opts?.method || opts.method.toUpperCase() === 'GET') &&
      (!opts?.accept || opts.accept.includes('text/html'));
    if (isHtmlDocRequest && isYoutubePageHost(currentUrl.hostname)) {
      return {
        finalUrl: currentUrl.toString(),
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: renderYouTubeProxyHtml(currentUrl.toString(), config.browserId),
        blockedAd: false,
        challengeBypass: true,
        isStaticAsset: false,
      };
    }

    const ua = config.desktopSite
      ? DESKTOP_CHROME_UA
      : config.stealth.customUserAgent || config.stealth.userAgent;

    let response: Response | null = null;
    let redirects = 0;
    const upperMethod = (opts?.method || 'GET').toUpperCase();
    let reqMethod = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(upperMethod)
      ? upperMethod
      : 'GET';
    let reqBody: string | Buffer | undefined =
      reqMethod !== 'GET' && reqMethod !== 'HEAD' ? opts?.body : undefined;
    let reqContentType: string | undefined =
      reqMethod !== 'GET' && reqMethod !== 'HEAD' ? opts?.contentType : undefined;

    while (redirects <= MAX_REDIRECTS) {
      const cookieHeader = this.getCookieHeader(config.partition, currentUrl);
      const isDocumentLike = !opts?.accept || opts.accept.includes('text/html');
      const headers: Record<string, string> = {
        'User-Agent': ua,
        Accept:
          opts?.accept ||
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-CH-UA': config.stealth.secChUa,
        'Sec-CH-UA-Mobile': config.desktopSite ? '?0' : '?1',
        'Sec-CH-UA-Platform': config.desktopSite ? '"Windows"' : config.stealth.secChUaPlatform,
        'Sec-Fetch-Dest': isDocumentLike ? 'document' : 'empty',
        'Sec-Fetch-Mode': isDocumentLike ? 'navigate' : 'cors',
        'Sec-Fetch-Site': isDocumentLike ? 'none' : 'same-origin',
        Referer: `${currentUrl.origin}/`,
      };
      if (isDocumentLike) {
        headers['Upgrade-Insecure-Requests'] = '1';
      }
      if (opts?.extraHeaders) {
        for (const [k, v] of Object.entries(opts.extraHeaders)) {
          if (v) headers[k] = v;
        }
      }
      if (cookieHeader) headers.Cookie = cookieHeader;
      if (reqMethod !== 'GET' && reqMethod !== 'HEAD') {
        headers.Origin = currentUrl.origin;
        if (reqContentType) headers['Content-Type'] = reqContentType;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      try {
        response = await fetch(currentUrl.toString(), {
          method: reqMethod,
          headers,
          body: reqBody ? (Buffer.isBuffer(reqBody) ? new Uint8Array(reqBody) : reqBody) : undefined,
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      const setCookieList =
        typeof response.headers.getSetCookie === 'function'
          ? response.headers.getSetCookie()
          : [];
      this.storeSetCookies(config.partition, currentUrl, setCookieList);

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get('location')
      ) {
        const nextHref = new URL(response.headers.get('location')!, currentUrl).toString();
        currentUrl = await validatePublicHttpUrl(nextHref);
        if (response.status === 301 || response.status === 302 || response.status === 303) {
          reqMethod = 'GET';
          reqBody = undefined;
          reqContentType = undefined;
        }
        redirects += 1;
        continue;
      }
      break;
    }

    if (!response) {
      throw new Error('No response from target site');
    }

    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const lowerCt = contentType.toLowerCase();
    const rawBuf = Buffer.from(await response.arrayBuffer());
    if (rawBuf.length > MAX_RESPONSE_BYTES) {
      throw new Error('Page or asset exceeded 8MB safety limit');
    }

    const finalUrl = currentUrl.toString();
    const challengeBypass = isChallengeOrCaptchaUrl(finalUrl);

    if (finalUrl.includes('google.com/sorry')) {
      let queryParam = '';
      try {
        const origTarget = new URL(targetUrlRaw);
        const q = origTarget.searchParams.get('q') || '';
        if (q) queryParam = q;
      } catch {}
      const ddgUrl = queryParam
        ? `https://html.duckduckgo.com/html/?q=${encodeURIComponent(queryParam)}`
        : 'https://html.duckduckgo.com/html/';
      const html = renderGoogleSorryFallbackHtml(targetUrlRaw, ddgUrl, config.browserId);
      return {
        finalUrl,
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: html,
        blockedAd: false,
        challengeBypass: true,
        isStaticAsset: false,
      };
    }

    if (
      (currentUrl.hostname === 'accounts.google.com' || currentUrl.hostname === 'accounts.youtube.com') &&
      lowerCt.includes('text/html')
    ) {
      return {
        finalUrl,
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: renderGoogleAuthFallbackHtml(targetUrlRaw, config.browserId),
        blockedAd: false,
        challengeBypass: true,
        isStaticAsset: false,
      };
    }

    if (isYoutubePageHost(currentUrl.hostname) && lowerCt.includes('text/html')) {
      return {
        finalUrl,
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: renderYouTubeProxyHtml(finalUrl, config.browserId),
        blockedAd: false,
        challengeBypass: true,
        isStaticAsset: false,
      };
    }

    if (lowerCt.includes('text/html') || lowerCt.includes('application/xhtml+xml')) {
      let html = rawBuf.toString('utf8');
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
        contentType: 'text/html; charset=utf-8',
        body: html,
        blockedAd: false,
        challengeBypass,
        isStaticAsset: false,
      };
    }

    if (lowerCt.includes('text/css')) {
      const css = this.rewriteCssForIsolatedProfile(
        rawBuf.toString('utf8'),
        finalUrl,
        config.browserId
      );
      return {
        finalUrl,
        status: response.status,
        contentType: 'text/css; charset=utf-8',
        body: css,
        blockedAd: false,
        challengeBypass,
        isStaticAsset: true,
      };
    }

    const isStaticAsset =
      lowerCt.includes('javascript') ||
      lowerCt.includes('font/') ||
      lowerCt.includes('woff') ||
      lowerCt.includes('image/');

    return {
      finalUrl,
      status: response.status,
      contentType,
      body: rawBuf,
      blockedAd: false,
      challengeBypass,
      isStaticAsset,
    };
  }

  private rewriteCssForIsolatedProfile(css: string, cssUrl: string, browserId: string): string {
    // Rewrite @import "..." and url(...) so fonts, icons, and nested CSS load same-origin without CORP blocks
    let out = css.replace(
      /@import\s+(?:url\(\s*)?(["']?)([^"')]+)\1\s*\)?/gi,
      (full, _q, rawHref: string) => {
        const proxied = buildProxyAssetPath(browserId, rawHref, cssUrl);
        return proxied ? `@import url("${proxied}")` : full;
      }
    );
    out = out.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (full, _q, rawHref: string) => {
      const proxied = buildProxyAssetPath(browserId, rawHref, cssUrl);
      return proxied ? `url("${proxied}")` : full;
    });
    return out;
  }

  private rewriteHtmlForIsolatedProfile(
    html: string,
    finalUrl: string,
    config: ProfileAutomationConfig,
    _settings: GlobalSettings,
    challengeBypass: boolean
  ): string {
    const browserId = config.browserId;
    const escapedBrowserId = JSON.stringify(browserId);
    const escapedPartition = JSON.stringify(config.partition);
    const escapedFinalUrl = JSON.stringify(finalUrl);
    let targetOrigin = '';
    let initialCookieHeader = '';
    try {
      const parsedFinal = new URL(finalUrl);
      targetOrigin = parsedFinal.origin;
      initialCookieHeader = this.getCookieHeader(config.partition, parsedFinal);
    } catch {}
    const escapedTargetOrigin = JSON.stringify(targetOrigin);
    const escapedInitialCookies = JSON.stringify(initialCookieHeader);

    // Strip meta CSP and upstream <base> tags so /api/browse? subresource paths always resolve to our own origin
    let cleaned = html
      .replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '')
      .replace(/<base\b[^>]*>/gi, '');

    // Rewrite <link ... href="..."> for stylesheets, fonts, icons, preloads so CORP: same-origin never blocks them
    cleaned = cleaned.replace(/<link\b[^>]*>/gi, (tag) => {
      const relMatch = tag.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const rel = (relMatch?.[1] || relMatch?.[2] || relMatch?.[3] || '').toLowerCase();
      if (
        !rel ||
        rel === 'canonical' ||
        rel === 'alternate' ||
        rel === 'dns-prefetch' ||
        rel === 'preconnect'
      ) {
        return tag;
      }
      const nextTag = tag
        .replace(/\s+integrity\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\s+nonce\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '')
        .replace(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i, (m, d, s, u) => {
          const hrefVal = d ?? s ?? u ?? '';
          const proxied = buildProxyAssetPath(browserId, hrefVal, finalUrl);
          return proxied ? `href="${proxied}"` : m;
        });
      return nextTag;
    });

    // Rewrite <script ... src="..."> so JS bundles with Cross-Origin-Resource-Policy: same-origin execute cleanly
    cleaned = cleaned.replace(/<script\b[^>]*>/gi, (tag) => {
      if (!/\bsrc\s*=/i.test(tag)) {
        return tag.replace(/\s+nonce\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
      }
      return tag
        .replace(/\s+integrity\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\s+nonce\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '')
        .replace(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i, (m, d, s, u) => {
          const srcVal = d ?? s ?? u ?? '';
          const proxied = buildProxyAssetPath(browserId, srcVal, finalUrl);
          return proxied ? `src="${proxied}"` : m;
        });
    });

    // Rewrite <img src/srcset>, <source src/srcset>, <video poster> so CORP-protected media renders cleanly
    cleaned = cleaned.replace(/<(?:img|source|video)\b[^>]*>/gi, (tag) => {
      return tag
        .replace(/\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '')
        .replace(/\b(src|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi, (m, attr, d, s, u) => {
          const val = d ?? s ?? u ?? '';
          const proxied = buildProxyAssetPath(browserId, val, finalUrl);
          return proxied ? `${attr}="${proxied}"` : m;
        })
        .replace(/\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (m, d, s) => {
          const rawSet = d ?? s ?? '';
          if (!rawSet) return m;
          const rewritten = rawSet
            .split(',')
            .map((entry: string) => {
              const parts = entry.trim().split(/\s+/);
              if (!parts[0]) return entry;
              const proxied = buildProxyAssetPath(browserId, parts[0], finalUrl);
              return proxied ? [proxied, ...parts.slice(1)].join(' ') : entry;
            })
            .join(', ');
          return `srcset="${rewritten}"`;
        });
    });

    // Rewrite POST <form action="..."> directly in HTML so login forms submit cleanly inside the profile
    cleaned = cleaned.replace(/<form\b[^>]*>/gi, (tag) => {
      if (!/\bmethod\s*=\s*["']?post["']?/i.test(tag)) return tag;
      return tag
        .replace(/\s+target\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/\baction\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i, (m, d, s, u) => {
          const val = d ?? s ?? u ?? '';
          const proxied = buildProxyAssetPath(browserId, val || finalUrl, finalUrl);
          return proxied ? `action="${proxied}"` : m;
        });
    });

    // Rewrite url(...) inside inline <style> blocks
    cleaned = cleaned.replace(
      /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
      (_m, openTag: string, cssBody: string, closeTag: string) =>
        `${openTag}${this.rewriteCssForIsolatedProfile(cssBody, finalUrl, browserId)}${closeTag}`
    );

    // In-profile navigation, dynamic subresource proxy, virtual document.cookie, fetch/XHR proxy, & SessionStorage Mirror bridge
    const bridgeScript = `
<script data-24moneybd-bridge="true">
(function() {
  var BROWSER_ID = ${escapedBrowserId};
  var PARTITION = ${escapedPartition};
  var PAGE_URL = ${escapedFinalUrl};
  var TARGET_ORIGIN = ${escapedTargetOrigin};
  var APP_ORIGIN = window.location.origin;
  var CHALLENGE_BYPASS = ${challengeBypass ? 'true' : 'false'};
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
      return cleaned.replace(/<head[^>]*>/i, (m) => `${m}\n${bridgeScript}`);
    }
    return `${bridgeScript}\n${cleaned}`;
  }
}

export function renderProxyErrorHtml(targetUrl: string, errorMessage: string, browserId = ''): string {
  const safeUrl = targetUrl.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c
  );
  const safeErr = errorMessage.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c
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
    <div class="tip">Instagram, YouTube, and Facebook require native Chromium for login &amp; anti-bot checks. Open this profile in Real Chrome (720×1600) or the Windows .EXE app.</div>
    <button class="btn" onclick="window.parent.postMessage({type:'24MB_OPEN_REAL_CHROME',browserId:${JSON.stringify(
      browserId
    )},url:${JSON.stringify(targetUrl)}}, window.location.origin)">Open in Real Chrome (720×1600)</button>
  </div>
</body>
</html>`;
}

export function renderGoogleSorryFallbackHtml(
  targetUrl: string,
  ddgUrl: string,
  browserId = ''
): string {
  const safeUrl = targetUrl.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c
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
      )},url:${JSON.stringify(targetUrl)}}, window.location.origin)">Open in Real Chrome (720×1600)</button>
    </div>
  </div>
</body>
</html>`;
}

export function renderGoogleAuthFallbackHtml(targetUrl: string, browserId = ''): string {
  const safeUrl = targetUrl.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c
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
    )},url:${JSON.stringify(targetUrl)}}, window.location.origin)">Open in Real Chrome (720×1600)</button>
  </div>
</body>
</html>`;
}

function isYoutubePageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtu.be'
  );
}

function extractYoutubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    const vParam = u.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) return vParam;
    const match = u.pathname.match(/^\/(?:shorts|live|embed)\/([a-zA-Z0-9_-]{6,20})/);
    if (match?.[1]) return match[1];
  } catch {}
  return null;
}

export function renderYouTubeProxyHtml(targetUrl: string, browserId = ''): string {
  const videoId = extractYoutubeVideoId(targetUrl);
  let searchQuery = '';
  try {
    searchQuery = new URL(targetUrl).searchParams.get('search_query') || '';
  } catch {}
  const ddgVideoSearchUrl = searchQuery
    ? `https://html.duckduckgo.com/html/?q=${encodeURIComponent(searchQuery + ' site:youtube.com')}`
    : 'https://html.duckduckgo.com/html/?q=site%3Ayoutube.com';

  const safeUrl = targetUrl.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c
  );

  const embedBlock = videoId
    ? `<div class="player-wrap"><iframe src="https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&playsinline=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`
    : `<div class="empty-box">Paste any YouTube video URL or ID below to watch directly, or open full logged-in YouTube in Real Chrome / the Windows .EXE app.</div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>YouTube — Profile ${browserId.replace(/[&<>"']/g, '')}</title>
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
    <div class="brand">▶ YouTube Player</div>
    <div class="badge">${browserId.replace(/[&<>"']/g, '') || 'Profile'}</div>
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

