import { StoreSettings } from '../types';
import {
  GodownLocationReport,
  GodownReportsDataset,
} from './godownReportsEngine';
import {
  downloadReportPdf,
  exportReportToExcel,
} from './universalReportExporter';

function formatMoney(v: number): string {
  return `BHD ${(Number(v) || 0).toFixed(3)}`;
}

function safeFileSlug(val: string): string {
  return (val || 'Godown').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export async function exportIndividualGodownPdf(params: {
  location: GodownLocationReport;
  dataset: GodownReportsDataset;
  canViewProfitAndCost: boolean;
  settings: Partial<StoreSettings>;
  shopName: string;
}): Promise<void> {
  const { location, dataset, canViewProfitAndCost, settings, shopName } = params;

  await downloadReportPdf({
    fileName: `Godown_Report_${safeFileSlug(location.locationName)}_${new Date().toISOString().slice(0, 10)}.pdf`,
    title: `GODOWN REPORT — ${location.locationName.toUpperCase()}`,
    subtitle: `${location.isMainShowroom ? 'Primary Showroom Location' : 'Warehouse / Godown'}${location.address ? ` • ${location.address}` : ''}`,
    periodLabel: dataset.periodLabel,
    settings,
    shopName,
    orientation: 'landscape',
    summaryCards: [
      { label: 'SKUs in Stock', value: String(location.skuCount), tone: 'blue' },
      { label: 'Units on Hand', value: String(location.totalUnitsOnHand), tone: 'emerald' },
      ...(canViewProfitAndCost
        ? [{ label: 'Stock Cost Valuation', value: formatMoney(location.totalCostValue), tone: 'slate' as const }]
        : []),
      { label: 'Retail Valuation', value: formatMoney(location.totalRetailValue), tone: 'indigo' },
      {
        label: 'Transfers (In / Out)',
        value: `+${location.transfersInQty} / -${location.transfersOutQty}`,
        tone: 'amber',
      },
      {
        label: 'Sales from Location',
        value: `${location.salesOutQty} pcs (${formatMoney(location.salesRevenue)})`,
        tone: 'blue',
      },
    ],
    sections: [
      {
        title: `Item-Wise Stock & Valuation (${location.items.length} Items)`,
        columns: [
          { key: 'name', label: 'Item Name', widthRatio: 2.0, bold: true },
          { key: 'sku', label: 'SKU / Code', widthRatio: 0.9 },
          { key: 'cat', label: 'Category', widthRatio: 0.85 },
          { key: 'qty', label: 'Current Qty', align: 'right', widthRatio: 0.7, bold: true },
          { key: 'trfIn', label: 'Trf In', align: 'right', widthRatio: 0.6 },
          { key: 'trfOut', label: 'Trf Out', align: 'right', widthRatio: 0.6 },
          { key: 'sold', label: 'Sold', align: 'right', widthRatio: 0.6 },
          ...(canViewProfitAndCost
            ? [
                { key: 'ucost', label: 'Unit Cost', align: 'right' as const, widthRatio: 0.8 },
                { key: 'tcost', label: 'Cost Value', align: 'right' as const, widthRatio: 0.9, bold: true },
              ]
            : []),
          { key: 'tretail', label: 'Retail Value', align: 'right', widthRatio: 0.9 },
        ],
        rows: location.items.map((it) => ({
          name: it.productName,
          sku: it.sku,
          cat: it.category,
          qty: `${it.currentQty} ${it.unit}`,
          trfIn: String(it.transfersInQty),
          trfOut: String(it.transfersOutQty),
          sold: String(it.salesOutQty),
          ucost: it.unitCost.toFixed(3),
          tcost: it.stockCostValue.toFixed(3),
          tretail: it.stockRetailValue.toFixed(3),
        })),
        emptyMessage: 'No stock or activity recorded for this location in the selected period.',
      },
      {
        title: `Location Transaction History (${location.transactions.length} Entries)`,
        columns: [
          { key: 'date', label: 'Date / Time', widthRatio: 1.1 },
          { key: 'ref', label: 'Ref / No.', widthRatio: 1.0, bold: true },
          { key: 'type', label: 'Type', widthRatio: 0.9 },
          { key: 'item', label: 'Item Name', widthRatio: 1.7 },
          { key: 'route', label: 'Route / Party', widthRatio: 1.5 },
          { key: 'qty', label: 'Qty Change', align: 'right', widthRatio: 0.75, bold: true },
          { key: 'val', label: 'Value (BHD)', align: 'right', widthRatio: 0.85 },
          { key: 'by', label: 'By', widthRatio: 0.8 },
        ],
        rows: location.transactions.map((tx) => ({
          date: tx.date.slice(0, 16),
          ref: tx.referenceNumber,
          type: tx.kindLabel,
          item: tx.productName,
          route: tx.counterpartyOrRoute,
          qty: tx.qtyDelta >= 0 ? `+${tx.absQty}` : `-${tx.absQty}`,
          val: tx.totalValue.toFixed(3),
          by: tx.performedBy,
          _highlight: tx.qtyDelta >= 0 ? 'emerald' : 'amber',
        })),
        emptyMessage: 'No transactions recorded in the selected date range.',
      },
    ],
  });
}

export function exportIndividualGodownExcel(params: {
  location: GodownLocationReport;
  dataset: GodownReportsDataset;
  canViewProfitAndCost: boolean;
  shopName: string;
}): void {
  const { location, dataset, canViewProfitAndCost, shopName } = params;

  exportReportToExcel({
    fileName: `Godown_Report_${safeFileSlug(location.locationName)}_${new Date().toISOString().slice(0, 10)}.xlsx`,
    reportTitle: `GODOWN REPORT — ${location.locationName.toUpperCase()}`,
    shopName,
    shopAddress: location.address,
    shopPhone: location.contactDetails,
    periodLabel: dataset.periodLabel,
    summaryRows: [
      { label: 'Location Name', value: location.locationName },
      { label: 'Location Type', value: location.isMainShowroom ? 'Main Showroom' : 'Godown / Warehouse' },
      { label: 'Status', value: location.status.toUpperCase() },
      { label: 'SKUs in Stock', value: location.skuCount },
      { label: 'Total Units on Hand', value: location.totalUnitsOnHand },
      ...(canViewProfitAndCost
        ? [{ label: 'Total Stock Cost Valuation (BHD)', value: location.totalCostValue }]
        : []),
      { label: 'Total Retail Valuation (BHD)', value: location.totalRetailValue },
      { label: 'Transfers In Qty', value: location.transfersInQty },
      { label: 'Transfers Out Qty', value: location.transfersOutQty },
      { label: 'Purchases Received Qty', value: location.purchasesInQty },
      { label: 'Sales Sold Qty', value: location.salesOutQty },
      { label: 'Sales Revenue (BHD)', value: location.salesRevenue },
    ],
    sheets: [
      {
        sheetName: 'Item Stock Valuation',
        title: `${location.locationName} — Item-Wise Stock & Valuation`,
        headers: canViewProfitAndCost
          ? [
              'Product Name',
              'SKU / Code',
              'Category',
              'Unit',
              'Current Stock',
              'Total Catalog Stock',
              'Unit Cost (BHD)',
              'Total Cost Value (BHD)',
              'Selling Price (BHD)',
              'Retail Value (BHD)',
              'Transfers In',
              'Transfers Out',
              'Purchases In',
              'Sold Qty',
              'Sales Revenue (BHD)',
            ]
          : [
              'Product Name',
              'SKU / Code',
              'Category',
              'Unit',
              'Current Stock',
              'Total Catalog Stock',
              'Selling Price (BHD)',
              'Retail Value (BHD)',
              'Transfers In',
              'Transfers Out',
              'Purchases In',
              'Sold Qty',
              'Sales Revenue (BHD)',
            ],
        rows: location.items.map((it) =>
          canViewProfitAndCost
            ? [
                it.productName,
                it.sku,
                it.category,
                it.unit,
                it.currentQty,
                it.totalCatalogQty,
                it.unitCost,
                it.stockCostValue,
                it.sellingPrice,
                it.stockRetailValue,
                it.transfersInQty,
                it.transfersOutQty,
                it.purchasesInQty,
                it.salesOutQty,
                it.salesRevenue,
              ]
            : [
                it.productName,
                it.sku,
                it.category,
                it.unit,
                it.currentQty,
                it.totalCatalogQty,
                it.sellingPrice,
                it.stockRetailValue,
                it.transfersInQty,
                it.transfersOutQty,
                it.purchasesInQty,
                it.salesOutQty,
                it.salesRevenue,
              ]
        ),
      },
      {
        sheetName: 'Transaction History',
        title: `${location.locationName} — Complete Transaction History`,
        headers: [
          'Date',
          'Reference Number',
          'Transaction Type',
          'Item Name',
          'SKU',
          'Route / Counterparty',
          'Qty Change',
          'Unit',
          'Value (BHD)',
          'Performed By',
          'Remarks',
        ],
        rows: location.transactions.map((tx) => [
          tx.date,
          tx.referenceNumber,
          tx.kindLabel,
          tx.productName,
          tx.sku,
          tx.counterpartyOrRoute,
          tx.qtyDelta,
          tx.unit,
          tx.totalValue,
          tx.performedBy,
          tx.remarks,
        ]),
      },
    ],
  });
}

export async function exportAllGodownsPdf(params: {
  dataset: GodownReportsDataset;
  canViewProfitAndCost: boolean;
  settings: Partial<StoreSettings>;
  shopName: string;
}): Promise<void> {
  const { dataset, canViewProfitAndCost, settings, shopName } = params;
  const { summary, locations, allTransactions } = dataset;

  const allStockRows = locations.flatMap((loc) =>
    loc.items.map((it) => ({
      locName: loc.locationName,
      name: it.productName,
      sku: it.sku,
      qty: `${it.currentQty} ${it.unit}`,
      ucost: it.unitCost.toFixed(3),
      tcost: it.stockCostValue.toFixed(3),
      tretail: it.stockRetailValue.toFixed(3),
    }))
  );

  await downloadReportPdf({
    fileName: `All_Godowns_Combined_Report_${new Date().toISOString().slice(0, 10)}.pdf`,
    title: 'COMBINED ALL GODOWNS & WAREHOUSE STOCK REPORT',
    subtitle: `${summary.totalLocations} Stock Location(s) • ${summary.totalUnitsOnHand} Total Units`,
    periodLabel: dataset.periodLabel,
    settings,
    shopName,
    orientation: 'landscape',
    summaryCards: [
      { label: 'Total Locations', value: String(summary.totalLocations), tone: 'blue' },
      { label: 'Total Units on Hand', value: String(summary.totalUnitsOnHand), tone: 'emerald' },
      ...(canViewProfitAndCost
        ? [{ label: 'Total Cost Valuation', value: formatMoney(summary.totalCostValue), tone: 'slate' as const }]
        : []),
      { label: 'Total Retail Valuation', value: formatMoney(summary.totalRetailValue), tone: 'indigo' },
      { label: 'Stock Transfers', value: `${summary.totalTransfersCompleted} (${summary.totalTransferUnits} units)`, tone: 'amber' },
      { label: 'Sales Dispatched', value: `${summary.totalSalesOutQty} pcs (${formatMoney(summary.totalSalesRevenue)})`, tone: 'blue' },
    ],
    sections: [
      {
        title: 'Godown-Wise Stock & Movement Summary',
        columns: [
          { key: 'loc', label: 'Location / Godown', widthRatio: 1.6, bold: true },
          { key: 'status', label: 'Status', widthRatio: 0.7 },
          { key: 'skus', label: 'SKUs', align: 'right', widthRatio: 0.6 },
          { key: 'units', label: 'Units On Hand', align: 'right', widthRatio: 0.85, bold: true },
          ...(canViewProfitAndCost
            ? [{ key: 'costVal', label: 'Cost Value', align: 'right' as const, widthRatio: 0.95 }]
            : []),
          { key: 'retVal', label: 'Retail Value', align: 'right', widthRatio: 0.95 },
          { key: 'trfIn', label: 'Trf In', align: 'right', widthRatio: 0.65 },
          { key: 'trfOut', label: 'Trf Out', align: 'right', widthRatio: 0.65 },
          { key: 'purIn', label: 'Pur In', align: 'right', widthRatio: 0.65 },
          { key: 'soldQty', label: 'Sold', align: 'right', widthRatio: 0.65 },
          { key: 'soldRev', label: 'Sales Rev', align: 'right', widthRatio: 0.95, bold: true },
        ],
        rows: locations.map((l) => ({
          loc: l.locationName,
          status: l.status.toUpperCase(),
          skus: String(l.skuCount),
          units: String(l.totalUnitsOnHand),
          costVal: l.totalCostValue.toFixed(3),
          retVal: l.totalRetailValue.toFixed(3),
          trfIn: String(l.transfersInQty),
          trfOut: String(l.transfersOutQty),
          purIn: String(l.purchasesInQty),
          soldQty: String(l.salesOutQty),
          soldRev: l.salesRevenue.toFixed(3),
        })),
      },
      {
        title: `Item-Wise Stock Across All Godowns (${allStockRows.length} Lines)`,
        columns: [
          { key: 'locName', label: 'Godown / Location', widthRatio: 1.4, bold: true },
          { key: 'name', label: 'Item Name', widthRatio: 2.0 },
          { key: 'sku', label: 'SKU', widthRatio: 0.9 },
          { key: 'qty', label: 'Stock Qty', align: 'right', widthRatio: 0.75, bold: true },
          ...(canViewProfitAndCost
            ? [
                { key: 'ucost', label: 'Unit Cost', align: 'right' as const, widthRatio: 0.8 },
                { key: 'tcost', label: 'Cost Value', align: 'right' as const, widthRatio: 0.9 },
              ]
            : []),
          { key: 'tretail', label: 'Retail Value', align: 'right', widthRatio: 0.9 },
        ],
        rows: allStockRows,
        emptyMessage: 'No inventory lines found across godowns.',
      },
      {
        title: `Combined Transaction History (${allTransactions.length} Entries)`,
        columns: [
          { key: 'date', label: 'Date / Time', widthRatio: 1.05 },
          { key: 'loc', label: 'Location', widthRatio: 1.15, bold: true },
          { key: 'ref', label: 'Ref No.', widthRatio: 0.95 },
          { key: 'type', label: 'Type', widthRatio: 0.85 },
          { key: 'item', label: 'Item Name', widthRatio: 1.6 },
          { key: 'route', label: 'Route / Party', widthRatio: 1.4 },
          { key: 'qty', label: 'Qty Change', align: 'right', widthRatio: 0.7, bold: true },
          { key: 'val', label: 'Value (BHD)', align: 'right', widthRatio: 0.85 },
        ],
        rows: allTransactions.map((tx) => ({
          date: tx.date.slice(0, 16),
          loc: tx.locationName,
          ref: tx.referenceNumber,
          type: tx.kindLabel,
          item: tx.productName,
          route: tx.counterpartyOrRoute,
          qty: tx.qtyDelta >= 0 ? `+${tx.absQty}` : `-${tx.absQty}`,
          val: tx.totalValue.toFixed(3),
        })),
        emptyMessage: 'No warehouse transactions recorded in the selected date range.',
      },
    ],
  });
}

export function exportAllGodownsExcel(params: {
  dataset: GodownReportsDataset;
  canViewProfitAndCost: boolean;
  shopName: string;
}): void {
  const { dataset, canViewProfitAndCost, shopName } = params;
  const { summary, locations, allTransactions } = dataset;

  exportReportToExcel({
    fileName: `All_Godowns_Combined_Report_${new Date().toISOString().slice(0, 10)}.xlsx`,
    reportTitle: 'COMBINED ALL GODOWNS & WAREHOUSE STOCK REPORT',
    shopName,
    periodLabel: dataset.periodLabel,
    summaryRows: [
      { label: 'Total Stock Locations', value: summary.totalLocations },
      { label: 'Active Godowns (Excluding Main Showroom)', value: summary.activeGodownsCount },
      { label: 'Total Units on Hand', value: summary.totalUnitsOnHand },
      ...(canViewProfitAndCost
        ? [{ label: 'Total Stock Cost Valuation (BHD)', value: summary.totalCostValue }]
        : []),
      { label: 'Total Stock Retail Valuation (BHD)', value: summary.totalRetailValue },
      { label: 'Completed Stock Transfers', value: summary.totalTransfersCompleted },
      { label: 'Total Units Transferred', value: summary.totalTransferUnits },
      { label: 'Total Units Purchased Into Locations', value: summary.totalPurchasesInQty },
      { label: 'Total Units Sold Across Locations', value: summary.totalSalesOutQty },
      { label: 'Total Sales Revenue (BHD)', value: summary.totalSalesRevenue },
    ],
    sheets: [
      {
        sheetName: 'Godown Summary',
        title: 'Godown-Wise Stock, Transfers & Sales Summary',
        headers: canViewProfitAndCost
          ? [
              'Location Name',
              'Type',
              'Status',
              'SKUs on Hand',
              'Units on Hand',
              'Stock Cost Value (BHD)',
              'Stock Retail Value (BHD)',
              'Transfers In Qty',
              'Transfers Out Qty',
              'Purchases In Qty',
              'Sales Qty',
              'Sales Revenue (BHD)',
            ]
          : [
              'Location Name',
              'Type',
              'Status',
              'SKUs on Hand',
              'Units on Hand',
              'Stock Retail Value (BHD)',
              'Transfers In Qty',
              'Transfers Out Qty',
              'Purchases In Qty',
              'Sales Qty',
              'Sales Revenue (BHD)',
            ],
        rows: locations.map((l) =>
          canViewProfitAndCost
            ? [
                l.locationName,
                l.isMainShowroom ? 'Main Showroom' : 'Godown',
                l.status.toUpperCase(),
                l.skuCount,
                l.totalUnitsOnHand,
                l.totalCostValue,
                l.totalRetailValue,
                l.transfersInQty,
                l.transfersOutQty,
                l.purchasesInQty,
                l.salesOutQty,
                l.salesRevenue,
              ]
            : [
                l.locationName,
                l.isMainShowroom ? 'Main Showroom' : 'Godown',
                l.status.toUpperCase(),
                l.skuCount,
                l.totalUnitsOnHand,
                l.totalRetailValue,
                l.transfersInQty,
                l.transfersOutQty,
                l.purchasesInQty,
                l.salesOutQty,
                l.salesRevenue,
              ]
        ),
      },
      {
        sheetName: 'All Item Stock Balances',
        title: 'Item-Wise Stock Quantities & Valuation Across All Godowns',
        headers: canViewProfitAndCost
          ? [
              'Location Name',
              'Product Name',
              'SKU',
              'Category',
              'Unit',
              'Location Stock Qty',
              'Catalog Total Stock',
              'Unit Cost (BHD)',
              'Cost Valuation (BHD)',
              'Selling Price (BHD)',
              'Retail Valuation (BHD)',
              'Transfers In',
              'Transfers Out',
              'Sold Qty',
              'Sales Revenue (BHD)',
            ]
          : [
              'Location Name',
              'Product Name',
              'SKU',
              'Category',
              'Unit',
              'Location Stock Qty',
              'Catalog Total Stock',
              'Selling Price (BHD)',
              'Retail Valuation (BHD)',
              'Transfers In',
              'Transfers Out',
              'Sold Qty',
              'Sales Revenue (BHD)',
            ],
        rows: locations.flatMap((loc) =>
          loc.items.map((it) =>
            canViewProfitAndCost
              ? [
                  loc.locationName,
                  it.productName,
                  it.sku,
                  it.category,
                  it.unit,
                  it.currentQty,
                  it.totalCatalogQty,
                  it.unitCost,
                  it.stockCostValue,
                  it.sellingPrice,
                  it.stockRetailValue,
                  it.transfersInQty,
                  it.transfersOutQty,
                  it.salesOutQty,
                  it.salesRevenue,
                ]
              : [
                  loc.locationName,
                  it.productName,
                  it.sku,
                  it.category,
                  it.unit,
                  it.currentQty,
                  it.totalCatalogQty,
                  it.sellingPrice,
                  it.stockRetailValue,
                  it.transfersInQty,
                  it.transfersOutQty,
                  it.salesOutQty,
                  it.salesRevenue,
                ]
          )
        ),
      },
      {
        sheetName: 'Combined Transactions',
        title: 'All Godown Transfers, Sales, Purchases & Adjustments',
        headers: [
          'Date',
          'Location',
          'Reference Number',
          'Type',
          'Item Name',
          'SKU',
          'Route / Counterparty',
          'Qty Change',
          'Unit',
          'Value (BHD)',
          'Performed By',
          'Remarks',
        ],
        rows: allTransactions.map((tx) => [
          tx.date,
          tx.locationName,
          tx.referenceNumber,
          tx.kindLabel,
          tx.productName,
          tx.sku,
          tx.counterpartyOrRoute,
          tx.qtyDelta,
          tx.unit,
          tx.totalValue,
          tx.performedBy,
          tx.remarks,
        ]),
      },
    ],
  });
}
