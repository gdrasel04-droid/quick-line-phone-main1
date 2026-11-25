import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Building2,
  CreditCard,
  FileCheck2,
  Download,
  FileSpreadsheet,
  ArrowRightLeft,
  AlertCircle,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { StoreSettings } from '../../../types';
import {
  BankAccountReportResult,
  CashFlowReportResult,
  ChequePdcReportResult,
  PaymentReconciliationResult,
} from '../../../utils/financialReportsEngine';
import {
  downloadReportPdf,
  exportReportToExcel,
} from '../../../utils/universalReportExporter';

interface CashBankReportsSectionProps {
  mode: 'cash_flow' | 'bank_accounts' | 'payment_reconciliation' | 'cheques_pdc';
  cashFlowResult?: CashFlowReportResult;
  bankResult?: BankAccountReportResult;
  paymentReconResult?: PaymentReconciliationResult;
  chequeResult?: ChequePdcReportResult;
  selectedBankAccountId?: string;
  onSelectBankAccountId?: (id: string) => void;
  settings: Partial<StoreSettings>;
  shopName: string;
  periodLabel: string;
  formatBHD: (v?: number) => string;
}

export const CashBankReportsSection: React.FC<CashBankReportsSectionProps> = ({
  mode,
  cashFlowResult,
  bankResult,
  paymentReconResult,
  chequeResult,
  selectedBankAccountId = 'all',
  onSelectBankAccountId,
  settings,
  shopName,
  periodLabel,
  formatBHD,
}) => {
  const [cashFlowView, setCashFlowView] = useState<'daily' | 'monthly' | 'entries'>('daily');
  const [chequeTab, setChequeTab] = useState<'all' | 'upcoming' | 'overdue' | 'cleared' | 'bounced'>('all');
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const exportCashFlowPdf = async () => {
    if (!cashFlowResult || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Cash_Flow_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
        title: 'CASH FLOW STATEMENT & CASH REGISTER MOVEMENT',
        subtitle: 'Opening Cash -> Operating Cash Inflows & Outflows -> Closing Cash Balance',
        periodLabel: cashFlowResult.periodLabel,
        settings,
        shopName,
        orientation: 'portrait',
        summaryCards: [
          { label: 'Opening Cash Balance', value: formatBHD(cashFlowResult.openingCashBalance), tone: 'slate' },
          { label: 'Total Cash In', value: formatBHD(cashFlowResult.totalCashIn), tone: 'emerald' },
          { label: 'Total Cash Out', value: formatBHD(cashFlowResult.totalCashOut), tone: 'rose' },
          { label: 'Closing Cash Balance', value: formatBHD(cashFlowResult.closingCashBalance), tone: 'blue' },
        ],
        sections: [
          {
            title: '1. Cash Flow Categories Summary',
            columns: [
              { key: 'cat', label: 'Cash Flow Line', widthRatio: 2.8, bold: true },
              { key: 'dir', label: 'Direction', widthRatio: 0.9 },
              { key: 'amt', label: 'Amount (BHD)', align: 'right', widthRatio: 1.2, bold: true },
            ],
            rows: [
              { cat: 'Opening Cash Balance', dir: 'Opening', amt: cashFlowResult.openingCashBalance.toFixed(3), _isSubtotal: true },
              { cat: 'Cash Sales (Shop Counter)', dir: 'Cash In', amt: cashFlowResult.cashSales.toFixed(3) },
              { cat: 'Customer Due Collections', dir: 'Cash In', amt: cashFlowResult.customerDueCollections.toFixed(3) },
              { cat: 'Customer Advance Received', dir: 'Cash In', amt: cashFlowResult.customerAdvanceReceived.toFixed(3) },
              { cat: 'Repair Cash Receipts', dir: 'Cash In', amt: cashFlowResult.repairCashReceipts.toFixed(3) },
              { cat: 'Field Agent Cash Handovers', dir: 'Cash In', amt: cashFlowResult.salesmanHandovers.toFixed(3) },
              { cat: 'Other Cash Inflows', dir: 'Cash In', amt: cashFlowResult.otherCashIn.toFixed(3) },
              { cat: 'TOTAL CASH IN', dir: 'Subtotal', amt: cashFlowResult.totalCashIn.toFixed(3), _isSubtotal: true, _highlight: 'emerald' },
              { cat: 'Expense Cash Payments', dir: 'Cash Out', amt: cashFlowResult.expensePayments.toFixed(3) },
              { cat: 'Supplier Cash Payments', dir: 'Cash Out', amt: cashFlowResult.supplierPayments.toFixed(3) },
              { cat: 'Cash Purchases', dir: 'Cash Out', amt: cashFlowResult.cashPurchases.toFixed(3) },
              { cat: 'Salary & Commission Cash Payments', dir: 'Cash Out', amt: cashFlowResult.salaryAndCommissionPayments.toFixed(3) },
              { cat: 'Refunds & Advances Paid Out', dir: 'Cash Out', amt: cashFlowResult.refundsAndAdvanceOut.toFixed(3) },
              { cat: 'Other Cash Outflows', dir: 'Cash Out', amt: cashFlowResult.otherCashOut.toFixed(3) },
              { cat: 'TOTAL CASH OUT', dir: 'Subtotal', amt: cashFlowResult.totalCashOut.toFixed(3), _isSubtotal: true, _highlight: 'rose' },
              { cat: 'CLOSING CASH BALANCE', dir: 'Closing', amt: cashFlowResult.closingCashBalance.toFixed(3), _isTotal: true, _highlight: 'emerald' },
            ],
          },
          {
            title: `2. Daily Cash Continuity (${cashFlowResult.dailyBreakdown.length} Days)`,
            columns: [
              { key: 'day', label: 'Date', widthRatio: 1.2, bold: true },
              { key: 'open', label: 'Opening', align: 'right', widthRatio: 1 },
              { key: 'in', label: 'Cash In', align: 'right', widthRatio: 1 },
              { key: 'out', label: 'Cash Out', align: 'right', widthRatio: 1 },
              { key: 'close', label: 'Closing', align: 'right', widthRatio: 1.1, bold: true },
            ],
            rows: cashFlowResult.dailyBreakdown.map((d) => ({
              day: d.periodKey,
              open: d.openingBalance.toFixed(3),
              in: d.cashIn.toFixed(3),
              out: d.cashOut.toFixed(3),
              close: d.closingBalance.toFixed(3),
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportCashFlowExcel = () => {
    if (!cashFlowResult) return;
    exportReportToExcel({
      fileName: `Cash_Flow_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`,
      reportTitle: 'CASH FLOW REPORT',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: cashFlowResult.periodLabel,
      summaryRows: [
        { label: 'Opening Cash Balance', value: cashFlowResult.openingCashBalance },
        { label: 'Cash Sales', value: cashFlowResult.cashSales },
        { label: 'Customer Due Collections', value: cashFlowResult.customerDueCollections },
        { label: 'Customer Advance Received', value: cashFlowResult.customerAdvanceReceived },
        { label: 'Total Cash In', value: cashFlowResult.totalCashIn },
        { label: 'Expense Payments', value: cashFlowResult.expensePayments },
        { label: 'Supplier Payments', value: cashFlowResult.supplierPayments },
        { label: 'Salary & Commission Payments', value: cashFlowResult.salaryAndCommissionPayments },
        { label: 'Total Cash Out', value: cashFlowResult.totalCashOut },
        { label: 'Closing Cash Balance', value: cashFlowResult.closingCashBalance },
      ],
      sheets: [
        {
          sheetName: 'Daily Cash Flow',
          title: 'Daily Opening -> In/Out -> Closing Continuity',
          headers: ['Date', 'Opening (BHD)', 'Cash In (BHD)', 'Cash Out (BHD)', 'Net Change (BHD)', 'Closing (BHD)', 'Transactions'],
          rows: cashFlowResult.dailyBreakdown.map((b) => [
            b.periodKey,
            b.openingBalance,
            b.cashIn,
            b.cashOut,
            b.netChange,
            b.closingBalance,
            b.txCount,
          ]),
        },
        {
          sheetName: 'Monthly Cash Flow',
          title: 'Monthly Cash Continuity',
          headers: ['Month', 'Opening (BHD)', 'Cash In (BHD)', 'Cash Out (BHD)', 'Net Change (BHD)', 'Closing (BHD)', 'Transactions'],
          rows: cashFlowResult.monthlyBreakdown.map((b) => [
            b.periodKey,
            b.openingBalance,
            b.cashIn,
            b.cashOut,
            b.netChange,
            b.closingBalance,
            b.txCount,
          ]),
        },
        {
          sheetName: 'All Cash Entries',
          title: 'All Cash Movement Transactions',
          headers: ['Date', 'Category', 'Direction', 'Reference', 'Party', 'Amount (BHD)', 'Notes'],
          rows: cashFlowResult.entries.map((e) => [
            e.date,
            e.category,
            e.direction.toUpperCase(),
            e.reference,
            e.partyName,
            e.amount,
            e.notes,
          ]),
        },
      ],
    });
  };

  const exportBankPdf = async () => {
    if (!bankResult || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Bank_Account_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
        title: 'BANK ACCOUNT & SETTLEMENT RECONCILIATION REPORT',
        subtitle: 'Multi-Bank Balances, Card/BenefitPay Deposits, Cleared Cheques & Inter-Bank Transfers',
        periodLabel: bankResult.periodLabel,
        settings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Opening Bank Total', value: formatBHD(bankResult.totals.openingBalanceAtStart), tone: 'slate' },
          { label: 'External Deposits In', value: formatBHD(bankResult.totals.totalExternalIn), tone: 'emerald' },
          { label: 'Card & BenefitPay In', value: formatBHD(bankResult.totals.cardAndBenefitSettlementTotal), tone: 'blue' },
          { label: 'External Payouts Out', value: formatBHD(bankResult.totals.totalExternalOut), tone: 'rose' },
          { label: 'Closing Bank Balance', value: formatBHD(bankResult.totals.totalClosingBalance), tone: 'indigo' },
        ],
        sections: [
          {
            title: '1. Account-by-Account Summary',
            columns: [
              { key: 'bank', label: 'Bank Account', widthRatio: 1.8, bold: true },
              { key: 'open', label: 'Opening', align: 'right', widthRatio: 0.9 },
              { key: 'card', label: 'Card/Benefit', align: 'right', widthRatio: 0.95 },
              { key: 'inTot', label: 'Total In', align: 'right', widthRatio: 0.9 },
              { key: 'outTot', label: 'Total Out', align: 'right', widthRatio: 0.9 },
              { key: 'close', label: 'Closing', align: 'right', widthRatio: 1.0, bold: true },
            ],
            rows: bankResult.accounts.map((a) => ({
              bank: a.isUnassigned ? 'General / Unassigned Pool' : `${a.bankName} — ${a.accountName}`,
              open: a.openingBalanceAtStart.toFixed(3),
              card: a.cardAndBenefitIn.toFixed(3),
              inTot: a.totalIn.toFixed(3),
              outTot: a.totalOut.toFixed(3),
              close: a.closingBalance.toFixed(3),
            })),
          },
          {
            title: `2. Bank Ledger Transactions (${bankResult.transactions.length} Rows)`,
            columns: [
              { key: 'date', label: 'Date', widthRatio: 0.9 },
              { key: 'account', label: 'Bank Account', widthRatio: 1.4 },
              { key: 'type', label: 'Type', widthRatio: 1.2 },
              { key: 'ref', label: 'Reference', widthRatio: 1.1, bold: true },
              { key: 'party', label: 'Party / Notes', widthRatio: 1.6 },
              { key: 'amt', label: 'Amount (BHD)', align: 'right', widthRatio: 0.95, bold: true },
            ],
            rows: bankResult.transactions.map((t) => ({
              date: t.date,
              account: t.bankAccountLabel,
              type: t.isInterBankTransfer ? `${t.type} (Transfer)` : t.type,
              ref: t.reference,
              party: `${t.partyName}${t.notes ? ` • ${t.notes}` : ''}`,
              amt: `${t.direction === 'in' ? '+' : '-'}${t.amount.toFixed(3)}`,
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportBankExcel = () => {
    if (!bankResult) return;
    exportReportToExcel({
      fileName: `Bank_Account_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`,
      reportTitle: 'BANK ACCOUNT & SETTLEMENT REPORT',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: bankResult.periodLabel,
      summaryRows: [
        { label: 'Opening Bank Balance', value: bankResult.totals.openingBalanceAtStart },
        { label: 'Total External Inflows', value: bankResult.totals.totalExternalIn },
        { label: 'Card & BenefitPay Settlements', value: bankResult.totals.cardAndBenefitSettlementTotal },
        { label: 'Total External Outflows', value: bankResult.totals.totalExternalOut },
        { label: 'Inter-Bank Transfer Volume (Excluded from P&L)', value: bankResult.totals.interBankTransferVolume },
        { label: 'Total Closing Bank Balance', value: bankResult.totals.totalClosingBalance },
      ],
      sheets: [
        {
          sheetName: 'Bank Accounts Summary',
          title: 'Account-by-Account Bank Balances',
          headers: ['Bank Name', 'Account Name', 'Account No.', 'Opening', 'Card & Benefit', 'Other In', 'Cleared Chq In', 'Transfers In', 'Total In', 'Suppliers/PO Out', 'Expenses/Payroll Out', 'Cleared Chq Out', 'Transfers Out', 'Total Out', 'Closing Balance'],
          rows: bankResult.accounts.map((a) => [
            a.bankName,
            a.accountName,
            a.accountNumber,
            a.openingBalanceAtStart,
            a.cardAndBenefitIn,
            a.otherBankIn,
            a.clearedChequesIn,
            a.interBankTransfersIn,
            a.totalIn,
            a.purchasesAndSupplierOut,
            a.expensesAndPayrollOut,
            a.clearedChequesOut,
            a.interBankTransfersOut,
            a.totalOut,
            a.closingBalance,
          ]),
        },
        {
          sheetName: 'Bank Transactions',
          title: 'Filtered Bank Ledger Entries',
          headers: ['Date', 'Bank Account', 'Type', 'Direction', 'Inter-Bank Transfer', 'Method', 'Reference', 'Party', 'Amount (BHD)', 'Notes'],
          rows: bankResult.transactions.map((t) => [
            t.date,
            t.bankAccountLabel,
            t.type,
            t.direction.toUpperCase(),
            t.isInterBankTransfer ? 'Yes (Excluded from Sales/P&L)' : 'No',
            t.paymentMethod,
            t.reference,
            t.partyName,
            t.amount,
            t.notes,
          ]),
        },
      ],
    });
  };

  const exportPaymentReconPdf = async () => {
    if (!paymentReconResult || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Payment_Reconciliation_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
        title: 'PAYMENT CHANNEL RECONCILIATION REPORT',
        subtitle: 'Cash, BenefitPay, Card Gross/Fee/Net Settlement, Advances, Credit & Cleared Cheques',
        periodLabel: paymentReconResult.periodLabel,
        settings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Cash Collected', value: formatBHD(paymentReconResult.totals.cash), tone: 'emerald' },
          { label: 'BenefitPay', value: formatBHD(paymentReconResult.totals.benefitPay), tone: 'rose' },
          { label: 'Card Net Settled', value: formatBHD(paymentReconResult.totals.cardNetSettlement), sublabel: `Fees: -${formatBHD(paymentReconResult.totals.cardFees)}`, tone: 'blue' },
          { label: 'Total Collected', value: formatBHD(paymentReconResult.totals.totalCollectedValue), tone: 'indigo' },
        ],
        sections: [
          {
            title: '1. Channel Reconciliation Totals',
            columns: [
              { key: 'channel', label: 'Payment Channel', widthRatio: 2.2, bold: true },
              { key: 'count', label: 'Tx Count', align: 'right', widthRatio: 0.7 },
              { key: 'gross', label: 'Gross Amount', align: 'right', widthRatio: 1.0 },
              { key: 'fees', label: 'POS Fees', align: 'right', widthRatio: 0.9 },
              { key: 'net', label: 'Net Settled', align: 'right', widthRatio: 1.0, bold: true },
            ],
            rows: paymentReconResult.channels.map((c) => ({
              channel: c.label,
              count: c.txCount,
              gross: c.grossAmount.toFixed(3),
              fees: c.feeAmount.toFixed(3),
              net: c.netSettledAmount.toFixed(3),
            })),
          },
          {
            title: `2. Reconciled Payment Transactions (${paymentReconResult.rows.length})`,
            columns: [
              { key: 'date', label: 'Date', widthRatio: 0.85 },
              { key: 'source', label: 'Source', widthRatio: 1.2 },
              { key: 'ref', label: 'Reference', widthRatio: 1.1, bold: true },
              { key: 'party', label: 'Customer', widthRatio: 1.4 },
              { key: 'method', label: 'Channel', widthRatio: 1.0 },
              { key: 'gross', label: 'Gross', align: 'right', widthRatio: 0.85 },
              { key: 'fee', label: 'Fee', align: 'right', widthRatio: 0.75 },
              { key: 'net', label: 'Net (BHD)', align: 'right', widthRatio: 0.9, bold: true },
            ],
            rows: paymentReconResult.rows.map((r) => ({
              date: r.date,
              source: r.source,
              ref: r.reference,
              party: r.partyName,
              method: r.paymentMethodLabel,
              gross: r.grossAmount.toFixed(3),
              fee: r.feeAmount.toFixed(3),
              net: r.netAmount.toFixed(3),
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportPaymentReconExcel = () => {
    if (!paymentReconResult) return;
    exportReportToExcel({
      fileName: `Payment_Reconciliation_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`,
      reportTitle: 'PAYMENT CHANNEL RECONCILIATION REPORT',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: paymentReconResult.periodLabel,
      summaryRows: [
        { label: 'Cash Collected', value: paymentReconResult.totals.cash },
        { label: 'BenefitPay', value: paymentReconResult.totals.benefitPay },
        { label: 'Card Gross Volume', value: paymentReconResult.totals.cardGross },
        { label: 'Card POS Fees', value: paymentReconResult.totals.cardFees },
        { label: 'Card Net Settlement', value: paymentReconResult.totals.cardNetSettlement },
        { label: 'Bank Transfers', value: paymentReconResult.totals.bankTransfer },
        { label: 'Customer Advance Applied', value: paymentReconResult.totals.customerAdvanceApplied },
        { label: 'Customer Credit On Account', value: paymentReconResult.totals.customerCreditOnAccount },
        { label: 'Cleared Cheques In', value: paymentReconResult.totals.clearedChequesIn },
        { label: 'Total Cash/Bank/Cheque Collected', value: paymentReconResult.totals.totalCollectedValue },
      ],
      sheets: [
        {
          sheetName: 'Channel Totals',
          title: 'Payment Channel Summary',
          headers: ['Channel', 'Transactions', 'Gross (BHD)', 'Fee (BHD)', 'Net Settled (BHD)'],
          rows: paymentReconResult.channels.map((c) => [c.label, c.txCount, c.grossAmount, c.feeAmount, c.netSettledAmount]),
        },
        {
          sheetName: 'All Payments',
          title: 'Full Reconciled Payment Ledger',
          headers: ['Date', 'Source', 'Reference', 'Customer', 'Channel', 'Gross (BHD)', 'Fee (BHD)', 'Net (BHD)', 'Status'],
          rows: paymentReconResult.rows.map((r) => [
            r.date,
            r.source,
            r.reference,
            r.partyName,
            r.paymentMethodLabel,
            r.grossAmount,
            r.feeAmount,
            r.netAmount,
            r.status,
          ]),
        },
      ],
    });
  };

  const filteredCheques = useMemo(() => {
    if (!chequeResult) return [];
    if (chequeTab === 'upcoming') return chequeResult.upcomingPdcs;
    if (chequeTab === 'overdue') return chequeResult.overdueCheques;
    if (chequeTab === 'cleared') return chequeResult.clearedTransactions;
    if (chequeTab === 'bounced') return chequeResult.bouncedOrCancelled;
    return chequeResult.cheques;
  }, [chequeResult, chequeTab]);

  const exportChequePdf = async () => {
    if (!chequeResult || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      await downloadReportPdf({
        fileName: `Cheque_PDC_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`,
        title: 'CHEQUE & POST-DATED CHEQUE (PDC) REGISTER',
        subtitle: 'Accounting Rule: Only CLEARED cheques impact Bank/Cash balances; Pending/Bounced/Cancelled are tracked separately',
        periodLabel: chequeResult.periodLabel,
        settings,
        shopName,
        orientation: 'landscape',
        summaryCards: [
          { label: 'Incoming Pending PDC', value: formatBHD(chequeResult.totals.incomingPending), tone: 'amber' },
          { label: 'Incoming Cleared', value: formatBHD(chequeResult.totals.incomingCleared), tone: 'emerald' },
          { label: 'Outgoing Pending PDC', value: formatBHD(chequeResult.totals.outgoingPending), tone: 'blue' },
          { label: 'Overdue Pending', value: formatBHD(chequeResult.totals.overdueAmount), tone: 'rose' },
        ],
        sections: [
          {
            title: `Cheques Register (${filteredCheques.length} Records)`,
            columns: [
              { key: 'num', label: 'Cheque No.', widthRatio: 1.0, bold: true },
              { key: 'dir', label: 'Direction', widthRatio: 0.85 },
              { key: 'party', label: 'Party Name', widthRatio: 1.5 },
              { key: 'bank', label: 'Bank Account', widthRatio: 1.4 },
              { key: 'issue', label: 'Issue Date', widthRatio: 0.9 },
              { key: 'due', label: 'Due Date', widthRatio: 0.9 },
              { key: 'status', label: 'Status', widthRatio: 0.85, bold: true },
              { key: 'amt', label: 'Amount (BHD)', align: 'right', widthRatio: 0.95, bold: true },
            ],
            rows: filteredCheques.map((c) => ({
              num: c.chequeNumber,
              dir: c.direction === 'incoming' ? 'Incoming' : 'Outgoing',
              party: c.partyName,
              bank: c.bankAccountName || c.bankName || '-',
              issue: c.issueDate,
              due: c.dueDate,
              status: c.status.toUpperCase(),
              amt: (c.amount || 0).toFixed(3),
              _highlight: c.status === 'bounced' ? 'rose' : c.status === 'cleared' ? 'emerald' : undefined,
            })),
          },
        ],
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const exportChequeExcel = () => {
    if (!chequeResult) return;
    exportReportToExcel({
      fileName: `Cheque_PDC_Report_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`,
      reportTitle: 'CHEQUE & PDC REGISTER',
      shopName,
      shopAddress: settings?.address || settings?.location,
      shopPhone: settings?.phone,
      shopCr: settings?.crNumber,
      shopVat: settings?.vatNumber,
      periodLabel: chequeResult.periodLabel,
      summaryRows: [
        { label: 'Incoming Pending PDC', value: chequeResult.totals.incomingPending },
        { label: 'Incoming Cleared', value: chequeResult.totals.incomingCleared },
        { label: 'Outgoing Pending PDC', value: chequeResult.totals.outgoingPending },
        { label: 'Outgoing Cleared', value: chequeResult.totals.outgoingCleared },
        { label: 'Overdue Pending Cheques', value: chequeResult.totals.overdueAmount },
        { label: 'Bounced Cheques Amount', value: chequeResult.totals.bouncedAmount },
      ],
      sheets: [
        {
          sheetName: 'Cheques Register',
          title: 'All Filtered Cheques & PDCs',
          headers: ['Cheque No.', 'Direction', 'Party', 'Bank', 'Issue Date', 'Due Date', 'Cleared Date', 'Status', 'Amount (BHD)', 'Notes'],
          rows: filteredCheques.map((c) => [
            c.chequeNumber,
            c.direction,
            c.partyName,
            c.bankAccountName || c.bankName || '',
            c.issueDate,
            c.dueDate,
            c.clearedDate || '',
            c.status.toUpperCase(),
            c.amount,
            c.notes || '',
          ]),
        },
        {
          sheetName: 'Bank Summary',
          title: 'Bank-Wise Cheque Breakdown',
          headers: ['Bank', 'Count', 'Incoming Cleared', 'Incoming Pending', 'Outgoing Cleared', 'Outgoing Pending', 'Bounced'],
          rows: chequeResult.bankSummaries.map((b) => [
            b.bankName,
            b.count,
            b.incomingCleared,
            b.incomingPending,
            b.outgoingCleared,
            b.outgoingPending,
            b.bouncedCount,
          ]),
        },
      ],
    });
  };

  if (mode === 'cash_flow' && cashFlowResult) {
    const activeBuckets =
      cashFlowView === 'daily' ? cashFlowResult.dailyBreakdown : cashFlowResult.monthlyBreakdown;

    return (
      <div className="space-y-5 animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
              <Banknote className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">Cash Flow Statement ({cashFlowResult.periodLabel})</h3>
              <p className="text-xs text-slate-500">Strict cash-in-till tracking: Opening Cash -&gt; Inflows/Outflows -&gt; Closing Cash</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportCashFlowPdf}
              disabled={isExportingPdf}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
            </button>
            <button
              type="button"
              onClick={exportCashFlowExcel}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'Opening Cash', val: cashFlowResult.openingCashBalance, cls: 'text-slate-900' },
            { label: 'Total Cash In', val: cashFlowResult.totalCashIn, cls: 'text-emerald-700' },
            { label: 'Total Cash Out', val: cashFlowResult.totalCashOut, cls: 'text-rose-700' },
            { label: 'Net Cash Flow', val: cashFlowResult.netCashFlow, cls: cashFlowResult.netCashFlow >= 0 ? 'text-blue-700' : 'text-rose-700' },
            { label: 'Closing Cash Balance', val: cashFlowResult.closingCashBalance, cls: 'text-indigo-700' },
          ].map((c) => (
            <div key={c.label} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-400 uppercase">{c.label}</div>
              <div className={`text-xl font-black font-mono mt-1 ${c.cls}`}>{formatBHD(c.val)}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <h4 className="font-black text-emerald-800 uppercase tracking-wider text-[11px]">Cash Inflows Breakdown</h4>
            {[
              { label: 'Cash Sales (Shop Counter)', val: cashFlowResult.cashSales },
              { label: 'Customer Due Collections', val: cashFlowResult.customerDueCollections },
              { label: 'Customer Advance Received', val: cashFlowResult.customerAdvanceReceived },
              { label: 'Repair Cash Receipts', val: cashFlowResult.repairCashReceipts },
              { label: 'Field Agent Cash Handovers', val: cashFlowResult.salesmanHandovers },
              { label: 'Other Cash Deposits / Inflows', val: cashFlowResult.otherCashIn },
            ].map((row) => (
              <div key={row.label} className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-700">{row.label}</span>
                <span className="font-mono font-bold text-emerald-700">{formatBHD(row.val)}</span>
              </div>
            ))}
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
            <h4 className="font-black text-rose-800 uppercase tracking-wider text-[11px]">Cash Outflows Breakdown</h4>
            {[
              { label: 'Expense Payments (Cash)', val: cashFlowResult.expensePayments },
              { label: 'Supplier Payments (Cash)', val: cashFlowResult.supplierPayments },
              { label: 'Cash Purchases (PO)', val: cashFlowResult.cashPurchases },
              { label: 'Salary & Commission Payments (Cash)', val: cashFlowResult.salaryAndCommissionPayments },
              { label: 'Refunds & Advance Payouts', val: cashFlowResult.refundsAndAdvanceOut },
              { label: 'Other Cash Outflows', val: cashFlowResult.otherCashOut },
            ].map((row) => (
              <div key={row.label} className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-700">{row.label}</span>
                <span className="font-mono font-bold text-rose-700">{formatBHD(row.val)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-black text-slate-900">Cash Continuity &amp; Ledger</h4>
            <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
              {[
                { id: 'daily', label: `Daily (${cashFlowResult.dailyBreakdown.length})` },
                { id: 'monthly', label: `Monthly (${cashFlowResult.monthlyBreakdown.length})` },
                { id: 'entries', label: `All Cash Entries (${cashFlowResult.entries.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setCashFlowView(t.id as any)}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    cashFlowView === t.id ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            {cashFlowView === 'entries' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Reference</th>
                    <th className="py-2 px-3">Party / Notes</th>
                    <th className="py-2 px-3 text-right">Amount (BHD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cashFlowResult.entries.slice(0, 150).map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono">{e.date}</td>
                      <td className="py-2 px-3 font-semibold">{e.category}</td>
                      <td className="py-2 px-3 font-mono font-bold text-blue-700">{e.reference}</td>
                      <td className="py-2 px-3 text-slate-600">{e.partyName} {e.notes ? `• ${e.notes}` : ''}</td>
                      <td className={`py-2 px-3 text-right font-mono font-bold ${e.direction === 'in' ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {e.direction === 'in' ? '+' : '-'}{formatBHD(e.amount)}
                      </td>
                    </tr>
                  ))}
                  {cashFlowResult.entries.length === 0 && (
                    <tr><td colSpan={5} className="py-6 text-center text-slate-400">No cash movements in selected period.</td></tr>
                  )}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="py-2 px-3">{cashFlowView === 'daily' ? 'Date' : 'Month'}</th>
                    <th className="py-2 px-3 text-right">Opening Balance</th>
                    <th className="py-2 px-3 text-right">Cash In</th>
                    <th className="py-2 px-3 text-right">Cash Out</th>
                    <th className="py-2 px-3 text-right">Net Change</th>
                    <th className="py-2 px-3 text-right">Closing Balance</th>
                    <th className="py-2 px-3 text-center">Txns</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeBuckets.map((b) => (
                    <tr key={b.periodKey} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono font-bold">{b.periodKey}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatBHD(b.openingBalance)}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-700">+{formatBHD(b.cashIn)}</td>
                      <td className="py-2 px-3 text-right font-mono text-rose-700">-{formatBHD(b.cashOut)}</td>
                      <td className={`py-2 px-3 text-right font-mono font-bold ${b.netChange >= 0 ? 'text-blue-700' : 'text-rose-700'}`}>
                        {formatBHD(b.netChange)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-black text-slate-900">{formatBHD(b.closingBalance)}</td>
                      <td className="py-2 px-3 text-center font-mono">{b.txCount}</td>
                    </tr>
                  ))}
                  {activeBuckets.length === 0 && (
                    <tr><td colSpan={7} className="py-6 text-center text-slate-400">No cash buckets in selected period.</td></tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'bank_accounts' && bankResult) {
    return (
      <div className="space-y-5 animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">Multi-Bank Account &amp; Card/BenefitPay Report</h3>
              <p className="text-xs text-slate-500">
                Includes individual accounts &amp; general pool; inter-bank transfers excluded from P&amp;L; only cleared cheques affect balance
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSelectBankAccountId && (
              <select
                value={selectedBankAccountId}
                onChange={(e) => onSelectBankAccountId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800"
              >
                <option value="all">All Bank Accounts</option>
                {bankResult.accounts.map((a) => (
                  <option key={a.accountId} value={a.accountId}>
                    {a.isUnassigned ? 'General / Unassigned Pool' : `${a.bankName} — ${a.accountName}`}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={exportBankPdf}
              disabled={isExportingPdf}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
            </button>
            <button
              type="button"
              onClick={exportBankExcel}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: 'Opening Bank Balance', val: bankResult.totals.openingBalanceAtStart, cls: 'text-slate-900' },
            { label: 'External Deposits In', val: bankResult.totals.totalExternalIn, cls: 'text-emerald-700' },
            { label: 'Card & BenefitPay In', val: bankResult.totals.cardAndBenefitSettlementTotal, cls: 'text-blue-700' },
            { label: 'External Payouts Out', val: bankResult.totals.totalExternalOut, cls: 'text-rose-700' },
            { label: 'Closing Bank Balance', val: bankResult.totals.totalClosingBalance, cls: 'text-indigo-700' },
          ].map((c) => (
            <div key={c.label} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-400 uppercase">{c.label}</div>
              <div className={`text-xl font-black font-mono mt-1 ${c.cls}`}>{formatBHD(c.val)}</div>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-black text-slate-900">Account Balances &amp; Transfers Summary</h4>
            <span className="text-xs text-slate-500 flex items-center gap-1 font-mono">
              <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600" />
              Inter-Bank Transfer Volume: <strong>{formatBHD(bankResult.totals.interBankTransferVolume)}</strong>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <th className="py-2 px-3">Account</th>
                  <th className="py-2 px-3 text-right">Opening</th>
                  <th className="py-2 px-3 text-right">Card / Benefit</th>
                  <th className="py-2 px-3 text-right">Cleared Chq In</th>
                  <th className="py-2 px-3 text-right">Total In</th>
                  <th className="py-2 px-3 text-right">Total Out</th>
                  <th className="py-2 px-3 text-right">Closing Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bankResult.accounts.map((a) => (
                  <tr key={a.accountId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      {a.isUnassigned ? 'General / Unassigned Pool' : `${a.bankName} — ${a.accountName}`}
                      {a.accountNumber ? <div className="text-[10px] font-mono text-slate-400">{a.accountNumber}</div> : null}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{formatBHD(a.openingBalanceAtStart)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-blue-700">{formatBHD(a.cardAndBenefitIn)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-700">{formatBHD(a.clearedChequesIn)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-700 font-bold">{formatBHD(a.totalIn)}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-rose-700 font-bold">{formatBHD(a.totalOut)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-black text-slate-900">{formatBHD(a.closingBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <h4 className="text-sm font-black text-slate-900">Bank Ledger Entries ({bankResult.transactions.length})</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Account</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Reference</th>
                  <th className="py-2 px-3">Party / Notes</th>
                  <th className="py-2 px-3 text-right">Amount (BHD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bankResult.transactions.slice(0, 150).map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono">{t.date}</td>
                    <td className="py-2 px-3 font-semibold">{t.bankAccountLabel}</td>
                    <td className="py-2 px-3">
                      <span className="font-bold">{t.type}</span>
                      {t.isInterBankTransfer && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                          Transfer
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-blue-700">{t.reference}</td>
                    <td className="py-2 px-3 text-slate-600">{t.partyName} {t.notes ? `• ${t.notes}` : ''}</td>
                    <td className={`py-2 px-3 text-right font-mono font-bold ${t.direction === 'in' ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {t.direction === 'in' ? '+' : '-'}{formatBHD(t.amount)}
                    </td>
                  </tr>
                ))}
                {bankResult.transactions.length === 0 && (
                  <tr><td colSpan={6} className="py-6 text-center text-slate-400">No bank transactions in selected period.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'payment_reconciliation' && paymentReconResult) {
    return (
      <div className="space-y-5 animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">Payment Channel Reconciliation ({paymentReconResult.periodLabel})</h3>
              <p className="text-xs text-slate-500">Zero double-counting between checkout payments, customer due settlements, advances &amp; cleared cheques</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportPaymentReconPdf}
              disabled={isExportingPdf}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
            </button>
            <button
              type="button"
              onClick={exportPaymentReconExcel}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Cash + BenefitPay</div>
            <div className="text-xl font-black font-mono text-emerald-700 mt-1">
              {formatBHD(paymentReconResult.totals.cash + paymentReconResult.totals.benefitPay)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Cash: {formatBHD(paymentReconResult.totals.cash)} • Benefit: {formatBHD(paymentReconResult.totals.benefitPay)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Card Net Settlement</div>
            <div className="text-xl font-black font-mono text-blue-700 mt-1">
              {formatBHD(paymentReconResult.totals.cardNetSettlement)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Gross: {formatBHD(paymentReconResult.totals.cardGross)} • Fee: -{formatBHD(paymentReconResult.totals.cardFees)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-400 uppercase">Credit / Advance Applied</div>
            <div className="text-xl font-black font-mono text-amber-700 mt-1">
              {formatBHD(paymentReconResult.totals.customerCreditOnAccount + paymentReconResult.totals.customerAdvanceApplied)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Credit: {formatBHD(paymentReconResult.totals.customerCreditOnAccount)} • Adv: {formatBHD(paymentReconResult.totals.customerAdvanceApplied)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-indigo-200 bg-indigo-50/30 shadow-xs">
            <div className="text-[11px] font-bold text-indigo-800 uppercase">Total Collected Value</div>
            <div className="text-xl font-black font-mono text-indigo-700 mt-1">
              {formatBHD(paymentReconResult.totals.totalCollectedValue)}
            </div>
            <div className="text-[11px] text-indigo-700 mt-0.5">Cleared Chq: {formatBHD(paymentReconResult.totals.clearedChequesIn)}</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <h4 className="text-sm font-black text-slate-900">Channel Totals Summary</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <th className="py-2 px-3">Payment Channel</th>
                  <th className="py-2 px-3 text-right">Transactions</th>
                  <th className="py-2 px-3 text-right">Gross (BHD)</th>
                  <th className="py-2 px-3 text-right">Fees Deducted</th>
                  <th className="py-2 px-3 text-right">Net Settled (BHD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paymentReconResult.channels.map((c) => (
                  <tr key={c.channel} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-bold text-slate-800">{c.label}</td>
                    <td className="py-2 px-3 text-right font-mono">{c.txCount}</td>
                    <td className="py-2 px-3 text-right font-mono">{formatBHD(c.grossAmount)}</td>
                    <td className="py-2 px-3 text-right font-mono text-rose-600">{c.feeAmount > 0 ? `-${formatBHD(c.feeAmount)}` : '-'}</td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">{formatBHD(c.netSettledAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3">
          <h4 className="text-sm font-black text-slate-900">Reconciled Payment Transactions ({paymentReconResult.rows.length})</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3">Source</th>
                  <th className="py-2 px-3">Reference</th>
                  <th className="py-2 px-3">Customer</th>
                  <th className="py-2 px-3">Channel</th>
                  <th className="py-2 px-3 text-right">Gross</th>
                  <th className="py-2 px-3 text-right">Fee</th>
                  <th className="py-2 px-3 text-right">Net (BHD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paymentReconResult.rows.slice(0, 150).map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-mono">{r.date}</td>
                    <td className="py-2 px-3 font-semibold">{r.source}</td>
                    <td className="py-2 px-3 font-mono font-bold text-blue-700">{r.reference}</td>
                    <td className="py-2 px-3">{r.partyName}</td>
                    <td className="py-2 px-3 font-bold text-slate-700">{r.paymentMethodLabel}</td>
                    <td className="py-2 px-3 text-right font-mono">{formatBHD(r.grossAmount)}</td>
                    <td className="py-2 px-3 text-right font-mono text-rose-600">{r.feeAmount > 0 ? `-${formatBHD(r.feeAmount)}` : '-'}</td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">{formatBHD(r.netAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'cheques_pdc' && chequeResult) {
    return (
      <div className="space-y-5 animate-in fade-in duration-150">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 flex items-center justify-center">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">Cheque &amp; PDC Register ({chequeResult.periodLabel})</h3>
              <p className="text-xs text-slate-500">Only Cleared cheques adjust Bank &amp; Cash balances. Pending, Bounced &amp; Cancelled never affect liquidity.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportChequePdf}
              disabled={isExportingPdf}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
            </button>
            <button
              type="button"
              onClick={exportChequeExcel}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Download Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white p-4 rounded-2xl border border-amber-200 shadow-xs">
            <div className="text-[11px] font-bold text-amber-800 uppercase flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> Upcoming Incoming</div>
            <div className="text-xl font-black font-mono text-amber-700 mt-1">{formatBHD(chequeResult.totals.incomingPending)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-xs">
            <div className="text-[11px] font-bold text-emerald-800 uppercase flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Cleared In</div>
            <div className="text-xl font-black font-mono text-emerald-700 mt-1">{formatBHD(chequeResult.totals.incomingCleared)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-blue-200 shadow-xs">
            <div className="text-[11px] font-bold text-blue-800 uppercase">Outgoing Pending</div>
            <div className="text-xl font-black font-mono text-blue-700 mt-1">{formatBHD(chequeResult.totals.outgoingPending)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="text-[11px] font-bold text-slate-600 uppercase">Cleared Out</div>
            <div className="text-xl font-black font-mono text-slate-800 mt-1">{formatBHD(chequeResult.totals.outgoingCleared)}</div>
          </div>
          <div className="bg-white p-4 rounded-2xl border border-rose-200 shadow-xs">
            <div className="text-[11px] font-bold text-rose-800 uppercase flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" /> Overdue / Bounced</div>
            <div className="text-xl font-black font-mono text-rose-700 mt-1">{formatBHD(chequeResult.totals.overdueAmount + chequeResult.totals.bouncedAmount)}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200 w-fit text-xs">
          {[
            { id: 'all', label: `All Cheques (${chequeResult.cheques.length})` },
            { id: 'upcoming', label: `Upcoming PDCs (${chequeResult.upcomingPdcs.length})` },
            { id: 'overdue', label: `Overdue (${chequeResult.overdueCheques.length})` },
            { id: 'cleared', label: `Cleared (${chequeResult.clearedTransactions.length})` },
            { id: 'bounced', label: `Bounced / Cancelled (${chequeResult.bouncedOrCancelled.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setChequeTab(t.id as any)}
              className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                chequeTab === t.id ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                <th className="py-2 px-3">Cheque No.</th>
                <th className="py-2 px-3">Direction</th>
                <th className="py-2 px-3">Party</th>
                <th className="py-2 px-3">Bank Account</th>
                <th className="py-2 px-3">Issue Date</th>
                <th className="py-2 px-3">Due Date</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Amount (BHD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCheques.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-mono font-bold text-blue-700">{c.chequeNumber}</td>
                  <td className="py-2 px-3 font-bold uppercase text-[10px]">
                    {c.direction === 'incoming' ? 'Incoming (Cust)' : 'Outgoing (Supp)'}
                  </td>
                  <td className="py-2 px-3 font-semibold">{c.partyName}</td>
                  <td className="py-2 px-3 text-slate-600">{c.bankAccountName || c.bankName || '-'}</td>
                  <td className="py-2 px-3 font-mono">{c.issueDate}</td>
                  <td className="py-2 px-3 font-mono">{c.dueDate}</td>
                  <td className="py-2 px-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      c.status === 'cleared'
                        ? 'bg-emerald-100 text-emerald-800'
                        : c.status === 'bounced'
                        ? 'bg-rose-100 text-rose-800'
                        : c.status === 'cancelled'
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">{formatBHD(c.amount)}</td>
                </tr>
              ))}
              {filteredCheques.length === 0 && (
                <tr><td colSpan={8} className="py-6 text-center text-slate-400">No cheque records in this view.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return null;
};
