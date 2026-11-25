import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { StoreSettings } from '../types';
import { loadLogoAsPng } from './staffCommissionPdfGenerator';

export interface ReportPdfColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  widthRatio?: number;
  bold?: boolean;
}

export interface ReportPdfSummaryCard {
  label: string;
  value: string;
  sublabel?: string;
  tone?: 'slate' | 'emerald' | 'blue' | 'amber' | 'rose' | 'indigo';
}

export interface ReportPdfTableSection {
  title?: string;
  columns: ReportPdfColumn[];
  rows: Array<Record<string, any> & { _isTotal?: boolean; _isSubtotal?: boolean; _highlight?: 'rose' | 'emerald' | 'amber' }>;
  emptyMessage?: string;
}

export interface ReportPdfOptions {
  title: string;
  subtitle?: string;
  periodLabel: string;
  settings?: Partial<StoreSettings>;
  shopName?: string;
  orientation?: 'portrait' | 'landscape';
  summaryCards?: ReportPdfSummaryCard[];
  sections: ReportPdfTableSection[];
  footerNote?: string;
  fileName?: string;
}

export interface ExcelSheetDefinition {
  sheetName: string;
  title?: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

export interface ReportExcelOptions {
  fileName: string;
  reportTitle: string;
  shopName?: string;
  shopAddress?: string;
  shopPhone?: string;
  shopCr?: string;
  shopVat?: string;
  periodLabel: string;
  summaryRows?: Array<{ label: string; value: string | number }>;
  sheets: ExcelSheetDefinition[];
}

function sanitizeSheetName(raw: string, fallback = 'Sheet'): string {
  const cleaned = (raw || fallback).replace(/[\\/?*\[\]:]/g, ' ').trim();
  return (cleaned || fallback).slice(0, 31);
}

/**
 * Builds a real multi-sheet XLSX workbook as Uint8Array (usable in both browser & Node unit tests).
 */
export function buildExcelWorkbookBuffer(options: ReportExcelOptions): Uint8Array {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  const claimSheetName = (name: string) => {
    let base = sanitizeSheetName(name, 'Report');
    let candidate = base;
    let idx = 2;
    while (usedNames.has(candidate)) {
      const suffix = ` (${idx++})`;
      candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    }
    usedNames.add(candidate);
    return candidate;
  };

  // Summary Sheet (Shop metadata + Summary KPIs)
  const summarySheetRows: Array<Array<string | number>> = [
    [options.reportTitle],
    ['Shop / Entity', options.shopName || 'QUICK BILL'],
  ];
  if (options.shopAddress) summarySheetRows.push(['Address', options.shopAddress]);
  if (options.shopPhone) summarySheetRows.push(['Phone', options.shopPhone]);
  if (options.shopCr) summarySheetRows.push(['CR Number', options.shopCr]);
  if (options.shopVat) summarySheetRows.push(['VAT TRN', options.shopVat]);
  summarySheetRows.push(['Reporting Period', options.periodLabel]);
  summarySheetRows.push(['Generated At', new Date().toLocaleString()]);
  summarySheetRows.push([]);

  if (options.summaryRows && options.summaryRows.length > 0) {
    summarySheetRows.push(['KEY SUMMARY METRICS', 'VALUE']);
    options.summaryRows.forEach((r) => {
      summarySheetRows.push([r.label, r.value]);
    });
  }

  const wsSummary = XLSX.utils.aoa_to_sheet(summarySheetRows);
  wsSummary['!cols'] = [{ wch: 36 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, claimSheetName('Summary'));

  // Data Sheets
  options.sheets.forEach((sheet) => {
    const aoa: Array<Array<string | number | boolean | null>> = [];
    if (sheet.title) {
      aoa.push([sheet.title]);
      aoa.push([`${options.shopName || 'QUICK BILL'} — Period: ${options.periodLabel}`]);
      aoa.push([]);
    }
    aoa.push(sheet.headers);
    sheet.rows.forEach((r) => {
      aoa.push(
        r.map((cell) => {
          if (cell === undefined || cell === null) return '';
          if (typeof cell === 'number') return Number.isFinite(cell) ? Number(cell.toFixed(3)) : 0;
          return cell;
        })
      );
    });

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const colWidths = sheet.headers.map((h, cIdx) => {
      let maxLen = String(h || '').length;
      sheet.rows.forEach((r) => {
        const val = r[cIdx];
        const len = val === undefined || val === null ? 0 : String(val).length;
        if (len > maxLen) maxLen = len;
      });
      return { wch: Math.min(48, Math.max(12, maxLen + 3)) };
    });
    ws['!cols'] = colWidths;
    XLSX.utils.book_append_sheet(wb, ws, claimSheetName(sheet.sheetName));
  });

  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Uint8Array(arrayBuffer);
}

/**
 * Triggers browser download of a real .xlsx workbook containing ALL filtered rows.
 */
export function exportReportToExcel(options: ReportExcelOptions): void {
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
  const bytes = buildExcelWorkbookBuffer(options);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const finalName = options.fileName.toLowerCase().endsWith('.xlsx')
    ? options.fileName
    : `${options.fileName.replace(/\.(csv|xls)$/i, '')}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const CARD_TONE_RGB: Record<NonNullable<ReportPdfSummaryCard['tone']>, { bg: [number, number, number]; border: [number, number, number]; text: [number, number, number] }> = {
  slate: { bg: [248, 250, 252], border: [203, 213, 225], text: [15, 23, 42] },
  emerald: { bg: [236, 253, 245], border: [167, 243, 208], text: [6, 95, 70] },
  blue: { bg: [239, 246, 255], border: [191, 219, 254], text: [29, 78, 216] },
  amber: { bg: [255, 251, 235], border: [253, 230, 138], text: [146, 64, 14] },
  rose: { bg: [255, 241, 242], border: [254, 205, 211], text: [190, 18, 60] },
  indigo: { bg: [238, 242, 255], border: [199, 210, 254], text: [67, 56, 202] },
};

/**
 * Generates an official A4 PDF report with shop branding/logo, KPI cards,
 * multi-section wrapped tables, repeating column headers on continuation pages,
 * highlighted total rows, and Page X of Y footers.
 */
export async function generateReportPdfBlob(options: ReportPdfOptions): Promise<Blob> {
  const orientation = options.orientation || 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageW = orientation === 'landscape' ? 297 : 210;
  const pageH = orientation === 'landscape' ? 210 : 297;
  const marginX = 11;
  const contentW = pageW - marginX * 2;
  const bottomLimit = pageH - 13;

  const settings = options.settings || {};
  const shopName =
    options.shopName ||
    settings.shopName ||
    settings.storeName ||
    'QUICK BILL';
  const shopAddress = settings.address || settings.location || '';
  const shopPhone = settings.phone || '';
  const shopCr = settings.crNumber || '';
  const shopVat = settings.vatNumber || '';
  const logoInfo = await loadLogoAsPng(settings.logoUrl || settings.logo);

  const drawTopShopHeader = (isContinuation: boolean): number => {
    let y = 10;
    const headerH = isContinuation ? 14 : 24;
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(marginX, y, contentW, headerH, 2, 2, 'F');

    let textStartX = marginX + 4;
    if (logoInfo && !isContinuation) {
      const maxLogoW = 18;
      const maxLogoH = 16;
      const aspect = logoInfo.width / Math.max(1, logoInfo.height);
      let drawW = maxLogoW;
      let drawH = drawW / aspect;
      if (drawH > maxLogoH) {
        drawH = maxLogoH;
        drawW = drawH * aspect;
      }
      const logoX = marginX + 3.5;
      const logoY = y + (headerH - drawH) / 2;
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(logoX - 0.8, logoY - 0.8, drawW + 1.6, drawH + 1.6, 1, 1, 'F');
      try {
        doc.addImage(logoInfo.dataUrl, 'PNG', logoX, logoY, drawW, drawH);
      } catch {
        // ignore logo draw issue
      }
      textStartX = logoX + drawW + 4.5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isContinuation ? 9.5 : 12);
    doc.setTextColor(255, 255, 255);
    doc.text(options.title.toUpperCase(), textStartX, y + (isContinuation ? 6 : 7.5));

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);

    if (isContinuation) {
      doc.text(`${shopName} • Period: ${options.periodLabel} (Continued)`, textStartX, y + 10.8);
      return y + headerH + 3.5;
    }

    const identityParts = [shopName];
    if (shopAddress) identityParts.push(shopAddress);
    if (shopPhone) identityParts.push(`Tel: ${shopPhone}`);
    doc.text(identityParts.join('  •  ').slice(0, 125), textStartX, y + 13);

    const regParts: string[] = [];
    if (shopCr) regParts.push(`CR: ${shopCr}`);
    if (shopVat) regParts.push(`VAT TRN: ${shopVat}`);
    regParts.push(`Period: ${options.periodLabel}`);
    doc.text(regParts.join('   |   ').slice(0, 130), textStartX, y + 18.2);

    if (options.subtitle) {
      doc.setFontSize(6.8);
      doc.setTextColor(148, 163, 184);
      doc.text(options.subtitle.slice(0, 130), textStartX, y + 22);
    }

    return y + headerH + 4;
  };

  let y = drawTopShopHeader(false);

  // Summary Cards Grid (up to 4 cards per row)
  if (options.summaryCards && options.summaryCards.length > 0) {
    const cards = options.summaryCards;
    const perRow = Math.min(4, Math.max(1, cards.length === 3 ? 3 : orientation === 'landscape' ? 4 : cards.length === 2 ? 2 : 3));
    const gap = 2.8;
    const cardW = (contentW - gap * (perRow - 1)) / perRow;
    const cardH = 15.5;

    for (let i = 0; i < cards.length; i++) {
      const col = i % perRow;
      if (i > 0 && col === 0) {
        y += cardH + 2.5;
      }
      if (y + cardH > bottomLimit) {
        doc.addPage();
        y = drawTopShopHeader(true);
      }
      const card = cards[i];
      const tone = CARD_TONE_RGB[card.tone || 'slate'];
      const cx = marginX + col * (cardW + gap);
      doc.setFillColor(...tone.bg);
      doc.setDrawColor(...tone.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(cx, y, cardW, cardH, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(...tone.text);
      doc.text(card.label.toUpperCase().slice(0, 38), cx + 2.5, y + 4.4);

      doc.setFontSize(9.5);
      doc.text(card.value.slice(0, 26), cx + 2.5, y + 10.2);

      if (card.sublabel) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        doc.text(card.sublabel.slice(0, 38), cx + 2.5, y + 13.8);
      }
    }
    y += cardH + 4.5;
  }

  // Table Sections with Repeating Headers on Continuation Pages
  for (const section of options.sections) {
    const cols = section.columns;
    const totalWeight = cols.reduce((s, c) => s + (c.widthRatio || 1), 0) || 1;
    const colWidths = cols.map((c) => (contentW * (c.widthRatio || 1)) / totalWeight);
    const colXs: number[] = [];
    let runningX = marginX;
    for (const w of colWidths) {
      colXs.push(runningX);
      runningX += w;
    }

    const drawSectionHeaderBar = (withSectionTitle: boolean) => {
      if (section.title && withSectionTitle) {
        if (y + 16 > bottomLimit) {
          doc.addPage();
          y = drawTopShopHeader(true);
        }
        doc.setFillColor(30, 41, 59);
        doc.rect(marginX, y, contentW, 6.2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(255, 255, 255);
        doc.text(section.title.toUpperCase(), marginX + 2.5, y + 4.3);
        y += 6.2;
      }

      if (y + 10 > bottomLimit) {
        doc.addPage();
        y = drawTopShopHeader(true);
      }

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentW, 6.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.6);
      doc.setTextColor(30, 41, 59);

      cols.forEach((col, i) => {
        const cw = colWidths[i];
        const x = colXs[i];
        const pad = 1.6;
        if (col.align === 'right') {
          doc.text(col.label, x + cw - pad, y + 4.4, { align: 'right' });
        } else if (col.align === 'center') {
          doc.text(col.label, x + cw / 2, y + 4.4, { align: 'center' });
        } else {
          doc.text(col.label, x + pad, y + 4.4);
        }
      });

      y += 6.5;
    };

    drawSectionHeaderBar(true);

    if (!section.rows || section.rows.length === 0) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(section.emptyMessage || 'No records in this period.', marginX + 3, y + 4.5);
      y += 8;
      continue;
    }

    section.rows.forEach((row, rIdx) => {
      const wrappedCells = cols.map((col, i) => {
        const raw = row[col.key];
        const str = raw === undefined || raw === null ? '' : String(raw);
        const maxW = Math.max(8, colWidths[i] - 3);
        const lines = doc.splitTextToSize(str, maxW) as string[];
        return lines.slice(0, 3);
      });
      const maxLines = Math.max(1, ...wrappedCells.map((c) => c.length));
      const rowH = Math.max(5.5, maxLines * 3.3 + 2.2);

      if (y + rowH > bottomLimit) {
        doc.addPage();
        y = drawTopShopHeader(true);
        drawSectionHeaderBar(false);
      }

      if (row._isTotal) {
        doc.setFillColor(226, 232, 240);
        doc.rect(marginX, y, contentW, rowH, 'F');
      } else if (row._isSubtotal) {
        doc.setFillColor(241, 245, 249);
        doc.rect(marginX, y, contentW, rowH, 'F');
      } else if (rIdx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentW, rowH, 'F');
      }

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(row._isTotal ? 0.35 : 0.15);
      doc.line(marginX, y + rowH, marginX + contentW, y + rowH);

      cols.forEach((col, i) => {
        const isBold = Boolean(row._isTotal || row._isSubtotal || col.bold);
        doc.setFont('helvetica', isBold ? 'bold' : 'normal');
        doc.setFontSize(row._isTotal ? 7 : 6.5);

        if (row._highlight === 'rose') doc.setTextColor(190, 18, 60);
        else if (row._highlight === 'emerald') doc.setTextColor(6, 95, 70);
        else if (row._highlight === 'amber') doc.setTextColor(146, 64, 14);
        else if (row._isTotal) doc.setTextColor(15, 23, 42);
        else doc.setTextColor(51, 65, 85);

        const lines = wrappedCells[i];
        const x = colXs[i];
        const cw = colWidths[i];
        const pad = 1.6;
        lines.forEach((line, lIdx) => {
          const ly = y + 3.6 + lIdx * 3.3;
          if (col.align === 'right') {
            doc.text(line, x + cw - pad, ly, { align: 'right' });
          } else if (col.align === 'center') {
            doc.text(line, x + cw / 2, ly, { align: 'center' });
          } else {
            doc.text(line, x + pad, ly);
          }
        });
      });

      y += rowH;
    });

    y += 4;
  }

  // Stamp Page X of Y Footer on every page
  const totalPages = doc.getNumberOfPages();
  const stampText = options.footerNote
    ? `${shopName} • ${options.footerNote}`
    : `${shopName} • Financial Reporting & Audit Suite • Generated ${new Date().toLocaleString()}`;

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 9.5, pageW - marginX, pageH - 9.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(stampText, marginX, pageH - 5.2);
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 5.2, { align: 'right' });
  }

  return doc.output('blob');
}

/**
 * Generates and downloads an official A4 PDF report immediately in browser.
 */
export async function downloadReportPdf(options: ReportPdfOptions): Promise<void> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = await generateReportPdfBlob(options);
  const url = URL.createObjectURL(blob);
  const baseName = options.fileName || options.title.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const finalName = baseName.endsWith('.pdf') ? baseName : `${baseName}.pdf`;
  const a = document.createElement('a');
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
