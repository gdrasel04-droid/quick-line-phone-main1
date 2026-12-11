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
let localEngineServer = null;
let localEngineUrl = '';
let whatsappBridge = null;
let emailBridge = null;
const DEFAULT_ENGINE_PORT = 3877;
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

  const forwardLiveApiPost = async (apiPath, req, res) => {
    const { liveWebUrl } = resolveRuntimeUpdateConfig();
    const base = String(liveWebUrl || DEFAULT_LIVE_WEB_URL).trim().replace(/\/+$/, '');
    if (!base.startsWith('http://') && !base.startsWith('https://')) {
      return res.status(503).json({
        ok: false,
        error: 'Live cloud AI endpoint is not configured for offline desktop fallback.',
      });
    }
    try {
      const upstream = await fetch(`${base}${apiPath}`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(req.body || {}),
        signal: AbortSignal.timeout(30000),
      });
      const text = await upstream.text();
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
      if (!parsed) {
        return res.status(502).json({
          ok: false,
          error: `Live server returned non-JSON response (HTTP ${upstream.status}). Deploy the latest Cloudflare web build and try again.`,
        });
      }
      return res.status(upstream.status).json(parsed);
    } catch (err) {
      return res.status(503).json({
        ok: false,
        error: 'Ask Quick Bill AI requires an active internet connection when running in desktop mode.',
        details: err?.message || '',
      });
    }
  };

  expressApp.post('/api/ask-quick-bill', (req, res) => {
    void forwardLiveApiPost('/api/ask-quick-bill', req, res);
  });

  expressApp.post('/api/quick-purchase/extract-bill', (req, res) => {
    void forwardLiveApiPost('/api/quick-purchase/extract-bill', req, res);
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

async function startLocalEngineServer() {
  const engineApp = express();
  engineApp.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });
  engineApp.use(express.json({ limit: '35mb' }));

  engineApp.get('/health', (_req, res) => {
    res.json({
      ok: true,
      desktop: true,
      engine: 'quickbill-electron',
      url: localEngineUrl || `http://127.0.0.1:${DEFAULT_ENGINE_PORT}`,
      version: app.getVersion(),
    });
  });

  engineApp.get('/whatsapp/status', (req, res) => {
    if (!whatsappBridge) return res.status(503).json({ error: 'WhatsApp bridge not initialized' });
    res.json(whatsappBridge.getStatus(req.query?.shopId));
  });

  engineApp.post('/whatsapp/start-qr', async (req, res) => {
    if (!whatsappBridge) return res.status(503).json({ error: 'WhatsApp bridge not initialized' });
    try {
      const status = await whatsappBridge.startSession(req.body?.shopId);
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to start WhatsApp QR session' });
    }
  });

  engineApp.post('/whatsapp/disconnect', async (req, res) => {
    if (!whatsappBridge) return res.status(503).json({ error: 'WhatsApp bridge not initialized' });
    try {
      const status = await whatsappBridge.disconnect(req.body?.shopId);
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to disconnect WhatsApp session' });
    }
  });

  engineApp.post('/whatsapp/send-png', async (req, res) => {
    if (!whatsappBridge) return res.status(503).json({ success: false, error: 'WhatsApp bridge not initialized' });
    try {
      const result = await whatsappBridge.sendPng(req.body || {});
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to send WhatsApp PNG' });
    }
  });

  engineApp.post('/whatsapp/send-pdf', async (req, res) => {
    if (!whatsappBridge) return res.status(503).json({ success: false, error: 'WhatsApp bridge not initialized' });
    try {
      const result = await whatsappBridge.sendDocument(req.body || {});
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to send WhatsApp PDF' });
    }
  });

  engineApp.get('/email/config', (req, res) => {
    if (!emailBridge) return res.status(503).json({ error: 'Email bridge not initialized' });
    res.json(emailBridge.getPublicConfig(req.query?.shopId));
  });

  engineApp.post('/email/save-config', (req, res) => {
    if (!emailBridge) return res.status(503).json({ error: 'Email bridge not initialized' });
    try {
      res.json(emailBridge.saveConfig(req.body || {}));
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to save SMTP config' });
    }
  });

  engineApp.post('/email/test', async (req, res) => {
    if (!emailBridge) return res.status(503).json({ success: false, error: 'Email bridge not initialized' });
    try {
      res.json(await emailBridge.testConnection(req.body || {}));
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to test SMTP connection' });
    }
  });

  engineApp.post('/email/send-pdf', async (req, res) => {
    if (!emailBridge) return res.status(503).json({ success: false, error: 'Email bridge not initialized' });
    try {
      res.json(await emailBridge.sendPdf(req.body || {}));
    } catch (err) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to send email PDF' });
    }
  });

  return await new Promise((resolve) => {
    const server = http.createServer(engineApp);
    server.on('error', () => {
      // Do not crash desktop startup if port 3877 is unavailable
      resolve('');
    });
    server.listen(DEFAULT_ENGINE_PORT, '127.0.0.1', () => {
      localEngineServer = server;
      localEngineUrl = `http://127.0.0.1:${DEFAULT_ENGINE_PORT}`;
      resolve(localEngineUrl);
    });
  });
}

const VIRTUAL_PRINTER_RE =
  /microsoft print to pdf|xps document writer|onenote|send to onenote|fax|anydesk|adobe pdf|foxit|bullzip|cutepdf|dopdf|pdfcreator|snagit|save as pdf/i;
const BARCODE_PRINTER_RE =
  /zebra|zdesigner|zpl|barcode|sticker|label|tsc|te\d|ttp-?\d|godex|ez\d|g500|honeywell|pc42|xp-?36[05]|xp-?370|xp-?235|xp-?420|xp-?470|4bar|argox|datamax|sato|brother\s?ql|dymo/i;
const THERMAL_PRINTER_RE =
  /gainscha|ga-?e200|pos[\s_-]?80|pos[\s_-]?58|80\s?mm|58\s?mm|thermal|receipt|epson.*tm|tm-?t|xprinter|xp-?80|xp-?n160|xp-?q\d|xp-?c\d|rongta|rp\d|bixolon|srp-?\d|star\s?tsp|tsp\d|snbc|hprt|sewoo|citizen|munbyn|zywell|gprinter|gp-?80|hoin/i;
const OFFICE_A4_PRINTER_RE =
  /laserjet|deskjet|officejet|envy|pixma|ecotank|workforce|mfc-|hl-|dcp-|kyocera|ricoh|xerox|pantum|lexmark|\ba4\b/i;

function classifyElectronPrinter(name) {
  const n = String(name || '').trim();
  if (!n) return 'unknown';
  if (VIRTUAL_PRINTER_RE.test(n)) return 'virtual';
  if (BARCODE_PRINTER_RE.test(n)) return 'barcode';
  if (THERMAL_PRINTER_RE.test(n)) return 'thermal';
  return 'a4';
}

async function resolveTargetPrinterName(requestedName, category) {
  if (!mainWindow || mainWindow.isDestroyed()) return { deviceName: '', autoDetected: false };
  try {
    const printers = await mainWindow.webContents.getPrintersAsync();
    if (!Array.isArray(printers) || printers.length === 0) {
      return { deviceName: '', autoDetected: false };
    }
    const reqClean = String(requestedName || '').trim();
    const physicalPrinters = printers.filter((p) => classifyElectronPrinter(p.name) !== 'virtual');
    const osDefault = printers.find((p) => p.isDefault) || null;

    if (reqClean) {
      const exact = printers.find((p) => p.name.toLowerCase() === reqClean.toLowerCase());
      if (exact) {
        const cls = classifyElectronPrinter(exact.name);
        if (
          !(category === 'thermal' && cls === 'barcode') &&
          !(category === 'barcode' && cls === 'thermal')
        ) {
          return { deviceName: exact.name, autoDetected: false };
        }
      }

      // Fuzzy token match within compatible installed physical printers
      const reqTokens = reqClean
        .toLowerCase()
        .split(/[\s/\-_()]+/)
        .filter((t) => t.length >= 3 && !['printer', 'series', 'driver', 'usb', 'class'].includes(t));
      if (reqTokens.length > 0) {
        const partial = physicalPrinters.find((p) => {
          const cls = classifyElectronPrinter(p.name);
          if (category === 'thermal' && cls === 'barcode') return false;
          if (category === 'barcode' && cls === 'thermal') return false;
          if (category === 'a4' && (cls === 'thermal' || cls === 'barcode')) return false;
          const n = p.name.toLowerCase();
          return reqTokens.some((tok) => n.includes(tok));
        });
        if (partial) return { deviceName: partial.name, autoDetected: true };
      }
    }

    // Category-based auto-detection on ANY PC regardless of printer brand
    if (category === 'barcode') {
      const barcodeMatches = physicalPrinters.filter((p) => classifyElectronPrinter(p.name) === 'barcode');
      const defMatch = barcodeMatches.find((p) => p.isDefault);
      if (defMatch) return { deviceName: defMatch.name, autoDetected: true };
      if (barcodeMatches.length > 0) return { deviceName: barcodeMatches[0].name, autoDetected: true };
    } else if (category === 'thermal') {
      const thermalMatches = physicalPrinters.filter((p) => classifyElectronPrinter(p.name) === 'thermal');
      const defMatch = thermalMatches.find((p) => p.isDefault);
      if (defMatch) return { deviceName: defMatch.name, autoDetected: true };
      if (thermalMatches.length > 0) return { deviceName: thermalMatches[0].name, autoDetected: true };
      if (
        osDefault &&
        classifyElectronPrinter(osDefault.name) !== 'virtual' &&
        classifyElectronPrinter(osDefault.name) !== 'barcode' &&
        !OFFICE_A4_PRINTER_RE.test(osDefault.name)
      ) {
        return { deviceName: osDefault.name, autoDetected: true };
      }
    } else if (category === 'a4') {
      const a4Matches = physicalPrinters.filter(
        (p) => classifyElectronPrinter(p.name) === 'a4'
      );
      const officePreferred = a4Matches.find((p) => OFFICE_A4_PRINTER_RE.test(p.name));
      const defA4 = a4Matches.find((p) => p.isDefault);
      if (defA4) return { deviceName: defA4.name, autoDetected: true };
      if (officePreferred) return { deviceName: officePreferred.name, autoDetected: true };
      if (a4Matches.length > 0) return { deviceName: a4Matches[0].name, autoDetected: true };
      if (osDefault) return { deviceName: osDefault.name, autoDetected: true };
    }

    // Never pass an uninstalled printer name from another PC to Electron print() — let OS Default handle it cleanly
    if (osDefault && classifyElectronPrinter(osDefault.name) !== 'virtual') {
      const defCls = classifyElectronPrinter(osDefault.name);
      if (
        !(category === 'thermal' && defCls === 'barcode') &&
        !(category === 'barcode' && defCls === 'thermal')
      ) {
        return { deviceName: osDefault.name, autoDetected: true };
      }
    }
    return { deviceName: '', autoDetected: true };
  } catch {
    return { deviceName: '', autoDetected: false };
  }
}

async function printHtmlSilently({ htmlContent, deviceName, pageSizeMicrons, pageSize, color, dpi, margins, autoDetected }) {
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
      const resolvedPageSize = pageSize || pageSizeMicrons;
      const printOpts = {
        silent: true,
        printBackground: true,
        color: Boolean(color),
        margins: margins || { marginType: 'custom', top: 0, bottom: 0, left: 0, right: 0 },
        scaleFactor: 100,
        ...(dpi ? { dpi } : {}),
        ...(deviceName ? { deviceName } : {}),
        ...(resolvedPageSize ? { pageSize: resolvedPageSize } : {}),
      };
      printWin.webContents.print(printOpts, (success, failureReason) => {
        try {
          if (!printWin.isDestroyed()) printWin.close();
        } catch {}
        resolve({
          success: Boolean(success),
          error: success ? '' : String(failureReason || 'Print job failed'),
          printerName: deviceName || 'OS Default',
          autoDetected: Boolean(autoDetected),
        });
      });
    });
  } catch (err) {
    try {
      if (!printWin.isDestroyed()) printWin.close();
    } catch {}
    return { success: false, error: err?.message || 'Hidden print window error', printerName: deviceName || 'OS Default' };
  }
}

async function printCurrentWindowSilently({ deviceName, pageSizeMicrons, pageSize, color, dpi, margins, autoDetected }) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { success: false, error: 'Main window is not active.' };
  }
  return await new Promise((resolve) => {
    const resolvedPageSize = pageSize || pageSizeMicrons;
    const printOpts = {
      silent: true,
      printBackground: true,
      color: Boolean(color),
      margins: margins || { marginType: 'custom', top: 0, bottom: 0, left: 0, right: 0 },
      scaleFactor: 100,
      ...(dpi ? { dpi } : {}),
      ...(deviceName ? { deviceName } : {}),
      ...(resolvedPageSize ? { pageSize: resolvedPageSize } : {}),
    };
    mainWindow.webContents.print(printOpts, (success, failureReason) => {
      resolve({
        success: Boolean(success),
        error: success ? '' : String(failureReason || 'Print job failed'),
        printerName: deviceName || 'OS Default',
        autoDetected: Boolean(autoDetected),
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

    await startLocalEngineServer();

    // Desktop Info & Auto-Updater IPC
    ipcMain.handle('desktop:get-info', () => {
      const { cfg, prefs, owner, repo, liveWebUrl } = resolveRuntimeUpdateConfig();
      return {
        isDesktop: true,
        version: app.getVersion(),
        productName: cfg.productName || 'QUICK BILL',
        localServerUrl,
        localEngineUrl,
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
      const resolved = await resolveTargetPrinterName(
        payload.deviceName || payload.printerName,
        'thermal'
      );
      const widthMm = Number(payload.printableWidthMm || payload.paperWidthMm) || 72;
      const heightMm = Math.max(297, Number(payload.paperHeightMm) || 297);
      const pageSizeMicrons = payload.pageSize || {
        width: Math.round(widthMm * 1000),
        height: Math.round(heightMm * 1000),
      };
      const dpi = payload.dpi || { horizontal: 203, vertical: 203 };
      if (payload.htmlContent) {
        return await printHtmlSilently({
          htmlContent: payload.htmlContent,
          deviceName: resolved.deviceName,
          pageSizeMicrons,
          color: false,
          dpi,
          autoDetected: resolved.autoDetected,
        });
      }
      return await printCurrentWindowSilently({
        deviceName: resolved.deviceName,
        pageSizeMicrons,
        color: false,
        dpi,
        autoDetected: resolved.autoDetected,
      });
    });

    ipcMain.handle('printer:print-barcode', async (_event, payload = {}) => {
      const resolved = await resolveTargetPrinterName(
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
          deviceName: resolved.deviceName,
          pageSizeMicrons,
          color: false,
          autoDetected: resolved.autoDetected,
        });
      }
      return await printCurrentWindowSilently({
        deviceName: resolved.deviceName,
        pageSizeMicrons,
        color: false,
        autoDetected: resolved.autoDetected,
      });
    });

    ipcMain.handle('printer:print-a4', async (_event, payload = {}) => {
      const resolved = await resolveTargetPrinterName(
        payload.deviceName || payload.printerName,
        'a4'
      );
      const margins = payload.margins || { marginType: 'default' };
      if (payload.htmlContent) {
        return await printHtmlSilently({
          htmlContent: payload.htmlContent,
          deviceName: resolved.deviceName,
          pageSize: 'A4',
          color: true,
          margins,
          autoDetected: resolved.autoDetected,
        });
      }
      return await printCurrentWindowSilently({
        deviceName: resolved.deviceName,
        pageSize: 'A4',
        color: true,
        margins,
        autoDetected: resolved.autoDetected,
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
    ipcMain.handle('whatsapp:send-pdf', async (_event, payload) => {
      return await whatsappBridge.sendDocument(payload || {});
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

  app.on('before-quit', () => {
    if (whatsappBridge && typeof whatsappBridge.closeAll === 'function') {
      void whatsappBridge.closeAll();
    }
    if (localEngineServer) {
      try {
        localEngineServer.close();
      } catch {}
    }
    if (localServer) {
      try {
        localServer.close();
      } catch {}
    }
  });

  app.on('window-all-closed', () => {
    if (whatsappBridge && typeof whatsappBridge.closeAll === 'function') {
      void whatsappBridge.closeAll();
    }
    if (localEngineServer) {
      try {
        localEngineServer.close();
      } catch {}
    }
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
