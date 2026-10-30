import QRCode from 'qrcode';
import { StoreSettings } from '../types';

export interface VatInvoicePayloadParams {
  sellerName: string;
  vatNumber: string;
  invoiceNumber: string;
  dateTime?: string;
  invoiceDateTime?: string;
  totalWithVat: number;
  vatAmount: number;
}

/**
 * Builds the structured, human- and machine-readable tax invoice verification string.
 * Pursuant to Bahrain Decree-Law No. (48) of 2018 on VAT and its Executive Regulations,
 * tax invoices must clearly link the registered supplier, VAT registration number (TRN),
 * sequential invoice number, date & time of supply, total consideration including tax,
 * and the tax charged.
 *
 * NOTE ON OFFICIAL NBR STATUS:
 * Bahrain NBR has published the legal requirements for Full and Simplified Tax Invoices,
 * but has NOT yet published or mandated a finalized Phase 2 Continuous Transaction Control (CTC)
 * digital clearance API, cryptographic private-key signature, or official PKI certificate schema
 * for retail SMEs. Therefore, this QR code is accurately formatted with structured tax invoice
 * verification data for audit and inspection, and is not falsely labeled as a certified CTC clearance stamp.
 */
export function buildVatInvoiceQrText(params: VatInvoicePayloadParams): string {
  const seller = (params.sellerName || 'Quick Line Phone').trim();
  const trn = (params.vatNumber || '').trim();
  const inv = (params.invoiceNumber || 'INV-000').trim();
  const dt = (params.dateTime || params.invoiceDateTime || '').trim();
  const total = Number(params.totalWithVat || 0).toFixed(3);
  const vat = Number(params.vatAmount || 0).toFixed(3);

  return [
    `Seller: ${seller}`,
    `VAT TRN: ${trn}`,
    `Invoice: ${inv}`,
    `Date: ${dt}`,
    `Total (BHD): ${total}`,
    `VAT (BHD): ${vat}`,
  ].join('\n');
}

/**
 * Generates a crisp, black-on-white PNG Data URL of the VAT invoice QR code.
 */
export async function generateVatInvoiceQrDataUrl(
  params: VatInvoicePayloadParams
): Promise<string> {
  const text = buildVatInvoiceQrText(params);
  try {
    return await QRCode.toDataURL(text, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 220,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
  } catch (err) {
    console.error('Failed to generate VAT invoice verification QR code:', err);
    return '';
  }
}

/**
 * Helper to determine if VAT QR code should be rendered for the current shop settings.
 * Strictly checks:
 * 1. VAT must be enabled for the shop (vatEnabled !== false).
 * 2. Dedicated VAT QR option must be enabled (vatQrEnabled === true || enableVatQr === true).
 * 3. Shop must have a configured VAT registration number (vatNumber).
 */
export function isVatQrEnabledForShop(settings?: StoreSettings | null): boolean {
  if (!settings) return false;
  const isVatOn = settings.vatEnabled !== false && settings.enableVat !== false;
  const isQrOn = Boolean(settings.vatQrEnabled ?? settings.enableVatQr);
  const hasTrn = Boolean((settings.vatNumber || '').trim());
  return isVatOn && isQrOn && hasTrn;
}
