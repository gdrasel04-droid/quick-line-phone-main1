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
const DEFAULT_GITHUB_OWNER = 'gdrasel04-droid';
const DEFAULT_GITHUB_REPO = 'quick-line-phone-main1';
const DEFAULT_LIVE_WEB_URL = 'https://quick-line-phone-main1.pages.dev/';

let updateStatusState = {
  checking: false,
  available: false,
  downloaded: false,
  upToDate: false,
  version: app.getVersion(),
  latestVersion: '',
  progressPercent: 0,
  error: '',
};

const CONFIG_PATH = path.join(__dirname, 'desktop-release.config.json');

function readReleaseConfig() {
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    return {
      version: parsed.version || app.getVersion(),
      productName: parsed.productName || 'QUICK BILL',
      githubOwner: String(parsed.githubOwner || DEFAULT_GITHUB_OWNER).trim(),
      githubRepo: String(parsed.githubRepo || DEFAULT_GITHUB_REPO).trim(),
      liveWebUrl: String(parsed.liveWebUrl || DEFAULT_LIVE_WEB_URL).trim(),
      loadLiveWebWhenOnline: parsed.loadLiveWebWhenOnline ?? true,
    };
  } catch {
    return {
      version: app.getVersion(),
      productName: 'QUICK BILL',
      githubOwner: DEFAULT_GITHUB_OWNER,
      githubRepo: DEFAULT_GITHUB_REPO,
      liveWebUrl: DEFAULT_LIVE_WEB_URL,
      loadLiveWebWhenOnline: true,
    };
  }
}

function resolveRuntimeUpdateConfig() {
  const cfg = readReleaseConfig();
  const prefs = readUserPrefs();
  const owner = String(prefs.githubOwner || cfg.githubOwner || DEFAULT_GITHUB_OWNER).trim();
  const repo = String(prefs.githubRepo || cfg.githubRepo || DEFAULT_GITHUB_REPO).trim();
  const liveWebUrl = String(prefs.liveWebUrl || cfg.liveWebUrl || DEFAULT_LIVE_WEB_URL).trim();
  return { cfg, prefs, owner, repo, liveWebUrl };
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

async function printHtmlSilently({ htmlContent, deviceName, pageSizeMicrons, color, dpi }) {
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
        margins: { marginType: 'custom', top: 0, bottom: 0, left: 0, right: 0 },
        scaleFactor: 100,
        ...(dpi ? { dpi } : {}),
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

async function printCurrentWindowSilently({ deviceName, pageSizeMicrons, color, dpi }) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { success: false, error: 'Main window is not active.' };
  }
  return await new Promise((resolve) => {
    const printOpts = {
      silent: true,
      printBackground: true,
      color: Boolean(color),
      margins: { marginType: 'custom', top: 0, bottom: 0, left: 0, right: 0 },
      scaleFactor: 100,
      ...(dpi ? { dpi } : {}),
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

function formatFriendlyUpdaterError(err) {
  const raw = String(err?.message || err || '').trim();
  const lower = raw.toLowerCase();

  if (
    lower.includes('404') ||
    lower.includes('releases.atom') ||
    lower.includes('latest.yml') ||
    lower.includes('no published versions') ||
    lower.includes('cannot find latest') ||
    lower.includes('unable to find latest')
  ) {
    return 'No desktop release is published on GitHub Releases yet. Build with BUILD-PORTABLE-EXE.bat and publish Setup .exe + latest.yml on GitHub Releases first.';
  }

  if (
    lower.includes('enotfound') ||
    lower.includes('etimedout') ||
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('err_network')
  ) {
    return 'Unable to reach GitHub Releases right now. Please check your internet connection and try again.';
  }

  if (lower.includes('401') || lower.includes('403') || lower.includes('unauthorized')) {
    return 'GitHub Releases returned an access error. Make sure the repository is public.';
  }

  const firstLine = raw.split(/\r?\n/)[0].replace(/<[^>]*>/g, '').trim();
  if (!firstLine || firstLine.length > 160 || firstLine.includes('<!DOCTYPE') || firstLine.includes('<?xml')) {
    return 'Unable to check for desktop updates right now.';
  }
  return firstLine;
}

function applyAutoUpdaterFeed() {
  const { owner, repo } = resolveRuntimeUpdateConfig();
  if (owner && repo && owner !== 'YOUR_GITHUB_USERNAME' && repo !== 'YOUR_GITHUB_REPO') {
    try {
      autoUpdater.setFeedURL({
        provider: 'github',
        owner,
        repo,
      });
    } catch {}
  }
}

function setupAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  applyAutoUpdaterFeed();

  autoUpdater.on('checking-for-update', () => {
    sendUpdateEvent({ checking: true, available: false, upToDate: false, error: '' });
  });
  autoUpdater.on('update-available', (info) => {
    sendUpdateEvent({
      checking: false,
      available: true,
      upToDate: false,
      error: '',
      latestVersion: info?.version || '',
    });
  });
  autoUpdater.on('update-not-available', (info) => {
    sendUpdateEvent({
      checking: false,
      available: false,
      upToDate: true,
      error: '',
      latestVersion: info?.version || app.getVersion(),
    });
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
      upToDate: false,
      error: '',
      latestVersion: info?.version || '',
      progressPercent: 100,
    });
  });
  autoUpdater.on('error', (err) => {
    sendUpdateEvent({
      checking: false,
      upToDate: false,
      error: formatFriendlyUpdaterError(err),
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

  const { cfg, prefs, liveWebUrl } = resolveRuntimeUpdateConfig();
  const liveUrl = liveWebUrl;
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
      const { cfg, prefs, owner, repo, liveWebUrl } = resolveRuntimeUpdateConfig();
      return {
        isDesktop: true,
        version: app.getVersion(),
        productName: cfg.productName || 'QUICK BILL',
        localServerUrl,
        githubOwner: owner,
        githubRepo: repo,
        liveWebUrl,
        loadLiveWebWhenOnline: prefs.loadLiveWebWhenOnline ?? cfg.loadLiveWebWhenOnline ?? true,
        updateStatus: updateStatusState,
      };
    });

    ipcMain.handle('desktop:set-prefs', (_event, prefs) => {
      const updated = writeUserPrefs(prefs || {});
      applyAutoUpdaterFeed();
      return { ok: true, prefs: updated };
    });

    ipcMain.handle('desktop:check-updates', async () => {
      try {
        applyAutoUpdaterFeed();
        await autoUpdater.checkForUpdates();
        return { ok: true, status: updateStatusState };
      } catch (err) {
        const friendly = formatFriendlyUpdaterError(err);
        sendUpdateEvent({ checking: false, upToDate: false, error: friendly });
        return { ok: false, error: friendly, status: updateStatusState };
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
      const widthMm = Number(payload.paperWidthMm) || 80;
      const heightMm = Math.max(297, Number(payload.paperHeightMm) || 297);
      const pageSizeMicrons = payload.pageSize || {
        width: Math.round(widthMm * 1000),
        height: Math.round(heightMm * 1000),
      };
      const dpi = payload.dpi || { horizontal: 203, vertical: 203 };
      if (payload.htmlContent) {
        return await printHtmlSilently({
          htmlContent: payload.htmlContent,
          deviceName,
          pageSizeMicrons,
          color: false,
          dpi,
        });
      }
      return await printCurrentWindowSilently({
        deviceName,
        pageSizeMicrons,
        color: false,
        dpi,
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
