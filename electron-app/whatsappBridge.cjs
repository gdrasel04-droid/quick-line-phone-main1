const fs = require('fs');
const path = require('path');
const pino = require('pino');
const QRCode = require('qrcode');

let baileysModule = null;
async function loadBaileys() {
  if (!baileysModule) {
    baileysModule = await import('@whiskeysockets/baileys');
  }
  return baileysModule;
}

function createMemoryCacheStore(maxSize = 3000, ttlMs = 0) {
  const map = new Map();
  return {
    get(key) {
      const entry = map.get(key);
      if (!entry) return undefined;
      if (ttlMs > 0 && entry.expiresAt > 0 && Date.now() > entry.expiresAt) {
        map.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key, value) {
      if (map.size >= maxSize) {
        const firstKey = map.keys().next().value;
        if (firstKey !== undefined) map.delete(firstKey);
      }
      map.set(key, {
        value,
        expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0,
      });
    },
    del(key) {
      map.delete(key);
    },
    flushAll() {
      map.clear();
    },
  };
}

class DesktopWhatsAppBridge {
  constructor(userDataDir, emitEvent) {
    this.authRoot = path.join(userDataDir, 'whatsapp-sessions');
    fs.mkdirSync(this.authRoot, { recursive: true });
    this.emitEvent = typeof emitEvent === 'function' ? emitEvent : () => {};
    this.sessions = new Map();
    // Stores recent outgoing messages per shopId so Baileys getMessage() fulfills Signal retry receipts cleanly
    this.sentMessages = new Map();
  }

  sanitizeShopId(shopId) {
    return String(shopId || 'branch_1').replace(/[^a-zA-Z0-9_-]/g, '_') || 'branch_1';
  }

  getSessionDir(shopId) {
    const clean = this.sanitizeShopId(shopId);
    const dir = path.join(this.authRoot, clean);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  getMessageCacheFile(shopId) {
    return path.join(this.getSessionDir(shopId), 'sent-messages-cache.json');
  }

  loadShopSentCache(shopId, bufferJson) {
    const clean = this.sanitizeShopId(shopId);
    if (this.sentMessages.has(clean)) {
      return this.sentMessages.get(clean);
    }
    const cacheMap = new Map();
    const reviver = bufferJson?.reviver || baileysModule?.BufferJSON?.reviver;
    try {
      const file = this.getMessageCacheFile(clean);
      if (fs.existsSync(file)) {
        const content = fs.readFileSync(file, 'utf8');
        const raw = typeof reviver === 'function' ? JSON.parse(content, reviver) : JSON.parse(content);
        if (Array.isArray(raw)) {
          for (const item of raw.slice(-500)) {
            if (item?.id && item?.message) {
              cacheMap.set(item.id, item.message);
            }
          }
        }
      }
    } catch {
      // ignore corrupt cache file
    }
    this.sentMessages.set(clean, cacheMap);
    return cacheMap;
  }

  rememberSentMessage(shopId, msgId, messageObj, bufferJson) {
    if (!msgId || !messageObj) return;
    const clean = this.sanitizeShopId(shopId);
    const cacheMap = this.loadShopSentCache(clean, bufferJson);
    if (cacheMap.size >= 500) {
      const oldestKey = cacheMap.keys().next().value;
      if (oldestKey !== undefined) cacheMap.delete(oldestKey);
    }
    cacheMap.set(msgId, messageObj);
    const replacer = bufferJson?.replacer || baileysModule?.BufferJSON?.replacer;
    try {
      const serialized = Array.from(cacheMap.entries())
        .slice(-500)
        .map(([id, message]) => ({ id, message }));
      const jsonText =
        typeof replacer === 'function' ? JSON.stringify(serialized, replacer) : JSON.stringify(serialized);
      fs.writeFileSync(this.getMessageCacheFile(clean), jsonText, 'utf8');
    } catch {
      // ignore disk write issues
    }
  }

  hasSavedAuthFiles(shopId) {
    try {
      const credsPath = path.join(this.getSessionDir(shopId), 'creds.json');
      return fs.existsSync(credsPath);
    } catch {
      return false;
    }
  }

  getStatus(shopId) {
    const cleanId = this.sanitizeShopId(shopId);
    const entry = this.sessions.get(cleanId);
    if (!entry) {
      return {
        shopId: cleanId,
        state: 'disconnected',
        connected: false,
        hasSavedSession: this.hasSavedAuthFiles(cleanId),
        phone: '',
        pushName: '',
        qrDataUrl: '',
        lastError: '',
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      shopId: cleanId,
      state: entry.state,
      connected: entry.state === 'connected',
      hasSavedSession: this.hasSavedAuthFiles(cleanId),
      phone: entry.phone || '',
      pushName: entry.pushName || '',
      qrDataUrl: entry.qrDataUrl || '',
      lastError: entry.lastError || '',
      updatedAt: entry.updatedAt || new Date().toISOString(),
    };
  }

  emitStatus(shopId) {
    const status = this.getStatus(shopId);
    this.emitEvent(status);
    return status;
  }

  async restoreSavedSessions() {
    try {
      const dirs = fs.readdirSync(this.authRoot, { withFileTypes: true });
      for (const d of dirs) {
        if (d.isDirectory() && this.hasSavedAuthFiles(d.name)) {
          void this.startSession(d.name, { autoRestoreOnly: true }).catch(() => {});
        }
      }
    } catch {
      // ignore initial restore scan failure
    }
  }

  async startSession(shopId, options = {}) {
    const cleanId = this.sanitizeShopId(shopId);
    const existing = this.sessions.get(cleanId);
    if (
      existing &&
      (existing.state === 'connected' || existing.state === 'connecting' || existing.state === 'qr_ready') &&
      existing.sock
    ) {
      return this.getStatus(cleanId);
    }

    if (options.autoRestoreOnly && !this.hasSavedAuthFiles(cleanId)) {
      return this.getStatus(cleanId);
    }

    const {
      default: makeWASocket,
      useMultiFileAuthState,
      DisconnectReason,
      fetchLatestBaileysVersion,
      makeCacheableSignalKeyStore,
      Browsers,
      BufferJSON,
      proto,
    } = await loadBaileys();

    const silentLogger = pino({ level: 'silent' });
    const sessionDir = this.getSessionDir(cleanId);
    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);
    this.loadShopSentCache(cleanId, BufferJSON);

    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest?.version;
    } catch {
      version = undefined;
    }

    const msgRetryCounterCache = createMemoryCacheStore(3000, 15 * 60 * 1000);
    const userDevicesCache = createMemoryCacheStore(3000, 10 * 60 * 1000);

    const entry = {
      shopId: cleanId,
      sock: null,
      state: 'connecting',
      phone: '',
      pushName: '',
      qrDataUrl: '',
      lastError: '',
      manualStop: false,
      connectedAtMs: 0,
      verifiedRecipients: new Set(),
      updatedAt: new Date().toISOString(),
    };
    this.sessions.set(cleanId, entry);
    this.emitStatus(cleanId);

    const cachedKeys =
      typeof makeCacheableSignalKeyStore === 'function'
        ? makeCacheableSignalKeyStore(state.keys, silentLogger)
        : state.keys;

    const browserTuple =
      Browsers && typeof Browsers.windows === 'function'
        ? Browsers.windows('Desktop')
        : ['QUICK BILL Desktop', 'Chrome', '1.0.2'];

    const sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: {
        creds: state.creds,
        keys: cachedKeys,
      },
      msgRetryCounterCache,
      userDevicesCache,
      enableRecentMessageCache: true,
      retryRequestDelayMs: 500,
      maxMsgRetryCount: 5,
      getMessage: async (key) => {
        if (!key?.id) return undefined;
        const cacheMap = this.loadShopSentCache(cleanId, BufferJSON);
        const cached = cacheMap.get(key.id);
        if (!cached) return undefined;
        try {
          if (proto?.Message && typeof proto.Message.fromObject === 'function') {
            return proto.Message.fromObject(cached);
          }
        } catch {
          // fallback to plain object if already shaped properly
        }
        return cached;
      },
      printQRInTerminal: false,
      browser: browserTuple,
      logger: silentLogger,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      defaultQueryTimeoutMs: 60000,
      connectTimeoutMs: 60000,
      keepAliveIntervalMs: 25000,
    });
    entry.sock = sock;

    sock.ev.on('creds.update', async () => {
      try {
        await saveCreds();
      } catch {}
    });

    sock.ev.on('messages.upsert', (upsert) => {
      try {
        const msgs = Array.isArray(upsert?.messages) ? upsert.messages : [];
        for (const m of msgs) {
          if (m?.key?.fromMe && m?.key?.id && m?.message) {
            this.rememberSentMessage(cleanId, m.key.id, m.message, BufferJSON);
          }
        }
      } catch {}
    });

    sock.ev.on('messages.update', (updates) => {
      try {
        const list = Array.isArray(updates) ? updates : [];
        for (const u of list) {
          const jid = u?.key?.remoteJid;
          const status = u?.update?.status;
          if (jid && status === 0) {
            entry.verifiedRecipients.delete(jid);
          }
        }
      } catch {}
    });

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        try {
          entry.qrDataUrl = await QRCode.toDataURL(qr, {
            errorCorrectionLevel: 'M',
            margin: 2,
            width: 280,
          });
          entry.state = 'qr_ready';
          entry.lastError = '';
          entry.updatedAt = new Date().toISOString();
          this.emitStatus(cleanId);
        } catch (err) {
          entry.lastError = err?.message || 'Failed to render WhatsApp QR code.';
          this.emitStatus(cleanId);
        }
      }

      if (connection === 'open') {
        const rawJid = sock?.user?.id || '';
        const phoneDigits = rawJid.split(':')[0].split('@')[0].replace(/\D/g, '');
        entry.state = 'connected';
        entry.phone = phoneDigits ? `+${phoneDigits}` : '';
        entry.pushName = sock?.user?.name || 'WhatsApp Linked Device';
        entry.qrDataUrl = '';
        entry.lastError = '';
        entry.connectedAtMs = Date.now();
        entry.verifiedRecipients.clear();
        entry.updatedAt = new Date().toISOString();
        this.emitStatus(cleanId);
      } else if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;

        entry.qrDataUrl = '';
        entry.verifiedRecipients.clear();
        entry.updatedAt = new Date().toISOString();

        if (entry.manualStop || loggedOut) {
          entry.state = 'disconnected';
          entry.sock = null;
          entry.phone = '';
          entry.pushName = '';
          entry.lastError = loggedOut ? 'WhatsApp session logged out. Scan QR again to reconnect.' : '';
          if (loggedOut) {
            try {
              fs.rmSync(sessionDir, { recursive: true, force: true });
            } catch {}
          }
          this.emitStatus(cleanId);
          return;
        }

        // Clean single reconnect if socket dropped temporarily while active
        entry.state = 'connecting';
        entry.sock = null;
        entry.lastError = '';
        this.emitStatus(cleanId);
        setTimeout(() => {
          const cur = this.sessions.get(cleanId);
          if (cur && !cur.manualStop && cur.state === 'connecting') {
            void this.startSession(cleanId, { autoRestoreOnly: true }).catch(() => {});
          }
        }, 2000);
      }
    });

    return this.getStatus(cleanId);
  }

  async waitForConnectedEntry(shopId, timeoutMs = 12000) {
    const cleanId = this.sanitizeShopId(shopId);
    const start = Date.now();
    let entry = this.sessions.get(cleanId);

    if (!entry && this.hasSavedAuthFiles(cleanId)) {
      await this.startSession(cleanId, { autoRestoreOnly: true });
      entry = this.sessions.get(cleanId);
    }

    while (Date.now() - start < timeoutMs) {
      entry = this.sessions.get(cleanId);
      if (entry && entry.state === 'connected' && entry.sock) {
        // Give initial pre-key upload / app-state sync 1200ms to settle right after open
        const elapsedSinceOpen = Date.now() - (entry.connectedAtMs || 0);
        if (elapsedSinceOpen < 1200) {
          await new Promise((r) => setTimeout(r, 1200 - elapsedSinceOpen));
        }
        return entry;
      }
      if (!entry || entry.state === 'disconnected' || entry.state === 'qr_ready') {
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    return this.sessions.get(cleanId);
  }

  async disconnect(shopId) {
    const cleanId = this.sanitizeShopId(shopId);
    const entry = this.sessions.get(cleanId);
    if (entry) {
      entry.manualStop = true;
      if (entry.sock) {
        try {
          await entry.sock.logout();
        } catch {
          try {
            entry.sock.end(undefined);
          } catch {}
        }
      }
      this.sessions.delete(cleanId);
    }
    this.sentMessages.delete(cleanId);
    try {
      fs.rmSync(this.getSessionDir(cleanId), { recursive: true, force: true });
    } catch {}
    return this.emitStatus(cleanId);
  }

  async sendPng({ shopId, recipientDigits, pngBase64, caption }) {
    const cleanId = this.sanitizeShopId(shopId);
    const entry = await this.waitForConnectedEntry(cleanId, 12000);

    if (!entry || entry.state !== 'connected' || !entry.sock) {
      return {
        success: false,
        error: 'Desktop WhatsApp QR session is not connected. Open Settings → WhatsApp Settings and scan the QR code first.',
      };
    }

    const digits = String(recipientDigits || '').replace(/\D/g, '');
    if (!digits || digits.length < 7) {
      return {
        success: false,
        error: 'Invalid customer or supplier WhatsApp phone number.',
      };
    }

    const rawB64 = String(pngBase64 || '').replace(/^data:image\/\w+;base64,/, '');
    if (!rawB64) {
      return {
        success: false,
        error: 'Invoice PNG image data is missing.',
      };
    }

    try {
      const baileys = await loadBaileys();
      let targetJid = `${digits}@s.whatsapp.net`;
      try {
        if (typeof entry.sock.onWhatsApp === 'function') {
          const check = await entry.sock.onWhatsApp(digits);
          const found = Array.isArray(check)
            ? check.find((r) => r?.exists && r?.jid && !String(r.jid).endsWith('@lid'))
            : null;
          if (found?.jid) {
            targetJid = found.jid;
          }
        }
      } catch {
        // fallback cleanly to canonical @s.whatsapp.net JID
      }

      const verifiedSet = entry.verifiedRecipients || (entry.verifiedRecipients = new Set());
      const forceSessionRefresh = !verifiedSet.has(targetJid);

      try {
        if (typeof entry.sock.presenceSubscribe === 'function') {
          await entry.sock.presenceSubscribe(targetJid).catch(() => {});
        }
        if (typeof entry.sock.assertSessions === 'function') {
          await entry.sock.assertSessions([targetJid], forceSessionRefresh).catch(() => {});
        }
        verifiedSet.add(targetJid);
      } catch {
        // continue gracefully
      }

      const buffer = Buffer.from(rawB64, 'base64');
      const payload = {
        image: buffer,
        mimetype: 'image/png',
        caption: String(caption || '').trim() || undefined,
      };

      let sent;
      try {
        sent = await entry.sock.sendMessage(targetJid, payload);
      } catch (firstErr) {
        if (!forceSessionRefresh && typeof entry.sock.assertSessions === 'function') {
          verifiedSet.delete(targetJid);
          await new Promise((r) => setTimeout(r, 400));
          await entry.sock.assertSessions([targetJid], true).catch(() => {});
          sent = await entry.sock.sendMessage(targetJid, payload);
          verifiedSet.add(targetJid);
        } else {
          throw firstErr;
        }
      }

      if (sent?.key?.id && sent?.message) {
        this.rememberSentMessage(cleanId, sent.key.id, sent.message, baileys?.BufferJSON);
      }

      entry.updatedAt = new Date().toISOString();
      this.emitStatus(cleanId);
      return {
        success: true,
        messageId: sent?.key?.id || `wa_${Date.now()}`,
        recipientDigits: digits,
      };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Failed to send WhatsApp PNG message.',
      };
    }
  }
}

module.exports = { DesktopWhatsAppBridge };
