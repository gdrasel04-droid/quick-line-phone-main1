import React, { useState } from 'react';
import { MessageCircle, X, AlertCircle } from 'lucide-react';
import { normalizeWhatsAppNumber } from '../../utils/whatsappInvoiceService';

interface QuickPhoneModalProps {
  partyName: string;
  partyKind: 'customer' | 'supplier';
  initialPhone?: string;
  onClose: () => void;
  onSaveAndShare: (normalizedDisplayPhone: string) => void;
}

export const QuickPhoneModal: React.FC<QuickPhoneModalProps> = ({
  partyName,
  partyKind,
  initialPhone,
  onClose,
  onSaveAndShare,
}) => {
  const [phoneInput, setPhoneInput] = useState(initialPhone || '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = normalizeWhatsAppNumber(phoneInput);
    if (!check.isValid) {
      setErrorMsg(check.errorMessage || 'Please enter a valid 8-digit Bahrain or international WhatsApp number.');
      return;
    }
    onSaveAndShare(check.displayPhone);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-slate-100">
        <div className="px-5 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">WhatsApp Number Required</h3>
              <p className="text-[11px] text-slate-400">
                Save {partyKind} number for {partyName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Mobile / WhatsApp Number *
            </label>
            <input
              type="tel"
              autoFocus
              required
              value={phoneInput}
              onChange={(e) => {
                setPhoneInput(e.target.value);
                setErrorMsg(null);
              }}
              placeholder="e.g. 34586629 or +973 3458 6629"
              className="w-full px-3.5 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <p className="text-[11px] text-slate-400 mt-1.5">
              8-digit local Bahrain numbers automatically get the +973 code. Saved directly to the {partyKind} record.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Save & Share Statement
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
