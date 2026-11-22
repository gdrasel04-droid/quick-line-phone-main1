import { jsPDF } from 'jspdf';
import { Customer, Supplier, Sale, Purchase, PaymentTransaction, CustomerAdvanceTransaction } from '../types';
import { formatBHD } from '../services/storage';
import {
  getBahrainNowDate,
  getBahrainNowDateTimeFull,
  parseBahrainTimestampMs,
} from './dateUtils';

export interface CustomerStatementPdfParams {
  shopName: string;
  shopLocation?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVatNumber?: string;
  logoUrl?: string;
  customer: Customer;
  fromDate?: string;
  toDate?: string;
  periodLabel?: string;
  generatedByName?: string;
  sales: Sale[];
  payments: PaymentTransaction[];
  advances: CustomerAdvanceTransaction[];
  totals: {
    totalSales: number;
    totalPaid: number;
    advanceBalance: number;
    outstandingDue: number;
    advanceApplied?: number;
    totalRefunded?: number;
  };
}

export interface SupplierStatementPdfParams {
  shopName: string;
  shopLocation?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVatNumber?: string;
  logoUrl?: string;
  supplier: Supplier;
  fromDate?: string;
  toDate?: string;
  periodLabel?: string;
  generatedByName?: string;
  purchases: Purchase[];
  payments: PaymentTransaction[];
  totals: {
    totalPurchases: number;
    totalPaid: number;
    outstandingDue: number;
  };
}

async function loadLogoAsPng(
  logoUrl?: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!logoUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }
  const clean = logoUrl.trim();
  if (!clean) return null;

  return new Promise((resolve) => {
    try {
      const img = new Image();
      if (!clean.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 120;
          const h = img.naturalHeight || img.height || 60;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve({
            dataUrl: canvas.toDataURL('image/png'),
            width: w,
            height: h,
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = clean;
    } catch {
      resolve(null);
    }
  });
}

// ==========================================
// 1. CUSTOMER STATEMENT PDF GENERATOR
// ==========================================
export async function generateCustomerStatementPdf(
  params: CustomerStatementPdfParams
): Promise<jsPDF> {
  const {
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    logoUrl,
    customer,
    fromDate,
    toDate,
    periodLabel = 'All Historical Transactions',
    generatedByName = 'Shop Administrator',
    sales,
    payments,
    advances,
    totals,
  } = params;

  const logoData = await loadLogoAsPng(logoUrl);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 182mm
  let y = 14;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageH - 18) {
      doc.addPage();
      y = 16;
    }
  };

  // Header Banner
  const headerCardH = 34;
  doc.setFillColor(15, 23, 42); // slate-900
  doc.roundedRect(marginX, y, contentW, headerCardH, 2.5, 2.5, 'F');

  let shopInfoX = marginX + 6;
  const logoAreaW = 32;

  if (logoData) {
    try {
      const maxLogoW = 28;
      const maxLogoH = 22;
      const aspect = logoData.width / logoData.height;
      let renderW = maxLogoW;
      let renderH = maxLogoW / aspect;
      if (renderH > maxLogoH) {
        renderH = maxLogoH;
        renderW = maxLogoH * aspect;
      }
      const logoX = marginX + 5 + (maxLogoW - renderW) / 2;
      const logoY = y + (headerCardH - renderH) / 2;

      doc.setFillColor(255, 255, 255);
      doc.roundedRect(marginX + 4, y + 5, maxLogoW + 2, maxLogoH + 2, 1.5, 1.5, 'F');
      doc.addImage(logoData.dataUrl, 'PNG', logoX, logoY, renderW, renderH);

      shopInfoX = marginX + logoAreaW + 5;
    } catch {
      shopInfoX = marginX + 6;
    }
  }

  // Shop Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text((shopName || '').toUpperCase(), shopInfoX, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  if (shopLocation) {
    doc.text(`Location: ${shopLocation}`, shopInfoX, y + 13.5);
  }
  const metaParts = [
    shopPhone ? `Tel: ${shopPhone}` : '',
    shopCr ? `CR: ${shopCr}` : '',
    shopVatNumber ? `VAT TRN: ${shopVatNumber}` : '',
  ].filter(Boolean);
  if (metaParts.length > 0) {
    doc.text(metaParts.join('   |   '), shopInfoX, y + (shopLocation ? 18.5 : 13.5));
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Statement Purpose: Verified Customer Sales, Item Quantities & Account Ledger',
    shopInfoX,
    y + 24
  );

  // Right Side Badge (Clean English only; no corrupted fonts)
  const badgeW = 54;
  const badgeH = 22;
  const badgeX = marginX + contentW - badgeW - 5;
  const badgeY = y + 6;

  doc.setFillColor(30, 41, 59);
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text('CUSTOMER STATEMENT', badgeX + badgeW / 2, badgeY + 6, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('ACCOUNT LEDGER', badgeX + badgeW / 2, badgeY + 12, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(new Date().toISOString().slice(0, 10), badgeX + badgeW / 2, badgeY + 17.5, {
    align: 'center',
  });

  y += headerCardH + 4;

  // 2. Customer Info Strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, 14, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('CUSTOMER NAME:', marginX + 4, y + 4.8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(customer.name, marginX + 32, y + 4.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('PHONE NUMBER:', marginX + 100, y + 4.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(customer.phone || 'N/A', marginX + 130, y + 4.8);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('CPR / ID NUMBER:', marginX + 4, y + 10.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(customer.cprNumber || 'N/A', marginX + 32, y + 10.2);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('STATEMENT PERIOD:', marginX + 100, y + 10.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(
    fromDate && toDate ? `${fromDate} to ${toDate}` : periodLabel,
    marginX + 130,
    y + 10.2
  );

  y += 18;

  // 3. Four Financial Summary Cards (Clean, readable, no tiny subtitles)
  const gap = 3;
  const cardW = (contentW - gap * 3) / 4;
  const cardH = 16;

  // Card 1: Total Purchases
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text('TOTAL PURCHASES', marginX + 3, y + 4.8);
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(formatBHD(totals.totalSales), marginX + 3, y + 11.5);

  // Card 2: Total Paid
  const c2X = marginX + cardW + gap;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(c2X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(6, 95, 70);
  doc.text('TOTAL PAID', c2X + 3, y + 4.8);
  doc.setFontSize(10.5);
  doc.text(formatBHD(totals.totalPaid), c2X + 3, y + 11.5);

  // Card 3: Advance Balance
  const c3X = marginX + (cardW + gap) * 2;
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(199, 210, 254);
  doc.roundedRect(c3X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(67, 56, 202);
  doc.text('ADVANCE BALANCE', c3X + 3, y + 4.8);
  doc.setFontSize(10.5);
  doc.text(formatBHD(totals.advanceBalance), c3X + 3, y + 11.5);

  // Card 4: Outstanding Due
  const c4X = marginX + (cardW + gap) * 3;
  const hasDue = totals.outstandingDue > 0;
  doc.setFillColor(hasDue ? 255 : 248, hasDue ? 241 : 250, hasDue ? 242 : 252);
  doc.setDrawColor(hasDue ? 254 : 226, hasDue ? 205 : 232, hasDue ? 211 : 240);
  doc.roundedRect(c4X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(hasDue ? 159 : 71, hasDue ? 18 : 85, hasDue ? 57 : 105);
  doc.text('OUTSTANDING DUE', c4X + 3, y + 4.8);
  doc.setFontSize(10.5);
  doc.text(formatBHD(totals.outstandingDue), c4X + 3, y + 11.5);

  y += cardH + 6;

  // 4. Sales Invoices Section with Line Items
  checkPageBreak(30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. SALES & INVOICE HISTORY (WITH ITEM BREAKDOWN)', marginX, y);
  y += 4;

  const saleTableCols = {
    doc: 28,
    date: 24,
    items: 66,
    total: 22,
    paid: 20,
    due: 22,
  };

  const renderSalesHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 6.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(51, 65, 85);

    let curX = marginX;
    doc.text('INVOICE #', curX + 1.5, y + 4.5);
    curX += saleTableCols.doc;
    doc.text('DATE & TIME', curX + 1.5, y + 4.5);
    curX += saleTableCols.date;
    doc.text('ITEM DESCRIPTION, QTY & RATE', curX + 1.5, y + 4.5);
    curX += saleTableCols.items;
    doc.text('TOTAL', curX + saleTableCols.total - 1.5, y + 4.5, { align: 'right' });
    curX += saleTableCols.total;
    doc.text('PAID', curX + saleTableCols.paid - 1.5, y + 4.5, { align: 'right' });
    curX += saleTableCols.paid;
    doc.text('DUE', curX + saleTableCols.due - 1.5, y + 4.5, { align: 'right' });

    y += 6.5;
  };

  renderSalesHeader();

  // Active vs Refunded Sales
  const activeSales = sales.filter((s) => s.status !== 'refunded');
  const refundedSales = sales.filter((s) => s.status === 'refunded');

  if (activeSales.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentW, 7, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('No active sales invoices recorded for this customer in the selected period.', marginX + 4, y + 4.5);
    y += 10;
  } else {
    activeSales.forEach((s, idx) => {
      const itemsList = s.items || [];
      const rowH = Math.max(8, itemsList.length * 3.8 + 4.5);
      checkPageBreak(rowH + 2);

      const isEven = idx % 2 === 0;
      doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.15);
      doc.rect(marginX, y, contentW, rowH, 'FD');

      let curX = marginX;

      // Invoice #
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(30, 58, 138); // blue-900
      doc.text(s.invoiceNumber || `INV-${s.id.slice(-6)}`, curX + 1.5, y + 4.2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(100, 116, 139);
      doc.text((s.paymentMethod || 'cash').toUpperCase(), curX + 1.5, y + 7.5);
      curX += saleTableCols.doc;

      // Date
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      const dtStr = (s.date || s.createdAt || '').replace('T', ' ').slice(0, 16);
      doc.text(dtStr, curX + 1.5, y + 4.5);
      curX += saleTableCols.date;

      // Items list with clean ASCII dash (no corrupted bullets)
      let itemY = y + 4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(15, 23, 42);

      if (itemsList.length === 0) {
        doc.text('General Sale', curX + 1.5, itemY);
      } else {
        itemsList.forEach((it) => {
          const qty = it.quantity || 1;
          const rate = it.unitPrice || 0;
          const name = (it.productName || 'Item').slice(0, 30);
          doc.text(`- ${name} [${qty}x @ ${formatBHD(rate)}]`, curX + 1.5, itemY);
          itemY += 3.8;
        });
      }
      curX += saleTableCols.items;

      // Invoice Total
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(formatBHD(s.grandTotal || 0), curX + saleTableCols.total - 1.5, y + 4.5, {
        align: 'right',
      });
      curX += saleTableCols.total;

      // Paid
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(16, 185, 129);
      doc.text(formatBHD(s.paidAmount || 0), curX + saleTableCols.paid - 1.5, y + 4.5, {
        align: 'right',
      });
      curX += saleTableCols.paid;

      // Due
      const due = s.dueAmount || 0;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(due > 0 ? 225 : 100, due > 0 ? 29 : 116, due > 0 ? 72 : 139);
      doc.text(formatBHD(due), curX + saleTableCols.due - 1.5, y + 4.5, {
        align: 'right',
      });

      y += rowH;
    });

    y += 5;
  }

  // 5. Refunded Transactions Section (if any exist)
  if (refundedSales.length > 0) {
    checkPageBreak(20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(159, 18, 57);
    doc.text(`REFUNDED INVOICES (${refundedSales.length}) - EXCLUDED FROM SALES TOTALS`, marginX, y);
    y += 3.5;

    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(254, 205, 211);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 5.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(159, 18, 57);

    doc.text('INVOICE #', marginX + 2, y + 3.8);
    doc.text('DATE', marginX + 38, y + 3.8);
    doc.text('REFUND REASON / PARTICULARS', marginX + 75, y + 3.8);
    doc.text('REFUNDED AMOUNT', marginX + contentW - 2, y + 3.8, { align: 'right' });

    y += 5.5;

    refundedSales.forEach((r) => {
      checkPageBreak(6);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(254, 205, 211);
      doc.rect(marginX, y, contentW, 5.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(159, 18, 57);
      doc.text(r.invoiceNumber, marginX + 2, y + 3.8);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text((r.date || r.createdAt || '').slice(0, 10), marginX + 38, y + 3.8);
      doc.text('Goods returned to store / Invoice reversed', marginX + 75, y + 3.8);

      doc.setFont('helvetica', 'bold');
      doc.text(`-${formatBHD(r.grandTotal)}`, marginX + contentW - 2, y + 3.8, { align: 'right' });

      y += 5.5;
    });

    y += 5;
  }

  // 6. Direct Payment Receipts Section
  const validReceipts = payments.filter((p) => p.type !== 'refund');
  if (validReceipts.length > 0) {
    checkPageBreak(25);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('2. PAYMENT RECEIPTS & SETTLEMENT VOUCHERS', marginX, y);
    y += 3.5;

    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(51, 65, 85);

    doc.text('RECEIPT #', marginX + 2, y + 4.2);
    doc.text('DATE', marginX + 38, y + 4.2);
    doc.text('PAYMENT METHOD', marginX + 72, y + 4.2);
    doc.text('REMARKS', marginX + 112, y + 4.2);
    doc.text('AMOUNT PAID', marginX + contentW - 2, y + 4.2, { align: 'right' });

    y += 6;

    validReceipts.forEach((p) => {
      checkPageBreak(6);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, 6, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(30, 58, 138);
      doc.text(p.voucherNo || `RCPT-${p.id.slice(-6)}`, marginX + 2, y + 4);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text((p.date || '').slice(0, 16), marginX + 38, y + 4);
      doc.text((p.paymentMethod || 'cash').toUpperCase(), marginX + 72, y + 4);
      doc.text((p.notes || '-').slice(0, 32), marginX + 112, y + 4);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(16, 185, 129);
      doc.text(`+${formatBHD(p.amount)}`, marginX + contentW - 2, y + 4, { align: 'right' });

      y += 6;
    });

    y += 5;
  }

  // 7. Advance Adjustments Section
  if (advances.length > 0) {
    checkPageBreak(25);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('3. CUSTOMER ADVANCE DEPOSITS & DEDUCTIONS', marginX, y);
    y += 3.5;

    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(51, 65, 85);

    doc.text('REFERENCE #', marginX + 2, y + 4.2);
    doc.text('DATE', marginX + 38, y + 4.2);
    doc.text('ADJUSTMENT TYPE', marginX + 72, y + 4.2);
    doc.text('AMOUNT', marginX + 125, y + 4.2, { align: 'right' });
    doc.text('APPLIED INVOICE / NOTES', marginX + 132, y + 4.2);

    y += 6;

    advances.forEach((adv) => {
      checkPageBreak(6);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, 6, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(67, 56, 202);
      doc.text(adv.invoiceNumber || `ADV-${adv.id.slice(-6)}`, marginX + 2, y + 4);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text((adv.date || adv.createdAt || '').slice(0, 10), marginX + 38, y + 4);

      const typeLabel =
        adv.type === 'deposit'
          ? 'Deposit (+)'
          : adv.type === 'deduction'
          ? 'Applied on Invoice (-)'
          : adv.type === 'refund'
          ? 'Refunded (-)'
          : 'Adjustment';
      doc.text(typeLabel, marginX + 72, y + 4);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(adv.type === 'deposit' ? 5 : 225, adv.type === 'deposit' ? 150 : 29, adv.type === 'deposit' ? 105 : 72);
      doc.text(`${adv.type === 'deposit' ? '+' : '-'}${formatBHD(adv.amount)}`, marginX + 125, y + 4, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text((adv.notes || (adv.invoiceNumber ? `Applied to Inv ${adv.invoiceNumber}` : '-')).slice(0, 32), marginX + 132, y + 4);

      y += 6;
    });

    y += 5;
  }

  // ==========================================
  // 8. STATEMENT RECONCILIATION & SIGNATURES
  // ==========================================
  checkPageBreak(34);
  const reconCardH = 26;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, reconCardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('STATEMENT RECONCILIATION SUMMARY', marginX + 4, y + 5.5);

  const directPaidVal = Math.max(0, totals.totalPaid - (totals.advanceApplied || 0));
  const advanceAppliedVal = totals.advanceApplied || 0;
  const periodDueVal = Math.max(0, totals.totalSales - totals.totalPaid);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text('(+) Total Invoiced Purchases:', marginX + 4, y + 10.5);
  doc.text('(-) Less: Normal Sales Payments:', marginX + 4, y + 15);
  doc.text('(-) Less: Advance Funds Applied:', marginX + 4, y + 19.5);
  doc.text('(=) Period Net Invoice Due:', marginX + 4, y + 24);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(formatBHD(totals.totalSales), marginX + 90, y + 10.5, { align: 'right' });
  doc.setTextColor(16, 185, 129);
  doc.text(`-${formatBHD(directPaidVal)}`, marginX + 90, y + 15, { align: 'right' });
  doc.setTextColor(67, 56, 202);
  doc.text(`-${formatBHD(advanceAppliedVal)}`, marginX + 90, y + 19.5, { align: 'right' });
  doc.setTextColor(periodDueVal > 0 ? 225 : 71, periodDueVal > 0 ? 29 : 85, periodDueVal > 0 ? 72 : 105);
  doc.text(formatBHD(periodDueVal), marginX + 90, y + 24, { align: 'right' });

  // Right Side Dark Highlight Card
  const darkCardW = contentW - 98;
  const darkCardX = marginX + contentW - darkCardW - 3;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(darkCardX, y + 3, darkCardW, 20, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text('ACTUAL OUTSTANDING DUE:', darkCardX + 4, y + 7.5);
  doc.setFontSize(12);
  doc.setTextColor(totals.outstandingDue > 0 ? 255 : 52, totals.outstandingDue > 0 ? 255 : 211, totals.outstandingDue > 0 ? 255 : 153);
  doc.text(formatBHD(totals.outstandingDue), darkCardX + 4, y + 14.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Available Advance Balance: ${formatBHD(totals.advanceBalance)}`, darkCardX + 4, y + 19);

  y += reconCardH + 6;

  // Signatures
  checkPageBreak(22);
  const sigW = (contentW - 14) / 2;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(marginX, y + 11, marginX + sigW, y + 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text('PREPARED & VERIFIED BY (Shop Staff / Cashier):', marginX, y + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Name: ${generatedByName}   |   Date: ${new Date().toISOString().slice(0, 10)}`, marginX, y + 15);

  const sig2X = marginX + sigW + 14;
  doc.line(sig2X, y + 11, sig2X + sigW, y + 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text('CUSTOMER ACKNOWLEDGEMENT & SIGNATURE:', sig2X, y + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Customer Name: ${customer.name}   |   Date: ____________`, sig2X, y + 15);

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `QUICK BILL POS - Customer Account Statement  |  Client: ${customer.name}  |  Page ${i} of ${totalPages}`,
      marginX,
      pageH - 7
    );
    doc.text(
      `Generated: ${new Date().toLocaleString()} (Verified)`,
      pageW - marginX,
      pageH - 7,
      { align: 'right' }
    );
  }

  return doc;
}

export async function downloadCustomerStatementPdf(
  params: CustomerStatementPdfParams,
  filename?: string
): Promise<void> {
  const doc = await generateCustomerStatementPdf(params);
  const safeCustomerName = (params.customer.name || 'Customer').replace(/[\s/\\:]+/g, '_');
  const safeName =
    filename ||
    `Customer_Statement_${safeCustomerName}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(safeName);
}

// ==========================================
// 2. SUPPLIER STATEMENT PDF GENERATOR
// ==========================================
export async function generateSupplierStatementPdf(
  params: SupplierStatementPdfParams
): Promise<jsPDF> {
  const {
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    logoUrl,
    supplier,
    fromDate,
    toDate,
    periodLabel = 'All Historical Transactions',
    generatedByName = 'Shop Administrator',
    purchases,
    payments,
    totals,
  } = params;

  const logoData = await loadLogoAsPng(logoUrl);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 182mm
  let y = 14;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageH - 18) {
      doc.addPage();
      y = 16;
    }
  };

  const supName = supplier.companyName || supplier.name || 'Vendor';

  // Header Banner
  const headerCardH = 34;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, y, contentW, headerCardH, 2.5, 2.5, 'F');

  let shopInfoX = marginX + 6;
  const logoAreaW = 32;

  if (logoData) {
    try {
      const maxLogoW = 28;
      const maxLogoH = 22;
      const aspect = logoData.width / logoData.height;
      let renderW = maxLogoW;
      let renderH = maxLogoW / aspect;
      if (renderH > maxLogoH) {
        renderH = maxLogoH;
        renderW = maxLogoH * aspect;
      }
      const logoX = marginX + 5 + (maxLogoW - renderW) / 2;
      const logoY = y + (headerCardH - renderH) / 2;

      doc.setFillColor(255, 255, 255);
      doc.roundedRect(marginX + 4, y + 5, maxLogoW + 2, maxLogoH + 2, 1.5, 1.5, 'F');
      doc.addImage(logoData.dataUrl, 'PNG', logoX, logoY, renderW, renderH);

      shopInfoX = marginX + logoAreaW + 5;
    } catch {
      shopInfoX = marginX + 6;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text((shopName || '').toUpperCase(), shopInfoX, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  if (shopLocation) {
    doc.text(`Location: ${shopLocation}`, shopInfoX, y + 13.5);
  }
  const metaParts = [
    shopPhone ? `Tel: ${shopPhone}` : '',
    shopCr ? `CR: ${shopCr}` : '',
    shopVatNumber ? `VAT TRN: ${shopVatNumber}` : '',
  ].filter(Boolean);
  if (metaParts.length > 0) {
    doc.text(metaParts.join('   |   '), shopInfoX, y + (shopLocation ? 18.5 : 13.5));
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Statement Purpose: Verified Supplier Purchase Bills, Item Breakdown & Payable Ledger',
    shopInfoX,
    y + 24
  );

  // Right Side Badge (Clean English; no corrupted characters)
  const badgeW = 54;
  const badgeH = 22;
  const badgeX = marginX + contentW - badgeW - 5;
  const badgeY = y + 6;

  doc.setFillColor(30, 41, 59);
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(250, 204, 21);
  doc.text('SUPPLIER STATEMENT', badgeX + badgeW / 2, badgeY + 6, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('VENDOR LEDGER', badgeX + badgeW / 2, badgeY + 12, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(new Date().toISOString().slice(0, 10), badgeX + badgeW / 2, badgeY + 17.5, {
    align: 'center',
  });

  y += headerCardH + 4;

  // Supplier Info Strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, 14, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('SUPPLIER / VENDOR:', marginX + 4, y + 4.8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(supName, marginX + 34, y + 4.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('PHONE / MOBILE:', marginX + 100, y + 4.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(supplier.phone || 'N/A', marginX + 130, y + 4.8);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('CR / CPR NUMBER:', marginX + 4, y + 10.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(supplier.crNumber || supplier.cprNumber || 'N/A', marginX + 34, y + 10.2);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('STATEMENT PERIOD:', marginX + 100, y + 10.2);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(
    fromDate && toDate ? `${fromDate} to ${toDate}` : periodLabel,
    marginX + 130,
    y + 10.2
  );

  y += 18;

  // 3 Summary Cards
  const supCardGap = 4;
  const supCardW = (contentW - supCardGap * 2) / 3;
  const supCardH = 16;

  // Total Purchases
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, supCardW, supCardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text('TOTAL PURCHASES', marginX + 3, y + 4.8);
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(formatBHD(totals.totalPurchases), marginX + 3, y + 11.5);

  // Total Paid
  const sc2X = marginX + supCardW + supCardGap;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(sc2X, y, supCardW, supCardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(6, 95, 70);
  doc.text('TOTAL DISBURSED & PAID', sc2X + 3, y + 4.8);
  doc.setFontSize(10.5);
  doc.text(formatBHD(totals.totalPaid), sc2X + 3, y + 11.5);

  // Outstanding Due
  const sc3X = marginX + (supCardW + supCardGap) * 2;
  const hasSupDue = totals.outstandingDue > 0;
  doc.setFillColor(hasSupDue ? 255 : 248, hasSupDue ? 241 : 250, hasSupDue ? 242 : 252);
  doc.setDrawColor(hasSupDue ? 254 : 226, hasSupDue ? 205 : 232, hasSupDue ? 211 : 240);
  doc.roundedRect(sc3X, y, supCardW, supCardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(hasSupDue ? 159 : 71, hasSupDue ? 18 : 85, hasSupDue ? 57 : 105);
  doc.text('OUTSTANDING BALANCE DUE', sc3X + 3, y + 4.8);
  doc.setFontSize(10.5);
  doc.text(formatBHD(totals.outstandingDue), sc3X + 3, y + 11.5);

  y += supCardH + 6;

  // Purchase Bills Table
  checkPageBreak(30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. PURCHASE BILLS & PROCURED INVENTORY (WITH ITEM BREAKDOWN)', marginX, y);
  y += 4;

  const purTableCols = {
    doc: 28,
    date: 24,
    items: 66,
    total: 22,
    paid: 20,
    due: 22,
  };

  const renderPurchasesHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 6.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(51, 65, 85);

    let curX = marginX;
    doc.text('PO / BILL #', curX + 1.5, y + 4.5);
    curX += purTableCols.doc;
    doc.text('BILL DATE', curX + 1.5, y + 4.5);
    curX += purTableCols.date;
    doc.text('PRODUCT DESCRIPTION, QTY & COST', curX + 1.5, y + 4.5);
    curX += purTableCols.items;
    doc.text('TOTAL', curX + purTableCols.total - 1.5, y + 4.5, { align: 'right' });
    curX += purTableCols.total;
    doc.text('PAID', curX + purTableCols.paid - 1.5, y + 4.5, { align: 'right' });
    curX += purTableCols.paid;
    doc.text('DUE', curX + purTableCols.due - 1.5, y + 4.5, { align: 'right' });

    y += 6.5;
  };

  renderPurchasesHeader();

  if (purchases.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentW, 7, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('No purchase bills recorded for this supplier in the selected period.', marginX + 4, y + 4.5);
    y += 10;
  } else {
    purchases.forEach((p, idx) => {
      const itemsList = p.items || [];
      const rowH = Math.max(8, itemsList.length * 3.8 + 4.5);
      checkPageBreak(rowH + 2);

      const isEven = idx % 2 === 0;
      doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.15);
      doc.rect(marginX, y, contentW, rowH, 'FD');

      let curX = marginX;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(30, 58, 138);
      doc.text(p.purchaseNumber || `PO-${p.id.slice(-6)}`, curX + 1.5, y + 4.2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(100, 116, 139);
      doc.text((p.paymentStatus || 'received').toUpperCase(), curX + 1.5, y + 7.5);
      curX += purTableCols.doc;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      const dtStr = (p.date || p.createdAt || '').replace('T', ' ').slice(0, 16);
      doc.text(dtStr, curX + 1.5, y + 4.5);
      curX += purTableCols.date;

      let itemY = y + 4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(15, 23, 42);

      if (itemsList.length === 0) {
        doc.text('General Inventory Purchase', curX + 1.5, itemY);
      } else {
        itemsList.forEach((it) => {
          const qty = it.quantity || 1;
          const cost = it.costPrice || it.unitPrice || 0;
          const name = (it.productName || it.name || 'Product').slice(0, 30);
          doc.text(`- ${name} [${qty}x @ ${formatBHD(cost)}]`, curX + 1.5, itemY);
          itemY += 3.8;
        });
      }
      curX += purTableCols.items;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(formatBHD(p.grandTotal || 0), curX + purTableCols.total - 1.5, y + 4.5, {
        align: 'right',
      });
      curX += purTableCols.total;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(16, 185, 129);
      doc.text(formatBHD(p.paidAmount || 0), curX + purTableCols.paid - 1.5, y + 4.5, {
        align: 'right',
      });
      curX += purTableCols.paid;

      const due = p.dueAmount ?? Math.max(0, (p.grandTotal || 0) - (p.paidAmount || 0));
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(due > 0 ? 225 : 100, due > 0 ? 29 : 116, due > 0 ? 72 : 139);
      doc.text(formatBHD(due), curX + purTableCols.due - 1.5, y + 4.5, {
        align: 'right',
      });

      y += rowH;
    });

    y += 5;
  }

  // Supplier Payments Log
  if (payments.length > 0) {
    checkPageBreak(25);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('2. DISBURSED PAYMENTS & SETTLEMENT RECEIPTS', marginX, y);
    y += 3.5;

    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(51, 65, 85);

    doc.text('VOUCHER #', marginX + 2, y + 4.2);
    doc.text('DATE', marginX + 38, y + 4.2);
    doc.text('PAYMENT METHOD', marginX + 72, y + 4.2);
    doc.text('REMARKS', marginX + 112, y + 4.2);
    doc.text('AMOUNT DISBURSED', marginX + contentW - 2, y + 4.2, { align: 'right' });

    y += 6;

    payments.forEach((p) => {
      checkPageBreak(6);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, 6, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(30, 58, 138);
      doc.text(p.voucherNo || `VCHR-${p.id.slice(-6)}`, marginX + 2, y + 4);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text((p.date || '').slice(0, 16), marginX + 38, y + 4);
      doc.text((p.paymentMethod || 'bank_transfer').replace('_', ' ').toUpperCase(), marginX + 72, y + 4);
      doc.text((p.notes || '-').slice(0, 32), marginX + 112, y + 4);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(16, 185, 129);
      doc.text(`+${formatBHD(p.amount)}`, marginX + contentW - 2, y + 4, { align: 'right' });

      y += 6;
    });

    y += 5;
  }

  // Reconciliation Box
  checkPageBreak(30);
  const reconCardH = 22;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, reconCardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('STATEMENT RECONCILIATION SUMMARY', marginX + 4, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text('(+) Total Invoiced Purchases:', marginX + 4, y + 10.5);
  doc.text('(-) Less: Total Amount Disbursed & Paid:', marginX + 4, y + 15.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(formatBHD(totals.totalPurchases), marginX + 90, y + 10.5, { align: 'right' });
  doc.setTextColor(16, 185, 129);
  doc.text(`-${formatBHD(totals.totalPaid)}`, marginX + 90, y + 15.5, { align: 'right' });

  // Dark Highlight Card
  const darkCardW = contentW - 98;
  const darkCardX = marginX + contentW - darkCardW - 3;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(darkCardX, y + 2.5, darkCardW, 17, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(250, 204, 21);
  doc.text('CURRENT OUTSTANDING VENDOR DUE:', darkCardX + 4, y + 7.5);
  doc.setFontSize(12);
  doc.setTextColor(totals.outstandingDue > 0 ? 255 : 52, totals.outstandingDue > 0 ? 255 : 211, totals.outstandingDue > 0 ? 255 : 153);
  doc.text(formatBHD(totals.outstandingDue), darkCardX + 4, y + 14.5);

  y += reconCardH + 6;

  // Signatures
  checkPageBreak(22);
  const sigW = (contentW - 14) / 2;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(marginX, y + 11, marginX + sigW, y + 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text('PREPARED & VERIFIED BY (Shop Staff / Accountant):', marginX, y + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Name: ${generatedByName}   |   Date: ${new Date().toISOString().slice(0, 10)}`, marginX, y + 15);

  const sig2X = marginX + sigW + 14;
  doc.line(sig2X, y + 11, sig2X + sigW, y + 11);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text('SUPPLIER AUTHORIZATION & OFFICIAL STAMP:', sig2X, y + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Vendor: ${supName}   |   Date: ____________`, sig2X, y + 15);

  // Footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `QUICK BILL POS - Supplier Account Statement  |  Vendor: ${supName}  |  Page ${i} of ${totalPages}`,
      marginX,
      pageH - 7
    );
    doc.text(
      `Generated: ${new Date().toLocaleString()} (Verified)`,
      pageW - marginX,
      pageH - 7,
      { align: 'right' }
    );
  }

  return doc;
}

export async function downloadSupplierStatementPdf(
  params: SupplierStatementPdfParams,
  filename?: string
): Promise<void> {
  const doc = await generateSupplierStatementPdf(params);
  const safeName =
    filename ||
    `Supplier_Statement_${(params.supplier.companyName || params.supplier.name || 'Vendor').replace(/[\s/\\:]+/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(safeName);
}

// ==========================================
// 3. ITEM TRANSACTION STATEMENT PDF GENERATOR
// ==========================================
export interface ItemTransactionStatementPdfParams {
  shopName: string;
  shopLocation?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVatNumber?: string;
  logoUrl?: string;
  product: {
    id: string;
    name: string;
    sku?: string;
    barcode?: string;
    category?: string;
    brand?: string;
    unit?: string;
    sellingPrice: number | null;
    purchasePrice: number | null;
    stock: number;
    stockValue: number;
    ownershipLabel?: string;
    shopOwnedStock?: number;
    consignmentStock?: number;
  };
  batches?: Array<{
    id?: string;
    sourceType: string;
    ownershipType?: 'shop_owned' | 'consignment';
    supplierName?: string;
    referenceNumber?: string;
    receivedAt: string;
    unitCost: number;
    initialQuantity: number;
    remainingQuantity: number;
    vatApplicable?: boolean;
    vatRate?: number;
    purchaseVatPerUnit?: number;
    totalPurchaseVat?: number;
    notes?: string;
  }>;
  entries: Array<{
    dateTime: string;
    transactionTypeLabel: string;
    transactionType: string;
    referenceNumber: string;
    party: string;
    quantity: number;
    stockChange: number;
    price?: number;
    costPrice?: number;
    salePrice?: number;
    profit?: number;
    total?: number;
    totalCost?: number;
    totalRevenue?: number;
    isRefunded?: boolean;
    batchSummary?: string;
    stockAfter?: number;
    notes?: string;
    operator?: string;
    ownershipType?: 'shop_owned' | 'consignment';
    vatApplicable?: boolean;
    vatRate?: number;
    vatAmount?: number;
  }>;
  summary: {
    totalSalesQty: number;
    grossSalesQty?: number;
    totalSalesCount: number;
    totalSalesAmount: number;
    grossSalesAmount?: number;
    totalCogs?: number;
    totalProfit?: number;
    profitPerPiece?: number;
    currentUnitCost?: number | null;
    currentSellingPrice?: number | null;
    expectedProfitPerPiece?: number | null;
    expectedProfitMargin?: number | null;
    totalPurchasesQty: number;
    totalPurchasesCount: number;
    totalPurchasesAmount: number;
    totalPurchaseExclVat?: number;
    totalPurchaseVat?: number;
    totalPurchaseInclVat?: number;
    salesVatTotal?: number;
    totalAdjustmentsCount: number;
    totalAdjustmentsInQty: number;
    totalAdjustmentsOutQty: number;
    totalReturnsQty: number;
    totalReturnsAmount?: number;
    currentStock: number;
    shopOwnedRemainingQty?: number;
    consignmentRemainingQty?: number;
    itemOwnership?: 'shop_owned' | 'consignment' | 'mixed';
    currentStockValue: number;
  };
  generatedByName?: string;
  filterLabel?: string;
}

export async function generateItemTransactionStatementPdf(
  params: ItemTransactionStatementPdfParams
): Promise<jsPDF> {
  const {
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    logoUrl,
    product,
    batches = [],
    entries,
    summary,
    generatedByName = 'Inventory Controller',
    filterLabel = 'All Recorded Transactions',
  } = params;

  const logoData = await loadLogoAsPng(logoUrl);
  const reportTimestamp = getBahrainNowDateTimeFull();
  const reportDateOnly = getBahrainNowDate();
  const unitLabel = product.unit || 'pcs';

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 297;
  const pageH = 210;
  const marginX = 10;
  const contentW = pageW - marginX * 2; // 277mm
  let y = 10;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageH - 15) {
      doc.addPage();
      y = 11;
      return true;
    }
    return false;
  };

  // Resolve Expected Profit numbers strictly (show N/A when unavailable)
  const resolvedUnitCost: number | null =
    summary.currentUnitCost !== undefined
      ? summary.currentUnitCost
      : typeof product.purchasePrice === 'number' && product.purchasePrice > 0
      ? Number(product.purchasePrice.toFixed(3))
      : null;

  const resolvedSellingPrice: number | null =
    summary.currentSellingPrice !== undefined
      ? summary.currentSellingPrice
      : typeof product.sellingPrice === 'number' && product.sellingPrice > 0
      ? Number(product.sellingPrice.toFixed(3))
      : null;

  const resolvedExpectedProfitPerPiece: number | null =
    summary.expectedProfitPerPiece !== undefined
      ? summary.expectedProfitPerPiece
      : resolvedUnitCost !== null && resolvedSellingPrice !== null
      ? Number((resolvedSellingPrice - resolvedUnitCost).toFixed(3))
      : null;

  const resolvedExpectedMargin: number | null =
    summary.expectedProfitMargin !== undefined
      ? summary.expectedProfitMargin
      : resolvedExpectedProfitPerPiece !== null &&
        resolvedSellingPrice !== null &&
        resolvedSellingPrice > 0
      ? Number(((resolvedExpectedProfitPerPiece / resolvedSellingPrice) * 100).toFixed(2))
      : null;

  const totalReturnsQty = summary.totalReturnsQty || 0;
  const totalReturnsAmount = Number((summary.totalReturnsAmount || 0).toFixed(3));
  const netSalesQty = summary.totalSalesQty || 0;
  const netSalesAmount = Number((summary.totalSalesAmount || 0).toFixed(3));
  const grossSalesQty = summary.grossSalesQty ?? netSalesQty + totalReturnsQty;
  const grossSalesAmount = Number(
    (summary.grossSalesAmount ?? netSalesAmount + totalReturnsAmount).toFixed(3)
  );
  const realizedProfit = Number((summary.totalProfit || 0).toFixed(3));
  const realizedProfitPerPiece = Number((summary.profitPerPiece || 0).toFixed(3));
  const currentStockQty = summary.currentStock ?? product.stock ?? 0;
  const currentStockVal = Number((summary.currentStockValue ?? product.stockValue ?? 0).toFixed(3));

  // 1. TOP HEADER BANNER
  const headerCardH = 26;
  doc.setFillColor(15, 23, 42); // slate-900
  doc.roundedRect(marginX, y, contentW, headerCardH, 2.2, 2.2, 'F');

  let shopInfoX = marginX + 6;
  const logoAreaW = 26;

  if (logoData) {
    try {
      const maxLogoW = 22;
      const maxLogoH = 18;
      const aspect = logoData.width / logoData.height;
      let renderW = maxLogoW;
      let renderH = maxLogoW / aspect;
      if (renderH > maxLogoH) {
        renderH = maxLogoH;
        renderW = maxLogoH * aspect;
      }
      const logoX = marginX + 3.5 + (maxLogoW - renderW) / 2;
      const logoY = y + (headerCardH - renderH) / 2;

      doc.setFillColor(255, 255, 255);
      doc.roundedRect(marginX + 2.5, y + 3, maxLogoW + 2, maxLogoH + 2, 1.5, 1.5, 'F');
      doc.addImage(logoData.dataUrl, 'PNG', logoX, logoY, renderW, renderH);

      shopInfoX = marginX + logoAreaW + 5;
    } catch {
      shopInfoX = marginX + 6;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text((shopName || '').toUpperCase(), shopInfoX, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  if (shopLocation) {
    doc.text(`Location: ${shopLocation}`, shopInfoX, y + 13.5);
  }
  const metaParts = [
    shopPhone ? `Tel: ${shopPhone}` : '',
    shopCr ? `CR: ${shopCr}` : '',
    shopVatNumber ? `VAT TRN: ${shopVatNumber}` : '',
  ].filter(Boolean);
  if (metaParts.length > 0) {
    doc.text(metaParts.join('   |   '), shopInfoX, y + (shopLocation ? 18.2 : 13.5));
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(
    'Verified Inventory Audit: Expected Profit, Realized FIFO Profit, Cost Batches & Stock Movement Ledger',
    shopInfoX,
    y + 22.8
  );

  // Right Side Report Title Badge
  const badgeW = 78;
  const badgeH = 19;
  const badgeX = marginX + contentW - badgeW - 4;
  const badgeY = y + 3.5;

  doc.setFillColor(30, 41, 59);
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text('ITEM HISTORY & STOCK STATEMENT', badgeX + badgeW / 2, badgeY + 7, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(226, 232, 240);
  doc.text(`Generated (UTC+3): ${reportTimestamp}`, badgeX + badgeW / 2, badgeY + 12.2, {
    align: 'center',
  });
  doc.setFontSize(6.3);
  doc.setTextColor(148, 163, 184);
  doc.text(`Currency: BHD (3 Decimals)`, badgeX + badgeW / 2, badgeY + 16.5, {
    align: 'center',
  });

  y += headerCardH + 3;

  const ownershipTag =
    product.ownershipLabel ||
    (summary.itemOwnership === 'mixed'
      ? 'Mixed (Shop-Owned + Consignment)'
      : summary.itemOwnership === 'consignment'
      ? 'Consignment'
      : 'Shop-Owned');
  const shopOwnedQty = summary.shopOwnedRemainingQty ?? product.shopOwnedStock ?? product.stock ?? 0;
  const consignmentQty = summary.consignmentRemainingQty ?? product.consignmentStock ?? 0;
  const purchaseVatTotal = Number((summary.totalPurchaseVat || 0).toFixed(3));
  const salesVatTotal = Number((summary.salesVatTotal || 0).toFixed(3));

  // 2. ITEM INFORMATION CARD
  const itemCardH = 19.5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, itemCardH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  const truncatedItemName = product.name.length > 68 ? `${product.name.slice(0, 68)}...` : product.name;
  doc.text(`${truncatedItemName}  [${ownershipTag}]`, marginX + 4, y + 6.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Barcode: ${product.barcode || 'N/A'}    |    SKU: ${product.sku || 'N/A'}    |    Category: ${product.category || 'General'}    |    Unit: ${unitLabel}`,
    marginX + 4,
    y + 11.4
  );
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Scope: ${filterLabel}    |    Purchase VAT: ${formatBHD(purchaseVatTotal)}    |    Sales VAT: ${formatBHD(salesVatTotal)}`,
    marginX + 4,
    y + 16.0
  );

  // Right block in Item Info Card
  const infoRightX = marginX + contentW - 88;
  doc.setDrawColor(226, 232, 240);
  doc.line(infoRightX - 4, y + 2.5, infoRightX - 4, y + itemCardH - 2.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(15, 118, 110);
  doc.text('REMAINING STOCK:', infoRightX, y + 6.2);
  doc.setFontSize(8.5);
  const stockSplitLabel =
    summary.itemOwnership === 'mixed' || consignmentQty > 0
      ? `Shop: ${shopOwnedQty} | Consign: ${consignmentQty}`
      : `${currentStockQty} ${unitLabel}`;
  doc.text(stockSplitLabel, marginX + contentW - 4, y + 6.2, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Prepared By: ${generatedByName}`, infoRightX, y + 11.4);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(reportTimestamp, infoRightX, y + 16.0);

  y += itemCardH + 3;

  // 3. TWO-PANEL SUMMARY SECTION (Expected Profit vs Actual Stock & Sales)
  const panelGap = 4;
  const leftPanelW = 92;
  const rightPanelW = contentW - leftPanelW - panelGap; // 181mm
  const summaryPanelH = 33;

  // LEFT PANEL: EXPECTED PROFIT (PRE-SALE / CONFIGURED MARGIN)
  doc.setFillColor(245, 243, 255); // violet-50
  doc.setDrawColor(196, 181, 253); // violet-300
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, leftPanelW, summaryPanelH, 1.5, 1.5, 'FD');

  doc.setFillColor(67, 56, 202); // indigo-700
  doc.roundedRect(marginX, y, leftPanelW, 6, 1.5, 1.5, 'F');
  doc.rect(marginX, y + 3, leftPanelW, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  doc.text('EXPECTED PROFIT (PRE-SALE ESTIMATE)', marginX + 3.5, y + 4.2);

  const expRows: Array<{ label: string; value: string; bold?: boolean; color?: [number, number, number] }> = [
    {
      label: 'Current Purchase / Unit Cost:',
      value: resolvedUnitCost !== null ? formatBHD(resolvedUnitCost) : 'N/A',
    },
    {
      label: 'Current Selling Price / Pc:',
      value: resolvedSellingPrice !== null ? formatBHD(resolvedSellingPrice) : 'N/A',
    },
    {
      label: 'Expected Profit Per Piece:',
      value:
        resolvedExpectedProfitPerPiece !== null
          ? `${formatBHD(resolvedExpectedProfitPerPiece)} / pc`
          : 'N/A',
      bold: true,
      color:
        resolvedExpectedProfitPerPiece === null
          ? [100, 116, 139]
          : resolvedExpectedProfitPerPiece >= 0
          ? [22, 101, 52]
          : [185, 28, 28],
    },
    {
      label: 'Expected Profit Margin (%):',
      value: resolvedExpectedMargin !== null ? `${resolvedExpectedMargin.toFixed(2)}%` : 'N/A',
      bold: true,
      color:
        resolvedExpectedMargin === null
          ? [100, 116, 139]
          : resolvedExpectedMargin >= 0
          ? [67, 56, 202]
          : [185, 28, 28],
    },
  ];

  expRows.forEach((row, idx) => {
    const ry = y + 10.8 + idx * 5.1;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(51, 65, 85);
    doc.text(row.label, marginX + 3.5, ry);

    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setFontSize(7.1);
    if (row.color) {
      doc.setTextColor(row.color[0], row.color[1], row.color[2]);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(row.value, marginX + leftPanelW - 3.5, ry, { align: 'right' });
  });

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(5.7);
  doc.setTextColor(100, 116, 139);
  doc.text('Based on Selling Price - Current Cost (separate from FIFO profit)', marginX + 3.5, y + 31);

  // RIGHT PANEL: ACTUAL STOCK, SALES & REALIZED FIFO PROFIT
  const rightPanelX = marginX + leftPanelW + panelGap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(rightPanelX, y, rightPanelW, summaryPanelH, 1.5, 1.5, 'FD');

  doc.setFillColor(30, 41, 59); // slate-800
  doc.roundedRect(rightPanelX, y, rightPanelW, 6, 1.5, 1.5, 'F');
  doc.rect(rightPanelX, y + 3, rightPanelW, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  doc.text('ACTUAL STOCK, SALES & REALIZED FIFO PROFIT SUMMARY', rightPanelX + 3.5, y + 4.2);

  const subColW = rightPanelW / 3;
  // Vertical dividers inside Right Panel
  doc.setDrawColor(226, 232, 240);
  doc.line(rightPanelX + subColW, y + 7, rightPanelX + subColW, y + summaryPanelH - 2);
  doc.line(rightPanelX + subColW * 2, y + 7, rightPanelX + subColW * 2, y + summaryPanelH - 2);

  const actualCols: Array<
    Array<{ label: string; value: string; bold?: boolean; color?: [number, number, number] }>
  > = [
    [
      { label: 'Total Purchased Qty:', value: `${summary.totalPurchasesQty} ${unitLabel}` },
      { label: 'Total Sold Qty (Gross):', value: `${grossSalesQty} ${unitLabel}` },
      {
        label: 'Total Returned Qty:',
        value: `${totalReturnsQty} ${unitLabel}`,
        color: totalReturnsQty > 0 ? [185, 28, 28] : [71, 85, 105],
      },
      { label: 'Net Sold Qty:', value: `${netSalesQty} ${unitLabel}`, bold: true },
    ],
    [
      {
        label: 'Current Remaining Stock:',
        value: `${currentStockQty} ${unitLabel}`,
        bold: true,
        color: [15, 118, 110],
      },
      { label: 'Total Purchase Cost:', value: formatBHD(summary.totalPurchasesAmount || 0) },
      { label: 'Total Sales (Gross):', value: formatBHD(grossSalesAmount) },
      {
        label: 'Total Refund Amount:',
        value: formatBHD(totalReturnsAmount),
        color: totalReturnsAmount > 0 ? [185, 28, 28] : [71, 85, 105],
      },
    ],
    [
      { label: 'Net Sales Amount:', value: formatBHD(netSalesAmount), bold: true },
      {
        label: 'Realized Profit / Pc:',
        value: netSalesQty > 0 ? `${formatBHD(realizedProfitPerPiece)} / pc` : '0.000 BHD / pc',
        color: realizedProfitPerPiece >= 0 ? [22, 101, 52] : [185, 28, 28],
      },
      {
        label: 'Total Realized Profit:',
        value: formatBHD(realizedProfit),
        bold: true,
        color: realizedProfit >= 0 ? [22, 101, 52] : [185, 28, 28],
      },
      {
        label: 'Current Stock Value:',
        value: formatBHD(currentStockVal),
        bold: true,
        color: [15, 118, 110],
      },
    ],
  ];

  actualCols.forEach((colItems, cIdx) => {
    const cx = rightPanelX + cIdx * subColW;
    colItems.forEach((item, rIdx) => {
      const ry = y + 11.2 + rIdx * 5.6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(71, 85, 105);
      doc.text(item.label, cx + 3, ry);

      doc.setFont('helvetica', item.bold ? 'bold' : 'normal');
      doc.setFontSize(6.9);
      if (item.color) {
        doc.setTextColor(item.color[0], item.color[1], item.color[2]);
      } else {
        doc.setTextColor(15, 23, 42);
      }
      doc.text(item.value, cx + subColW - 3, ry, { align: 'right' });
    });
  });

  y += summaryPanelH + 4;

  // 4. FIFO COST BATCH DETAILS SECTION
  checkPageBreak(20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text(`FIFO COST BATCH DETAILS (${batches.length} Batch${batches.length === 1 ? '' : 'es'})`, marginX, y + 3.5);
  y += 5;

  // Batch columns summing to 277mm
  const bCols = {
    idx: { x: marginX, w: 10 },
    date: { x: marginX + 10, w: 38 },
    source: { x: marginX + 48, w: 30 },
    ref: { x: marginX + 78, w: 36 },
    orig: { x: marginX + 114, w: 25 },
    cost: { x: marginX + 139, w: 30 },
    rem: { x: marginX + 169, w: 28 },
    val: { x: marginX + 197, w: 33 },
    notes: { x: marginX + 230, w: 47 },
  };

  const renderBatchHeader = () => {
    doc.setFillColor(51, 65, 85);
    doc.rect(marginX, y, contentW, 6.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(255, 255, 255);
    doc.text('#', bCols.idx.x + 5, y + 4.4, { align: 'center' });
    doc.text('BATCH DATE', bCols.date.x + 2, y + 4.4);
    doc.text('SOURCE', bCols.source.x + 2, y + 4.4);
    doc.text('REFERENCE NO.', bCols.ref.x + 2, y + 4.4);
    doc.text('ORIG QTY', bCols.orig.x + bCols.orig.w - 2, y + 4.4, { align: 'right' });
    doc.text('UNIT COST', bCols.cost.x + bCols.cost.w - 2, y + 4.4, { align: 'right' });
    doc.text('REMAIN QTY', bCols.rem.x + bCols.rem.w - 2, y + 4.4, { align: 'right' });
    doc.text('REMAIN VALUE', bCols.val.x + bCols.val.w - 2, y + 4.4, { align: 'right' });
    doc.text('NOTES', bCols.notes.x + 2, y + 4.4);
    y += 6.5;
  };

  renderBatchHeader();

  if (batches.length > 0) {
    batches.forEach((b, bIdx) => {
      const vatNote =
        b.ownershipType === 'consignment'
          ? b.vatApplicable
            ? `VAT ${b.vatRate ?? 10}% (${formatBHD(b.totalPurchaseVat ?? 0)})`
            : 'VAT Exempt'
          : '';
      const noteText = [b.supplierName, vatNote, b.notes].filter(Boolean).join(' • ') || '-';
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.1);
      const noteLines = doc.splitTextToSize(noteText, bCols.notes.w - 4) as string[];
      const rowH = Math.max(6, noteLines.length * 3.2 + 2.5);

      if (checkPageBreak(rowH + 1)) {
        renderBatchHeader();
      }

      doc.setFillColor(bIdx % 2 === 0 ? 255 : 248, bIdx % 2 === 0 ? 255 : 250, bIdx % 2 === 0 ? 255 : 252);
      doc.rect(marginX, y, contentW, rowH, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentW, rowH, 'S');

      const srcLabel =
        b.ownershipType === 'consignment' || b.sourceType === 'consignment'
          ? 'Consignment'
          : b.sourceType === 'purchase'
          ? 'Purchase'
          : b.sourceType === 'adjustment_in'
          ? 'Stock Increase (+)'
          : b.sourceType === 'return_in'
          ? 'Return / Refund'
          : 'Opening Stock';

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.1);
      doc.setTextColor(100, 116, 139);
      doc.text(String(bIdx + 1), bCols.idx.x + 5, y + 4, { align: 'center' });

      doc.setTextColor(15, 23, 42);
      doc.text((b.receivedAt || '-').slice(0, 16), bCols.date.x + 2, y + 4);

      doc.setFont('helvetica', 'bold');
      if (srcLabel === 'Consignment') {
        doc.setTextColor(109, 40, 217);
      } else {
        doc.setTextColor(30, 64, 175);
      }
      doc.text(srcLabel, bCols.source.x + 2, y + 4);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text((b.referenceNumber || 'N/A').slice(0, 22), bCols.ref.x + 2, y + 4);

      doc.text(`${b.initialQuantity} ${unitLabel}`, bCols.orig.x + bCols.orig.w - 2, y + 4, {
        align: 'right',
      });
      doc.text(formatBHD(b.unitCost), bCols.cost.x + bCols.cost.w - 2, y + 4, {
        align: 'right',
      });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(b.remainingQuantity > 0 ? 15 : 148, b.remainingQuantity > 0 ? 118 : 163, b.remainingQuantity > 0 ? 110 : 184);
      doc.text(`${b.remainingQuantity} ${unitLabel}`, bCols.rem.x + bCols.rem.w - 2, y + 4, {
        align: 'right',
      });

      doc.setTextColor(15, 23, 42);
      doc.text(
        formatBHD(Number((b.remainingQuantity * b.unitCost).toFixed(3))),
        bCols.val.x + bCols.val.w - 2,
        y + 4,
        { align: 'right' }
      );

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(noteLines, bCols.notes.x + 2, y + 4);

      y += rowH;
    });
  } else {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentW, 7, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text('No FIFO cost batches recorded yet.', marginX + contentW / 2, y + 4.6, {
      align: 'center',
    });
    y += 7;
  }

  y += 4;

  // 5. COMPLETE TRANSACTION HISTORY (CHRONOLOGICAL ORDER)
  checkPageBreak(22);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text('COMPLETE TRANSACTION HISTORY (CHRONOLOGICAL ORDER)', marginX, y + 3.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Total Amt shows Total Cost (Purchase/Adj-), Total Value (Adj+), Total Sale & Cost (POS Sale), and Refund Amt (Return)',
    pageW - marginX,
    y + 3.5,
    { align: 'right' }
  );
  y += 5;

  // Ledger table columns summing to 277mm
  const tCols = {
    idx: { x: marginX, w: 8 },
    date: { x: marginX + 8, w: 29 },
    type: { x: marginX + 37, w: 29 },
    ref: { x: marginX + 66, w: 27 },
    detail: { x: marginX + 93, w: 57 },
    qty: { x: marginX + 150, w: 16 },
    uCost: { x: marginX + 166, w: 22 },
    uSale: { x: marginX + 188, w: 22 },
    total: { x: marginX + 210, w: 27 },
    profit: { x: marginX + 237, w: 22 },
    bal: { x: marginX + 259, w: 18 },
  };
  const colEdges = [
    tCols.date.x,
    tCols.type.x,
    tCols.ref.x,
    tCols.detail.x,
    tCols.qty.x,
    tCols.uCost.x,
    tCols.uSale.x,
    tCols.total.x,
    tCols.profit.x,
    tCols.bal.x,
  ];

  const renderTableHeader = () => {
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(marginX, y, contentW, 7.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.1);
    doc.setTextColor(255, 255, 255);

    doc.text('#', tCols.idx.x + 4, y + 4.8, { align: 'center' });
    doc.text('DATE & TIME', tCols.date.x + 2, y + 4.8);
    doc.text('TRANSACTION TYPE', tCols.type.x + 2, y + 4.8);
    doc.text('INVOICE / REF NO.', tCols.ref.x + 2, y + 4.8);
    doc.text('PARTY / REASON / BATCH', tCols.detail.x + 2, y + 4.8);
    doc.text('QTY (+/-)', tCols.qty.x + tCols.qty.w - 1.5, y + 4.8, { align: 'right' });
    doc.text('UNIT COST', tCols.uCost.x + tCols.uCost.w - 1.5, y + 4.8, { align: 'right' });
    doc.text('SALE PRICE', tCols.uSale.x + tCols.uSale.w - 1.5, y + 4.8, { align: 'right' });
    doc.text('TOTAL AMT / COST', tCols.total.x + tCols.total.w - 1.5, y + 4.8, { align: 'right' });
    doc.text('PROFIT', tCols.profit.x + tCols.profit.w - 1.5, y + 4.8, { align: 'right' });
    doc.text('BAL', tCols.bal.x + tCols.bal.w / 2, y + 4.8, { align: 'center' });
    y += 7.2;
  };

  renderTableHeader();

  // Chronological order (oldest -> newest), keeping deterministic inflow-before-outflow order on equal timestamps
  const txSortPriority = (t: string): number => {
    if (t === 'purchase' || t === 'stock_adjustment_in') return 1;
    if (t === 'pos_sale' || t === 'stock_adjustment_out') return 2;
    if (t === 'return_in') return 3;
    return 4;
  };

  const chronologicalEntries = [...entries].sort((a, b) => {
    const msA = parseBahrainTimestampMs(a.dateTime);
    const msB = parseBahrainTimestampMs(b.dateTime);
    if (msA !== msB) return msA - msB;
    return txSortPriority(a.transactionType) - txSortPriority(b.transactionType);
  });

  chronologicalEntries.forEach((entry, idx) => {
    // Normalize display label by transaction type
    const isOpeningStock =
      entry.transactionType === 'stock_adjustment_in' &&
      (/^(INITIAL[-_]STOCK|OPENING[-_]STOCK)$/i.test((entry.referenceNumber || '').trim()) ||
        (entry.transactionTypeLabel || '').toLowerCase().includes('opening'));

    let displayTypeLabel = entry.transactionTypeLabel || entry.transactionType;
    if (entry.ownershipType === 'consignment') {
      displayTypeLabel = entry.isRefunded && entry.transactionType === 'pos_sale'
        ? 'Consign Sale (Refunded)'
        : entry.transactionTypeLabel || displayTypeLabel;
    } else if (entry.transactionType === 'purchase') {
      displayTypeLabel = 'Purchase';
    } else if (entry.transactionType === 'pos_sale') {
      displayTypeLabel = entry.isRefunded ? 'Sale (Refunded)' : 'Sale';
    } else if (entry.transactionType === 'stock_adjustment_in') {
      displayTypeLabel = isOpeningStock ? 'Opening Stock' : 'Stock Increase (+)';
    } else if (entry.transactionType === 'stock_adjustment_out') {
      displayTypeLabel = 'Stock Reduction (-)';
    } else if (entry.transactionType === 'return_in') {
      displayTypeLabel = 'Return / Refund';
    }

    // Build clear detail text (Party / Reason / Restored or FIFO Batch / VAT)
    const detailParts: string[] = [];
    if (entry.transactionType === 'stock_adjustment_in' || entry.transactionType === 'stock_adjustment_out') {
      if (entry.notes && entry.notes.trim()) {
        detailParts.push(entry.notes.trim());
      } else if (entry.party) {
        detailParts.push(entry.party);
      }
    } else {
      if (entry.party && entry.party !== 'N/A') {
        detailParts.push(entry.party);
      }
      if (entry.transactionType === 'return_in') {
        const origRef = (entry.referenceNumber || '').replace(/-RET$/i, '');
        if (origRef && origRef !== 'N/A') {
          detailParts.push(`Orig Sale: ${origRef}`);
        }
        if (entry.batchSummary) {
          detailParts.push(`Restored Batch: ${entry.batchSummary}`);
        } else if (typeof entry.costPrice === 'number') {
          detailParts.push(`Restored Cost: ${entry.costPrice.toFixed(3)}`);
        }
      } else if (entry.transactionType === 'pos_sale' && entry.batchSummary) {
        detailParts.push(`FIFO: ${entry.batchSummary}`);
      } else if (entry.notes && entry.notes.trim() && !entry.notes.includes('Sold via POS')) {
        detailParts.push(entry.notes.trim());
      }
      if (typeof entry.vatAmount === 'number' && entry.vatAmount > 0) {
        detailParts.push(`VAT (${entry.vatRate ?? 10}%): ${entry.vatAmount.toFixed(3)}`);
      }
    }
    const detailText = detailParts.join(' | ') || 'N/A';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    const refText = entry.referenceNumber || 'N/A';
    const typeLines = doc.splitTextToSize(displayTypeLabel, tCols.type.w - 3.5) as string[];
    const refLines = doc.splitTextToSize(refText, tCols.ref.w - 3.5) as string[];
    const detailLines = doc.splitTextToSize(detailText, tCols.detail.w - 3.5) as string[];

    // Check if Total Amt needs 2 lines (e.g. Sale showing Total Sale + Cost)
    const resolvedUnitCostForTx =
      typeof entry.costPrice === 'number'
        ? entry.costPrice
        : entry.transactionType === 'purchase' && typeof entry.price === 'number'
        ? entry.price
        : undefined;

    const resolvedUnitSaleForTx =
      typeof entry.salePrice === 'number'
        ? entry.salePrice
        : entry.transactionType === 'pos_sale' && typeof entry.price === 'number'
        ? entry.price
        : undefined;

    const resolvedTotalSaleForTx =
      typeof entry.totalRevenue === 'number'
        ? entry.totalRevenue
        : entry.transactionType === 'pos_sale' && typeof resolvedUnitSaleForTx === 'number'
        ? Number((resolvedUnitSaleForTx * entry.quantity).toFixed(3))
        : entry.transactionType === 'pos_sale' && typeof entry.total === 'number'
        ? entry.total
        : undefined;

    const resolvedTotalCostForTx =
      typeof entry.totalCost === 'number'
        ? entry.totalCost
        : typeof resolvedUnitCostForTx === 'number'
        ? Number((resolvedUnitCostForTx * entry.quantity).toFixed(3))
        : entry.transactionType !== 'pos_sale' && entry.transactionType !== 'return_in' && typeof entry.total === 'number'
        ? entry.total
        : undefined;

    const needsTwoTotalLines = entry.transactionType === 'pos_sale';
    const maxLineCount = Math.max(
      typeLines.length,
      refLines.length,
      detailLines.length,
      needsTwoTotalLines ? 2 : 1
    );
    const rowH = Math.max(6.8, maxLineCount * 3.3 + 2.6);

    if (checkPageBreak(rowH + 1)) {
      renderTableHeader();
    }

    // Background zebra shading & cell grid
    doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
    doc.rect(marginX, y, contentW, rowH, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, rowH, 'S');
    colEdges.forEach((cx) => {
      doc.line(cx, y, cx, y + rowH);
    });

    // #
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(148, 163, 184);
    doc.text(String(idx + 1), tCols.idx.x + 4, y + 4.1, { align: 'center' });

    // Date & Time
    doc.setTextColor(51, 65, 85);
    doc.text((entry.dateTime || '-').slice(0, 16), tCols.date.x + 2, y + 4.1);

    // Transaction Type
    doc.setFont('helvetica', 'bold');
    if (entry.transactionType === 'pos_sale') {
      doc.setTextColor(entry.isRefunded ? 100 : 22, entry.isRefunded ? 116 : 101, entry.isRefunded ? 139 : 52);
    } else if (entry.transactionType === 'purchase') {
      doc.setTextColor(30, 64, 175);
    } else if (isOpeningStock) {
      doc.setTextColor(15, 118, 110);
    } else if (
      entry.transactionType === 'stock_adjustment_in' ||
      entry.transactionType === 'stock_adjustment_out'
    ) {
      doc.setTextColor(180, 83, 9);
    } else if (entry.transactionType === 'return_in') {
      doc.setTextColor(190, 24, 93);
    } else {
      doc.setTextColor(71, 85, 105);
    }
    doc.text(typeLines, tCols.type.x + 2, y + 4.1);

    // Invoice / Ref No
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(refLines, tCols.ref.x + 2, y + 4.1);

    // Party / Reason / Batch
    doc.setTextColor(71, 85, 105);
    doc.text(detailLines, tCols.detail.x + 2, y + 4.1);

    // Quantity (+/-)
    doc.setFont('helvetica', 'bold');
    const isPositive = entry.stockChange > 0;
    const isNegative = entry.stockChange < 0;
    if (isPositive) {
      doc.setTextColor(22, 101, 52);
    } else if (isNegative) {
      doc.setTextColor(185, 28, 28);
    } else {
      doc.setTextColor(71, 85, 105);
    }
    const qtySign = isPositive
      ? `+${entry.quantity}`
      : isNegative
      ? `-${entry.quantity}`
      : `${entry.quantity}`;
    doc.text(qtySign, tCols.qty.x + tCols.qty.w - 1.5, y + 4.1, { align: 'right' });

    // Unit Cost (shows N/A if historical cost missing on sales/adj-)
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    let uCostStr = '-';
    if (typeof resolvedUnitCostForTx === 'number') {
      uCostStr = resolvedUnitCostForTx.toFixed(3);
    } else if (
      entry.transactionType === 'pos_sale' ||
      entry.transactionType === 'stock_adjustment_out'
    ) {
      uCostStr = 'N/A';
    }
    doc.text(uCostStr, tCols.uCost.x + tCols.uCost.w - 1.5, y + 4.1, { align: 'right' });

    // Sale Price
    doc.setTextColor(15, 23, 42);
    const uSaleStr =
      typeof resolvedUnitSaleForTx === 'number'
        ? resolvedUnitSaleForTx.toFixed(3)
        : '-';
    doc.text(uSaleStr, tCols.uSale.x + tCols.uSale.w - 1.5, y + 4.1, { align: 'right' });

    // Total Amt / Cost
    if (entry.transactionType === 'pos_sale') {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const saleTotalStr =
        typeof resolvedTotalSaleForTx === 'number' ? resolvedTotalSaleForTx.toFixed(3) : 'N/A';
      doc.text(saleTotalStr, tCols.total.x + tCols.total.w - 1.5, y + 3.8, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.3);
      doc.setTextColor(100, 116, 139);
      const costTotalStr =
        typeof resolvedTotalCostForTx === 'number' ? `Cost: ${resolvedTotalCostForTx.toFixed(3)}` : 'Cost: N/A';
      doc.text(costTotalStr, tCols.total.x + tCols.total.w - 1.5, y + 7.2, { align: 'right' });
      doc.setFontSize(6);
    } else if (entry.transactionType === 'return_in') {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(190, 24, 93);
      const refAmtStr =
        typeof entry.totalRevenue === 'number'
          ? entry.totalRevenue.toFixed(3)
          : typeof resolvedUnitSaleForTx === 'number'
          ? (resolvedUnitSaleForTx * entry.quantity).toFixed(3)
          : 'N/A';
      doc.text(refAmtStr, tCols.total.x + tCols.total.w - 1.5, y + 4.1, { align: 'right' });
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const totalCostStr =
        typeof resolvedTotalCostForTx === 'number'
          ? resolvedTotalCostForTx.toFixed(3)
          : entry.transactionType === 'stock_adjustment_out' || entry.transactionType === 'stock_adjustment_in'
          ? 'N/A'
          : '-';
      doc.text(totalCostStr, tCols.total.x + tCols.total.w - 1.5, y + 4.1, { align: 'right' });
    }

    // Profit (Realized Profit on Sale, N/A if missing historical cost)
    if (entry.transactionType === 'pos_sale') {
      if (entry.isRefunded) {
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(148, 163, 184);
        doc.text('Refunded', tCols.profit.x + tCols.profit.w - 1.5, y + 4.1, { align: 'right' });
      } else if (typeof entry.profit === 'number') {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(entry.profit >= 0 ? 22 : 185, entry.profit >= 0 ? 101 : 28, entry.profit >= 0 ? 52 : 28);
        doc.text(entry.profit.toFixed(3), tCols.profit.x + tCols.profit.w - 1.5, y + 4.1, {
          align: 'right',
        });
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text('N/A', tCols.profit.x + tCols.profit.w - 1.5, y + 4.1, { align: 'right' });
      }
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(148, 163, 184);
      doc.text('-', tCols.profit.x + tCols.profit.w - 1.5, y + 4.1, { align: 'right' });
    }

    // Balance (Stock After)
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 118, 110);
    const stockAfterStr = entry.stockAfter !== undefined ? String(entry.stockAfter) : '-';
    doc.text(stockAfterStr, tCols.bal.x + tCols.bal.w / 2, y + 4.1, { align: 'center' });

    y += rowH;
  });

  if (chronologicalEntries.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentW, 10, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('No transactions recorded for this item yet.', marginX + contentW / 2, y + 6.2, {
      align: 'center',
    });
    y += 10;
  }

  y += 5;

  // 6. SIGNATURE / VERIFICATION BLOCK
  checkPageBreak(20);
  const sigW = (contentW - 16) / 2;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(marginX, y + 10, marginX + sigW, y + 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text('PREPARED & VERIFIED BY (Shop Staff / Inventory In-Charge):', marginX, y + 3.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Staff: ${generatedByName}   |   Date (UTC+3): ${reportDateOnly}`, marginX, y + 14);

  const sig2X = marginX + sigW + 16;
  doc.line(sig2X, y + 10, sig2X + sigW, y + 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(51, 65, 85);
  doc.text('STORE MANAGER / AUDITOR AUTHORIZATION:', sig2X, y + 3.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Authorized Sign & Official Stamp   |   Date: ____________', sig2X, y + 14);

  // 7. RUNNING FOOTER ON ALL PAGES
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 11, pageW - marginX, pageH - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `QUICK BILL POS - ITEM HISTORY & STOCK STATEMENT  |  Item: ${product.name.slice(0, 52)}  |  Page ${i} of ${totalPages}`,
      marginX,
      pageH - 6.5
    );
    doc.text(
      `Generated: ${reportTimestamp} (Bahrain UTC+3)`,
      pageW - marginX,
      pageH - 6.5,
      { align: 'right' }
    );
  }

  return doc;
}

export async function downloadItemTransactionStatementPdf(
  params: ItemTransactionStatementPdfParams,
  filename?: string
): Promise<void> {
  const doc = await generateItemTransactionStatementPdf(params);
  const safeName =
    filename ||
    `Item_History_Statement_${params.product.name.replace(/[\s/\\:]+/g, '_')}_${getBahrainNowDate()}.pdf`;
  doc.save(safeName);
}

