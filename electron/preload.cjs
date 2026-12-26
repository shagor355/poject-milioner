/**
 * Secure Electron Preload Bridge for 24moneybd - Multi Mobile Browser Pro.
 * Runs with `contextIsolation: true` and `nodeIntegration: false`.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const webviewPreloadUrl = pathToFileURL(path.join(__dirname, 'webview-preload.cjs')).toString();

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
});
