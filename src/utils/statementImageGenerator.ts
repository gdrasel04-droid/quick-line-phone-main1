import { Customer, Supplier, Sale, Purchase, PaymentTransaction, CustomerAdvanceTransaction } from '../types';
import { formatBHD } from '../services/storage';

export interface CustomerImageStatementParams {
  shopName: string;
  shopPhone?: string;
  shopAddress?: string;
  shopCr?: string;
  shopVat?: string;
  customer: Customer;
  periodLabel?: string;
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

export interface SupplierImageStatementParams {
  shopName: string;
  shopPhone?: string;
  shopAddress?: string;
  shopCr?: string;
  shopVat?: string;
  supplier: Supplier;
  periodLabel?: string;
  purchases: Purchase[];
  payments: PaymentTransaction[];
  totals: {
    totalPurchases: number;
    totalPaid: number;
    outstandingDue: number;
  };
}

/**
 * Renders a high-resolution 2D Canvas of the Customer Statement
 * Returns a PNG Blob suitable for Clipboard copying and WhatsApp sharing.
 */
export async function generateCustomerStatementImageBlob(
  params: CustomerImageStatementParams
): Promise<Blob> {
  const width = 800;
  const scale = 2; // High-DPI 2x scale for sharp mobile rendering

  // Function to calculate exact height needed
  const renderContent = (ctx: CanvasRenderingContext2D, isMeasure: boolean): number => {
    let y = 24;

    // Header Background
    if (!isMeasure) {
      ctx.fillStyle = '#0f172a'; // slate-900
      ctx.fillRect(0, 0, width, 120);
    }

    // Shop Title
    if (!isMeasure) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(params.shopName || '', 24, y + 14);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      if (params.shopAddress) {
        ctx.fillText(params.shopAddress, 24, y + 36);
      }
      const metaParts = [
        params.shopPhone ? `Tel: ${params.shopPhone}` : '',
        params.shopCr ? `CR: ${params.shopCr}` : '',
        params.shopVat ? `VAT: ${params.shopVat}` : '',
      ].filter(Boolean);
      if (metaParts.length > 0) {
        ctx.fillText(metaParts.join('   |   '), 24, y + (params.shopAddress ? 54 : 36));
      }

      // Statement Badge (Right)
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(width - 240, y, 216, 76, 8);
      ctx.fill();

      ctx.fillStyle = '#facc15'; // amber-400
      ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CUSTOMER STATEMENT', width - 240 + 108, y + 26);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.fillText('OFFICIAL ACCOUNT LEDGER', width - 240 + 108, y + 46);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px monospace';
      ctx.fillText(new Date().toISOString().slice(0, 10), width - 240 + 108, y + 64);
      ctx.textAlign = 'left';
    }

    y = 136;

    // Customer Info Card
    if (!isMeasure) {
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(24, y, width - 48, 70, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('CUSTOMER ACCOUNT:', 38, y + 24);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(params.customer.name, 170, y + 24);

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('PHONE:', 440, y + 24);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px monospace';
      ctx.fillText(params.customer.phone || 'N/A', 500, y + 24);

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('CPR NUMBER:', 38, y + 50);
      ctx.fillStyle = '#334155';
      ctx.font = '12px monospace';
      ctx.fillText(params.customer.cprNumber || 'N/A', 160, y + 50);

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('PERIOD:', 440, y + 50);
      ctx.fillStyle = '#334155';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(params.periodLabel || 'All Historical Records', 500, y + 50);
    }

    y += 82;

    // 4 KPI Summary Cards
    const kpiW = (width - 48 - 30) / 4;
    const kpis = [
      { label: 'TOTAL PURCHASES', val: formatBHD(params.totals.totalSales), bg: '#f1f5f9', border: '#cbd5e1', text: '#0f172a' },
      { label: 'TOTAL PAID', val: formatBHD(params.totals.totalPaid), bg: '#ecfdf5', border: '#a7f3d0', text: '#065f46' },
      { label: 'ADVANCE BALANCE', val: formatBHD(params.totals.advanceBalance), bg: '#eef2ff', border: '#c7d2fe', text: '#4338ca' },
      {
        label: 'OUTSTANDING DUE',
        val: formatBHD(params.totals.outstandingDue),
        bg: params.totals.outstandingDue > 0 ? '#fff1f2' : '#f8fafc',
        border: params.totals.outstandingDue > 0 ? '#fecdd3' : '#e2e8f0',
        text: params.totals.outstandingDue > 0 ? '#9f1239' : '#334155',
      },
    ];

    if (!isMeasure) {
      kpis.forEach((kpi, idx) => {
        const kx = 24 + idx * (kpiW + 10);
        ctx.fillStyle = kpi.bg;
        ctx.strokeStyle = kpi.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(kx, y, kpiW, 60, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.fillText(kpi.label, kx + 12, y + 20);

        ctx.fillStyle = kpi.text;
        ctx.font = 'bold 15px monospace';
        ctx.fillText(kpi.val, kx + 12, y + 44);
      });
    }

    y += 74;

    // Detailed Invoices Section
    if (!isMeasure) {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('1. SALES & INVOICE HISTORY (WITH ITEMS):', 24, y + 14);
    }
    y += 24;

    // Invoices Table Header
    if (!isMeasure) {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(24, y, width - 48, 28);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('INVOICE #', 36, y + 18);
      ctx.fillText('DATE', 140, y + 18);
      ctx.fillText('ITEMS, QTY & UNIT RATE', 250, y + 18);
      ctx.textAlign = 'right';
      ctx.fillText('TOTAL', 590, y + 18);
      ctx.fillText('PAID', 670, y + 18);
      ctx.fillText('DUE', width - 36, y + 18);
      ctx.textAlign = 'left';
    }
    y += 30;

    if (params.sales.length === 0) {
      if (!isMeasure) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'italic 12px system-ui, sans-serif';
        ctx.fillText('No sales recorded in this period.', 36, y + 18);
      }
      y += 30;
    } else {
      params.sales.forEach((s) => {
        const isRefunded = s.status === 'refunded';
        const itemsList = s.items || [];
        const itemRowsCount = Math.max(1, itemsList.length);
        const rowHeight = 24 + (itemRowsCount - 1) * 16;

        if (!isMeasure) {
          ctx.strokeStyle = isRefunded ? '#fecdd3' : '#f1f5f9';
          ctx.lineWidth = 1;
          ctx.strokeRect(24, y, width - 48, rowHeight);

          ctx.fillStyle = isRefunded ? '#be123c' : '#1e3a8a';
          ctx.font = 'bold 12px monospace';
          const invLabel = isRefunded ? `${s.invoiceNumber || 'INV'} [REFUNDED]` : s.invoiceNumber || `INV-${s.id.slice(-6)}`;
          ctx.fillText(invLabel, 36, y + 16);

          ctx.fillStyle = '#64748b';
          ctx.font = '11px monospace';
          ctx.fillText((s.date || s.createdAt || '').slice(0, 10), 140, y + 16);

          // Items
          let iY = y + 16;
          itemsList.forEach((it) => {
            ctx.fillStyle = isRefunded ? '#94a3b8' : '#0f172a';
            ctx.font = '11px system-ui, sans-serif';
            const itName = (it.productName || 'Item').slice(0, 30);
            ctx.fillText(`- ${itName} [${it.quantity}x @ ${formatBHD(it.unitPrice || 0)}]`, 250, iY);
            iY += 16;
          });
          if (itemsList.length === 0) {
            ctx.fillStyle = '#64748b';
            ctx.font = '11px system-ui, sans-serif';
            ctx.fillText(isRefunded ? 'Returned goods' : 'General Sale', 250, y + 16);
          }

          ctx.textAlign = 'right';
          ctx.fillStyle = isRefunded ? '#94a3b8' : '#0f172a';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(formatBHD(s.grandTotal || 0), 590, y + 16);

          ctx.fillStyle = isRefunded ? '#94a3b8' : '#10b981';
          ctx.font = '12px monospace';
          ctx.fillText(formatBHD(s.paidAmount || 0), 670, y + 16);

          const due = isRefunded ? 0 : (s.dueAmount || 0);
          ctx.fillStyle = due > 0 ? '#e11d48' : '#64748b';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(formatBHD(due), width - 36, y + 16);
          ctx.textAlign = 'left';
        }
        y += rowHeight + 2;
      });
    }

    y += 16;

    // Payments Section
    if (!isMeasure) {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('2. PAYMENT RECEIPTS & SETTLEMENTS:', 24, y + 14);
    }
    y += 24;

    if (!isMeasure) {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(24, y, width - 48, 26);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('RECEIPT #', 36, y + 17);
      ctx.fillText('DATE', 170, y + 17);
      ctx.fillText('METHOD', 300, y + 17);
      ctx.textAlign = 'right';
      ctx.fillText('AMOUNT', 470, y + 17);
      ctx.textAlign = 'left';
      ctx.fillText('NOTES', 500, y + 17);
    }
    y += 28;

    if (params.payments.length === 0) {
      if (!isMeasure) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'italic 12px system-ui, sans-serif';
        ctx.fillText('No payment vouchers recorded in this period.', 36, y + 16);
      }
      y += 28;
    } else {
      params.payments.forEach((p) => {
        if (!isMeasure) {
          ctx.strokeStyle = '#f1f5f9';
          ctx.lineWidth = 1;
          ctx.strokeRect(24, y, width - 48, 24);

          ctx.fillStyle = '#059669';
          ctx.font = 'bold 11px monospace';
          ctx.fillText(p.voucherNo || `VOUCH-${p.id.slice(-6)}`, 36, y + 16);

          ctx.fillStyle = '#64748b';
          ctx.font = '11px monospace';
          ctx.fillText(p.date.slice(0, 10), 170, y + 16);

          ctx.fillStyle = '#334155';
          ctx.font = '11px system-ui, sans-serif';
          ctx.fillText((p.paymentMethod || 'cash').toUpperCase(), 300, y + 16);

          ctx.textAlign = 'right';
          ctx.fillStyle = '#059669';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(`+${formatBHD(p.amount)}`, 470, y + 16);
          ctx.textAlign = 'left';

          ctx.fillStyle = '#64748b';
          ctx.font = '11px system-ui, sans-serif';
          ctx.fillText((p.notes || '-').slice(0, 32), 500, y + 16);
        }
        y += 26;
      });
    }

    y += 20;

    // Bottom Statement Reconciliation Bar
    if (!isMeasure) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(24, y, width - 48, 56, 8);
      ctx.fill();

      // Left summary metrics
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(
        `Invoiced: ${formatBHD(params.totals.totalSales)}   |   Direct Paid: ${formatBHD(params.totals.totalPaid)}   |   Advance: ${formatBHD(params.totals.advanceBalance)}`,
        40,
        y + 24
      );
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('VERIFIED LEDGER AUDIT BALANCE', 40, y + 42);

      // Right: Outstanding Due
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('OUTSTANDING DUE:', width - 150, y + 34);

      ctx.fillStyle = params.totals.outstandingDue > 0 ? '#fda4af' : '#6ee7b7';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(formatBHD(params.totals.outstandingDue), width - 38, y + 36);
      ctx.textAlign = 'left';
    }
    y += 74;

    return y;
  };

  // 1. Measure exact canvas height required
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = width;
  measureCanvas.height = 1000;
  const measureCtx = measureCanvas.getContext('2d')!;
  const neededHeight = Math.max(600, Math.ceil(renderContent(measureCtx, true)));

  // 2. Render sharp canvas at 2x scale
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = neededHeight * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, neededHeight);

  renderContent(ctx, false);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob!), 'image/png', 0.95);
  });
}

/**
 * Renders a high-resolution 2D Canvas of the Supplier Statement
 */
export async function generateSupplierStatementImageBlob(
  params: SupplierImageStatementParams
): Promise<Blob> {
  const width = 800;
  const scale = 2;

  const supName = params.supplier.companyName || params.supplier.name || 'Vendor';

  const renderContent = (ctx: CanvasRenderingContext2D, isMeasure: boolean): number => {
    let y = 24;

    // Header Background
    if (!isMeasure) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, width, 120);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(params.shopName || '', 24, y + 14);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      if (params.shopAddress) {
        ctx.fillText(params.shopAddress, 24, y + 36);
      }
      const metaParts = [
        params.shopPhone ? `Tel: ${params.shopPhone}` : '',
        params.shopCr ? `CR: ${params.shopCr}` : '',
        params.shopVat ? `VAT: ${params.shopVat}` : '',
      ].filter(Boolean);
      if (metaParts.length > 0) {
        ctx.fillText(metaParts.join('   |   '), 24, y + (params.shopAddress ? 54 : 36));
      }

      // Statement Badge (Right)
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(width - 240, y, 216, 76, 8);
      ctx.fill();

      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SUPPLIER STATEMENT', width - 240 + 108, y + 26);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.fillText('OFFICIAL VENDOR LEDGER', width - 240 + 108, y + 46);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px monospace';
      ctx.fillText(new Date().toISOString().slice(0, 10), width - 240 + 108, y + 64);
      ctx.textAlign = 'left';
    }

    y = 136;

    // Supplier Info Card
    if (!isMeasure) {
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(24, y, width - 48, 70, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('SUPPLIER ACCOUNT:', 38, y + 24);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(supName, 170, y + 24);

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('TEL / CONTACT:', 440, y + 24);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px monospace';
      ctx.fillText(params.supplier.phone || 'N/A', 540, y + 24);

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('CR / VAT TRN:', 38, y + 50);
      ctx.fillStyle = '#334155';
      ctx.font = '12px monospace';
      ctx.fillText(
        `${params.supplier.crNumber || 'N/A'}  |  VAT: ${params.supplier.vatNumber || 'Unregistered'}`,
        170,
        y + 50
      );

      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('PERIOD:', 440, y + 50);
      ctx.fillStyle = '#334155';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(params.periodLabel || 'All Historical Records', 540, y + 50);
    }

    y += 82;

    // 3 KPI Cards
    const kpiW = (width - 48 - 20) / 3;
    const kpis = [
      { label: 'TOTAL PURCHASES (BILLS)', val: formatBHD(params.totals.totalPurchases), bg: '#f1f5f9', border: '#cbd5e1', text: '#0f172a' },
      { label: 'TOTAL PAID TO VENDOR', val: formatBHD(params.totals.totalPaid), bg: '#ecfdf5', border: '#a7f3d0', text: '#065f46' },
      {
        label: 'OUTSTANDING BALANCE DUE',
        val: formatBHD(params.totals.outstandingDue),
        bg: params.totals.outstandingDue > 0 ? '#fff1f2' : '#f8fafc',
        border: params.totals.outstandingDue > 0 ? '#fecdd3' : '#e2e8f0',
        text: params.totals.outstandingDue > 0 ? '#9f1239' : '#334155',
      },
    ];

    if (!isMeasure) {
      kpis.forEach((kpi, idx) => {
        const kx = 24 + idx * (kpiW + 10);
        ctx.fillStyle = kpi.bg;
        ctx.strokeStyle = kpi.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(kx, y, kpiW, 60, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.fillText(kpi.label, kx + 14, y + 20);

        ctx.fillStyle = kpi.text;
        ctx.font = 'bold 16px monospace';
        ctx.fillText(kpi.val, kx + 14, y + 44);
      });
    }

    y += 74;

    // Detailed Purchases Section
    if (!isMeasure) {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('1. PURCHASE BILLS & INVENTORY RECEIVED (WITH ITEMS):', 24, y + 14);
    }
    y += 24;

    if (!isMeasure) {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(24, y, width - 48, 28);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('BILL / PO #', 36, y + 18);
      ctx.fillText('DATE', 140, y + 18);
      ctx.fillText('PRODUCTS, QUANTITY & COST RATE', 250, y + 18);
      ctx.textAlign = 'right';
      ctx.fillText('TOTAL', 590, y + 18);
      ctx.fillText('PAID', 670, y + 18);
      ctx.fillText('DUE', width - 36, y + 18);
      ctx.textAlign = 'left';
    }
    y += 30;

    if (params.purchases.length === 0) {
      if (!isMeasure) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'italic 12px system-ui, sans-serif';
        ctx.fillText('No purchase bills recorded in this period.', 36, y + 18);
      }
      y += 30;
    } else {
      params.purchases.forEach((p) => {
        const itemsList = p.items || [];
        const itemRowsCount = Math.max(1, itemsList.length);
        const rowHeight = 24 + (itemRowsCount - 1) * 16;

        if (!isMeasure) {
          ctx.strokeStyle = '#f1f5f9';
          ctx.lineWidth = 1;
          ctx.strokeRect(24, y, width - 48, rowHeight);

          ctx.fillStyle = '#1e3a8a';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(p.purchaseNumber || `PO-${p.id.slice(-6)}`, 36, y + 16);

          ctx.fillStyle = '#64748b';
          ctx.font = '11px monospace';
          ctx.fillText((p.date || p.createdAt || '').slice(0, 10), 140, y + 16);

          // Items
          let iY = y + 16;
          itemsList.forEach((it) => {
            ctx.fillStyle = '#0f172a';
            ctx.font = '11px system-ui, sans-serif';
            const itName = (it.productName || it.name || 'Product').slice(0, 30);
            const cost = it.costPrice || it.unitPrice || 0;
            ctx.fillText(`- ${itName} [${it.quantity}x @ ${formatBHD(cost)}]`, 250, iY);
            iY += 16;
          });
          if (itemsList.length === 0) {
            ctx.fillStyle = '#64748b';
            ctx.font = '11px system-ui, sans-serif';
            ctx.fillText('General Inventory Purchase', 250, y + 16);
          }

          ctx.textAlign = 'right';
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(formatBHD(p.grandTotal || 0), 590, y + 16);

          ctx.fillStyle = '#10b981';
          ctx.font = '12px monospace';
          ctx.fillText(formatBHD(p.paidAmount || 0), 670, y + 16);

          const due = p.dueAmount ?? ((p.grandTotal || 0) - (p.paidAmount || 0));
          ctx.fillStyle = due > 0 ? '#e11d48' : '#64748b';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(formatBHD(Math.max(0, due)), width - 36, y + 16);
          ctx.textAlign = 'left';
        }
        y += rowHeight + 2;
      });
    }

    y += 16;

    // Payments to Supplier Section
    if (!isMeasure) {
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('2. PAYMENTS & DISBURSEMENTS MADE TO SUPPLIER:', 24, y + 14);
    }
    y += 24;

    if (!isMeasure) {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(24, y, width - 48, 26);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('VOUCHER #', 36, y + 17);
      ctx.fillText('DATE', 170, y + 17);
      ctx.fillText('METHOD', 300, y + 17);
      ctx.textAlign = 'right';
      ctx.fillText('AMOUNT', 470, y + 17);
      ctx.textAlign = 'left';
      ctx.fillText('NOTES', 500, y + 17);
    }
    y += 28;

    if (params.payments.length === 0) {
      if (!isMeasure) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'italic 12px system-ui, sans-serif';
        ctx.fillText('No payment vouchers recorded in this period.', 36, y + 16);
      }
      y += 28;
    } else {
      params.payments.forEach((p) => {
        if (!isMeasure) {
          ctx.strokeStyle = '#f1f5f9';
          ctx.lineWidth = 1;
          ctx.strokeRect(24, y, width - 48, 24);

          ctx.fillStyle = '#059669';
          ctx.font = 'bold 11px monospace';
          ctx.fillText(p.voucherNo || `VOUCH-${p.id.slice(-6)}`, 36, y + 16);

          ctx.fillStyle = '#64748b';
          ctx.font = '11px monospace';
          ctx.fillText(p.date.slice(0, 10), 170, y + 16);

          ctx.fillStyle = '#334155';
          ctx.font = '11px system-ui, sans-serif';
          ctx.fillText((p.paymentMethod || 'bank_transfer').replace('_', ' ').toUpperCase(), 300, y + 16);

          ctx.textAlign = 'right';
          ctx.fillStyle = '#059669';
          ctx.font = 'bold 12px monospace';
          ctx.fillText(`+${formatBHD(p.amount)}`, 470, y + 16);
          ctx.textAlign = 'left';

          ctx.fillStyle = '#64748b';
          ctx.font = '11px system-ui, sans-serif';
          ctx.fillText((p.notes || '-').slice(0, 32), 500, y + 16);
        }
        y += 26;
      });
    }

    y += 20;

    // Bottom Statement Reconciliation Bar
    if (!isMeasure) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(24, y, width - 48, 48, 8);
      ctx.fill();

      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.fillText('CURRENT OUTSTANDING VENDOR DUE:', 42, y + 29);

      ctx.fillStyle = params.totals.outstandingDue > 0 ? '#fda4af' : '#6ee7b7';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(formatBHD(params.totals.outstandingDue), width - 42, y + 31);
      ctx.textAlign = 'left';
    }
    y += 68;

    return y;
  };

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = width;
  measureCanvas.height = 1000;
  const measureCtx = measureCanvas.getContext('2d')!;
  const neededHeight = Math.max(600, Math.ceil(renderContent(measureCtx, true)));

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = neededHeight * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, neededHeight);

  renderContent(ctx, false);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob!), 'image/png', 0.95);
  });
}

/**
 * Copies a PNG Blob to the system clipboard
 */
export async function copyImageBlobToClipboard(blob: Blob): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || !navigator.clipboard.write) {
    return false;
  }
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'image/png': blob,
      }),
    ]);
    return true;
  } catch (err) {
    console.warn('ClipboardItem write not supported in this context:', err);
    return false;
  }
}

/**
 * Downloads a Blob as a file
 */
export function downloadImageBlob(blob: Blob, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Cleans phone number to international format for WhatsApp links (e.g. +973 34586629 -> 97334586629)
 */
export function sanitizePhoneForWhatsApp(rawPhone?: string): string {
  if (!rawPhone) return '';
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  // If 8 digits (Bahrain local), prepend 973
  if (digits.length === 8) {
    return `973${digits}`;
  }
  return digits;
}
