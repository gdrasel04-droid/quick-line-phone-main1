const { app, BrowserWindow, ipcMain, safeStorage, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const { autoUpdater } = require('electron-updater');
const { DesktopWhatsAppBridge } = require('./whatsappBridge.cjs');
const { DesktopEmailBridge } = require('./emailBridge.cjs');

let mainWindow = null;
let localServer = null;
let localServerUrl = '';
let whatsappBridge = null;
let emailBridge = null;
let updateStatusState = {
  checking: false,
  available: false,
  downloaded: false,
  version: app.getVersion(),
  latestVersion: '',
  progressPercent: 0,
  error: '',
};

const CONFIG_PATH = path.join(__dirname, 'desktop-release.config.json');

function readReleaseConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch {
    return {
      version: app.getVersion(),
      productName: 'QUICK BILL',
      githubOwner: '',
      githubRepo: '',
      liveWebUrl: '',
      loadLiveWebWhenOnline: true,
    };
  }
}

function getPrefsPath() {
  return path.join(app.getPath('userData'), 'desktop-prefs.json');
}

function readUserPrefs() {
  try {
    return JSON.parse(fs.readFileSync(getPrefsPath(), 'utf8'));
  } catch {
    return {};
  }
}

function writeUserPrefs(next) {
  const merged = { ...readUserPrefs(), ...next };
  fs.writeFileSync(getPrefsPath(), JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

function findBestAppDistDir() {
  const candidates = [
    path.join(__dirname, 'app-dist'),
    path.resolve(__dirname, '..', 'dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return candidates[0];
}

async function startLocalStaticServer() {
  const expressApp = express();
  const appDistDir = findBestAppDistDir();

  expressApp.use(express.json({ limit: '35mb' }));
  expressApp.get('/api/desktop/health', (_req, res) => {
    res.json({ ok: true, desktop: true, version: app.getVersion() });
  });

  if (fs.existsSync(appDistDir)) {
    expressApp.use(express.static(appDistDir));
    expressApp.get('*', (_req, res) => {
      res.sendFile(path.join(appDistDir, 'index.html'));
    });
  } else {
    expressApp.get('*', (_req, res) => {
      res.status(500).send('QUICK BILL application bundle (app-dist) not found. Run BUILD-PORTABLE-EXE.bat first.');
    });
  }

  return await new Promise((resolve, reject) => {
    const server = http.createServer(expressApp);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 47891;
      localServer = server;
      localServerUrl = `http://127.0.0.1:${port}`;
      resolve(localServerUrl);
    });
    server.on('error', reject);
  });
}

async function resolveTargetPrinterName(requestedName, category) {
  if (!mainWindow || mainWindow.isDestroyed()) return String(requestedName || '').trim();
  try {
    const printers = await mainWindow.webContents.getPrintersAsync();
    const reqClean = String(requestedName || '').trim();
    if (!reqClean) return '';

    const exact = printers.find((p) => p.name.toLowerCase() === reqClean.toLowerCase());
    if (exact) return exact.name;

    const reqTokens = reqClean
      .toLowerCase()
      .split(/[\s/\-_()]+/)
      .filter((t) => t.length >= 3);
    const partial = printers.find((p) => {
      const n = p.name.toLowerCase();
      return reqTokens.some((tok) => n.includes(tok));
    });
    if (partial) return partial.name;

    // Never mix barcode & thermal categories if falling back to keyword match
    if (category === 'barcode') {
      const barcodeFallback = printers.find((p) => /zebra|zdesigner|zpl|barcode|label|tsc|godex|xp-365/i.test(p.name));
      if (barcodeFallback) return barcodeFallback.name;
    } else if (category === 'thermal') {
      const thermalFallback = printers.find((p) => /gainscha|ga-e200|tm-t|80mm|pos-80|receipt|xprinter|xp-80|bixolon|rongta|star/i.test(p.name));
      if (thermalFallback) return thermalFallback.name;
    }
    return reqClean;
  } catch {
    return String(requestedName || '').trim();
  }
}

async function printHtmlSilently({ htmlContent, deviceName, pageSizeMicrons, color }) {
  const printWin = new BrowserWindow({
    show: false,
    width: 800,
    height: 1100,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(htmlContent)}`);
    await new Promise((r) => setTimeout(r, 250));

    return await new Promise((resolve) => {
      const printOpts = {
        silent: true,
        printBackground: true,
        color: Boolean(color),
        margins: { marginType: 'none' },
        ...(deviceName ? { deviceName } : {}),
        ...(pageSizeMicrons ? { pageSize: pageSizeMicrons } : {}),
      };
      printWin.webContents.print(printOpts, (success, failureReason) => {
        try {
          if (!printWin.isDestroyed()) printWin.close();
        } catch {}
        resolve({
          success: Boolean(success),
          error: success ? '' : String(failureReason || 'Print job failed'),
          printerName: deviceName || 'OS Default',
        });
      });
    });
  } catch (err) {
    try {
      if (!printWin.isDestroyed()) printWin.close();
    } catch {}
    return { success: false, error: err?.message || 'Hidden print window error' };
  }
}

async function printCurrentWindowSilently({ deviceName, pageSizeMicrons, color }) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { success: false, error: 'Main window is not active.' };
  }
  return await new Promise((resolve) => {
    const printOpts = {
      silent: true,
      printBackground: true,
      color: Boolean(color),
      margins: { marginType: 'none' },
      ...(deviceName ? { deviceName } : {}),
      ...(pageSizeMicrons ? { pageSize: pageSizeMicrons } : {}),
    };
    mainWindow.webContents.print(printOpts, (success, failureReason) => {
      resolve({
        success: Boolean(success),
        error: success ? '' : String(failureReason || 'Print job failed'),
        printerName: deviceName || 'OS Default',
      });
    });
  });
}

function sendUpdateEvent(patch) {
  updateStatusState = { ...updateStatusState, ...patch };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:update-event', updateStatusState);
  }
}

function setupAutoUpdater() {
  const cfg = readReleaseConfig();
  const prefs = readUserPrefs();
  const owner = (prefs.githubOwner || cfg.githubOwner || '').trim();
  const repo = (prefs.githubRepo || cfg.githubRepo || '').trim();

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  if (owner && repo && owner !== 'YOUR_GITHUB_USERNAME' && repo !== 'YOUR_GITHUB_REPO') {
    try {
      autoUpdater.setFeedURL({
        provider: 'github',
        owner,
        repo,
      });
    } catch {}
  }

  autoUpdater.on('checking-for-update', () => {
    sendUpdateEvent({ checking: true, error: '' });
  });
  autoUpdater.on('update-available', (info) => {
    sendUpdateEvent({
      checking: false,
      available: true,
      latestVersion: info?.version || '',
    });
  });
  autoUpdater.on('update-not-available', () => {
    sendUpdateEvent({ checking: false, available: false });
  });
  autoUpdater.on('download-progress', (p) => {
    sendUpdateEvent({
      progressPercent: Math.round(p?.percent || 0),
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateEvent({
      checking: false,
      available: true,
      downloaded: true,
      latestVersion: info?.version || '',
      progressPercent: 100,
    });
  });
  autoUpdater.on('error', (err) => {
    sendUpdateEvent({
      checking: false,
      error: err?.message || 'Update check error',
    });
  });
}

async function createMainWindow() {
  const iconPath = path.join(__dirname, 'assets', 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'QUICK BILL — POS & Inventory System',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('whatsapp://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const cfg = readReleaseConfig();
  const prefs = readUserPrefs();
  const liveUrl = String(prefs.liveWebUrl || cfg.liveWebUrl || '').trim();
  const shouldLoadLive =
    liveUrl.startsWith('https://') &&
    (prefs.loadLiveWebWhenOnline ?? cfg.loadLiveWebWhenOnline ?? true);

  let loadedLive = false;
  if (shouldLoadLive) {
    try {
      await mainWindow.loadURL(liveUrl);
      loadedLive = true;
    } catch {
      loadedLive = false;
    }
  }

  if (!loadedLive) {
    await mainWindow.loadURL(localServerUrl);
  }
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    await startLocalStaticServer();

    whatsappBridge = new DesktopWhatsAppBridge(app.getPath('userData'), (eventPayload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('whatsapp:event', eventPayload);
      }
    });
    void whatsappBridge.restoreSavedSessions();

    emailBridge = new DesktopEmailBridge(app.getPath('userData'), safeStorage);

    // Desktop Info & Auto-Updater IPC
    ipcMain.handle('desktop:get-info', () => {
      const cfg = readReleaseConfig();
      const prefs = readUserPrefs();
      return {
        isDesktop: true,
        version: app.getVersion(),
        productName: cfg.productName || 'QUICK BILL',
        localServerUrl,
        githubOwner: prefs.githubOwner || cfg.githubOwner || '',
        githubRepo: prefs.githubRepo || cfg.githubRepo || '',
        liveWebUrl: prefs.liveWebUrl || cfg.liveWebUrl || '',
        loadLiveWebWhenOnline: prefs.loadLiveWebWhenOnline ?? cfg.loadLiveWebWhenOnline ?? true,
        updateStatus: updateStatusState,
      };
    });

    ipcMain.handle('desktop:set-prefs', (_event, prefs) => {
      const updated = writeUserPrefs(prefs || {});
      return { ok: true, prefs: updated };
    });

    ipcMain.handle('desktop:check-updates', async () => {
      try {
        await autoUpdater.checkForUpdates();
        return { ok: true, status: updateStatusState };
      } catch (err) {
        return { ok: false, error: err?.message || 'Unable to check for updates.' };
      }
    });

    ipcMain.handle('desktop:install-update', () => {
      autoUpdater.quitAndInstall(false, true);
      return { ok: true };
    });

    // Dual Silent Printer IPC
    ipcMain.handle('printer:get-list', async () => {
      if (!mainWindow || mainWindow.isDestroyed()) return [];
      try {
        return await mainWindow.webContents.getPrintersAsync();
      } catch {
        return [];
      }
    });

    ipcMain.handle('printer:print-thermal', async (_event, payload = {}) => {
      const deviceName = await resolveTargetPrinterName(
        payload.deviceName || payload.printerName,
        'thermal'
      );
      const pageSizeMicrons = payload.pageSize || {
        width: (Number(payload.paperWidthMm) || 80) * 1000,
        height: 297000,
      };
      if (payload.htmlContent) {
        return await printHtmlSilently({
          htmlContent: payload.htmlContent,
          deviceName,
          pageSizeMicrons,
          color: false,
        });
      }
      return await printCurrentWindowSilently({
        deviceName,
        pageSizeMicrons,
        color: false,
      });
    });

    ipcMain.handle('printer:print-barcode', async (_event, payload = {}) => {
      const deviceName = await resolveTargetPrinterName(
        payload.deviceName || payload.printerName,
        'barcode'
      );
      const wMm = Number(payload.labelWidthMm) || 50;
      const hMm = Number(payload.labelHeightMm) || 25;
      const pageSizeMicrons = payload.pageSize || {
        width: Math.round(wMm * 1000),
        height: Math.round(hMm * 1000),
      };
      if (payload.htmlContent) {
        return await printHtmlSilently({
          htmlContent: payload.htmlContent,
          deviceName,
          pageSizeMicrons,
          color: false,
        });
      }
      return await printCurrentWindowSilently({
        deviceName,
        pageSizeMicrons,
        color: false,
      });
    });

    // WhatsApp QR Bridge IPC
    ipcMain.handle('whatsapp:start-qr', async (_event, { shopId } = {}) => {
      return await whatsappBridge.startSession(shopId);
    });
    ipcMain.handle('whatsapp:get-status', (_event, { shopId } = {}) => {
      return whatsappBridge.getStatus(shopId);
    });
    ipcMain.handle('whatsapp:disconnect', async (_event, { shopId } = {}) => {
      return await whatsappBridge.disconnect(shopId);
    });
    ipcMain.handle('whatsapp:send-png', async (_event, payload) => {
      return await whatsappBridge.sendPng(payload || {});
    });

    // Email SMTP PDF Bridge IPC
    ipcMain.handle('email:get-config', (_event, { shopId } = {}) => {
      return emailBridge.getPublicConfig(shopId);
    });
    ipcMain.handle('email:save-config', (_event, payload) => {
      return emailBridge.saveConfig(payload || {});
    });
    ipcMain.handle('email:test-connection', async (_event, payload) => {
      return await emailBridge.testConnection(payload || {});
    });
    ipcMain.handle('email:send-pdf', async (_event, payload) => {
      return await emailBridge.sendPdf(payload || {});
    });

    await createMainWindow();
    setupAutoUpdater();
    setTimeout(() => {
      void autoUpdater.checkForUpdates().catch(() => {});
    }, 6000);
  });

  app.on('window-all-closed', () => {
    if (localServer) {
      try {
        localServer.close();
      } catch {}
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
