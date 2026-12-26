/**
 * Windows 11 Desktop Entrypoint for 24moneybd - Multi Mobile Browser Pro.
 *
 * Launches the local Express + SQLite WAL automation engine on port 3000 and opens a
 * native Chromium Electron shell where every profile slot (`persist:browser-01`..`persist:browser-XX`)
 * binds its own isolated Chromium session partition, proxy, native Sec-CH-UA metadata,
 * `backgroundThrottling: false`, and in-profile Tab 1 / Tab 2 cooperative surfing engine.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function bootstrapDesktopApp() {
  // Dynamically import electron so this file stays cleanly decoupled from web-only builds
  // @ts-ignore - electron is installed on Windows 11 desktop build hosts
  const electron = await import('electron');
  const { app, BrowserWindow, ipcMain, session } = electron;

  // Allow muted video autoplay and disable background timer throttling globally for active automation
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');

  await app.whenReady();

  const mainWin = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#070A11',
    title: '24moneybd - Multi Mobile Browser Pro',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webviewTag: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Expose per-partition proxy & cache IPC helpers to the renderer UI
  ipcMain.handle(
    'partition:set-proxy',
    async (
      _ev: unknown,
      payload: { partition: string; proxyRules: string }
    ) => {
      const ses = session.fromPartition(payload.partition);
      await ses.setProxy({ proxyRules: payload.proxyRules, proxyBypassRules: '<local>' });
      return { ok: true };
    }
  );

  ipcMain.handle('partition:clear-cache', async (_ev: unknown, partition: string) => {
    const ses = session.fromPartition(partition);
    await ses.clearCache(); // Preserves login cookies & IndexedDB
    return { ok: true };
  });

  const targetUrl = process.env.APP_URL || 'http://127.0.0.1:3000';
  await mainWin.loadURL(targetUrl);

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

bootstrapDesktopApp().catch((err) => {
  console.error('Desktop startup failed:', err);
  process.exit(1);
});
