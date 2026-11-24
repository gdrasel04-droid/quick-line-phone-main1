import { jsPDF } from 'jspdf';
import {
  CombinedEmployeeProfitSummary,
  EmployeeProfitReportEntry,
} from '../types';
import { formatBHD } from '../services/storage';
import {
  PdfLayoutContext,
  ShopPdfMetadata,
  applyPageFooters,
  createPortraitPdfContext,
  ensureSpace,
  formatGeneratedDateDisplay,
  formatMonthDisplay,
  formatShortSaleDate,
  loadLogoAsPng,
  renderShopStatementHeader,
  renderSignatureBlock,
} from './staffCommissionPdfGenerator';

export interface EmployeeProfitPdfParams extends ShopPdfMetadata {
  report: EmployeeProfitReportEntry;
  periodLabel: string;
  month?: string;
  reportMode?: 'history' | 'monthly';
  generatedByName?: string;
}

export interface CombinedEmployeeProfitPdfParams extends ShopPdfMetadata {
  summary: CombinedEmployeeProfitSummary;
  roleFilterLabel?: string;
  generatedByName?: string;
}

function drawEmployeeMetaBox(
  ctx: PdfLayoutContext,
  report: EmployeeProfitReportEntry,
  periodLabel: string
): void {
  const { doc, marginX, contentW } = ctx;
  ensureSpace(ctx, 44);

  const boxH = 16;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, ctx.y, contentW, boxH, 1.5, 1.5, 'FD');

  const col1X = marginX + 3.5;
  const col2X = marginX + 94;

  // Row 1
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('EMPLOYEE NAME:', col1X, ctx.y + 5);
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `${report.name}${report.phone && report.phone !== '-' ? ` (${report.phone})` : ''}`.slice(0, 44),
    col1X + 27,
    ctx.y + 5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('EMPLOYEE ID:', col2X, ctx.y + 5);
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text((report.employeeId || report.employeeKey || '-').slice(0, 28), col2X + 23, ctx.y + 5);

  // Row 2
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('ASSIGNED ROLE:', col1X, ctx.y + 11);
  doc.setFontSize(7.3);
  doc.setTextColor(30, 64, 175);
  doc.text(
    `${report.roleLabel}${report.active ? '' : ' [Inactive]'}`.slice(0, 40),
    col1X + 27,
    ctx.y + 11
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('REPORT PERIOD:', col2X, ctx.y + 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(15, 23, 42);
  doc.text(periodLabel.slice(0, 32), col2X + 25, ctx.y + 11);

  ctx.y += boxH + 2.5;

  // 5 Profit KPI Cards
  const cardGap = 2.5;
  const cardW = (contentW - cardGap * 4) / 5;
  const cardH = 16;

  const cards: Array<{
    label: string;
    value: string;
    sub: string;
    bg: [number, number, number];
    border: [number, number, number];
    valColor: [number, number, number];
  }> = [
    {
      label: 'ACTIVE INVOICES',
      value: String(report.totalInvoices),
      sub:
        report.refundedInvoicesCount > 0
          ? `${report.refundedInvoicesCount} Refunded (0)`
          : 'Completed Sales',
      bg: [248, 250, 252],
      border: [203, 213, 225],
      valColor: [15, 23, 42],
    },
    {
      label: 'ITEMS SOLD (QTY)',
      value: String(report.totalItemsSold),
      sub: `Disc: ${formatBHD(report.totalDiscounts)}`,
      bg: [248, 250, 252],
      border: [203, 213, 225],
      valColor: [15, 23, 42],
    },
    {
      label: 'NET SALES REV.',
      value: formatBHD(report.netSales),
      sub: `Gross: ${formatBHD(report.grossSales)}`,
      bg: [239, 246, 255],
      border: [191, 219, 254],
      valColor: [30, 64, 175],
    },
    {
      label: 'FIFO COST (COGS)',
      value: formatBHD(report.totalCost),
      sub: 'Actual Stock Cost',
      bg: [248, 250, 252],
      border: [203, 213, 225],
      valColor: [71, 85, 105],
    },
    {
      label: 'ACTUAL PROFIT',
      value: formatBHD(report.totalProfit),
      sub: `Margin: ${report.profitMarginPct.toFixed(1)}%`,
      bg: report.totalProfit >= 0 ? [236, 253, 245] : [255, 241, 242],
      border: report.totalProfit >= 0 ? [110, 231, 183] : [254, 205, 211],
      valColor: report.totalProfit >= 0 ? [6, 95, 70] : [190, 18, 60],
    },
  ];

  cards.forEach((c, idx) => {
    const cx = marginX + (cardW + cardGap) * idx;
    doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
    doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, ctx.y, cardW, cardH, 1.3, 1.3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, cx + 2.2, ctx.y + 4.3);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(c.valColor[0], c.valColor[1], c.valColor[2]);
    doc.text(c.value.slice(0, 16), cx + 2.2, ctx.y + 10.1);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.4);
    doc.setTextColor(100, 116, 139);
    doc.text(c.sub.slice(0, 22), cx + 2.2, ctx.y + 14.1);
  });

  ctx.y += cardH + 2.5;

  // Separate Earned Commission & Salary Note Strip (strictly NEVER mixed with Actual Profit)
  doc.setFillColor(255, 251, 235);
  doc.setDrawColor(253, 230, 138);
  doc.setLineWidth(0.2);
  doc.roundedRect(marginX, ctx.y, contentW, 8.2, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(146, 64, 14);
  doc.text(
    `SEPARATE COMPENSATION REFERENCE  —  Earned Commission: ${formatBHD(report.earnedCommission)}`,
    marginX + 3,
    ctx.y + 3.8
  );
  if (report.monthlySalary > 0) {
    doc.text(
      `Monthly Salary: ${formatBHD(report.monthlySalary)}`,
      marginX + contentW - 3,
      ctx.y + 3.8,
      { align: 'right' }
    );
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.6);
  doc.setTextColor(120, 53, 15);
  doc.text(
    'Note: Actual Gross Profit (Net Sales minus FIFO Cost) is shown strictly separately from employee commission and salary.',
    marginX + 3,
    ctx.y + 7
  );

  ctx.y += 11.5;
}

export async function generateEmployeeProfitPdfDoc(
  params: EmployeeProfitPdfParams
): Promise<jsPDF> {
  const { report, periodLabel, month, reportMode } = params;
  const generatedByName = params.generatedByName || 'Shop Administrator';
  const generatedDateDisplay = formatGeneratedDateDisplay();
  const displayPeriod = month ? formatMonthDisplay(month) : periodLabel || 'All Time';

  const reportTitle =
    reportMode === 'monthly' || month
      ? 'EMPLOYEE MONTHLY PROFIT STATEMENT'
      : 'EMPLOYEE PROFIT HISTORY & ITEM BREAKDOWN';
  const roleTag =
    report.employeeType === 'field_agent'
      ? 'Field Sales Agent'
      : report.employeeType === 'linked'
      ? 'Dual-Role Staff & Field Agent'
      : 'Shop Staff';

  const ctx = createPortraitPdfContext(params.shopName, reportTitle, displayPeriod);
  ctx.continuationSubtitle = `${report.name} — Actual Profit Report`;

  const logoData = await loadLogoAsPng(params.logoUrl);

  renderShopStatementHeader(ctx, params, logoData, {
    title: reportTitle,
    subtitle: `${roleTag} — FIFO Cost (COGS), Net Sales & Actual Profit Statement`,
    periodLabel: displayPeriod,
    generatedDateDisplay,
    generatedByName,
  });

  drawEmployeeMetaBox(ctx, report, displayPeriod);

  const { doc, marginX, contentW } = ctx;

  // SECTION 1: INVOICE-WISE PROFIT SUMMARY TABLE
  ensureSpace(ctx, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `INVOICE-WISE ACTUAL PROFIT SUMMARY (${report.invoices.length} INVOICES)`,
    marginX,
    ctx.y + 2
  );
  ctx.y += 5;

  const invCols = {
    date: 20,
    inv: 28,
    cust: 36,
    qty: 16,
    net: 22,
    cost: 22,
    profit: 22,
    margin: 16,
  }; // sum = 182mm

  const drawInvoiceSummaryHeader = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, ctx.y, contentW, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(255, 255, 255);

    let x = marginX;
    doc.text('DATE', x + 1.5, ctx.y + 4.5);
    x += invCols.date;
    doc.text('INVOICE #', x + 1.5, ctx.y + 4.5);
    x += invCols.inv;
    doc.text('CUSTOMER', x + 1.5, ctx.y + 4.5);
    x += invCols.cust;
    doc.text('QTY', x + invCols.qty - 1.5, ctx.y + 4.5, { align: 'right' });
    x += invCols.qty;
    doc.text('NET SALES', x + invCols.net - 1.5, ctx.y + 4.5, { align: 'right' });
    x += invCols.net;
    doc.text('FIFO COST', x + invCols.cost - 1.5, ctx.y + 4.5, { align: 'right' });
    x += invCols.cost;
    doc.text('PROFIT', x + invCols.profit - 1.5, ctx.y + 4.5, { align: 'right' });
    x += invCols.profit;
    doc.text('MARGIN', x + invCols.margin - 1.5, ctx.y + 4.5, { align: 'right' });

    ctx.y += 6.8;
  };

  if (report.invoices.length === 0) {
    ensureSpace(ctx, 14);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, ctx.y, contentW, 11, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `No completed sales invoices found for ${report.name} in ${displayPeriod}.`,
      marginX + contentW / 2,
      ctx.y + 6.8,
      { align: 'center' }
    );
    ctx.y += 14;
  } else {
    drawInvoiceSummaryHeader();

    report.invoices.forEach((inv, idx) => {
      ensureSpace(ctx, 6.8, drawInvoiceSummaryHeader);

      doc.setFillColor(
        idx % 2 === 0 ? 255 : 248,
        idx % 2 === 0 ? 255 : 250,
        idx % 2 === 0 ? 255 : 252
      );
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.12);
      doc.rect(marginX, ctx.y, contentW, 6.2, 'FD');

      let x = marginX;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(51, 65, 85);
      doc.text(formatShortSaleDate(inv.date), x + 1.5, ctx.y + 4.1);
      x += invCols.date;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 64, 175);
      doc.text(
        `${inv.invoiceNumber}${inv.isReassigned ? '*' : ''}`.slice(0, 17),
        x + 1.5,
        ctx.y + 4.1
      );
      x += invCols.inv;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(15, 23, 42);
      doc.text(inv.customerName.slice(0, 21), x + 1.5, ctx.y + 4.1);
      x += invCols.cust;

      doc.setTextColor(51, 65, 85);
      doc.text(String(inv.totalQty), x + invCols.qty - 1.5, ctx.y + 4.1, { align: 'right' });
      x += invCols.qty;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(formatBHD(inv.netSales), x + invCols.net - 1.5, ctx.y + 4.1, { align: 'right' });
      x += invCols.net;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(formatBHD(inv.cost), x + invCols.cost - 1.5, ctx.y + 4.1, { align: 'right' });
      x += invCols.cost;

      doc.setFont('helvetica', 'bold');
      if (inv.profit >= 0) {
        doc.setTextColor(6, 95, 70);
      } else {
        doc.setTextColor(190, 18, 60);
      }
      doc.text(formatBHD(inv.profit), x + invCols.profit - 1.5, ctx.y + 4.1, { align: 'right' });
      x += invCols.profit;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(71, 85, 105);
      doc.text(`${inv.marginPct.toFixed(1)}%`, x + invCols.margin - 1.5, ctx.y + 4.1, {
        align: 'right',
      });

      ctx.y += 6.2;
    });

    // Invoice Totals Row
    ensureSpace(ctx, 8);
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(110, 231, 183);
    doc.setLineWidth(0.25);
    doc.rect(marginX, ctx.y, contentW, 7, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `TOTAL (${report.totalInvoices} INVOICES)`,
      marginX + 2,
      ctx.y + 4.6
    );

    let tx = marginX + invCols.date + invCols.inv + invCols.cust;
    doc.text(String(report.totalItemsSold), tx + invCols.qty - 1.5, ctx.y + 4.6, {
      align: 'right',
    });
    tx += invCols.qty;
    doc.text(formatBHD(report.netSales), tx + invCols.net - 1.5, ctx.y + 4.6, {
      align: 'right',
    });
    tx += invCols.net;
    doc.setTextColor(71, 85, 105);
    doc.text(formatBHD(report.totalCost), tx + invCols.cost - 1.5, ctx.y + 4.6, {
      align: 'right',
    });
    tx += invCols.cost;
    doc.setTextColor(6, 95, 70);
    doc.text(formatBHD(report.totalProfit), tx + invCols.profit - 1.5, ctx.y + 4.6, {
      align: 'right',
    });
    tx += invCols.profit;
    doc.text(`${report.profitMarginPct.toFixed(1)}%`, tx + invCols.margin - 1.5, ctx.y + 4.6, {
      align: 'right',
    });

    ctx.y += 10.5;

    // SECTION 2: ITEM-WISE FIFO PROFIT BREAKDOWN (GROUPED BY INVOICE)
    ensureSpace(ctx, 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(15, 23, 42);
    doc.text('ITEM-WISE FIFO COST & PROFIT BREAKDOWN', marginX, ctx.y + 2);
    ctx.y += 5;

    const itemCols = {
      item: 74,
      qty: 14,
      unit: 22,
      net: 24,
      cost: 24,
      profit: 24,
    }; // sum = 182mm

    const drawItemTableColsHeader = () => {
      doc.setFillColor(30, 41, 59);
      doc.rect(marginX, ctx.y, contentW, 5.8, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(255, 255, 255);

      let ix = marginX;
      doc.text('PRODUCT / ITEM DESCRIPTION', ix + 1.5, ctx.y + 3.9);
      ix += itemCols.item;
      doc.text('QTY', ix + itemCols.qty - 1.5, ctx.y + 3.9, { align: 'right' });
      ix += itemCols.qty;
      doc.text('UNIT PRICE', ix + itemCols.unit - 1.5, ctx.y + 3.9, { align: 'right' });
      ix += itemCols.unit;
      doc.text('NET SALE', ix + itemCols.net - 1.5, ctx.y + 3.9, { align: 'right' });
      ix += itemCols.net;
      doc.text('FIFO COST', ix + itemCols.cost - 1.5, ctx.y + 3.9, { align: 'right' });
      ix += itemCols.cost;
      doc.text('PROFIT (%)', ix + itemCols.profit - 1.5, ctx.y + 3.9, { align: 'right' });
      ctx.y += 5.8;
    };

    report.invoices.forEach((inv) => {
      ensureSpace(ctx, 18);

      // Invoice sub-banner
      doc.setFillColor(238, 242, 255);
      doc.setDrawColor(199, 210, 254);
      doc.setLineWidth(0.2);
      doc.rect(marginX, ctx.y, contentW, 6.4, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(30, 64, 175);
      const wfBadge = inv.assignmentMode === 'field_agent' ? 'Field Agent' : 'Staff';
      const headerLeft = `${inv.invoiceNumber}  |  ${formatShortSaleDate(inv.date)}  |  ${inv.customerName.slice(0, 24)}  [${wfBadge}]${inv.isReassigned ? ' [Reassigned]' : ''}`;
      doc.text(headerLeft.slice(0, 74), marginX + 2, ctx.y + 4.3);

      doc.setTextColor(6, 95, 70);
      doc.text(
        `Net: ${formatBHD(inv.netSales)} | Cost: ${formatBHD(inv.cost)} | Profit: ${formatBHD(inv.profit)}`,
        marginX + contentW - 2,
        ctx.y + 4.3,
        { align: 'right' }
      );
      ctx.y += 6.4;

      drawItemTableColsHeader();

      inv.items.forEach((item, idx) => {
        ensureSpace(ctx, 6.2, () => {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6);
          doc.setTextColor(30, 64, 175);
          doc.text(`Invoice ${inv.invoiceNumber} (Items Continued)`, marginX + 1.5, ctx.y + 3.2);
          ctx.y += 4.5;
          drawItemTableColsHeader();
        });

        doc.setFillColor(
          item.isReturned ? 255 : idx % 2 === 0 ? 255 : 248,
          item.isReturned ? 241 : idx % 2 === 0 ? 255 : 250,
          item.isReturned ? 242 : idx % 2 === 0 ? 255 : 252
        );
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.1);
        doc.rect(marginX, ctx.y, contentW, 5.8, 'FD');

        let ix = marginX;
        doc.setFont('helvetica', item.isReturned ? 'italic' : 'normal');
        doc.setFontSize(5.9);
        doc.setTextColor(item.isReturned ? 159 : 15, item.isReturned ? 18 : 23, item.isReturned ? 57 : 42);
        const itemLabel = item.isReturned
          ? `${item.productName} [RETURNED]`.slice(0, 44)
          : item.productName.slice(0, 44);
        doc.text(itemLabel, ix + 1.5, ctx.y + 3.9);
        ix += itemCols.item;

        doc.text(String(item.quantity), ix + itemCols.qty - 1.5, ctx.y + 3.9, { align: 'right' });
        ix += itemCols.qty;

        doc.text(item.unitSellingPrice.toFixed(3), ix + itemCols.unit - 1.5, ctx.y + 3.9, {
          align: 'right',
        });
        ix += itemCols.unit;

        doc.text(item.netRevenue.toFixed(3), ix + itemCols.net - 1.5, ctx.y + 3.9, {
          align: 'right',
        });
        ix += itemCols.net;

        doc.setTextColor(71, 85, 105);
        doc.text(item.cost.toFixed(3), ix + itemCols.cost - 1.5, ctx.y + 3.9, {
          align: 'right',
        });
        ix += itemCols.cost;

        doc.setFont('helvetica', 'bold');
        if (item.isReturned) {
          doc.setTextColor(159, 18, 57);
          doc.text('0.000 (Ret)', ix + itemCols.profit - 1.5, ctx.y + 3.9, { align: 'right' });
        } else {
          doc.setTextColor(item.profit >= 0 ? 6 : 190, item.profit >= 0 ? 95 : 18, item.profit >= 0 ? 70 : 60);
          doc.text(
            `${item.profit.toFixed(3)} (${item.marginPct.toFixed(0)}%)`,
            ix + itemCols.profit - 1.5,
            ctx.y + 3.9,
            { align: 'right' }
          );
        }

        ctx.y += 5.8;
      });

      ctx.y += 2.5;
    });
  }

  // SECTION 3: EXCLUDED REFUNDED INVOICES
  if (report.refundedSales.length > 0) {
    ensureSpace(ctx, 18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(190, 18, 60);
    doc.text(
      `EXCLUDED REFUNDED / CANCELLED INVOICES (${report.refundedSales.length}) — 0.000 BHD PROFIT`,
      marginX,
      ctx.y + 2
    );
    ctx.y += 4.5;

    report.refundedSales.forEach((rs) => {
      ensureSpace(ctx, 6.5);
      doc.setFillColor(255, 241, 242);
      doc.setDrawColor(254, 205, 211);
      doc.setLineWidth(0.15);
      doc.rect(marginX, ctx.y, contentW, 6.2, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(159, 18, 57);
      const rText = `${formatShortSaleDate(rs.date || rs.createdAt)}  |  ${
        rs.invoiceNumber || rs.id
      }  |  ${rs.customerName || 'Walk-in'}  |  REFUNDED (Orig: ${formatBHD(rs.grandTotal || 0)})`;
      doc.text(rText.slice(0, 88), marginX + 2.5, ctx.y + 4.1);

      doc.setFont('helvetica', 'bold');
      doc.text('Profit: 0.000 BD', marginX + contentW - 2.5, ctx.y + 4.1, { align: 'right' });
      ctx.y += 6.2;
    });
    ctx.y += 4;
  }

  ctx.y += 2;
  renderSignatureBlock(ctx, generatedByName);
  applyPageFooters(doc, params.shopName, reportTitle, displayPeriod, generatedByName);

  return doc;
}

export async function downloadEmployeeProfitPdf(
  params: EmployeeProfitPdfParams,
  customFileName?: string
): Promise<void> {
  const doc = await generateEmployeeProfitPdfDoc(params);
  const safeName = (params.report.name || 'Employee').replace(/[\s/\\:]+/g, '_');
  const safePeriod = (params.month || params.periodLabel || 'Report').replace(/[\s/\\:]+/g, '_');
  const fileName = customFileName || `Profit_Report_${safeName}_${safePeriod}.pdf`;
  doc.save(fileName);
}

export async function generateCombinedEmployeeProfitPdfDoc(
  params: CombinedEmployeeProfitPdfParams
): Promise<jsPDF> {
  const { summary, roleFilterLabel } = params;
  const generatedByName = params.generatedByName || 'Shop Administrator';
  const generatedDateDisplay = formatGeneratedDateDisplay();
  const displayPeriod = summary.month
    ? formatMonthDisplay(summary.month)
    : summary.periodLabel || 'All Time';
  const reportTitle = 'COMBINED STAFF & FIELD AGENT PROFIT REPORT';

  const ctx = createPortraitPdfContext(params.shopName, reportTitle, displayPeriod);
  ctx.continuationSubtitle = 'Combined Staff + Field Agent Profit Report';

  const logoData = await loadLogoAsPng(params.logoUrl);

  renderShopStatementHeader(ctx, params, logoData, {
    title: reportTitle,
    subtitle: `${roleFilterLabel || 'All Employees (Deduplicated)'} — Net Sales, FIFO Cost (COGS) & Actual Profit`,
    periodLabel: displayPeriod,
    generatedDateDisplay,
    generatedByName,
  });

  const { doc, marginX, contentW } = ctx;
  const { totals } = summary;

  // Company-Wide Profit KPI Cards (5 cards)
  ensureSpace(ctx, 32);
  const cardGap = 2.5;
  const cardW = (contentW - cardGap * 4) / 5;
  const cardH = 16;

  const cards = [
    {
      label: 'EMPLOYEES',
      value: String(totals.totalEmployees),
      sub: `${totals.totalInvoices} Inv | ${totals.totalItemsSold} Qty`,
      bg: [248, 250, 252] as [number, number, number],
      border: [203, 213, 225] as [number, number, number],
      valColor: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'NET SALES',
      value: formatBHD(totals.netSales),
      sub: `Disc: ${formatBHD(totals.totalDiscounts)}`,
      bg: [239, 246, 255] as [number, number, number],
      border: [191, 219, 254] as [number, number, number],
      valColor: [30, 64, 175] as [number, number, number],
    },
    {
      label: 'FIFO COST',
      value: formatBHD(totals.totalCost),
      sub: 'Total COGS',
      bg: [248, 250, 252] as [number, number, number],
      border: [203, 213, 225] as [number, number, number],
      valColor: [71, 85, 105] as [number, number, number],
    },
    {
      label: 'ACTUAL PROFIT',
      value: formatBHD(totals.totalProfit),
      sub: `Margin: ${totals.profitMarginPct.toFixed(1)}%`,
      bg: totals.totalProfit >= 0 ? ([236, 253, 245] as [number, number, number]) : ([255, 241, 242] as [number, number, number]),
      border: totals.totalProfit >= 0 ? ([110, 231, 183] as [number, number, number]) : ([254, 205, 211] as [number, number, number]),
      valColor: totals.totalProfit >= 0 ? ([6, 95, 70] as [number, number, number]) : ([190, 18, 60] as [number, number, number]),
    },
    {
      label: 'EARNED COMM.',
      value: formatBHD(totals.totalEarnedCommission),
      sub: 'Tracked Separately',
      bg: [255, 251, 235] as [number, number, number],
      border: [253, 230, 138] as [number, number, number],
      valColor: [146, 64, 14] as [number, number, number],
    },
  ];

  cards.forEach((c, idx) => {
    const cx = marginX + (cardW + cardGap) * idx;
    doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
    doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(cx, ctx.y, cardW, cardH, 1.3, 1.3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, cx + 2.2, ctx.y + 4.3);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.1);
    doc.setTextColor(c.valColor[0], c.valColor[1], c.valColor[2]);
    doc.text(c.value.slice(0, 16), cx + 2.2, ctx.y + 10.1);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.4);
    doc.setTextColor(100, 116, 139);
    doc.text(c.sub.slice(0, 22), cx + 2.2, ctx.y + 14.1);
  });

  ctx.y += cardH + 3.5;

  // SECTION 1: COMBINED EMPLOYEE PROFIT TABLE (DEDUPLICATED)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  doc.text('EMPLOYEE-WISE PROFIT COMPARISON (NO DOUBLE COUNTING)', marginX, ctx.y + 2);
  ctx.y += 5;

  const cols = {
    name: 38,
    role: 26,
    invQty: 16,
    net: 23,
    cost: 23,
    profit: 24,
    margin: 12,
    comm: 20,
  }; // sum = 182mm

  const drawCombinedHeader = () => {
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, ctx.y, contentW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(255, 255, 255);

    let x = marginX;
    doc.text('EMPLOYEE', x + 1.5, ctx.y + 4.6);
    x += cols.name;
    doc.text('ROLE', x + 1.5, ctx.y + 4.6);
    x += cols.role;
    doc.text('INV/QTY', x + cols.invQty - 1.5, ctx.y + 4.6, { align: 'right' });
    x += cols.invQty;
    doc.text('NET SALES', x + cols.net - 1.5, ctx.y + 4.6, { align: 'right' });
    x += cols.net;
    doc.text('FIFO COST', x + cols.cost - 1.5, ctx.y + 4.6, { align: 'right' });
    x += cols.cost;
    doc.text('PROFIT', x + cols.profit - 1.5, ctx.y + 4.6, { align: 'right' });
    x += cols.profit;
    doc.text('MARG%', x + cols.margin - 1, ctx.y + 4.6, { align: 'right' });
    x += cols.margin;
    doc.text('COMM (SEP)', x + cols.comm - 1.5, ctx.y + 4.6, { align: 'right' });

    ctx.y += 7;
  };

  if (summary.rows.length === 0) {
    ensureSpace(ctx, 14);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, ctx.y, contentW, 11, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `No employee profit records found for ${displayPeriod}.`,
      marginX + contentW / 2,
      ctx.y + 6.8,
      { align: 'center' }
    );
    ctx.y += 14;
  } else {
    drawCombinedHeader();

    summary.rows.forEach((row, idx) => {
      ensureSpace(ctx, 6.8, drawCombinedHeader);
      doc.setFillColor(
        idx % 2 === 0 ? 255 : 248,
        idx % 2 === 0 ? 255 : 250,
        idx % 2 === 0 ? 255 : 252
      );
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.12);
      doc.rect(marginX, ctx.y, contentW, 6.4, 'FD');

      let x = marginX;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6);
      doc.setTextColor(15, 23, 42);
      doc.text(row.name.slice(0, 22), x + 1.5, ctx.y + 4.2);
      x += cols.name;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(30, 64, 175);
      doc.text(row.roleLabel.slice(0, 17), x + 1.5, ctx.y + 4.2);
      x += cols.role;

      doc.setTextColor(51, 65, 85);
      doc.text(`${row.totalInvoices}/${row.totalItemsSold}`, x + cols.invQty - 1.5, ctx.y + 4.2, {
        align: 'right',
      });
      x += cols.invQty;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(row.netSales.toFixed(3), x + cols.net - 1.5, ctx.y + 4.2, { align: 'right' });
      x += cols.net;

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(row.totalCost.toFixed(3), x + cols.cost - 1.5, ctx.y + 4.2, { align: 'right' });
      x += cols.cost;

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(row.totalProfit >= 0 ? 6 : 190, row.totalProfit >= 0 ? 95 : 18, row.totalProfit >= 0 ? 70 : 60);
      doc.text(row.totalProfit.toFixed(3), x + cols.profit - 1.5, ctx.y + 4.2, { align: 'right' });
      x += cols.profit;

      doc.setTextColor(71, 85, 105);
      doc.text(`${row.profitMarginPct.toFixed(1)}%`, x + cols.margin - 1, ctx.y + 4.2, {
        align: 'right',
      });
      x += cols.margin;

      doc.setTextColor(146, 64, 14);
      doc.text(row.earnedCommission.toFixed(3), x + cols.comm - 1.5, ctx.y + 4.2, {
        align: 'right',
      });

      ctx.y += 6.4;
    });

    // Grand Total Row
    ensureSpace(ctx, 8);
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(110, 231, 183);
    doc.setLineWidth(0.25);
    doc.rect(marginX, ctx.y, contentW, 7.2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(15, 23, 42);
    doc.text(`GRAND TOTAL (${totals.totalEmployees} STAFF/AGENTS)`, marginX + 1.5, ctx.y + 4.7);

    let tx = marginX + cols.name + cols.role;
    doc.text(`${totals.totalInvoices}/${totals.totalItemsSold}`, tx + cols.invQty - 1.5, ctx.y + 4.7, {
      align: 'right',
    });
    tx += cols.invQty;
    doc.text(totals.netSales.toFixed(3), tx + cols.net - 1.5, ctx.y + 4.7, { align: 'right' });
    tx += cols.net;
    doc.setTextColor(71, 85, 105);
    doc.text(totals.totalCost.toFixed(3), tx + cols.cost - 1.5, ctx.y + 4.7, { align: 'right' });
    tx += cols.cost;
    doc.setTextColor(6, 95, 70);
    doc.text(totals.totalProfit.toFixed(3), tx + cols.profit - 1.5, ctx.y + 4.7, {
      align: 'right',
    });
    tx += cols.profit;
    doc.text(`${totals.profitMarginPct.toFixed(1)}%`, tx + cols.margin - 1, ctx.y + 4.7, {
      align: 'right',
    });
    tx += cols.margin;
    doc.setTextColor(146, 64, 14);
    doc.text(totals.totalEarnedCommission.toFixed(3), tx + cols.comm - 1.5, ctx.y + 4.7, {
      align: 'right',
    });

    ctx.y += 11;

    // SECTION 2: PER-EMPLOYEE INVOICE-WISE PROFIT DETAILS
    const rowsWithInvoices = summary.rows.filter((r) => r.invoices.length > 0);
    if (rowsWithInvoices.length > 0) {
      ensureSpace(ctx, 20);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text('INVOICE-WISE PROFIT DETAILS BY EMPLOYEE', marginX, ctx.y + 2);
      ctx.y += 5;

      const dCols = {
        date: 20,
        inv: 28,
        cust: 36,
        qty: 16,
        net: 22,
        cost: 22,
        profit: 22,
        margin: 16,
      }; // sum = 182mm

      const drawDetailHdr = () => {
        doc.setFillColor(30, 41, 59);
        doc.rect(marginX, ctx.y, contentW, 5.8, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.7);
        doc.setTextColor(255, 255, 255);
        let dx = marginX;
        doc.text('DATE', dx + 1.5, ctx.y + 3.9);
        dx += dCols.date;
        doc.text('INVOICE #', dx + 1.5, ctx.y + 3.9);
        dx += dCols.inv;
        doc.text('CUSTOMER', dx + 1.5, ctx.y + 3.9);
        dx += dCols.cust;
        doc.text('QTY', dx + dCols.qty - 1.5, ctx.y + 3.9, { align: 'right' });
        dx += dCols.qty;
        doc.text('NET SALE', dx + dCols.net - 1.5, ctx.y + 3.9, { align: 'right' });
        dx += dCols.net;
        doc.text('FIFO COST', dx + dCols.cost - 1.5, ctx.y + 3.9, { align: 'right' });
        dx += dCols.cost;
        doc.text('PROFIT', dx + dCols.profit - 1.5, ctx.y + 3.9, { align: 'right' });
        dx += dCols.profit;
        doc.text('MARGIN', dx + dCols.margin - 1.5, ctx.y + 3.9, { align: 'right' });
        ctx.y += 5.8;
      };

      rowsWithInvoices.forEach((emp) => {
        ensureSpace(ctx, 18);
        doc.setFillColor(238, 242, 255);
        doc.setDrawColor(199, 210, 254);
        doc.setLineWidth(0.2);
        doc.rect(marginX, ctx.y, contentW, 6.4, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(30, 64, 175);
        doc.text(
          `${emp.name} (${emp.roleLabel})  —  ${emp.totalInvoices} Inv`,
          marginX + 2,
          ctx.y + 4.3
        );
        doc.setTextColor(6, 95, 70);
        doc.text(
          `Net: ${formatBHD(emp.netSales)} | Profit: ${formatBHD(emp.totalProfit)} (${emp.profitMarginPct.toFixed(1)}%)`,
          marginX + contentW - 2,
          ctx.y + 4.3,
          { align: 'right' }
        );
        ctx.y += 6.4;

        drawDetailHdr();

        emp.invoices.forEach((inv, iIdx) => {
          ensureSpace(ctx, 5.8, () => {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6);
            doc.setTextColor(30, 64, 175);
            doc.text(`${emp.name} (Continued)`, marginX + 1.5, ctx.y + 3.2);
            ctx.y += 4.5;
            drawDetailHdr();
          });

          doc.setFillColor(
            iIdx % 2 === 0 ? 255 : 248,
            iIdx % 2 === 0 ? 255 : 250,
            iIdx % 2 === 0 ? 255 : 252
          );
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.1);
          doc.rect(marginX, ctx.y, contentW, 5.6, 'FD');

          let dx = marginX;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.8);
          doc.setTextColor(51, 65, 85);
          doc.text(formatShortSaleDate(inv.date), dx + 1.5, ctx.y + 3.8);
          dx += dCols.date;

          doc.setFont('helvetica', 'bold');
          doc.setTextColor(30, 64, 175);
          doc.text(inv.invoiceNumber.slice(0, 17), dx + 1.5, ctx.y + 3.8);
          dx += dCols.inv;

          doc.setFont('helvetica', 'normal');
          doc.setTextColor(15, 23, 42);
          doc.text(inv.customerName.slice(0, 21), dx + 1.5, ctx.y + 3.8);
          dx += dCols.cust;

          doc.text(String(inv.totalQty), dx + dCols.qty - 1.5, ctx.y + 3.8, { align: 'right' });
          dx += dCols.qty;

          doc.text(inv.netSales.toFixed(3), dx + dCols.net - 1.5, ctx.y + 3.8, { align: 'right' });
          dx += dCols.net;

          doc.setTextColor(71, 85, 105);
          doc.text(inv.cost.toFixed(3), dx + dCols.cost - 1.5, ctx.y + 3.8, { align: 'right' });
          dx += dCols.cost;

          doc.setFont('helvetica', 'bold');
          doc.setTextColor(inv.profit >= 0 ? 6 : 190, inv.profit >= 0 ? 95 : 18, inv.profit >= 0 ? 70 : 60);
          doc.text(inv.profit.toFixed(3), dx + dCols.profit - 1.5, ctx.y + 3.8, { align: 'right' });
          dx += dCols.profit;

          doc.setTextColor(71, 85, 105);
          doc.text(`${inv.marginPct.toFixed(1)}%`, dx + dCols.margin - 1.5, ctx.y + 3.8, {
            align: 'right',
          });

          ctx.y += 5.6;
        });

        ctx.y += 2.5;
      });
    }
  }

  ctx.y += 2;
  renderSignatureBlock(ctx, generatedByName);
  applyPageFooters(doc, params.shopName, reportTitle, displayPeriod, generatedByName);

  return doc;
}

export async function downloadCombinedEmployeeProfitPdf(
  params: CombinedEmployeeProfitPdfParams,
  customFileName?: string
): Promise<void> {
  const doc = await generateCombinedEmployeeProfitPdfDoc(params);
  const safePeriod = (params.summary.month || params.summary.periodLabel || 'Report').replace(
    /[\s/\\:]+/g,
    '_'
  );
  const fileName = customFileName || `Combined_Staff_Agent_Profit_${safePeriod}.pdf`;
  doc.save(fileName);
}

export function exportCombinedEmployeeProfitCsv(summary: CombinedEmployeeProfitSummary): void {
  const headers = [
    'Employee',
    'Role',
    'Type',
    'Status',
    'Invoices',
    'Items Qty',
    'Gross Sales (BHD)',
    'Discounts (BHD)',
    'Net Sales (BHD)',
    'FIFO Cost (BHD)',
    'Actual Profit (BHD)',
    'Profit Margin %',
    'Earned Commission Separate (BHD)',
  ];
  const lines = [headers.join(',')];
  summary.rows.forEach((r) => {
    lines.push(
      [
        `"${(r.name || '').replace(/"/g, '""')}"`,
        `"${(r.roleLabel || '').replace(/"/g, '""')}"`,
        r.employeeType,
        r.active ? 'Active' : 'Inactive',
        r.totalInvoices,
        r.totalItemsSold,
        r.grossSales.toFixed(3),
        r.totalDiscounts.toFixed(3),
        r.netSales.toFixed(3),
        r.totalCost.toFixed(3),
        r.totalProfit.toFixed(3),
        r.profitMarginPct.toFixed(1),
        r.earnedCommission.toFixed(3),
      ].join(',')
    );
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safePeriod = (summary.month || summary.periodLabel || 'Report').replace(/[\s/\\:]+/g, '_');
  link.href = url;
  link.download = `Combined_Profit_Report_${safePeriod}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
