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

class DesktopWhatsAppBridge {
  constructor(userDataDir, emitEvent) {
    this.authRoot = path.join(userDataDir, 'whatsapp-sessions');
    fs.mkdirSync(this.authRoot, { recursive: true });
    this.emitEvent = typeof emitEvent === 'function' ? emitEvent : () => {};
    this.sessions = new Map();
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
    if (existing && (existing.state === 'connected' || existing.state === 'connecting' || existing.state === 'qr_ready')) {
      if (existing.sock) {
        return this.getStatus(cleanId);
      }
    }

    if (options.autoRestoreOnly && !this.hasSavedAuthFiles(cleanId)) {
      return this.getStatus(cleanId);
    }

    const {
      default: makeWASocket,
      useMultiFileAuthState,
      DisconnectReason,
      fetchLatestBaileysVersion,
    } = await loadBaileys();

    const sessionDir = this.getSessionDir(cleanId);
    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest?.version;
    } catch {
      version = undefined;
    }

    const entry = {
      shopId: cleanId,
      sock: null,
      state: 'connecting',
      phone: '',
      pushName: '',
      qrDataUrl: '',
      lastError: '',
      manualStop: false,
      updatedAt: new Date().toISOString(),
    };
    this.sessions.set(cleanId, entry);
    this.emitStatus(cleanId);

    const sock = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      printQRInTerminal: false,
      browser: ['QUICK BILL Desktop', 'Chrome', '1.0.0'],
      logger: pino({ level: 'silent' }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    entry.sock = sock;

    sock.ev.on('creds.update', saveCreds);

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
        entry.updatedAt = new Date().toISOString();
        this.emitStatus(cleanId);
      } else if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut || statusCode === 401;

        entry.qrDataUrl = '';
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
        }, 2500);
      }
    });

    return this.getStatus(cleanId);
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
    try {
      fs.rmSync(this.getSessionDir(cleanId), { recursive: true, force: true });
    } catch {}
    return this.emitStatus(cleanId);
  }

  async sendPng({ shopId, recipientDigits, pngBase64, caption }) {
    const cleanId = this.sanitizeShopId(shopId);
    let entry = this.sessions.get(cleanId);
    if ((!entry || entry.state !== 'connected' || !entry.sock) && this.hasSavedAuthFiles(cleanId)) {
      await this.startSession(cleanId, { autoRestoreOnly: true });
      await new Promise((r) => setTimeout(r, 1500));
      entry = this.sessions.get(cleanId);
    }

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
      const jid = `${digits}@s.whatsapp.net`;
      const buffer = Buffer.from(rawB64, 'base64');
      const sent = await entry.sock.sendMessage(jid, {
        image: buffer,
        caption: String(caption || '').trim() || undefined,
      });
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
