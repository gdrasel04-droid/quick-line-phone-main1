import React, { useState, useEffect } from 'react';
import {
  Mail,
  X,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Download,
  FileText,
  ExternalLink,
} from 'lucide-react';
import {
  isDesktopApp,
  isDesktopEngineAvailable,
  ensureDesktopEngineReachable,
  getDesktopEmailConfig,
  sendDesktopEmailPdf,
  blobToBase64DataUrl,
} from '../../services/desktopBridgeService';
import { downloadPdfBlob } from '../../utils/invoicePdfGenerator';
import { useStorage } from '../../hooks/useStorage';

interface SendEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  shopId: string;
  shopName: string;
  shopEmail?: string;
  defaultToEmail?: string;
  recipientLabel?: string;
  subject: string;
  bodyText: string;
  pdfFilename: string;
  generatePdf: () => Promise<Blob | null>;
  onSentSuccess?: (toEmail: string) => void;
}

export const SendEmailModal: React.FC<SendEmailModalProps> = ({
  isOpen,
  onClose,
  shopId,
  shopName,
  shopEmail,
  defaultToEmail = '',
  recipientLabel = 'Customer / Supplier',
  subject: initialSubject,
  bodyText: initialBody,
  pdfFilename,
  generatePdf,
  onSentSuccess,
}) => {
  const { storage } = useStorage();
  const allowEmailMessage = storage.hasFeatureAccess('special.email_message_pdf', shopId || 'branch_1');
  const [toEmail, setToEmail] = useState(defaultToEmail);
  const [subject, setSubject] = useState(initialSubject);
  const [bodyText, setBodyText] = useState(initialBody);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [desktopSmtpReady, setDesktopSmtpReady] = useState<boolean | null>(null);
  const [desktopSenderEmail, setDesktopSenderEmail] = useState<string>('');
  const [desktopMode, setDesktopMode] = useState<boolean>(() => isDesktopApp() || isDesktopEngineAvailable());

  useEffect(() => {
    if (!isOpen) return;
    setToEmail(defaultToEmail || '');
    setSubject(initialSubject || '');
    setBodyText(initialBody || '');
    setErrorMsg(null);
    setSuccessMsg(null);

    let cancelled = false;
    (async () => {
      const reachable = await ensureDesktopEngineReachable();
      if (cancelled) return;
      setDesktopMode(reachable);
      if (reachable) {
        try {
          const cfg = await getDesktopEmailConfig(shopId || 'branch_1');
          if (cancelled) return;
          setDesktopSmtpReady(Boolean(cfg?.configured && cfg?.user && cfg?.hasPassword));
          setDesktopSenderEmail(cfg?.user || shopEmail || '');
        } catch {
          if (!cancelled) setDesktopSmtpReady(false);
        }
      } else {
        setDesktopSmtpReady(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, defaultToEmail, initialSubject, initialBody, shopId, shopEmail]);

  if (!isOpen) return null;

  const validateEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());

  const handleSendSilentPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!allowEmailMessage) {
      setErrorMsg('Email Message (PDF Delivery) is locked on this shop plan (Gold/Platinum or Custom Override required).');
      return;
    }

    const cleanTo = toEmail.trim();
    if (!cleanTo || !validateEmail(cleanTo)) {
      setErrorMsg(`Please enter a valid recipient email address for ${recipientLabel}.`);
      return;
    }

    if (!desktopMode) {
      setErrorMsg(
        'Silent background SMTP email sending requires the QUICK BILL Windows Desktop App. You can download the PDF below or open your mail client.'
      );
      return;
    }

    setIsSending(true);
    try {
      const pdfBlob = await generatePdf();
      if (!pdfBlob) {
        setErrorMsg('Unable to generate PDF attachment for this document.');
        return;
      }
      const pdfBase64 = await blobToBase64DataUrl(pdfBlob);
      const res = await sendDesktopEmailPdf({
        shopId: shopId || 'branch_1',
        toEmail: cleanTo,
        subject: subject.trim() || `${shopName} — Document`,
        text: bodyText.trim(),
        pdfBase64,
        pdfFilename,
      });

      if (!res.success) {
        setErrorMsg(
          res.error ||
            'Failed to send email via SMTP. Check your Gmail App Password / SMTP settings in Shop Details.'
        );
        return;
      }

      setSuccessMsg(`Email with PDF attachment sent silently to ${cleanTo}!`);
      if (onSentSuccess) onSentSuccess(cleanTo);
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unexpected error while sending email.');
    } finally {
      setIsSending(false);
    }
  };

  const handleDownloadPdfOnly = async () => {
    setErrorMsg(null);
    const pdfBlob = await generatePdf();
    if (!pdfBlob) {
      setErrorMsg('Failed to generate PDF file.');
      return;
    }
    downloadPdfBlob(pdfBlob, pdfFilename);
    setSuccessMsg(`Downloaded ${pdfFilename}`);
  };

  const handleOpenMailtoFallback = () => {
    const cleanTo = toEmail.trim();
    const mailtoUrl = `mailto:${encodeURIComponent(cleanTo)}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(bodyText)}`;
    window.location.href = mailtoUrl;
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-xs print:hidden">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95">
        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 text-blue-400 flex items-center justify-center border border-blue-500/30">
              <Mail className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm">Send Document via Email (PDF Attachment)</h3>
              <p className="text-[11px] text-slate-400">
                {desktopMode
                  ? `Silent background SMTP sender: ${desktopSenderEmail || shopEmail || 'Shop Email'}`
                  : 'Prepare PDF & Email'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSendSilentPdf} className="p-5 space-y-4 text-xs">
          {!allowEmailMessage && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Email Message Locked on Current Plan</div>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Upgrade to Gold or Platinum, or enable <strong>Email Message (Silent Background PDF Delivery)</strong> in Custom Feature Overrides.
                </p>
              </div>
            </div>
          )}
          {allowEmailMessage && desktopMode && desktopSmtpReady === false && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Shop Email SMTP Not Configured on This PC</div>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  Go to <strong>Settings → WhatsApp Settings → Silent Background Email</strong> to save your shop Gmail App Password or SMTP credentials for 1-click silent sending.
                </p>
              </div>
            </div>
          )}

          {!desktopMode && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Silent Background Sending Runs in Windows Desktop App</div>
                <p className="text-[11px] text-blue-800 mt-0.5">
                  In web browsers, direct SMTP sending is restricted. Use the <strong>QUICK BILL Windows App</strong> for silent background PDF emails, or download the PDF below.
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Recipient Email ({recipientLabel}) *
            </label>
            <input
              type="email"
              value={toEmail}
              onChange={(e) => setToEmail(e.target.value)}
              placeholder="customer@example.com"
              required
              autoFocus
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-900 font-medium focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Email Subject</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-800 font-medium focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Message</label>
            <textarea
              rows={4}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-xl text-slate-800 font-normal focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="font-mono font-bold text-slate-700 truncate">{pdfFilename}</span>
            </div>
            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-blue-100 text-blue-800 shrink-0">
              A4 PDF Attached
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdfOnly}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
              {!desktopMode && (
                <button
                  type="button"
                  onClick={handleOpenMailtoFallback}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Mail App</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!allowEmailMessage || isSending || !desktopMode || desktopSmtpReady === false}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                {isSending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{isSending ? 'Sending Silently...' : 'Send Email (PDF)'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
