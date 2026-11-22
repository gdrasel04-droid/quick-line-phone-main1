import { jsPDF } from 'jspdf';
import { OwnerHandoverPurchase, OwnerHandoverExpense } from '../types';
import { formatBHD } from '../services/storage';

export interface OwnerHandoverPdfParams {
  shopName: string;
  shopLocation?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVatNumber?: string;
  logoUrl?: string;
  fromDate: string;
  toDate: string;
  handoverNumber?: string;
  completedAt?: string;
  completedByName?: string;
  totalSales: number;
  totalProfit: number;
  manualPurchases: OwnerHandoverPurchase[];
  otherExpenses: OwnerHandoverExpense[];
  totalManualPurchases: number;
  totalOtherExpenses: number;
  finalHandoverAmount: number;
  notes?: string;
}

/**
 * Normalizes any image data URL or web URL into a clean PNG data URL with dimensions
 * so jsPDF can embed it without errors.
 */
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

export async function generateOwnerHandoverPdf(params: OwnerHandoverPdfParams): Promise<jsPDF> {
  const {
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    logoUrl,
    fromDate,
    toDate,
    handoverNumber = 'DRAFT-PREVIEW',
    completedAt = new Date().toISOString(),
    completedByName = 'Store Manager / Cashier',
    totalSales,
    totalProfit,
    manualPurchases,
    otherExpenses,
    totalManualPurchases,
    totalOtherExpenses,
    finalHandoverAmount,
    notes,
  } = params;

  // Pre-load shop logo if available
  const logoData = await loadLogoAsPng(logoUrl);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const contentW = pageW - marginX * 2;
  let y = 12;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageH - 20) {
      doc.addPage();
      y = 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `${shopName.toUpperCase()} — OWNER HANDOVER STATEMENT (${handoverNumber}) — Continued`,
        marginX,
        y
      );
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(marginX, y + 2, marginX + contentW, y + 2);
      y += 8;
    }
  };

  // 1. Executive Top Header Banner (slate-900)
  const headerBannerH = 32;
  doc.setFillColor(15, 23, 42); // slate-900
  doc.roundedRect(marginX, y, contentW, headerBannerH, 2, 2, 'F');

  let textStartX = marginX + 6;

  // Render Shop Logo on the top left if present
  if (logoData) {
    const boxW = 28;
    const boxH = 24;
    const boxX = marginX + 4;
    const boxY = y + 4;

    // White rounded backdrop for crisp logo visibility
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(boxX, boxY, boxW, boxH, 1.5, 1.5, 'F');

    // Scale aspect ratio safely within box with 2mm padding
    const maxDrawW = boxW - 4;
    const maxDrawH = boxH - 4;
    const ratio = Math.min(maxDrawW / logoData.width, maxDrawH / logoData.height);
    const drawW = Math.max(8, logoData.width * ratio);
    const drawH = Math.max(6, logoData.height * ratio);
    const imgX = boxX + (boxW - drawW) / 2;
    const imgY = boxY + (boxH - drawH) / 2;

    try {
      doc.addImage(logoData.dataUrl, 'PNG', imgX, imgY, drawW, drawH);
    } catch {
      // Fallback gracefully if image insertion fails
    }

    textStartX = marginX + 36;
  }

  // Shop Brand Details
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text((shopName || '').toUpperCase(), textStartX, y + 8.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  if (shopLocation) {
    doc.text(`Location: ${shopLocation}`, textStartX, y + 14.5);
  }
  const metaParts = [
    shopCr ? `CR: ${shopCr}` : '',
    shopVatNumber ? `VAT: ${shopVatNumber}` : '',
    shopPhone ? `Tel: ${shopPhone}` : '',
  ].filter(Boolean);
  if (metaParts.length > 0) {
    doc.text(metaParts.join('   |   '), textStartX, y + (shopLocation ? 20 : 14.5));
  }

  // Statement badge top right (wide box with generous vertical line spacing to prevent text collision)
  const badgeW = 60;
  const badgeH = 24;
  const badgeX = marginX + contentW - badgeW - 4;
  const badgeY = y + 4;

  doc.setFillColor(30, 41, 59); // slate-800
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text('HANDOVER STATEMENT', badgeX + badgeW / 2, badgeY + 6.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(241, 245, 249);
  doc.text(`Ref: ${handoverNumber}`, badgeX + badgeW / 2, badgeY + 13, { align: 'center' });

  doc.setFontSize(6.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`${fromDate}  to  ${toDate}`, badgeX + badgeW / 2, badgeY + 19, { align: 'center' });

  y += headerBannerH + 4;

  // 2. Metadata Strip (Accounting Period, Generated On, Audited By)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, 9.5, 1, 1, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text('ACCOUNTING PERIOD:', marginX + 4, y + 6.2);
  doc.setFont('helvetica', 'normal');
  doc.text(`${fromDate}  to  ${toDate}`, marginX + 38, y + 6.2);

  doc.setFont('helvetica', 'bold');
  doc.text('GENERATED ON:', marginX + 90, y + 6.2);
  doc.setFont('helvetica', 'normal');
  doc.text(`${completedAt.replace('T', ' ').slice(0, 16)}`, marginX + 115, y + 6.2);

  doc.setFont('helvetica', 'bold');
  doc.text('AUDITED BY:', marginX + 148, y + 6.2);
  doc.setFont('helvetica', 'normal');
  doc.text(completedByName.slice(0, 18), marginX + 168, y + 6.2);

  y += 13.5;

  // 3. Five Financial Summary Cards (Clean, prominent amounts without cluttered subtitles)
  const cardGap = 2.5;
  const cardW = (contentW - cardGap * 4) / 5;
  const cardH = 18;

  // Card 1: Total Sales
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text('1. TOTAL SALES', marginX + 3, y + 5.5);
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(formatBHD(totalSales), marginX + 3, y + 13);

  // Card 2: Actual Gross Profit (Separate Informational)
  const c2X = marginX + (cardW + cardGap);
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(c2X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(22, 101, 52);
  doc.text('2. GROSS PROFIT', c2X + 3, y + 5.5);
  doc.setFontSize(10.5);
  doc.setTextColor(21, 128, 61);
  doc.text(formatBHD(totalProfit), c2X + 3, y + 13);

  // Card 3: Owner Handover Manual Purchases
  const c3X = marginX + (cardW + cardGap) * 2;
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(253, 230, 138);
  doc.roundedRect(c3X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(146, 64, 14);
  doc.text('3. MANUAL PURCHASES', c3X + 3, y + 5.5);
  doc.setFontSize(10.5);
  doc.setTextColor(180, 83, 9);
  doc.text(`-${formatBHD(totalManualPurchases)}`, c3X + 3, y + 13);

  // Card 4: Other Shop Expenses
  const c4X = marginX + (cardW + cardGap) * 3;
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(254, 202, 202);
  doc.roundedRect(c4X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(153, 27, 27);
  doc.text('4. OTHER EXPENSES', c4X + 3, y + 5.5);
  doc.setFontSize(10.5);
  doc.setTextColor(185, 28, 28);
  doc.text(`-${formatBHD(totalOtherExpenses)}`, c4X + 3, y + 13);

  // Card 5: FINAL HANDOVER AMOUNT
  const c5X = marginX + (cardW + cardGap) * 4;
  doc.setFillColor(15, 23, 42); // slate-900 highlight
  doc.setDrawColor(15, 23, 42);
  doc.roundedRect(c5X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text('FINAL HANDOVER', c5X + 3, y + 5.5);
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(formatBHD(finalHandoverAmount), c5X + 3, y + 13);

  y += cardH + 3.5;

  // Formula Explanatory Note Callout (Clean, high-legibility banner)
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, y, contentW, 8, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `HANDOVER FORMULA:  Final Handover = Total Sales (${formatBHD(totalSales)})  -  Manual Purchases (${formatBHD(totalManualPurchases)})  -  Other Expenses (${formatBHD(totalOtherExpenses)})  =  ${formatBHD(finalHandoverAmount)}`,
    marginX + 4,
    y + 5.2
  );

  y += 12;

  // 4. Section 1: Itemized Owner Handover Manual Purchase Bills
  checkPageBreak(28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  // Clean section title without overlapping parenthetical subtitle
  doc.text('SECTION 1: OWNER HANDOVER MANUAL PURCHASE BILLS', marginX, y);

  y += 3.5;

  // Table Header
  const colP_Num = marginX + 3;
  const colP_Date = marginX + 14;
  const colP_Supplier = marginX + 44;
  const colP_Notes = marginX + 104;
  const colP_Amt = marginX + contentW - 4;

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentW, 6.5, 1, 1, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(30, 41, 59);
  doc.text('#', colP_Num, y + 4.5);
  doc.text('BILL DATE', colP_Date, y + 4.5);
  doc.text('SUPPLIER / SHOP NAME', colP_Supplier, y + 4.5);
  doc.text('NOTES / PARTICULARS', colP_Notes, y + 4.5);
  doc.text('AMOUNT (BHD)', colP_Amt, y + 4.5, { align: 'right' });

  y += 7.5;

  if (manualPurchases.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('No manual purchase bills recorded for this handover period.', marginX + 4, y + 4);
    y += 8;
  } else {
    manualPurchases.forEach((p, idx) => {
      checkPageBreak(7);
      const isEven = idx % 2 === 0;
      if (isEven) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y - 0.5, contentW, 6, 'F');
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(String(idx + 1), colP_Num, y + 3.8);
      doc.text(p.billDate || '—', colP_Date, y + 3.8);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const safeSupplier = (p.supplierOrShopName || 'Supplier').slice(0, 36);
      doc.text(safeSupplier, colP_Supplier, y + 3.8);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      const safeNotes = (p.notes || '—').slice(0, 48);
      doc.text(safeNotes, colP_Notes, y + 3.8);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(180, 83, 9);
      doc.text(formatBHD(p.amount), colP_Amt, y + 3.8, { align: 'right' });

      y += 6;
    });

    // Subtotal row for Purchases
    checkPageBreak(7);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(marginX, y, marginX + contentW, y);
    y += 4.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text(`TOTAL MANUAL PURCHASE BILLS (${manualPurchases.length} items):`, colP_Notes - 15, y);
    doc.setTextColor(180, 83, 9);
    doc.text(formatBHD(totalManualPurchases), colP_Amt, y, { align: 'right' });
    y += 6;
  }

  y += 4;

  // 5. Section 2: Itemized Other Shop Expenses
  checkPageBreak(28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  // Clean section title without overlapping parenthetical subtitle
  doc.text('SECTION 2: OTHER SHOP EXPENSES', marginX, y);

  y += 3.5;

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentW, 6.5, 1, 1, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(30, 41, 59);
  doc.text('#', colP_Num, y + 4.5);
  doc.text('DATE', colP_Date, y + 4.5);
  doc.text('EXPENSE PARTICULARS', colP_Supplier, y + 4.5);
  doc.text('NOTES / REMARKS', colP_Notes, y + 4.5);
  doc.text('AMOUNT (BHD)', colP_Amt, y + 4.5, { align: 'right' });

  y += 7.5;

  if (otherExpenses.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('No other shop expenses recorded for this handover period.', marginX + 4, y + 4);
    y += 8;
  } else {
    otherExpenses.forEach((e, idx) => {
      checkPageBreak(7);
      const isEven = idx % 2 === 0;
      if (isEven) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y - 0.5, contentW, 6, 'F');
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(51, 65, 85);
      doc.text(String(idx + 1), colP_Num, y + 3.8);
      doc.text(e.date || '—', colP_Date, y + 3.8);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const safeExpName = (e.expenseName || 'Expense').slice(0, 36);
      doc.text(safeExpName, colP_Supplier, y + 3.8);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      const safeNotes = (e.notes || '—').slice(0, 48);
      doc.text(safeNotes, colP_Notes, y + 3.8);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(185, 28, 28);
      doc.text(formatBHD(e.amount), colP_Amt, y + 3.8, { align: 'right' });

      y += 6;
    });

    // Subtotal row for Expenses
    checkPageBreak(7);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(marginX, y, marginX + contentW, y);
    y += 4.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    doc.text(`TOTAL OTHER SHOP EXPENSES (${otherExpenses.length} items):`, colP_Notes - 15, y);
    doc.setTextColor(185, 28, 28);
    doc.text(formatBHD(totalOtherExpenses), colP_Amt, y, { align: 'right' });
    y += 6;
  }

  y += 5;

  // 6. Section 3: Settlement Summary & Reconciliation Box
  checkPageBreak(34);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(marginX, y, contentW, 25, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('SETTLEMENT RECONCILIATION SUMMARY', marginX + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('(+) Total Sales Revenue:', marginX + 4, y + 11.5);
  doc.text('(-) Less: Owner Handover Manual Purchases:', marginX + 4, y + 16);
  doc.text('(-) Less: Other Shop Operational Expenses:', marginX + 4, y + 20.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(formatBHD(totalSales), marginX + 110, y + 11.5, { align: 'right' });
  doc.setTextColor(180, 83, 9);
  doc.text(`-${formatBHD(totalManualPurchases)}`, marginX + 110, y + 16, { align: 'right' });
  doc.setTextColor(185, 28, 28);
  doc.text(`-${formatBHD(totalOtherExpenses)}`, marginX + 110, y + 20.5, { align: 'right' });

  // Right box inside reconciliation: Final Handover Highlight
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX + 120, y + 3, contentW - 124, 19, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text('NET SETTLEMENT / HANDOVER:', marginX + 124, y + 8.5);
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(formatBHD(finalHandoverAmount), marginX + 124, y + 16);

  y += 30;

  // 7. Signature & Authorization Area
  checkPageBreak(25);
  const sigW = (contentW - 15) / 2;

  // Cashier / Manager Signature Box
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(marginX, y + 14, marginX + sigW, y + 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text('PREPARED & HANDED OVER BY (Store Staff / Manager):', marginX, y + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Name: ${completedByName}   |   Date: ${completedAt.slice(0, 10)}`, marginX, y + 18.5);

  // Owner Signature Box
  const sig2X = marginX + sigW + 15;
  doc.line(sig2X, y + 14, sig2X + sigW, y + 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text('VERIFIED & RECEIVED BY (Shop Owner):', sig2X, y + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Authorized Signatory / Seal   |   Date: ____________`, sig2X, y + 18.5);

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `QUICK BILL POS — Owner Handover Statement  |  Ref: ${handoverNumber}  |  Page ${i} of ${totalPages}`,
      marginX,
      pageH - 8
    );
    doc.text(
      `Generated: ${new Date().toLocaleString()} (Confidential)`,
      pageW - marginX,
      pageH - 8,
      { align: 'right' }
    );
  }

  return doc;
}

export async function downloadOwnerHandoverPdf(
  params: OwnerHandoverPdfParams,
  filename?: string
): Promise<void> {
  const doc = await generateOwnerHandoverPdf(params);
  const safeName =
    filename ||
    `Owner_Handover_${params.handoverNumber || 'statement'}_${params.fromDate}_to_${params.toDate}.pdf`;
  doc.save(safeName);
}
