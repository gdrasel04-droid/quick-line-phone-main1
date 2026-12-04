export type WhatsAppToastType = 'success' | 'error';

export interface WhatsAppToastDetail {
  type: WhatsAppToastType;
  message: string;
  durationMs?: number;
}

export const WHATSAPP_TOAST_EVENT = 'quickbill:wa-toast';

export function emitWhatsAppToast(
  type: WhatsAppToastType,
  customMessage?: string,
  durationMs = 1800
): void {
  if (typeof window === 'undefined') return;
  const message =
    (customMessage || '').trim() ||
    (type === 'success' ? 'WhatsApp Sent Successfully' : 'WhatsApp Send Failed');
  window.dispatchEvent(
    new CustomEvent<WhatsAppToastDetail>(WHATSAPP_TOAST_EVENT, {
      detail: { type, message, durationMs },
    })
  );
}
