import React, { useState, useMemo, useEffect } from 'react';
import {
  BarChart3,
  Calendar,
  TrendingUp,
  DollarSign,
  Download,
  Printer,
  Search,
  Layers,
  ArrowUpRight,
  Filter,
  X,
  Info,
  ShoppingBag,
  Package,
  Users,
  Truck,
  Wrench,
  Smartphone,
  CreditCard,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { formatDateTime12h } from '../../utils/dateUtils';
import {
  formatBHD,
  getSaleRevenue,
  getSaleCost,
  getSaleProfit,
  getSaleAttributionDate,
  getRepairFinancials,
  isRepairRevenueRecognized,
  getRepairCompletionDate,
  getUnifiedSalesAndRepairInvoices,
} from '../../services/storage';
import { AnalyticsChartsSection } from './components/AnalyticsChartsSection';
import { PrintReportModal } from './components/PrintReportModal';
import { PurchasesReportSection } from './components/PurchasesReportSection';
import { InventoryReportSection } from './components/InventoryReportSection';
import { CustomerDueReportSection } from './components/CustomerDueReportSection';
import { SupplierDueReportSection } from './components/SupplierDueReportSection';
import { RepairsReportSection } from './components/RepairsReportSection';
import { IMEIReportSection } from './components/IMEIReportSection';

export type ReportDateFilter = 'today' | 'this_week' | 'this_month' | 'this_year' | 'all' | 'custom';
export type ActiveReportTab =
  | 'analytics'
  | 'sales'
  | 'purchases'
  | 'inventory'
  | 'customer_due'
  | 'supplier_due'
  | 'repairs'
  | 'imei';

export const ReportsView: React.FC = () => {
  const { state, storage } = useStorage();
  const canAdvancedReports = storage.hasFeatureAccess('special.advanced_reports');
  const canViewProfitAndCost = storage.hasSpecialPermission('viewProfitAndCost');
  const canProfitAnalysis =
    storage.hasFeatureAccess('special.profit_analysis') && canViewProfitAndCost;
  const canExportCsv =
    canAdvancedReports || storage.hasFeatureAccess('action.bulk_catalog_export');

  const allowedReportTabs = useMemo(() => {
    const allTabs: ActiveReportTab[] = [
      ...(canAdvancedReports ? (['analytics'] as ActiveReportTab[]) : []),
      'sales',
      'purchases',
      'inventory',
      'customer_due',
      'supplier_due',
      'repairs',
      'imei',
    ];
    const filtered = allTabs.filter((t) => storage.isTabAllowed('reports', t));
    return filtered.length > 0
      ? filtered
      : ([canAdvancedReports ? 'analytics' : 'sales'] as ActiveReportTab[]);
  }, [canAdvancedReports, storage, state.users, state.custom_roles]);

  const [activeReport, setActiveReport] = useState<ActiveReportTab>(
    allowedReportTabs[0] || (canAdvancedReports ? 'analytics' : 'sales')
  );

  useEffect(() => {
    if (!allowedReportTabs.includes(activeReport)) {
      setActiveReport(allowedReportTabs[0]);
    }
  }, [allowedReportTabs, activeReport]);
  const [dateFilter, setDateFilter] = useState<ReportDateFilter>('this_month');
  const [dateBasis, setDateBasis] = useState<'accounting_date' | 'sale_date'>('accounting_date');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);

  // Date helpers & dynamic active period labeling
  const {
    todayStr,
    startOfWeekStr,
    endOfWeekStr,
    thisMonthStr,
    thisYearStr,
    periodLabel,
  } = useMemo(() => {
    const now = new Date();
    const formatLocalDate = (d: Date): string => {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    const todayStr = formatLocalDate(now);
    const thisMonthStr = todayStr.slice(0, 7);
    const thisYearStr = todayStr.slice(0, 4);

    // Week calculation: Start of week (Sunday) to end of week (Saturday)
    const startOfWeekDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const startOfWeekStr = formatLocalDate(startOfWeekDate);
    const endOfWeekDate = new Date(startOfWeekDate.getFullYear(), startOfWeekDate.getMonth(), startOfWeekDate.getDate() + 6);
    const endOfWeekStr = formatLocalDate(endOfWeekDate);

    let label = 'All Time';
    if (dateFilter === 'today') {
      label = `Today (${todayStr})`;
    } else if (dateFilter === 'this_week') {
      label = `This Week (${startOfWeekStr} to ${endOfWeekStr})`;
    } else if (dateFilter === 'this_month') {
      const monthName = now.toLocaleString('default', { month: 'long', year: 'numeric' });
      label = `This Month (${monthName})`;
    } else if (dateFilter === 'this_year') {
      label = `This Year (${thisYearStr})`;
    } else if (dateFilter === 'custom') {
      if (customStartDate && customEndDate) {
        label = `Custom Range: ${customStartDate} to ${customEndDate}`;
      } else if (customStartDate) {
        label = `Custom Range: From ${customStartDate}`;
      } else if (customEndDate) {
        label = `Custom Range: Up to ${customEndDate}`;
      } else {
        label = 'Custom Date Range (Select Dates)';
      }
    }

    return {
      todayStr,
      startOfWeekStr,
      endOfWeekStr,
      thisMonthStr,
      thisYearStr,
      periodLabel: label,
    };
  }, [dateFilter, customStartDate, customEndDate]);

  // Unified helper to test whether a given date falls within the active period
  const isDateInPeriod = (dateVal: string | undefined): boolean => {
    if (!dateVal) return false;
    const d = dateVal.trim().split('T')[0].split(' ')[0].slice(0, 10);
    if (!d) return false;

    if (dateFilter === 'today') {
      return d === todayStr;
    }
    if (dateFilter === 'this_week') {
      return d >= startOfWeekStr && d <= endOfWeekStr;
    }
    if (dateFilter === 'this_month') {
      return d.startsWith(thisMonthStr);
    }
    if (dateFilter === 'this_year') {
      return d.startsWith(thisYearStr);
    }
    if (dateFilter === 'custom') {
      if (customStartDate && d < customStartDate) return false;
      if (customEndDate && d > customEndDate) return false;
      return true;
    }
    return true; // 'all'
  };

  // 1. Filter POS sales and completed repairs based on active period & date basis
  const filteredPosSales = useMemo(() => {
    return state.sales.filter((s) => {
      const saleDateToTest =
        dateBasis === 'accounting_date'
          ? getSaleAttributionDate(s)
          : (s.date || s.createdAt || '').trim().split('T')[0].split(' ')[0].slice(0, 10);
      return isDateInPeriod(saleDateToTest);
    });
  }, [
    state.sales,
    dateBasis,
    dateFilter,
    customStartDate,
    customEndDate,
    todayStr,
    startOfWeekStr,
    endOfWeekStr,
    thisMonthStr,
    thisYearStr,
  ]);

  const activePosSales = useMemo(
    () => filteredPosSales.filter((s) => s.status !== 'refunded'),
    [filteredPosSales]
  );

  // Card Settlement & Bank Deposit Metrics for the active period
  const cardSettlementMetrics = useMemo(() => {
    const cardSales = activePosSales.filter((s) => s.paymentMethod === 'card');
    const totalGross = Number(
      cardSales.reduce((acc, s) => acc + (s.grossSaleAmount ?? s.grandTotal), 0).toFixed(3)
    );
    const totalFees = Number(
      cardSales.reduce((acc, s) => acc + (s.cardFeeAmount ?? 0), 0).toFixed(3)
    );
    const expectedSettlement = Number(
      cardSales
        .reduce((acc, s) => {
          if (s.expectedSettlementAmount !== undefined) return acc + s.expectedSettlementAmount;
          return acc + Math.max(0, (s.grossSaleAmount ?? s.grandTotal) - (s.cardFeeAmount ?? 0));
        }, 0)
        .toFixed(3)
    );

    return {
      count: cardSales.length,
      totalGross,
      totalFees,
      expectedSettlement,
    };
  }, [activePosSales]);

  const completedRepairsInPeriod = useMemo(() => {
    const seen = new Set<string>();
    return (state.repairs || []).filter((r) => {
      if (!r || !r.id || seen.has(r.id)) return false;
      seen.add(r.id);
      if (!isRepairRevenueRecognized(r)) return false;
      return isDateInPeriod(getRepairCompletionDate(r));
    });
  }, [state.repairs, dateFilter, customStartDate, customEndDate, todayStr, startOfWeekStr, endOfWeekStr, thisMonthStr, thisYearStr]);

  // Unified sales + completed repair invoices (each completed repair included ONCE)
  const filteredSales = useMemo(() => {
    return getUnifiedSalesAndRepairInvoices(
      filteredPosSales,
      completedRepairsInPeriod,
      state.invoices || []
    );
  }, [filteredPosSales, completedRepairsInPeriod, state.invoices]);

  // 2. Filter expenses based on the EXACT SAME active period
  const filteredExpenses = useMemo(() => {
    return state.expenses.filter((e) => isDateInPeriod(e.date));
  }, [state.expenses, dateFilter, customStartDate, customEndDate, todayStr, startOfWeekStr, endOfWeekStr, thisMonthStr, thisYearStr]);

  // 3. Filter purchases based on the EXACT SAME active period
  const filteredPurchases = useMemo(() => {
    return (state.purchases || []).filter((p) => isDateInPeriod(p.date || p.createdAt));
  }, [state.purchases, dateFilter, customStartDate, customEndDate, todayStr, startOfWeekStr, endOfWeekStr, thisMonthStr, thisYearStr]);

  // 4. Consignment period & current stock metrics (strictly separated from normal Purchases & Shop-Owned Stock)
  const consignmentMetrics = useMemo(() => {
    const allConsStocks = state.consignment_stocks || [];
    const periodConsSales = (state.consignment_sales || []).filter((cs) =>
      isDateInPeriod(cs.date || cs.createdAt)
    );

    const periodConsignmentSales = Number(
      periodConsSales.reduce((acc, cs) => acc + (cs.salesTotal || 0), 0).toFixed(3)
    );
    const periodConsignmentSupplierCost = Number(
      periodConsSales.reduce((acc, cs) => acc + (cs.soldCostTotal || 0), 0).toFixed(3)
    );
    const periodConsignmentProfit = Number(
      periodConsSales.reduce((acc, cs) => acc + (cs.consignmentProfit || 0), 0).toFixed(3)
    );
    const currentConsignmentStockQty = allConsStocks.reduce(
      (acc, cs) => acc + (cs.remainingQuantity || 0),
      0
    );
    const currentConsignmentSupplierPayable = Number(
      allConsStocks.reduce((acc, cs) => acc + (cs.supplierPayable || 0), 0).toFixed(3)
    );

    return {
      periodConsignmentSales,
      periodConsignmentSupplierCost,
      periodConsignmentProfit,
      currentConsignmentStockQty,
      currentConsignmentSupplierPayable,
      totalConsignmentItems: allConsStocks.length,
    };
  }, [
    state.consignment_stocks,
    state.consignment_sales,
    dateFilter,
    customStartDate,
    customEndDate,
    todayStr,
    startOfWeekStr,
    endOfWeekStr,
    thisMonthStr,
    thisYearStr,
  ]);

  // Search-filtered datasets (respecting both date period AND search filter)
  const searchQuery = searchFilter.trim().toLowerCase();

  const finalSales = useMemo(() => {
    if (!searchQuery) return filteredSales;
    return filteredSales.filter(
      (s) =>
        (s.invoiceNumber && s.invoiceNumber.toLowerCase().includes(searchQuery)) ||
        (s.repairTicketNumber && s.repairTicketNumber.toLowerCase().includes(searchQuery)) ||
        (s.customerName && s.customerName.toLowerCase().includes(searchQuery)) ||
        (s.customerPhone && s.customerPhone.includes(searchQuery)) ||
        (s.paymentMethod && s.paymentMethod.toLowerCase().includes(searchQuery)) ||
        (s.items || []).some((item) => item.productName?.toLowerCase().includes(searchQuery))
    );
  }, [filteredSales, searchQuery]);

  const finalExpenses = useMemo(() => {
    if (!searchQuery) return filteredExpenses;
    return filteredExpenses.filter(
      (e) =>
        e.title?.toLowerCase().includes(searchQuery) ||
        e.category?.toLowerCase().includes(searchQuery) ||
        (e.voucherNumber && e.voucherNumber.toLowerCase().includes(searchQuery)) ||
        (e.paymentMethod && e.paymentMethod.toLowerCase().includes(searchQuery))
    );
  }, [filteredExpenses, searchQuery]);

  const finalPurchases = useMemo(() => {
    if (!searchQuery) return filteredPurchases;
    return filteredPurchases.filter(
      (p) =>
        p.purchaseNumber?.toLowerCase().includes(searchQuery) ||
        (p.supplierInvoiceNo && p.supplierInvoiceNo.toLowerCase().includes(searchQuery)) ||
        (p.supplierName && p.supplierName.toLowerCase().includes(searchQuery)) ||
        (p.supplier && p.supplier.toLowerCase().includes(searchQuery))
    );
  }, [filteredPurchases, searchQuery]);

  // Outstanding all-time supplier due
  const allTimeSupplierDue = useMemo(() => {
    const fromSuppliers = (state.suppliers || []).reduce((acc, s) => acc + (s.dueBalance || 0), 0);
    const fromPurchases = (state.purchases || []).reduce((acc, p) => acc + (p.dueAmount || 0), 0);
    return Math.max(fromSuppliers, fromPurchases);
  }, [state.suppliers, state.purchases]);

  // 4. Core Financial Calculations for the SAME period (Sales + Completed/Received Repairs & P&L)
  // Shop Total Sales includes full normal sales + ONLY consignment profit (never full consignment sale amount)
  const productSalesRevenue = activePosSales.reduce((acc, s) => acc + getSaleRevenue(s), 0);
  const productSalesCost = activePosSales.reduce((acc, s) => acc + getSaleCost(s), 0);

  const repairRevenue = completedRepairsInPeriod.reduce(
    (acc, r) => acc + getRepairFinancials(r).repairRevenue,
    0
  );
  const repairCost = completedRepairsInPeriod.reduce(
    (acc, r) => acc + getRepairFinancials(r).repairCost,
    0
  );

  const totalRevenue = Number((productSalesRevenue + repairRevenue).toFixed(3));
  const totalCost = Number((productSalesCost + repairCost).toFixed(3));

  const grossProfit = Number((totalRevenue - totalCost).toFixed(3));
  const grossMargin = totalRevenue > 0 ? ((grossProfit / totalRevenue) * 100).toFixed(1) : '0';

  // Period expenses (from the SAME period, never all-time)
  const periodExpenses = filteredExpenses.reduce((acc, e) => acc + e.amount, 0);

  // Net Profit = Gross Profit - Expenses of the SAME period
  const netProfit = Number((grossProfit - periodExpenses).toFixed(3));

  // 5. Category breakdown for filtered sales & completed repairs
  const categoryStats = useMemo(() => {
    const map: Record<string, { count: number; revenue: number }> = {
      phones: { count: 0, revenue: 0 },
      accessories: { count: 0, revenue: 0 },
      spare_parts: { count: 0, revenue: 0 },
      services: { count: 0, revenue: 0 },
    };

    activePosSales.forEach((s) => {
      s.items.forEach((item) => {
        const cat = item.category || 'accessories';
        if (!map[cat]) map[cat] = { count: 0, revenue: 0 };
        const qty = item.quantity || 0;
        const isCons = item.stockType === 'consignment' || Boolean(item.consignmentStockId);
        const recognizedRev = isCons
          ? Math.max(0, (item.total || 0) - (item.unitCost || 0) * qty)
          : item.total || 0;
        map[cat].count += qty;
        map[cat].revenue += recognizedRev;
      });
    });

    completedRepairsInPeriod.forEach((r) => {
      const fin = getRepairFinancials(r);
      map.services.count += 1;
      map.services.revenue += fin.repairRevenue;
    });

    return map;
  }, [activePosSales, completedRepairsInPeriod]);

  // 6. Payment methods breakdown for filtered sales
  const paymentStats = useMemo(() => {
    const map: Record<string, number> = {
      benefit_pay: 0,
      cash: 0,
      card: 0,
      customer_credit: 0,
      customer_advance: 0,
    };
    filteredSales
      .filter((s) => s.status !== 'refunded')
      .forEach((s) => {
        map[s.paymentMethod] = (map[s.paymentMethod] || 0) + s.paidAmount;
      });
    return map;
  }, [filteredSales]);

  // Counts for Due badges
  const customersWithDueCount = useMemo(() => {
    return (state.customers || []).filter(
      (c) => (c.dueBalance ?? c.balanceDue ?? 0) > 0
    ).length;
  }, [state.customers]);

  const suppliersWithDueCount = useMemo(() => {
    return (state.suppliers || []).filter(
      (s) => (s.dueBalance ?? s.balanceDue ?? 0) > 0
    ).length;
  }, [state.suppliers]);

  const imeiRecords = useMemo(() => {
    return state.product_imei || state.imeiPhones || [];
  }, [state.product_imei, state.imeiPhones]);

  const periodRepairsCount = useMemo(() => {
    return (state.repairs || []).filter((r) => {
      const d = r.receivedDate || r.createdAt || '';
      return isDateInPeriod(d);
    }).length;
  }, [state.repairs, isDateInPeriod]);

  // CSV Export adapted to active report
  const exportCSV = () => {
    const fileSuffix =
      dateFilter === 'custom' && (customStartDate || customEndDate)
        ? `${customStartDate || 'start'}_to_${customEndDate || 'end'}`
        : dateFilter;

    let headers = '';
    let rows = '';
    let filename = '';

    if (activeReport === 'sales' || activeReport === 'analytics') {
      headers = canViewProfitAndCost
        ? 'Invoice Number,Sale Date,Settlement Date,Customer,Payment Method,Grand Total,Card POS Fee,Net Sales,Cost,Profit,Paid,Due\n'
        : 'Invoice Number,Sale Date,Settlement Date,Customer,Payment Method,Grand Total,Card POS Fee,Net Sales,Paid,Due\n';
      rows = filteredSales
        .map((s) =>
          canViewProfitAndCost
            ? `"${s.invoiceNumber}","${formatDateTime12h(s.date || s.createdAt)}","${s.settlementDate || ''}","${s.customerName}","${s.paymentMethod}","${s.grandTotal}","${s.cardFeeAmount || 0}","${s.netSalesAmount ?? s.grandTotal}","${getSaleCost(s)}","${getSaleProfit(s)}","${s.paidAmount}","${s.dueAmount}"`
            : `"${s.invoiceNumber}","${formatDateTime12h(s.date || s.createdAt)}","${s.settlementDate || ''}","${s.customerName}","${s.paymentMethod}","${s.grandTotal}","${s.cardFeeAmount || 0}","${s.netSalesAmount ?? s.grandTotal}","${s.paidAmount}","${s.dueAmount}"`
        )
        .join('\n');
      filename = `quick_line_sales_analytics_${dateBasis}_${fileSuffix}.csv`;
    } else if (activeReport === 'purchases') {
      headers = 'PO Number,Supplier Invoice,Date,Supplier,Grand Total (BHD),Paid (BHD),Due (BHD),Payment Status,Payment Method\n';
      rows = filteredPurchases
        .map(
          (p) =>
            `"${p.purchaseNumber}","${p.supplierInvoiceNo || ''}","${formatDateTime12h(p.date || p.createdAt)}","${p.supplierName || p.supplier || ''}","${p.grandTotal}","${p.paidAmount || 0}","${p.dueAmount || 0}","${p.paymentStatus}","${p.paymentMethod || ''}"`
        )
        .join('\n');
      filename = `quick_line_purchases_report_${fileSuffix}.csv`;
    } else if (activeReport === 'customer_due') {
      headers = 'Customer Name,Phone,CPR Number,Total Purchases (BHD),Total Paid (BHD),Current Due (BHD),Payment Status,Related Invoices,Due Dates\n';
      rows = (state.customers || [])
        .map((c) => {
          const custSales = (state.sales || []).filter(
            (s) =>
              (s.customerId && s.customerId === c.id) ||
              (s.customerName && s.customerName.toLowerCase() === c.name.toLowerCase())
          );
          const dueSales = custSales.filter((s) => (s.dueAmount || 0) > 0);
          const currentDue = c.dueBalance ?? c.balanceDue ?? 0;
          const totalPurchases = c.totalPurchases || custSales.reduce((sum, s) => sum + s.grandTotal, 0);
          const totalPaid = c.totalPaid !== undefined ? c.totalPaid : Math.max(0, totalPurchases - currentDue);
          const status = currentDue <= 0 ? 'Settled' : totalPaid > 0 ? 'Partial Due' : 'Full Due';
          const invs = dueSales.map((s) => s.invoiceNumber).join('; ');
          const dates = dueSales.map((s) => (s.date ? s.date.split(' ')[0] : '')).join('; ');
          return `"${c.name}","${c.phone || ''}","${c.cprNumber || ''}","${totalPurchases.toFixed(3)}","${totalPaid.toFixed(3)}","${currentDue.toFixed(3)}","${status}","${invs}","${dates}"`;
        })
        .join('\n');
      filename = `quick_line_customer_due_report_${fileSuffix}.csv`;
    } else if (activeReport === 'supplier_due') {
      headers = 'Supplier Name,Contact Person,Phone,Total Purchases (BHD),Total Paid (BHD),Current Due (BHD),Payment Status,Related POs,Supplier Invoices,Due Dates\n';
      rows = (state.suppliers || [])
        .map((sup) => {
          const supPOs = (state.purchases || []).filter(
            (p) =>
              (p.supplierId && p.supplierId === sup.id) ||
              (p.supplierName && p.supplierName.toLowerCase() === sup.companyName.toLowerCase())
          );
          const duePOs = supPOs.filter((p) => (p.dueAmount || 0) > 0);
          const currentDue = sup.dueBalance ?? sup.balanceDue ?? 0;
          const totalPurchases =
            sup.totalPurchases ||
            sup.totalPurchased ||
            supPOs.reduce((sum, p) => sum + (p.grandTotal || 0), 0);
          const totalPaid = Math.max(
            0,
            supPOs.reduce((sum, p) => sum + (p.paidAmount || 0), 0) || totalPurchases - currentDue
          );
          const status = currentDue <= 0 ? 'Settled' : totalPaid > 0 ? 'Partial Due' : 'Unpaid';
          const pos = duePOs.map((p) => p.purchaseNumber).join('; ');
          const invs = duePOs.map((p) => p.supplierInvoiceNo).filter(Boolean).join('; ');
          const dates = duePOs.map((p) => (p.date ? p.date.split('T')[0] : '')).join('; ');
          return `"${sup.companyName}","${sup.contactPerson || ''}","${sup.phone || ''}","${totalPurchases.toFixed(3)}","${totalPaid.toFixed(3)}","${currentDue.toFixed(3)}","${status}","${pos}","${invs}","${dates}"`;
        })
        .join('\n');
      filename = `quick_line_supplier_due_report_${fileSuffix}.csv`;
    } else if (activeReport === 'repairs') {
      headers = 'Ticket Number,Received Date,Customer Name,Phone,Brand,Model,Technician,Status,Parts Cost (BHD),Labor Cost (BHD),Total Billed (BHD),Advance Paid (BHD),Balance Due (BHD)\n';
      const pReps = (state.repairs || []).filter((r) => isDateInPeriod(r.receivedDate || r.createdAt || ''));
      rows = pReps
        .map((r) => {
          const pCost =
            r.partsCost !== undefined
              ? r.partsCost
              : (r.spareParts || []).reduce((sum, sp) => sum + (sp.costPrice || 0) * (sp.quantity || 1), 0);
          const fCost = r.finalCost || r.estimatedCost || 0;
          const lCost = r.laborCost !== undefined ? r.laborCost : Math.max(0, fCost - pCost);
          return `"${r.ticketNumber}","${formatDateTime12h(r.receivedDate || r.createdAt || '')}","${r.customerName}","${r.customerPhone || ''}","${r.deviceBrand}","${r.deviceModel}","${r.technicianName}","${r.status}","${pCost.toFixed(3)}","${lCost.toFixed(3)}","${fCost.toFixed(3)}","${(r.advancePaid || 0).toFixed(3)}","${(r.balanceDue || 0).toFixed(3)}"`;
        })
        .join('\n');
      filename = `quick_line_repairs_report_${fileSuffix}.csv`;
    } else if (activeReport === 'imei') {
      headers = canViewProfitAndCost
        ? 'IMEI 1,IMEI 2,Serial Number,Brand,Model,Storage,Color,Condition,Status,Supplier,Purchase Date,Purchase Cost (BHD),Sold Customer,Sold Invoice,Sold Date,Sold Price (BHD)\n'
        : 'IMEI 1,IMEI 2,Serial Number,Brand,Model,Storage,Color,Condition,Status,Supplier,Purchase Date,Sold Customer,Sold Invoice,Sold Date,Sold Price (BHD)\n';
      rows = imeiRecords
        .map((item) => {
          const cost = item.purchasePrice ?? item.purchaseCost ?? item.costPrice ?? 0;
          const price = item.soldPrice ?? item.sellingPrice ?? 0;
          return canViewProfitAndCost
            ? `"${item.imei1}","${item.imei2 || ''}","${item.serialNumber || ''}","${item.brand}","${item.model}","${item.storage || ''}","${item.color || ''}","${item.condition || ''}","${item.status}","${item.supplier || ''}","${item.purchaseDate || ''}","${cost.toFixed(3)}","${item.soldCustomerName || ''}","${item.soldInvoiceNo || ''}","${item.soldDate || ''}","${price.toFixed(3)}"`
            : `"${item.imei1}","${item.imei2 || ''}","${item.serialNumber || ''}","${item.brand}","${item.model}","${item.storage || ''}","${item.color || ''}","${item.condition || ''}","${item.status}","${item.supplier || ''}","${item.purchaseDate || ''}","${item.soldCustomerName || ''}","${item.soldInvoiceNo || ''}","${item.soldDate || ''}","${price.toFixed(3)}"`;
        })
        .join('\n');
      filename = `quick_line_imei_audit_report_${fileSuffix}.csv`;
    } else {
      headers = canViewProfitAndCost
        ? 'Product Name,SKU,Barcode,Category,Stock Units,Reorder Level,Cost Price (BHD),Selling Price (BHD),Total Cost Value (BHD),Total Retail Value (BHD),Status\n'
        : 'Product Name,SKU,Barcode,Category,Stock Units,Reorder Level,Selling Price (BHD),Total Retail Value (BHD),Status\n';
      rows = (state.products || [])
        .map((p) => {
          const stock = p.stock ?? p.quantity ?? 0;
          const cost = p.costPrice ?? p.purchasePrice ?? 0;
          const selling = p.sellingPrice ?? 0;
          const isOut = stock <= 0;
          const isLow = stock > 0 && stock <= (p.minimumStock ?? p.reorderLevel ?? 5);
          const status = isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock';
          return canViewProfitAndCost
            ? `"${p.name}","${p.sku || ''}","${p.barcode || ''}","${p.category || ''}","${stock}","${p.minimumStock ?? p.reorderLevel ?? 5}","${cost}","${selling}","${(cost * stock).toFixed(3)}","${(selling * stock).toFixed(3)}","${status}"`
            : `"${p.name}","${p.sku || ''}","${p.barcode || ''}","${p.category || ''}","${stock}","${p.minimumStock ?? p.reorderLevel ?? 5}","${selling}","${(selling * stock).toFixed(3)}","${status}"`;
        })
        .join('\n');
      filename = `quick_line_inventory_valuation.csv`;
    }

    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Financial Analytics &amp; Reports
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Sales performance, purchases tracking, customer &amp; supplier dues, and inventory valuation
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date tabs */}
          <div className="flex flex-wrap items-center bg-white border border-slate-300 rounded-xl p-0.5 text-xs font-semibold shadow-xs">
            {[
              { id: 'today', label: 'Today' },
              { id: 'this_week', label: 'This Week' },
              { id: 'this_month', label: 'This Month' },
              { id: 'this_year', label: 'This Year' },
              { id: 'all', label: 'All Time' },
              { id: 'custom', label: 'Custom Range' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDateFilter(tab.id as ReportDateFilter)}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  dateFilter === tab.id
                    ? 'bg-blue-600 text-white font-bold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search/filter input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search reports..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="pl-8 pr-7 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 w-32 sm:w-44 shadow-xs"
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => setSearchFilter('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsPrintModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
            title="Print professional A4 report or Save as PDF"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Save PDF</span>
          </button>

          {canExportCsv && (
            <button
              type="button"
              onClick={exportCSV}
              className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition-all shadow-xs"
              title={`Download CSV for ${
                activeReport === 'analytics'
                  ? 'analytics and sales'
                  : activeReport === 'sales'
                  ? 'sales'
                  : activeReport === 'purchases'
                  ? 'purchases'
                  : activeReport === 'inventory'
                  ? 'inventory'
                  : activeReport === 'customer_due'
                  ? 'customer due'
                  : activeReport === 'supplier_due'
                  ? 'supplier due'
                  : activeReport === 'repairs'
                  ? 'repairs'
                  : 'IMEI records'
              }`}
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>
                Export{' '}
                {activeReport === 'analytics'
                  ? 'Analytics'
                  : activeReport === 'sales'
                  ? 'Sales'
                  : activeReport === 'purchases'
                  ? 'Purchases'
                  : activeReport === 'inventory'
                  ? 'Stock'
                  : activeReport === 'customer_due'
                  ? 'Customer Due'
                  : activeReport === 'supplier_due'
                  ? 'Supplier Due'
                  : activeReport === 'repairs'
                  ? 'Repairs'
                  : 'IMEI'}{' '}
                CSV
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Report Module Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-2xl border border-slate-200 w-fit">
        {canAdvancedReports && allowedReportTabs.includes('analytics') && (
          <button
            type="button"
            onClick={() => setActiveReport('analytics')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              activeReport === 'analytics'
                ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-4 h-4 text-cyan-600" />
            <span>Analytics &amp; Charts</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-cyan-50 text-cyan-700 font-bold">
              6 Charts
            </span>
          </button>
        )}

        {allowedReportTabs.includes('sales') && (
          <button
            type="button"
            onClick={() => setActiveReport('sales')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              activeReport === 'sales'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-blue-600" />
            <span>Sales &amp; P&amp;L Report</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-blue-50 text-blue-700">
              {filteredSales.length}
            </span>
          </button>
        )}

        {allowedReportTabs.includes('purchases') && (
          <button
            type="button"
            onClick={() => setActiveReport('purchases')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              activeReport === 'purchases'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShoppingBag className="w-4 h-4 text-purple-600" />
            <span>Purchase Report</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-purple-50 text-purple-700">
              {filteredPurchases.length}
            </span>
          </button>
        )}

        {allowedReportTabs.includes('inventory') && (
          <button
            type="button"
            onClick={() => setActiveReport('inventory')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              activeReport === 'inventory'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Package className="w-4 h-4 text-indigo-600" />
            <span>Inventory Report</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-slate-200 text-slate-700">
              {state.products.length}
            </span>
          </button>
        )}

        {allowedReportTabs.includes('customer_due') && (
          <button
            type="button"
            onClick={() => setActiveReport('customer_due')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              activeReport === 'customer_due'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4 text-rose-600" />
            <span>Customer Due</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-rose-50 text-rose-700 font-bold">
              {customersWithDueCount}
            </span>
          </button>
        )}

        {allowedReportTabs.includes('supplier_due') && (
          <button
            type="button"
            onClick={() => setActiveReport('supplier_due')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              activeReport === 'supplier_due'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Truck className="w-4 h-4 text-amber-600" />
            <span>Supplier Due</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-amber-50 text-amber-700 font-bold">
              {suppliersWithDueCount}
            </span>
          </button>
        )}

        {allowedReportTabs.includes('repairs') && (
          <button
            type="button"
            onClick={() => setActiveReport('repairs')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              activeReport === 'repairs'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wrench className="w-4 h-4 text-blue-600" />
            <span>Repair Report</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-blue-50 text-blue-700 font-bold">
              {periodRepairsCount}
            </span>
          </button>
        )}

        {allowedReportTabs.includes('imei') && (
          <button
            type="button"
            onClick={() => setActiveReport('imei')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
              activeReport === 'imei'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-4 h-4 text-emerald-600" />
            <span>IMEI Report</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-emerald-50 text-emerald-700 font-bold">
              {imeiRecords.length}
            </span>
          </button>
        )}
      </div>

      {/* Custom Date Range Picker Banner (shows when Custom Range is active) */}
      {dateFilter === 'custom' && (
        <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs animate-in fade-in duration-150 shadow-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 font-bold text-blue-900">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span>Custom Date Filter:</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-600 font-medium">Start Date:</label>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-slate-600 font-medium">End Date:</label>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            {(customStartDate || customEndDate) && (
              <button
                type="button"
                onClick={() => {
                  setCustomStartDate('');
                  setCustomEndDate('');
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-700 hover:text-rose-900 bg-rose-50 hover:bg-rose-100 rounded-lg font-semibold transition-colors border border-rose-200"
              >
                <X className="w-3 h-3" />
                <span>Clear Range</span>
              </button>
            )}
          </div>

          <div className="text-[11px] text-blue-700 font-medium">
            Filtering records between selected date boundaries
          </div>
        </div>
      )}

      {/* Active Filter Period Indicator & Date Attribution Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white px-4 py-2.5 rounded-xl border border-slate-200 text-xs shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">
            {activeReport === 'inventory' ? 'Valuation Snapshot:' : 'Active Period:'}
          </span>
          <span className="font-bold text-blue-700 font-mono bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
            {activeReport === 'inventory' ? 'Current Catalog Position' : periodLabel}
          </span>

          {/* Date Basis Attribution Switcher */}
          <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px] ml-1">
            <span className="px-1.5 text-slate-500 font-bold uppercase text-[9px] tracking-wider">Basis:</span>
            <button
              type="button"
              onClick={() => setDateBasis('accounting_date')}
              className={`px-2 py-0.5 rounded font-bold transition-all cursor-pointer ${
                dateBasis === 'accounting_date'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Card sales recognized on bank settlement date (reconciliation & accounting basis)"
            >
              Accounting / Settlement Date
            </button>
            <button
              type="button"
              onClick={() => setDateBasis('sale_date')}
              className={`px-2 py-0.5 rounded font-bold transition-all cursor-pointer ${
                dateBasis === 'sale_date'
                  ? 'bg-slate-700 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="All sales recognized on actual physical transaction date (operational & audit trail)"
            >
              Actual Sale Date
            </button>
          </div>
        </div>
        <div className="flex items-center gap-3 text-slate-500 text-[11px]">
          {activeReport === 'analytics' ? (
            <>
              <span>
                Sales: <strong className="text-slate-900 font-mono">{filteredSales.length}</strong>
              </span>
              <span>•</span>
              <span>
                Expenses: <strong className="text-slate-900 font-mono">{filteredExpenses.length}</strong>
              </span>
              <span>•</span>
              <span>
                POs: <strong className="text-slate-900 font-mono">{filteredPurchases.length}</strong>
              </span>
            </>
          ) : activeReport === 'sales' ? (
            <>
              <span>Sales Orders: <strong className="text-slate-900 font-mono">{filteredSales.length}</strong></span>
              <span>•</span>
              <span>Period Expenses: <strong className="text-slate-900 font-mono">{filteredExpenses.length}</strong></span>
            </>
          ) : activeReport === 'purchases' ? (
            <>
              <span>Purchase Orders: <strong className="text-slate-900 font-mono">{filteredPurchases.length}</strong></span>
              <span>•</span>
              <span>
                Period Purchases:{' '}
                <strong className="text-slate-900 font-mono">
                  {formatBHD(filteredPurchases.reduce((acc, p) => acc + (p.grandTotal || 0), 0))}
                </strong>
              </span>
            </>
          ) : (
            <>
              <span>Catalog SKUs: <strong className="text-slate-900 font-mono">{state.products.length}</strong></span>
              <span>•</span>
              <span>
                Total Cost Valuation:{' '}
                <strong className="text-slate-900 font-mono">
                  {formatBHD(
                    state.products.reduce(
                      (acc, p) => acc + ((p.costPrice || p.purchasePrice || 0) * (p.stock || p.quantity || 0)),
                      0
                    )
                  )}
                </strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Render Active Report Section */}
      {activeReport === 'analytics' && (
        <AnalyticsChartsSection
          sales={filteredSales}
          expenses={filteredExpenses}
          purchases={filteredPurchases}
          customers={state.customers || []}
          suppliers={state.suppliers || []}
          periodLabel={periodLabel}
          formatBHD={formatBHD}
        />
      )}

      {activeReport === 'sales' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          {/* P&L Executive Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Recognized Net Sales Revenue */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Recognized Net Sales
              </div>
              <div className="text-2xl font-black text-slate-900 font-mono mt-1">
                {formatBHD(totalRevenue)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                <div>{filteredSales.length} order{filteredSales.length === 1 ? '' : 's'} in selected period</div>
                {cardSettlementMetrics.totalFees > 0 && (
                  <div className="text-[10px] text-indigo-700 font-mono font-medium mt-0.5">
                    Gross: {formatBHD(totalRevenue + cardSettlementMetrics.totalFees)} | Fee: -{formatBHD(cardSettlementMetrics.totalFees)}
                  </div>
                )}
              </div>
            </div>

            {/* Cost of Goods Sold */}
            {canViewProfitAndCost && (
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Cost of Goods Sold (COGS)</div>
                <div className="text-2xl font-black text-slate-700 font-mono mt-1">
                  {formatBHD(totalCost)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">Direct product cost for period orders</div>
              </div>
            )}

            {canProfitAnalysis && (
              <>
                {/* Gross Profit */}
                <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
                  <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider">
                    Gross Profit (Margin: {grossMargin}%)
                  </div>
                  <div className="text-2xl font-black text-emerald-700 font-mono mt-1">
                    {formatBHD(grossProfit)}
                  </div>
                  <div className="text-[11px] text-emerald-800 mt-1">Period revenue minus direct product costs</div>
                </div>

                {/* Net Profit (Gross Profit - SAME period expenses) */}
                <div className={`p-4 rounded-2xl border shadow-xs ${
                  netProfit >= 0 ? 'bg-blue-50/20 border-blue-200' : 'bg-rose-50/20 border-rose-200'
                }`}>
                  <div className={`text-xs font-bold uppercase tracking-wider ${
                    netProfit >= 0 ? 'text-blue-800' : 'text-rose-800'
                  }`}>
                    Net Profit (After Period Expenses)
                  </div>
                  <div className={`text-2xl font-black font-mono mt-1 ${
                    netProfit >= 0 ? 'text-blue-700' : 'text-rose-700'
                  }`}>
                    {formatBHD(netProfit)}
                  </div>
                  <div className={`text-[11px] mt-1 ${
                    netProfit >= 0 ? 'text-blue-800' : 'text-rose-800'
                  }`}>
                    Minus {formatBHD(periodExpenses)} in shop expenses ({filteredExpenses.length} record{filteredExpenses.length === 1 ? '' : 's'})
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Consignment Sales, Cost, Profit, Stock & Supplier Payable Breakdown (Separated from Normal Purchases/Shop Stock) */}
          <div className="bg-amber-50/40 border border-amber-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-amber-100 text-amber-800 border border-amber-300">
                  Consignment Breakdown
                </span>
                <span className="text-xs font-bold text-slate-800">
                  Supplier Consignment Sales, Cost &amp; Profit (Only Consignment Profit is added to Shop Total Sales &amp; Gross Profit; Supplier Cost is excluded from Normal Purchases, COGS &amp; Shop-Owned Stock)
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
              <div className="bg-white p-3 rounded-xl border border-amber-200/80">
                <div className="text-[10px] font-bold uppercase text-slate-400">Consignment Sales</div>
                <div className="text-base font-black text-indigo-700 font-mono mt-0.5">
                  {formatBHD(consignmentMetrics.periodConsignmentSales)}
                </div>
              </div>
              {canViewProfitAndCost && (
                <div className="bg-white p-3 rounded-xl border border-amber-200/80">
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    Consignment Supplier Cost
                  </div>
                  <div className="text-base font-black text-slate-800 font-mono mt-0.5">
                    {formatBHD(consignmentMetrics.periodConsignmentSupplierCost)}
                  </div>
                </div>
              )}
              {canProfitAnalysis && (
                <div className="bg-white p-3 rounded-xl border border-emerald-200">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">
                    Consignment Profit
                  </div>
                  <div className="text-base font-black text-emerald-600 font-mono mt-0.5">
                    {formatBHD(consignmentMetrics.periodConsignmentProfit)}
                  </div>
                </div>
              )}
              <div className="bg-white p-3 rounded-xl border border-amber-200/80">
                <div className="text-[10px] font-bold uppercase text-amber-700">
                  Consignment Stock (Unsold)
                </div>
                <div className="text-base font-black text-amber-600 font-mono mt-0.5">
                  {consignmentMetrics.currentConsignmentStockQty} pcs
                </div>
              </div>
              <div className="bg-white p-3 rounded-xl border border-rose-200">
                <div className="text-[10px] font-bold uppercase text-rose-700">
                  Consignment Supplier Payable
                </div>
                <div className="text-base font-black text-rose-600 font-mono mt-0.5">
                  {formatBHD(consignmentMetrics.currentConsignmentSupplierPayable)}
                </div>
              </div>
            </div>
          </div>

          {/* Card / POS Settlement & Bank Deposit Tracker */}
          <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-4.5 rounded-2xl shadow-xs border border-indigo-900/60 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-600/30 border border-indigo-400/30 flex items-center justify-center shrink-0">
                  <CreditCard className="w-5 h-5 text-indigo-300" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-white flex items-center gap-2">
                    <span>Card / POS Settlement &amp; Bank Deposits</span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/20">
                      {cardSettlementMetrics.count} Card Sale{cardSettlementMetrics.count === 1 ? '' : 's'}
                    </span>
                  </h4>
                  <p className="text-[11px] text-indigo-200/80 mt-0.5">
                    {dateBasis === 'accounting_date'
                      ? 'Financial Attribution: Bank Settlement Date (reconciled against bank deposit date)'
                      : 'Financial Attribution: Actual Transaction Sale Date (audit trail)'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] text-indigo-200">Basis:</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md font-mono ${
                  dateBasis === 'accounting_date'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-700 text-slate-200'
                }`}>
                  {dateBasis === 'accounting_date' ? 'Settlement Date' : 'Sale Date'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <div className="text-[10px] uppercase font-bold text-indigo-300 tracking-wider">
                  Gross Card Volume
                </div>
                <div className="text-xl font-black font-mono text-white mt-0.5">
                  {formatBHD(cardSettlementMetrics.totalGross)}
                </div>
                <div className="text-[10px] text-indigo-200/70 mt-0.5">Customer payments via debit/credit</div>
              </div>

              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <div className="text-[10px] uppercase font-bold text-rose-300 tracking-wider">
                  Card POS Fees Deducted
                </div>
                <div className="text-xl font-black font-mono text-rose-300 mt-0.5">
                  -{formatBHD(cardSettlementMetrics.totalFees)}
                </div>
                <div className="text-[10px] text-indigo-200/70 mt-0.5">Terminal surcharge deducted once</div>
              </div>

              <div className="bg-white/5 rounded-xl p-3 border border-white/10">
                <div className="text-[10px] uppercase font-bold text-emerald-300 tracking-wider">
                  Expected Bank Settlement
                </div>
                <div className="text-xl font-black font-mono text-emerald-300 mt-0.5">
                  {formatBHD(cardSettlementMetrics.expectedSettlement)}
                </div>
                <div className="text-[10px] text-indigo-200/70 mt-0.5">Expected net bank account credit</div>
              </div>
            </div>

            <p className="text-[10px] text-indigo-300/80 pt-0.5 leading-tight">
              Accounting Rule: Card fees are deducted exactly once from recognized net revenue and profit. Original sale dates and stock deductions are permanently preserved on the actual transaction date.
            </p>
          </div>

          {/* Banner to switch to full charts */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-cyan-50/70 p-3.5 rounded-2xl border border-cyan-200 text-xs">
            <div className="flex items-center gap-2.5 text-cyan-950">
              <BarChart3 className="w-5 h-5 text-cyan-700 shrink-0" />
              <span>
                Want visual graphs? Explore interactive <strong>Revenue vs COGS</strong>, <strong>Category &amp; Payment Donut charts</strong>, <strong>Expenses</strong>, <strong>Purchases vs Sales</strong>, and <strong>Due Balances</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveReport('analytics')}
              className="px-3.5 py-1.5 bg-white hover:bg-cyan-100 text-cyan-800 font-bold border border-cyan-300 rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-2xs shrink-0 self-start sm:self-auto"
            >
              <span>Open Analytics &amp; Charts</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Breakdown Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Category Contribution */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600" />
                  <span>Revenue Breakdown by Category</span>
                </h3>
                <span className="text-[11px] font-semibold text-slate-400">Period Total: {formatBHD(totalRevenue)}</span>
              </div>

              <div className="space-y-3">
                {[
                  { id: 'phones', label: 'Mobile Phones (Handsets)', color: 'bg-purple-600' },
                  { id: 'accessories', label: 'Accessories (Chargers, Cables, Cases)', color: 'bg-blue-600' },
                  { id: 'spare_parts', label: 'Spare Parts (Screens, Batteries)', color: 'bg-amber-600' },
                  { id: 'services', label: 'Repair & Service Labor', color: 'bg-emerald-600' },
                ].map((cat) => {
                  const rev = categoryStats[cat.id]?.revenue || 0;
                  const count = categoryStats[cat.id]?.count || 0;
                  const pct = totalRevenue > 0 ? ((rev / totalRevenue) * 100).toFixed(0) : '0';

                  return (
                    <div key={cat.id} className="space-y-1 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span className="text-slate-800">{cat.label} ({count} pcs)</span>
                        <span className="font-mono font-bold text-slate-900">
                          {formatBHD(rev)} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div className={`${cat.color} h-2 rounded-full transition-all duration-300`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Payment Channels Breakdown */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-emerald-600" />
                  <span>Payment Methods Received (Bahrain)</span>
                </h3>
                <span className="text-[11px] font-semibold text-slate-400">Period Total: {formatBHD(totalRevenue)}</span>
              </div>

              <div className="space-y-3">
                {[
                  { id: 'benefit_pay', label: 'BenefitPay (Bahrain QR / Mobile IBAN)', color: 'bg-rose-600', val: paymentStats.benefit_pay },
                  { id: 'cash', label: 'Cash in Shop Till', color: 'bg-emerald-600', val: paymentStats.cash },
                  { id: 'card', label: 'Debit / Credit POS Terminal', color: 'bg-blue-600', val: paymentStats.card },
                  { id: 'customer_advance', label: 'Customer Advance Applied', color: 'bg-indigo-600', val: paymentStats.customer_advance || 0 },
                  { id: 'customer_credit', label: 'Customer Account Credit / Due', color: 'bg-amber-600', val: paymentStats.customer_credit },
                ].map((pm) => {
                  const pct = totalRevenue > 0 ? ((pm.val / totalRevenue) * 100).toFixed(0) : '0';
                  return (
                    <div key={pm.id} className="space-y-1 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span className="text-slate-800">{pm.label}</span>
                        <span className="font-mono font-bold text-slate-900">
                          {formatBHD(pm.val)} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div className={`${pm.color} h-2 rounded-full transition-all duration-300`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Period Sales & Repair Invoices Ledger Table */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <span>Sales &amp; Repair Invoices Ledger ({finalSales.length})</span>
              </h3>
              <span className="text-[11px] font-semibold text-slate-500">
                Includes POS Sales &amp; Handed-over Repair Invoices
              </span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    <th className="p-2.5">Invoice No</th>
                    <th className="p-2.5">Type / Ref</th>
                    <th className="p-2.5">Date &amp; Time</th>
                    <th className="p-2.5">Customer</th>
                    <th className="p-2.5 text-right">Total</th>
                    <th className="p-2.5 text-right">Cost</th>
                    <th className="p-2.5 text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {finalSales.map((s) => {
                    const cost = getSaleCost(s);
                    const profit = getSaleProfit(s);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="p-2.5 font-mono font-bold text-blue-700">{s.invoiceNumber}</td>
                        <td className="p-2.5">
                          {s.invoiceType === 'repair' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-purple-100 text-purple-800 border border-purple-200">
                              REPAIR {s.repairTicketNumber ? `• ${s.repairTicketNumber}` : ''}
                            </span>
                          ) : (
                            <div className="inline-flex flex-wrap items-center gap-1">
                              <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200">
                                POS SALE
                              </span>
                              {(s.items || []).some((it) => it.stockType === 'consignment') && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-300">
                                  CONSIGNMENT
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 font-mono text-[11px] text-slate-500">
                          <div>{formatDateTime12h(s.date || s.createdAt || '')}</div>
                          {s.paymentMethod === 'card' && (
                            <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                              <Calendar className="w-2.5 h-2.5 text-indigo-600" />
                              <span>Settled: {s.settlementDate || (s.date ? s.date.split(' ')[0] : 'Same Day')}</span>
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 font-semibold text-slate-800">{s.customerName}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-slate-900">
                          <div>{formatBHD(s.grandTotal)}</div>
                          {s.paymentMethod === 'card' && Boolean(s.cardFeeAmount && s.cardFeeAmount > 0) && (
                            <div className="text-[10px] font-mono text-rose-600 font-normal">
                              Fee: -{formatBHD(s.cardFeeAmount)}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-right font-mono text-slate-600">
                          {formatBHD(cost)}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-emerald-700">
                          <div>{formatBHD(profit)}</div>
                          {s.paymentMethod === 'card' && Boolean(s.cardFeeAmount && s.cardFeeAmount > 0) && (
                            <div className="text-[9px] font-sans text-slate-400 font-normal">
                              (Net of fee)
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {finalSales.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400">
                        No sales or completed repair invoices in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Purchases Report Section */}
      {activeReport === 'purchases' && (
        <PurchasesReportSection
          purchases={filteredPurchases}
          periodLabel={periodLabel}
          allTimeSupplierDue={allTimeSupplierDue}
          formatBHD={formatBHD}
        />
      )}

      {/* Inventory Report Section */}
      {activeReport === 'inventory' && (
        <div className="space-y-4">
          <div className="bg-amber-50/50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="font-bold text-amber-900">
                Separated Supplier Consignment Stock:{' '}
              </span>
              <span className="text-amber-800">
                {consignmentMetrics.currentConsignmentStockQty} unsold pcs across{' '}
                {consignmentMetrics.totalConsignmentItems} consignment line(s) • Current Supplier Payable:{' '}
                <strong>{formatBHD(consignmentMetrics.currentConsignmentSupplierPayable)}</strong> (Excluded from Shop-Owned Inventory Valuation below)
              </span>
            </div>
          </div>
          <InventoryReportSection
            products={state.products || []}
            formatBHD={formatBHD}
          />
        </div>
      )}

      {/* Customer Due Report Section */}
      {activeReport === 'customer_due' && (
        <CustomerDueReportSection
          customers={state.customers || []}
          sales={state.sales || []}
          periodLabel={periodLabel}
          isDateInPeriod={isDateInPeriod}
          formatBHD={formatBHD}
        />
      )}

      {/* Supplier Due Report Section */}
      {activeReport === 'supplier_due' && (
        <SupplierDueReportSection
          suppliers={state.suppliers || []}
          purchases={state.purchases || []}
          periodLabel={periodLabel}
          isDateInPeriod={isDateInPeriod}
          formatBHD={formatBHD}
        />
      )}

      {/* Repairs Report Section */}
      {activeReport === 'repairs' && (
        <RepairsReportSection
          repairs={state.repairs || []}
          periodLabel={periodLabel}
          isDateInPeriod={isDateInPeriod}
          formatBHD={formatBHD}
        />
      )}

      {/* IMEI Report Section */}
      {activeReport === 'imei' && (
        <IMEIReportSection
          imeiList={imeiRecords}
          periodLabel={periodLabel}
          isDateInPeriod={isDateInPeriod}
          formatBHD={formatBHD}
        />
      )}

      {/* Print Report Modal (A4-ready with Save as PDF) */}
      <PrintReportModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        periodLabel={periodLabel}
        dateFilter={dateFilter}
        customStartDate={customStartDate}
        customEndDate={customEndDate}
        searchFilter={searchFilter}
        activeReportTab={activeReport}
        sales={finalSales}
        expenses={finalExpenses}
        purchases={finalPurchases}
        customers={state.customers || []}
        suppliers={state.suppliers || []}
        repairs={state.repairs || []}
        products={state.products || []}
        imeiRecords={imeiRecords}
      />
    </div>
  );
};

