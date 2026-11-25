import React, { useState, useMemo } from 'react';
import {
  Landmark,
  Banknote,
  Coins,
  Briefcase,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  Filter,
  Calendar,
  Clock,
  Printer,
  ShieldCheck,
  ShieldAlert,
  Edit2,
  RefreshCw,
  X,
  ChevronDown,
  Info,
  CheckCircle2,
  FileSpreadsheet,
  Layers,
  TrendingUp,
  CreditCard,
  Building2,
  Receipt,
  UserCheck,
  Trash2,
  AlertTriangle,
  Check,
  Plus,
  Star,
  AlertCircle,
  Ban,
  Power,
  FileCheck,
  ArrowRightLeft,
  Download,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { formatBHD } from '../../services/storage';
import { downloadReportPdf, exportReportToExcel } from '../../utils/universalReportExporter';
import {
  CashBankTransaction,
  CashBankSource,
  CashBankDirection,
  BankAccount,
  ChequeRecord,
  ChequeDirection,
  ChequeStatus,
  ChequePartyType,
} from '../../types';

interface CashBankViewProps {
  onNavigateModule?: (moduleId: string) => void;
}

export const CashBankView: React.FC<CashBankViewProps> = ({ onNavigateModule }) => {
  const { storage, state, activeUser } = useStorage();

  const summary = useMemo(() => storage.getCashAndBankSummary(), [storage, state]);
  const allTransactions = useMemo(() => storage.getCashAndBankTransactions(), [storage, state]);
  const bankAccounts = useMemo(() => storage.getBankAccounts(), [storage, state]);
  const activeBankAccounts = useMemo(() => bankAccounts.filter((b) => b.active !== false), [bankAccounts]);
  const cheques = useMemo(() => storage.getCheques(), [storage, state]);
  const chequeSummary = useMemo(
    () => summary.pendingChequesSummary || storage.getChequeSummary(),
    [summary, storage]
  );
  const salesmen = storage.getSalesmen();

  // Top Sub-Tab
  const [activeTab, setActiveTab] = useState<'ledger' | 'bank_accounts' | 'cheques'>('ledger');

  // Filters (Ledger)
  const [sourceFilter, setSourceFilter] = useState<CashBankSource | 'all'>('all');
  const [bankAccountFilter, setBankAccountFilter] = useState<string>('all');
  const [directionFilter, setDirectionFilter] = useState<CashBankDirection | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [dateRange, setDateRange] = useState<'all' | 'today' | 'this_week' | 'this_month' | 'custom'>('all');
  const [customDate, setCustomDate] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Filters (Cheques & PDC)
  const [chequeDirectionFilter, setChequeDirectionFilter] = useState<ChequeDirection | 'all'>('all');
  const [chequeStatusFilter, setChequeStatusFilter] = useState<ChequeStatus | 'all'>('all');
  const [chequeSearch, setChequeSearch] = useState<string>('');

  // Opening Balance Modal
  const [openingBalanceModalOpen, setOpeningBalanceModalOpen] = useState<boolean>(false);
  const [inputCashOpening, setInputCashOpening] = useState<string>(String(summary.cashOpeningBalance || '0'));
  const [inputBankOpening, setInputBankOpening] = useState<string>(String(summary.bankOpeningBalance || '0'));
  const [openingBalanceSuccess, setOpeningBalanceSuccess] = useState<string>('');
  const [openingBalanceError, setOpeningBalanceError] = useState<string>('');

  // Detail Modal
  const [selectedTx, setSelectedTx] = useState<CashBankTransaction | null>(null);

  // Admin-Only Edit Transaction State
  const [editModalOpen, setEditModalOpen] = useState<boolean>(false);
  const [txToEdit, setTxToEdit] = useState<CashBankTransaction | null>(null);
  const [editAmount, setEditAmount] = useState<string>('');
  const [editSource, setEditSource] = useState<CashBankSource>('cash');
  const [editMethod, setEditMethod] = useState<string>('cash');
  const [editBankAccountId, setEditBankAccountId] = useState<string>('');
  const [editDate, setEditDate] = useState<string>('');
  const [editNotes, setEditNotes] = useState<string>('');
  const [editParty, setEditParty] = useState<string>('');
  const [editError, setEditError] = useState<string>('');

  // Admin-Only Delete Confirmation Modal State
  const [deleteModalOpen, setDeleteModalOpen] = useState<boolean>(false);
  const [txToDelete, setTxToDelete] = useState<CashBankTransaction | null>(null);
  const [deleteError, setDeleteError] = useState<string>('');
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Bank Account CRUD Modal State
  const [bankAcctModalOpen, setBankAcctModalOpen] = useState<boolean>(false);
  const [editingBankAcct, setEditingBankAcct] = useState<BankAccount | null>(null);
  const [acctBankName, setAcctBankName] = useState<string>('');
  const [acctName, setAcctName] = useState<string>('');
  const [acctNumber, setAcctNumber] = useState<string>('');
  const [acctIban, setAcctIban] = useState<string>('');
  const [acctOpening, setAcctOpening] = useState<string>('0');
  const [acctActive, setAcctActive] = useState<boolean>(true);
  const [acctDefault, setAcctDefault] = useState<boolean>(false);
  const [acctNotes, setAcctNotes] = useState<string>('');
  const [acctError, setAcctError] = useState<string>('');
  const [bankAcctToDelete, setBankAcctToDelete] = useState<BankAccount | null>(null);

  // Cheque / PDC CRUD & Action Modals
  const [chequeModalOpen, setChequeModalOpen] = useState<boolean>(false);
  const [editingCheque, setEditingCheque] = useState<ChequeRecord | null>(null);
  const [chqDirection, setChqDirection] = useState<ChequeDirection>('incoming');
  const [chqPartyType, setChqPartyType] = useState<ChequePartyType>('customer');
  const [chqPartyId, setChqPartyId] = useState<string>('');
  const [chqPartyName, setChqPartyName] = useState<string>('');
  const [chqNumber, setChqNumber] = useState<string>('');
  const [chqBankName, setChqBankName] = useState<string>('');
  const [chqBankAccountId, setChqBankAccountId] = useState<string>('');
  const [chqAccountNumber, setChqAccountNumber] = useState<string>('');
  const [chqAmount, setChqAmount] = useState<string>('');
  const [chqIssueDate, setChqIssueDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [chqDueDate, setChqDueDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [chqStatus, setChqStatus] = useState<ChequeStatus>('pending');
  const [chqClearedDate, setChqClearedDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [chqReferenceNo, setChqReferenceNo] = useState<string>('');
  const [chqNotes, setChqNotes] = useState<string>('');
  const [chqError, setChqError] = useState<string>('');

  // Clear Cheque Confirmation Modal
  const [clearChequeTarget, setClearChequeTarget] = useState<ChequeRecord | null>(null);
  const [clearDateInput, setClearDateInput] = useState<string>(new Date().toISOString().slice(0, 10));
  const [clearBankAcctId, setClearBankAcctId] = useState<string>('');
  const [clearError, setClearError] = useState<string>('');

  // Bounce Cheque Modal
  const [bounceChequeTarget, setBounceChequeTarget] = useState<ChequeRecord | null>(null);
  const [bounceReasonInput, setBounceReasonInput] = useState<string>('');

  // Delete Cheque Modal
  const [deleteChequeTarget, setDeleteChequeTarget] = useState<ChequeRecord | null>(null);

  // Inter-Bank Transfer Modal
  const [transferModalOpen, setTransferModalOpen] = useState<boolean>(false);
  const [trfFromAcctId, setTrfFromAcctId] = useState<string>('');
  const [trfToAcctId, setTrfToAcctId] = useState<string>('');
  const [trfAmount, setTrfAmount] = useState<string>('');
  const [trfDate, setTrfDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [trfReference, setTrfReference] = useState<string>('');
  const [trfNotes, setTrfNotes] = useState<string>('');
  const [trfError, setTrfError] = useState<string>('');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);

  // User Notifications
  const [actionSuccessNotice, setActionSuccessNotice] = useState<string>('');
  const [permissionNotice, setPermissionNotice] = useState<string>('');

  const showSuccess = (msg: string) => {
    setActionSuccessNotice(msg);
    setTimeout(() => setActionSuccessNotice(''), 4500);
  };

  const showPermError = (msg: string) => {
    setPermissionNotice(msg);
    setTimeout(() => setPermissionNotice(''), 4000);
  };

  const permissions = storage.getUserPermissions(activeUser);
  const canEditCashBank = permissions.isSuperAdmin || permissions.isAdmin || permissions.actions.edit;
  const canDeleteCashBank = permissions.isSuperAdmin || permissions.isAdmin || permissions.canDeleteRecords;
  const canEditOpeningBalances =
    permissions.isSuperAdmin ||
    permissions.isAdmin ||
    permissions.canManageSettings ||
    permissions.actions.edit;

  // Open Edit Modal
  const handleOpenEdit = (tx: CashBankTransaction, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!canEditCashBank) {
      showPermError('Access Denied: Your assigned role does not have permission to edit Cash & Bank transactions.');
      return;
    }
    setTxToEdit(tx);
    setEditAmount(String(tx.amount));
    setEditSource(tx.source);
    setEditMethod(tx.paymentMethod);
    setEditBankAccountId(tx.bankAccountId || '');
    setEditDate(tx.date);
    setEditNotes(tx.notes || '');
    setEditParty(tx.partyName || '');
    setEditError('');
    setEditModalOpen(true);
  };

  // Save Edit Transaction
  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCashBank) {
      setEditError('Access Denied: Your assigned role does not have permission to edit Cash & Bank transactions.');
      return;
    }
    if (!txToEdit) return;

    const val = parseFloat(editAmount);
    if (isNaN(val) || val <= 0) {
      setEditError('Please enter a valid positive transaction amount in BHD.');
      return;
    }

    const res = storage.editCashBankTransaction(txToEdit.id, {
      amount: val,
      source: editSource,
      paymentMethod: editMethod,
      bankAccountId: editSource === 'bank' ? editBankAccountId : undefined,
      date: editDate,
      notes: editNotes,
      partyName: editParty,
    });

    if (res.success) {
      showSuccess(res.message);
      setEditModalOpen(false);
      setTxToEdit(null);
      if (selectedTx?.id === txToEdit.id) {
        setSelectedTx(null);
      }
    } else {
      setEditError(res.message || 'Failed to update transaction.');
    }
  };

  // Open Delete Confirmation Modal
  const handleOpenDelete = (tx: CashBankTransaction, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!canDeleteCashBank) {
      showPermError('Access Denied: Your assigned role does not have permission to delete Cash & Bank transactions.');
      return;
    }
    setTxToDelete(tx);
    setDeleteError('');
    setDeleteModalOpen(true);
  };

  // Confirm Delete Transaction
  const handleConfirmDelete = () => {
    if (!canDeleteCashBank) {
      setDeleteError('Access Denied: Your assigned role does not have permission to delete Cash & Bank transactions.');
      return;
    }
    if (!txToDelete) return;

    setIsDeleting(true);
    const res = storage.deleteCashBankTransaction(txToDelete.id);
    setIsDeleting(false);

    if (res.success) {
      showSuccess(res.message);
      setDeleteModalOpen(false);
      if (selectedTx?.id === txToDelete.id) {
        setSelectedTx(null);
      }
      setTxToDelete(null);
    } else {
      setDeleteError(res.message || 'Failed to delete and reverse transaction.');
    }
  };

  // Bank Account Modal Helpers
  const handleOpenAddBankAccount = () => {
    if (!canEditCashBank && !canEditOpeningBalances) {
      showPermError('Access Denied: Permission required to manage Bank Accounts.');
      return;
    }
    setEditingBankAcct(null);
    setAcctBankName('');
    setAcctName('');
    setAcctNumber('');
    setAcctIban('');
    setAcctOpening('0');
    setAcctActive(true);
    setAcctDefault(bankAccounts.length === 0);
    setAcctNotes('');
    setAcctError('');
    setBankAcctModalOpen(true);
  };

  const handleOpenEditBankAccount = (acct: BankAccount) => {
    if (!canEditCashBank && !canEditOpeningBalances) {
      showPermError('Access Denied: Permission required to edit Bank Accounts.');
      return;
    }
    setEditingBankAcct(acct);
    setAcctBankName(acct.bankName);
    setAcctName(acct.accountName);
    setAcctNumber(acct.accountNumber);
    setAcctIban(acct.iban || '');
    setAcctOpening(String(acct.openingBalance || 0));
    setAcctActive(acct.active !== false);
    setAcctDefault(Boolean(acct.isDefault));
    setAcctNotes(acct.notes || '');
    setAcctError('');
    setBankAcctModalOpen(true);
  };

  const handleSaveBankAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const openVal = parseFloat(acctOpening || '0');
    if (isNaN(openVal) || openVal < 0) {
      setAcctError('Opening balance must be 0.000 or greater.');
      return;
    }
    if (editingBankAcct) {
      const res = storage.updateBankAccount(editingBankAcct.id, {
        bankName: acctBankName,
        accountName: acctName,
        accountNumber: acctNumber,
        iban: acctIban,
        openingBalance: openVal,
        active: acctActive,
        isDefault: acctDefault,
        notes: acctNotes,
      });
      if (!res.success) {
        setAcctError(res.error || 'Failed to update bank account.');
        return;
      }
      showSuccess(`Bank Account "${res.account?.bankName} — ${res.account?.accountName}" updated.`);
    } else {
      const res = storage.addBankAccount({
        bankName: acctBankName,
        accountName: acctName,
        accountNumber: acctNumber,
        iban: acctIban,
        openingBalance: openVal,
        active: acctActive,
        isDefault: acctDefault,
        notes: acctNotes,
      });
      if (!res.success) {
        setAcctError(res.error || 'Failed to create bank account.');
        return;
      }
      showSuccess(`Bank Account "${res.account?.bankName} — ${res.account?.accountName}" added.`);
    }
    setBankAcctModalOpen(false);
    setEditingBankAcct(null);
  };

  // Cheque / PDC Modal Helpers
  const handleOpenAddCheque = () => {
    if (!canEditCashBank) {
      showPermError('Access Denied: Permission required to add cheques / PDCs.');
      return;
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    const defaultAcct = activeBankAccounts.find((a) => a.isDefault) || (activeBankAccounts.length === 1 ? activeBankAccounts[0] : undefined);
    setEditingCheque(null);
    setChqDirection('incoming');
    setChqPartyType('customer');
    setChqPartyId('');
    setChqPartyName('');
    setChqNumber('');
    setChqBankAccountId(defaultAcct?.id || '');
    setChqBankName(defaultAcct?.bankName || '');
    setChqAccountNumber(defaultAcct?.accountNumber || '');
    setChqAmount('');
    setChqIssueDate(todayStr);
    setChqDueDate(todayStr);
    setChqStatus('pending');
    setChqClearedDate(todayStr);
    setChqReferenceNo('');
    setChqNotes('');
    setChqError('');
    setChequeModalOpen(true);
  };

  const handleOpenEditCheque = (ch: ChequeRecord) => {
    if (!canEditCashBank) {
      showPermError('Access Denied: Permission required to edit cheques.');
      return;
    }
    setEditingCheque(ch);
    setChqDirection(ch.direction);
    setChqPartyType(ch.partyType);
    setChqPartyId(ch.partyId || '');
    setChqPartyName(ch.partyName);
    setChqNumber(ch.chequeNumber);
    setChqBankAccountId(ch.bankAccountId || '');
    setChqBankName(ch.bankName);
    setChqAccountNumber(ch.accountNumber || '');
    setChqAmount(String(ch.amount));
    setChqIssueDate(ch.issueDate);
    setChqDueDate(ch.dueDate);
    setChqStatus(ch.status);
    setChqClearedDate(ch.clearedDate || new Date().toISOString().slice(0, 10));
    setChqReferenceNo(ch.referenceNo || '');
    setChqNotes(ch.notes || '');
    setChqError('');
    setChequeModalOpen(true);
  };

  const handleSaveCheque = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(chqAmount);
    if (isNaN(amt) || amt <= 0) {
      setChqError('Please enter a valid positive cheque amount in BHD.');
      return;
    }
    if (editingCheque) {
      const res = storage.updateCheque(editingCheque.id, {
        chequeNumber: chqNumber,
        direction: chqDirection,
        bankName: chqBankName,
        bankAccountId: chqBankAccountId || undefined,
        accountNumber: chqAccountNumber || undefined,
        partyType: chqPartyType,
        partyId: chqPartyId || undefined,
        partyName: chqPartyName,
        amount: amt,
        issueDate: chqIssueDate,
        dueDate: chqDueDate,
        status: chqStatus,
        clearedDate: chqStatus === 'cleared' ? chqClearedDate : undefined,
        referenceNo: chqReferenceNo || undefined,
        notes: chqNotes || undefined,
      });
      if (!res.success) {
        setChqError(res.error || 'Failed to update cheque.');
        return;
      }
      showSuccess(`Cheque #${res.cheque?.chequeNumber} updated (${res.cheque?.status.toUpperCase()}).`);
    } else {
      const res = storage.addCheque({
        chequeNumber: chqNumber,
        direction: chqDirection,
        bankName: chqBankName,
        bankAccountId: chqBankAccountId || undefined,
        accountNumber: chqAccountNumber || undefined,
        partyType: chqPartyType,
        partyId: chqPartyId || undefined,
        partyName: chqPartyName,
        amount: amt,
        issueDate: chqIssueDate,
        dueDate: chqDueDate,
        status: chqStatus,
        clearedDate: chqStatus === 'cleared' ? chqClearedDate : undefined,
        referenceNo: chqReferenceNo || undefined,
        notes: chqNotes || undefined,
      });
      if (!res.success) {
        setChqError(res.error || 'Failed to add cheque.');
        return;
      }
      showSuccess(
        res.cheque?.status === 'cleared'
          ? `Cheque #${res.cheque.chequeNumber} added as CLEARED — Bank balance updated.`
          : `Cheque / PDC #${res.cheque?.chequeNumber} added as ${res.cheque?.status.toUpperCase()} (Bank balance untouched until cleared).`
      );
    }
    setChequeModalOpen(false);
    setEditingCheque(null);
  };

  const handleOpenClearCheque = (ch: ChequeRecord) => {
    if (!canEditCashBank) {
      showPermError('Access Denied: Permission required to clear cheques.');
      return;
    }
    const defaultAcct = ch.bankAccountId || (activeBankAccounts.length === 1 ? activeBankAccounts[0].id : activeBankAccounts.find((a) => a.isDefault)?.id || '');
    setClearChequeTarget(ch);
    setClearDateInput(new Date().toISOString().slice(0, 10));
    setClearBankAcctId(defaultAcct);
    setClearError('');
  };

  const handleConfirmClearCheque = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clearChequeTarget) return;
    if (activeBankAccounts.length > 1 && !clearBankAcctId) {
      setClearError('Please select the Bank Account where this cheque settled.');
      return;
    }
    const res = storage.updateChequeStatus(clearChequeTarget.id, 'cleared', {
      clearedDate: clearDateInput || new Date().toISOString().slice(0, 10),
      bankAccountId: clearBankAcctId || undefined,
    });
    if (!res.success) {
      setClearError(res.error || 'Failed to mark cheque as cleared.');
      return;
    }
    showSuccess(
      `Cheque #${clearChequeTarget.chequeNumber} (${formatBHD(clearChequeTarget.amount)}) marked CLEARED! Bank balance updated automatically.`
    );
    setClearChequeTarget(null);
  };

  // Open opening balance modal
  const handleOpenOpeningModal = () => {
    setInputCashOpening(String(summary.cashOpeningBalance || 0));
    setInputBankOpening(String(summary.bankOpeningBalance || 0));
    setOpeningBalanceError('');
    setOpeningBalanceSuccess('');
    setOpeningBalanceModalOpen(true);
  };

  // Save opening balances
  const handleSaveOpeningBalances = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditOpeningBalances) {
      setOpeningBalanceError('Access Denied: Your assigned role cannot modify Opening Balances.');
      return;
    }

    const cashVal = parseFloat(inputCashOpening);
    const bankVal = parseFloat(inputBankOpening);

    if (isNaN(cashVal) || cashVal < 0) {
      setOpeningBalanceError('Please enter a valid Cash Opening Balance.');
      return;
    }
    if (isNaN(bankVal) || bankVal < 0) {
      setOpeningBalanceError('Please enter a valid Bank Opening Balance.');
      return;
    }

    storage.setOpeningBalances(cashVal, bankVal, activeUser?.name || 'Administrator');
    setOpeningBalanceSuccess('Cash and Bank Opening Balances updated successfully!');
    setTimeout(() => {
      setOpeningBalanceModalOpen(false);
      setOpeningBalanceSuccess('');
    }, 1200);
  };

  // Filtered transactions
  const filteredTransactions = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const now = new Date();
    const acctIdSet = new Set(bankAccounts.map((a) => a.id));

    return allTransactions.filter((tx) => {
      // Source filter
      if (sourceFilter !== 'all' && tx.source !== sourceFilter) return false;

      // Bank account filter
      if (bankAccountFilter !== 'all') {
        if (tx.source !== 'bank') return false;
        if (bankAccountFilter === '__unassigned__') {
          if (tx.bankAccountId && acctIdSet.has(tx.bankAccountId)) return false;
        } else if (tx.bankAccountId !== bankAccountFilter) {
          return false;
        }
      }

      // Direction filter
      if (directionFilter !== 'all' && tx.direction !== directionFilter) return false;

      // Type filter
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;

      // Date filter
      if (dateRange === 'today') {
        if (tx.date !== todayStr) return false;
      } else if (dateRange === 'this_week') {
        const txDate = new Date(tx.date);
        const diffDays = (now.getTime() - txDate.getTime()) / (1000 * 3600 * 24);
        if (diffDays > 7 || diffDays < 0) return false;
      } else if (dateRange === 'this_month') {
        const currentMonth = todayStr.slice(0, 7);
        if (!tx.date.startsWith(currentMonth)) return false;
      } else if (dateRange === 'custom') {
        if (customDate && tx.date !== customDate) return false;
      }

      // Search term
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesRef = tx.reference?.toLowerCase().includes(q);
        const matchesParty = tx.partyName?.toLowerCase().includes(q);
        const matchesNotes = tx.notes?.toLowerCase().includes(q);
        const matchesType = tx.typeLabel?.toLowerCase().includes(q);
        const matchesMethod = tx.paymentMethod?.toLowerCase().includes(q);
        const matchesAcct = tx.bankAccountName?.toLowerCase().includes(q) || tx.bankName?.toLowerCase().includes(q);
        const matchesAmount = tx.amount.toFixed(3).includes(q);
        if (!matchesRef && !matchesParty && !matchesNotes && !matchesType && !matchesMethod && !matchesAcct && !matchesAmount) {
          return false;
        }
      }

      return true;
    });
  }, [allTransactions, bankAccounts, sourceFilter, bankAccountFilter, directionFilter, typeFilter, dateRange, customDate, searchTerm]);

  const filteredCheques = useMemo(() => {
    return cheques.filter((ch) => {
      if (chequeDirectionFilter !== 'all' && ch.direction !== chequeDirectionFilter) return false;
      if (chequeStatusFilter !== 'all' && ch.status !== chequeStatusFilter) return false;
      if (chequeSearch.trim()) {
        const q = chequeSearch.toLowerCase();
        const hit =
          ch.chequeNumber?.toLowerCase().includes(q) ||
          ch.partyName?.toLowerCase().includes(q) ||
          ch.bankName?.toLowerCase().includes(q) ||
          ch.bankAccountName?.toLowerCase().includes(q) ||
          ch.referenceNo?.toLowerCase().includes(q) ||
          ch.notes?.toLowerCase().includes(q) ||
          ch.amount.toFixed(3).includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [cheques, chequeDirectionFilter, chequeStatusFilter, chequeSearch]);

  const { overdueCheques, dueSoonCheques } = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const soon = new Date();
    soon.setDate(soon.getDate() + 7);
    const soonStr = soon.toISOString().slice(0, 10);
    const activePdc = cheques.filter((c) => c.status === 'pending' || c.status === 'deposited');
    return {
      overdueCheques: activePdc.filter((c) => c.dueDate && c.dueDate < todayStr),
      dueSoonCheques: activePdc.filter((c) => c.dueDate && c.dueDate >= todayStr && c.dueDate <= soonStr),
    };
  }, [cheques]);

  // Inter-Bank Transfer Helpers
  const handleOpenTransferModal = () => {
    if (!canEditCashBank) {
      showPermError('Access Denied: Permission required to record Inter-Bank Transfers.');
      return;
    }
    if (activeBankAccounts.length < 2) {
      showPermError('At least 2 active bank accounts are required to perform an Inter-Bank Transfer.');
      return;
    }
    setTrfFromAcctId(activeBankAccounts[0].id);
    setTrfToAcctId(activeBankAccounts[1].id);
    setTrfAmount('');
    setTrfDate(new Date().toISOString().slice(0, 10));
    setTrfReference('');
    setTrfNotes('');
    setTrfError('');
    setTransferModalOpen(true);
  };

  const handleSaveTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(trfAmount);
    if (isNaN(amt) || amt <= 0) {
      setTrfError('Please enter a valid positive transfer amount in BHD.');
      return;
    }
    if (!trfFromAcctId || !trfToAcctId || trfFromAcctId === trfToAcctId) {
      setTrfError('Source and Destination bank accounts must be different.');
      return;
    }
    const res = storage.recordInterBankTransfer({
      fromBankAccountId: trfFromAcctId,
      toBankAccountId: trfToAcctId,
      amount: amt,
      date: trfDate,
      reference: trfReference,
      notes: trfNotes,
    });
    if (!res.success) {
      setTrfError(res.error || 'Failed to record inter-bank transfer.');
      return;
    }
    showSuccess(`Inter-Bank Transfer of ${formatBHD(amt)} recorded (P&L unaffected).`);
    setTransferModalOpen(false);
  };

  // Printable Report Trigger
  const handlePrintLedger = () => {
    window.print();
  };

  const shopSettings = useMemo(() => storage.getShopSettings(), [storage, state.settings]);
  const shopName = shopSettings?.storeName || shopSettings?.shopName || 'Phone POS & Repair';

  const handleDownloadTabPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      if (activeTab === 'ledger') {
        const totalIn = filteredTransactions
          .filter((t) => t.direction === 'in')
          .reduce((s, t) => s + t.amount, 0);
        const totalOut = filteredTransactions
          .filter((t) => t.direction === 'out')
          .reduce((s, t) => s + t.amount, 0);
        await downloadReportPdf({
          fileName: `Cash_Bank_Ledger_${new Date().toISOString().slice(0, 10)}.pdf`,
          title: 'CASH & BANK LEDGER STATEMENT',
          subtitle: `${filteredTransactions.length} Matching Transaction(s)`,
          periodLabel: `Filter: ${dateRange.toUpperCase()}`,
          settings: shopSettings,
          shopName,
          orientation: 'landscape',
          summaryCards: [
            { label: 'Main Cash Balance', value: formatBHD(summary.cashBalance), tone: 'emerald' },
            { label: 'Total Bank Balance', value: formatBHD(summary.bankBalance), tone: 'blue' },
            { label: 'Filtered Inflows', value: `+${formatBHD(totalIn)}`, tone: 'emerald' },
            { label: 'Filtered Outflows', value: `-${formatBHD(totalOut)}`, tone: 'rose' },
          ],
          sections: [
            {
              title: `Ledger Transactions (${filteredTransactions.length})`,
              columns: [
                { key: 'date', label: 'Date', widthRatio: 0.9 },
                { key: 'src', label: 'Channel', widthRatio: 0.9 },
                { key: 'type', label: 'Type', widthRatio: 1.1 },
                { key: 'ref', label: 'Reference', widthRatio: 1.0, bold: true },
                { key: 'party', label: 'Party / Account', widthRatio: 1.4 },
                { key: 'dir', label: 'Dir', widthRatio: 0.5 },
                { key: 'amt', label: 'Amount (BHD)', align: 'right', widthRatio: 0.95, bold: true },
              ],
              rows: filteredTransactions.map((tx) => ({
                date: tx.date,
                src: tx.bankAccountName ? `${tx.source.toUpperCase()} (${tx.bankAccountName})` : tx.source.toUpperCase(),
                type: tx.typeLabel || tx.type,
                ref: tx.reference || '-',
                party: tx.partyName || '-',
                dir: tx.direction === 'in' ? 'IN' : 'OUT',
                amt: `${tx.direction === 'in' ? '+' : '-'}${tx.amount.toFixed(3)}`,
              })),
            },
          ],
        });
      } else if (activeTab === 'bank_accounts') {
        const accounts = summary.accountBalances || [];
        await downloadReportPdf({
          fileName: `Bank_Accounts_Summary_${new Date().toISOString().slice(0, 10)}.pdf`,
          title: 'CORPORATE BANK ACCOUNTS SUMMARY',
          subtitle: `${accounts.length} Bank Account(s) • Total Bank Liquidity: ${formatBHD(summary.bankBalance)}`,
          periodLabel: `As of ${new Date().toISOString().slice(0, 10)}`,
          settings: shopSettings,
          shopName,
          summaryCards: [
            { label: 'Total Bank Balance', value: formatBHD(summary.bankBalance), tone: 'blue' },
            { label: 'Active Accounts', value: String(activeBankAccounts.length), tone: 'slate' },
          ],
          sections: [
            {
              title: `Bank Accounts (${accounts.length})`,
              columns: [
                { key: 'bank', label: 'Bank Name', widthRatio: 1.3, bold: true },
                { key: 'acct', label: 'Account Name', widthRatio: 1.4 },
                { key: 'num', label: 'Account No.', widthRatio: 1.2 },
                { key: 'open', label: 'Opening', align: 'right', widthRatio: 0.9 },
                { key: 'in', label: 'Inflows', align: 'right', widthRatio: 0.9 },
                { key: 'out', label: 'Outflows', align: 'right', widthRatio: 0.9 },
                { key: 'bal', label: 'Live Balance', align: 'right', widthRatio: 1.0, bold: true },
              ],
              rows: accounts.map((ab) => ({
                bank: ab.account.bankName,
                acct: ab.account.accountName,
                num: ab.account.accountNumber,
                open: ab.openingBalance.toFixed(3),
                in: ab.totalIn.toFixed(3),
                out: ab.totalOut.toFixed(3),
                bal: ab.currentBalance.toFixed(3),
              })),
            },
          ],
        });
      } else if (activeTab === 'cheques') {
        await downloadReportPdf({
          fileName: `Cheques_PDC_Register_${new Date().toISOString().slice(0, 10)}.pdf`,
          title: 'CHEQUES & POST-DATED CHEQUES (PDC) REGISTER',
          subtitle: `${filteredCheques.length} Matching Cheque(s) • Cleared cheques only impact bank balance`,
          periodLabel: `Status: ${chequeStatusFilter.toUpperCase()}`,
          settings: shopSettings,
          shopName,
          orientation: 'landscape',
          summaryCards: [
            { label: 'Pending In', value: formatBHD(chequeSummary.pendingInAmount), tone: 'emerald' },
            { label: 'Pending Out', value: formatBHD(chequeSummary.pendingOutAmount), tone: 'amber' },
            { label: 'Cleared In', value: formatBHD(chequeSummary.clearedInAmount), tone: 'blue' },
            { label: 'Cleared Out', value: formatBHD(chequeSummary.clearedOutAmount), tone: 'rose' },
          ],
          sections: [
            {
              title: `Cheque & PDC Register (${filteredCheques.length})`,
              columns: [
                { key: 'no', label: 'Cheque #', widthRatio: 0.9, bold: true },
                { key: 'dir', label: 'Direction', widthRatio: 0.8 },
                { key: 'party', label: 'Party', widthRatio: 1.4 },
                { key: 'bank', label: 'Bank', widthRatio: 1.1 },
                { key: 'issue', label: 'Issue Date', widthRatio: 0.85 },
                { key: 'due', label: 'Due Date', widthRatio: 0.85 },
                { key: 'status', label: 'Status', widthRatio: 0.85, bold: true },
                { key: 'amt', label: 'Amount (BHD)', align: 'right', widthRatio: 0.9, bold: true },
              ],
              rows: filteredCheques.map((ch) => ({
                no: ch.chequeNumber,
                dir: ch.direction === 'incoming' ? 'Incoming' : 'Outgoing',
                party: ch.partyName,
                bank: ch.bankAccountName || ch.bankName,
                issue: ch.issueDate,
                due: ch.dueDate,
                status: ch.status.toUpperCase(),
                amt: ch.amount.toFixed(3),
              })),
            },
          ],
        });
      }
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadTabExcel = () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    if (activeTab === 'ledger') {
      exportReportToExcel({
        fileName: `Cash_Bank_Ledger_${todayIso}.xlsx`,
        reportTitle: 'CASH & BANK LEDGER STATEMENT',
        shopName,
        shopAddress: shopSettings?.address || shopSettings?.location,
        shopPhone: shopSettings?.phone,
        shopCr: shopSettings?.crNumber,
        shopVat: shopSettings?.vatNumber,
        periodLabel: `Filter: ${dateRange.toUpperCase()}`,
        summaryRows: [
          { label: 'Main Shop Cash Balance (BHD)', value: summary.cashBalance },
          { label: 'Total Corporate Bank Balance (BHD)', value: summary.bankBalance },
        ],
        sheets: [
          {
            sheetName: 'Cash & Bank Ledger',
            title: `All Matching Transactions (${filteredTransactions.length})`,
            headers: ['Date', 'Source', 'Bank Account', 'Direction', 'Type', 'Reference', 'Party', 'Method', 'Amount (BHD)', 'Notes'],
            rows: filteredTransactions.map((tx) => [
              tx.date,
              tx.source,
              tx.bankAccountName || tx.bankName || '',
              tx.direction.toUpperCase(),
              tx.typeLabel || tx.type,
              tx.reference || '',
              tx.partyName || '',
              tx.paymentMethod || '',
              tx.direction === 'in' ? tx.amount : -tx.amount,
              tx.notes || '',
            ]),
          },
        ],
      });
    } else if (activeTab === 'bank_accounts') {
      const accounts = summary.accountBalances || [];
      exportReportToExcel({
        fileName: `Bank_Accounts_Summary_${todayIso}.xlsx`,
        reportTitle: 'CORPORATE BANK ACCOUNTS SUMMARY',
        shopName,
        periodLabel: `As of ${todayIso}`,
        summaryRows: [{ label: 'Total Bank Liquidity (BHD)', value: summary.bankBalance }],
        sheets: [
          {
            sheetName: 'Bank Accounts',
            headers: ['Bank Name', 'Account Name', 'Account No', 'IBAN', 'Status', 'Opening Balance', 'Total In', 'Total Out', 'Current Balance'],
            rows: accounts.map((ab) => [
              ab.account.bankName,
              ab.account.accountName,
              ab.account.accountNumber,
              ab.account.iban || '',
              ab.account.active !== false ? 'Active' : 'Inactive',
              ab.openingBalance,
              ab.totalIn,
              ab.totalOut,
              ab.currentBalance,
            ]),
          },
        ],
      });
    } else if (activeTab === 'cheques') {
      exportReportToExcel({
        fileName: `Cheques_PDC_Register_${todayIso}.xlsx`,
        reportTitle: 'CHEQUES & PDC REGISTER',
        shopName,
        periodLabel: `Filter: ${chequeStatusFilter.toUpperCase()}`,
        sheets: [
          {
            sheetName: 'Cheques & PDC',
            headers: ['Cheque No', 'Direction', 'Party Type', 'Party Name', 'Bank Name', 'Shop Bank Account', 'Issue Date', 'Due Date', 'Cleared Date', 'Status', 'Amount (BHD)', 'Reference', 'Notes'],
            rows: filteredCheques.map((ch) => [
              ch.chequeNumber,
              ch.direction,
              ch.partyType,
              ch.partyName,
              ch.bankName,
              ch.bankAccountName || '',
              ch.issueDate,
              ch.dueDate,
              ch.clearedDate || '',
              ch.status.toUpperCase(),
              ch.amount,
              ch.referenceNo || '',
              ch.notes || '',
            ]),
          },
        ],
      });
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Dynamic Feedback Banners */}
      {actionSuccessNotice && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 font-semibold flex items-center justify-between shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{actionSuccessNotice}</span>
          </div>
          <button
            onClick={() => setActionSuccessNotice('')}
            className="text-emerald-600 hover:text-emerald-800 p-1 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {permissionNotice && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 font-semibold flex items-center justify-between shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
            <span>{permissionNotice}</span>
          </div>
          <button
            onClick={() => setPermissionNotice('')}
            className="text-amber-600 hover:text-amber-800 p-1 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header Bar */}
      <div className="bg-white rounded-xl shadow-xs border border-gray-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-lg border border-emerald-100">
              <Landmark className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-gray-900 tracking-tight flex items-center gap-2">
                Cash & Bank Management
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  Live Liquidity
                </span>
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Real-time tracking of Main Shop Cash Drawer, Corporate Bank Accounts & Salesman Transit Balances
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenAddBankAccount}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Bank Account</span>
          </button>

          {activeBankAccounts.length >= 2 && (
            <button
              type="button"
              onClick={handleOpenTransferModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition shadow-xs cursor-pointer"
              title="Move funds between two shop bank accounts (does not inflate Sales or Expenses)"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>Bank Transfer</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenAddCheque}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Cheque / PDC</span>
          </button>

          <button
            type="button"
            onClick={handleOpenOpeningModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition shadow-xs cursor-pointer"
            title={canEditOpeningBalances ? 'Configure Cash & Bank Opening Balances' : 'Edit permission required'}
          >
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Opening Balances</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadTabPdf}
            disabled={isExportingPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{isExportingPdf ? 'Exporting...' : 'Download PDF (A4)'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadTabExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition shadow-xs cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handlePrintLedger}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4 text-gray-500" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="bg-white rounded-xl border border-gray-200 p-1.5 shadow-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'ledger'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>Overview &amp; Ledger</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bank_accounts')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'bank_accounts'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Bank Accounts</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeTab === 'bank_accounts' ? 'bg-blue-500 text-white' : 'bg-gray-200 text-gray-700'
              }`}
            >
              {bankAccounts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cheques')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'cheques'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <FileCheck className="w-4 h-4" />
            <span>Cheques &amp; PDC</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeTab === 'cheques' ? 'bg-indigo-500 text-white' : 'bg-gray-200 text-gray-700'
              }`}
            >
              {chequeSummary.pendingCount + chequeSummary.depositedCount}
            </span>
            {(chequeSummary.overdueCount > 0 || chequeSummary.dueSoonCount > 0) && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                {chequeSummary.overdueCount + chequeSummary.dueSoonCount} Due
              </span>
            )}
          </button>
        </div>

        {(chequeSummary.overdueCount > 0 || chequeSummary.dueSoonCount > 0) && activeTab !== 'cheques' && (
          <button
            type="button"
            onClick={() => setActiveTab('cheques')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              chequeSummary.overdueCount > 0
                ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
            }`}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {chequeSummary.overdueCount > 0
                ? `${chequeSummary.overdueCount} Overdue Cheque(s) (${formatBHD(chequeSummary.overdueAmount)})`
                : `${chequeSummary.dueSoonCount} Upcoming PDC(s) due within 7 days (${formatBHD(chequeSummary.dueSoonAmount)})`}
            </span>
            <span>&rarr;</span>
          </button>
        )}
      </div>

      {activeTab === 'ledger' && (
      <>

      {/* Primary Liquidity KPI Cards (Requirement 2) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Main Shop Cash Balance */}
        <div className="bg-white rounded-xl p-5 border border-emerald-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                Main Shop Cash
              </span>
              <div className="text-2xl font-black text-gray-900 mt-2 tracking-tight">
                {formatBHD(summary.mainShopCashBalance)}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">Physical Counter Till Balance</div>
            </div>
            <div className="p-3 bg-emerald-100/70 text-emerald-700 rounded-xl">
              <Banknote className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 text-xs space-y-1">
            <div className="flex justify-between text-gray-600">
              <span className="flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" /> Cash Inflows:
              </span>
              <span className="font-semibold text-emerald-600">+{formatBHD(summary.totalCashIn)}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span className="flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" /> Cash Outflows:
              </span>
              <span className="font-semibold text-rose-500">-{formatBHD(summary.totalCashOut)}</span>
            </div>
            {summary.cashOpeningBalance > 0 && (
              <div className="flex justify-between text-gray-400 text-[11px] pt-0.5">
                <span>Opening Float:</span>
                <span>{formatBHD(summary.cashOpeningBalance)}</span>
              </div>
            )}
          </div>
        </div>

        {/* 2. Bank Balance */}
        <div className="bg-white rounded-xl p-5 border border-blue-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">
                Bank & BenefitPay
              </span>
              <div className="text-2xl font-black text-gray-900 mt-2 tracking-tight">
                {formatBHD(summary.bankBalance)}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">Card POS & Bank Accounts</div>
            </div>
            <div className="p-3 bg-blue-100/70 text-blue-700 rounded-xl">
              <Building2 className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 text-xs space-y-1">
            <div className="flex justify-between text-gray-600">
              <span className="flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5 text-blue-600" /> Bank Inflows:
              </span>
              <span className="font-semibold text-blue-600">+{formatBHD(summary.totalBankIn)}</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span className="flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" /> Bank Outflows:
              </span>
              <span className="font-semibold text-rose-500">-{formatBHD(summary.totalBankOut)}</span>
            </div>
            {summary.bankOpeningBalance > 0 && (
              <div className="flex justify-between text-gray-400 text-[11px] pt-0.5">
                <span>Opening Bank:</span>
                <span>{formatBHD(summary.bankOpeningBalance)}</span>
              </div>
            )}
          </div>
        </div>

        {/* 3. Salesman Hand Cash Total */}
        <div className="bg-white rounded-xl p-5 border border-amber-200/80 shadow-xs relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-medium text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-100">
                Salesman Hand Cash
              </span>
              <div className="text-2xl font-black text-gray-900 mt-2 tracking-tight">
                {formatBHD(summary.salesmanHandCashTotal)}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">Field Agents Cash in Transit</div>
            </div>
            <div className="p-3 bg-amber-100/70 text-amber-700 rounded-xl">
              <Briefcase className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 text-xs space-y-1">
            <div className="flex justify-between text-gray-600">
              <span>Active Field Salesmen:</span>
              <span className="font-semibold text-gray-800">{salesmen.length} Agents</span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Total Handovers to Till:</span>
              <span className="font-semibold text-emerald-600">{formatBHD(summary.salesmanHandoversIn)}</span>
            </div>
            {onNavigateModule && (
              <button
                onClick={() => onNavigateModule('salesmen')}
                className="text-amber-700 font-semibold hover:underline text-[11px] inline-flex items-center gap-1 pt-0.5"
              >
                View Salesmen Ledger &rarr;
              </button>
            )}
          </div>
        </div>

        {/* 4. Total Cash Available */}
        <div className="bg-gradient-to-br from-gray-900 to-gray-800 rounded-xl p-5 text-white shadow-md relative overflow-hidden flex flex-col justify-between">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-medium text-emerald-300 bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-800">
                Total Available Liquidity
              </span>
              <div className="text-2xl font-black text-white mt-2 tracking-tight">
                {formatBHD(summary.totalCashAvailable)}
              </div>
              <div className="text-xs text-gray-300 mt-0.5">Till + Bank + Field Hand Cash</div>
            </div>
            <div className="p-3 bg-white/10 text-emerald-400 rounded-xl backdrop-blur-xs">
              <Wallet className="w-6 h-6" />
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 text-xs space-y-1 text-gray-300">
            <div className="flex justify-between">
              <span>Shop Till Cash:</span>
              <span className="font-semibold text-white">{formatBHD(summary.mainShopCashBalance)}</span>
            </div>
            <div className="flex justify-between">
              <span>Bank Balance:</span>
              <span className="font-semibold text-white">{formatBHD(summary.bankBalance)}</span>
            </div>
            <div className="flex justify-between">
              <span>Field Hand Cash:</span>
              <span className="font-semibold text-white">{formatBHD(summary.salesmanHandCashTotal)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Real-time Category Breakdown Bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Main Shop Cash Flow Summary */}
        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-xs">
          <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Banknote className="w-4 h-4 text-emerald-600" />
              Main Shop Cash Inflows & Outflows
            </span>
            <span className="font-mono text-emerald-600 font-bold">{formatBHD(summary.mainShopCashBalance)}</span>
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-emerald-50/50 p-2.5 rounded-lg border border-emerald-100 space-y-1">
              <span className="font-semibold text-emerald-800 block text-[11px]">CASH INFLOWS</span>
              <div className="flex justify-between text-gray-600">
                <span>Cash Sales:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.cashSalesIn)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Due Collections:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.customerDueCashIn)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Salesman Handovers:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.salesmanHandoversIn)}</span>
              </div>
              {summary.repairCashIn > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Repair Cash:</span>
                  <span className="font-medium text-gray-900">{formatBHD(summary.repairCashIn)}</span>
                </div>
              )}
            </div>

            <div className="bg-rose-50/50 p-2.5 rounded-lg border border-rose-100 space-y-1">
              <span className="font-semibold text-rose-800 block text-[11px]">CASH OUTFLOWS</span>
              <div className="flex justify-between text-gray-600">
                <span>Cash Purchases:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.cashPurchasesOut)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Cash Expenses:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.cashExpensesOut)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Supplier Payments:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.supplierDueCashOut)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bank & BenefitPay Flow Summary */}
        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-xs">
          <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-blue-600" />
              Bank & BenefitPay Inflows & Outflows
            </span>
            <span className="font-mono text-blue-600 font-bold">{formatBHD(summary.bankBalance)}</span>
          </h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-blue-50/50 p-2.5 rounded-lg border border-blue-100 space-y-1">
              <span className="font-semibold text-blue-800 block text-[11px]">BANK INFLOWS</span>
              <div className="flex justify-between text-gray-600">
                <span>Card & Benefit Sales:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.bankSalesIn)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Due Collections:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.customerDueBankIn)}</span>
              </div>
              {summary.repairBankIn > 0 && (
                <div className="flex justify-between text-gray-600">
                  <span>Repair Bank:</span>
                  <span className="font-medium text-gray-900">{formatBHD(summary.repairBankIn)}</span>
                </div>
              )}
            </div>

            <div className="bg-rose-50/50 p-2.5 rounded-lg border border-rose-100 space-y-1">
              <span className="font-semibold text-rose-800 block text-[11px]">BANK OUTFLOWS</span>
              <div className="flex justify-between text-gray-600">
                <span>Bank Purchases:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.bankPurchasesOut)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Bank Expenses:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.bankExpensesOut)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Supplier Wire Payments:</span>
                <span className="font-medium text-gray-900">{formatBHD(summary.supplierDueBankOut)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Bank Accounts Live Breakdown */}
      {((summary.accountBalances && summary.accountBalances.length > 0) || (summary.unassignedBankBalance || 0) !== 0) && (
        <div className="bg-white rounded-xl p-4 border border-blue-200/80 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                Bank Accounts Live Balances
              </h3>
              <span className="text-[11px] font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-100">
                Total: {formatBHD(summary.bankBalance)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('bank_accounts')}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Manage Bank Accounts &rarr;
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(summary.accountBalances || []).map((ab) => {
              const isSelected = bankAccountFilter === ab.account.id && sourceFilter === 'bank';
              return (
                <div
                  key={ab.account.id}
                  onClick={() => {
                    setSourceFilter('bank');
                    setBankAccountFilter(isSelected ? 'all' : ab.account.id);
                  }}
                  className={`p-3.5 rounded-xl border transition cursor-pointer ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-200'
                      : 'border-gray-200 bg-slate-50/60 hover:border-blue-300 hover:bg-blue-50/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold text-gray-900 truncate">
                          {ab.account.bankName}
                        </span>
                        {ab.account.isDefault && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-blue-100 text-blue-700">
                            Default
                          </span>
                        )}
                        {ab.account.active === false && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-gray-200 text-gray-600">
                            Inactive
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-medium text-gray-600 truncate">
                        {ab.account.accountName} • <span className="font-mono">{ab.account.accountNumber}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-black font-mono text-blue-700">
                        {formatBHD(ab.currentBalance)}
                      </div>
                      <div className="text-[10px] text-gray-400">{ab.transactionCount} txs</div>
                    </div>
                  </div>
                  <div className="mt-2 pt-2 border-t border-gray-200/70 flex items-center justify-between text-[10.5px] text-gray-500">
                    <span>Open: <strong className="font-mono text-gray-700">{formatBHD(ab.openingBalance)}</strong></span>
                    <span className="text-emerald-600 font-semibold font-mono">+{formatBHD(ab.totalIn)}</span>
                    <span className="text-rose-600 font-semibold font-mono">-{formatBHD(ab.totalOut)}</span>
                  </div>
                </div>
              );
            })}

            {((summary.unassignedBankBalance || 0) !== 0 ||
              (summary.unassignedBankIn || 0) > 0 ||
              (summary.unassignedBankOut || 0) > 0) && (
              <div
                onClick={() => {
                  setSourceFilter('bank');
                  setBankAccountFilter(bankAccountFilter === '__unassigned__' ? 'all' : '__unassigned__');
                }}
                className={`p-3.5 rounded-xl border transition cursor-pointer ${
                  bankAccountFilter === '__unassigned__' && sourceFilter === 'bank'
                    ? 'border-slate-700 bg-slate-100 ring-2 ring-slate-300'
                    : 'border-dashed border-gray-300 bg-gray-50/70 hover:bg-gray-100/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-gray-800">General / Unassigned Bank</div>
                    <div className="text-[11px] text-gray-500">General Bank opening &amp; unlinked transactions</div>
                  </div>
                  <div className="text-sm font-black font-mono text-gray-800 shrink-0">
                    {formatBHD(summary.unassignedBankBalance || 0)}
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-gray-200/70 flex items-center justify-between text-[10.5px] text-gray-500">
                  <span>Open: <strong className="font-mono text-gray-700">{formatBHD(summary.unassignedBankOpeningBalance || 0)}</strong></span>
                  <span className="text-emerald-600 font-semibold font-mono">+{formatBHD(summary.unassignedBankIn || 0)}</span>
                  <span className="text-rose-600 font-semibold font-mono">-{formatBHD(summary.unassignedBankOut || 0)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Filters & Search Toolbar */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Source Tabs */}
          <div className="inline-flex p-1 bg-gray-100 rounded-lg text-xs font-semibold">
            <button
              onClick={() => setSourceFilter('all')}
              className={`px-3 py-1.5 rounded-md transition ${
                sourceFilter === 'all' ? 'bg-white text-gray-900 shadow-xs font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              All Funds ({allTransactions.length})
            </button>
            <button
              onClick={() => setSourceFilter('cash')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1 ${
                sourceFilter === 'cash' ? 'bg-white text-emerald-700 shadow-xs font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              Main Shop Cash
            </button>
            <button
              onClick={() => setSourceFilter('bank')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1 ${
                sourceFilter === 'bank' ? 'bg-white text-blue-700 shadow-xs font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Bank & BenefitPay
            </button>
          </div>

          {/* Direction Tabs */}
          <div className="inline-flex p-1 bg-gray-100 rounded-lg text-xs font-semibold">
            <button
              onClick={() => setDirectionFilter('all')}
              className={`px-3 py-1.5 rounded-md transition ${
                directionFilter === 'all' ? 'bg-white text-gray-900 shadow-xs font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              All Movements
            </button>
            <button
              onClick={() => setDirectionFilter('in')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1 ${
                directionFilter === 'in' ? 'bg-emerald-600 text-white shadow-xs font-bold' : 'text-emerald-700 hover:bg-emerald-50'
              }`}
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              Inflows (IN)
            </button>
            <button
              onClick={() => setDirectionFilter('out')}
              className={`px-3 py-1.5 rounded-md transition flex items-center gap-1 ${
                directionFilter === 'out' ? 'bg-rose-600 text-white shadow-xs font-bold' : 'text-rose-700 hover:bg-rose-50'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Outflows (OUT)
            </button>
          </div>
        </div>

        {/* Secondary Filters Bar */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-gray-100">
          {/* Search box */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search reference, invoice, party, or notes..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-200 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-gray-50 focus:bg-white"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Bank Account Filter (visible unless Cash Only) */}
          {sourceFilter !== 'cash' && (bankAccounts.length > 0 || (summary.unassignedBankBalance || 0) !== 0) && (
            <select
              value={bankAccountFilter}
              onChange={(e) => {
                setBankAccountFilter(e.target.value);
                if (e.target.value !== 'all' && sourceFilter !== 'bank') {
                  setSourceFilter('bank');
                }
              }}
              className="text-xs rounded-lg border border-blue-200 py-1.5 px-3 bg-blue-50/40 text-blue-900 font-semibold focus:outline-hidden focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Bank Accounts</option>
              {bankAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.bankName} — {acc.accountName} ({acc.accountNumber})
                </option>
              ))}
              <option value="__unassigned__">General / Unassigned Bank</option>
            </select>
          )}

          {/* Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="text-xs rounded-lg border border-gray-200 py-1.5 px-3 bg-white text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
          >
            <option value="all">All Transaction Types</option>
            <option value="cash_sale">Cash Sales (POS)</option>
            <option value="bank_sale">Bank / BenefitPay Sales</option>
            <option value="customer_due_collection">Customer Due Collections</option>
            <option value="salesman_handover">Salesman Handovers</option>
            <option value="cash_purchase">Cash Purchases</option>
            <option value="bank_purchase">Bank Purchases</option>
            <option value="cash_expense">Cash Expenses</option>
            <option value="bank_expense">Bank Expenses</option>
            <option value="supplier_due_payment">Supplier Due Payments</option>
            <option value="repair_payment">Repair Payments</option>
            <option value="cheque_cleared_in">Cheque Cleared (Incoming)</option>
            <option value="cheque_cleared_out">Cheque Cleared (Outgoing)</option>
            <option value="opening_balance">Opening Balances</option>
          </select>

          {/* Date Filter */}
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as any)}
            className="text-xs rounded-lg border border-gray-200 py-1.5 px-3 bg-white text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="this_week">Past 7 Days</option>
            <option value="this_month">This Month</option>
            <option value="custom">Specific Date</option>
          </select>

          {dateRange === 'custom' && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="text-xs rounded-lg border border-gray-200 py-1.5 px-3 bg-white text-gray-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
          )}

          {(searchTerm || sourceFilter !== 'all' || bankAccountFilter !== 'all' || directionFilter !== 'all' || typeFilter !== 'all' || dateRange !== 'all') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setSourceFilter('all');
                setBankAccountFilter('all');
                setDirectionFilter('all');
                setTypeFilter('all');
                setDateRange('all');
                setCustomDate('');
              }}
              className="text-xs text-gray-500 hover:text-gray-800 font-medium px-2 py-1 underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Transaction History Log (Requirement 9) */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-gray-900">Transaction History Log</h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-200 text-gray-700">
              {filteredTransactions.length} records
            </span>
          </div>
          <span className="text-xs text-gray-500">Sorted by Date & Time (Latest First)</span>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center mx-auto mb-3">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-semibold text-gray-800">No Transactions Found</h3>
            <p className="text-xs text-gray-500 max-w-sm mx-auto mt-1">
              There are no cash or bank transactions matching your current search criteria and filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">Source</th>
                  <th className="py-3 px-3">Reference</th>
                  <th className="py-3 px-3">Party</th>
                  <th className="py-3 px-3">Payment Method</th>
                  <th className="py-3 px-4 text-right">Amount (BHD)</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredTransactions.map((tx) => {
                  const isIn = tx.direction === 'in';
                  const isCash = tx.source === 'cash';

                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedTx(tx)}
                      className="hover:bg-gray-50/80 cursor-pointer transition group"
                    >
                      {/* Date & Time */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-gray-900">{tx.date}</div>
                        <div className="text-[11px] text-gray-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {tx.time}
                        </div>
                      </td>

                      {/* Type */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold">
                          {isIn ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-100 font-medium">
                              <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
                              {tx.typeLabel}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-100 font-medium">
                              <ArrowUpRight className="w-3 h-3 text-rose-600" />
                              {tx.typeLabel}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Source */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        {isCash ? (
                          <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50/70 border border-emerald-200/60 px-2 py-0.5 rounded text-[11px] font-medium">
                            <Banknote className="w-3 h-3" />
                            Main Shop Cash
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-blue-800 bg-blue-50/70 border border-blue-200/60 px-2 py-0.5 rounded text-[11px] font-medium max-w-[190px] truncate" title={tx.bankAccountName || tx.bankName || 'Bank Account'}>
                            <Building2 className="w-3 h-3 shrink-0" />
                            <span className="truncate">{tx.bankAccountName || tx.bankName || 'Bank Account'}</span>
                          </span>
                        )}
                      </td>

                      {/* Reference */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="font-mono font-semibold text-gray-800 bg-gray-100 px-1.5 py-0.5 rounded text-[11px]">
                          {tx.reference || '—'}
                        </span>
                      </td>

                      {/* Party */}
                      <td className="py-3 px-3 whitespace-nowrap text-gray-700">
                        <div className="font-medium text-gray-900 truncate max-w-[150px]" title={tx.partyName}>
                          {tx.partyName || '—'}
                        </div>
                      </td>

                      {/* Payment Method */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="capitalize text-gray-600 bg-gray-50 border border-gray-200 px-2 py-0.5 rounded text-[11px]">
                          {tx.paymentMethod.replace('_', ' ')}
                        </span>
                      </td>

                      {/* Amount */}
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div
                          className={`font-mono text-xs font-bold ${
                            isIn ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {isIn ? `+${formatBHD(tx.amount)}` : `-${formatBHD(tx.amount)}`}
                        </div>
                      </td>

                      {/* Notes */}
                      <td className="py-3 px-4 text-gray-500 max-w-[200px] truncate" title={tx.notes}>
                        {tx.notes || '—'}
                      </td>

                      {/* Admin-only Actions (Requirement 1 & 2) */}
                      <td
                        className="py-3 px-4 whitespace-nowrap text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => handleOpenEdit(tx, e)}
                            title={canEditCashBank ? 'Edit transaction details & balances' : 'Edit permission required'}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                              canEditCashBank
                                ? 'bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-900 border border-blue-200/80 shadow-2xs'
                                : 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed opacity-60'
                            }`}
                          >
                            <Edit2 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleOpenDelete(tx, e)}
                            title={canDeleteCashBank ? 'Delete & reverse transaction' : 'Delete permission required'}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                              canDeleteCashBank
                                ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 hover:text-rose-900 border border-rose-200/80 shadow-2xs'
                                : 'bg-gray-100 text-gray-400 border border-gray-200 cursor-not-allowed opacity-60'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>
      )}

      {/* ========================================================= */}
      {/* TAB 2: MULTIPLE BANK ACCOUNTS MANAGEMENT                   */}
      {/* ========================================================= */}
      {activeTab === 'bank_accounts' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-blue-600" />
                <span>Shop Bank Accounts</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Configure multiple bank accounts. Single active account auto-selects at POS; multiple accounts prompt selection during Bank / BenefitPay / Card checkout.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeBankAccounts.length >= 2 && (
                <button
                  type="button"
                  onClick={handleOpenTransferModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg shadow-xs cursor-pointer"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  <span>Transfer Between Accounts</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenAddBankAccount}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add New Bank Account</span>
              </button>
            </div>
          </div>

          {bankAccounts.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-gray-300 p-12 text-center">
              <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
                <Building2 className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-gray-900">No Bank Accounts Added Yet</h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto mt-1 mb-4">
                Add one or more corporate bank accounts with opening balances to track inflows, outflows, POS Card &amp; BenefitPay settlements, and cheque clearings per account.
              </p>
              <button
                type="button"
                onClick={handleOpenAddBankAccount}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <Plus className="w-4 h-4" />
                <span>Add First Bank Account</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(summary.accountBalances || []).map((ab) => {
                const acct = ab.account;
                return (
                  <div
                    key={acct.id}
                    className={`bg-white rounded-xl border p-5 shadow-xs flex flex-col justify-between ${
                      acct.active === false ? 'border-gray-200 opacity-75' : 'border-blue-200/80'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-sm font-extrabold text-gray-900">{acct.bankName}</h3>
                            {acct.isDefault && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                                <Star className="w-3 h-3 fill-current" />
                                Default
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                acct.active !== false
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-gray-100 text-gray-600'
                              }`}
                            >
                              {acct.active !== false ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-gray-700 mt-1">{acct.accountName}</div>
                          <div className="text-[11px] font-mono text-gray-500 mt-0.5">
                            A/C: {acct.accountNumber}
                          </div>
                          {acct.iban && (
                            <div className="text-[10.5px] font-mono text-gray-400">IBAN: {acct.iban}</div>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] font-semibold text-gray-400 uppercase block">Live Balance</span>
                          <span className="text-lg font-black font-mono text-blue-700">
                            {formatBHD(ab.currentBalance)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-gray-100 grid grid-cols-3 gap-2 text-xs">
                        <div className="bg-gray-50 rounded-lg p-2">
                          <span className="text-[10px] text-gray-500 block">Opening</span>
                          <span className="font-mono font-bold text-gray-800">{formatBHD(ab.openingBalance)}</span>
                        </div>
                        <div className="bg-emerald-50/70 rounded-lg p-2">
                          <span className="text-[10px] text-emerald-700 block">Inflows</span>
                          <span className="font-mono font-bold text-emerald-700">+{formatBHD(ab.totalIn)}</span>
                        </div>
                        <div className="bg-rose-50/70 rounded-lg p-2">
                          <span className="text-[10px] text-rose-700 block">Outflows</span>
                          <span className="font-mono font-bold text-rose-700">-{formatBHD(ab.totalOut)}</span>
                        </div>
                      </div>

                      {acct.notes && (
                        <p className="text-[11px] text-gray-500 mt-2.5 line-clamp-2">{acct.notes}</p>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSourceFilter('bank');
                          setBankAccountFilter(acct.id);
                          setActiveTab('ledger');
                        }}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        Ledger ({ab.transactionCount}) &rarr;
                      </button>

                      <div className="flex items-center gap-1.5">
                        {!acct.isDefault && (
                          <button
                            type="button"
                            onClick={() => {
                              const res = storage.updateBankAccount(acct.id, { isDefault: true });
                              if (res.success) showSuccess(`${acct.bankName} set as default bank account.`);
                            }}
                            title="Set as Default Bank Account"
                            className="px-2 py-1 text-[11px] font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-md border border-blue-200 cursor-pointer"
                          >
                            Set Default
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenEditBankAccount(acct)}
                          className="p-1.5 bg-gray-100 hover:bg-blue-100 text-gray-700 hover:text-blue-700 rounded-md transition cursor-pointer"
                          title="Edit Bank Account"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!canDeleteCashBank) {
                              showPermError('Access Denied: Delete permission required to remove bank accounts.');
                              return;
                            }
                            setBankAcctToDelete(acct);
                          }}
                          className="p-1.5 bg-gray-100 hover:bg-rose-100 text-gray-700 hover:text-rose-700 rounded-md transition cursor-pointer"
                          title="Delete Bank Account"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: CHEQUES & PDC MANAGEMENT                           */}
      {/* ========================================================= */}
      {activeTab === 'cheques' && (
        <div className="space-y-4">
          {/* Accounting Safety Banner */}
          <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-indigo-950">
              <Info className="w-5 h-5 text-indigo-600 shrink-0" />
              <span>
                <strong>PDC Accounting Rule:</strong> Pending, Deposited, Bounced, and Cancelled cheques do{' '}
                <strong>NOT</strong> affect Cash or Bank balances. Funds enter or leave your Bank Ledger{' '}
                <strong>ONLY when marked Cleared</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={handleOpenAddCheque}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Record New Cheque / PDC</span>
            </button>
          </div>

          {/* Cheque KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl p-4 border border-amber-200 shadow-xs">
              <span className="text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded">
                Pending Incoming PDC
              </span>
              <div className="text-xl font-black font-mono text-gray-900 mt-2">
                {formatBHD(chequeSummary.pendingInAmount)}
              </div>
              <div className="text-[11px] text-gray-500 mt-0.5">From Customers (Not in Bank yet)</div>
            </div>

            <div className="bg-white rounded-xl p-4 border border-orange-200 shadow-xs">
              <span className="text-[11px] font-bold text-orange-800 bg-orange-50 px-2 py-0.5 rounded">
                Pending Outgoing PDC
              </span>
              <div className="text-xl font-black font-mono text-gray-900 mt-2">
                {formatBHD(chequeSummary.pendingOutAmount)}
              </div>
              <div className="text-[11px] text-gray-500 mt-0.5">Issued to Suppliers (Not deducted yet)</div>
            </div>

            <div className={`bg-white rounded-xl p-4 border shadow-xs ${chequeSummary.overdueCount > 0 ? 'border-rose-300 bg-rose-50/30' : 'border-blue-200'}`}>
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${chequeSummary.overdueCount > 0 ? 'bg-rose-100 text-rose-800' : 'bg-blue-50 text-blue-800'}`}>
                Overdue &amp; Due Soon Alerts
              </span>
              <div className="text-xl font-black font-mono text-gray-900 mt-2">
                {chequeSummary.overdueCount} Overdue • {chequeSummary.dueSoonCount} Soon
              </div>
              <div className="text-[11px] text-gray-500 mt-0.5">
                Overdue: {formatBHD(chequeSummary.overdueAmount)} | 7d: {formatBHD(chequeSummary.dueSoonAmount)}
              </div>
            </div>

            <div className="bg-white rounded-xl p-4 border border-emerald-200 shadow-xs">
              <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded">
                Cleared in Bank Ledger
              </span>
              <div className="text-sm font-black font-mono text-emerald-700 mt-2">
                +{formatBHD(chequeSummary.clearedInAmount)} In
              </div>
              <div className="text-sm font-black font-mono text-rose-600">
                -{formatBHD(chequeSummary.clearedOutAmount)} Out
              </div>
            </div>
          </div>

          {/* Overdue & Upcoming PDC Alerts Panel */}
          {(overdueCheques.length > 0 || dueSoonCheques.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {overdueCheques.length > 0 && (
                <div className="bg-rose-50/80 border border-rose-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-rose-900 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                      Overdue Cheques ({overdueCheques.length})
                    </span>
                    <span className="text-xs font-mono font-bold text-rose-700">
                      {formatBHD(chequeSummary.overdueAmount)}
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {overdueCheques.map((c) => (
                      <div key={c.id} className="bg-white p-2.5 rounded-lg border border-rose-200 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-gray-900 truncate">
                            #{c.chequeNumber} • {c.partyName}
                          </div>
                          <div className="text-[11px] text-rose-700">
                            Due: {c.dueDate} • {c.direction === 'incoming' ? 'Incoming' : 'Outgoing'} • {c.status.toUpperCase()}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-gray-900">{formatBHD(c.amount)}</span>
                          <button
                            type="button"
                            onClick={() => handleOpenClearCheque(c)}
                            className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {dueSoonCheques.length > 0 && (
                <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-amber-900 flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-amber-600" />
                      Upcoming PDCs (Next 7 Days — {dueSoonCheques.length})
                    </span>
                    <span className="text-xs font-mono font-bold text-amber-800">
                      {formatBHD(chequeSummary.dueSoonAmount)}
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {dueSoonCheques.map((c) => (
                      <div key={c.id} className="bg-white p-2.5 rounded-lg border border-amber-200 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-gray-900 truncate">
                            #{c.chequeNumber} • {c.partyName}
                          </div>
                          <div className="text-[11px] text-amber-800">
                            Maturity: {c.dueDate} • {c.direction === 'incoming' ? 'Incoming' : 'Outgoing'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-gray-900">{formatBHD(c.amount)}</span>
                          <button
                            type="button"
                            onClick={() => handleOpenClearCheque(c)}
                            className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Cheques Filters */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-xs flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={chequeSearch}
                onChange={(e) => setChequeSearch(e.target.value)}
                placeholder="Search cheque #, party, bank, or notes..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-200 bg-gray-50 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <select
              value={chequeDirectionFilter}
              onChange={(e) => setChequeDirectionFilter(e.target.value as any)}
              className="text-xs rounded-lg border border-gray-200 py-1.5 px-3 bg-white text-gray-700"
            >
              <option value="all">All Directions</option>
              <option value="incoming">Incoming (Received)</option>
              <option value="outgoing">Outgoing (Issued)</option>
            </select>

            <select
              value={chequeStatusFilter}
              onChange={(e) => setChequeStatusFilter(e.target.value as any)}
              className="text-xs rounded-lg border border-gray-200 py-1.5 px-3 bg-white text-gray-700"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="deposited">Deposited</option>
              <option value="cleared">Cleared</option>
              <option value="bounced">Bounced</option>
              <option value="cancelled">Cancelled</option>
            </select>

            {(chequeSearch || chequeDirectionFilter !== 'all' || chequeStatusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setChequeSearch('');
                  setChequeDirectionFilter('all');
                  setChequeStatusFilter('all');
                }}
                className="text-xs text-gray-500 hover:text-gray-800 underline px-2"
              >
                Reset
              </button>
            )}
          </div>

          {/* Cheques Table */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
            {filteredCheques.length === 0 ? (
              <div className="p-12 text-center">
                <FileCheck className="w-10 h-10 text-gray-300 mx-auto mb-2" />
                <h3 className="text-sm font-bold text-gray-800">No Cheques / PDCs Found</h3>
                <p className="text-xs text-gray-500 mt-1">
                  Record customer post-dated cheques or supplier outgoing cheques to track maturity &amp; bank clearing.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="py-3 px-4">Cheque #</th>
                      <th className="py-3 px-3">Direction</th>
                      <th className="py-3 px-3">Party</th>
                      <th className="py-3 px-3">Bank / Linked Account</th>
                      <th className="py-3 px-3">Issue &amp; Due Date</th>
                      <th className="py-3 px-3 text-right">Amount (BHD)</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredCheques.map((ch) => {
                      const todayStr = new Date().toISOString().slice(0, 10);
                      const isOverdue = (ch.status === 'pending' || ch.status === 'deposited') && ch.dueDate < todayStr;
                      const isIncoming = ch.direction === 'incoming';
                      return (
                        <tr key={ch.id} className="hover:bg-gray-50/70 transition">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-mono font-bold text-gray-900">#{ch.chequeNumber}</span>
                            {ch.referenceNo && (
                              <div className="text-[10.5px] text-gray-400">Ref: {ch.referenceNo}</div>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                                isIncoming
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {isIncoming ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                              {isIncoming ? 'Incoming' : 'Outgoing'}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-gray-900">{ch.partyName}</div>
                            <div className="text-[10.5px] text-gray-400 capitalize">{ch.partyType}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-gray-800">{ch.bankName}</div>
                            {ch.bankAccountName && (
                              <div className="text-[10.5px] text-blue-700 font-semibold">{ch.bankAccountName}</div>
                            )}
                            {ch.accountNumber && !ch.bankAccountName && (
                              <div className="text-[10.5px] font-mono text-gray-400">A/C: {ch.accountNumber}</div>
                            )}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className={`font-semibold ${isOverdue ? 'text-rose-600' : 'text-gray-900'}`}>
                              Due: {ch.dueDate}
                              {isOverdue && (
                                <span className="ml-1.5 text-[10px] font-bold bg-rose-100 text-rose-700 px-1.5 py-0.2 rounded">
                                  OVERDUE
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] text-gray-400">
                              Issued: {ch.issueDate}
                              {ch.clearedDate && ` • Cleared: ${ch.clearedDate}`}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-right font-mono font-bold text-gray-900">
                            {formatBHD(ch.amount)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                                ch.status === 'cleared'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : ch.status === 'deposited'
                                  ? 'bg-blue-100 text-blue-800'
                                  : ch.status === 'bounced'
                                  ? 'bg-rose-100 text-rose-800'
                                  : ch.status === 'cancelled'
                                  ? 'bg-gray-200 text-gray-600'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {ch.status}
                            </span>
                            {ch.bouncedReason && ch.status === 'bounced' && (
                              <div className="text-[10px] text-rose-600 mt-0.5 max-w-[140px] truncate" title={ch.bouncedReason}>
                                {ch.bouncedReason}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-center">
                            <div className="flex items-center justify-center gap-1">
                              {ch.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!canEditCashBank) {
                                      showPermError('Access Denied: Edit permission required.');
                                      return;
                                    }
                                    const res = storage.updateChequeStatus(ch.id, 'deposited');
                                    if (res.success) showSuccess(`Cheque #${ch.chequeNumber} marked as Deposited (awaiting clearing).`);
                                  }}
                                  className="px-2 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 rounded text-[11px] font-semibold cursor-pointer"
                                  title="Mark as Deposited"
                                >
                                  Deposit
                                </button>
                              )}
                              {(ch.status === 'pending' || ch.status === 'deposited') && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenClearCheque(ch)}
                                    className="px-2 py-1 bg-emerald-600 text-white hover:bg-emerald-700 rounded text-[11px] font-bold cursor-pointer"
                                    title="Mark as Cleared (updates Bank balance)"
                                  >
                                    Clear
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!canEditCashBank) {
                                        showPermError('Access Denied: Edit permission required.');
                                        return;
                                      }
                                      setBounceChequeTarget(ch);
                                      setBounceReasonInput('');
                                    }}
                                    className="px-2 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded text-[11px] font-semibold cursor-pointer"
                                    title="Mark as Bounced"
                                  >
                                    Bounce
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!canEditCashBank) {
                                        showPermError('Access Denied: Edit permission required.');
                                        return;
                                      }
                                      const res = storage.updateChequeStatus(ch.id, 'cancelled');
                                      if (res.success) showSuccess(`Cheque #${ch.chequeNumber} cancelled.`);
                                    }}
                                    className="px-2 py-1 bg-gray-100 text-gray-600 hover:bg-gray-200 rounded text-[11px] font-semibold cursor-pointer"
                                    title="Cancel Cheque"
                                  >
                                    Cancel
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => handleOpenEditCheque(ch)}
                                className="p-1.5 bg-gray-100 hover:bg-blue-100 text-gray-700 hover:text-blue-700 rounded cursor-pointer"
                                title="Edit Cheque"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!canDeleteCashBank) {
                                    showPermError('Access Denied: Delete permission required.');
                                    return;
                                  }
                                  setDeleteChequeTarget(ch);
                                }}
                                className="p-1.5 bg-gray-100 hover:bg-rose-100 text-gray-700 hover:text-rose-700 rounded cursor-pointer"
                                title="Delete Cheque"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin Opening Balance Modal (Requirement 10) */}
      {openingBalanceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative animate-in fade-in zoom-in duration-150">
            <button
              onClick={() => setOpeningBalanceModalOpen(false)}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-100">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Set Opening Balances</h3>
                <p className="text-xs text-gray-500">Admin-authorized starting float for Cash & Bank</p>
              </div>
            </div>

            {!canEditOpeningBalances && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Permission Required: Your assigned role does not allow setting or altering Opening Balances.
                </span>
              </div>
            )}

            {openingBalanceError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {openingBalanceError}
              </div>
            )}

            {openingBalanceSuccess && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {openingBalanceSuccess}
              </div>
            )}

            <form onSubmit={handleSaveOpeningBalances} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Main Shop Cash Opening Float (BHD)
                </label>
                <div className="relative">
                  <Banknote className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    disabled={!canEditOpeningBalances}
                    value={inputCashOpening}
                    onChange={(e) => setInputCashOpening(e.target.value)}
                    placeholder="0.000"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 font-mono font-bold text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-1">Starting cash float in counter drawer.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Bank Opening Balance (BHD)
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    disabled={!canEditOpeningBalances}
                    value={inputBankOpening}
                    onChange={(e) => setInputBankOpening(e.target.value)}
                    placeholder="0.000"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 font-mono font-bold text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100 disabled:cursor-not-allowed"
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-1">Starting balance in corporate bank statement.</p>
              </div>

              <div className="p-3 bg-gray-50 rounded-lg text-[11px] text-gray-600 border border-gray-200">
                <div className="flex justify-between">
                  <span>Authorized By:</span>
                  <span className="font-semibold text-gray-900">{activeUser?.name || 'Admin'} ({activeUser?.role || 'admin'})</span>
                </div>
                <div className="flex justify-between mt-1">
                  <span>Current Date:</span>
                  <span>{new Date().toISOString().slice(0, 10)}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOpeningBalanceModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canEditOpeningBalances}
                  className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Save Opening Balances
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transaction Detail Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative animate-in fade-in zoom-in duration-150">
            <button
              onClick={() => setSelectedTx(null)}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div
                className={`p-2.5 rounded-xl border ${
                  selectedTx.direction === 'in'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                    : 'bg-rose-50 text-rose-700 border-rose-100'
                }`}
              >
                {selectedTx.direction === 'in' ? (
                  <ArrowDownLeft className="w-6 h-6" />
                ) : (
                  <ArrowUpRight className="w-6 h-6" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">{selectedTx.typeLabel}</h3>
                <p className="text-xs text-gray-500">
                  {selectedTx.source === 'cash'
                    ? 'Main Shop Cash Drawer'
                    : (selectedTx.bankAccountName || selectedTx.bankName || 'Corporate Bank Account')}
                </p>
              </div>
            </div>

            <div className="p-4 bg-gray-50 rounded-xl mb-4 border border-gray-100 text-center">
              <span className="text-xs text-gray-500 uppercase font-semibold">Transaction Amount</span>
              <div
                className={`text-2xl font-black font-mono mt-1 ${
                  selectedTx.direction === 'in' ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {selectedTx.direction === 'in' ? `+${formatBHD(selectedTx.amount)}` : `-${formatBHD(selectedTx.amount)}`}
              </div>
            </div>

            <div className="space-y-2.5 text-xs text-gray-700 divide-y divide-gray-100">
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Date & Time:</span>
                <span className="font-semibold text-gray-900">
                  {selectedTx.date} {selectedTx.time}
                </span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Reference:</span>
                <span className="font-mono font-semibold text-gray-900">{selectedTx.reference || '—'}</span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Associated Party:</span>
                <span className="font-semibold text-gray-900">{selectedTx.partyName || '—'}</span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Payment Method:</span>
                <span className="capitalize font-semibold text-gray-900">
                  {selectedTx.paymentMethod.replace('_', ' ')}
                </span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Originating Module:</span>
                <span className="capitalize font-semibold text-gray-900">{selectedTx.sourceModule}</span>
              </div>
              <div className="flex justify-between pt-2">
                <span className="text-gray-500">Notes & Details:</span>
                <span className="font-medium text-gray-800 text-right max-w-[220px]">
                  {selectedTx.notes || '—'}
                </span>
              </div>
            </div>

            <div className="mt-6 pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const tx = selectedTx;
                    setSelectedTx(null);
                    handleOpenEdit(tx);
                  }}
                  disabled={!canEditCashBank}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition ${
                    canEditCashBank
                      ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-2xs'
                      : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  }`}
                  title={canEditCashBank ? 'Edit transaction' : 'Edit permission required'}
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Transaction</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tx = selectedTx;
                    setSelectedTx(null);
                    handleOpenDelete(tx);
                  }}
                  disabled={!canDeleteCashBank}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition ${
                    canDeleteCashBank
                      ? 'bg-rose-600 text-white hover:bg-rose-700 shadow-2xs'
                      : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  }`}
                  title={canDeleteCashBank ? 'Delete transaction' : 'Delete permission required'}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Transaction</span>
                </button>
              </div>

              <button
                onClick={() => setSelectedTx(null)}
                className="px-4 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Delete Confirmation Modal (Requirement 4, 5, 6, 7, 8, 9) */}
      {deleteModalOpen && txToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 relative">
            <button
              onClick={() => {
                setDeleteModalOpen(false);
                setTxToDelete(null);
              }}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Modal Header */}
            <div className="flex items-start gap-3.5 mb-4">
              <div className="p-3 bg-rose-100 text-rose-700 rounded-xl border border-rose-200 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Confirm Transaction Deletion</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Admin authorization required. This action will reverse all linked ledger balances.
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {deleteError}
              </div>
            )}

            {/* Transaction Overview Card */}
            <div className="bg-gray-50 rounded-xl p-4 mb-4 border border-gray-200 space-y-2 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-gray-200">
                <span className="text-gray-500">Transaction:</span>
                <span className="font-bold text-gray-900">{txToDelete.typeLabel}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Amount to Reverse:</span>
                <span className="font-mono font-black text-rose-600 text-sm">
                  {formatBHD(txToDelete.amount)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Target Account:</span>
                <span className="font-semibold text-gray-900">
                  {txToDelete.source === 'cash' ? 'Main Shop Cash Drawer' : 'Corporate Bank Account'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Reference:</span>
                <span className="font-mono text-gray-800">{txToDelete.reference || '—'}</span>
              </div>
              {txToDelete.partyName && (
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Associated Party:</span>
                  <span className="font-medium text-gray-800">{txToDelete.partyName}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Date & Time:</span>
                <span className="text-gray-700">{txToDelete.date} {txToDelete.time}</span>
              </div>
            </div>

            {/* Specific Reversal Consequence Notice */}
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl mb-5 text-xs text-amber-900 space-y-1">
              <span className="font-bold flex items-center gap-1.5 text-amber-800">
                <Info className="w-4 h-4 shrink-0 text-amber-600" />
                Ledger Impact & Reversal Breakdown:
              </span>
              <p className="text-[11px] leading-relaxed text-amber-800">
                {txToDelete.sourceModule === 'sales' || txToDelete.type === 'cash_sale' || txToDelete.type === 'bank_sale' ? (
                  <>
                    <strong>Invoice Payment Reversal:</strong> Reversing this will reduce the Paid Amount by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span>, increase Customer Due by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span>, and decrease{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'} balance. Original Sale revenue, items, and profit will remain intact and unchanged.
                  </>
                ) : txToDelete.type === 'customer_due_collection' ? (
                  <>
                    <strong>Customer Due Collection Reversal:</strong> Reversing this will reduce{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'} by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span> and reinstate{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span> onto the Customer Due balance.
                  </>
                ) : txToDelete.type === 'salesman_handover' ? (
                  <>
                    <strong>Salesman Handover Reversal:</strong> Main Shop Cash will decrease by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span> and the Salesman's Hand Cash in transit will increase by{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span>. Sales and profit will not change.
                  </>
                ) : txToDelete.sourceModule === 'expenses' || txToDelete.type === 'cash_expense' || txToDelete.type === 'bank_expense' ? (
                  <>
                    <strong>Expense Reversal:</strong> Deleting this expense will restore{' '}
                    <span className="font-mono font-bold">+{formatBHD(txToDelete.amount)}</span> to{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'}. Net Profit will automatically recalculate.
                  </>
                ) : txToDelete.sourceModule === 'purchases' || txToDelete.type === 'cash_purchase' || txToDelete.type === 'bank_purchase' ? (
                  <>
                    <strong>Purchase Payment Reversal:</strong> Deleting this payment will restore{' '}
                    <span className="font-mono font-bold">+{formatBHD(txToDelete.amount)}</span> to{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'} and increase Supplier Due balance.
                  </>
                ) : txToDelete.type === 'supplier_due_payment' ? (
                  <>
                    <strong>Supplier Payment Reversal:</strong> Deleting this payment will restore{' '}
                    <span className="font-mono font-bold">+{formatBHD(txToDelete.amount)}</span> to{' '}
                    {txToDelete.source === 'cash' ? 'Cash' : 'Bank'} and reinstate Supplier Due.
                  </>
                ) : txToDelete.type === 'opening_balance' ? (
                  <>
                    <strong>Opening Balance Reset:</strong> Deleting this entry will reset the starting{' '}
                    {txToDelete.source === 'cash' ? 'Cash float' : 'Bank balance'} to 0.000 BHD.
                  </>
                ) : (
                  <>
                    Deleting this entry will reverse{' '}
                    <span className="font-mono font-bold">{formatBHD(txToDelete.amount)}</span> from{' '}
                    {txToDelete.source === 'cash' ? 'Main Cash' : 'Bank'} balance.
                  </>
                )}
              </p>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => {
                  setDeleteModalOpen(false);
                  setTxToDelete(null);
                }}
                disabled={isDeleting}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting || !canDeleteCashBank}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs transition disabled:opacity-50 flex items-center gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isDeleting ? 'Reversing...' : 'Confirm Delete & Reverse'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Edit Transaction Modal (Requirement 1, 2, 3) */}
      {editModalOpen && txToEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative">
            <button
              onClick={() => {
                setEditModalOpen(false);
                setTxToEdit(null);
              }}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Modal Header */}
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 bg-blue-50 text-blue-700 rounded-xl border border-blue-100">
                <Edit2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Edit Transaction</h3>
                <p className="text-xs text-gray-500">
                  {txToEdit.typeLabel} ({txToEdit.reference || 'No ref'})
                </p>
              </div>
            </div>

            {editError && (
              <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              {/* Amount */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Transaction Amount (BHD) *
                </label>
                <div className="relative">
                  <Coins className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 font-mono font-bold text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Original amount: <span className="font-mono">{formatBHD(txToEdit.amount)}</span>. Modifying will update balances automatically.
                </p>
              </div>

              {/* Source Account */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Destination / Source Account
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditSource('cash');
                      if (editMethod !== 'cash') setEditMethod('cash');
                    }}
                    className={`py-2 px-3 rounded-lg border text-left flex items-center gap-2 transition ${
                      editSource === 'cash'
                        ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900 font-bold'
                        : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <Banknote className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Main Shop Cash</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditSource('bank');
                      if (editMethod === 'cash') setEditMethod('benefit_pay');
                    }}
                    className={`py-2 px-3 rounded-lg border text-left flex items-center gap-2 transition ${
                      editSource === 'bank'
                        ? 'border-blue-500 bg-blue-50/70 text-blue-900 font-bold'
                        : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Bank Account</span>
                  </button>
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Payment Method
                </label>
                <select
                  value={editMethod}
                  onChange={(e) => {
                    const m = e.target.value;
                    setEditMethod(m);
                    if (m === 'cash') setEditSource('cash');
                    else setEditSource('bank');
                  }}
                  className="w-full py-2 px-3 rounded-lg border border-gray-300 bg-white text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="cash">Cash (Main Shop Drawer)</option>
                  <option value="benefit_pay">BenefitPay (Bank Account)</option>
                  <option value="card">Card POS (Bank Settlement)</option>
                  <option value="bank_transfer">Bank Wire / Transfer</option>
                  <option value="cheque">Cheque Clearing</option>
                </select>
              </div>

              {/* Linked Bank Account selector when Bank source is active */}
              {editSource === 'bank' && bankAccounts.length > 0 && (
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Bank Account
                  </label>
                  <select
                    value={editBankAccountId}
                    onChange={(e) => setEditBankAccountId(e.target.value)}
                    className="w-full py-2 px-3 rounded-lg border border-blue-200 bg-blue-50/40 text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">General / Unassigned Bank</option>
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.bankName} — {acc.accountName} ({acc.accountNumber})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Date */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Transaction Date
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Notes & Details
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Additional transaction context..."
                  className="w-full p-2.5 rounded-lg border border-gray-300 text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-xs"
                />
              </div>

              {/* Modal Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    setEditModalOpen(false);
                    setTxToEdit(null);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canEditCashBank}
                  className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bank Account Add/Edit Modal */}
      {bankAcctModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative">
            <button
              type="button"
              onClick={() => setBankAcctModalOpen(false)}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 bg-blue-50 text-blue-700 rounded-xl border border-blue-100">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {editingBankAcct ? 'Edit Bank Account' : 'Add Bank Account'}
                </h3>
                <p className="text-xs text-gray-500">Tracked separately per bank account</p>
              </div>
            </div>

            {acctError && (
              <div className="mb-3 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {acctError}
              </div>
            )}

            <form onSubmit={handleSaveBankAccount} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Bank Name *</label>
                <input
                  type="text"
                  required
                  value={acctBankName}
                  onChange={(e) => setAcctBankName(e.target.value)}
                  placeholder="e.g. NBB, BBK, AUB, BisB, Ithmaar"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Account Name *</label>
                <input
                  type="text"
                  required
                  value={acctName}
                  onChange={(e) => setAcctName(e.target.value)}
                  placeholder="e.g. Main Business Current Account"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Account Number *</label>
                  <input
                    type="text"
                    required
                    value={acctNumber}
                    onChange={(e) => setAcctNumber(e.target.value)}
                    placeholder="e.g. 0012345678"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 font-mono text-gray-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Opening Balance (BHD)</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={acctOpening}
                    onChange={(e) => setAcctOpening(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 font-mono font-bold text-gray-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">IBAN (Optional)</label>
                <input
                  type="text"
                  value={acctIban}
                  onChange={(e) => setAcctIban(e.target.value)}
                  placeholder="BH67 NBOB ..."
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 font-mono text-gray-900"
                />
              </div>

              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acctActive}
                    onChange={(e) => setAcctActive(e.target.checked)}
                    className="rounded text-blue-600"
                  />
                  <span className="font-semibold text-gray-700">Active (Show in POS)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acctDefault}
                    onChange={(e) => setAcctDefault(e.target.checked)}
                    className="rounded text-blue-600"
                  />
                  <span className="font-semibold text-gray-700">Default Account</span>
                </label>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={acctNotes}
                  onChange={(e) => setAcctNotes(e.target.value)}
                  placeholder="Optional branch or POS terminal note"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setBankAcctModalOpen(false)}
                  className="px-4 py-2 font-semibold text-gray-700 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs"
                >
                  {editingBankAcct ? 'Save Account' : 'Add Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Bank Account Confirmation Modal */}
      {bankAcctToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative">
            <h3 className="text-base font-bold text-gray-900 mb-2">Delete Bank Account?</h3>
            <p className="text-xs text-gray-600 mb-4">
              Delete <strong>{bankAcctToDelete.bankName} — {bankAcctToDelete.accountName}</strong> (A/C {bankAcctToDelete.accountNumber})?
              Any historical transactions linked to this account will remain preserved under General Bank without affecting historical sales or totals.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBankAcctToDelete(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = storage.deleteBankAccount(bankAcctToDelete.id);
                  if (res.success) {
                    showSuccess(`Bank Account "${bankAcctToDelete.bankName} — ${bankAcctToDelete.accountName}" removed.`);
                    if (bankAccountFilter === bankAcctToDelete.id) setBankAccountFilter('all');
                  } else {
                    showPermError(res.error || 'Failed to delete bank account.');
                  }
                  setBankAcctToDelete(null);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Cheque / PDC Modal */}
      {chequeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 relative max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setChequeModalOpen(false)}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 bg-indigo-50 text-indigo-700 rounded-xl border border-indigo-100">
                <FileCheck className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {editingCheque ? `Edit Cheque #${editingCheque.chequeNumber}` : 'Record New Cheque / PDC'}
                </h3>
                <p className="text-xs text-gray-500">Balances update ONLY when status is Cleared</p>
              </div>
            </div>

            {chqError && (
              <div className="mb-3 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {chqError}
              </div>
            )}

            <form onSubmit={handleSaveCheque} className="space-y-3 text-xs">
              {/* Direction */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setChqDirection('incoming');
                    setChqPartyType('customer');
                  }}
                  className={`py-2 px-3 rounded-lg border font-bold text-left flex items-center gap-2 cursor-pointer ${
                    chqDirection === 'incoming'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                      : 'border-gray-200 text-gray-600'
                  }`}
                >
                  <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
                  <span>Incoming (Customer PDC)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChqDirection('outgoing');
                    setChqPartyType('supplier');
                  }}
                  className={`py-2 px-3 rounded-lg border font-bold text-left flex items-center gap-2 cursor-pointer ${
                    chqDirection === 'outgoing'
                      ? 'border-amber-500 bg-amber-50 text-amber-900'
                      : 'border-gray-200 text-gray-600'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4 text-amber-600" />
                  <span>Outgoing (Supplier PDC)</span>
                </button>
              </div>

              {/* Cheque Number & Amount */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Cheque Number *</label>
                  <input
                    type="text"
                    required
                    value={chqNumber}
                    onChange={(e) => setChqNumber(e.target.value)}
                    placeholder="e.g. 004521"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 font-mono font-bold text-gray-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Amount (BHD) *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={chqAmount}
                    onChange={(e) => setChqAmount(e.target.value)}
                    placeholder="0.000"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 font-mono font-bold text-gray-900"
                  />
                </div>
              </div>

              {/* Party Type + Picker */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Party Type</label>
                  <select
                    value={chqPartyType}
                    onChange={(e) => {
                      setChqPartyType(e.target.value as ChequePartyType);
                      setChqPartyId('');
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-300 bg-white text-gray-900"
                  >
                    <option value="customer">Customer</option>
                    <option value="supplier">Supplier</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-gray-700 mb-1">Party Name *</label>
                  {chqPartyType === 'customer' && (state.customers || []).length > 0 && (
                    <select
                      value={chqPartyId}
                      onChange={(e) => {
                        const cid = e.target.value;
                        setChqPartyId(cid);
                        const c = (state.customers || []).find((x) => x.id === cid);
                        if (c) setChqPartyName(c.name);
                      }}
                      className="w-full px-2.5 py-1.5 mb-1.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800"
                    >
                      <option value="">-- Pick saved Customer or type below --</option>
                      {(state.customers || []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.phone ? `(${c.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                  {chqPartyType === 'supplier' && (state.suppliers || []).length > 0 && (
                    <select
                      value={chqPartyId}
                      onChange={(e) => {
                        const sid = e.target.value;
                        setChqPartyId(sid);
                        const s = (state.suppliers || []).find((x) => x.id === sid);
                        if (s) setChqPartyName(s.companyName);
                      }}
                      className="w-full px-2.5 py-1.5 mb-1.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-800"
                    >
                      <option value="">-- Pick saved Supplier or type below --</option>
                      {(state.suppliers || []).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.companyName}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    required
                    value={chqPartyName}
                    onChange={(e) => setChqPartyName(e.target.value)}
                    placeholder="Enter Customer / Supplier / Party Name"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                  />
                </div>
              </div>

              {/* Shop Bank Account + Bank Name / A/C */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Shop Bank Account</label>
                  <select
                    value={chqBankAccountId}
                    onChange={(e) => {
                      const bid = e.target.value;
                      setChqBankAccountId(bid);
                      const found = bankAccounts.find((b) => b.id === bid);
                      if (found) {
                        setChqBankName(found.bankName);
                        setChqAccountNumber(found.accountNumber);
                      }
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-blue-200 bg-blue-50/40 text-gray-900"
                  >
                    <option value="">Not Linked / General</option>
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.bankName} — {acc.accountName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Cheque Bank Name *</label>
                  <input
                    type="text"
                    required
                    value={chqBankName}
                    onChange={(e) => setChqBankName(e.target.value)}
                    placeholder="e.g. NBB / BBK"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                  />
                </div>
              </div>

              {/* Dates & Status */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Issue Date *</label>
                  <input
                    type="date"
                    required
                    value={chqIssueDate}
                    onChange={(e) => setChqIssueDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-300 text-gray-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Due / PDC Date *</label>
                  <input
                    type="date"
                    required
                    value={chqDueDate}
                    onChange={(e) => setChqDueDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-300 text-gray-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Status</label>
                  <select
                    value={chqStatus}
                    onChange={(e) => setChqStatus(e.target.value as ChequeStatus)}
                    className="w-full px-2.5 py-2 rounded-lg border border-gray-300 bg-white text-gray-900"
                  >
                    <option value="pending">Pending</option>
                    <option value="deposited">Deposited</option>
                    <option value="cleared">Cleared</option>
                    <option value="bounced">Bounced</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              {chqStatus === 'cleared' && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <label className="block font-semibold text-emerald-900 mb-1">Cleared Date *</label>
                  <input
                    type="date"
                    required
                    value={chqClearedDate}
                    onChange={(e) => setChqClearedDate(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-gray-900"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Cheque A/C # (Optional)</label>
                  <input
                    type="text"
                    value={chqAccountNumber}
                    onChange={(e) => setChqAccountNumber(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 font-mono text-gray-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Invoice / Ref # (Optional)</label>
                  <input
                    type="text"
                    value={chqReferenceNo}
                    onChange={(e) => setChqReferenceNo(e.target.value)}
                    placeholder="e.g. INV-1024"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={chqNotes}
                  onChange={(e) => setChqNotes(e.target.value)}
                  placeholder="PDC remarks or settlement context..."
                  className="w-full p-2.5 rounded-lg border border-gray-300 text-gray-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setChequeModalOpen(false)}
                  className="px-4 py-2 font-semibold text-gray-700 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs"
                >
                  {editingCheque ? 'Update Cheque' : 'Save Cheque'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Clear Cheque Confirmation Modal */}
      {clearChequeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative">
            <button
              type="button"
              onClick={() => setClearChequeTarget(null)}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 bg-emerald-50 text-emerald-700 rounded-xl border border-emerald-200">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Clear Cheque #{clearChequeTarget.chequeNumber}</h3>
                <p className="text-xs text-gray-500">
                  {clearChequeTarget.direction === 'incoming' ? 'Incoming Deposit (+)' : 'Outgoing Payment (-)'} • {formatBHD(clearChequeTarget.amount)}
                </p>
              </div>
            </div>

            {clearError && (
              <div className="mb-3 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {clearError}
              </div>
            )}

            <form onSubmit={handleConfirmClearCheque} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Bank Clearance Date *</label>
                <input
                  type="date"
                  required
                  value={clearDateInput}
                  onChange={(e) => setClearDateInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                />
              </div>

              {bankAccounts.length > 0 && (
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    {clearChequeTarget.direction === 'incoming' ? 'Deposit To Bank Account' : 'Withdraw From Bank Account'}
                  </label>
                  <select
                    value={clearBankAcctId}
                    onChange={(e) => setClearBankAcctId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-blue-200 bg-blue-50/40 text-gray-900"
                  >
                    {activeBankAccounts.length > 1 && <option value="">-- Select Bank Account --</option>}
                    {bankAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.bankName} — {acc.accountName} ({acc.accountNumber})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-900">
                Confirming clearance will update your Bank Balance by{' '}
                <strong className="font-mono">
                  {clearChequeTarget.direction === 'incoming' ? '+' : '-'}{formatBHD(clearChequeTarget.amount)}
                </strong>{' '}
                and add a cleared cheque entry to the Cash &amp; Bank Ledger.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setClearChequeTarget(null)}
                  className="px-4 py-2 font-semibold text-gray-700 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  Confirm &amp; Clear Cheque
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bounce Cheque Modal */}
      {bounceChequeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative">
            <h3 className="text-base font-bold text-gray-900 mb-1">Mark Cheque #{bounceChequeTarget.chequeNumber} as Bounced</h3>
            <p className="text-xs text-gray-500 mb-4">
              Bounced cheques do NOT modify Cash or Bank balances.
            </p>
            <div className="mb-4 text-xs">
              <label className="block font-semibold text-gray-700 mb-1">Bounce Reason (Optional)</label>
              <input
                type="text"
                value={bounceReasonInput}
                onChange={(e) => setBounceReasonInput(e.target.value)}
                placeholder="e.g. Insufficient funds / Signature mismatch"
                className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBounceChequeTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = storage.updateChequeStatus(bounceChequeTarget.id, 'bounced', {
                    bouncedReason: bounceReasonInput,
                  });
                  if (res.success) {
                    showSuccess(`Cheque #${bounceChequeTarget.chequeNumber} marked Bounced (Bank balance unchanged).`);
                  }
                  setBounceChequeTarget(null);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                Mark Bounced
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Cheque Modal */}
      {deleteChequeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative">
            <h3 className="text-base font-bold text-gray-900 mb-2">Delete Cheque #{deleteChequeTarget.chequeNumber}?</h3>
            <p className="text-xs text-gray-600 mb-4">
              {deleteChequeTarget.status === 'cleared'
                ? `This cheque (${formatBHD(deleteChequeTarget.amount)}) is currently Cleared. Deleting it will remove its entry from Cash & Bank and restore the Bank balance.`
                : `Delete this ${deleteChequeTarget.status} cheque record for ${deleteChequeTarget.partyName} (${formatBHD(deleteChequeTarget.amount)})?`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteChequeTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = storage.deleteCheque(deleteChequeTarget.id);
                  if (res.success) {
                    showSuccess(`Cheque #${deleteChequeTarget.chequeNumber} deleted.`);
                  } else {
                    showPermError(res.error || 'Failed to delete cheque.');
                  }
                  setDeleteChequeTarget(null);
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Inter-Bank Transfer Modal */}
      {transferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 relative">
            <button
              type="button"
              onClick={() => setTransferModalOpen(false)}
              className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="p-2.5 bg-teal-50 text-teal-700 rounded-xl border border-teal-200">
                <ArrowRightLeft className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Inter-Bank Fund Transfer</h3>
                <p className="text-xs text-gray-500">Moves balance between bank accounts without affecting P&amp;L</p>
              </div>
            </div>

            {trfError && (
              <div className="mb-3 p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700 font-medium">
                {trfError}
              </div>
            )}

            <form onSubmit={handleSaveTransfer} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">From Bank Account *</label>
                <select
                  required
                  value={trfFromAcctId}
                  onChange={(e) => setTrfFromAcctId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-gray-900 font-semibold"
                >
                  {activeBankAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.bankName} — {acc.accountName} ({acc.accountNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">To Bank Account *</label>
                <select
                  required
                  value={trfToAcctId}
                  onChange={(e) => setTrfToAcctId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-gray-900 font-semibold"
                >
                  {activeBankAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.bankName} — {acc.accountName} ({acc.accountNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Transfer Amount (BHD) *</label>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    required
                    value={trfAmount}
                    onChange={(e) => setTrfAmount(e.target.value)}
                    placeholder="0.000"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 font-mono font-bold text-gray-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Transfer Date *</label>
                  <input
                    type="date"
                    required
                    value={trfDate}
                    onChange={(e) => setTrfDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Reference / Fawri+ Ref (Optional)</label>
                <input
                  type="text"
                  value={trfReference}
                  onChange={(e) => setTrfReference(e.target.value)}
                  placeholder="e.g. FAWRI-90881"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={trfNotes}
                  onChange={(e) => setTrfNotes(e.target.value)}
                  placeholder="Optional internal transfer note"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-gray-900"
                />
              </div>

              <div className="p-2.5 bg-teal-50 border border-teal-200 rounded-lg text-[11px] text-teal-900">
                Creates matched Outflow &amp; Inflow bank ledger entries. Excluded from Sales, Expenses, and P&amp;L totals.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="px-4 py-2 font-semibold text-gray-700 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-bold text-white bg-teal-600 hover:bg-teal-700 rounded-lg shadow-xs"
                >
                  Confirm Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
