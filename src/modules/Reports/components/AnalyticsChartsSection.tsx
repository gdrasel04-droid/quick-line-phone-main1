import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  TrendingUp,
  Layers,
  CreditCard,
  Receipt,
  ArrowRightLeft,
  Scale,
  DollarSign,
  AlertCircle,
  Percent,
} from 'lucide-react';
import { Sale, Expense, PurchaseOrder, Customer, Supplier } from '../../../types';
import { getSaleRevenue, getSaleCost } from '../../../services/storage';
import { useStorage } from '../../../hooks/useStorage';

interface AnalyticsChartsSectionProps {
  sales: Sale[];
  expenses: Expense[];
  purchases: PurchaseOrder[];
  customers: Customer[];
  suppliers: Supplier[];
  periodLabel: string;
  formatBHD: (val: number) => string;
}

const CATEGORY_COLORS: Record<string, string> = {
  phones: '#8b5cf6', // Violet
  accessories: '#2563eb', // Blue
  spare_parts: '#f59e0b', // Amber
  services: '#10b981', // Emerald
  other: '#64748b', // Slate
};

const PAYMENT_COLORS: Record<string, string> = {
  benefit_pay: '#e11d48', // Rose / Red (BenefitPay)
  cash: '#059669', // Emerald
  card: '#2563eb', // Blue
  customer_credit: '#d97706', // Amber
  split: '#7c3aed', // Purple
  other: '#64748b',
};

const EXPENSE_COLORS = [
  '#dc2626', // Red
  '#f97316', // Orange
  '#d97706', // Amber
  '#0284c7', // Sky
  '#7c3aed', // Purple
  '#059669', // Emerald
  '#db2777', // Pink
  '#64748b', // Slate
];

const EXPENSE_NAMES: Record<string, string> = {
  rent: 'Shop Rent',
  electricity_water: 'EWA Electricity & Water',
  utilities: 'Utilities & Telecom',
  salaries: 'Staff Salaries & Advances',
  shop_supplies: 'Shop Supplies & Paper',
  supplies: 'General Supplies',
  hospitality: 'Customer Hospitality & Tea',
  tea_hospitality: 'Tea & Hospitality',
  cr_fees: 'CR & Govt Fees',
  tools_equipment: 'Tools & Workshop Equipment',
  marketing: 'Marketing & Ads',
  maintenance: 'Shop Maintenance',
  other: 'Other Operational',
};

export const AnalyticsChartsSection: React.FC<AnalyticsChartsSectionProps> = ({
  sales,
  expenses,
  purchases,
  customers,
  suppliers,
  periodLabel,
  formatBHD,
}) => {
  const { storage } = useStorage();
  const canViewCostAndProfit = storage.hasSpecialPermission('viewProfitAndCost');

  const activeSales = useMemo(
    () => sales.filter((s) => s.status !== 'refunded'),
    [sales]
  );

  // 1. Calculations for Sales Revenue vs COGS vs Gross Profit
  const {
    totalRevenue,
    totalCost,
    grossProfit,
    grossMargin,
    periodExpenses,
    netProfit,
    pnlChartData,
  } = useMemo(() => {
    const totalRevenue = activeSales.reduce((acc, s) => acc + getSaleRevenue(s), 0);
    const totalCost = activeSales.reduce((acc, s) => acc + getSaleCost(s), 0);
    const grossProfit = totalRevenue - totalCost;
    const grossMargin = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
    const periodExpenses = expenses.reduce((acc, e) => acc + (e.amount || 0), 0);
    const netProfit = grossProfit - periodExpenses;

    const pnlChartData = [
      canViewCostAndProfit
        ? {
            name: 'Revenue & Profit Metrics',
            Revenue: parseFloat(totalRevenue.toFixed(3)),
            COGS: parseFloat(totalCost.toFixed(3)),
            'Gross Profit': parseFloat(grossProfit.toFixed(3)),
            Expenses: parseFloat(periodExpenses.toFixed(3)),
            'Net Profit': parseFloat(netProfit.toFixed(3)),
          }
        : {
            name: 'Revenue & Expenses',
            Revenue: parseFloat(totalRevenue.toFixed(3)),
            Expenses: parseFloat(periodExpenses.toFixed(3)),
          },
    ];

    return {
      totalRevenue,
      totalCost,
      grossProfit,
      grossMargin,
      periodExpenses,
      netProfit,
      pnlChartData,
    };
  }, [activeSales, expenses, canViewCostAndProfit]);

  // 2. Calculations for Sales by Category
  const categoryChartData = useMemo(() => {
    const map: Record<string, { count: number; revenue: number; label: string; color: string }> = {
      phones: { count: 0, revenue: 0, label: 'Mobile Phones', color: CATEGORY_COLORS.phones },
      accessories: { count: 0, revenue: 0, label: 'Accessories', color: CATEGORY_COLORS.accessories },
      spare_parts: { count: 0, revenue: 0, label: 'Spare Parts', color: CATEGORY_COLORS.spare_parts },
      services: { count: 0, revenue: 0, label: 'Repairs & Services', color: CATEGORY_COLORS.services },
    };

    activeSales.forEach((s) => {
      (s.items || []).forEach((item) => {
        const cat = item.category || 'accessories';
        if (!map[cat]) {
          map[cat] = {
            count: 0,
            revenue: 0,
            label: cat.charAt(0).toUpperCase() + cat.slice(1).replace('_', ' '),
            color: CATEGORY_COLORS.other,
          };
        }
        const qty = Number(item.quantity) || 0;
        const isCons = item.stockType === 'consignment' || Boolean(item.consignmentStockId);
        const recognizedRev = isCons
          ? Math.max(0, (item.total || 0) - (item.unitCost || 0) * qty)
          : item.total || 0;
        map[cat].count += qty;
        map[cat].revenue += recognizedRev;
      });
    });

    return Object.entries(map)
      .map(([key, val]) => ({
        id: key,
        name: val.label,
        value: parseFloat(val.revenue.toFixed(3)),
        count: val.count,
        color: val.color,
        percentage: totalRevenue > 0 ? ((val.revenue / totalRevenue) * 100).toFixed(1) : '0',
      }))
      .filter((d) => d.value > 0 || d.count > 0);
  }, [sales, totalRevenue]);

  // 3. Payment Method Breakdown
  const paymentChartData = useMemo(() => {
    const map: Record<string, { label: string; amount: number; count: number; color: string }> = {
      benefit_pay: { label: 'BenefitPay', amount: 0, count: 0, color: PAYMENT_COLORS.benefit_pay },
      cash: { label: 'Cash', amount: 0, count: 0, color: PAYMENT_COLORS.cash },
      card: { label: 'Debit / Card', amount: 0, count: 0, color: PAYMENT_COLORS.card },
      customer_credit: { label: 'Customer Due / Credit', amount: 0, count: 0, color: PAYMENT_COLORS.customer_credit },
    };

    sales.forEach((s) => {
      const pm = s.paymentMethod || 'cash';
      if (!map[pm]) {
        map[pm] = {
          label: pm.replace('_', ' ').toUpperCase(),
          amount: 0,
          count: 0,
          color: PAYMENT_COLORS.other,
        };
      }
      map[pm].amount += s.paidAmount || s.grandTotal || 0;
      map[pm].count += 1;
    });

    return Object.entries(map)
      .map(([key, val]) => ({
        id: key,
        name: val.label,
        value: parseFloat(val.amount.toFixed(3)),
        count: val.count,
        color: val.color,
        percentage: totalRevenue > 0 ? ((val.amount / totalRevenue) * 100).toFixed(1) : '0',
      }))
      .filter((d) => d.value > 0);
  }, [sales, totalRevenue]);

  // 4. Expenses by Category
  const expenseChartData = useMemo(() => {
    const map: Record<string, { amount: number; count: number }> = {};

    expenses.forEach((e) => {
      const cat = e.category || 'other';
      if (!map[cat]) {
        map[cat] = { amount: 0, count: 0 };
      }
      map[cat].amount += e.amount || 0;
      map[cat].count += 1;
    });

    return Object.entries(map)
      .map(([key, val], idx) => ({
        id: key,
        name: EXPENSE_NAMES[key] || key.replace('_', ' '),
        value: parseFloat(val.amount.toFixed(3)),
        count: val.count,
        color: EXPENSE_COLORS[idx % EXPENSE_COLORS.length],
        percentage: periodExpenses > 0 ? ((val.amount / periodExpenses) * 100).toFixed(1) : '0',
      }))
      .sort((a, b) => b.value - a.value);
  }, [expenses, periodExpenses]);

  // 5. Purchases vs Sales
  const purchasesVsSalesData = useMemo(() => {
    const salesTotal = totalRevenue;
    const purchasesTotal = purchases.reduce((acc, p) => acc + (p.grandTotal || 0), 0);
    const salesPaid = sales.reduce((acc, s) => acc + (s.paidAmount || 0), 0);
    const purchasesPaid = purchases.reduce((acc, p) => acc + (p.paidAmount || 0), 0);
    const salesDue = sales.reduce((acc, s) => acc + (s.dueAmount || 0), 0);
    const purchasesDue = purchases.reduce((acc, p) => acc + (p.dueAmount || 0), 0);

    const netTradeDifference = salesTotal - purchasesTotal;

    const chartData = [
      {
        metric: 'Total Invoiced',
        Sales: parseFloat(salesTotal.toFixed(3)),
        Purchases: parseFloat(purchasesTotal.toFixed(3)),
      },
      {
        metric: 'Cash Paid/Collected',
        Sales: parseFloat(salesPaid.toFixed(3)),
        Purchases: parseFloat(purchasesPaid.toFixed(3)),
      },
      {
        metric: 'Due Outstanding',
        Sales: parseFloat(salesDue.toFixed(3)),
        Purchases: parseFloat(purchasesDue.toFixed(3)),
      },
    ];

    return {
      salesTotal,
      purchasesTotal,
      salesPaid,
      purchasesPaid,
      salesDue,
      purchasesDue,
      netTradeDifference,
      chartData,
    };
  }, [totalRevenue, purchases, sales]);

  // 6. Customer Due vs Supplier Due
  const dueComparisonData = useMemo(() => {
    // All-time outstanding due
    const totalCustomerDue = customers.reduce(
      (acc, c) => acc + (c.dueBalance ?? c.balanceDue ?? 0),
      0
    );
    const totalSupplierDue = suppliers.reduce(
      (acc, s) => acc + (s.dueBalance ?? s.balanceDue ?? 0),
      0
    );

    // Filtered period due newly generated
    const periodCustomerDue = sales.reduce((acc, s) => acc + (s.dueAmount || 0), 0);
    const periodSupplierDue = purchases.reduce((acc, p) => acc + (p.dueAmount || 0), 0);

    const customersWithDueCount = customers.filter(
      (c) => (c.dueBalance ?? c.balanceDue ?? 0) > 0
    ).length;
    const suppliersWithDueCount = suppliers.filter(
      (s) => (s.dueBalance ?? s.balanceDue ?? 0) > 0
    ).length;

    const chartData = [
      {
        name: 'All-Time Total Due',
        'Customer Due (Receivable)': parseFloat(totalCustomerDue.toFixed(3)),
        'Supplier Due (Payable)': parseFloat(totalSupplierDue.toFixed(3)),
      },
      {
        name: 'Period Generated Due',
        'Customer Due (Receivable)': parseFloat(periodCustomerDue.toFixed(3)),
        'Supplier Due (Payable)': parseFloat(periodSupplierDue.toFixed(3)),
      },
    ];

    return {
      totalCustomerDue,
      totalSupplierDue,
      periodCustomerDue,
      periodSupplierDue,
      customersWithDueCount,
      suppliersWithDueCount,
      chartData,
    };
  }, [customers, suppliers, sales, purchases]);

  // Tooltip custom formatter for BHD currency
  const renderCurrencyTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-slate-900 text-white p-3 rounded-xl shadow-xl text-xs border border-slate-700 min-w-[160px] z-50">
          <p className="font-bold text-slate-300 pb-1.5 border-b border-slate-800 mb-1.5">{label}</p>
          {payload.map((entry: any, index: number) => (
            <div key={`tooltip-${index}`} className="flex items-center justify-between gap-4 py-0.5">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block"
                  style={{ backgroundColor: entry.color || entry.fill }}
                />
                <span>{entry.name}:</span>
              </span>
              <span className="font-mono font-bold text-white">
                {formatBHD(entry.value)}
              </span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  const renderPieTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0];
      return (
        <div className="bg-slate-900 text-white p-2.5 rounded-xl shadow-xl text-xs border border-slate-700 z-50">
          <p className="font-bold flex items-center gap-1.5 mb-1">
            <span
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ backgroundColor: data.payload.color }}
            />
            {data.name}
          </p>
          <div className="space-y-0.5 text-slate-300">
            <div className="flex justify-between gap-3">
              <span>Amount:</span>
              <span className="font-mono font-bold text-white">{formatBHD(data.value)}</span>
            </div>
            {data.payload.percentage !== undefined && (
              <div className="flex justify-between gap-3">
                <span>Share:</span>
                <span className="font-mono font-bold text-emerald-400">{data.payload.percentage}%</span>
              </div>
            )}
            {data.payload.count !== undefined && (
              <div className="flex justify-between gap-3">
                <span>Units / Vouchers:</span>
                <span className="font-mono text-slate-200">{data.payload.count}</span>
              </div>
            )}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Banner Notice */}
      <div className="bg-blue-600 text-white p-4 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-blue-200" />
            <h3 className="font-bold text-base">Visual Analytics &amp; Performance Trends</h3>
          </div>
          <p className="text-xs text-blue-100 mt-0.5">
            Dynamic chart visualizations reflecting the selected filter: <strong className="text-white font-mono">{periodLabel}</strong>
          </p>
        </div>
        <div className="flex items-center gap-2 bg-blue-700/60 px-3 py-1.5 rounded-xl border border-blue-500/30 text-xs w-fit">
          <span>Gross Margin:</span>
          <strong className="font-mono font-bold text-emerald-300 text-sm">{grossMargin.toFixed(1)}%</strong>
        </div>
      </div>

      {/* Grid of 6 Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* 1. SALES REVENUE VS COGS VS GROSS PROFIT */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-blue-600" />
                  <span>{canViewCostAndProfit ? 'Sales Revenue vs COGS vs Gross Profit' : 'Sales Revenue vs Expenses'}</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {canViewCostAndProfit
                    ? 'Direct comparison of revenue, goods cost, gross profit & bottom-line net profit'
                    : 'Direct comparison of period sales revenue and operating expenses'}
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-bold border border-blue-100 whitespace-nowrap">
                P&amp;L
              </span>
            </div>

            {/* Quick KPI stats row */}
            <div className={`grid ${canViewCostAndProfit ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-2'} gap-2 my-3 text-center`}>
              <div className="p-2 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-[10px] uppercase font-bold text-slate-400">Revenue</div>
                <div className="text-xs font-black font-mono text-slate-900 truncate">{formatBHD(totalRevenue)}</div>
              </div>
              {canViewCostAndProfit && (
                <div className="p-2 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="text-[10px] uppercase font-bold text-slate-400">COGS</div>
                  <div className="text-xs font-black font-mono text-slate-700 truncate">{formatBHD(totalCost)}</div>
                </div>
              )}
              {canViewCostAndProfit && (
                <div className="p-2 bg-emerald-50/60 rounded-xl border border-emerald-200">
                  <div className="text-[10px] uppercase font-bold text-emerald-700">Gross Profit</div>
                  <div className="text-xs font-black font-mono text-emerald-700 truncate">{formatBHD(grossProfit)}</div>
                </div>
              )}
              <div className="p-2 bg-rose-50/60 rounded-xl border border-rose-200">
                <div className="text-[10px] uppercase font-bold text-rose-700">Expenses</div>
                <div className="text-xs font-black font-mono text-rose-700 truncate">{formatBHD(periodExpenses)}</div>
              </div>
              {canViewCostAndProfit && (
                <div className={`p-2 rounded-xl border ${netProfit >= 0 ? 'bg-blue-50/60 border-blue-200 text-blue-700' : 'bg-rose-50/60 border-rose-200 text-rose-700'}`}>
                  <div className="text-[10px] uppercase font-bold">Net Profit</div>
                  <div className="text-xs font-black font-mono truncate">{formatBHD(netProfit)}</div>
                </div>
              )}
            </div>

            {/* Recharts BarChart */}
            <div className="h-64 w-full mt-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={pnlChartData}
                  margin={{ top: 10, right: 10, left: 10, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    tickFormatter={(val) => `${val} BD`}
                  />
                  <Tooltip content={renderCurrencyTooltip} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  <Bar dataKey="Revenue" fill="#2563eb" radius={[4, 4, 0, 0]} name="Gross Revenue" />
                  {canViewCostAndProfit && <Bar dataKey="COGS" fill="#64748b" radius={[4, 4, 0, 0]} name="Cost of Goods" />}
                  {canViewCostAndProfit && <Bar dataKey="Gross Profit" fill="#10b981" radius={[4, 4, 0, 0]} name="Gross Profit" />}
                  <Bar dataKey="Expenses" fill="#f43f5e" radius={[4, 4, 0, 0]} name="Shop Expenses" />
                  {canViewCostAndProfit && <Bar dataKey="Net Profit" fill="#0284c7" radius={[4, 4, 0, 0]} name="Net Profit" />}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Period Sales Count: <strong className="text-slate-900 font-mono">{sales.length}</strong></span>
            {canViewCostAndProfit && (
              <span>Margin: <strong className="text-emerald-700 font-mono font-bold">{grossMargin.toFixed(1)}%</strong></span>
            )}
          </div>
        </div>

        {/* 2. SALES BY CATEGORY */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <Layers className="w-4 h-4 text-purple-600" />
                  <span>Sales by Category</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Revenue contribution and unit volumes across product categories
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 font-bold border border-purple-100 whitespace-nowrap">
                Catalog
              </span>
            </div>

            {categoryChartData.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
                <AlertCircle className="w-8 h-8 mb-2 opacity-40 text-slate-400" />
                <span>No sales items in the selected period</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center mt-2">
                {/* Donut Chart */}
                <div className="sm:col-span-6 h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryChartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={75}
                        paddingAngle={3}
                      >
                        {categoryChartData.map((entry, index) => (
                          <Cell key={`cell-cat-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip content={renderPieTooltip} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                {/* Category Legends & Percentages */}
                <div className="sm:col-span-6 space-y-2 text-xs">
                  {categoryChartData.map((cat) => (
                    <div key={cat.id} className="p-2 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                      <div className="flex items-center justify-between font-semibold">
                        <span className="flex items-center gap-1.5 text-slate-800 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="truncate">{cat.name}</span>
                        </span>
                        <span className="font-mono font-bold text-slate-900">{formatBHD(cat.value)}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                        <span>{cat.count} units sold</span>
                        <span className="font-bold text-blue-600">{cat.percentage}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Categories active: <strong className="text-slate-900 font-mono">{categoryChartData.length}</strong></span>
            <span>Total: <strong className="text-slate-900 font-mono">{formatBHD(totalRevenue)}</strong></span>
          </div>
        </div>

        {/* 3. PAYMENT METHOD BREAKDOWN */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  <span>Payment Method Breakdown</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Collection channels: BenefitPay, Cash in Till, POS Card, and Customer Credit
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold border border-emerald-100 whitespace-nowrap">
                Bahrain Rails
              </span>
            </div>

            {paymentChartData.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
                <AlertCircle className="w-8 h-8 mb-2 opacity-40 text-slate-400" />
                <span>No payment receipts recorded for this period</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center mt-2">
                {/* Donut Chart */}
                <div className="sm:col-span-6 h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={paymentChartData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={75}
                        paddingAngle={3}
                      >
                        {paymentChartData.map((entry, index) => (
                          <Cell key={`cell-pm-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip content={renderPieTooltip} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                {/* Details list */}
                <div className="sm:col-span-6 space-y-2 text-xs">
                  {paymentChartData.map((pm) => (
                    <div key={pm.id} className="p-2 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                      <div className="flex items-center justify-between font-semibold">
                        <span className="flex items-center gap-1.5 text-slate-800 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: pm.color }}
                          />
                          <span className="truncate">{pm.name}</span>
                        </span>
                        <span className="font-mono font-bold text-slate-900">{formatBHD(pm.value)}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                        <span>{pm.count} txns</span>
                        <span className="font-bold text-emerald-600">{pm.percentage}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>BenefitPay vs Cash dominance</span>
            <span>Total Collected: <strong className="text-slate-900 font-mono">{formatBHD(totalRevenue)}</strong></span>
          </div>
        </div>

        {/* 4. EXPENSES BY CATEGORY */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-rose-600" />
                  <span>Expenses by Category</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Operating overheads incurred strictly during the active period
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-bold border border-rose-100 whitespace-nowrap">
                Overheads
              </span>
            </div>

            {expenseChartData.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
                <AlertCircle className="w-8 h-8 mb-2 opacity-40 text-slate-400" />
                <span>No expense records found in the selected period</span>
              </div>
            ) : (
              <div className="mt-2">
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={expenseChartData}
                      layout="vertical"
                      margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        tickFormatter={(val) => `${val} BD`}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        tick={{ fontSize: 10, fill: '#334155' }}
                        width={90}
                      />
                      <Tooltip content={renderPieTooltip} />
                      <Bar dataKey="value" radius={[0, 4, 4, 0]} name="Expense Amount">
                        {expenseChartData.map((entry, index) => (
                          <Cell key={`cell-exp-${index}`} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {expenseChartData.slice(0, 3).map((exp) => (
                    <div key={exp.id} className="p-1.5 bg-slate-50 rounded-lg border border-slate-100 text-[11px]">
                      <div className="text-slate-500 truncate">{exp.name}</div>
                      <div className="font-mono font-bold text-slate-900">{formatBHD(exp.value)} ({exp.percentage}%)</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Expenses logged: <strong className="text-slate-900 font-mono">{expenses.length}</strong></span>
            <span>Total: <strong className="text-rose-700 font-mono font-bold">{formatBHD(periodExpenses)}</strong></span>
          </div>
        </div>

        {/* 5. PURCHASES VS SALES */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-indigo-600" />
                  <span>Purchases vs Sales</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Procurement inflow compared against retail sales revenue and cash turnover
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold border border-indigo-100 whitespace-nowrap">
                Trade Balance
              </span>
            </div>

            {/* Comparison summary card */}
            <div className="grid grid-cols-3 gap-2 my-3 text-center">
              <div className="p-2 bg-blue-50/60 rounded-xl border border-blue-200">
                <div className="text-[10px] uppercase font-bold text-blue-700">Total Sales</div>
                <div className="text-xs font-black font-mono text-blue-900 truncate">
                  {formatBHD(purchasesVsSalesData.salesTotal)}
                </div>
                <div className="text-[10px] text-blue-600 font-mono mt-0.5">
                  Paid: {formatBHD(purchasesVsSalesData.salesPaid)}
                </div>
              </div>
              <div className="p-2 bg-purple-50/60 rounded-xl border border-purple-200">
                <div className="text-[10px] uppercase font-bold text-purple-700">Total Purchases</div>
                <div className="text-xs font-black font-mono text-purple-900 truncate">
                  {formatBHD(purchasesVsSalesData.purchasesTotal)}
                </div>
                <div className="text-[10px] text-purple-600 font-mono mt-0.5">
                  Paid: {formatBHD(purchasesVsSalesData.purchasesPaid)}
                </div>
              </div>
              <div className={`p-2 rounded-xl border ${purchasesVsSalesData.netTradeDifference >= 0 ? 'bg-emerald-50/60 border-emerald-200 text-emerald-800' : 'bg-amber-50/60 border-amber-200 text-amber-800'}`}>
                <div className="text-[10px] uppercase font-bold">Trade Balance</div>
                <div className="text-xs font-black font-mono truncate">
                  {purchasesVsSalesData.netTradeDifference >= 0 ? '+' : ''}
                  {formatBHD(purchasesVsSalesData.netTradeDifference)}
                </div>
                <div className="text-[10px] font-semibold mt-0.5">
                  {purchasesVsSalesData.netTradeDifference >= 0 ? 'Sales Surplus' : 'Stock Investment'}
                </div>
              </div>
            </div>

            {/* Grouped BarChart */}
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={purchasesVsSalesData.chartData}
                  margin={{ top: 10, right: 10, left: 10, bottom: 10 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    tickFormatter={(val) => `${val} BD`}
                  />
                  <Tooltip content={renderCurrencyTooltip} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  <Bar dataKey="Sales" fill="#2563eb" radius={[4, 4, 0, 0]} name="Sales (Revenue)" />
                  <Bar dataKey="Purchases" fill="#9333ea" radius={[4, 4, 0, 0]} name="Purchases (PO Cost)" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>Orders: <strong className="text-slate-900 font-mono">{sales.length}</strong> Sales / <strong className="text-slate-900 font-mono">{purchases.length}</strong> POs</span>
            <span>Net Trade Flow: <strong className="text-slate-900 font-mono">{formatBHD(purchasesVsSalesData.netTradeDifference)}</strong></span>
          </div>
        </div>

        {/* 6. CUSTOMER DUE VS SUPPLIER DUE */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                  <Scale className="w-4 h-4 text-amber-600" />
                  <span>Customer Due vs Supplier Due</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Receivables liquidity (what customers owe us) vs Payables liability (what we owe suppliers)
                </p>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-bold border border-amber-100 whitespace-nowrap">
                Balance Sheet
              </span>
            </div>

            {/* Quick KPI stats row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 my-3 text-center">
              <div className="p-2 bg-rose-50/60 rounded-xl border border-rose-200">
                <div className="text-[10px] uppercase font-bold text-rose-700">Customer Due (Receivable)</div>
                <div className="text-xs font-black font-mono text-rose-900 truncate">
                  {formatBHD(dueComparisonData.totalCustomerDue)}
                </div>
                <div className="text-[10px] text-rose-600 mt-0.5">
                  {dueComparisonData.customersWithDueCount} customer accounts
                </div>
              </div>
              <div className="p-2 bg-amber-50/60 rounded-xl border border-amber-200">
                <div className="text-[10px] uppercase font-bold text-amber-700">Supplier Due (Payable)</div>
                <div className="text-xs font-black font-mono text-amber-900 truncate">
                  {formatBHD(dueComparisonData.totalSupplierDue)}
                </div>
                <div className="text-[10px] text-amber-600 mt-0.5">
                  {dueComparisonData.suppliersWithDueCount} supplier accounts
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 p-2 bg-slate-50 rounded-xl border border-slate-200">
                <div className="text-[10px] uppercase font-bold text-slate-500">Period New Due</div>
                <div className="text-xs font-black font-mono text-slate-800 truncate">
                  Cust: {formatBHD(dueComparisonData.periodCustomerDue)}
                </div>
                <div className="text-[10px] text-slate-600 font-mono mt-0.5">
                  Supp: {formatBHD(dueComparisonData.periodSupplierDue)}
                </div>
              </div>
            </div>

            {/* Comparative BarChart */}
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dueComparisonData.chartData}
                  margin={{ top: 10, right: 10, left: 10, bottom: 10 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    tickFormatter={(val) => `${val} BD`}
                  />
                  <Tooltip content={renderCurrencyTooltip} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  <Bar
                    dataKey="Customer Due (Receivable)"
                    fill="#e11d48"
                    radius={[4, 4, 0, 0]}
                    name="Customer Due (Shop Asset)"
                  />
                  <Bar
                    dataKey="Supplier Due (Payable)"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                    name="Supplier Due (Shop Liability)"
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              Receivables to Payables Ratio:{' '}
              <strong className="text-slate-900 font-mono">
                {dueComparisonData.totalSupplierDue > 0
                  ? (dueComparisonData.totalCustomerDue / dueComparisonData.totalSupplierDue).toFixed(2)
                  : 'N/A'}
                x
              </strong>
            </span>
            <span className="font-semibold text-slate-700">
              Net Debt Balance:{' '}
              <strong
                className={`font-mono ${
                  dueComparisonData.totalCustomerDue >= dueComparisonData.totalSupplierDue
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                {formatBHD(dueComparisonData.totalCustomerDue - dueComparisonData.totalSupplierDue)}
              </strong>
            </span>
          </div>
        </div>

      </div>
    </div>
  );
};
