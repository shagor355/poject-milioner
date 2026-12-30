/**
 * Secure Electron Preload Bridge for 24moneybd - Multi Mobile Browser Pro.
 * Zero Node built-in imports so it runs reliably under any Electron sandbox mode.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const preloadArg = process.argv.find((arg) => arg.startsWith('--webview-preload='));
const webviewPreloadUrl = preloadArg ? preloadArg.slice('--webview-preload='.length) : '';

contextBridge.exposeInMainWorld('desktopBridge', {
  isElectron: true,
  webviewPreloadUrl,
  getInfo: () => ipcRenderer.invoke('desktop:info'),
  configurePartition: (payload) => ipcRenderer.invoke('partition:configure', payload),
  clearPartitionCache: (partition) => ipcRenderer.invoke('partition:clear-cache', partition),
  onWebviewPopup: (callback) => {
    const handler = (_event, data) => {
      if (data && typeof data.browserId === 'string' && typeof data.url === 'string') {
        callback(data);
      }
    };
    ipcRenderer.on('desktop:webview-popup', handler);
    return () => ipcRenderer.removeListener('desktop:webview-popup', handler);
  },
  registerWebview: (payload) => ipcRenderer.invoke('desktop:register-webview', payload),
  unregisterWebview: (payload) => ipcRenderer.invoke('desktop:unregister-webview', payload),
  syncSurfingAutomation: (payload) => ipcRenderer.invoke('desktop:sync-surfing', payload),
  findInPage: (payload) => ipcRenderer.invoke('desktop:find-in-page', payload),
  stopFindInPage: (browserId) => ipcRenderer.invoke('desktop:stop-find', browserId),
  openAuthWindow: (payload) => ipcRenderer.invoke('desktop:open-auth-window', payload),
  syncChromeCookies: (payload) => ipcRenderer.invoke('desktop:sync-chrome-cookies', payload),
  onAuthWindowDone: (callback) => {
    const handler = (_event, data) => {
      if (data && typeof data.browserId === 'string') {
        callback(data);
      }
    };
    ipcRenderer.on('desktop:auth-window-done', handler);
    return () => ipcRenderer.removeListener('desktop:auth-window-done', handler);
  },
  onChromeCookiesSynced: (callback) => {
    const handler = (_event, data) => {
      if (data && typeof data.browserId === 'string') {
        callback(data);
      }
    };
    ipcRenderer.on('desktop:chrome-cookies-synced', handler);
    return () => ipcRenderer.removeListener('desktop:chrome-cookies-synced', handler);
  },
});
