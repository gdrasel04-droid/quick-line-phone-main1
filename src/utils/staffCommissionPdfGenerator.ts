import { jsPDF } from 'jspdf';
import {
  Sale,
  Salesman,
  StaffCommissionPayment,
  StaffCommissionAdjustment,
  StaffCommissionRule,
  UserStaff,
} from '../types';
import {
  calculateStaffProfitCommission,
  formatBHD,
  getSaleCost,
  getSaleProfit,
} from '../services/storage';

export interface StaffReportRowPdf {
  salesman: Salesman;
  monthlySalary: number;
  earnedCommission: number;
  commissionPaid: number;
  commissionUnpaid: number;
  totalSalaryPlusEarnedCommission: number;
  commissionInfo: {
    commissionType: string;
    description: string;
    actualGrossProfit?: number;
    blocksCount?: number;
  };
  stats: {
    totalSales: number;
    grossProfit: number;
    totalInvoices: number;
    sales?: Sale[];
  };
  payments: StaffCommissionPayment[];
}

export interface StaffCommissionPdfParams {
  shopName: string;
  shopLocation?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVatNumber?: string;
  logoUrl?: string;
  month: string;
  startDate: string;
  endDate: string;
  generatedByName?: string;
  reportRows: StaffReportRowPdf[];
  allPaymentsInMonth: StaffCommissionPayment[];
  totals: {
    totalSalary: number;
    totalEarnedCommission: number;
    totalCommissionPaid: number;
    totalCommissionUnpaid: number;
    totalCombined: number;
  };
}

export interface StaffItemWiseSaleRow {
  saleDate: string;
  invoiceNumber: string;
  customerName: string;
  itemName: string;
  quantity: number;
  salesAmount: number;
  costAmount: number;
  profitAmount: number;
  commissionAmount: number;
  paymentMethod: string;
}

export interface StaffItemWiseBreakdownResult {
  items: StaffItemWiseSaleRow[];
  totalQty: number;
  totalSales: number;
  totalCost: number;
  totalProfit: number;
  totalCommission: number;
}

export interface StaffSalesHistoryPdfParams {
  shopName: string;
  shopLocation?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVatNumber?: string;
  logoUrl?: string;
  salesman: Salesman;
  sales: Sale[];
  dateRangeLabel: string;
  filterSummary?: string;
  currentHandCash?: number;
  generatedByName?: string;
}

function formatMonthDisplay(monthStr: string): string {
  const parts = (monthStr || '').split('-');
  if (parts.length !== 2) return monthStr;
  const year = parseInt(parts[0], 10);
  const mon = parseInt(parts[1], 10);
  if (isNaN(year) || isNaN(mon) || mon < 1 || mon > 12) return monthStr;
  const monthNames = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return `${monthNames[mon - 1]} ${year} (${monthStr})`;
}

function formatShortSaleDate(dateStr?: string): string {
  if (!dateStr) return '-';
  const clean = dateStr.trim();
  const datePart = clean.split('T')[0].split(' ')[0];
  return datePart || clean.slice(0, 10);
}

/**
 * Expands a staff member's non-refunded sales into item-wise rows while keeping
 * sales amounts, profits (via getSaleProfit), and commissions (via calculateStaffProfitCommission)
 * 100% reconciled with existing accounting rules.
 */
export function buildStaffItemWiseSalesRows(
  salesman: Salesman,
  sales: Sale[],
  authoritativeEarnedCommission?: number
): StaffItemWiseBreakdownResult {
  const seenKeys = new Set<string>();
  const validSales = (sales || [])
    .filter((s) => {
      if (!s || s.status === 'refunded') return false;
      const key = s.id || s.invoiceNumber;
      if (!key || seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    })
    .slice()
    .sort((a, b) => {
      const da = String(a.date || a.createdAt || '');
      const db = String(b.date || b.createdAt || '');
      return da.localeCompare(db);
    });

  const rows: StaffItemWiseSaleRow[] = [];
  let sumTotalProfit = 0;

  validSales.forEach((sale) => {
    const saleDate = formatShortSaleDate(sale.date || sale.createdAt);
    const invNo = sale.invoiceNumber || sale.id;
    const customer = sale.customerName || 'Walk-in Customer';
    const saleTotal = Number((sale.grandTotal || 0).toFixed(3));
    const saleCost = Number(getSaleCost(sale).toFixed(3));
    const saleProfit = Number(getSaleProfit(sale).toFixed(3));
    sumTotalProfit += saleProfit;

    const rawItems = Array.isArray(sale.items) && sale.items.length > 0 ? sale.items : [];
    if (rawItems.length === 0) {
      rows.push({
        saleDate,
        invoiceNumber: invNo,
        customerName: customer,
        itemName: 'Invoice Sale',
        quantity: 1,
        salesAmount: saleTotal,
        costAmount: saleCost,
        profitAmount: saleProfit,
        commissionAmount: 0,
        paymentMethod: sale.paymentMethod || 'cash',
      });
      return;
    }

    const parsedLines = rawItems.map((it) => {
      const qty = Number(it.quantity) || 1;
      const rawLineTotal =
        typeof it.total === 'number' ? it.total : (Number(it.unitPrice) || 0) * qty;
      const uCost =
        typeof it.unitCost === 'number'
          ? it.unitCost
          : typeof (it as any).purchasePrice === 'number'
          ? (it as any).purchasePrice
          : 0;
      const lineCost = Number((uCost * qty).toFixed(3));
      const rawProfit = Number((rawLineTotal - lineCost).toFixed(3));
      return {
        itemName: it.productName || 'Item',
        qty,
        rawLineTotal,
        lineCost,
        rawProfit,
      };
    });

    const sumRawSales = parsedLines.reduce((acc, l) => acc + l.rawLineTotal, 0);
    const sumRawProfit = parsedLines.reduce((acc, l) => acc + l.rawProfit, 0);
    const salesExact = Math.abs(sumRawSales - saleTotal) <= 0.002;
    const profitExact = Math.abs(sumRawProfit - saleProfit) <= 0.002;

    let allocatedSalesSum = 0;
    let allocatedProfitSum = 0;
    const sumAbsProfit = parsedLines.reduce((acc, l) => acc + Math.abs(l.rawProfit), 0);

    parsedLines.forEach((line, idx) => {
      const isLast = idx === parsedLines.length - 1;

      let itemSales = line.rawLineTotal;
      if (!salesExact) {
        if (isLast) {
          itemSales = Number((saleTotal - allocatedSalesSum).toFixed(3));
        } else if (sumRawSales > 0) {
          itemSales = Number(((line.rawLineTotal / sumRawSales) * saleTotal).toFixed(3));
        } else {
          itemSales = Number((saleTotal / parsedLines.length).toFixed(3));
        }
      } else {
        itemSales = Number(line.rawLineTotal.toFixed(3));
      }
      allocatedSalesSum = Number((allocatedSalesSum + itemSales).toFixed(3));

      let itemProfit = line.rawProfit;
      if (!profitExact) {
        if (isLast) {
          itemProfit = Number((saleProfit - allocatedProfitSum).toFixed(3));
        } else if (sumRawProfit !== 0 && Math.sign(sumRawProfit) === Math.sign(saleProfit)) {
          itemProfit = Number(((line.rawProfit / sumRawProfit) * saleProfit).toFixed(3));
        } else if (sumAbsProfit > 0) {
          itemProfit = Number(((Math.abs(line.rawProfit) / sumAbsProfit) * saleProfit).toFixed(3));
        } else if (sumRawSales > 0) {
          itemProfit = Number(((line.rawLineTotal / sumRawSales) * saleProfit).toFixed(3));
        } else {
          itemProfit = Number((saleProfit / parsedLines.length).toFixed(3));
        }
      }
      allocatedProfitSum = Number((allocatedProfitSum + itemProfit).toFixed(3));

      rows.push({
        saleDate,
        invoiceNumber: invNo,
        customerName: customer,
        itemName: line.itemName,
        quantity: line.qty,
        salesAmount: itemSales,
        costAmount: line.lineCost,
        profitAmount: itemProfit,
        commissionAmount: 0,
        paymentMethod: sale.paymentMethod || 'cash',
      });
    });
  });

  const roundedTotalProfit = Number(sumTotalProfit.toFixed(3));
  // If any sales carry frozen commissionSnapshot itemBreakdowns, apply exact snapshot values per sale
  let hasAnySnapshot = false;
  let rowCursor = 0;
  validSales.forEach((sale) => {
    const rawItemsCount =
      Array.isArray(sale.items) && sale.items.length > 0 ? sale.items.length : 1;
    const snap = sale.commissionSnapshot;
    if (snap && Array.isArray(snap.itemBreakdown) && snap.itemBreakdown.length > 0) {
      hasAnySnapshot = true;
      for (let i = 0; i < rawItemsCount; i++) {
        const targetRow = rows[rowCursor + i];
        const snapRow = snap.itemBreakdown[i];
        if (targetRow && snapRow) {
          targetRow.commissionAmount = Number((snapRow.earnedCommission || 0).toFixed(3));
        }
      }
    }
    rowCursor += rawItemsCount;
  });

  if (!hasAnySnapshot) {
    const computedCommission =
      authoritativeEarnedCommission !== undefined
        ? Number(authoritativeEarnedCommission.toFixed(3))
        : calculateStaffProfitCommission(salesman, roundedTotalProfit).earnedCommission;

    // Allocate total earned commission proportionally across positive-profit items
    if (computedCommission > 0 && rows.length > 0) {
      const positiveIndices: number[] = [];
      let positiveProfitSum = 0;
      rows.forEach((r, idx) => {
        if (r.profitAmount > 0) {
          positiveIndices.push(idx);
          positiveProfitSum += r.profitAmount;
        }
      });

      if (positiveProfitSum > 0 && positiveIndices.length > 0) {
        let runningComm = 0;
        positiveIndices.forEach((rowIdx, posIdx) => {
          const isLastPositive = posIdx === positiveIndices.length - 1;
          if (isLastPositive) {
            rows[rowIdx].commissionAmount = Math.max(
              0,
              Number((computedCommission - runningComm).toFixed(3))
            );
          } else {
            const share = Number(
              ((rows[rowIdx].profitAmount / positiveProfitSum) * computedCommission).toFixed(3)
            );
            rows[rowIdx].commissionAmount = share;
            runningComm = Number((runningComm + share).toFixed(3));
          }
        });
      }
    }
  }

  const totalQty = Number(rows.reduce((sum, r) => sum + r.quantity, 0).toFixed(2));
  const totalSales = Number(rows.reduce((sum, r) => sum + r.salesAmount, 0).toFixed(3));
  const totalCost = Number(rows.reduce((sum, r) => sum + r.costAmount, 0).toFixed(3));
  const totalCommission = Number(
    rows.reduce((sum, r) => sum + r.commissionAmount, 0).toFixed(3)
  );

  return {
    items: rows,
    totalQty,
    totalSales,
    totalCost,
    totalProfit: roundedTotalProfit,
    totalCommission,
  };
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

export async function generateStaffCommissionPdf(
  params: StaffCommissionPdfParams
): Promise<jsPDF> {
  const {
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    logoUrl,
    month,
    startDate,
    endDate,
    generatedByName = 'Shop Administrator',
    reportRows,
    allPaymentsInMonth,
    totals,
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
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 182mm
  let y = 14;

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > pageH - 16) {
      doc.addPage();
      y = 16;
    }
  };

  // ==========================================
  // 1. BRANDED HEADER WITH LOGO
  // ==========================================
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

      // Clean white rounded backing for logo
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
  doc.setTextColor(203, 213, 225); // slate-300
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
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text(
    'Statement Purpose: Field Sales, Staff Base Salary & Profit Commission Report',
    shopInfoX,
    y + 24
  );

  // Right Side: Document Reference Tag
  const badgeW = 54;
  const badgeH = 22;
  const badgeX = marginX + contentW - badgeW - 5;
  const badgeY = y + 6;

  doc.setFillColor(30, 41, 59); // slate-800
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text('STAFF COMPENSATION', badgeX + badgeW / 2, badgeY + 6, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`MONTH: ${month}`, badgeX + badgeW / 2, badgeY + 12, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`${startDate} to ${endDate}`, badgeX + badgeW / 2, badgeY + 17.5, { align: 'center' });

  y += headerCardH + 4;

  // ==========================================
  // 2. PERIOD METADATA STRIP
  // ==========================================
  doc.setFillColor(248, 250, 252); // slate-50
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, 9, 1.5, 1.5, 'FD');

  const monthLabel = formatMonthDisplay(month);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('ACCOUNTING MONTH:', marginX + 4, y + 5.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(monthLabel, marginX + 38, y + 5.8);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('GENERATED ON:', marginX + 96, y + 5.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(new Date().toISOString().replace('T', ' ').slice(0, 16), marginX + 122, y + 5.8);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('AUDITED BY:', marginX + 152, y + 5.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(generatedByName.slice(0, 14), marginX + 171, y + 5.8);

  y += 12;

  // ==========================================
  // 3. EXECUTIVE 5 KPI SUMMARY CARDS
  // ==========================================
  const gap = 2.5;
  const cardW = (contentW - gap * 4) / 5;
  const cardH = 17;

  // 1. Total Base Salary (Indigo)
  doc.setFillColor(238, 242, 255); // indigo-50
  doc.setDrawColor(199, 210, 254);
  doc.roundedRect(marginX, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(67, 56, 202);
  doc.text('1. TOTAL SALARY', marginX + 2.5, y + 4.5);
  doc.setFontSize(9.5);
  doc.text(formatBHD(totals.totalSalary), marginX + 2.5, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(99, 102, 241);
  doc.text('Fixed base pay', marginX + 2.5, y + 14.5);

  // 2. Total Earned Commission (Amber)
  const c2X = marginX + cardW + gap;
  doc.setFillColor(254, 243, 199); // amber-50
  doc.setDrawColor(253, 230, 138);
  doc.roundedRect(c2X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(146, 64, 14);
  doc.text('2. EARNED COMM', c2X + 2.5, y + 4.5);
  doc.setFontSize(9.5);
  doc.text(formatBHD(totals.totalEarnedCommission), c2X + 2.5, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(180, 83, 9);
  doc.text('From actual profit', c2X + 2.5, y + 14.5);

  // 3. Total Commission Paid (Emerald)
  const c3X = marginX + (cardW + gap) * 2;
  doc.setFillColor(236, 253, 245); // emerald-50
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(c3X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(6, 95, 70);
  doc.text('3. COMM PAID', c3X + 2.5, y + 4.5);
  doc.setFontSize(9.5);
  doc.text(formatBHD(totals.totalCommissionPaid), c3X + 2.5, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(5, 150, 105);
  doc.text('Settled to date', c3X + 2.5, y + 14.5);

  // 4. Total Commission Unpaid (Rose)
  const c4X = marginX + (cardW + gap) * 3;
  doc.setFillColor(255, 241, 242); // rose-50
  doc.setDrawColor(254, 205, 211);
  doc.roundedRect(c4X, y, cardW, cardH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(159, 18, 57);
  doc.text('4. COMM UNPAID', c4X + 2.5, y + 4.5);
  doc.setFontSize(9.5);
  doc.text(formatBHD(totals.totalCommissionUnpaid), c4X + 2.5, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(225, 29, 72);
  doc.text('Pending payout', c4X + 2.5, y + 14.5);

  // 5. Total Salary + Earned Commission (Dark slate)
  const c5X = marginX + (cardW + gap) * 4;
  doc.setFillColor(15, 23, 42); // slate-900
  doc.roundedRect(c5X, y, cardW, cardH, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text('5. TOTAL PAYABLE', c5X + 2.5, y + 4.5);
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(formatBHD(totals.totalCombined), c5X + 2.5, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(148, 163, 184);
  doc.text('Salary + Comm', c5X + 2.5, y + 14.5);

  y += cardH + 4;

  // Formula Banner (Clean 2-line layout without text overlap)
  const formulaH = 10;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.roundedRect(marginX, y, contentW, formulaH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `COMPENSATION FORMULA: Total Payable (${formatBHD(totals.totalCombined)}) = Base Salary (${formatBHD(totals.totalSalary)}) + Earned Commission (${formatBHD(totals.totalEarnedCommission)})`,
    marginX + 4,
    y + 4.2
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Commission is calculated strictly from actual realized gross profit (Sales Revenue - Cost) proportionally. Unpaid commission remains tracked.',
    marginX + 4,
    y + 7.8
  );

  y += formulaH + 5;

  // ==========================================
  // 4. DETAILED STAFF BREAKDOWN TABLE
  // ==========================================
  checkPageBreak(30);

  // Section Header with subtitle cleanly separated below
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('SECTION 1: STAFF MONTHLY SALARY & COMMISSION BREAKDOWN', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('Itemized base salary, realized profit, earned commission, payments disbursed, and net balances', marginX, y + 4.2);

  y += 7.5;

  // Table Columns Widths (Total: 8 + 36 + 28 + 22 + 20 + 20 + 16 + 16 + 16 = 182mm)
  const colW = {
    idx: 8,
    staff: 36,
    model: 28,
    profit: 22,
    salary: 20,
    earned: 20,
    paid: 16,
    unpaid: 16,
    total: 16,
  };

  const renderStaffTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 7, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(51, 65, 85);

    let curX = marginX;
    doc.text('#', curX + 1.5, y + 4.6);
    curX += colW.idx;

    doc.text('STAFF MEMBER', curX + 1.5, y + 4.6);
    curX += colW.staff;

    doc.text('COMMISSION PLAN', curX + 1.5, y + 4.6);
    curX += colW.model;

    doc.text('GROSS PROFIT', curX + colW.profit - 1.5, y + 4.6, { align: 'right' });
    curX += colW.profit;

    doc.text('BASE SALARY', curX + colW.salary - 1.5, y + 4.6, { align: 'right' });
    curX += colW.salary;

    doc.text('EARNED COMM', curX + colW.earned - 1.5, y + 4.6, { align: 'right' });
    curX += colW.earned;

    doc.text('PAID', curX + colW.paid - 1.5, y + 4.6, { align: 'right' });
    curX += colW.paid;

    doc.text('UNPAID', curX + colW.unpaid - 1.5, y + 4.6, { align: 'right' });
    curX += colW.unpaid;

    doc.text('TOTAL', curX + colW.total - 1.5, y + 4.6, { align: 'right' });

    y += 7;
  };

  renderStaffTableHeader();

  if (reportRows.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('No staff members registered for this shop.', marginX + 4, y + 6);
    y += 10;
  } else {
    reportRows.forEach((row, idx) => {
      const rowHeight = 11;
      checkPageBreak(rowHeight + 2);

      const isEven = idx % 2 === 0;
      doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.15);
      doc.rect(marginX, y, contentW, rowHeight, 'FD');

      let curX = marginX;

      // Index
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(String(idx + 1), curX + 1.5, y + 6.5);
      curX += colW.idx;

      // Staff Name & Phone
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      const nameStr = row.salesman.name.slice(0, 22);
      doc.text(nameStr, curX + 1.5, y + 4.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      const contactStr = row.salesman.phone || row.salesman.nationalId || '-';
      doc.text(contactStr.slice(0, 22), curX + 1.5, y + 8.8);
      curX += colW.staff;

      // Commission Model Description
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      let modelText = 'No Commission';
      if (row.salesman.commissionType === 'fixed_block') {
        const bs = row.salesman.profitBlockSize || 5;
        const cb = row.salesman.commissionPerBlock || 0.25;
        modelText = `${bs} BD = ${cb} BD`;
      } else if (
        row.salesman.commissionType === 'percentage' ||
        (row.salesman.commissionRate && row.salesman.commissionRate > 0)
      ) {
        modelText = `${row.salesman.commissionRate}% Profit`;
      }
      doc.text(modelText.slice(0, 20), curX + 1.5, y + 4.5);
      doc.setFontSize(6);
      doc.setTextColor(148, 163, 184);
      doc.text(row.salesman.commissionType === 'fixed_block' ? 'Fixed Block' : 'Percentage', curX + 1.5, y + 8.8);
      curX += colW.model;

      // Profit / Sales
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(5, 150, 105);
      doc.text(`+${formatBHD(row.stats.grossProfit)}`, curX + colW.profit - 1.5, y + 4.5, {
        align: 'right',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(100, 116, 139);
      doc.text(`Sales: ${formatBHD(row.stats.totalSales)}`, curX + colW.profit - 1.5, y + 8.8, {
        align: 'right',
      });
      curX += colW.profit;

      // Base Salary
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(67, 56, 202); // indigo-700
      doc.text(formatBHD(row.monthlySalary), curX + colW.salary - 1.5, y + 6.5, { align: 'right' });
      curX += colW.salary;

      // Earned Commission
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(180, 83, 9); // amber-700
      doc.text(formatBHD(row.earnedCommission), curX + colW.earned - 1.5, y + 6.5, {
        align: 'right',
      });
      curX += colW.earned;

      // Paid
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(16, 185, 129);
      doc.text(formatBHD(row.commissionPaid), curX + colW.paid - 1.5, y + 6.5, { align: 'right' });
      curX += colW.paid;

      // Unpaid
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(row.commissionUnpaid > 0 ? 225 : 100, row.commissionUnpaid > 0 ? 29 : 116, row.commissionUnpaid > 0 ? 72 : 139);
      doc.text(formatBHD(row.commissionUnpaid), curX + colW.unpaid - 1.5, y + 6.5, {
        align: 'right',
      });
      curX += colW.unpaid;

      // Total (Salary + Earned Commission)
      doc.setFillColor(238, 242, 255);
      doc.rect(curX, y, colW.total, rowHeight, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(
        formatBHD(row.totalSalaryPlusEarnedCommission),
        curX + colW.total - 1.5,
        y + 6.5,
        { align: 'right' }
      );

      y += rowHeight;
    });

    // Table Subtotal Summary Row
    checkPageBreak(8);
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 7.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('TOTAL AUDITED VALUES:', marginX + 2, y + 4.8);

    // Sum Salary
    let curX = marginX + colW.idx + colW.staff + colW.model + colW.profit;
    doc.setTextColor(67, 56, 202);
    doc.text(formatBHD(totals.totalSalary), curX + colW.salary - 1.5, y + 4.8, { align: 'right' });
    curX += colW.salary;

    // Sum Earned Comm
    doc.setTextColor(180, 83, 9);
    doc.text(formatBHD(totals.totalEarnedCommission), curX + colW.earned - 1.5, y + 4.8, {
      align: 'right',
    });
    curX += colW.earned;

    // Sum Paid
    doc.setTextColor(16, 185, 129);
    doc.text(formatBHD(totals.totalCommissionPaid), curX + colW.paid - 1.5, y + 4.8, {
      align: 'right',
    });
    curX += colW.paid;

    // Sum Unpaid
    doc.setTextColor(225, 29, 72);
    doc.text(formatBHD(totals.totalCommissionUnpaid), curX + colW.unpaid - 1.5, y + 4.8, {
      align: 'right',
    });
    curX += colW.unpaid;

    // Sum Total Combined
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(8);
    doc.text(formatBHD(totals.totalCombined), curX + colW.total - 1.5, y + 4.8, { align: 'right' });

    y += 12;
  }

  // ==========================================
  // 5. COMMISSION DISBURSEMENTS IN PERIOD (PAYMENTS LOG)
  // ==========================================
  checkPageBreak(28);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('SECTION 2: COMMISSION PAYMENT DISBURSEMENTS IN PERIOD', marginX, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('Disbursements logged to settle staff commissions during this month', marginX, y + 4.2);

  y += 7.5;

  const payCols = {
    idx: 8,
    date: 24,
    staff: 44,
    amount: 28,
    paidBy: 34,
    notes: 44,
  };

  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.rect(marginX, y, contentW, 6.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(51, 65, 85);

  let pX = marginX;
  doc.text('#', pX + 1.5, y + 4.2);
  pX += payCols.idx;
  doc.text('PAYMENT DATE', pX + 1.5, y + 4.2);
  pX += payCols.date;
  doc.text('STAFF MEMBER', pX + 1.5, y + 4.2);
  pX += payCols.staff;
  doc.text('AMOUNT DISBURSED', pX + payCols.amount - 1.5, y + 4.2, { align: 'right' });
  pX += payCols.amount;
  doc.text('PAID BY', pX + 1.5, y + 4.2);
  pX += payCols.paidBy;
  doc.text('NOTES / REFERENCE', pX + 1.5, y + 4.2);

  y += 6.5;

  if (allPaymentsInMonth.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.rect(marginX, y, contentW, 7, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('No commission payments were disbursed during this period.', marginX + 4, y + 4.5);
    y += 11;
  } else {
    allPaymentsInMonth.forEach((p, pIdx) => {
      checkPageBreak(8);

      const isEven = pIdx % 2 === 0;
      doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.15);
      doc.rect(marginX, y, contentW, 7, 'FD');

      let curPx = marginX;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(String(pIdx + 1), curPx + 1.5, y + 4.5);
      curPx += payCols.idx;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(p.paymentDate || '-', curPx + 1.5, y + 4.5);
      curPx += payCols.date;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(51, 65, 85);
      doc.text(p.salesmanName || '-', curPx + 1.5, y + 4.5);
      curPx += payCols.staff;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(16, 185, 129);
      doc.text(formatBHD(p.amount), curPx + payCols.amount - 1.5, y + 4.5, { align: 'right' });
      curPx += payCols.amount;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text((p.paidByName || 'Shop Admin').slice(0, 20), curPx + 1.5, y + 4.5);
      curPx += payCols.paidBy;

      doc.setTextColor(100, 116, 139);
      doc.text((p.notes || '-').slice(0, 30), curPx + 1.5, y + 4.5);

      y += 7;
    });

    y += 5;
  }

  // ==========================================
  // 6. SETTLEMENT RECONCILIATION SUMMARY BOX
  // ==========================================
  checkPageBreak(35);

  const reconCardH = 26;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, reconCardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('MONTHLY COMPENSATION AUDIT RECONCILIATION', marginX + 4, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text('(+) Total Staff Monthly Base Salaries:', marginX + 4, y + 11);
  doc.text('(+) Total Earned Gross Profit Commissions:', marginX + 4, y + 15.5);
  doc.text('(-) Less: Commission Payments Disbursed:', marginX + 4, y + 20);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(67, 56, 202);
  doc.text(formatBHD(totals.totalSalary), marginX + 90, y + 11, { align: 'right' });
  doc.setTextColor(180, 83, 9);
  doc.text(formatBHD(totals.totalEarnedCommission), marginX + 90, y + 15.5, { align: 'right' });
  doc.setTextColor(16, 185, 129);
  doc.text(`-${formatBHD(totals.totalCommissionPaid)}`, marginX + 90, y + 20, { align: 'right' });

  // Right Side Dark Highlight Card
  const darkCardW = contentW - 98;
  const darkCardX = marginX + contentW - darkCardW - 3;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(darkCardX, y + 3, darkCardW, 20, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(250, 204, 21); // amber-400
  doc.text('TOTAL COMPENSATION PAYABLE:', darkCardX + 4, y + 8);
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text(formatBHD(totals.totalCombined), darkCardX + 4, y + 15.5);

  y += reconCardH + 7;

  // ==========================================
  // 7. SECTION 3: STAFF ITEM-WISE SALES & COMMISSION HISTORY
  // ==========================================
  if (reportRows.length > 0) {
    checkPageBreak(36);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('SECTION 3: ITEM-WISE SALES & COMMISSION STATEMENT BY STAFF', marginX, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Complete item-level sales, realized profit, commission attribution, and separate salary vs. commission totals for ${monthLabel}`,
      marginX,
      y + 4.2
    );

    y += 8;

    // Columns totaling 182mm: 24 + 25 + 57 + 12 + 22 + 21 + 21 = 182mm
    const itemCols = {
      date: 24,
      inv: 25,
      item: 57,
      qty: 12,
      sales: 22,
      profit: 21,
      comm: 21,
    };

    const renderItemTableHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentW, 6.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.3);
      doc.setTextColor(51, 65, 85);

      let cX = marginX;
      doc.text('SALE DATE', cX + 1.5, y + 4.3);
      cX += itemCols.date;
      doc.text('INVOICE #', cX + 1.5, y + 4.3);
      cX += itemCols.inv;
      doc.text('ITEM NAME', cX + 1.5, y + 4.3);
      cX += itemCols.item;
      doc.text('QTY', cX + itemCols.qty - 1.5, y + 4.3, { align: 'right' });
      cX += itemCols.qty;
      doc.text('SALES AMT', cX + itemCols.sales - 1.5, y + 4.3, { align: 'right' });
      cX += itemCols.sales;
      doc.text('PROFIT', cX + itemCols.profit - 1.5, y + 4.3, { align: 'right' });
      cX += itemCols.profit;
      doc.text('COMMISSION', cX + itemCols.comm - 1.5, y + 4.3, { align: 'right' });
      y += 6.5;
    };

    reportRows.forEach((row, staffIdx) => {
      if (staffIdx > 0) {
        y += 4;
      }
      checkPageBreak(34);

      // Staff Header Card with Name, Month/Year, Salary, Commission & Combined Total
      const staffCardH = 18;
      doc.setFillColor(30, 41, 59); // slate-800
      doc.roundedRect(marginX, y, contentW, staffCardH, 1.8, 1.8, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(255, 255, 255);
      doc.text(`STAFF: ${row.salesman.name}`, marginX + 4, y + 6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(203, 213, 225);
      const subMeta = [
        `Period: ${monthLabel}`,
        row.salesman.phone ? `Tel: ${row.salesman.phone}` : '',
        `Plan: ${row.commissionInfo.description}`,
      ]
        .filter(Boolean)
        .join('   |   ');
      doc.text(subMeta.slice(0, 95), marginX + 4, y + 11.2);

      // Separate Salary / Commission / Combined badges right inside the banner bottom/right
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(199, 210, 254);
      doc.text(`Salary: ${formatBHD(row.monthlySalary)}`, marginX + 4, y + 15.6);

      doc.setTextColor(253, 224, 71);
      doc.text(`Commission Earned: ${formatBHD(row.earnedCommission)}`, marginX + 58, y + 15.6);

      doc.setTextColor(110, 231, 183);
      doc.text(
        `Combined Total (Salary + Commission): ${formatBHD(row.totalSalaryPlusEarnedCommission)}`,
        marginX + contentW - 4,
        y + 15.6,
        { align: 'right' }
      );

      y += staffCardH + 1.5;

      const breakdown = buildStaffItemWiseSalesRows(
        row.salesman,
        row.stats.sales || [],
        row.earnedCommission
      );

      renderItemTableHeader();

      if (breakdown.items.length === 0) {
        checkPageBreak(8);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.15);
        doc.rect(marginX, y, contentW, 7, 'FD');
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text(`No item sales recorded for ${row.salesman.name} during ${monthLabel}.`, marginX + 4, y + 4.6);
        y += 7;
      } else {
        breakdown.items.forEach((it, idx) => {
          const rowH = 6.6;
          if (y + rowH > pageH - 18) {
            doc.addPage();
            y = 16;
            renderItemTableHeader();
          }

          const isEven = idx % 2 === 0;
          doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.12);
          doc.rect(marginX, y, contentW, rowH, 'FD');

          let cX = marginX;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.5);
          doc.setTextColor(71, 85, 105);
          doc.text(it.saleDate, cX + 1.5, y + 4.4);
          cX += itemCols.date;

          doc.setFont('helvetica', 'bold');
          doc.setTextColor(37, 99, 235);
          doc.text((it.invoiceNumber || '-').slice(0, 16), cX + 1.5, y + 4.4);
          cX += itemCols.inv;

          doc.setFont('helvetica', 'normal');
          doc.setTextColor(15, 23, 42);
          doc.text((it.itemName || 'Item').slice(0, 38), cX + 1.5, y + 4.4);
          cX += itemCols.item;

          doc.setFont('helvetica', 'bold');
          doc.setTextColor(51, 65, 85);
          doc.text(String(it.quantity), cX + itemCols.qty - 1.5, y + 4.4, { align: 'right' });
          cX += itemCols.qty;

          doc.setFont('helvetica', 'normal');
          doc.setTextColor(15, 23, 42);
          doc.text(formatBHD(it.salesAmount), cX + itemCols.sales - 1.5, y + 4.4, { align: 'right' });
          cX += itemCols.sales;

          doc.setFont('helvetica', 'bold');
          doc.setTextColor(it.profitAmount >= 0 ? 5 : 225, it.profitAmount >= 0 ? 150 : 29, it.profitAmount >= 0 ? 105 : 72);
          doc.text(formatBHD(it.profitAmount), cX + itemCols.profit - 1.5, y + 4.4, { align: 'right' });
          cX += itemCols.profit;

          doc.setFont('helvetica', 'bold');
          doc.setTextColor(180, 83, 9);
          doc.text(formatBHD(it.commissionAmount), cX + itemCols.comm - 1.5, y + 4.4, { align: 'right' });

          y += rowH;
        });
      }

      // Item-wise Table Subtotal Row + Separate Final Salary & Commission Summary Strip
      checkPageBreak(17);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentW, 7, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(15, 23, 42);
      doc.text(`ITEM TOTALS (${row.salesman.name.slice(0, 24)}):`, marginX + 2, y + 4.6);

      let sX = marginX + itemCols.date + itemCols.inv + itemCols.item;
      doc.text(String(breakdown.totalQty), sX + itemCols.qty - 1.5, y + 4.6, { align: 'right' });
      sX += itemCols.qty;
      doc.text(formatBHD(breakdown.totalSales), sX + itemCols.sales - 1.5, y + 4.6, { align: 'right' });
      sX += itemCols.sales;
      doc.setTextColor(5, 150, 105);
      doc.text(formatBHD(breakdown.totalProfit), sX + itemCols.profit - 1.5, y + 4.6, { align: 'right' });
      sX += itemCols.profit;
      doc.setTextColor(180, 83, 9);
      doc.text(formatBHD(row.earnedCommission), sX + itemCols.comm - 1.5, y + 4.6, { align: 'right' });

      y += 7;

      // Separate Final Compensation Summary Bar for Staff Member
      doc.setFillColor(238, 242, 255);
      doc.setDrawColor(199, 210, 254);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentW, 7.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(67, 56, 202);
      doc.text(`Final Monthly Salary: ${formatBHD(row.monthlySalary)}`, marginX + 3, y + 4.9);

      doc.setTextColor(146, 64, 14);
      doc.text(`Final Total Commission: ${formatBHD(row.earnedCommission)}`, marginX + 66, y + 4.9);

      doc.setTextColor(15, 23, 42);
      doc.text(
        `Combined Total (Salary + Commission): ${formatBHD(row.totalSalaryPlusEarnedCommission)}`,
        marginX + contentW - 3,
        y + 4.9,
        { align: 'right' }
      );

      y += 10.5;
    });
  }

  y += 2;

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
  doc.text('MANAGEMENT / PROPRIETOR APPROVAL & SEAL:', sig2X, y + 4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Authorized Signatory: ____________   |   Date: ____________', sig2X, y + 15);

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `QUICK BILL POS - Staff Salary & Commission Report  |  Month: ${month}  |  Page ${i} of ${totalPages}`,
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

export async function downloadStaffCommissionPdf(
  params: StaffCommissionPdfParams,
  filename?: string
): Promise<void> {
  const doc = await generateStaffCommissionPdf(params);
  const safeName =
    filename ||
    `Staff_Commission_Report_${params.month.replace(/[\s/\\:]+/g, '_')}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(safeName);
}

/**
 * Generates an A4 PDF of a specific staff/salesman's complete item-wise sales history,
 * strictly respecting the selected date range and filters.
 */
export async function generateStaffSalesHistoryPdf(
  params: StaffSalesHistoryPdfParams
): Promise<jsPDF> {
  const {
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    logoUrl,
    salesman,
    sales,
    dateRangeLabel,
    filterSummary,
    currentHandCash,
    generatedByName = 'Shop Administrator',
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
    if (y + neededHeight > pageH - 16) {
      doc.addPage();
      y = 16;
    }
  };

  // 1. Header Banner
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
  doc.text('Staff Item-Wise Sales History & Commission Statement', shopInfoX, y + 24);

  const badgeW = 54;
  const badgeH = 22;
  const badgeX = marginX + contentW - badgeW - 5;
  const badgeY = y + 6;
  doc.setFillColor(30, 41, 59);
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(250, 204, 21);
  doc.text('STAFF SALES HISTORY', badgeX + badgeW / 2, badgeY + 6.5, { align: 'center' });
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(salesman.name.slice(0, 20), badgeX + badgeW / 2, badgeY + 12.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(dateRangeLabel.slice(0, 26), badgeX + badgeW / 2, badgeY + 18, { align: 'center' });

  y += headerCardH + 4;

  // 2. Staff Info & Filter Metadata Strip
  const metaH = filterSummary ? 15 : 10;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, metaH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`STAFF: ${salesman.name}`, marginX + 4, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Phone: ${salesman.phone || '-'}   |   Period: ${dateRangeLabel}`,
    marginX + 66,
    y + 5.5
  );

  if (filterSummary) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Active Filters: ${filterSummary}`.slice(0, 105), marginX + 4, y + 11.2);
  }

  y += metaH + 4;

  // Compute reconciled item-wise breakdown & filtered summary
  const breakdown = buildStaffItemWiseSalesRows(salesman, sales);
  const activeSalesCount = (() => {
    const keys = new Set<string>();
    (sales || []).forEach((s) => {
      if (s && s.status !== 'refunded') keys.add(s.id || s.invoiceNumber);
    });
    return keys.size;
  })();
  const commResult = calculateStaffProfitCommission(salesman, breakdown.totalProfit);
  const salaryVal =
    typeof salesman.monthlySalary === 'number' && salesman.monthlySalary > 0
      ? Number(salesman.monthlySalary.toFixed(3))
      : 0;

  // 3. Summary KPI Cards (4 cards across 182mm)
  const kpiGap = 3;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpiH = 16;

  // Card 1: Filtered Sales
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(marginX, y, kpiW, kpiH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(29, 78, 216);
  doc.text('FILTERED SALES', marginX + 2.5, y + 4.8);
  doc.setFontSize(9.5);
  doc.text(formatBHD(breakdown.totalSales), marginX + 2.5, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.text(`${activeSalesCount} inv / ${breakdown.totalQty} pcs`, marginX + 2.5, y + 14.2);

  // Card 2: Realized Profit
  const k2X = marginX + kpiW + kpiGap;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(k2X, y, kpiW, kpiH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(6, 95, 70);
  doc.text('REALIZED PROFIT', k2X + 2.5, y + 4.8);
  doc.setFontSize(9.5);
  doc.text(formatBHD(breakdown.totalProfit), k2X + 2.5, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.text('Sales revenue - Cost', k2X + 2.5, y + 14.2);

  // Card 3: Item-Wise Commission Earned
  const k3X = marginX + (kpiW + kpiGap) * 2;
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(253, 230, 138);
  doc.roundedRect(k3X, y, kpiW, kpiH, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(146, 64, 14);
  doc.text('EARNED COMMISSION', k3X + 2.5, y + 4.8);
  doc.setFontSize(9.5);
  doc.text(formatBHD(commResult.earnedCommission), k3X + 2.5, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.text(commResult.description.slice(0, 26), k3X + 2.5, y + 14.2);

  // Card 4: Salary & Hand Cash Reference
  const k4X = marginX + (kpiW + kpiGap) * 3;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(k4X, y, kpiW, kpiH, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(250, 204, 21);
  doc.text('MONTHLY SALARY', k4X + 2.5, y + 4.8);
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(formatBHD(salaryVal), k4X + 2.5, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(148, 163, 184);
  doc.text(
    currentHandCash !== undefined ? `Hand Cash: ${formatBHD(currentHandCash)}` : 'Fixed base salary',
    k4X + 2.5,
    y + 14.2
  );

  y += kpiH + 5;

  // 4. Complete Item-Wise Sales History Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text('COMPLETE ITEM-WISE SALES HISTORY', marginX, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Showing ${breakdown.items.length} sold item line(s) across ${activeSalesCount} invoice(s)`, marginX, y + 4.2);
  y += 7.5;

  // Columns totaling 182mm: 21 + 21 + 28 + 44 + 10 + 20 + 19 + 19 = 182mm
  const cols = {
    date: 21,
    inv: 21,
    customer: 28,
    item: 44,
    qty: 10,
    sales: 20,
    profit: 19,
    comm: 19,
  };

  const renderHistoryHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 6.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(51, 65, 85);

    let x = marginX;
    doc.text('DATE', x + 1.2, y + 4.5);
    x += cols.date;
    doc.text('INVOICE #', x + 1.2, y + 4.5);
    x += cols.inv;
    doc.text('CUSTOMER', x + 1.2, y + 4.5);
    x += cols.customer;
    doc.text('ITEM NAME', x + 1.2, y + 4.5);
    x += cols.item;
    doc.text('QTY', x + cols.qty - 1.2, y + 4.5, { align: 'right' });
    x += cols.qty;
    doc.text('SALES AMT', x + cols.sales - 1.2, y + 4.5, { align: 'right' });
    x += cols.sales;
    doc.text('PROFIT', x + cols.profit - 1.2, y + 4.5, { align: 'right' });
    x += cols.profit;
    doc.text('COMM.', x + cols.comm - 1.2, y + 4.5, { align: 'right' });
    y += 6.8;
  };

  renderHistoryHeader();

  if (breakdown.items.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.rect(marginX, y, contentW, 9, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('No sales records match the selected date range or filters.', marginX + 4, y + 5.8);
    y += 12;
  } else {
    breakdown.items.forEach((it, idx) => {
      const rowH = 6.6;
      if (y + rowH > pageH - 18) {
        doc.addPage();
        y = 16;
        renderHistoryHeader();
      }

      const isEven = idx % 2 === 0;
      doc.setFillColor(isEven ? 255 : 248, isEven ? 255 : 250, isEven ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.12);
      doc.rect(marginX, y, contentW, rowH, 'FD');

      let x = marginX;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
      doc.setTextColor(71, 85, 105);
      doc.text(it.saleDate, x + 1.2, y + 4.4);
      x += cols.date;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 235);
      doc.text((it.invoiceNumber || '-').slice(0, 14), x + 1.2, y + 4.4);
      x += cols.inv;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text((it.customerName || '-').slice(0, 18), x + 1.2, y + 4.4);
      x += cols.customer;

      doc.setTextColor(15, 23, 42);
      doc.text((it.itemName || 'Item').slice(0, 29), x + 1.2, y + 4.4);
      x += cols.item;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(51, 65, 85);
      doc.text(String(it.quantity), x + cols.qty - 1.2, y + 4.4, { align: 'right' });
      x += cols.qty;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(formatBHD(it.salesAmount), x + cols.sales - 1.2, y + 4.4, { align: 'right' });
      x += cols.sales;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(it.profitAmount >= 0 ? 5 : 225, it.profitAmount >= 0 ? 150 : 29, it.profitAmount >= 0 ? 105 : 72);
      doc.text(formatBHD(it.profitAmount), x + cols.profit - 1.2, y + 4.4, { align: 'right' });
      x += cols.profit;

      doc.setTextColor(180, 83, 9);
      doc.text(formatBHD(it.commissionAmount), x + cols.comm - 1.2, y + 4.4, { align: 'right' });

      y += rowH;
    });

    // Totals Row
    checkPageBreak(12);
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(marginX, y, contentW, 7.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('FILTERED TOTALS:', marginX + 2, y + 4.9);

    let x = marginX + cols.date + cols.inv + cols.customer + cols.item;
    doc.text(String(breakdown.totalQty), x + cols.qty - 1.2, y + 4.9, { align: 'right' });
    x += cols.qty;
    doc.text(formatBHD(breakdown.totalSales), x + cols.sales - 1.2, y + 4.9, { align: 'right' });
    x += cols.sales;
    doc.setTextColor(5, 150, 105);
    doc.text(formatBHD(breakdown.totalProfit), x + cols.profit - 1.2, y + 4.9, { align: 'right' });
    x += cols.profit;
    doc.setTextColor(180, 83, 9);
    doc.text(formatBHD(commResult.earnedCommission), x + cols.comm - 1.2, y + 4.9, { align: 'right' });
    y += 10;
  }

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `QUICK BILL POS - Sales History (${salesman.name})  |  ${dateRangeLabel}  |  Page ${i} of ${totalPages}`,
      marginX,
      pageH - 7
    );
    doc.text(
      `Prepared by: ${generatedByName}  |  ${new Date().toLocaleString()}`,
      pageW - marginX,
      pageH - 7,
      { align: 'right' }
    );
  }

  return doc;
}

export async function downloadStaffSalesHistoryPdf(
  params: StaffSalesHistoryPdfParams,
  filename?: string
): Promise<void> {
  const doc = await generateStaffSalesHistoryPdf(params);
  const safeStaff = params.salesman.name.replace(/[\s/\\:]+/g, '_');
  const safeName =
    filename ||
    `Staff_Sales_History_${safeStaff}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(safeName);
}

// ==========================================
// PART 6: COMPREHENSIVE STAFF REPORTS (7 PDF TYPES + CSV)
// ==========================================

export type StaffDocumentReportType =
  | 'complete_sales'
  | 'invoice_wise'
  | 'item_wise_sales'
  | 'monthly_sales'
  | 'item_wise_commission'
  | 'monthly_salary_commission'
  | 'date_range_sales';

export interface StaffProfileDocumentParams {
  reportType: StaffDocumentReportType;
  shopName: string;
  shopLocation?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVatNumber?: string;
  logoUrl?: string;
  staff: UserStaff;
  roleLabel?: string;
  dateRangeLabel: string;
  monthLabel?: string;
  sales: Sale[];
  refundedSales?: Sale[];
  earnedCommission: number;
  monthlySalary: number;
  salaryPaid?: number;
  commissionPaid?: number;
  netAdjustments?: number;
  adjustments?: StaffCommissionAdjustment[];
  payments?: StaffCommissionPayment[];
  rule?: StaffCommissionRule;
  generatedByName?: string;
}

const REPORT_TYPE_TITLES: Record<StaffDocumentReportType, { title: string; subtitle: string; code: string }> = {
  complete_sales: {
    title: 'COMPLETE STAFF SALES HISTORY',
    subtitle: 'Full Invoice & Sales Attribution Record (Main Shop Drawer Workflow)',
    code: 'Complete Sales',
  },
  invoice_wise: {
    title: 'INVOICE-WISE SALES HISTORY',
    subtitle: 'Detailed Invoice Breakdown, Payments, Due & Profit Contribution',
    code: 'Invoice-Wise',
  },
  item_wise_sales: {
    title: 'ITEM-WISE SALES REPORT',
    subtitle: 'Line-by-Line Product Sales, Quantities, Cost & Realized Profit',
    code: 'Item-Wise Sales',
  },
  monthly_sales: {
    title: 'MONTHLY STAFF SALES REPORT',
    subtitle: 'Monthly Sales Volume, Discounts, Payments & Profit Summary',
    code: 'Monthly Sales',
  },
  item_wise_commission: {
    title: 'ITEM-WISE COMMISSION HISTORY',
    subtitle: 'Snapshot-Verified Item Commission Breakdown & Rule Attribution',
    code: 'Item Commission',
  },
  monthly_salary_commission: {
    title: 'MONTHLY SALARY & COMMISSION STATEMENT',
    subtitle: 'Salary, Commission, Manual Adjustments, Payments & Remaining Balances',
    code: 'Salary & Commission',
  },
  date_range_sales: {
    title: 'CUSTOM DATE-RANGE SALES REPORT',
    subtitle: 'Period-Scoped Staff Sales, Profit & Commission Summary',
    code: 'Date-Range Sales',
  },
};

function resolveStaffSaleCommission(sale: Sale, staff: UserStaff): number {
  if (sale.status === 'refunded') return 0;
  if (sale.commissionSnapshot && sale.commissionSnapshot.status !== 'unassigned') {
    return Number((sale.commissionSnapshot.earnedCommission || 0).toFixed(3));
  }
  const profit = getSaleProfit(sale);
  const qty = (sale.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  return calculateStaffProfitCommission(staff as any, profit, sale.grandTotal || 0, qty).earnedCommission;
}

export async function generateStaffDocumentPdf(params: StaffProfileDocumentParams): Promise<jsPDF> {
  const {
    reportType,
    shopName,
    shopLocation = '',
    shopPhone = '',
    shopCr = '',
    shopVatNumber = '',
    logoUrl,
    staff,
    roleLabel = staff.customRoleName || staff.role || 'Staff',
    dateRangeLabel,
    sales,
    refundedSales = [],
    earnedCommission,
    monthlySalary,
    salaryPaid = 0,
    commissionPaid = 0,
    netAdjustments = 0,
    adjustments = [],
    payments = [],
    generatedByName = 'Shop Administrator',
  } = params;

  const meta = REPORT_TYPE_TITLES[reportType] || REPORT_TYPE_TITLES.complete_sales;
  const logoData = await loadLogoAsPng(logoUrl);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  let y = 14;

  const checkPageBreak = (neededH: number) => {
    if (y + neededH > pageH - 18) {
      doc.addPage();
      y = 16;
    }
  };

  // Header Banner
  const headerH = 34;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, y, contentW, headerH, 2.5, 2.5, 'F');

  let shopInfoX = marginX + 6;
  if (logoData) {
    try {
      const maxH = 19;
      const maxW = 26;
      const ratio = logoData.width / (logoData.height || 1);
      let drawW = maxH * ratio;
      let drawH = maxH;
      if (drawW > maxW) {
        drawW = maxW;
        drawH = maxW / (ratio || 1);
      }
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(marginX + 5, y + 7, drawW + 3, drawH + 3, 1.5, 1.5, 'F');
      doc.addImage(logoData.dataUrl, 'PNG', marginX + 6.5, y + 8.5, drawW, drawH);
      shopInfoX = marginX + drawW + 12;
    } catch {
      shopInfoX = marginX + 6;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(255, 255, 255);
  doc.text((shopName || 'QUICK BILL POS').toUpperCase(), shopInfoX, y + 8.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(203, 213, 225);
  if (shopLocation) doc.text(shopLocation.slice(0, 58), shopInfoX, y + 14);
  const subParts = [shopPhone ? `Tel: ${shopPhone}` : '', shopCr ? `CR: ${shopCr}` : '', shopVatNumber ? `TRN: ${shopVatNumber}` : ''].filter(Boolean);
  if (subParts.length > 0) {
    doc.text(subParts.join('  |  '), shopInfoX, y + (shopLocation ? 19 : 14));
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184);
  doc.text(meta.subtitle.slice(0, 72), shopInfoX, y + 25);

  const badgeW = 54;
  const badgeH = 22;
  const badgeX = marginX + contentW - badgeW - 5;
  const badgeY = y + 6;
  doc.setFillColor(30, 41, 59);
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(56, 189, 248);
  doc.text(meta.code.toUpperCase(), badgeX + badgeW / 2, badgeY + 6.5, { align: 'center' });
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text((staff.name || 'Staff').slice(0, 20), badgeX + badgeW / 2, badgeY + 12.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  doc.setTextColor(148, 163, 184);
  doc.text(dateRangeLabel.slice(0, 26), badgeX + badgeW / 2, badgeY + 18, { align: 'center' });

  y += headerH + 4;

  // Staff Meta Strip (Explicitly notes Cash goes to Main Drawer, zero Hand Cash)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, y, contentW, 11, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`STAFF: ${staff.name} (${roleLabel})`, marginX + 4, y + 4.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text(`Phone: ${staff.phone || '-'}   |   Period: ${dateRangeLabel}`, marginX + 4, y + 9);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(3, 105, 161);
  doc.text('Main Cash Drawer Mode (No Staff Hand Cash)', pageW - marginX - 4, y + 6.8, { align: 'right' });
  y += 15;

  const activeSales = (sales || []).filter((s) => s.status !== 'refunded');
  const netSales = Number(activeSales.reduce((s, x) => s + (x.grandTotal || 0), 0).toFixed(3));
  const totalProfit = Number(activeSales.reduce((s, x) => s + getSaleProfit(x), 0).toFixed(3));
  const paidTotal = Number(activeSales.reduce((s, x) => s + (x.paidAmount || 0), 0).toFixed(3));
  const dueTotal = Number(activeSales.reduce((s, x) => s + (x.dueAmount || 0), 0).toFixed(3));

  // KPI Strip (4 cards)
  const kpiGap = 3;
  const kpiW = (contentW - kpiGap * 3) / 4;
  const kpiH = 16;
  const drawKpi = (idx: number, title: string, value: string, sub: string, bg: [number, number, number], fg: [number, number, number]) => {
    const x = marginX + (kpiW + kpiGap) * idx;
    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, kpiW, kpiH, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(fg[0], fg[1], fg[2]);
    doc.text(title, x + 2.5, y + 4.8);
    doc.setFontSize(9.2);
    doc.text(value, x + 2.5, y + 10.4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.text(sub.slice(0, 26), x + 2.5, y + 14.2);
  };

  drawKpi(0, 'NET SALES', formatBHD(netSales), `${activeSales.length} active invoice(s)`, [239, 246, 255], [29, 78, 216]);
  drawKpi(1, 'PAID / DUE', `${formatBHD(paidTotal)}`, `Due: ${formatBHD(dueTotal)}`, [240, 253, 244], [21, 128, 61]);
  drawKpi(2, 'EARNED COMMISSION', formatBHD(earnedCommission), `Profit: ${formatBHD(totalProfit)}`, [254, 243, 199], [180, 83, 9]);
  const adjustedComm = Number(Math.max(0, earnedCommission + netAdjustments).toFixed(3));
  drawKpi(
    3,
    'MONTHLY SALARY',
    formatBHD(monthlySalary),
    `Combined: ${formatBHD(monthlySalary + adjustedComm)}`,
    [241, 245, 249],
    [15, 23, 42]
  );
  y += kpiH + 6;

  // Report Body by Type
  if (reportType === 'monthly_salary_commission') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text('SALARY & COMMISSION STATEMENT SUMMARY', marginX, y);
    y += 5;

    const remSalary = Number(Math.max(0, monthlySalary - salaryPaid).toFixed(3));
    const remComm = Number(Math.max(0, adjustedComm - commissionPaid).toFixed(3));
    const summaryRows: Array<[string, string]> = [
      ['Monthly Fixed Salary', formatBHD(monthlySalary)],
      ['Salary Paid', formatBHD(salaryPaid)],
      ['Remaining Salary Payable', formatBHD(remSalary)],
      ['Earned Sales Commission (from snapshots)', formatBHD(earnedCommission)],
      ['Manual Adjustments (Bonus / Deduction)', `${netAdjustments >= 0 ? '+' : ''}${formatBHD(netAdjustments)}`],
      ['Net Adjusted Commission', formatBHD(adjustedComm)],
      ['Commission Paid', formatBHD(commissionPaid)],
      ['Remaining Commission Payable', formatBHD(remComm)],
      ['TOTAL REMAINING PAYABLE', formatBHD(remSalary + remComm)],
    ];

    summaryRows.forEach(([label, val], i) => {
      checkPageBreak(7.5);
      const isTotal = i === summaryRows.length - 1;
      doc.setFillColor(isTotal ? 15 : i % 2 === 0 ? 255 : 248, isTotal ? 23 : i % 2 === 0 ? 255 : 250, isTotal ? 42 : i % 2 === 0 ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, 7, 'FD');
      doc.setFont('helvetica', isTotal ? 'bold' : 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(isTotal ? 255 : 51, isTotal ? 255 : 65, isTotal ? 255 : 85);
      doc.text(label, marginX + 3, y + 4.7);
      doc.setFont('helvetica', 'bold');
      doc.text(val, pageW - marginX - 3, y + 4.7, { align: 'right' });
      y += 7;
    });
    y += 6;

    if (adjustments.length > 0) {
      checkPageBreak(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text('COMMISSION ADJUSTMENT LOG', marginX, y);
      y += 4.5;
      adjustments.forEach((adj, idx) => {
        checkPageBreak(7);
        doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(marginX, y, contentW, 6.5, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(51, 65, 85);
        doc.text(`${adj.date}  |  ${adj.adjustmentType.toUpperCase()}  |  ${adj.reason}`.slice(0, 75), marginX + 2.5, y + 4.3);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(adj.adjustmentType === 'deduction' ? 190 : 5, adj.adjustmentType === 'deduction' ? 18 : 150, adj.adjustmentType === 'deduction' ? 60 : 105);
        doc.text(`${adj.adjustmentType === 'deduction' ? '-' : '+'}${formatBHD(adj.amount)}`, pageW - marginX - 2.5, y + 4.3, { align: 'right' });
        y += 6.5;
      });
      y += 5;
    }

    if (payments.length > 0) {
      checkPageBreak(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text('SALARY & COMMISSION PAYMENTS RECORDED', marginX, y);
      y += 4.5;
      payments.forEach((p, idx) => {
        checkPageBreak(7);
        doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(marginX, y, contentW, 6.5, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(51, 65, 85);
        const cat = p.paymentCategory === 'salary' ? 'SALARY' : 'COMMISSION';
        doc.text(`${p.paymentDate}  |  ${cat}  |  ${p.paymentMethod || 'Cash'}  |  ${p.notes || '-'}`.slice(0, 75), marginX + 2.5, y + 4.3);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(formatBHD(p.amount), pageW - marginX - 2.5, y + 4.3, { align: 'right' });
        y += 6.5;
      });
    }
  } else if (reportType === 'item_wise_sales' || reportType === 'item_wise_commission') {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(meta.title, marginX, y);
    y += 5;

    const syntheticSm: Salesman = {
      id: staff.id,
      name: staff.name,
      phone: staff.phone || '',
      active: staff.active,
      createdAt: staff.createdAt || '',
      commissionType: staff.commissionType,
      commissionRate: staff.commissionRate,
      profitBlockSize: staff.profitBlockSize,
      commissionPerBlock: staff.commissionPerBlock,
      fixedAmountPerItem: staff.fixedAmountPerItem,
      eligibleCategories: staff.eligibleCategories,
      excludedProductIds: staff.excludedProductIds,
      itemRates: staff.itemRates,
    };
    const breakdown = buildStaffItemWiseSalesRows(syntheticSm, activeSales, earnedCommission);
    const cols = { date: 20, inv: 22, customer: 26, item: 46, qty: 10, sales: 20, profit: 19, comm: 19 };

    const drawHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(marginX, y, contentW, 6.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(51, 65, 85);
      let x = marginX;
      doc.text('DATE', x + 1.2, y + 4.5); x += cols.date;
      doc.text('INVOICE', x + 1.2, y + 4.5); x += cols.inv;
      doc.text('CUSTOMER', x + 1.2, y + 4.5); x += cols.customer;
      doc.text('ITEM', x + 1.2, y + 4.5); x += cols.item;
      doc.text('QTY', x + cols.qty - 1, y + 4.5, { align: 'right' }); x += cols.qty;
      doc.text('SALES', x + cols.sales - 1, y + 4.5, { align: 'right' }); x += cols.sales;
      doc.text('PROFIT', x + cols.profit - 1, y + 4.5, { align: 'right' }); x += cols.profit;
      doc.text('COMM.', x + cols.comm - 1, y + 4.5, { align: 'right' });
      y += 6.8;
    };
    drawHeader();

    breakdown.items.forEach((it, idx) => {
      if (y + 6.5 > pageH - 18) {
        doc.addPage();
        y = 16;
        drawHeader();
      }
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, 6.4, 'FD');
      let x = marginX;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(71, 85, 105);
      doc.text(it.saleDate, x + 1.2, y + 4.2); x += cols.date;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 235);
      doc.text((it.invoiceNumber || '-').slice(0, 14), x + 1.2, y + 4.2); x += cols.inv;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text((it.customerName || '-').slice(0, 16), x + 1.2, y + 4.2); x += cols.customer;
      doc.setTextColor(15, 23, 42);
      doc.text((it.itemName || 'Item').slice(0, 29), x + 1.2, y + 4.2); x += cols.item;
      doc.text(String(it.quantity), x + cols.qty - 1, y + 4.2, { align: 'right' }); x += cols.qty;
      doc.text(formatBHD(it.salesAmount), x + cols.sales - 1, y + 4.2, { align: 'right' }); x += cols.sales;
      doc.setTextColor(5, 150, 105);
      doc.text(formatBHD(it.profitAmount), x + cols.profit - 1, y + 4.2, { align: 'right' }); x += cols.profit;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(180, 83, 9);
      doc.text(formatBHD(it.commissionAmount), x + cols.comm - 1, y + 4.2, { align: 'right' });
      y += 6.4;
    });
  } else {
    // Invoice-level tables for complete_sales, invoice_wise, monthly_sales, date_range_sales
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${meta.title} (${activeSales.length} INVOICES)`, marginX, y);
    y += 5;

    const cols = { date: 21, inv: 26, customer: 36, mode: 22, total: 20, paid: 19, due: 18, comm: 20 };
    const drawHeader = () => {
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.rect(marginX, y, contentW, 6.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(51, 65, 85);
      let x = marginX;
      doc.text('DATE', x + 1.2, y + 4.5); x += cols.date;
      doc.text('INVOICE #', x + 1.2, y + 4.5); x += cols.inv;
      doc.text('CUSTOMER', x + 1.2, y + 4.5); x += cols.customer;
      doc.text('PAYMENT', x + 1.2, y + 4.5); x += cols.mode;
      doc.text('TOTAL', x + cols.total - 1, y + 4.5, { align: 'right' }); x += cols.total;
      doc.text('PAID', x + cols.paid - 1, y + 4.5, { align: 'right' }); x += cols.paid;
      doc.text('DUE', x + cols.due - 1, y + 4.5, { align: 'right' }); x += cols.due;
      doc.text('COMM.', x + cols.comm - 1, y + 4.5, { align: 'right' });
      y += 6.8;
    };
    drawHeader();

    activeSales.forEach((s, idx) => {
      if (y + 6.5 > pageH - 18) {
        doc.addPage();
        y = 16;
        drawHeader();
      }
      const comm = resolveStaffSaleCommission(s, staff);
      doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, 6.5, 'FD');
      let x = marginX;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(71, 85, 105);
      doc.text(formatShortSaleDate(s.date || s.createdAt), x + 1.2, y + 4.3); x += cols.date;
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(37, 99, 235);
      doc.text((s.invoiceNumber || s.id).slice(0, 17), x + 1.2, y + 4.3); x += cols.inv;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text((s.customerName || 'Walk-in').slice(0, 22), x + 1.2, y + 4.3); x += cols.customer;
      doc.text(String(s.paymentMethod || 'cash').replace(/_/g, ' ').toUpperCase().slice(0, 13), x + 1.2, y + 4.3); x += cols.mode;
      doc.setFont('helvetica', 'bold');
      doc.text(formatBHD(s.grandTotal || 0), x + cols.total - 1, y + 4.3, { align: 'right' }); x += cols.total;
      doc.setTextColor(21, 128, 61);
      doc.text(formatBHD(s.paidAmount || 0), x + cols.paid - 1, y + 4.3, { align: 'right' }); x += cols.paid;
      doc.setTextColor((s.dueAmount || 0) > 0 ? 180 : 100, (s.dueAmount || 0) > 0 ? 83 : 116, (s.dueAmount || 0) > 0 ? 9 : 139);
      doc.text(formatBHD(s.dueAmount || 0), x + cols.due - 1, y + 4.3, { align: 'right' }); x += cols.due;
      doc.setTextColor(180, 83, 9);
      doc.text(formatBHD(comm), x + cols.comm - 1, y + 4.3, { align: 'right' });
      y += 6.5;
    });

    if (refundedSales.length > 0) {
      y += 5;
      checkPageBreak(16);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(190, 18, 60);
      doc.text(`EXCLUDED REFUNDED / CANCELLED INVOICES (${refundedSales.length}) - 0.000 BHD COMMISSION`, marginX, y);
      y += 4.5;
      refundedSales.forEach((s) => {
        checkPageBreak(6.5);
        doc.setFillColor(255, 241, 242);
        doc.setDrawColor(254, 205, 211);
        doc.rect(marginX, y, contentW, 6.2, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.2);
        doc.setTextColor(159, 18, 57);
        doc.text(
          `${formatShortSaleDate(s.date || s.createdAt)}  |  ${s.invoiceNumber}  |  ${s.customerName || 'Walk-in'}  |  REFUNDED`,
          marginX + 2,
          y + 4.1
        );
        doc.text(formatBHD(s.grandTotal || 0), pageW - marginX - 2, y + 4.1, { align: 'right' });
        y += 6.2;
      });
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `QUICK BILL POS - ${meta.title} (${staff.name})  |  Page ${i} of ${totalPages}`,
      marginX,
      pageH - 7
    );
    doc.text(
      `Prepared by: ${generatedByName}  |  ${new Date().toLocaleString()}`,
      pageW - marginX,
      pageH - 7,
      { align: 'right' }
    );
  }

  return doc;
}

export async function downloadStaffDocumentPdf(
  params: StaffProfileDocumentParams,
  filename?: string
): Promise<void> {
  const doc = await generateStaffDocumentPdf(params);
  const safeStaff = (params.staff.name || 'Staff').replace(/[\s/\\:]+/g, '_');
  const safeName =
    filename ||
    `Staff_${params.reportType}_${safeStaff}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(safeName);
}

export function exportStaffSalesCsv(
  staff: UserStaff,
  sales: Sale[],
  filename?: string
): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Date',
    'Invoice Number',
    'Customer',
    'Workflow Mode',
    'Payment Method',
    'Status',
    'Gross Sales (BHD)',
    'Discount (BHD)',
    'Net Sales (BHD)',
    'Paid (BHD)',
    'Due (BHD)',
    'Cost (BHD)',
    'Profit (BHD)',
    'Earned Commission (BHD)',
  ];
  const lines = [headers.map(esc).join(',')];
  (sales || []).forEach((s) => {
    const net = Number((s.grandTotal || 0).toFixed(3));
    const disc = Number((s.discount || 0).toFixed(3));
    const comm = resolveStaffSaleCommission(s, staff);
    lines.push(
      [
        formatShortSaleDate(s.date || s.createdAt),
        s.invoiceNumber,
        s.customerName || 'Walk-in',
        s.assignmentMode === 'field_agent' || s.isFieldSale ? 'Field Agent' : 'Staff (Main Drawer)',
        s.paymentMethod || 'cash',
        s.status || 'completed',
        (net + disc).toFixed(3),
        disc.toFixed(3),
        net.toFixed(3),
        (s.paidAmount || 0).toFixed(3),
        (s.dueAmount || 0).toFixed(3),
        getSaleCost(s).toFixed(3),
        getSaleProfit(s).toFixed(3),
        comm.toFixed(3),
      ]
        .map(esc)
        .join(',')
    );
  });

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download =
    filename ||
    `Staff_Sales_${(staff.name || 'Staff').replace(/[\s/\\:]+/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface UnifiedPayrollRowPdf {
  employeeKey: string;
  employeeType: 'staff' | 'field_agent' | 'linked';
  name: string;
  roleLabel: string;
  phone: string;
  monthlySalary: number;
  earnedCommission: number;
  netAdjustments: number;
  adjustedCommission: number;
  commissionPaid: number;
  salaryPaid: number;
  remainingCommission: number;
  remainingSalary: number;
  totalMonthlyPayable: number;
  totalPaid: number;
  totalRemaining: number;
  totalInvoices: number;
  totalSales: number;
  grossProfit: number;
}

export async function downloadUnifiedMonthlyPayrollPdf(params: {
  shopName: string;
  shopLocation?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVatNumber?: string;
  logoUrl?: string;
  month: string;
  generatedByName?: string;
  rows: UnifiedPayrollRowPdf[];
}): Promise<void> {
  const { shopName, shopLocation = '', logoUrl, month, generatedByName = 'Admin', rows } = params;
  const logoData = await loadLogoAsPng(logoUrl);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = 297;
  const pageH = 210;
  const marginX = 12;
  const contentW = pageW - marginX * 2;
  let y = 12;

  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, y, contentW, 24, 2, 2, 'F');
  let tx = marginX + 5;
  if (logoData) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(marginX + 4, y + 4, 16, 16, 1, 1, 'F');
      doc.addImage(logoData.dataUrl, 'PNG', marginX + 5, y + 5, 14, 14);
      tx = marginX + 24;
    } catch {
      tx = marginX + 5;
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text(`${(shopName || 'QUICK BILL POS').toUpperCase()} — MONTHLY STAFF & FIELD AGENT PAYROLL STATEMENT`, tx, y + 9.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Month: ${formatMonthDisplay(month)}   |   ${shopLocation || 'Bahrain'}   |   Deduplicated Staff + Field Agents`, tx, y + 16);
  y += 28;

  const cols = {
    name: 38,
    role: 28,
    inv: 12,
    sales: 24,
    salary: 22,
    salPaid: 21,
    salRem: 21,
    comm: 22,
    adj: 18,
    commPaid: 22,
    commRem: 22,
    totRem: 23,
  };

  const drawHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, contentW, 7, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(51, 65, 85);
    let x = marginX;
    doc.text('EMPLOYEE', x + 1.2, y + 4.7); x += cols.name;
    doc.text('ROLE / TYPE', x + 1.2, y + 4.7); x += cols.role;
    doc.text('INV', x + cols.inv - 1, y + 4.7, { align: 'right' }); x += cols.inv;
    doc.text('SALES', x + cols.sales - 1, y + 4.7, { align: 'right' }); x += cols.sales;
    doc.text('SALARY', x + cols.salary - 1, y + 4.7, { align: 'right' }); x += cols.salary;
    doc.text('SAL. PAID', x + cols.salPaid - 1, y + 4.7, { align: 'right' }); x += cols.salPaid;
    doc.text('SAL. REM', x + cols.salRem - 1, y + 4.7, { align: 'right' }); x += cols.salRem;
    doc.text('COMM.', x + cols.comm - 1, y + 4.7, { align: 'right' }); x += cols.comm;
    doc.text('ADJ.', x + cols.adj - 1, y + 4.7, { align: 'right' }); x += cols.adj;
    doc.text('CM PAID', x + cols.commPaid - 1, y + 4.7, { align: 'right' }); x += cols.commPaid;
    doc.text('CM REM', x + cols.commRem - 1, y + 4.7, { align: 'right' }); x += cols.commRem;
    doc.text('TOTAL DUE', x + cols.totRem - 1, y + 4.7, { align: 'right' });
    y += 7;
  };
  drawHeader();

  rows.forEach((r, idx) => {
    if (y + 7 > pageH - 16) {
      doc.addPage();
      y = 14;
      drawHeader();
    }
    doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentW, 6.8, 'FD');
    let x = marginX;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(15, 23, 42);
    doc.text(r.name.slice(0, 24), x + 1.2, y + 4.6); x += cols.name;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(r.roleLabel.slice(0, 18), x + 1.2, y + 4.6); x += cols.role;
    doc.text(String(r.totalInvoices), x + cols.inv - 1, y + 4.6, { align: 'right' }); x += cols.inv;
    doc.text(r.totalSales.toFixed(3), x + cols.sales - 1, y + 4.6, { align: 'right' }); x += cols.sales;
    doc.text(r.monthlySalary.toFixed(3), x + cols.salary - 1, y + 4.6, { align: 'right' }); x += cols.salary;
    doc.setTextColor(21, 128, 61);
    doc.text(r.salaryPaid.toFixed(3), x + cols.salPaid - 1, y + 4.6, { align: 'right' }); x += cols.salPaid;
    doc.setTextColor(180, 83, 9);
    doc.text(r.remainingSalary.toFixed(3), x + cols.salRem - 1, y + 4.6, { align: 'right' }); x += cols.salRem;
    doc.setTextColor(15, 23, 42);
    doc.text(r.earnedCommission.toFixed(3), x + cols.comm - 1, y + 4.6, { align: 'right' }); x += cols.comm;
    doc.text(`${r.netAdjustments >= 0 ? '+' : ''}${r.netAdjustments.toFixed(3)}`, x + cols.adj - 1, y + 4.6, { align: 'right' }); x += cols.adj;
    doc.setTextColor(21, 128, 61);
    doc.text(r.commissionPaid.toFixed(3), x + cols.commPaid - 1, y + 4.6, { align: 'right' }); x += cols.commPaid;
    doc.setTextColor(180, 83, 9);
    doc.text(r.remainingCommission.toFixed(3), x + cols.commRem - 1, y + 4.6, { align: 'right' }); x += cols.commRem;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(r.totalRemaining.toFixed(3), x + cols.totRem - 1, y + 4.6, { align: 'right' });
    y += 6.8;
  });

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`QUICK BILL POS — Monthly Payroll (${month}) | Prepared by: ${generatedByName}`, marginX, pageH - 6);
    doc.text(`Page ${i} of ${totalPages}`, pageW - marginX, pageH - 6, { align: 'right' });
  }

  doc.save(`Payroll_Statement_${month}.pdf`);
}

export function exportUnifiedPayrollCsv(month: string, rows: UnifiedPayrollRowPdf[]): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'Employee',
    'Category',
    'Role',
    'Invoices',
    'Net Sales (BHD)',
    'Gross Profit (BHD)',
    'Monthly Salary (BHD)',
    'Salary Paid (BHD)',
    'Remaining Salary (BHD)',
    'Earned Commission (BHD)',
    'Manual Adjustments (BHD)',
    'Commission Paid (BHD)',
    'Remaining Commission (BHD)',
    'Total Remaining Payable (BHD)',
  ];
  const lines = [headers.map(esc).join(',')];
  rows.forEach((r) => {
    lines.push(
      [
        r.name,
        r.employeeType,
        r.roleLabel,
        r.totalInvoices,
        r.totalSales.toFixed(3),
        r.grossProfit.toFixed(3),
        r.monthlySalary.toFixed(3),
        r.salaryPaid.toFixed(3),
        r.remainingSalary.toFixed(3),
        r.earnedCommission.toFixed(3),
        r.netAdjustments.toFixed(3),
        r.commissionPaid.toFixed(3),
        r.remainingCommission.toFixed(3),
        r.totalRemaining.toFixed(3),
      ]
        .map(esc)
        .join(',')
    );
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Monthly_Salary_Commission_${month}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
