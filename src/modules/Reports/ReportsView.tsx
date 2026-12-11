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
  Banknote,
  Building2,
  FileCheck2,
  ArrowLeftRight,
  Tag,
  Receipt,
  Scale,
  FileSpreadsheet,
  UserCheck,
  BookOpen,
  Warehouse,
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
import { CreditNote } from '../../types';
import { AnalyticsChartsSection } from './components/AnalyticsChartsSection';
import { PrintReportModal } from './components/PrintReportModal';
import { PurchasesReportSection } from './components/PurchasesReportSection';
import { InventoryReportSection } from './components/InventoryReportSection';
import { CustomerDueReportSection } from './components/CustomerDueReportSection';
import { SupplierDueReportSection } from './components/SupplierDueReportSection';
import { RepairsReportSection } from './components/RepairsReportSection';
import { IMEIReportSection } from './components/IMEIReportSection';
import { BalanceSheetSection } from './components/BalanceSheetSection';
import { CashBankReportsSection } from './components/CashBankReportsSection';
import { ProfitAndStockReportsSection } from './components/ProfitAndStockReportsSection';
import { PartyLedgerKhataSection } from './components/PartyLedgerKhataSection';
import { MultiGodownValuationSection } from './components/MultiGodownValuationSection';
import { GodownReportSection } from './components/GodownReportSection';
import {
  resolveReportDateRange,
  computeCashFlowReport,
  computeBankAccountReport,
  computePaymentReconciliationReport,
  computeChequePdcReport,
  computeItemWiseProfitReport,
  computeStockMovementReport,
  computeInventoryValuationAsOfDate,
  computeDiscountReport,
  computeTaxAndExpenseSummary,
  computeBalanceSheetAsOfDate,
} from '../../utils/financialReportsEngine';
import {
  downloadReportPdf,
  exportReportToExcel,
} from '../../utils/universalReportExporter';

export type ReportDateFilter =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'all'
  | 'custom';

export type ActiveReportTab =
  | 'analytics'
  | 'sales'
  | 'purchases'
  | 'inventory'
  | 'customer_due'
  | 'supplier_due'
  | 'repairs'
  | 'imei'
  | 'cash_flow'
  | 'bank_accounts'
  | 'payment_reconciliation'
  | 'cheques_pdc'
  | 'item_profit'
  | 'staff_profit'
  | 'stock_movement'
  | 'inventory_valuation'
  | 'discounts'
  | 'tax_expense'
  | 'balance_sheet'
  | 'party_ledger'
  | 'godown_valuation_dead_stock'
  | 'godown_reports';

interface ReportsViewProps {
  initialTab?: ActiveReportTab;
  initialLocationId?: string;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  initialTab,
  initialLocationId,
}) => {
  const { state, storage, activeUser } = useStorage();
  const canAdvancedReports = storage.hasFeatureAccess('special.advanced_reports');
  const canViewProfitAndCost = storage.hasSpecialPermission('viewProfitAndCost');
  const canManageSettings = storage.hasSpecialPermission('modifyShopSettings') || storage.getUserPermissions(activeUser).isAdmin || storage.getUserPermissions(activeUser).isSuperAdmin;
  const canProfitAnalysis =
    storage.hasFeatureAccess('special.profit_analysis') && canViewProfitAndCost;
  const canExportCsv =
    canAdvancedReports || storage.hasFeatureAccess('action.bulk_catalog_export');

  const currentShopId = state.activeShopId || 'branch_1';
  const shopSettings = storage.getShopSettings(currentShopId);
  const shopName = shopSettings?.storeName || shopSettings?.shopName || 'QUICK BILL';

  const allowedReportTabs = useMemo(() => {
    const allTabs: ActiveReportTab[] = [
      ...(canAdvancedReports ? (['analytics'] as ActiveReportTab[]) : []),
      'sales',
      'purchases',
      'inventory',
      'customer_due',
      'supplier_due',
      'party_ledger',
      'godown_reports',
      'godown_valuation_dead_stock',
      'repairs',
      'imei',
      'cash_flow',
      'bank_accounts',
      'payment_reconciliation',
      'cheques_pdc',
      ...(canViewProfitAndCost ? (['item_profit', 'staff_profit'] as ActiveReportTab[]) : []),
      'stock_movement',
      'inventory_valuation',
      'discounts',
      'tax_expense',
      ...(canViewProfitAndCost ? (['balance_sheet'] as ActiveReportTab[]) : []),
    ];
    const filtered = allTabs.filter((t) => storage.isTabAllowed('reports', t));
    return filtered.length > 0
      ? filtered
      : ([canAdvancedReports ? 'analytics' : 'sales'] as ActiveReportTab[]);
  }, [canAdvancedReports, canViewProfitAndCost, storage, state.users, state.custom_roles]);

  const [activeReport, setActiveReport] = useState<ActiveReportTab>(() => {
    if (initialTab && allowedReportTabs.includes(initialTab)) {
      return initialTab;
    }
    return allowedReportTabs[0] || (canAdvancedReports ? 'analytics' : 'sales');
  });

  useEffect(() => {
    if (initialTab && allowedReportTabs.includes(initialTab)) {
      setActiveReport(initialTab);
    }
  }, [initialTab, initialLocationId]);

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
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('all');
  const [asOfDate, setAsOfDate] = useState<string>(() => new Date().toISOString().slice(0, 10));

  // Date helpers & dynamic active period labeling (including Yesterday & Last Month)
  const {
    todayStr,
    startOfWeekStr,
    endOfWeekStr,
    thisMonthStr,
    thisYearStr,
    resolvedStartDate,
    resolvedEndDate,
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

    const startOfWeekDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const startOfWeekStr = formatLocalDate(startOfWeekDate);
    const endOfWeekDate = new Date(startOfWeekDate.getFullYear(), startOfWeekDate.getMonth(), startOfWeekDate.getDate() + 6);
    const endOfWeekStr = formatLocalDate(endOfWeekDate);

    const resolved = resolveReportDateRange(dateFilter, customStartDate, customEndDate, todayStr);

    let label = resolved.label;
    if (dateFilter === 'this_week') {
      label = `This Week (${startOfWeekStr} to ${endOfWeekStr})`;
    } else if (dateFilter === 'this_month') {
      const monthName = now.toLocaleString('default', { month: 'long', year: 'numeric' });
      label = `This Month (${monthName})`;
    } else if (dateFilter === 'last_month') {
      const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const monthName = prev.toLocaleString('default', { month: 'long', year: 'numeric' });
      label = `Last Month (${monthName})`;
    }

    return {
      todayStr,
      startOfWeekStr,
      endOfWeekStr,
      thisMonthStr,
      thisYearStr,
      resolvedStartDate: dateFilter === 'this_week' ? startOfWeekStr : resolved.startDate,
      resolvedEndDate: dateFilter === 'this_week' ? endOfWeekStr : resolved.endDate,
      periodLabel: label,
    };
  }, [dateFilter, customStartDate, customEndDate]);

  // Unified helper to test whether a given date falls within the active period
  const isDateInPeriod = (dateVal: string | undefined): boolean => {
    if (dateFilter === 'all') return true;
    if (!dateVal) return false;
    const d = dateVal.trim().split('T')[0].split(' ')[0].slice(0, 10);
    if (!d) return false;

    if (resolvedStartDate && d < resolvedStartDate) return false;
    if (resolvedEndDate && d > resolvedEndDate) return false;
    return true;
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

  // Credit Notes recorded inside the active period (deducted from that period's sales & profits)
  const periodCreditNotes = useMemo<CreditNote[]>(() => {
    return storage.getCreditNotes(currentShopId).filter((cn) => isDateInPeriod(cn.date || cn.createdAt));
  }, [state.credit_notes, currentShopId, storage, dateFilter, customStartDate, customEndDate, todayStr, startOfWeekStr, endOfWeekStr, thisMonthStr, thisYearStr]);

  const finalCreditNotes = useMemo(() => {
    if (!searchQuery) return periodCreditNotes;
    return periodCreditNotes.filter(
      (cn) =>
        (cn.creditNoteNumber || '').toLowerCase().includes(searchQuery) ||
        (cn.customerName || '').toLowerCase().includes(searchQuery) ||
        (cn.invoiceNumber || '').toLowerCase().includes(searchQuery) ||
        (cn.reason || '').toLowerCase().includes(searchQuery)
    );
  }, [periodCreditNotes, searchQuery]);

  const periodCreditNotesTotal = useMemo(() => {
    return Number(periodCreditNotes.reduce((acc, cn) => acc + (Number(cn.amount) || 0), 0).toFixed(3));
  }, [periodCreditNotes]);

  // 4. Core Financial Calculations for the SAME period (Sales + Completed/Received Repairs & P&L)
  // Shop Total Sales includes full normal sales + ONLY consignment profit (never full consignment sale amount)
  // Minus Credit Notes issued for that exact period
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

  const grossTotalRevenue = Number((productSalesRevenue + repairRevenue).toFixed(3));
  const totalRevenue = Number(Math.max(0, grossTotalRevenue - periodCreditNotesTotal).toFixed(3));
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

  const engineDateBasis = dateBasis === 'accounting_date' ? 'settlement_date' : 'sale_date';

  // Specialized Financial Engine Reports (computed lazily for active tab)
  const cashFlowResult = useMemo(
    () =>
      activeReport === 'cash_flow'
        ? computeCashFlowReport({
            sales: state.sales || [],
            purchases: state.purchases || [],
            expenses: state.expenses || [],
            payments: state.payments || [],
            repairs: state.repairs || [],
            salesmen: state.salesmen || [],
            cashHandovers: state.cash_handovers || [],
            customerAdvances: state.customer_advances || [],
            supplierAdvances: state.supplier_advances || [],
            businessPayments: state.business_payments || [],
            staffCommissionPayments: state.staff_commission_payments || [],
            settings: shopSettings,
            shopId: currentShopId,
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            periodLabel,
          })
        : undefined,
    [activeReport, state, shopSettings, currentShopId, resolvedStartDate, resolvedEndDate, periodLabel]
  );

  const bankResult = useMemo(
    () =>
      activeReport === 'bank_accounts'
        ? computeBankAccountReport({
            bankAccounts: state.bank_accounts || [],
            sales: state.sales || [],
            purchases: state.purchases || [],
            expenses: state.expenses || [],
            payments: state.payments || [],
            repairs: state.repairs || [],
            cheques: state.cheques || [],
            customerAdvances: state.customer_advances || [],
            supplierAdvances: state.supplier_advances || [],
            businessPayments: state.business_payments || [],
            staffCommissionPayments: state.staff_commission_payments || [],
            settings: shopSettings,
            shopId: currentShopId,
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            periodLabel,
            selectedBankAccountId,
            dateBasis: engineDateBasis,
          })
        : undefined,
    [activeReport, state, shopSettings, currentShopId, resolvedStartDate, resolvedEndDate, periodLabel, selectedBankAccountId, engineDateBasis]
  );

  const paymentReconResult = useMemo(
    () =>
      activeReport === 'payment_reconciliation'
        ? computePaymentReconciliationReport({
            sales: state.sales || [],
            payments: state.payments || [],
            cheques: state.cheques || [],
            businessPayments: state.business_payments || [],
            shopId: currentShopId,
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            periodLabel,
            dateBasis: engineDateBasis,
          })
        : undefined,
    [activeReport, state.sales, state.payments, state.cheques, state.business_payments, currentShopId, resolvedStartDate, resolvedEndDate, periodLabel, engineDateBasis]
  );

  const chequeResult = useMemo(
    () =>
      activeReport === 'cheques_pdc'
        ? computeChequePdcReport({
            cheques: state.cheques || [],
            shopId: currentShopId,
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            periodLabel,
          })
        : undefined,
    [activeReport, state.cheques, currentShopId, resolvedStartDate, resolvedEndDate, periodLabel]
  );

  const itemProfitResult = useMemo(
    () =>
      activeReport === 'item_profit'
        ? computeItemWiseProfitReport({
            sales: state.sales || [],
            products: state.products || [],
            shopId: currentShopId,
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            periodLabel,
            dateBasis: engineDateBasis,
          })
        : undefined,
    [activeReport, state.sales, state.products, currentShopId, resolvedStartDate, resolvedEndDate, periodLabel, engineDateBasis]
  );

  const stockMovementResult = useMemo(
    () =>
      activeReport === 'stock_movement'
        ? computeStockMovementReport({
            products: state.products || [],
            stockMovements: state.stock_movements || [],
            consignmentBatches: state.consignment_batches || [],
            shopId: currentShopId,
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            periodLabel,
          })
        : undefined,
    [activeReport, state.products, state.stock_movements, state.consignment_batches, currentShopId, resolvedStartDate, resolvedEndDate, periodLabel]
  );

  const valuationResult = useMemo(
    () =>
      activeReport === 'inventory_valuation'
        ? computeInventoryValuationAsOfDate({
            products: state.products || [],
            stockMovements: state.stock_movements || [],
            consignmentBatches: state.consignment_batches || [],
            consignmentSales: state.consignment_sales || [],
            shopId: currentShopId,
            asOfDate,
          })
        : undefined,
    [activeReport, state.products, state.stock_movements, state.consignment_batches, state.consignment_sales, currentShopId, asOfDate]
  );

  const discountResult = useMemo(
    () =>
      activeReport === 'discounts'
        ? computeDiscountReport({
            sales: state.sales || [],
            shopId: currentShopId,
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            periodLabel,
          })
        : undefined,
    [activeReport, state.sales, currentShopId, resolvedStartDate, resolvedEndDate, periodLabel]
  );

  const taxExpenseResult = useMemo(
    () =>
      activeReport === 'tax_expense'
        ? computeTaxAndExpenseSummary({
            expenses: state.expenses || [],
            sales: state.sales || [],
            shopId: currentShopId,
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            periodLabel,
          })
        : undefined,
    [activeReport, state.expenses, state.sales, currentShopId, resolvedStartDate, resolvedEndDate, periodLabel]
  );

  const orphanedSummary = useMemo(
    () =>
      activeReport === 'balance_sheet'
        ? storage.getOrphanedFinancialEntriesSummary(currentShopId)
        : undefined,
    [activeReport, state, currentShopId, storage]
  );

  const balanceSheetResult = useMemo(
    () =>
      activeReport === 'balance_sheet'
        ? computeBalanceSheetAsOfDate({
            sales: state.sales || [],
            purchases: state.purchases || [],
            products: state.products || [],
            customers: state.customers || [],
            suppliers: state.suppliers || [],
            expenses: state.expenses || [],
            payments: state.payments || [],
            repairs: state.repairs || [],
            salesmen: state.salesmen || [],
            cashHandovers: state.cash_handovers || [],
            bankAccounts: state.bank_accounts || [],
            cheques: state.cheques || [],
            stockMovements: state.stock_movements || [],
            customerAdvances: state.customer_advances || [],
            businessPayments: state.business_payments || [],
            staffCommissionPayments: state.staff_commission_payments || [],
            consignmentBatches: state.consignment_batches || [],
            consignmentSales: state.consignment_sales || [],
            settings: shopSettings,
            shopId: currentShopId,
            asOfDate,
          })
        : undefined,
    [activeReport, state, shopSettings, currentShopId, asOfDate]
  );

  // Unified multi-sheet Excel (.xlsx) Export for active report (exports ALL filtered records)
  const exportActiveExcel = () => {
    const fileSuffix =
      dateFilter === 'custom' && (customStartDate || customEndDate)
        ? `${customStartDate || 'start'}_to_${customEndDate || 'end'}`
        : dateFilter;

    if (activeReport === 'sales' || activeReport === 'analytics') {
      exportReportToExcel({
        fileName: `Sales_PnL_Report_${dateBasis}_${fileSuffix}.xlsx`,
        reportTitle: 'SALES & PROFITABILITY (P&L) REPORT',
        shopName,
        shopAddress: shopSettings?.address || shopSettings?.location,
        shopPhone: shopSettings?.phone,
        shopCr: shopSettings?.crNumber,
        shopVat: shopSettings?.vatNumber,
        periodLabel,
        summaryRows: [
          { label: 'Gross Sales Revenue (BHD)', value: grossTotalRevenue },
          ...(periodCreditNotesTotal > 0 ? [{ label: 'Credit Notes Deducted (BHD)', value: -periodCreditNotesTotal }] : []),
          { label: 'Recognized Net Sales (BHD)', value: totalRevenue },
          ...(canViewProfitAndCost ? [{ label: 'COGS (BHD)', value: totalCost }, { label: 'Gross Profit (BHD)', value: grossProfit }, { label: 'Period Expenses (BHD)', value: periodExpenses }, { label: 'Net Profit (BHD)', value: netProfit }] : []),
        ],
        sheets: [
          {
            sheetName: 'Sales Ledger',
            title: `All Filtered Sales (${finalSales.length} Records)`,
            headers: canViewProfitAndCost
              ? ['Invoice No', 'Sale Date', 'Settlement Date', 'Customer', 'Payment Method', 'Grand Total', 'Card Fee', 'Net Sales', 'Cost', 'Profit', 'Paid', 'Due']
              : ['Invoice No', 'Sale Date', 'Settlement Date', 'Customer', 'Payment Method', 'Grand Total', 'Card Fee', 'Net Sales', 'Paid', 'Due'],
            rows: finalSales.map((s) =>
              canViewProfitAndCost
                ? [s.invoiceNumber, formatDateTime12h(s.date || s.createdAt), s.settlementDate || '', s.customerName, s.paymentMethod, s.grandTotal, s.cardFeeAmount || 0, s.netSalesAmount ?? s.grandTotal, getSaleCost(s), getSaleProfit(s), s.paidAmount, s.dueAmount]
                : [s.invoiceNumber, formatDateTime12h(s.date || s.createdAt), s.settlementDate || '', s.customerName, s.paymentMethod, s.grandTotal, s.cardFeeAmount || 0, s.netSalesAmount ?? s.grandTotal, s.paidAmount, s.dueAmount]
            ),
          },
          ...(finalCreditNotes.length > 0
            ? [
                {
                  sheetName: 'Credit Notes',
                  title: `Period Credit Notes (${finalCreditNotes.length} Records)`,
                  headers: ['CN Number', 'Date', 'Customer', 'Ref Invoice', 'Reason', 'Notes', 'Credit Amount (BHD)'],
                  rows: finalCreditNotes.map((cn) => [
                    cn.creditNoteNumber,
                    (cn.date || cn.createdAt || '').slice(0, 10),
                    cn.customerName || 'Walk-in / General',
                    cn.invoiceNumber || '-',
                    cn.reason || '',
                    cn.notes || '',
                    -(Number(cn.amount) || 0),
                  ]),
                },
              ]
            : []),
        ],
      });
    } else if (activeReport === 'purchases') {
      exportReportToExcel({
        fileName: `Purchases_Report_${fileSuffix}.xlsx`,
        reportTitle: 'PURCHASE ORDERS REPORT',
        shopName,
        shopAddress: shopSettings?.address || shopSettings?.location,
        shopCr: shopSettings?.crNumber,
        shopVat: shopSettings?.vatNumber,
        periodLabel,
        sheets: [
          {
            sheetName: 'Purchases',
            title: `Filtered Purchases (${finalPurchases.length} Orders)`,
            headers: ['PO Number', 'Supplier Invoice', 'Date', 'Supplier', 'Grand Total', 'Paid', 'Due', 'Status', 'Method'],
            rows: finalPurchases.map((p) => [
              p.purchaseNumber,
              p.supplierInvoiceNo || '',
              formatDateTime12h(p.date || p.createdAt),
              p.supplierName || p.supplier || '',
              p.grandTotal,
              p.paidAmount || 0,
              p.dueAmount || 0,
              p.paymentStatus,
              p.paymentMethod || '',
            ]),
          },
        ],
      });
    } else if (activeReport === 'customer_due') {
      const custRows = (state.customers || []).filter(
        (c) =>
          !searchQuery ||
          c.name.toLowerCase().includes(searchQuery) ||
          (c.phone && c.phone.includes(searchQuery))
      );
      exportReportToExcel({
        fileName: `Customer_Due_Report_${fileSuffix}.xlsx`,
        reportTitle: 'CUSTOMER RECEIVABLES & DUE REPORT',
        shopName,
        periodLabel,
        sheets: [
          {
            sheetName: 'Customer Dues',
            headers: ['Customer Name', 'Phone', 'CPR', 'Total Purchases', 'Total Paid', 'Current Due', 'Advance Balance'],
            rows: custRows.map((c) => [
              c.name,
              c.phone || '',
              c.cprNumber || '',
              c.totalPurchases || 0,
              c.totalPaid || 0,
              c.dueBalance ?? c.balanceDue ?? 0,
              c.advanceBalance || 0,
            ]),
          },
        ],
      });
    } else if (activeReport === 'supplier_due') {
      const suppRows = (state.suppliers || []).filter(
        (s) =>
          !searchQuery ||
          (s.companyName || '').toLowerCase().includes(searchQuery) ||
          (s.phone && s.phone.includes(searchQuery))
      );
      exportReportToExcel({
        fileName: `Supplier_Due_Report_${fileSuffix}.xlsx`,
        reportTitle: 'SUPPLIER PAYABLES & DUE REPORT',
        shopName,
        periodLabel,
        sheets: [
          {
            sheetName: 'Supplier Dues',
            headers: ['Supplier Company', 'Contact', 'Phone', 'TRN', 'Total Purchased', 'Current Due'],
            rows: suppRows.map((s) => [
              s.companyName,
              s.contactPerson || '',
              s.phone || '',
              s.vatNumber || '',
              s.totalPurchases || s.totalPurchased || 0,
              s.dueBalance ?? s.balanceDue ?? 0,
            ]),
          },
        ],
      });
    } else if (activeReport === 'repairs') {
      const pReps = (state.repairs || []).filter((r) => isDateInPeriod(r.receivedDate || r.createdAt || ''));
      exportReportToExcel({
        fileName: `Repairs_Report_${fileSuffix}.xlsx`,
        reportTitle: 'REPAIR WORKSHOP REPORT',
        shopName,
        periodLabel,
        sheets: [
          {
            sheetName: 'Repairs',
            headers: ['Ticket No.', 'Received Date', 'Customer', 'Device', 'Technician', 'Status', 'Total Billed', 'Advance Paid', 'Balance Due'],
            rows: pReps.map((r) => [
              r.ticketNumber,
              formatDateTime12h(r.receivedDate || r.createdAt || ''),
              r.customerName,
              `${r.deviceBrand} ${r.deviceModel}`,
              r.technicianName,
              r.status,
              r.finalCost || r.estimatedCost || 0,
              r.advancePaid || 0,
              r.balanceDue || 0,
            ]),
          },
        ],
      });
    } else if (activeReport === 'imei') {
      exportReportToExcel({
        fileName: `IMEI_Report_${fileSuffix}.xlsx`,
        reportTitle: 'IMEI TRACKING REPORT',
        shopName,
        periodLabel,
        sheets: [
          {
            sheetName: 'IMEI Register',
            headers: ['IMEI 1', 'Brand', 'Model', 'Storage', 'Color', 'Status', 'Supplier', 'Purchase Date', 'Sold Invoice', 'Sold Price'],
            rows: imeiRecords.map((it) => [
              it.imei1,
              it.brand,
              it.model,
              it.storage || '',
              it.color || '',
              it.status,
              it.supplier || '',
              it.purchaseDate || '',
              it.soldInvoiceNo || '',
              it.soldPrice ?? it.sellingPrice ?? 0,
            ]),
          },
        ],
      });
    } else if (activeReport === 'inventory') {
      exportReportToExcel({
        fileName: `Inventory_Report_${fileSuffix}.xlsx`,
        reportTitle: 'CURRENT INVENTORY VALUATION REPORT',
        shopName,
        periodLabel: 'Current Catalog Snapshot',
        sheets: [
          {
            sheetName: 'Inventory',
            headers: canViewProfitAndCost
              ? ['Product Name', 'SKU', 'Barcode', 'Category', 'Stock', 'Cost Price', 'Selling Price', 'Total Cost', 'Total Retail']
              : ['Product Name', 'SKU', 'Barcode', 'Category', 'Stock', 'Selling Price', 'Total Retail'],
            rows: (state.products || []).map((p) => {
              const stk = p.stock ?? p.quantity ?? 0;
              const cst = p.costPrice ?? p.purchasePrice ?? 0;
              const sell = p.sellingPrice ?? 0;
              return canViewProfitAndCost
                ? [p.name, p.sku || '', p.barcode || '', p.category || '', stk, cst, sell, cst * stk, sell * stk]
                : [p.name, p.sku || '', p.barcode || '', p.category || '', stk, sell, sell * stk];
            }),
          },
        ],
      });
    }
  };

  // Direct A4 PDF download for active report
  const handleDownloadActivePdf = async () => {
    if (isExportingPdf) return;
    const specializedTabs: ActiveReportTab[] = [
      'cash_flow',
      'bank_accounts',
      'payment_reconciliation',
      'cheques_pdc',
      'item_profit',
      'staff_profit',
      'stock_movement',
      'inventory_valuation',
      'discounts',
      'tax_expense',
      'balance_sheet',
      'party_ledger',
      'godown_valuation_dead_stock',
    ];
    if (specializedTabs.includes(activeReport)) {
      // Specialized tabs have their own top-bar Download PDF (A4) button; also fallback cleanly for Sales/Analytics/Operational tabs below
      if (activeReport === 'balance_sheet' && balanceSheetResult) {
        setIsExportingPdf(true);
        try {
          await downloadReportPdf({
            fileName: `Balance_Sheet_${balanceSheetResult.asOfDate}.pdf`,
            title: 'STATEMENT OF FINANCIAL POSITION (BALANCE SHEET)',
            periodLabel: `As of ${balanceSheetResult.asOfDate}`,
            settings: shopSettings,
            shopName,
            sections: [
              {
                title: 'Balance Sheet Summary',
                columns: [
                  { key: 'sec', label: 'Section', widthRatio: 1.0 },
                  { key: 'acc', label: 'Account', widthRatio: 2.2, bold: true },
                  { key: 'amt', label: 'Amount (BHD)', align: 'right', widthRatio: 1.0, bold: true },
                ],
                rows: [
                  ...balanceSheetResult.assets.map((a) => ({ sec: 'Assets', acc: a.label, amt: a.amount.toFixed(3) })),
                  ...balanceSheetResult.liabilities.map((l) => ({ sec: 'Liabilities', acc: l.label, amt: l.amount.toFixed(3) })),
                  ...balanceSheetResult.equity.map((eq) => ({ sec: 'Equity', acc: eq.label, amt: eq.amount.toFixed(3) })),
                ],
              },
            ],
          });
        } finally {
          setIsExportingPdf(false);
        }
      }
      return;
    }

    setIsExportingPdf(true);
    try {
      if (activeReport === 'sales' || activeReport === 'analytics') {
        await downloadReportPdf({
          fileName: `Sales_PnL_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
          title: 'SALES & PROFITABILITY (P&L) REPORT',
          subtitle: `Attribution: ${dateBasis === 'accounting_date' ? 'Settlement Date' : 'Actual Sale Date'} • ${finalSales.length} Invoices`,
          periodLabel,
          settings: shopSettings,
          shopName,
          orientation: 'landscape',
          summaryCards: [
            {
              label: 'Recognized Net Sales',
              value: formatBHD(totalRevenue),
              sublabel: periodCreditNotesTotal > 0 ? `Gross: ${formatBHD(grossTotalRevenue)} | CN: -${formatBHD(periodCreditNotesTotal)}` : undefined,
              tone: 'blue',
            },
            ...(canViewProfitAndCost
              ? [
                  { label: 'COGS', value: formatBHD(totalCost), tone: 'slate' as const },
                  { label: 'Gross Profit', value: formatBHD(grossProfit), sublabel: `Margin: ${grossMargin}%`, tone: 'emerald' as const },
                  { label: 'Net Profit', value: formatBHD(netProfit), sublabel: `Expenses: -${formatBHD(periodExpenses)}`, tone: (netProfit >= 0 ? 'indigo' : 'rose') as 'indigo' | 'rose' },
                ]
              : []),
          ],
          sections: [
            {
              title: `Sales & Repair Invoices (${finalSales.length})`,
              columns: [
                { key: 'inv', label: 'Invoice No.', widthRatio: 1.15, bold: true },
                { key: 'date', label: 'Date', widthRatio: 1.0 },
                { key: 'cust', label: 'Customer', widthRatio: 1.5 },
                { key: 'pm', label: 'Method', widthRatio: 0.9 },
                { key: 'total', label: 'Grand Total', align: 'right', widthRatio: 0.95, bold: true },
                ...(canViewProfitAndCost
                  ? [
                      { key: 'cost', label: 'Cost', align: 'right' as const, widthRatio: 0.85 },
                      { key: 'profit', label: 'Profit', align: 'right' as const, widthRatio: 0.9, bold: true },
                    ]
                  : []),
              ],
              rows: finalSales.map((s) => ({
                inv: s.invoiceNumber,
                date: (s.date || s.createdAt || '').slice(0, 10),
                cust: s.customerName,
                pm: s.paymentMethod,
                total: (s.grandTotal || 0).toFixed(3),
                cost: getSaleCost(s).toFixed(3),
                profit: getSaleProfit(s).toFixed(3),
              })),
            },
            ...(finalCreditNotes.length > 0
              ? [
                  {
                    title: `Credit Notes Deducted (${finalCreditNotes.length} • Total: -${formatBHD(periodCreditNotesTotal)})`,
                    columns: [
                      { key: 'cn', label: 'Credit Note #', widthRatio: 1.1, bold: true },
                      { key: 'date', label: 'Date', widthRatio: 0.9 },
                      { key: 'cust', label: 'Customer', widthRatio: 1.3 },
                      { key: 'inv', label: 'Ref Invoice', widthRatio: 1.0 },
                      { key: 'reason', label: 'Reason', widthRatio: 1.4 },
                      { key: 'amt', label: 'Deducted', align: 'right' as const, widthRatio: 0.95, bold: true },
                    ],
                    rows: finalCreditNotes.map((cn) => ({
                      cn: cn.creditNoteNumber,
                      date: (cn.date || cn.createdAt || '').slice(0, 10),
                      cust: cn.customerName || 'General Customer',
                      inv: cn.invoiceNumber || '-',
                      reason: cn.reason || '-',
                      amt: `-${(Number(cn.amount) || 0).toFixed(3)}`,
                    })),
                  },
                ]
              : []),
          ],
        });
      } else if (activeReport === 'purchases') {
        const totalPo = finalPurchases.reduce((s, p) => s + (p.grandTotal || 0), 0);
        const totalPaid = finalPurchases.reduce((s, p) => s + (p.paidAmount || 0), 0);
        const totalDue = finalPurchases.reduce((s, p) => s + (p.dueAmount || 0), 0);
        await downloadReportPdf({
          fileName: `Purchases_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
          title: 'PURCHASE ORDERS REPORT',
          subtitle: `${finalPurchases.length} Purchase Order(s)`,
          periodLabel,
          settings: shopSettings,
          shopName,
          orientation: 'landscape',
          summaryCards: [
            { label: 'Total Purchased', value: formatBHD(totalPo), tone: 'blue' },
            { label: 'Paid to Suppliers', value: formatBHD(totalPaid), tone: 'emerald' },
            { label: 'Outstanding Due', value: formatBHD(totalDue), tone: totalDue > 0 ? 'rose' : 'slate' },
          ],
          sections: [
            {
              title: `Purchase Orders (${finalPurchases.length})`,
              columns: [
                { key: 'po', label: 'PO Number', widthRatio: 1.0, bold: true },
                { key: 'inv', label: 'Supplier Inv', widthRatio: 1.0 },
                { key: 'date', label: 'Date', widthRatio: 0.9 },
                { key: 'supp', label: 'Supplier', widthRatio: 1.5 },
                { key: 'status', label: 'Status', widthRatio: 0.8 },
                { key: 'total', label: 'Total (BHD)', align: 'right', widthRatio: 0.9, bold: true },
                { key: 'paid', label: 'Paid', align: 'right', widthRatio: 0.85 },
                { key: 'due', label: 'Due', align: 'right', widthRatio: 0.85, bold: true },
              ],
              rows: finalPurchases.map((p) => ({
                po: p.purchaseNumber || '-',
                inv: p.supplierInvoiceNo || '-',
                date: (p.date || p.createdAt || '').slice(0, 10),
                supp: p.supplierName || p.supplier || '-',
                status: p.paymentStatus || '-',
                total: (p.grandTotal || 0).toFixed(3),
                paid: (p.paidAmount || 0).toFixed(3),
                due: (p.dueAmount || 0).toFixed(3),
              })),
            },
          ],
        });
      } else if (activeReport === 'inventory') {
        const products = (state.products || []).filter(
          (p) =>
            !searchQuery ||
            (p.name || '').toLowerCase().includes(searchQuery) ||
            (p.sku || '').toLowerCase().includes(searchQuery) ||
            (p.barcode || '').toLowerCase().includes(searchQuery)
        );
        const totalUnits = products.reduce((s, p) => s + (p.stock ?? p.quantity ?? 0), 0);
        const totalCostVal = products.reduce(
          (s, p) => s + (p.stock ?? p.quantity ?? 0) * (p.costPrice ?? p.purchasePrice ?? 0),
          0
        );
        const totalRetailVal = products.reduce(
          (s, p) => s + (p.stock ?? p.quantity ?? 0) * (p.sellingPrice ?? 0),
          0
        );
        await downloadReportPdf({
          fileName: `Inventory_Snapshot_${new Date().toISOString().slice(0, 10)}.pdf`,
          title: 'CURRENT INVENTORY VALUATION REPORT',
          subtitle: `${products.length} SKU(s) • ${totalUnits} Total Units`,
          periodLabel: 'Current Catalog Snapshot',
          settings: shopSettings,
          shopName,
          orientation: 'landscape',
          summaryCards: [
            { label: 'Total SKUs', value: String(products.length), tone: 'blue' },
            { label: 'Total Stock Qty', value: `${totalUnits} pcs`, tone: 'slate' },
            ...(canViewProfitAndCost
              ? [{ label: 'Inventory Cost Value', value: formatBHD(totalCostVal), tone: 'emerald' as const }]
              : []),
            { label: 'Retail Valuation', value: formatBHD(totalRetailVal), tone: 'indigo' },
          ],
          sections: [
            {
              title: `Shop-Owned Catalog Valuation (${products.length})`,
              columns: [
                { key: 'name', label: 'Product Name', widthRatio: 2.0, bold: true },
                { key: 'sku', label: 'SKU / Barcode', widthRatio: 1.0 },
                { key: 'cat', label: 'Category', widthRatio: 0.9 },
                { key: 'qty', label: 'Stock', align: 'right', widthRatio: 0.6, bold: true },
                ...(canViewProfitAndCost
                  ? [
                      { key: 'cost', label: 'Unit Cost', align: 'right' as const, widthRatio: 0.8 },
                      { key: 'tcost', label: 'Total Cost', align: 'right' as const, widthRatio: 0.9, bold: true },
                    ]
                  : []),
                { key: 'sell', label: 'Retail Price', align: 'right', widthRatio: 0.8 },
                { key: 'tretail', label: 'Retail Value', align: 'right', widthRatio: 0.9 },
              ],
              rows: products.map((p) => {
                const stk = p.stock ?? p.quantity ?? 0;
                const cst = p.costPrice ?? p.purchasePrice ?? 0;
                const sell = p.sellingPrice ?? 0;
                return {
                  name: p.name,
                  sku: p.sku || p.barcode || '-',
                  cat: p.category || '-',
                  qty: String(stk),
                  cost: cst.toFixed(3),
                  tcost: (cst * stk).toFixed(3),
                  sell: sell.toFixed(3),
                  tretail: (sell * stk).toFixed(3),
                };
              }),
            },
          ],
        });
      } else if (activeReport === 'customer_due') {
        const custRows = (state.customers || []).filter(
          (c) =>
            !searchQuery ||
            c.name.toLowerCase().includes(searchQuery) ||
            (c.phone && c.phone.includes(searchQuery))
        );
        const totalDue = custRows.reduce((s, c) => s + (c.dueBalance ?? c.balanceDue ?? 0), 0);
        const totalAdv = custRows.reduce((s, c) => s + (c.advanceBalance || 0), 0);
        await downloadReportPdf({
          fileName: `Customer_Receivables_Report_${new Date().toISOString().slice(0, 10)}.pdf`,
          title: 'CUSTOMER RECEIVABLES & DUE REPORT',
          subtitle: `${custRows.length} Customer Account(s)`,
          periodLabel,
          settings: shopSettings,
          shopName,
          summaryCards: [
            { label: 'Total Customer Due', value: formatBHD(totalDue), tone: totalDue > 0 ? 'rose' : 'emerald' },
            { label: 'Customer Advances', value: formatBHD(totalAdv), tone: 'indigo' },
            { label: 'Accounts Listed', value: String(custRows.length), tone: 'slate' },
          ],
          sections: [
            {
              title: `Customer Balances (${custRows.length})`,
              columns: [
                { key: 'name', label: 'Customer Name', widthRatio: 1.7, bold: true },
                { key: 'phone', label: 'Phone', widthRatio: 1.0 },
                { key: 'purch', label: 'Total Purchased', align: 'right', widthRatio: 1.0 },
                { key: 'paid', label: 'Total Paid', align: 'right', widthRatio: 1.0 },
                { key: 'due', label: 'Current Due', align: 'right', widthRatio: 1.0, bold: true },
                { key: 'adv', label: 'Advance', align: 'right', widthRatio: 0.9 },
              ],
              rows: custRows.map((c) => ({
                name: c.name,
                phone: c.phone || '-',
                purch: (c.totalPurchases || 0).toFixed(3),
                paid: (c.totalPaid || 0).toFixed(3),
                due: (c.dueBalance ?? c.balanceDue ?? 0).toFixed(3),
                adv: (c.advanceBalance || 0).toFixed(3),
              })),
            },
          ],
        });
      } else if (activeReport === 'supplier_due') {
        const suppRows = (state.suppliers || []).filter(
          (s) =>
            !searchQuery ||
            (s.companyName || '').toLowerCase().includes(searchQuery) ||
            (s.phone && s.phone.includes(searchQuery))
        );
        const totalDue = suppRows.reduce((s, x) => s + (x.dueBalance ?? x.balanceDue ?? 0), 0);
        await downloadReportPdf({
          fileName: `Supplier_Payables_Report_${new Date().toISOString().slice(0, 10)}.pdf`,
          title: 'SUPPLIER PAYABLES & DUE REPORT',
          subtitle: `${suppRows.length} Supplier Account(s)`,
          periodLabel,
          settings: shopSettings,
          shopName,
          summaryCards: [
            { label: 'Total Supplier Due', value: formatBHD(totalDue), tone: totalDue > 0 ? 'rose' : 'emerald' },
            { label: 'Suppliers Listed', value: String(suppRows.length), tone: 'slate' },
          ],
          sections: [
            {
              title: `Supplier Balances (${suppRows.length})`,
              columns: [
                { key: 'name', label: 'Supplier Company', widthRatio: 1.8, bold: true },
                { key: 'phone', label: 'Phone', widthRatio: 1.0 },
                { key: 'trn', label: 'VAT TRN', widthRatio: 1.0 },
                { key: 'purch', label: 'Total Purchased', align: 'right', widthRatio: 1.0 },
                { key: 'due', label: 'Current Due', align: 'right', widthRatio: 1.0, bold: true },
              ],
              rows: suppRows.map((s) => ({
                name: s.companyName,
                phone: s.phone || '-',
                trn: s.vatNumber || '-',
                purch: (s.totalPurchases || s.totalPurchased || 0).toFixed(3),
                due: (s.dueBalance ?? s.balanceDue ?? 0).toFixed(3),
              })),
            },
          ],
        });
      } else if (activeReport === 'repairs') {
        const pReps = (state.repairs || []).filter(
          (r) =>
            isDateInPeriod(r.receivedDate || r.createdAt || '') &&
            (!searchQuery ||
              (r.ticketNumber || '').toLowerCase().includes(searchQuery) ||
              (r.customerName || '').toLowerCase().includes(searchQuery) ||
              (r.deviceModel || '').toLowerCase().includes(searchQuery))
        );
        const totalBilled = pReps.reduce((s, r) => s + (r.finalCost || r.estimatedCost || 0), 0);
        const totalAdv = pReps.reduce((s, r) => s + (r.advancePaid || 0), 0);
        const totalDue = pReps.reduce((s, r) => s + (r.balanceDue || 0), 0);
        await downloadReportPdf({
          fileName: `Repair_Workshop_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
          title: 'REPAIR WORKSHOP REPORT',
          subtitle: `${pReps.length} Repair Ticket(s)`,
          periodLabel,
          settings: shopSettings,
          shopName,
          orientation: 'landscape',
          summaryCards: [
            { label: 'Tickets', value: String(pReps.length), tone: 'blue' },
            { label: 'Total Billed', value: formatBHD(totalBilled), tone: 'emerald' },
            { label: 'Advance Paid', value: formatBHD(totalAdv), tone: 'indigo' },
            { label: 'Balance Due', value: formatBHD(totalDue), tone: totalDue > 0 ? 'rose' : 'slate' },
          ],
          sections: [
            {
              title: `Repair Tickets (${pReps.length})`,
              columns: [
                { key: 'ticket', label: 'Ticket No.', widthRatio: 1.0, bold: true },
                { key: 'date', label: 'Received', widthRatio: 0.9 },
                { key: 'cust', label: 'Customer', widthRatio: 1.3 },
                { key: 'dev', label: 'Device', widthRatio: 1.4 },
                { key: 'tech', label: 'Technician', widthRatio: 1.0 },
                { key: 'status', label: 'Status', widthRatio: 0.9 },
                { key: 'billed', label: 'Billed', align: 'right', widthRatio: 0.8, bold: true },
                { key: 'due', label: 'Due', align: 'right', widthRatio: 0.8 },
              ],
              rows: pReps.map((r) => ({
                ticket: r.ticketNumber,
                date: (r.receivedDate || r.createdAt || '').slice(0, 10),
                cust: r.customerName,
                dev: `${r.deviceBrand || ''} ${r.deviceModel || ''}`.trim(),
                tech: r.technicianName || '-',
                status: r.status || '-',
                billed: (r.finalCost || r.estimatedCost || 0).toFixed(3),
                due: (r.balanceDue || 0).toFixed(3),
              })),
            },
          ],
        });
      } else if (activeReport === 'imei') {
        const filteredImei = imeiRecords.filter(
          (it) =>
            !searchQuery ||
            (it.imei1 || '').toLowerCase().includes(searchQuery) ||
            (it.brand || '').toLowerCase().includes(searchQuery) ||
            (it.model || '').toLowerCase().includes(searchQuery) ||
            (it.soldInvoiceNo || '').toLowerCase().includes(searchQuery)
        );
        await downloadReportPdf({
          fileName: `IMEI_Register_Report_${new Date().toISOString().slice(0, 10)}.pdf`,
          title: 'IMEI SERIALIZED INVENTORY REPORT',
          subtitle: `${filteredImei.length} Handset Record(s)`,
          periodLabel,
          settings: shopSettings,
          shopName,
          orientation: 'landscape',
          sections: [
            {
              title: `IMEI Register (${filteredImei.length})`,
              columns: [
                { key: 'imei', label: 'IMEI 1', widthRatio: 1.3, bold: true },
                { key: 'dev', label: 'Brand & Model', widthRatio: 1.5 },
                { key: 'spec', label: 'Spec / Color', widthRatio: 1.0 },
                { key: 'status', label: 'Status', widthRatio: 0.8 },
                { key: 'supp', label: 'Supplier', widthRatio: 1.1 },
                { key: 'pdate', label: 'Purchase Date', widthRatio: 0.9 },
                { key: 'inv', label: 'Sold Invoice', widthRatio: 1.0 },
                { key: 'price', label: 'Sold Price', align: 'right', widthRatio: 0.85, bold: true },
              ],
              rows: filteredImei.map((it) => ({
                imei: it.imei1,
                dev: `${it.brand || ''} ${it.model || ''}`.trim(),
                spec: [it.storage, it.color].filter(Boolean).join(' / ') || '-',
                status: it.status,
                supp: it.supplier || '-',
                pdate: (it.purchaseDate || '').slice(0, 10) || '-',
                inv: it.soldInvoiceNo || '-',
                price: (it.soldPrice ?? it.sellingPrice ?? 0).toFixed(3),
              })),
            },
          ],
        });
      } else {
        setIsPrintModalOpen(true);
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  const isSpecializedTab = [
    'cash_flow',
    'bank_accounts',
    'payment_reconciliation',
    'cheques_pdc',
    'item_profit',
    'staff_profit',
    'stock_movement',
    'inventory_valuation',
    'discounts',
    'tax_expense',
    'balance_sheet',
    'party_ledger',
    'godown_reports',
    'godown_valuation_dead_stock',
  ].includes(activeReport);

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Financial Analytics, Statements &amp; Accounting Reports
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            P&amp;L, Cash Flow, Multi-Bank &amp; Cheques, Item &amp; Staff Profit, FIFO Inventory Valuation, and Balance Sheet
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date tabs */}
          <div className="flex flex-wrap items-center bg-white border border-slate-300 rounded-xl p-0.5 text-xs font-semibold shadow-xs">
            {[
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'this_week', label: 'This Week' },
              { id: 'this_month', label: 'This Month' },
              { id: 'last_month', label: 'Last Month' },
              { id: 'this_year', label: 'This Year' },
              { id: 'all', label: 'All Time' },
              { id: 'custom', label: 'Custom' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDateFilter(tab.id as ReportDateFilter)}
                className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer whitespace-nowrap ${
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
              className="pl-8 pr-7 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 w-32 sm:w-40 shadow-xs"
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

          {!isSpecializedTab && (
            <>
              <button
                type="button"
                onClick={handleDownloadActivePdf}
                disabled={isExportingPdf}
                className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer whitespace-nowrap"
                title="Download full A4 PDF Report"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPrintModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer whitespace-nowrap"
                title="Open A4 Print Preview"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Preview</span>
              </button>

              {canExportCsv && (
                <button
                  type="button"
                  onClick={exportActiveExcel}
                  className="flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer whitespace-nowrap"
                  title="Download complete filtered dataset to Excel (.xlsx)"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Download Excel (.xlsx)</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Categorized Report Module Switcher Tabs */}
      <div className="space-y-2">
        {/* Operational & Standard Reports */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-2xl border border-slate-200 w-fit">
          {canAdvancedReports && allowedReportTabs.includes('analytics') && (
            <button
              type="button"
              onClick={() => setActiveReport('analytics')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeReport === 'analytics'
                  ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 text-cyan-600" />
              <span>Analytics</span>
            </button>
          )}
          {allowedReportTabs.includes('sales') && (
            <button
              type="button"
              onClick={() => setActiveReport('sales')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeReport === 'sales' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
              <span>Sales &amp; P&amp;L ({filteredSales.length})</span>
            </button>
          )}
          {allowedReportTabs.includes('purchases') && (
            <button
              type="button"
              onClick={() => setActiveReport('purchases')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeReport === 'purchases' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 text-purple-600" />
              <span>Purchases ({filteredPurchases.length})</span>
            </button>
          )}
          {allowedReportTabs.includes('inventory') && (
            <button
              type="button"
              onClick={() => setActiveReport('inventory')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeReport === 'inventory' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-indigo-600" />
              <span>Inventory ({state.products.length})</span>
            </button>
          )}
          {allowedReportTabs.includes('customer_due') && (
            <button
              type="button"
              onClick={() => setActiveReport('customer_due')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeReport === 'customer_due' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-rose-600" />
              <span>Customer Due ({customersWithDueCount})</span>
            </button>
          )}
          {allowedReportTabs.includes('supplier_due') && (
            <button
              type="button"
              onClick={() => setActiveReport('supplier_due')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeReport === 'supplier_due' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Truck className="w-3.5 h-3.5 text-amber-600" />
              <span>Supplier Due ({suppliersWithDueCount})</span>
            </button>
          )}
          {allowedReportTabs.includes('repairs') && (
            <button
              type="button"
              onClick={() => setActiveReport('repairs')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeReport === 'repairs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wrench className="w-3.5 h-3.5 text-blue-600" />
              <span>Repairs ({periodRepairsCount})</span>
            </button>
          )}
          {allowedReportTabs.includes('imei') && (
            <button
              type="button"
              onClick={() => setActiveReport('imei')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeReport === 'imei' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
              <span>IMEI ({imeiRecords.length})</span>
            </button>
          )}
        </div>

        {/* Financial Statements, Cash/Bank, Profit & Valuation Suite */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-indigo-50/70 rounded-2xl border border-indigo-200/80 w-fit">
          {[
            { id: 'party_ledger', label: 'Party Ledger (Khata)', icon: BookOpen, color: 'text-blue-700' },
            { id: 'godown_reports', label: 'Godown Reports', icon: Warehouse, color: 'text-teal-700' },
            { id: 'godown_valuation_dead_stock', label: 'Multi-Godown & Dead Stock', icon: Warehouse, color: 'text-emerald-700' },
            { id: 'cash_flow', label: 'Cash Flow', icon: Banknote, color: 'text-emerald-600' },
            { id: 'bank_accounts', label: 'Bank Accounts', icon: Building2, color: 'text-blue-600' },
            { id: 'payment_reconciliation', label: 'Payment Reconciliation', icon: CreditCard, color: 'text-indigo-600' },
            { id: 'cheques_pdc', label: 'Cheques / PDC', icon: FileCheck2, color: 'text-purple-600' },
            ...(canViewProfitAndCost
              ? [
                  { id: 'item_profit', label: 'Item-Wise Profit', icon: TrendingUp, color: 'text-emerald-700' },
                  { id: 'staff_profit', label: 'Staff & Agent Profit', icon: UserCheck, color: 'text-blue-700' },
                ]
              : []),
            { id: 'stock_movement', label: 'Stock Movement', icon: ArrowLeftRight, color: 'text-indigo-700' },
            { id: 'inventory_valuation', label: 'FIFO Valuation', icon: Layers, color: 'text-blue-600' },
            { id: 'discounts', label: 'Discounts', icon: Tag, color: 'text-amber-600' },
            { id: 'tax_expense', label: 'Tax & Expenses', icon: Receipt, color: 'text-rose-600' },
            ...(canViewProfitAndCost
              ? [{ id: 'balance_sheet', label: 'Balance Sheet', icon: Scale, color: 'text-slate-900' }]
              : []),
          ]
            .filter((item) => allowedReportTabs.includes(item.id as ActiveReportTab))
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveReport(item.id as ActiveReportTab)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                    activeReport === item.id
                      ? 'bg-white text-indigo-900 shadow-xs ring-1 ring-indigo-300'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${item.color}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </div>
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
                {periodCreditNotesTotal > 0 && (
                  <div className="text-[10px] text-rose-700 font-mono font-semibold mt-0.5">
                    Gross: {formatBHD(grossTotalRevenue)} | Credit Notes ({periodCreditNotes.length}): -{formatBHD(periodCreditNotesTotal)}
                  </div>
                )}
                {cardSettlementMetrics.totalFees > 0 && (
                  <div className="text-[10px] text-indigo-700 font-mono font-medium mt-0.5">
                    Card Gross: {formatBHD(totalRevenue + cardSettlementMetrics.totalFees)} | Fee: -{formatBHD(cardSettlementMetrics.totalFees)}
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

            {finalCreditNotes.length > 0 && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-rose-900 uppercase tracking-wider text-[11px]">
                    Credit Notes Recorded in Period ({finalCreditNotes.length}) — Deducted from Invoice Total
                  </span>
                  <span className="font-mono font-black text-rose-700">
                    -{formatBHD(periodCreditNotesTotal)}
                  </span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-rose-200 bg-white">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-rose-50 border-b border-rose-200 text-[10px] font-bold text-rose-900 uppercase">
                        <th className="p-2">CN #</th>
                        <th className="p-2">Date</th>
                        <th className="p-2">Customer</th>
                        <th className="p-2">Ref Invoice</th>
                        <th className="p-2">Reason</th>
                        <th className="p-2 text-right">Deducted</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rose-100">
                      {finalCreditNotes.map((cn) => (
                        <tr key={cn.id}>
                          <td className="p-2 font-mono font-bold text-blue-800">{cn.creditNoteNumber}</td>
                          <td className="p-2 font-mono text-slate-600">{(cn.date || cn.createdAt || '').slice(0, 10)}</td>
                          <td className="p-2 font-semibold text-slate-800">{cn.customerName || 'General Customer'}</td>
                          <td className="p-2 font-mono text-slate-600">{cn.invoiceNumber || '-'}</td>
                          <td className="p-2 text-slate-600">{cn.reason}{cn.notes ? ` — ${cn.notes}` : ''}</td>
                          <td className="p-2 text-right font-mono font-bold text-rose-700">-{formatBHD(cn.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-4 pt-1 text-xs font-mono">
                  <span className="text-slate-600">Gross: <strong>{formatBHD(grossTotalRevenue)}</strong></span>
                  <span className="text-rose-700">Credit Notes: <strong>-{formatBHD(periodCreditNotesTotal)}</strong></span>
                  <span className="text-slate-900 font-black">Net Sales Total: {formatBHD(totalRevenue)}</span>
                </div>
              </div>
            )}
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

      {/* Cash & Bank Financial Reports */}
      {(activeReport === 'cash_flow' ||
        activeReport === 'bank_accounts' ||
        activeReport === 'payment_reconciliation' ||
        activeReport === 'cheques_pdc') && (
        <CashBankReportsSection
          mode={activeReport}
          cashFlowResult={cashFlowResult}
          bankResult={bankResult}
          paymentReconResult={paymentReconResult}
          chequeResult={chequeResult}
          selectedBankAccountId={selectedBankAccountId}
          onSelectBankAccountId={setSelectedBankAccountId}
          settings={shopSettings}
          shopName={shopName}
          periodLabel={periodLabel}
          formatBHD={formatBHD}
        />
      )}

      {/* Profit, Inventory Movement, FIFO Valuation, Discounts & Tax/Expenses */}
      {(activeReport === 'item_profit' ||
        activeReport === 'staff_profit' ||
        activeReport === 'stock_movement' ||
        activeReport === 'inventory_valuation' ||
        activeReport === 'discounts' ||
        activeReport === 'tax_expense') && (
        <ProfitAndStockReportsSection
          mode={activeReport}
          canViewProfitAndCost={canViewProfitAndCost}
          itemProfitResult={itemProfitResult}
          stockMovementResult={stockMovementResult}
          valuationResult={valuationResult}
          valuationAsOfDate={asOfDate}
          onChangeValuationAsOfDate={setAsOfDate}
          discountResult={discountResult}
          taxExpenseResult={taxExpenseResult}
          settings={shopSettings}
          shopName={shopName}
          periodLabel={periodLabel}
          formatBHD={formatBHD}
        />
      )}

      {/* Balance Sheet As Of Selected Date */}
      {activeReport === 'balance_sheet' && balanceSheetResult && (
        <BalanceSheetSection
          result={balanceSheetResult}
          asOfDate={asOfDate}
          onChangeAsOfDate={setAsOfDate}
          settings={shopSettings}
          shopName={shopName}
          canManageSettings={canManageSettings}
          onSaveConfig={(balanceSheetConfig) =>
            storage.updateSettings({ balanceSheetConfig }, currentShopId)
          }
          orphanedSummary={orphanedSummary}
          onCleanupOrphanedBalances={() =>
            storage.cleanupOrphanedFinancialEntries(currentShopId)
          }
          formatBHD={formatBHD}
        />
      )}

      {/* Party Ledger Statement (Customer & Supplier Khata) */}
      {activeReport === 'party_ledger' && (
        <PartyLedgerKhataSection
          state={state}
          shopId={currentShopId}
          startDate={resolvedStartDate || undefined}
          endDate={resolvedEndDate || undefined}
          periodLabel={periodLabel}
          searchFilter={searchFilter}
          settings={shopSettings}
          shopName={shopName}
          formatBHD={formatBHD}
        />
      )}

      {/* Multi-Godown Inventory Valuation & Dead Stock Report */}
      {activeReport === 'godown_valuation_dead_stock' && (
        <MultiGodownValuationSection
          state={state}
          shopId={currentShopId}
          startDate={resolvedStartDate}
          endDate={resolvedEndDate}
          periodLabel={periodLabel}
          searchFilter={searchFilter}
          canViewProfitAndCost={canViewProfitAndCost}
          settings={shopSettings}
          shopName={shopName}
          formatBHD={formatBHD}
        />
      )}

      {/* Dedicated Multi-Godown Stock, Transfers, Sales, Purchases & History Reports */}
      {activeReport === 'godown_reports' && (
        <GodownReportSection
          state={state}
          shopId={currentShopId}
          startDate={resolvedStartDate}
          endDate={resolvedEndDate}
          periodLabel={periodLabel}
          searchFilter={searchFilter}
          initialLocationId={initialLocationId}
          canViewProfitAndCost={canViewProfitAndCost}
          settings={shopSettings}
          shopName={shopName}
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
        creditNotes={finalCreditNotes}
      />
    </div>
  );
};

