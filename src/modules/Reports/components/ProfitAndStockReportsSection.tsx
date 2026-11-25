import React, { useState } from 'react';
import {
  TrendingUp,
  ArrowLeftRight,
  Layers,
  Tag,
  Receipt,
  Download,
  FileSpreadsheet,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Calendar,
  ShieldAlert,
  X,
} from 'lucide-react';
import { StoreSettings } from '../../../types';
import {
  DiscountReportResult,
  InventoryValuationReportResult,
  ItemWiseProfitReportResult,
  ItemWiseProfitRow,
  StockMovementReportResult,
  TaxAndExpenseSummaryResult,
} from '../../../utils/financialReportsEngine';
import {
  downloadReportPdf,
  exportReportToExcel,
} from '../../../utils/universalReportExporter';
import { EmployeeProfitReportsTab } from '../../Salesmen/components/EmployeeProfitReportsTab';

interface ProfitAndStockReportsSectionProps {
  mode:
    | 'item_profit'
    | 'staff_profit'
    | 'stock_movement'
    | 'inventory_valuation'
    | 'discounts'
    | 'tax_expense';
  canViewProfitAndCost: boolean;
  itemProfitResult?: ItemWiseProfitReportResult;
  stockMovementResult?: StockMovementReportResult;
  valuationResult?: InventoryValuationReportResult;
  valuationAsOfDate?: string;
  onChangeValuationAsOfDate?: (d: string) => void;
  discountResult?: DiscountReportResult;
  taxExpenseResult?: TaxAndExpenseSummaryResult;
  settings: Partial<StoreSettings>;
  shopName: string;
  periodLabel: string;
  formatBHD: (v?: number) => string;
}

export const ProfitAndStockReportsSection: React.FC<ProfitAndStockReportsSectionProps> = ({
  mode,
  canViewProfitAndCost,
  itemProfitResult,
  stockMovementResult,
  valuationResult,
  valuationAsOfDate = new Date().toISOString().slice(0, 10),
  onChangeValuationAsOfDate,
  discountResult,
  taxExpenseResult,
  settings,
  shopName,
  periodLabel,
  formatBHD,
}) => {
  const [selectedProfitItem, setSelectedProfitItem] = useState<ItemWiseProfitRow | null>(null);
  const [stockTab, setStockTab] = useState<'summary' | 'movements'>('summary');
  const [expandedLayerProduct, setExpandedLayerProduct] = useState<Record<string, boolean>>({});
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const exportItemProfitPdf = async () => {
    if (!itemProfitResult || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Item_Wise_Profit_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
        title: 'ITEM-WISE PROFIT & MARGIN REPORT (FIFO COGS)',
        subtitle: 'Quantities Sold, Returned, Net Sales, FIFO Cost of Goods Sold, Gross Profit & Margin %',
        periodLabel: itemProfitResult.periodLabel,
        settings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Net Units Sold', value: `${itemProfitResult.totals.netQtySold} pcs`, tone: 'slate' },
          { label: 'Net Sales Value', value: formatBHD(itemProfitResult.totals.netSalesAmount), tone: 'blue' },
          { label: 'FIFO COGS', value: formatBHD(itemProfitResult.totals.totalFifoCogs), tone: 'rose' },
          { label: 'Gross Profit', value: formatBHD(itemProfitResult.totals.totalGrossProfit), sublabel: `Margin: ${itemProfitResult.totals.overallMarginPct}%`, tone: 'emerald' },
        ],
        sections: [
          {
            title: `Product Profitability (${itemProfitResult.items.length} Products)`,
            columns: [
              { key: 'name', label: 'Product Name', widthRatio: 2.0, bold: true },
              { key: 'cat', label: 'Category', widthRatio: 0.9 },
              { key: 'sold', label: 'Sold', align: 'right', widthRatio: 0.55 },
              { key: 'ret', label: 'Ret.', align: 'right', widthRatio: 0.55 },
              { key: 'netQty', label: 'Net Qty', align: 'right', widthRatio: 0.65 },
              { key: 'sales', label: 'Net Sales', align: 'right', widthRatio: 0.95 },
              { key: 'cogs', label: 'FIFO Cost', align: 'right', widthRatio: 0.95 },
              { key: 'profit', label: 'Gross Profit', align: 'right', widthRatio: 1.0, bold: true },
              { key: 'margin', label: 'Margin %', align: 'right', widthRatio: 0.7 },
            ],
            rows: itemProfitResult.items.map((r) => ({
              name: r.productName,
              cat: r.category,
              sold: r.qtySold,
              ret: r.returnedQty,
              netQty: r.netQtySold,
              sales: r.netSalesAmount.toFixed(3),
              cogs: r.fifoCogs.toFixed(3),
              profit: r.grossProfit.toFixed(3),
              margin: `${r.marginPct.toFixed(1)}%`,
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportItemProfitExcel = () => {
    if (!itemProfitResult) return;
    exportReportToExcel({
      fileName: `Item_Wise_Profit_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`,
      reportTitle: 'ITEM-WISE PROFIT & MARGIN REPORT',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: itemProfitResult.periodLabel,
      summaryRows: [
        { label: 'Distinct Products', value: itemProfitResult.totals.totalProducts },
        { label: 'Net Units Sold', value: itemProfitResult.totals.netQtySold },
        { label: 'Net Sales Value (BHD)', value: itemProfitResult.totals.netSalesAmount },
        { label: 'Total FIFO COGS (BHD)', value: itemProfitResult.totals.totalFifoCogs },
        { label: 'Total Gross Profit (BHD)', value: itemProfitResult.totals.totalGrossProfit },
        { label: 'Overall Margin %', value: `${itemProfitResult.totals.overallMarginPct}%` },
      ],
      sheets: [
        {
          sheetName: 'Item Profitability',
          title: 'Product Profit & FIFO Cost Summary',
          headers: ['Product', 'SKU', 'Category', 'Qty Sold', 'Returned Qty', 'Net Qty', 'Net Sales (BHD)', 'FIFO COGS (BHD)', 'Gross Profit (BHD)', 'Margin %'],
          rows: itemProfitResult.items.map((r) => [
            r.productName,
            r.sku,
            r.category,
            r.qtySold,
            r.returnedQty,
            r.netQtySold,
            r.netSalesAmount,
            r.fifoCogs,
            r.grossProfit,
            `${r.marginPct.toFixed(1)}%`,
          ]),
        },
      ],
    });
  };

  const exportStockMovementPdf = async () => {
    if (!stockMovementResult || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Stock_Movement_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
        title: 'STOCK MOVEMENT & INVENTORY LEDGER REPORT',
        subtitle: 'Opening Stock -> Purchases In, Sales Out, Returns & Adjustments -> Closing Stock',
        periodLabel: stockMovementResult.periodLabel,
        settings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Opening Units', value: `${stockMovementResult.totals.openingStock}`, tone: 'slate' },
          { label: 'Purchases In', value: `+${stockMovementResult.totals.purchasesIn}`, tone: 'emerald' },
          { label: 'Sales Out', value: `-${stockMovementResult.totals.salesOut}`, tone: 'blue' },
          { label: 'Closing Units', value: `${stockMovementResult.totals.closingStock}`, tone: 'indigo' },
        ],
        sections: [
          {
            title: `Product Stock Movement Summary (${stockMovementResult.productRows.length} SKUs)`,
            columns: [
              { key: 'name', label: 'Product', widthRatio: 2.0, bold: true },
              { key: 'open', label: 'Opening', align: 'right', widthRatio: 0.7 },
              { key: 'pin', label: 'Purch In', align: 'right', widthRatio: 0.75 },
              { key: 'sout', label: 'Sales Out', align: 'right', widthRatio: 0.75 },
              { key: 'pret', label: 'Purch Ret', align: 'right', widthRatio: 0.75 },
              { key: 'sret', label: 'Sales Ret', align: 'right', widthRatio: 0.75 },
              { key: 'adj', label: 'Net Adj', align: 'right', widthRatio: 0.75 },
              { key: 'close', label: 'Closing', align: 'right', widthRatio: 0.8, bold: true },
            ],
            rows: stockMovementResult.productRows.map((r) => ({
              name: r.productName,
              open: r.openingStock,
              pin: r.purchasesIn,
              sout: r.salesOut,
              pret: r.purchaseReturns,
              sret: r.salesReturns,
              adj: r.positiveAdjustments - r.negativeAdjustments,
              close: r.closingStock,
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportStockMovementExcel = () => {
    if (!stockMovementResult) return;
    exportReportToExcel({
      fileName: `Stock_Movement_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`,
      reportTitle: 'STOCK MOVEMENT REPORT',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: stockMovementResult.periodLabel,
      summaryRows: [
        { label: 'Opening Stock Units', value: stockMovementResult.totals.openingStock },
        { label: 'Purchases In Units', value: stockMovementResult.totals.purchasesIn },
        { label: 'Sales Out Units', value: stockMovementResult.totals.salesOut },
        { label: 'Purchase Returns Units', value: stockMovementResult.totals.purchaseReturns },
        { label: 'Sales Returns Units', value: stockMovementResult.totals.salesReturns },
        { label: 'Closing Stock Units', value: stockMovementResult.totals.closingStock },
        { label: 'Consignment Units Received (Separate)', value: stockMovementResult.totals.consignmentUnitsReceived },
      ],
      sheets: [
        {
          sheetName: 'Stock Summary',
          title: 'Product-by-Product Stock Movement',
          headers: ['Product', 'SKU', 'Category', 'Opening', 'Purchases In', 'Sales Out', 'Purchase Returns', 'Sales Returns', '+ Adjustments', '- Adjustments', 'Closing Stock'],
          rows: stockMovementResult.productRows.map((r) => [
            r.productName,
            r.sku,
            r.category,
            r.openingStock,
            r.purchasesIn,
            r.salesOut,
            r.purchaseReturns,
            r.salesReturns,
            r.positiveAdjustments,
            r.negativeAdjustments,
            r.closingStock,
          ]),
        },
        {
          sheetName: 'Movement Log',
          title: 'Chronological Stock Ledger',
          headers: ['Date', 'Product', 'Type', 'Qty Change', 'Reference', 'Notes'],
          rows: stockMovementResult.movements.map((m) => [
            (m.createdAt || '').slice(0, 10),
            m.productName,
            m.movementType,
            m.quantity,
            m.referenceNumber || m.referenceId || '',
            m.notes || '',
          ]),
        },
      ],
    });
  };

  const exportValuationPdf = async () => {
    if (!valuationResult || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Inventory_Valuation_${valuationResult.asOfDate}.pdf`,
        title: 'INVENTORY VALUATION REPORT (FIFO LAYERS)',
        subtitle: `As of ${valuationResult.asOfDate} • Shop-Owned FIFO Stock Separated from Consignment Stock`,
        periodLabel: `As of ${valuationResult.asOfDate}`,
        settings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Shop-Owned Units', value: `${valuationResult.totals.shopOwnedUnits} pcs`, tone: 'slate' },
          { label: 'Shop-Owned FIFO Cost', value: canViewProfitAndCost ? formatBHD(valuationResult.totals.shopOwnedCostValue) : 'Restricted', tone: 'blue' },
          { label: 'Shop-Owned Retail Value', value: formatBHD(valuationResult.totals.shopOwnedRetailValue), tone: 'emerald' },
          { label: 'Consignment Units (Sep.)', value: `${valuationResult.totals.consignmentUnits} pcs`, tone: 'amber' },
        ],
        sections: [
          {
            title: `1. Shop-Owned Inventory Valuation (${valuationResult.shopOwnedItems.length} SKUs)`,
            columns: [
              { key: 'name', label: 'Product', widthRatio: 2.2, bold: true },
              { key: 'qty', label: 'Qty', align: 'right', widthRatio: 0.6 },
              ...(canViewProfitAndCost
                ? [
                    { key: 'wac', label: 'Avg Cost', align: 'right' as const, widthRatio: 0.9 },
                    { key: 'fifo', label: 'FIFO Cost Val', align: 'right' as const, widthRatio: 1.0, bold: true },
                  ]
                : []),
              { key: 'retail', label: 'Retail Val', align: 'right', widthRatio: 1.0 },
            ],
            rows: valuationResult.shopOwnedItems.map((it) => ({
              name: it.productName,
              qty: it.qtyOnHandAsOfDate,
              wac: it.weightedAvgCost.toFixed(3),
              fifo: it.fifoCostValue.toFixed(3),
              retail: it.retailValue.toFixed(3),
            })),
          },
          ...(valuationResult.consignmentItems.length > 0
            ? [
                {
                  title: `2. Separated Supplier Consignment Stock (${valuationResult.consignmentItems.length} Batches)`,
                  columns: [
                    { key: 'name', label: 'Consignment Product', widthRatio: 2.0, bold: true },
                    { key: 'supp', label: 'Supplier', widthRatio: 1.3 },
                    { key: 'qty', label: 'Qty', align: 'right' as const, widthRatio: 0.6 },
                    { key: 'retail', label: 'Retail Val', align: 'right' as const, widthRatio: 1.0 },
                  ],
                  rows: valuationResult.consignmentItems.map((c) => ({
                    name: c.productName,
                    supp: c.supplierName,
                    qty: c.remainingQtyAsOfDate,
                    retail: c.retailValue.toFixed(3),
                  })),
                },
              ]
            : []),
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportValuationExcel = () => {
    if (!valuationResult) return;
    exportReportToExcel({
      fileName: `Inventory_Valuation_${valuationResult.asOfDate}.xlsx`,
      reportTitle: 'INVENTORY VALUATION REPORT (FIFO)',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: `As of ${valuationResult.asOfDate}`,
      summaryRows: [
        { label: 'Shop-Owned Units', value: valuationResult.totals.shopOwnedUnits },
        ...(canViewProfitAndCost ? [{ label: 'Shop-Owned FIFO Cost Value (BHD)', value: valuationResult.totals.shopOwnedCostValue }] : []),
        { label: 'Shop-Owned Retail Value (BHD)', value: valuationResult.totals.shopOwnedRetailValue },
        { label: 'Consignment Units (Separated)', value: valuationResult.totals.consignmentUnits },
      ],
      sheets: [
        {
          sheetName: 'Shop-Owned Valuation',
          title: `Shop-Owned FIFO Valuation as of ${valuationResult.asOfDate}`,
          headers: canViewProfitAndCost
            ? ['Product', 'SKU', 'Category', 'Qty As Of Date', 'Weighted Avg Cost', 'FIFO Cost Value (BHD)', 'Selling Price', 'Retail Value (BHD)', 'Unrealized Profit']
            : ['Product', 'SKU', 'Category', 'Qty As Of Date', 'Selling Price', 'Retail Value (BHD)'],
          rows: valuationResult.shopOwnedItems.map((r) =>
            canViewProfitAndCost
              ? [r.productName, r.sku, r.category, r.qtyOnHandAsOfDate, r.weightedAvgCost, r.fifoCostValue, r.sellingPrice, r.retailValue, r.potentialProfit]
              : [r.productName, r.sku, r.category, r.qtyOnHandAsOfDate, r.sellingPrice, r.retailValue]
          ),
        },
        {
          sheetName: 'Consignment Stock',
          title: 'Separated Consignment Stock Valuation',
          headers: ['Supplier', 'Product', 'Received Date', 'Remaining Qty', 'Unit Cost Excl. VAT', 'Total Supplier Value', 'Retail Value'],
          rows: valuationResult.consignmentItems.map((c) => [
            c.supplierName,
            c.productName,
            c.receivedDate,
            c.remainingQtyAsOfDate,
            c.unitCostExclVat,
            c.totalCostValue,
            c.retailValue,
          ]),
        },
      ],
    });
  };

  const exportDiscountPdf = async () => {
    if (!discountResult || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Discount_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
        title: 'SALES DISCOUNTS & PROMOTION AUDIT REPORT',
        subtitle: 'Invoice Discounts vs Item Discounts, Staff Breakdown & Previous Period Comparison',
        periodLabel: discountResult.periodLabel,
        settings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Discounted Invoices', value: `${discountResult.totals.discountedInvoicesCount}`, tone: 'slate' },
          { label: 'Total Discounts Given', value: formatBHD(discountResult.totals.totalDiscountGiven), tone: 'rose' },
          { label: 'Invoice vs Item Disc', value: `${formatBHD(discountResult.totals.invoiceDiscountTotal)} / ${formatBHD(discountResult.totals.itemDiscountTotal)}`, tone: 'amber' },
          { label: 'Prev Period Variance', value: formatBHD(discountResult.totals.discountVarianceAmount), sublabel: `${discountResult.totals.discountVariancePct}% vs prior`, tone: 'blue' },
        ],
        sections: [
          {
            title: `Discounted Invoices Ledger (${discountResult.rows.length})`,
            columns: [
              { key: 'date', label: 'Date', widthRatio: 0.9 },
              { key: 'inv', label: 'Invoice No.', widthRatio: 1.1, bold: true },
              { key: 'cust', label: 'Customer', widthRatio: 1.4 },
              { key: 'emp', label: 'Staff / Agent', widthRatio: 1.2 },
              { key: 'invDisc', label: 'Invoice Disc', align: 'right', widthRatio: 0.9 },
              { key: 'itemDisc', label: 'Item Disc', align: 'right', widthRatio: 0.9 },
              { key: 'totalDisc', label: 'Total Disc', align: 'right', widthRatio: 0.95, bold: true },
            ],
            rows: discountResult.rows.map((r) => ({
              date: r.date,
              inv: r.invoiceNumber,
              cust: r.customerName,
              emp: r.employeeName,
              invDisc: r.invoiceDiscountAmount.toFixed(3),
              itemDisc: r.itemDiscountTotal.toFixed(3),
              totalDisc: r.totalDiscount.toFixed(3),
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportDiscountExcel = () => {
    if (!discountResult) return;
    exportReportToExcel({
      fileName: `Discount_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`,
      reportTitle: 'SALES DISCOUNTS AUDIT REPORT',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: discountResult.periodLabel,
      summaryRows: [
        { label: 'Discounted Invoices Count', value: discountResult.totals.discountedInvoicesCount },
        { label: 'Total Discounts Given (BHD)', value: discountResult.totals.totalDiscountGiven },
        { label: 'Invoice-Level Discounts', value: discountResult.totals.invoiceDiscountTotal },
        { label: 'Item-Level Discounts', value: discountResult.totals.itemDiscountTotal },
        { label: 'Fixed Discounts Total', value: discountResult.totals.fixedDiscountTotal },
        { label: 'Percentage Discounts Total', value: discountResult.totals.percentDiscountTotal },
        { label: 'Previous Period Total', value: discountResult.totals.previousPeriodDiscountTotal },
      ],
      sheets: [
        {
          sheetName: 'Discounted Invoices',
          title: 'Invoice & Item Discounts Detail',
          headers: ['Date', 'Invoice No.', 'Customer', 'Employee', 'Gross Subtotal', 'Invoice Disc', 'Disc Type', 'Item Disc', 'Total Disc', 'Net Total'],
          rows: discountResult.rows.map((r) => [
            r.date,
            r.invoiceNumber,
            r.customerName,
            r.employeeName,
            r.grossSubtotal,
            r.invoiceDiscountAmount,
            r.invoiceDiscountType,
            r.itemDiscountTotal,
            r.totalDiscount,
            r.netTotal,
          ]),
        },
        {
          sheetName: 'Employee Summary',
          title: 'Employee-Wise Discounts Summary',
          headers: ['Employee', 'Discounted Invoices', 'Total Discount Given (BHD)', 'Total Sales Net (BHD)'],
          rows: discountResult.employeeSummaries.map((e) => [
            e.employeeName,
            e.discountedInvoices,
            e.totalDiscountGiven,
            e.totalSalesNet,
          ]),
        },
      ],
    });
  };

  const exportTaxExpensePdf = async () => {
    if (!taxExpenseResult || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Tax_Expense_Summary_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
        title: 'OPERATING EXPENSES & EXPENSE VAT SUMMARY',
        subtitle: 'Category Breakdown, Expense Recoverable VAT & Operating Net Profit',
        periodLabel: taxExpenseResult.periodLabel,
        settings,
        shopName,
        orientation: 'portrait',
        summaryCards: [
          { label: 'Gross Expenses', value: formatBHD(taxExpenseResult.totals.totalExpensesGross), tone: 'rose' },
          { label: 'Recoverable Expense VAT', value: formatBHD(taxExpenseResult.totals.recoverableVatOnExpenses), tone: 'blue' },
          { label: 'Period Gross Profit', value: formatBHD(taxExpenseResult.totals.periodGrossProfit), tone: 'emerald' },
          { label: 'Operating Net Profit', value: formatBHD(taxExpenseResult.totals.netProfitAfterExpenses), tone: 'indigo' },
        ],
        sections: [
          {
            title: '1. Expense Category Breakdown',
            columns: [
              { key: 'cat', label: 'Expense Category', widthRatio: 2.0, bold: true },
              { key: 'cnt', label: 'Count', align: 'right', widthRatio: 0.6 },
              { key: 'net', label: 'Net Excl. VAT', align: 'right', widthRatio: 1.0 },
              { key: 'vat', label: 'VAT Amt', align: 'right', widthRatio: 0.9 },
              { key: 'gross', label: 'Gross (BHD)', align: 'right', widthRatio: 1.0, bold: true },
            ],
            rows: taxExpenseResult.categories.map((c) => ({
              cat: c.category,
              cnt: c.count,
              net: c.netExclVat.toFixed(3),
              vat: c.vatAmount.toFixed(3),
              gross: c.grossAmount.toFixed(3),
            })),
          },
          {
            title: `2. Expense Ledger (${taxExpenseResult.expenses.length} Entries)`,
            columns: [
              { key: 'date', label: 'Date', widthRatio: 0.9 },
              { key: 'title', label: 'Description', widthRatio: 1.9, bold: true },
              { key: 'cat', label: 'Category', widthRatio: 1.0 },
              { key: 'vat', label: 'VAT', align: 'right', widthRatio: 0.8 },
              { key: 'amt', label: 'Gross (BHD)', align: 'right', widthRatio: 0.95, bold: true },
            ],
            rows: taxExpenseResult.expenses.map((e) => ({
              date: e.date,
              title: e.title,
              cat: e.category,
              vat: (e.vatAmount || 0).toFixed(3),
              amt: (e.amount || 0).toFixed(3),
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportTaxExpenseExcel = () => {
    if (!taxExpenseResult) return;
    exportReportToExcel({
      fileName: `Tax_Expense_Summary_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`,
      reportTitle: 'OPERATING EXPENSES & TAX SUMMARY',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: taxExpenseResult.periodLabel,
      summaryRows: [
        { label: 'Total Expenses Gross (BHD)', value: taxExpenseResult.totals.totalExpensesGross },
        { label: 'VAT on Expenses (BHD)', value: taxExpenseResult.totals.totalVatOnExpenses },
        { label: 'Recoverable VAT on Expenses (BHD)', value: taxExpenseResult.totals.recoverableVatOnExpenses },
        { label: 'Expenses Net Excl. VAT (BHD)', value: taxExpenseResult.totals.totalExpensesExclVat },
        { label: 'Period Gross Profit (BHD)', value: taxExpenseResult.totals.periodGrossProfit },
        { label: 'Operating Net Profit (BHD)', value: taxExpenseResult.totals.netProfitAfterExpenses },
      ],
      sheets: [
        {
          sheetName: 'Category Breakdown',
          title: 'Expenses & VAT by Category',
          headers: ['Category', 'Count', 'Net Excl. VAT (BHD)', 'VAT Amount (BHD)', 'Recoverable VAT (BHD)', 'Gross (BHD)'],
          rows: taxExpenseResult.categories.map((c) => [
            c.category,
            c.count,
            c.netExclVat,
            c.vatAmount,
            c.recoverableVatAmount,
            c.grossAmount,
          ]),
        },
        {
          sheetName: 'Expense Ledger',
          title: 'All Filtered Expense Vouchers',
          headers: ['Date', 'Voucher No.', 'Title', 'Category', 'Method', 'Supplier', 'TRN', 'VAT (BHD)', 'Recoverable', 'Amount (BHD)'],
          rows: taxExpenseResult.expenses.map((e) => [
            e.date,
            e.voucherNumber || e.referenceNo || '',
            e.title,
            e.category,
            e.paymentMethod || 'cash',
            e.supplierName || '',
            e.supplierTrn || '',
            e.vatAmount || 0,
            e.isRecoverableVat !== false ? 'Yes' : 'No',
            e.amount,
          ]),
        },
      ],
    });
  };

  if (mode === 'item_profit' && itemProfitResult) {
    if (!canViewProfitAndCost) {
      return (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-6 text-xs text-amber-900 flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
          <span>Cost &amp; Profit Margin columns are restricted for your role permissions.</span>
        </div>
      );
    }

    return (
      <div className="space-y-5 animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">Item-Wise Profit &amp; FIFO Margin Report</h3>
              <p className="text-xs text-slate-500">Click any product row to drill down into exact invoice sales and FIFO unit costs</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={exportItemProfitPdf} disabled={isExportingPdf} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
            </button>
            <button type="button" onClick={exportItemProfitExcel} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Net Qty Sold</div>
            <div className="text-xl font-black font-mono text-slate-900 mt-1">{itemProfitResult.totals.netQtySold} pcs</div>
            <div className="text-[11px] text-slate-500">Sold: {itemProfitResult.totals.totalQtySold} • Returned: {itemProfitResult.totals.totalReturnedQty}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Net Sales (Excl. VAT)</div>
            <div className="text-xl font-black font-mono text-blue-700 mt-1">{formatBHD(itemProfitResult.totals.netSalesAmount)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">FIFO COGS</div>
            <div className="text-xl font-black font-mono text-rose-700 mt-1">{formatBHD(itemProfitResult.totals.totalFifoCogs)}</div>
          </div>
          <div className="bg-emerald-50/60 p-4 rounded-2xl border border-emerald-200 shadow-xs">
            <div className="text-[11px] font-bold text-emerald-800 uppercase">Gross Profit ({itemProfitResult.totals.overallMarginPct}%)</div>
            <div className="text-xl font-black font-mono text-emerald-700 mt-1">{formatBHD(itemProfitResult.totals.totalGrossProfit)}</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <th className="py-2 px-3">Product</th>
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3 text-right">Sold</th>
                <th className="py-2 px-3 text-right">Returned</th>
                <th className="py-2 px-3 text-right">Net Qty</th>
                <th className="py-2 px-3 text-right">Net Sales</th>
                <th className="py-2 px-3 text-right">FIFO Cost</th>
                <th className="py-2 px-3 text-right">Gross Profit</th>
                <th className="py-2 px-3 text-right">Margin %</th>
                <th className="py-2 px-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {itemProfitResult.items.map((r) => (
                <tr key={r.productId} onClick={() => setSelectedProfitItem(r)} className="hover:bg-slate-50 cursor-pointer">
                  <td className="py-2.5 px-3 font-bold text-slate-900">
                    {r.productName}
                    <div className="text-[10px] font-mono text-slate-400">{r.sku}</div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{r.category}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{r.qtySold}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-rose-600">{r.returnedQty}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold">{r.netQtySold}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{formatBHD(r.netSalesAmount)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-600">{formatBHD(r.fifoCogs)}</td>
                  <td className={`py-2.5 px-3 text-right font-mono font-bold ${r.grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {formatBHD(r.grossProfit)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold">{r.marginPct.toFixed(1)}%</td>
                  <td className="py-2.5 px-3 text-right"><ChevronRight className="w-4 h-4 text-slate-400 inline" /></td>
                </tr>
              ))}
              {itemProfitResult.items.length === 0 && (
                <tr><td colSpan={10} className="py-6 text-center text-slate-400">No item sales in selected period.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {selectedProfitItem && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h4 className="text-base font-black text-slate-900">{selectedProfitItem.productName}</h4>
                  <p className="text-xs text-slate-500">Invoice Drill-Down ({selectedProfitItem.invoiceLines.length} lines)</p>
                </div>
                <button type="button" onClick={() => setSelectedProfitItem(null)} className="text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
              </div>
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-bold">
                      <th className="py-2 px-2">Date</th>
                      <th className="py-2 px-2">Invoice</th>
                      <th className="py-2 px-2">Customer</th>
                      <th className="py-2 px-2 text-right">Qty</th>
                      <th className="py-2 px-2 text-right">Net Sales</th>
                      <th className="py-2 px-2 text-right">FIFO Cost</th>
                      <th className="py-2 px-2 text-right">Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedProfitItem.invoiceLines.map((l, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-2 font-mono">{l.date}</td>
                        <td className="py-2 px-2 font-mono font-bold text-blue-700">{l.invoiceNumber}</td>
                        <td className="py-2 px-2">{l.customerName}</td>
                        <td className="py-2 px-2 text-right font-mono">{l.qty}</td>
                        <td className="py-2 px-2 text-right font-mono">{formatBHD(l.netSales)}</td>
                        <td className="py-2 px-2 text-right font-mono">{formatBHD(l.fifoCost)}</td>
                        <td className={`py-2 px-2 text-right font-mono font-bold ${l.isRefunded ? 'text-rose-600' : 'text-emerald-700'}`}>
                          {l.isRefunded ? 'REFUNDED' : formatBHD(l.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setSelectedProfitItem(null)} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer">Close</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'staff_profit') {
    return (
      <div className="space-y-4 animate-in fade-in duration-150">
        <EmployeeProfitReportsTab
          onOpenStaffProfile={() => {}}
          onOpenAgentHistory={() => {}}
          onNotify={() => {}}
        />
      </div>
    );
  }

  if (mode === 'stock_movement' && stockMovementResult) {
    return (
      <div className="space-y-5 animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">Stock Movement Report ({stockMovementResult.periodLabel})</h3>
              <p className="text-xs text-slate-500">Opening Stock -&gt; Purchases In, Sales Out, Returns &amp; Adjustments -&gt; Closing Stock</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={exportStockMovementPdf} disabled={isExportingPdf} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
            </button>
            <button type="button" onClick={exportStockMovementExcel} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'Opening Stock', val: `${stockMovementResult.totals.openingStock} pcs`, cls: 'text-slate-900' },
            { label: 'Purchases In', val: `+${stockMovementResult.totals.purchasesIn} pcs`, cls: 'text-emerald-700' },
            { label: 'Sales Out', val: `-${stockMovementResult.totals.salesOut} pcs`, cls: 'text-blue-700' },
            { label: 'Returns & Adj (Net)', val: `${stockMovementResult.totals.salesReturns - stockMovementResult.totals.purchaseReturns + stockMovementResult.totals.positiveAdjustments - stockMovementResult.totals.negativeAdjustments} pcs`, cls: 'text-amber-700' },
            { label: 'Closing Stock', val: `${stockMovementResult.totals.closingStock} pcs`, cls: 'text-indigo-700' },
          ].map((c) => (
            <div key={c.label} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-400 uppercase">{c.label}</div>
              <div className={`text-xl font-black font-mono mt-1 ${c.cls}`}>{c.val}</div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-black text-slate-900">Inventory Movement Breakdown</h4>
            <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
              <button type="button" onClick={() => setStockTab('summary')} className={`px-3 py-1 rounded-lg cursor-pointer ${stockTab === 'summary' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'}`}>
                Summary by SKU ({stockMovementResult.productRows.length})
              </button>
              <button type="button" onClick={() => setStockTab('movements')} className={`px-3 py-1 rounded-lg cursor-pointer ${stockTab === 'movements' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'}`}>
                Movement Ledger ({stockMovementResult.movements.length})
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            {stockTab === 'summary' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-2 px-3">Product</th>
                    <th className="py-2 px-3 text-right">Opening</th>
                    <th className="py-2 px-3 text-right">Purch In</th>
                    <th className="py-2 px-3 text-right">Sales Out</th>
                    <th className="py-2 px-3 text-right">Purch Ret</th>
                    <th className="py-2 px-3 text-right">Sales Ret</th>
                    <th className="py-2 px-3 text-right">Adj (+/-)</th>
                    <th className="py-2 px-3 text-right">Closing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stockMovementResult.productRows.map((r) => (
                    <tr key={r.productId} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-bold text-slate-900">{r.productName} <span className="text-[10px] font-mono text-slate-400">{r.sku}</span></td>
                      <td className="py-2 px-3 text-right font-mono">{r.openingStock}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-700">+{r.purchasesIn}</td>
                      <td className="py-2 px-3 text-right font-mono text-blue-700">-{r.salesOut}</td>
                      <td className="py-2 px-3 text-right font-mono text-rose-600">-{r.purchaseReturns}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-700">+{r.salesReturns}</td>
                      <td className="py-2 px-3 text-right font-mono">{r.positiveAdjustments - r.negativeAdjustments}</td>
                      <td className="py-2 px-3 text-right font-mono font-black">{r.closingStock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Product</th>
                    <th className="py-2 px-3">Type</th>
                    <th className="py-2 px-3">Reference</th>
                    <th className="py-2 px-3 text-right">Qty Delta</th>
                    <th className="py-2 px-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stockMovementResult.movements.slice(0, 150).map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono">{(m.createdAt || '').slice(0, 10)}</td>
                      <td className="py-2 px-3 font-bold">{m.productName}</td>
                      <td className="py-2 px-3 uppercase font-bold text-[10px]">{m.movementType}</td>
                      <td className="py-2 px-3 font-mono text-blue-700">{m.referenceNumber || m.referenceId || '-'}</td>
                      <td className={`py-2 px-3 text-right font-mono font-bold ${m.quantity >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {m.quantity >= 0 ? `+${m.quantity}` : m.quantity}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{m.notes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'inventory_valuation' && valuationResult) {
    return (
      <div className="space-y-5 animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">FIFO Inventory Valuation Report</h3>
              <p className="text-xs text-slate-500">Reconstructs exact FIFO batch layers as of selected date; Consignment strictly separated</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onChangeValuationAsOfDate && (
              <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs">
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
                <span className="font-bold text-slate-600">As of:</span>
                <input
                  type="date"
                  value={valuationAsOfDate}
                  onChange={(e) => e.target.value && onChangeValuationAsOfDate(e.target.value)}
                  className="bg-transparent font-mono font-bold text-slate-900 focus:outline-none"
                />
              </div>
            )}
            <button type="button" onClick={exportValuationPdf} disabled={isExportingPdf} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
            </button>
            <button type="button" onClick={exportValuationExcel} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Shop-Owned Units</div>
            <div className="text-xl font-black font-mono text-slate-900 mt-1">{valuationResult.totals.shopOwnedUnits} pcs</div>
          </div>
          {canViewProfitAndCost && (
            <div className="bg-white p-4 rounded-2xl border border-blue-200 shadow-xs">
              <div className="text-[11px] font-bold text-blue-800 uppercase">Shop-Owned FIFO Cost</div>
              <div className="text-xl font-black font-mono text-blue-700 mt-1">{formatBHD(valuationResult.totals.shopOwnedCostValue)}</div>
            </div>
          )}
          <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-xs">
            <div className="text-[11px] font-bold text-emerald-800 uppercase">Shop-Owned Retail Value</div>
            <div className="text-xl font-black font-mono text-emerald-700 mt-1">{formatBHD(valuationResult.totals.shopOwnedRetailValue)}</div>
          </div>
          <div className="bg-amber-50/70 p-4 rounded-2xl border border-amber-200 shadow-xs">
            <div className="text-[11px] font-bold text-amber-800 uppercase">Consignment Stock (Sep.)</div>
            <div className="text-xl font-black font-mono text-amber-700 mt-1">{valuationResult.totals.consignmentUnits} pcs</div>
            <div className="text-[11px] text-amber-800">Supplier Val: {formatBHD(valuationResult.totals.consignmentCostValue)}</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3 overflow-x-auto">
          <h4 className="text-sm font-black text-slate-900">Shop-Owned FIFO Batch Valuation ({valuationResult.shopOwnedItems.length} SKUs)</h4>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <th className="py-2 px-3">Product (Click for FIFO Layers)</th>
                <th className="py-2 px-3 text-right">Qty</th>
                {canViewProfitAndCost && (
                  <>
                    <th className="py-2 px-3 text-right">Avg Cost</th>
                    <th className="py-2 px-3 text-right">FIFO Cost Value</th>
                  </>
                )}
                <th className="py-2 px-3 text-right">Retail Value</th>
                {canViewProfitAndCost && <th className="py-2 px-3 text-right">Potential Profit</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {valuationResult.shopOwnedItems.map((it) => {
                const open = Boolean(expandedLayerProduct[it.productId]);
                return (
                  <React.Fragment key={it.productId}>
                    <tr
                      onClick={() => setExpandedLayerProduct((prev) => ({ ...prev, [it.productId]: !prev[it.productId] }))}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-2 px-3 font-bold text-slate-900 flex items-center gap-1.5">
                        {open ? <ChevronUp className="w-3.5 h-3.5 text-blue-600" /> : <ChevronDown className="w-3.5 h-3.5 text-slate-400" />}
                        <span>{it.productName}</span>
                        <span className="text-[10px] font-mono text-slate-400">({it.layers.length} layer{it.layers.length === 1 ? '' : 's'})</span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{it.qtyOnHandAsOfDate}</td>
                      {canViewProfitAndCost && (
                        <>
                          <td className="py-2 px-3 text-right font-mono">{formatBHD(it.weightedAvgCost)}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-blue-700">{formatBHD(it.fifoCostValue)}</td>
                        </>
                      )}
                      <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">{formatBHD(it.retailValue)}</td>
                      {canViewProfitAndCost && <td className="py-2 px-3 text-right font-mono">{formatBHD(it.potentialProfit)}</td>}
                    </tr>
                    {open && (
                      <tr className="bg-blue-50/40">
                        <td colSpan={canViewProfitAndCost ? 6 : 3} className="px-6 py-2.5">
                          <div className="text-[11px] font-bold text-slate-700 mb-1">Active FIFO Cost Layers:</div>
                          <div className="space-y-1">
                            {it.layers.map((ly) => (
                              <div key={ly.batchId} className="flex justify-between text-[11px] font-mono text-slate-600">
                                <span>{ly.receivedDate} • Ref: {ly.referenceNumber || ly.batchId}</span>
                                <span>{ly.remainingQty} pcs @ {formatBHD(ly.unitCost)} = <strong>{formatBHD(ly.layerCostValue)}</strong></span>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'discounts' && discountResult) {
    return (
      <div className="space-y-5 animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">Discounts &amp; Markdown Audit ({discountResult.periodLabel})</h3>
              <p className="text-xs text-slate-500">Invoice vs item discounts, fixed vs percentage split, employee comparison &amp; prior period variance</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={exportDiscountPdf} disabled={isExportingPdf} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
            </button>
            <button type="button" onClick={exportDiscountExcel} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Total Discounts Given</div>
            <div className="text-xl font-black font-mono text-rose-700 mt-1">{formatBHD(discountResult.totals.totalDiscountGiven)}</div>
            <div className="text-[11px] text-slate-500">{discountResult.totals.discountedInvoicesCount} invoices</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Invoice vs Item Discounts</div>
            <div className="text-sm font-black font-mono text-slate-900 mt-1">{formatBHD(discountResult.totals.invoiceDiscountTotal)} / {formatBHD(discountResult.totals.itemDiscountTotal)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Fixed vs Percent</div>
            <div className="text-sm font-black font-mono text-slate-900 mt-1">{formatBHD(discountResult.totals.fixedDiscountTotal)} / {formatBHD(discountResult.totals.percentDiscountTotal)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-blue-200 shadow-xs">
            <div className="text-[11px] font-bold text-blue-800 uppercase">Vs Previous Period</div>
            <div className="text-xl font-black font-mono text-blue-700 mt-1">{formatBHD(discountResult.totals.discountVarianceAmount)}</div>
            <div className="text-[11px] text-slate-500">Prior: {formatBHD(discountResult.totals.previousPeriodDiscountTotal)} ({discountResult.totals.discountVariancePct}%)</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Invoice</th>
                <th className="py-2 px-3">Customer</th>
                <th className="py-2 px-3">Employee</th>
                <th className="py-2 px-3 text-right">Invoice Disc</th>
                <th className="py-2 px-3 text-right">Item Disc</th>
                <th className="py-2 px-3 text-right">Total Disc</th>
                <th className="py-2 px-3 text-right">Net Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {discountResult.rows.map((r) => (
                <tr key={r.saleId} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono">{r.date}</td>
                  <td className="py-2 px-3 font-mono font-bold text-blue-700">{r.invoiceNumber}</td>
                  <td className="py-2 px-3">{r.customerName}</td>
                  <td className="py-2 px-3 font-semibold">{r.employeeName}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatBHD(r.invoiceDiscountAmount)}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatBHD(r.itemDiscountTotal)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-rose-700">{formatBHD(r.totalDiscount)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold">{formatBHD(r.netTotal)}</td>
                </tr>
              ))}
              {discountResult.rows.length === 0 && (
                <tr><td colSpan={8} className="py-6 text-center text-slate-400">No discounted invoices in selected period.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'tax_expense' && taxExpenseResult) {
    return (
      <div className="space-y-5 animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">Tax &amp; Operating Expense Summary ({taxExpenseResult.periodLabel})</h3>
              <p className="text-xs text-slate-500">Expense categories, recoverable VAT credits on bills &amp; operating net profit</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={exportTaxExpensePdf} disabled={isExportingPdf} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
            </button>
            <button type="button" onClick={exportTaxExpenseExcel} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Total Expenses (Gross)</div>
            <div className="text-xl font-black font-mono text-rose-700 mt-1">{formatBHD(taxExpenseResult.totals.totalExpensesGross)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Recoverable Expense VAT</div>
            <div className="text-xl font-black font-mono text-blue-700 mt-1">{formatBHD(taxExpenseResult.totals.recoverableVatOnExpenses)}</div>
            <div className="text-[11px] text-slate-500">Total Bill VAT: {formatBHD(taxExpenseResult.totals.totalVatOnExpenses)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Period Gross Profit</div>
            <div className="text-xl font-black font-mono text-emerald-700 mt-1">{formatBHD(taxExpenseResult.totals.periodGrossProfit)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-indigo-200 shadow-xs">
            <div className="text-[11px] font-bold text-indigo-800 uppercase">Operating Net Profit</div>
            <div className="text-xl font-black font-mono text-indigo-700 mt-1">{formatBHD(taxExpenseResult.totals.netProfitAfterExpenses)}</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
          <h4 className="text-sm font-black text-slate-900 mb-3">Expense Category Breakdown ({taxExpenseResult.categories.length})</h4>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <th className="py-2 px-3">Category</th>
                <th className="py-2 px-3 text-right">Count</th>
                <th className="py-2 px-3 text-right">Net Excl. VAT</th>
                <th className="py-2 px-3 text-right">VAT Amount</th>
                <th className="py-2 px-3 text-right">Recoverable VAT</th>
                <th className="py-2 px-3 text-right">Gross (BHD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {taxExpenseResult.categories.map((c) => (
                <tr key={c.category} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-bold text-slate-800 capitalize">{c.category.replace(/_/g, ' ')}</td>
                  <td className="py-2 px-3 text-right font-mono">{c.count}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatBHD(c.netExclVat)}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatBHD(c.vatAmount)}</td>
                  <td className="py-2 px-3 text-right font-mono text-blue-700">{formatBHD(c.recoverableVatAmount)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-rose-700">{formatBHD(c.grossAmount)}</td>
                </tr>
              ))}
              {taxExpenseResult.categories.length === 0 && (
                <tr><td colSpan={6} className="py-6 text-center text-slate-400">No expenses recorded in selected period.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return null;
};
