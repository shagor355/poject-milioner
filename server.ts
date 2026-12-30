import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { AutomationManager } from './server/automation/AutomationManager.ts';
import { renderProxyErrorHtml } from './server/browser/IsolatedBrowseProxy.ts';
import { RealChromeManager } from './server/browser/RealChromeManager.ts';
import { TASK_SITES } from './shared/platforms.ts';
import type { TaskSite } from './shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const BROWSER_ID_REGEX = /^browser-\d{2,5}$/;
const VALID_SIM_EVENTS = new Set([
  'STALL',
  'CRASH',
  'DISCONNECT',
  'COOLDOWN',
  'NO_TASK',
  'TIMER_PAUSED',
  'SHAPE_CAPTCHA',
]);

function isValidBrowserId(id: string): boolean {
  return BROWSER_ID_REGEX.test(id);
}

export async function startServer(portOverride?: number) {
  const activePort = Number(portOverride || PORT);
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  const manager = new AutomationManager();
  const realChrome = new RealChromeManager();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: '24moneybd', port: activePort });
  });

  app.get('/api/bootstrap', (_req, res) => {
    res.json({
      slots: manager.getAllSlots(),
      settings: manager.getSettings(),
      summary: manager.getDashboardSummary(),
      systemStats: manager.getSystemStats(),
      logs: manager.getLogs(180),
      realChrome: realChrome.getStatus(),
    });
  });

  app.get('/api/system-stats', (_req, res) => {
    res.json({ systemStats: manager.getSystemStats() });
  });

  app.get('/api/browsers', (_req, res) => {
    res.json({ slots: manager.getAllSlots() });
  });

  app.post('/api/browsers', (req, res) => {
    const body = req.body ?? {};
    const count =
      typeof body.count === 'number' && Number.isFinite(body.count)
        ? Math.max(1, Math.min(100, Math.round(body.count)))
        : 1;
    const rawSite = typeof body.site === 'string' ? body.site : 'PR_SOCIAL';
    const site: TaskSite | 'MIXED' =
      rawSite === 'MIXED' || rawSite in TASK_SITES ? (rawSite as TaskSite | 'MIXED') : 'PR_SOCIAL';
    const deviceIndex =
      typeof body.deviceIndex === 'number' && Number.isFinite(body.deviceIndex)
        ? Math.round(body.deviceIndex)
        : undefined;
    const proxyUrl = typeof body.proxyUrl === 'string' ? body.proxyUrl.trim().slice(0, 240) : '';
    const namePrefix =
      typeof body.namePrefix === 'string' ? body.namePrefix.trim().slice(0, 40) : undefined;
    const accentColor =
      typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)
        ? body.accentColor
        : undefined;

    const created = manager.createProfiles({
      count,
      site,
      deviceIndex,
      customStealth: body.customStealth && typeof body.customStealth === 'object' ? body.customStealth : undefined,
      accentColor,
      proxyUrl,
      namePrefix,
    });

    res.status(201).json({
      created,
      slots: manager.getAllSlots(),
      summary: manager.getDashboardSummary(),
      systemStats: manager.getSystemStats(),
    });
  });

  app.post('/api/browsers/:id/clone', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const created = manager.cloneProfile(id);
    if (!created) {
      res.status(404).json({ error: 'Source browser slot not found' });
      return;
    }
    res.status(201).json({
      created,
      slots: manager.getAllSlots(),
      summary: manager.getDashboardSummary(),
    });
  });

  app.delete('/api/browsers/:id', async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    await realChrome.closeProfile(id);
    const deleted = manager.deleteProfile(id);
    if (!deleted) {
      res.status(404).json({ error: 'Browser slot not found' });
      return;
    }
    res.json({
      ok: true,
      slots: manager.getAllSlots(),
      summary: manager.getDashboardSummary(),
    });
  });

  app.post('/api/fleet/delete-selected', async (req, res) => {
    const rawIds = Array.isArray(req.body?.browserIds) ? (req.body.browserIds as unknown[]) : [];
    const validIds = Array.from(
      new Set(rawIds.filter((id): id is string => typeof id === 'string' && isValidBrowserId(id)))
    );
    if (validIds.length === 0) {
      res.status(400).json({ error: 'No valid browser profiles selected' });
      return;
    }
    await Promise.all(validIds.map((id) => realChrome.closeProfile(id).catch(() => false)));
    const deletedIds = manager.deleteProfilesBulk(validIds);
    res.json({
      ok: true,
      deletedCount: deletedIds.length,
      deletedIds,
      slots: manager.getAllSlots(),
      summary: manager.getDashboardSummary(),
    });
  });

  app.patch('/api/browsers/:id/config', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const body = req.body ?? {};
    const patch: Parameters<AutomationManager['updateProfileConfig']>[1] = {};

    if (typeof body.name === 'string') patch.name = body.name;
    if (typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)) {
      patch.accentColor = body.accentColor;
    }
    if (typeof body.windowActive === 'boolean') patch.windowActive = body.windowActive;
    if (typeof body.muted === 'boolean') patch.muted = body.muted;
    if (typeof body.desktopSite === 'boolean') patch.desktopSite = body.desktopSite;
    if (typeof body.countdownStop === 'boolean') patch.countdownStop = body.countdownStop;
    if (typeof body.pageZoom === 'number' && Number.isFinite(body.pageZoom)) patch.pageZoom = body.pageZoom;
    if (typeof body.proxyUrl === 'string') patch.proxyUrl = body.proxyUrl;
    if (body.proxyConfig && typeof body.proxyConfig === 'object') patch.proxyConfig = body.proxyConfig;
    if (typeof body.deviceIndex === 'number' && Number.isFinite(body.deviceIndex)) {
      patch.deviceIndex = body.deviceIndex;
    }
    if (body.stealth && typeof body.stealth === 'object') patch.stealth = body.stealth;
    if (typeof body.site === 'string' && body.site in TASK_SITES) patch.site = body.site as TaskSite;
    if (body.mode === 'SINGLE' || body.mode === 'MULTI') patch.mode = body.mode;
    if (body.singleTaskKey === null || typeof body.singleTaskKey === 'string') {
      patch.singleTaskKey = body.singleTaskKey;
    }
    if (Array.isArray(body.enabledTaskKeys)) {
      patch.enabledTaskKeys = body.enabledTaskKeys.filter((k: unknown): k is string => typeof k === 'string');
    }
    if (Array.isArray(body.lockedTaskKeys)) {
      patch.lockedTaskKeys = body.lockedTaskKeys.filter((k: unknown): k is string => typeof k === 'string');
    }
    if (typeof body.automationLocked === 'boolean') patch.automationLocked = body.automationLocked;
    if (body.loggedInSites && typeof body.loggedInSites === 'object') {
      const cleaned: Partial<Record<TaskSite, boolean>> = {};
      for (const [k, v] of Object.entries(body.loggedInSites)) {
        if (k in TASK_SITES && typeof v === 'boolean') cleaned[k as TaskSite] = v;
      }
      patch.loggedInSites = cleaned;
    }
    if (body.socialLogins && typeof body.socialLogins === 'object') {
      const cleaned: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(body.socialLogins)) {
        if (typeof v === 'boolean') cleaned[k] = v;
      }
      patch.socialLogins = cleaned;
    }
    if (Array.isArray(body.tabs)) patch.tabs = body.tabs;
    if (Array.isArray(body.bookmarks)) patch.bookmarks = body.bookmarks;
    if (Array.isArray(body.history)) patch.history = body.history;
    if (typeof body.navigateUrl === 'string') patch.navigateUrl = body.navigateUrl;
    if (typeof body.navigateTabId === 'string') patch.navigateTabId = body.navigateTabId;

    const updated = manager.updateProfileConfig(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Browser slot not found' });
      return;
    }
    if (patch.navigateUrl && realChrome.isRunning(id)) {
      void realChrome.navigateProfile(id, patch.navigateUrl);
    }
    if ((typeof patch.pageZoom === 'number' || typeof patch.desktopSite === 'boolean') && realChrome.isRunning(id)) {
      void realChrome.setZoom(id, updated.config);
    }
    res.json({ slot: updated, summary: manager.getDashboardSummary() });
  });

  app.post('/api/browsers/:id/proxy/test', async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const body = req.body ?? {};
    const protocol =
      body.protocol === 'http' || body.protocol === 'https' || body.protocol === 'socks5'
        ? body.protocol
        : 'socks5';
    const host = typeof body.host === 'string' ? body.host.trim() : '';
    const port = typeof body.port === 'string' || typeof body.port === 'number' ? String(body.port).trim() : '';
    if (!host || !port) {
      res.status(400).json({ error: 'Proxy host and port are required' });
      return;
    }
    const result = await manager.testAndConnectProxy(id, {
      protocol,
      host,
      port,
      username: typeof body.username === 'string' ? body.username : '',
      password: typeof body.password === 'string' ? body.password : '',
    });
    if (!result.ok || !result.slot) {
      const status = result.reason === 'Browser slot not found' ? 404 : 400;
      res.status(status).json({ error: result.reason || 'Proxy connection test failed' });
      return;
    }
    res.json({ slot: result.slot, summary: manager.getDashboardSummary() });
  });

  app.post('/api/browsers/:id/proxy/disconnect', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const slot = manager.disconnectProxy(id);
    if (!slot) {
      res.status(404).json({ error: 'Browser slot not found' });
      return;
    }
    res.json({ slot, summary: manager.getDashboardSummary() });
  });

  app.post('/api/browsers/:id/clear-cache', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const ok = manager.clearProfileCache(id);
    res.json({ ok });
  });

  // Per-profile Back / Forward / Home / Reload navigation
  app.post('/api/browsers/:id/nav', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const action = req.body?.action;
    if (action !== 'back' && action !== 'forward' && action !== 'home' && action !== 'reload') {
      res.status(400).json({ error: 'Invalid navigation action' });
      return;
    }
    const slot = manager.navigateHistory(id, action);
    if (!slot) {
      res.status(404).json({ error: 'Browser slot not found' });
      return;
    }
    res.json({ slot, summary: manager.getDashboardSummary() });
  });

  // Per-profile Tab 2 ephemeral popup / worker tab routing
  app.post('/api/browsers/:id/worker-tab', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const action = req.body?.action;
    if (action === 'close') {
      const slot = manager.closeWorkerPopup(id);
      res.json({ slot, summary: manager.getDashboardSummary() });
      return;
    }
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!/^https?:\/\//i.test(url)) {
      res.status(400).json({ error: 'Valid http/https URL required for Tab 2' });
      return;
    }
    const source =
      req.body?.source === 'window.open' || req.body?.source === 'popup'
        ? req.body.source
        : 'target_blank';
    const slot = manager.openWorkerPopup(id, url, source);
    if (!slot) {
      res.status(404).json({ error: 'Browser slot not found' });
      return;
    }
    res.json({ slot, summary: manager.getDashboardSummary() });
  });

  // Native Electron PR Social Surfing Engine telemetry bridge
  app.post('/api/browsers/:id/surfing-event', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const ok = manager.handleExternalSurfingEvent(
      id,
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {}
    );
    if (!ok) {
      res.status(404).json({ error: 'Browser slot not found' });
      return;
    }
    res.json({ ok: true });
  });

  // SSRF-hardened Per-Profile Isolated Live Browsing Proxy (GET & POST forms, isolated per persist:browser-XX)
  const handleIsolatedBrowse = async (
    req: express.Request,
    res: express.Response
  ) => {
    const browserId = typeof req.query.browserId === 'string' ? req.query.browserId : '';
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!isValidBrowserId(browserId) || !rawUrl) {
      res.status(400).type('text/html').send(renderProxyErrorHtml(rawUrl || 'N/A', 'Missing browserId or url'));
      return;
    }

    const slot = manager.getSlot(browserId);
    if (!slot) {
      res.status(404).type('text/html').send(renderProxyErrorHtml(rawUrl, 'Profile partition not found'));
      return;
    }

    try {
      const settings = manager.getSettings();
      const method = (req.method || 'GET').toUpperCase();
      const incomingCt = req.get('content-type') || undefined;
      let reqBody: string | Buffer | undefined;
      if (method !== 'GET' && method !== 'HEAD') {
        if (Buffer.isBuffer(req.body)) {
          reqBody = req.body;
        } else if (typeof req.body === 'string') {
          reqBody = req.body;
        } else if (req.body && typeof req.body === 'object') {
          if (incomingCt && incomingCt.toLowerCase().includes('application/json')) {
            reqBody = JSON.stringify(req.body);
          } else {
            const params = new URLSearchParams();
            for (const [k, v] of Object.entries(req.body as Record<string, unknown>)) {
              if (typeof v === 'string') params.append(k, v);
              else if (Array.isArray(v)) {
                for (const item of v) {
                  if (typeof item === 'string') params.append(k, item);
                }
              }
            }
            reqBody = params.toString();
          }
        }
      }

      const forwardHeaderNames = [
        'x-csrftoken',
        'x-ig-app-id',
        'x-ig-www-claim',
        'x-instagram-ajax',
        'x-fb-lsd',
        'x-fb-friendly-name',
        'x-asbd-id',
        'x-requested-with',
        'x-youtube-client-name',
        'x-youtube-client-version',
        'x-goog-authuser',
        'x-goog-visitor-id',
        'x-goog-api-key',
        'authorization',
      ];
      const extraHeaders: Record<string, string> = {};
      for (const hName of forwardHeaderNames) {
        const val = req.get(hName);
        if (val) extraHeaders[hName] = val;
      }

      const result = await manager.browseProxy.fetchPage(slot.config, settings, rawUrl, {
        method,
        body: reqBody,
        contentType: incomingCt,
        accept: req.get('accept') || undefined,
        extraHeaders,
      });
      manager.recordBrowseHit(browserId, {
        blockedAd: result.blockedAd,
        challengeBypass: result.challengeBypass,
        cookieCount: manager.browseProxy.getCookieCount(slot.config.partition),
      });

      const isHtmlResp = result.contentType.toLowerCase().includes('text/html');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader(
        'Cache-Control',
        result.isStaticAsset ? 'private, max-age=300' : 'no-store'
      );
      res.status(result.status === 204 ? 204 : isHtmlResp && result.status >= 400 ? 200 : result.status);
      res.type(result.contentType);
      res.send(result.body);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach website';
      const isPolicyBlock = /blocked|private|loopback|only http|credentials|not allowed/i.test(msg);
      res
        .status(isPolicyBlock ? 403 : 502)
        .type('text/html')
        .send(renderProxyErrorHtml(rawUrl, msg, browserId));
    }
  };

  app.all(
    '/api/browse',
    express.urlencoded({ extended: false, limit: '1mb' }),
    express.raw({ type: ['multipart/form-data', 'text/*', 'application/octet-stream'], limit: '2mb' }),
    (req, res) => {
      void handleIsolatedBrowse(req, res);
    }
  );

  app.post('/api/browse-cookie', (req, res) => {
    const browserId = typeof req.query.browserId === 'string' ? req.query.browserId : '';
    if (!isValidBrowserId(browserId)) {
      res.status(400).json({ ok: false });
      return;
    }
    const slot = manager.getSlot(browserId);
    if (!slot) {
      res.status(404).json({ ok: false });
      return;
    }
    const pageUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const cookie = typeof req.body?.cookie === 'string' ? req.body.cookie : '';
    if (pageUrl && cookie) {
      manager.browseProxy.setClientCookie(slot.config.partition, pageUrl, cookie);
    }
    res.json({ ok: true });
  });

  app.post('/api/browsers/:id/start', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const result = manager.startBrowser(id);
    if (result.ok && result.slot) {
      realChrome.setAutomationRunning(result.slot.config, true);
    }
    res.status(result.ok ? 200 : 409).json({
      ...result,
      summary: manager.getDashboardSummary(),
    });
  });

  app.post('/api/browsers/:id/stop', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const result = manager.stopBrowser(id);
    if (result.slot) {
      realChrome.setAutomationRunning(result.slot.config, false);
    }
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });

  app.post('/api/browsers/:id/restart', (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const result = manager.restartBrowser(id);
    if (result.ok && result.slot) {
      realChrome.setAutomationRunning(result.slot.config, true);
      void realChrome.reloadProfile(id);
    }
    res.status(result.ok ? 200 : 409).json({
      ...result,
      summary: manager.getDashboardSummary(),
    });
  });

  // Real Native Google Chrome Multi-Profile Launcher & CDP Controller (720x1600 Mobile Windows)
  app.get('/api/chrome/status', (_req, res) => {
    res.json({ realChrome: realChrome.refreshDetection() });
  });

  app.post('/api/chrome/:id/launch', async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const slot = manager.getSlot(id);
    if (!slot) {
      res.status(404).json({ error: 'Browser profile not found' });
      return;
    }
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : undefined;
    const result = await realChrome.launchProfile(slot.config, url);
    if (result.ok && slot.runtime.running && !slot.config.automationLocked) {
      realChrome.setAutomationRunning(slot.config, true);
    }
    res.status(result.ok ? 200 : 409).json({
      ...result,
      realChrome: realChrome.getStatus(),
    });
  });

  app.post('/api/chrome/:id/close', async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const ok = await realChrome.closeProfile(id);
    res.json({ ok, realChrome: realChrome.getStatus() });
  });

  app.post('/api/chrome/:id/navigate', async (req, res) => {
    const id = req.params.id;
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!isValidBrowserId(id) || !url) {
      res.status(400).json({ error: 'Invalid browser ID or URL' });
      return;
    }
    const ok = await realChrome.navigateProfile(id, url);
    res.json({ ok, realChrome: realChrome.getStatus() });
  });

  app.post('/api/chrome/:id/focus', async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const ok = await realChrome.bringToFront(id);
    res.json({ ok });
  });

  app.get('/api/chrome/:id/cookies', async (req, res) => {
    const id = req.params.id;
    if (!isValidBrowserId(id)) {
      res.status(400).json({ error: 'Invalid browser slot identifier' });
      return;
    }
    const cookies = await realChrome.getCookies(id);
    res.json({ ok: true, cookies });
  });

  app.post('/api/chrome/launch-all', async (req, res) => {
    const rawIds = Array.isArray(req.body?.browserIds) ? req.body.browserIds : undefined;
    const validIds = rawIds
      ? new Set(rawIds.filter((id: unknown): id is string => typeof id === 'string' && isValidBrowserId(id)))
      : null;
    const targets = manager
      .getAllSlots()
      .filter((s) => s.config.windowActive && (!validIds || validIds.has(s.config.browserId)));
    let launchedCount = 0;
    let lastError: string | undefined;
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
      realChrome: realChrome.getStatus(),
    });
  });

  app.post('/api/chrome/tile', async (_req, res) => {
    const tiledCount = await realChrome.tileAllWindows();
    res.json({ ok: true, tiledCount, realChrome: realChrome.getStatus() });
  });

  app.post('/api/chrome/close-all', async (_req, res) => {
    const closedCount = await realChrome.closeAll();
    res.json({ ok: true, closedCount, realChrome: realChrome.getStatus() });
  });

  app.post('/api/browsers/:id/simulate', (req, res) => {
    const id = req.params.id;
    const eventType = String(req.body?.eventType ?? '');
    if (!isValidBrowserId(id) || !VALID_SIM_EVENTS.has(eventType)) {
      res.status(400).json({ error: 'Invalid browser ID or simulation event type' });
      return;
    }
    const ok = manager.simulateBrowserEvent(
      id,
      eventType as 'STALL' | 'CRASH' | 'DISCONNECT' | 'COOLDOWN' | 'NO_TASK' | 'TIMER_PAUSED' | 'SHAPE_CAPTCHA'
    );
    res.json({ ok });
  });

  // Global Fleet Controls
  app.post('/api/fleet/start-all-windows', (_req, res) => {
    const result = manager.startAllWindows();
    res.json({ ...result, slots: manager.getAllSlots(), summary: manager.getDashboardSummary() });
  });

  app.post('/api/fleet/restore-defaults', (_req, res) => {
    const result = manager.restoreDefaultProfiles();
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });

  app.post('/api/fleet/start-all', (req, res) => {
    const rawIds = Array.isArray(req.body?.browserIds) ? req.body.browserIds : undefined;
    const validIds = rawIds
      ? rawIds.filter((id: unknown): id is string => typeof id === 'string' && isValidBrowserId(id))
      : undefined;
    const result = manager.startAllUnlocked(validIds);
    for (const s of manager.getAllSlots()) {
      if (s.runtime.running && !s.config.automationLocked) {
        realChrome.setAutomationRunning(s.config, true);
      }
    }
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });

  app.post('/api/fleet/stop-all', (_req, res) => {
    const result = manager.stopAll();
    for (const s of manager.getAllSlots()) {
      realChrome.setAutomationRunning(s.config, false);
    }
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });

  app.post('/api/fleet/restart-all', (_req, res) => {
    const result = manager.restartAllRunning();
    res.json({ ...result, summary: manager.getDashboardSummary() });
  });

  app.post('/api/fleet/reset-session', (_req, res) => {
    manager.resetSessionStats();
    res.json({ ok: true, summary: manager.getDashboardSummary() });
  });

  app.get('/api/settings', (_req, res) => {
    res.json({ settings: manager.getSettings() });
  });

  app.patch('/api/settings', (req, res) => {
    const body = req.body ?? {};
    const settings = manager.saveSettings({
      speedMode: body.speedMode,
      humanMode: body.humanMode,
      followLimitsEnabled: body.followLimitsEnabled,
      hourlyLimit: typeof body.hourlyLimit === 'number' ? body.hourlyLimit : undefined,
      dailyLimit: typeof body.dailyLimit === 'number' ? body.dailyLimit : undefined,
      igHourlyLimit: typeof body.igHourlyLimit === 'number' ? body.igHourlyLimit : undefined,
      igDailyLimit: typeof body.igDailyLimit === 'number' ? body.igDailyLimit : undefined,
      ttHourlyLimit: typeof body.ttHourlyLimit === 'number' ? body.ttHourlyLimit : undefined,
      ttDailyLimit: typeof body.ttDailyLimit === 'number' ? body.ttDailyLimit : undefined,
      noTaskWaitEnabled: body.noTaskWaitEnabled,
      adBlockerEnabled: body.adBlockerEnabled,
      liteModeEnabled: body.liteModeEnabled,
      showSystemHud: body.showSystemHud,
      backgroundKeepAlive: body.backgroundKeepAlive,
      defaultSearchEngine: body.defaultSearchEngine,
    });
    res.json({ settings });
  });

  app.get('/api/dashboard', (_req, res) => {
    res.json({ summary: manager.getDashboardSummary() });
  });

  app.get('/api/logs', (req, res) => {
    const limit = Number(req.query.limit ?? 200);
    const browserId = typeof req.query.browserId === 'string' ? req.query.browserId : undefined;
    const category = typeof req.query.category === 'string' ? req.query.category : undefined;
    res.json({ logs: manager.getLogs(Number.isFinite(limit) ? limit : 200, browserId, category) });
  });

  app.delete('/api/logs', (_req, res) => {
    manager.clearLogs();
    res.json({ ok: true });
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const onRuntime = (payload: unknown) => send('runtime', payload);
    const onProfile = (payload: unknown) => {
      send('profile', payload);
      send('summary', manager.getDashboardSummary());
    };
    const onSlotsSync = (slots: unknown) => {
      send('slots_sync', slots);
      send('summary', manager.getDashboardSummary());
    };
    const onLog = (payload: unknown) => send('log', payload);
    const onSettings = (payload: unknown) => send('settings', payload);
    const onLogsCleared = () => send('logs_cleared', {});
    const onRealChrome = (payload: unknown) => send('real_chrome', payload);

    manager.on('runtime', onRuntime);
    manager.on('profile', onProfile);
    manager.on('slots_sync', onSlotsSync);
    manager.on('log', onLog);
    manager.on('settings', onSettings);
    manager.on('logs_cleared', onLogsCleared);
    realChrome.on('status', onRealChrome);

    const ping = setInterval(() => {
      send('summary', manager.getDashboardSummary());
      send('system_stats', manager.getSystemStats());
    }, 2500);

    req.on('close', () => {
      clearInterval(ping);
      manager.off('runtime', onRuntime);
      manager.off('profile', onProfile);
      manager.off('slots_sync', onSlotsSync);
      manager.off('log', onLog);
      manager.off('settings', onSettings);
      manager.off('logs_cleared', onLogsCleared);
      realChrome.off('status', onRealChrome);
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = process.env.APP_DIST_DIR
    ? path.resolve(process.env.APP_DIST_DIR)
    : path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const listenHost = process.env.ELECTRON_DESKTOP === '1' ? '127.0.0.1' : '0.0.0.0';
  const httpServer = await new Promise<import('node:http').Server>((resolve, reject) => {
    const srv = app.listen(activePort, listenHost, () => {
      console.log(`24moneybd - Multi Mobile Browser Pro server listening on http://${listenHost}:${activePort}`);
      resolve(srv);
    });
    srv.once('error', reject);
  });

  const closeServer = async () => {
    try {
      await realChrome.closeAll();
    } catch {}
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  };

  if (process.env.ELECTRON_IN_PROCESS !== '1') {
    const gracefulShutdown = () => {
      void closeServer().finally(() => process.exit(0));
    };
    process.once('SIGINT', gracefulShutdown);
    process.once('SIGTERM', gracefulShutdown);
  }

  return { app, server: httpServer, port: activePort, close: closeServer };
}

if (process.env.ELECTRON_IN_PROCESS !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
