const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');

class DesktopEmailBridge {
  constructor(userDataDir, safeStorage) {
    this.configDir = path.join(userDataDir, 'email-configs');
    fs.mkdirSync(this.configDir, { recursive: true });
    this.safeStorage = safeStorage || null;
  }

  sanitizeShopId(shopId) {
    return String(shopId || 'branch_1').replace(/[^a-zA-Z0-9_-]/g, '_') || 'branch_1';
  }

  getConfigPath(shopId) {
    return path.join(this.configDir, `${this.sanitizeShopId(shopId)}.json`);
  }

  encryptSecret(plain) {
    const val = String(plain || '');
    if (!val) return '';
    try {
      if (this.safeStorage && typeof this.safeStorage.isEncryptionAvailable === 'function' && this.safeStorage.isEncryptionAvailable()) {
        return `enc:${this.safeStorage.encryptString(val).toString('base64')}`;
      }
    } catch {}
    return `b64:${Buffer.from(val, 'utf8').toString('base64')}`;
  }

  decryptSecret(stored) {
    const val = String(stored || '');
    if (!val) return '';
    try {
      if (val.startsWith('enc:') && this.safeStorage && typeof this.safeStorage.decryptString === 'function') {
        return this.safeStorage.decryptString(Buffer.from(val.slice(4), 'base64'));
      }
      if (val.startsWith('b64:')) {
        return Buffer.from(val.slice(4), 'base64').toString('utf8');
      }
    } catch {}
    return '';
  }

  readRawConfig(shopId) {
    const file = this.getConfigPath(shopId);
    if (!fs.existsSync(file)) return null;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }

  getPublicConfig(shopId) {
    const raw = this.readRawConfig(shopId);
    if (!raw) {
      return {
        configured: false,
        hasPassword: false,
        provider: 'gmail',
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        user: '',
        fromName: '',
        updatedAt: null,
      };
    }
    const hasPassword = Boolean(raw.passwordCipher);
    return {
      configured: Boolean(raw.user && raw.host && hasPassword),
      hasPassword,
      provider: raw.provider || 'gmail',
      host: raw.host || 'smtp.gmail.com',
      port: Number(raw.port || 465),
      secure: raw.secure !== false,
      user: raw.user || '',
      fromName: raw.fromName || '',
      updatedAt: raw.updatedAt || null,
    };
  }

  saveConfig({ shopId, provider, host, port, secure, user, password, fromName }) {
    const existing = this.readRawConfig(shopId) || {};
    const cleanProvider = provider === 'custom' ? 'custom' : 'gmail';
    const resolvedHost =
      cleanProvider === 'gmail'
        ? 'smtp.gmail.com'
        : String(host || existing.host || 'smtp.gmail.com').trim();
    const resolvedPort =
      cleanProvider === 'gmail'
        ? 465
        : Number(port || existing.port || 465) || 465;
    const resolvedSecure =
      cleanProvider === 'gmail'
        ? true
        : secure !== undefined
        ? Boolean(secure)
        : existing.secure !== undefined
        ? Boolean(existing.secure)
        : resolvedPort === 465;

    const cleanPassword = String(password || '').trim();
    const passwordCipher = cleanPassword
      ? this.encryptSecret(cleanPassword)
      : existing.passwordCipher || '';

    const next = {
      provider: cleanProvider,
      host: resolvedHost,
      port: resolvedPort,
      secure: resolvedSecure,
      user: String(user || existing.user || '').trim(),
      fromName: String(fromName || existing.fromName || '').trim(),
      passwordCipher,
      updatedAt: new Date().toISOString(),
    };

    fs.writeFileSync(this.getConfigPath(shopId), JSON.stringify(next, null, 2), 'utf8');
    return this.getPublicConfig(shopId);
  }

  buildTransport(shopId) {
    const raw = this.readRawConfig(shopId);
    if (!raw || !raw.user || !raw.host || !raw.passwordCipher) {
      throw new Error('Shop Email SMTP / Gmail App Password is not configured on this PC yet. Configure it in Settings → Shop Details.');
    }
    const pass = this.decryptSecret(raw.passwordCipher);
    if (!pass) {
      throw new Error('Saved email password could not be read. Please re-enter the SMTP / App Password in Settings → Shop Details.');
    }

    const transporter = nodemailer.createTransport({
      host: raw.host,
      port: Number(raw.port || 465),
      secure: Boolean(raw.secure),
      auth: {
        user: raw.user,
        pass,
      },
    });
    return { transporter, raw };
  }

  async testConnection({ shopId, testToEmail }) {
    try {
      const { transporter, raw } = this.buildTransport(shopId);
      await transporter.verify();
      if (testToEmail && String(testToEmail).includes('@')) {
        const fromLabel = raw.fromName ? `"${raw.fromName.replace(/"/g, '')}" <${raw.user}>` : raw.user;
        await transporter.sendMail({
          from: fromLabel,
          to: String(testToEmail).trim(),
          subject: `QUICK BILL Email Test — ${raw.fromName || 'Shop SMTP Ready'}`,
          text: 'Your QUICK BILL background SMTP email connection is active and ready to send PDF invoices silently.',
        });
      }
      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'SMTP connection failed. Verify Email & App Password.',
      };
    }
  }

  async sendPdf({ shopId, toEmail, subject, text, pdfBase64, pdfFilename }) {
    const cleanTo = String(toEmail || '').trim();
    if (!cleanTo || !cleanTo.includes('@')) {
      return { success: false, error: 'Please enter a valid recipient email address.' };
    }

    try {
      const { transporter, raw } = this.buildTransport(shopId);
      const fromLabel = raw.fromName ? `"${raw.fromName.replace(/"/g, '')}" <${raw.user}>` : raw.user;
      const attachments = [];

      const cleanPdfB64 = String(pdfBase64 || '').replace(/^data:application\/pdf;base64,/, '');
      if (cleanPdfB64) {
        attachments.push({
          filename: String(pdfFilename || 'Document.pdf').replace(/[^a-zA-Z0-9_.-]/g, '_'),
          content: Buffer.from(cleanPdfB64, 'base64'),
          contentType: 'application/pdf',
        });
      }

      const info = await transporter.sendMail({
        from: fromLabel,
        to: cleanTo,
        subject: String(subject || 'Invoice Document').trim(),
        text: String(text || 'Please find your attached PDF document.').trim(),
        attachments,
      });

      return {
        success: true,
        messageId: info?.messageId || `mail_${Date.now()}`,
        fromEmail: raw.user,
        toEmail: cleanTo,
      };
    } catch (err) {
      return {
        success: false,
        error: err?.message || 'Failed to send email via SMTP.',
      };
    }
  }
}

module.exports = { DesktopEmailBridge };
