/**
 * Real Android Mobile Browser Identity & Fingerprint Builder
 *
 * Scoped STRICTLY to `AVISO` and `SEO_FAST` (when `desktopSite === false`).
 * All other platforms (`PR_SOCIAL`, `TURBO_BONUS`, `VBOOST`, `VKTARGET`, etc.)
 * remain on their existing native Windows Desktop Chrome runtime untouched.
 */
'use strict';

function isAndroidMobileSite(site) {
  return site === 'AVISO' || site === 'SEO_FAST';
}

function getMobileGpuForBrand(brand, modelCode) {
  const b = String(brand || '').toLowerCase();
  const code = String(modelCode || '').toUpperCase();
  if (b === 'samsung' && /SM-A(1|2|3|5)|SM-M/.test(code)) {
    return {
      vendor: 'Google Inc. (ARM)',
      renderer: 'ANGLE (ARM, Mali-G68 MC4, OpenGL ES 3.2 v1.r38p1)',
    };
  }
  if (b === 'google' || /PIXEL/.test(code)) {
    return {
      vendor: 'Google Inc. (ARM)',
      renderer: 'ANGLE (ARM, Mali-G715, OpenGL ES 3.2 v1.r44p0)',
    };
  }
  if (b === 'xiaomi' && /23100RN82L|2310FPCA4G/.test(code)) {
    return {
      vendor: 'Google Inc. (ARM)',
      renderer: 'ANGLE (ARM, Mali-G52 MC2, OpenGL ES 3.2 v1.r32p1)',
    };
  }
  return {
    vendor: 'Google Inc. (Qualcomm)',
    renderer: 'ANGLE (Qualcomm, Adreno (TM) 730, OpenGL ES 3.2 V@0702.0)',
  };
}

/**
 * Returns a complete real Android Mobile Chrome identity ONLY when `site` is `AVISO` or `SEO_FAST`
 * and `desktopSite` is `false`. Returns `null` for every other platform.
 */
function buildAndroidIdentity(cfg, embeddedChromeVersion) {
  if (!cfg || cfg.desktopSite || !isAndroidMobileSite(cfg.site)) {
    return null;
  }

  const stealth = cfg.stealth && typeof cfg.stealth === 'object' ? cfg.stealth : {};
  const isAppleFallback =
    String(stealth.brand || '').toLowerCase() === 'apple' ||
    /iphone|ipad/i.test(String(stealth.buildCode || '') + ' ' + String(stealth.deviceModel || ''));

  const brand = isAppleFallback ? 'Samsung' : String(stealth.brand || 'Samsung');
  const deviceModel = isAppleFallback ? 'Samsung Galaxy S24' : String(stealth.deviceModel || 'Samsung Galaxy S24');
  const modelCode = isAppleFallback ? 'SM-S921B' : String(stealth.buildCode || 'SM-S921B');
  const androidVersion = isAppleFallback
    ? '14'
    : String(stealth.androidVersion || '14').replace(/[^0-9.]/g, '') || '14';
  const androidMajor = androidVersion.split('.')[0] || '14';

  const realChromeFull = String(embeddedChromeVersion || '131.0.6778.200').trim();
  const realChromeMajor = realChromeFull.split('.')[0] || '131';

  const customUaRaw = typeof stealth.customUserAgent === 'string' ? stealth.customUserAgent.trim() : '';
  const hasValidCustomAndroidUa =
    customUaRaw.length > 20 && /android/i.test(customUaRaw) && !/windows|win64|macintosh/i.test(customUaRaw);

  const userAgent = hasValidCustomAndroidUa
    ? customUaRaw
    : `Mozilla/5.0 (Linux; Android ${androidMajor}; ${modelCode}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${realChromeFull} Mobile Safari/537.36`;

  const uaChromeMatch = userAgent.match(/Chrome\/(\d+(?:\.\d+){1,3})/i);
  const chromeVersion = uaChromeMatch ? uaChromeMatch[1] : realChromeFull;
  const chromeMajor = chromeVersion.split('.')[0] || realChromeMajor;

  const viewportWidth = Math.max(360, Math.min(440, Number(stealth.viewportWidth || 411)));
  const viewportHeight = Math.max(760, Math.min(960, Number(stealth.viewportHeight || 914)));
  const dpr = Math.max(1.5, Math.min(3.0, Number(stealth.dpr || 2.0)));
  const ramGb = [4, 6, 8, 12, 16].includes(Number(stealth.ramGb)) ? Number(stealth.ramGb) : 8;
  const cpuCores = Math.max(4, Math.min(12, Number(stealth.cpuCores || 8)));
  const gpu = getMobileGpuForBrand(brand, modelCode);

  const brands = [
    { brand: 'Not(A:Brand', version: '99' },
    { brand: 'Google Chrome', version: chromeMajor },
    { brand: 'Chromium', version: chromeMajor },
  ];
  const fullVersionList = [
    { brand: 'Not(A:Brand', version: '99.0.0.0' },
    { brand: 'Google Chrome', version: chromeVersion },
    { brand: 'Chromium', version: chromeVersion },
  ];

  const platformVersion = `${androidMajor}.0.0`;
  const secChUa = `"Not(A:Brand";v="99", "Google Chrome";v="${chromeMajor}", "Chromium";v="${chromeMajor}"`;
  const secChUaFullVersionList = `"Not(A:Brand";v="99.0.0.0", "Google Chrome";v="${chromeVersion}", "Chromium";v="${chromeVersion}"`;

  const signature = [
    cfg.site,
    modelCode,
    androidMajor,
    chromeVersion,
    viewportWidth,
    viewportHeight,
    dpr,
    ramGb,
    cpuCores,
    userAgent,
  ].join('|');

  return {
    site: cfg.site,
    brand,
    deviceModel,
    model: modelCode,
    androidVersion: androidMajor,
    platformVersion,
    chromeVersion,
    chromeMajor,
    userAgent,
    platform: 'Linux armv8l',
    osPlatform: 'Android',
    architecture: 'arm',
    bitness: '64',
    mobile: true,
    maxTouchPoints: 5,
    viewportWidth,
    viewportHeight,
    dpr,
    ramGb,
    cpuCores,
    webglVendor: gpu.vendor,
    webglRenderer: gpu.renderer,
    brands,
    fullVersionList,
    secChUa,
    secChUaFullVersionList,
    secChUaMobile: '?1',
    secChUaPlatform: '"Android"',
    secChUaPlatformVersion: `"${platformVersion}"`,
    secChUaModel: `"${modelCode}"`,
    signature,
  };
}

/**
 * Generates an idempotent document-start main-world script that aligns all JS fingerprint APIs
 * (Navigator, NavigatorUAData, Touch, Screen, DPR, MatchMedia, Network, WebGL Mobile GPU)
 * with a real Android Chrome mobile phone.
 */
function buildAndroidMainWorldInjectionScript(identity) {
  if (!identity) return '';
  const payload = JSON.stringify({
    signature: identity.signature,
    userAgent: identity.userAgent,
    appVersion: identity.userAgent.replace(/^Mozilla\//, ''),
    platform: identity.platform,
    maxTouchPoints: identity.maxTouchPoints,
    ramGb: identity.ramGb,
    cpuCores: identity.cpuCores,
    viewportWidth: identity.viewportWidth,
    viewportHeight: identity.viewportHeight,
    dpr: identity.dpr,
    model: identity.model,
    platformVersion: identity.platformVersion,
    architecture: identity.architecture,
    bitness: identity.bitness,
    chromeVersion: identity.chromeVersion,
    brands: identity.brands,
    fullVersionList: identity.fullVersionList,
    webglVendor: identity.webglVendor,
    webglRenderer: identity.webglRenderer,
  });

  return `(() => {
    const cfg = ${payload};
    if (window.__24mbAndroidFpSig === cfg.signature) return;
    window.__24mbAndroidFpSig = cfg.signature;

    const nativeStrings = window.__24mbNativeStrings || (window.__24mbNativeStrings = new WeakMap());
    if (!window.__24mbToStringPatched) {
      window.__24mbToStringPatched = true;
      const origToString = Function.prototype.toString;
      const wrappedToString = function toString() {
        if (nativeStrings.has(this)) return nativeStrings.get(this);
        return origToString.call(this);
      };
      nativeStrings.set(wrappedToString, 'function toString() { [native code] }');
      try {
        Object.defineProperty(Function.prototype, 'toString', {
          value: wrappedToString,
          configurable: true,
          writable: true,
        });
      } catch {}
    }

    const maskNative = (fn, name) => {
      if (typeof fn !== 'function') return fn;
      try {
        Object.defineProperty(fn, 'name', { value: name, configurable: true });
      } catch {}
      nativeStrings.set(fn, 'function ' + name + '() { [native code] }');
      return fn;
    };

    const defGetter = (target, prop, getter) => {
      if (!target) return;
      const wrapped = maskNative(getter, 'get ' + prop);
      try {
        Object.defineProperty(target, prop, {
          get: wrapped,
          configurable: true,
          enumerable: true,
        });
      } catch {}
    };

    const navProto = typeof Navigator !== 'undefined' ? Navigator.prototype : null;
    defGetter(navProto, 'userAgent', () => cfg.userAgent);
    defGetter(navProto, 'appVersion', () => cfg.appVersion);
    defGetter(navProto, 'platform', () => cfg.platform);
    defGetter(navProto, 'vendor', () => 'Google Inc.');
    defGetter(navProto, 'oscpu', () => undefined);
    defGetter(navProto, 'webdriver', () => false);
    defGetter(navProto, 'pdfViewerEnabled', () => false);
    defGetter(navProto, 'maxTouchPoints', () => cfg.maxTouchPoints);
    defGetter(navProto, 'deviceMemory', () => cfg.ramGb);
    defGetter(navProto, 'hardwareConcurrency', () => cfg.cpuCores);
    defGetter(navProto, 'language', () => 'en-US');
    const frozenLangs = Object.freeze(['en-US', 'en']);
    defGetter(navProto, 'languages', () => frozenLangs);

    const makeEmptyArrayLike = (protoCtor) => {
      const target = protoCtor && protoCtor.prototype ? Object.create(protoCtor.prototype) : {};
      try {
        Object.defineProperties(target, {
          length: { get: maskNative(() => 0, 'get length'), configurable: true, enumerable: true },
          item: { value: maskNative(() => null, 'item'), configurable: true },
          namedItem: { value: maskNative(() => null, 'namedItem'), configurable: true },
          refresh: { value: maskNative(() => {}, 'refresh'), configurable: true },
          [Symbol.iterator]: {
            value: maskNative(function* values() {}, 'values'),
            configurable: true,
          },
        });
      } catch {}
      return target;
    };
    const emptyPlugins = makeEmptyArrayLike(typeof PluginArray !== 'undefined' ? PluginArray : null);
    const emptyMimeTypes = makeEmptyArrayLike(typeof MimeTypeArray !== 'undefined' ? MimeTypeArray : null);
    defGetter(navProto, 'plugins', () => emptyPlugins);
    defGetter(navProto, 'mimeTypes', () => emptyMimeTypes);

    const brandsFrozen = Object.freeze(cfg.brands.map((b) => Object.freeze({ brand: b.brand, version: b.version })));
    const fullBrandsFrozen = Object.freeze(
      cfg.fullVersionList.map((b) => Object.freeze({ brand: b.brand, version: b.version }))
    );

    const getHighEntropyValues = maskNative(async function getHighEntropyValues(hints) {
      const requested = Array.isArray(hints) ? hints : [];
      const out = {
        brands: brandsFrozen,
        mobile: true,
        platform: 'Android',
      };
      const all = {
        architecture: cfg.architecture,
        bitness: cfg.bitness,
        brands: brandsFrozen,
        fullVersionList: fullBrandsFrozen,
        mobile: true,
        model: cfg.model,
        platform: 'Android',
        platformVersion: cfg.platformVersion,
        uaFullVersion: cfg.chromeVersion,
        wow64: false,
        formFactors: ['Mobile'],
      };
      for (const key of requested) {
        if (Object.prototype.hasOwnProperty.call(all, key)) {
          out[key] = all[key];
        }
      }
      return out;
    }, 'getHighEntropyValues');

    const toJSON = maskNative(function toJSON() {
      return {
        brands: brandsFrozen,
        mobile: true,
        platform: 'Android',
      };
    }, 'toJSON');

    const uaDataObj = {
      brands: brandsFrozen,
      mobile: true,
      platform: 'Android',
      getHighEntropyValues,
      toJSON,
    };
    defGetter(navProto, 'userAgentData', () => uaDataObj);

    const connObj = {
      effectiveType: '4g',
      type: 'cellular',
      downlink: 12.4,
      downlinkMax: Infinity,
      rtt: 45,
      saveData: false,
      onchange: null,
      addEventListener: maskNative(() => {}, 'addEventListener'),
      removeEventListener: maskNative(() => {}, 'removeEventListener'),
    };
    defGetter(navProto, 'connection', () => connObj);

    const scrProto = typeof Screen !== 'undefined' ? Screen.prototype : null;
    defGetter(scrProto, 'width', () => cfg.viewportWidth);
    defGetter(scrProto, 'height', () => cfg.viewportHeight);
    defGetter(scrProto, 'availWidth', () => cfg.viewportWidth);
    defGetter(scrProto, 'availHeight', () => cfg.viewportHeight);
    defGetter(scrProto, 'availLeft', () => 0);
    defGetter(scrProto, 'availTop', () => 0);
    defGetter(scrProto, 'colorDepth', () => 24);
    defGetter(scrProto, 'pixelDepth', () => 24);

    if (typeof ScreenOrientation !== 'undefined') {
      defGetter(ScreenOrientation.prototype, 'type', () => 'portrait-primary');
      defGetter(ScreenOrientation.prototype, 'angle', () => 0);
    }

    defGetter(window, 'devicePixelRatio', () => cfg.dpr);
    defGetter(window, 'outerWidth', () => cfg.viewportWidth);
    defGetter(window, 'outerHeight', () => cfg.viewportHeight);
    defGetter(window, 'screenX', () => 0);
    defGetter(window, 'screenY', () => 0);
    defGetter(window, 'screenLeft', () => 0);
    defGetter(window, 'screenTop', () => 0);

    if (!('ontouchstart' in window)) {
      try {
        Object.defineProperty(window, 'ontouchstart', { value: null, configurable: true, writable: true });
      } catch {}
    }

    if (typeof window.matchMedia === 'function' && !window.__24mbMatchMediaWrapped) {
      window.__24mbMatchMediaWrapped = true;
      const origMatchMedia = window.matchMedia.bind(window);
      const wrappedMatchMedia = maskNative(function matchMedia(query) {
        const res = origMatchMedia(query);
        const q = String(query || '').toLowerCase().replace(/\\s+/g, '');
        let forced = null;
        if (q.includes('pointer:coarse') || q.includes('any-pointer:coarse') || q.includes('hover:none') || q.includes('any-hover:none')) {
          forced = true;
        } else if (q.includes('pointer:fine') || q.includes('any-pointer:fine') || q.includes('hover:hover') || q.includes('any-hover:hover')) {
          forced = false;
        }
        if (forced === null) return res;
        return {
          matches: forced,
          media: res.media,
          onchange: null,
          addListener: maskNative(() => {}, 'addListener'),
          removeListener: maskNative(() => {}, 'removeListener'),
          addEventListener: maskNative(() => {}, 'addEventListener'),
          removeEventListener: maskNative(() => {}, 'removeEventListener'),
          dispatchEvent: maskNative(() => false, 'dispatchEvent'),
        };
      }, 'matchMedia');
      try {
        Object.defineProperty(window, 'matchMedia', {
          value: wrappedMatchMedia,
          configurable: true,
          writable: true,
        });
      } catch {}
    }

    const patchWebGL = (Ctx, isWebGL2) => {
      if (!Ctx || !Ctx.prototype || Ctx.prototype.__24mbAndroidWebGLPatched) return;
      Ctx.prototype.__24mbAndroidWebGLPatched = true;
      const origGetParameter = Ctx.prototype.getParameter;
      const patchedGetParameter = maskNative(function getParameter(pname) {
        if (pname === 37445) return cfg.webglVendor;
        if (pname === 37446) return cfg.webglRenderer;
        if (pname === 7936) return 'WebKit';
        if (pname === 7937) return 'WebKit WebGL';
        if (pname === 7938) {
          return isWebGL2 ? 'WebGL 2.0 (OpenGL ES 3.0 Chromium)' : 'WebGL 1.0 (OpenGL ES 2.0 Chromium)';
        }
        if (pname === 35724) {
          return isWebGL2
            ? 'WebGL GLSL ES 3.00 (OpenGL ES GLSL ES 3.0 Chromium)'
            : 'WebGL GLSL ES 1.0 (OpenGL ES GLSL ES 1.0 Chromium)';
        }
        return origGetParameter.call(this, pname);
      }, 'getParameter');
      try {
        Object.defineProperty(Ctx.prototype, 'getParameter', {
          value: patchedGetParameter,
          configurable: true,
          writable: true,
        });
      } catch {}
    };

    if (typeof WebGLRenderingContext !== 'undefined') patchWebGL(WebGLRenderingContext, false);
    if (typeof WebGL2RenderingContext !== 'undefined') patchWebGL(WebGL2RenderingContext, true);
  })();`;
}

module.exports = {
  isAndroidMobileSite,
  buildAndroidIdentity,
  buildAndroidMainWorldInjectionScript,
};
