import React, { useMemo, useState } from 'react';
import {
  Warehouse,
  Plus,
  Edit2,
  Trash2,
  ArrowRightLeft,
  MapPin,
  Phone,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  X,
  Building2,
  Search,
  BarChart3,
} from 'lucide-react';
import { Godown } from '../../../types';
import { useStorage } from '../../../hooks/useStorage';
import { formatBHD } from '../../../services/storage';
import {
  MAIN_SHOWROOM_ID,
  MAIN_SHOWROOM_NAME,
  getLocationAvailableQty,
} from '../../../utils/godownStockHelpers';

interface GodownsSectionProps {
  onOpenTransferForLocation?: (locationId: string) => void;
  onViewGodownReport?: (locationId?: string) => void;
}

export const GodownsSection: React.FC<GodownsSectionProps> = ({
  onOpenTransferForLocation,
  onViewGodownReport,
}) => {
  const { state, storage } = useStorage();
  const canViewCost = storage.hasSpecialPermission('viewProfitAndCost');
  const canManageGodowns = storage.isAdmin() || storage.isSuperAdmin();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Add/Edit Godown Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGodown, setEditingGodown] = useState<Godown | null>(null);
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formContact, setFormContact] = useState('');
  const [formStatus, setFormStatus] = useState<'active' | 'inactive'>('active');
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deletingGodown, setDeletingGodown] = useState<Godown | null>(null);

  const godowns = state.godowns || [];
  const products = state.products || [];

  const getLocationMetrics = useMemo(() => {
    return (locationId: string) => {
      let skuCount = 0;
      let totalUnits = 0;
      let costValue = 0;
      let retailValue = 0;

      products.forEach((p) => {
        if (p.category === 'services') return;
        const qty = getLocationAvailableQty(p, locationId);
        if (qty > 0) {
          skuCount += 1;
          totalUnits = Number((totalUnits + qty).toFixed(3));
          const cost = Number(p.purchasePrice ?? p.costPrice ?? 0) || 0;
          const sell = Number(p.sellingPrice ?? 0) || 0;
          costValue += qty * cost;
          retailValue += qty * sell;
        }
      });

      return {
        skuCount,
        totalUnits,
        costValue: Number(costValue.toFixed(3)),
        retailValue: Number(retailValue.toFixed(3)),
      };
    };
  }, [products]);

  const showroomMetrics = useMemo(() => getLocationMetrics(MAIN_SHOWROOM_ID), [getLocationMetrics]);

  const totalGodownStats = useMemo(() => {
    let activeCount = 0;
    let totalUnits = 0;
    let totalCostVal = 0;
    let totalRetailVal = 0;

    godowns.forEach((g) => {
      if (g.status !== 'inactive') activeCount += 1;
      const m = getLocationMetrics(g.id);
      totalUnits += m.totalUnits;
      totalCostVal += m.costValue;
      totalRetailVal += m.retailValue;
    });

    return {
      totalCount: godowns.length,
      activeCount,
      totalUnits: Number(totalUnits.toFixed(3)),
      totalCostVal: Number(totalCostVal.toFixed(3)),
      totalRetailVal: Number(totalRetailVal.toFixed(3)),
    };
  }, [godowns, getLocationMetrics]);

  const filteredGodowns = useMemo(() => {
    return godowns.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = g.name.toLowerCase().includes(q);
        const matchesCode = (g.code || '').toLowerCase().includes(q);
        const matchesAddr = (g.address || '').toLowerCase().includes(q);
        const matchesContact = (g.contactDetails || '').toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesAddr && !matchesContact) return false;
      }
      return true;
    });
  }, [godowns, statusFilter, searchQuery]);

  const openCreateModal = () => {
    setEditingGodown(null);
    setFormName('');
    setFormCode('');
    setFormAddress('');
    setFormContact('');
    setFormStatus('active');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (g: Godown) => {
    setEditingGodown(g);
    setFormName(g.name);
    setFormCode(g.code || '');
    setFormAddress(g.address || '');
    setFormContact(g.contactDetails || '');
    setFormStatus(g.status === 'inactive' ? 'inactive' : 'active');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveGodown = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      if (editingGodown) {
        storage.updateGodown(editingGodown.id, {
          name: formName.trim(),
          code: formCode.trim() || undefined,
          address: formAddress.trim() || undefined,
          contactDetails: formContact.trim() || undefined,
          status: formStatus,
        });
        setFeedbackBanner({
          type: 'success',
          message: `Updated godown "${formName.trim()}" successfully.`,
        });
      } else {
        const created = storage.addGodown({
          name: formName.trim(),
          code: formCode.trim() || undefined,
          address: formAddress.trim() || undefined,
          contactDetails: formContact.trim() || undefined,
          status: formStatus,
        });
        setFeedbackBanner({
          type: 'success',
          message: `Created new godown "${created.name}" successfully.`,
        });
      }
      setModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save godown.');
    }
  };

  const handleToggleStatus = (g: Godown) => {
    try {
      const updated = storage.toggleGodownStatus(g.id);
      if (updated) {
        setFeedbackBanner({
          type: 'success',
          message: `"${updated.name}" marked as ${updated.status === 'active' ? 'Active' : 'Inactive'}.`,
        });
      }
    } catch (err: any) {
      setFeedbackBanner({
        type: 'error',
        message: err?.message || 'Failed to update godown status.',
      });
    }
  };

  const handleConfirmDelete = () => {
    if (!deletingGodown) return;
    const res = storage.deleteGodown(deletingGodown.id);
    if (!res.success) {
      setFeedbackBanner({
        type: 'error',
        message: res.error || 'Could not delete godown.',
      });
    } else {
      setFeedbackBanner({
        type: 'success',
        message: `Godown "${deletingGodown.name}" deleted successfully.`,
      });
    }
    setDeletingGodown(null);
  };

  return (
    <div className="space-y-4">
      {/* Banner */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center shrink-0">
            <Warehouse className="w-5 h-5 text-teal-300" />
          </div>
          <div>
            <h3 className="font-bold text-sm sm:text-base text-white">
              Multiple Godowns &amp; Warehouse Locations
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Organize inventory between your primary Main Showroom and storage godowns with live stock tracking.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {onViewGodownReport && (
            <button
              type="button"
              onClick={() => onViewGodownReport()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5 text-teal-300" />
              <span>Godown Reports</span>
            </button>
          )}
          {canManageGodowns && (
            <button
              type="button"
              onClick={openCreateModal}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Godown / Warehouse</span>
            </button>
          )}
        </div>
      </div>

      {feedbackBanner && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-current/70 hover:text-current p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-[11px] font-semibold text-slate-500">Total Storage Locations</div>
          <div className="text-lg font-black text-slate-900 font-mono mt-1">
            {1 + totalGodownStats.totalCount}{' '}
            <span className="text-xs font-medium text-slate-500">
              (1 Showroom + {totalGodownStats.activeCount} Active Godowns)
            </span>
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-[11px] font-semibold text-slate-500">Main Showroom Stock</div>
          <div className="text-lg font-black text-blue-700 font-mono mt-1">
            {showroomMetrics.totalUnits}{' '}
            <span className="text-xs font-medium text-slate-500">
              units ({showroomMetrics.skuCount} SKUs)
            </span>
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-[11px] font-semibold text-slate-500">All Godowns Stock</div>
          <div className="text-lg font-black text-teal-700 font-mono mt-1">
            {totalGodownStats.totalUnits}{' '}
            <span className="text-xs font-medium text-slate-500">units across warehouses</span>
          </div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-slate-200">
          <div className="text-[11px] font-semibold text-slate-500">
            {canViewCost ? 'Godown Valuation (Cost / Retail)' : 'Godown Retail Valuation'}
          </div>
          <div className="text-sm sm:text-base font-black text-slate-900 font-mono mt-1">
            {canViewCost
              ? `${formatBHD(totalGodownStats.totalCostVal)} / ${formatBHD(totalGodownStats.totalRetailVal)}`
              : formatBHD(totalGodownStats.totalRetailVal)}
          </div>
        </div>
      </div>

      {/* Built-in Main Showroom Card */}
      <div className="bg-gradient-to-r from-blue-50 via-white to-slate-50 rounded-2xl border border-blue-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-bold text-sm text-slate-900">{MAIN_SHOWROOM_NAME}</h4>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                Primary Store • Default POS Source
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                Active
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Built-in retail counter location. POS sales check Main Showroom stock first and hold all legacy inventory.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 flex-wrap">
          <div className="text-right">
            <div className="text-[10px] font-semibold text-slate-500 uppercase">Current Stock</div>
            <div className="font-mono font-bold text-sm text-slate-900">
              {showroomMetrics.totalUnits} units ({showroomMetrics.skuCount} SKUs)
            </div>
            {canViewCost && (
              <div className="text-[11px] font-mono text-slate-600">
                Cost Value: {formatBHD(showroomMetrics.costValue)}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onOpenTransferForLocation && (
              <button
                type="button"
                onClick={() => onOpenTransferForLocation(MAIN_SHOWROOM_ID)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Transfer</span>
              </button>
            )}
            {onViewGodownReport && (
              <button
                type="button"
                onClick={() => onViewGodownReport(MAIN_SHOWROOM_ID)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold transition-colors cursor-pointer"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Report</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Filter Bar for Godowns */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search godowns by name, code, address or contact..."
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs focus:ring-2 focus:ring-teal-500 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as any)}
          className="px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold bg-white text-slate-700"
        >
          <option value="all">All Statuses ({godowns.length})</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      {/* Godown Cards Grid */}
      {filteredGodowns.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center">
          <Warehouse className="w-10 h-10 text-slate-300 mx-auto mb-2" />
          <h4 className="font-bold text-sm text-slate-700">
            {godowns.length === 0 ? 'No Godowns / Warehouses Created Yet' : 'No Godowns Match Filter'}
          </h4>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Create additional godowns or backup storage warehouses to split inventory cleanly from your Main Showroom.
          </p>
          {canManageGodowns && godowns.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Godown</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredGodowns.map((g) => {
            const metrics = getLocationMetrics(g.id);
            const isActive = g.status !== 'inactive';
            return (
              <div
                key={g.id}
                className={`bg-white rounded-2xl border p-4 flex flex-col justify-between gap-4 transition-all ${
                  isActive ? 'border-slate-200 hover:border-teal-300 shadow-xs' : 'border-slate-200 bg-slate-50/70 opacity-85'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isActive ? 'bg-teal-100 text-teal-700' : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        <Warehouse className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm text-slate-900 truncate">{g.name}</h4>
                        {g.code && (
                          <span className="text-[10px] font-mono text-slate-500">Code: {g.code}</span>
                        )}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        isActive
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : 'bg-slate-200 text-slate-700 border border-slate-300'
                      }`}
                    >
                      {isActive ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      <span>{isActive ? 'Active' : 'Inactive'}</span>
                    </span>
                  </div>

                  {(g.address || g.contactDetails) && (
                    <div className="text-[11px] text-slate-600 space-y-1 pt-1">
                      {g.address && (
                        <div className="flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{g.address}</span>
                        </div>
                      )}
                      {g.contactDetails && (
                        <div className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{g.contactDetails}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-center">
                    <div>
                      <div className="text-[10px] text-slate-500">Items</div>
                      <div className="font-mono font-bold text-xs text-slate-900">{metrics.skuCount} SKUs</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Units</div>
                      <div className="font-mono font-bold text-xs text-teal-700">{metrics.totalUnits}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">{canViewCost ? 'Cost Val' : 'Retail Val'}</div>
                      <div className="font-mono font-bold text-xs text-slate-900">
                        {formatBHD(canViewCost ? metrics.costValue : metrics.retailValue)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    {onOpenTransferForLocation && (
                      <button
                        type="button"
                        onClick={() => onOpenTransferForLocation(g.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        <span>Transfer</span>
                      </button>
                    )}
                    {onViewGodownReport && (
                      <button
                        type="button"
                        onClick={() => onViewGodownReport(g.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <BarChart3 className="w-3 h-3" />
                        <span>Report</span>
                      </button>
                    )}
                  </div>
                  {canManageGodowns && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(g)}
                        className="px-2 py-1 rounded-lg text-[10px] font-bold border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                        title={isActive ? 'Set Inactive' : 'Set Active'}
                      >
                        {isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(g)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                        title="Edit Godown"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingGodown(g)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete Godown"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Godown Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center">
                  <Warehouse className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">
                    {editingGodown ? 'Edit Godown / Warehouse' : 'Create New Godown / Warehouse'}
                  </h3>
                  <p className="text-[11px] text-slate-500">Shop-isolated storage location</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveGodown} className="space-y-3.5 text-xs">
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Godown Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Sitra Warehouse A"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Code (Opt.)
                  </label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="e.g. GDW-01"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Address (Optional)
                </label>
                <input
                  type="text"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="Building, Road, Area..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Contact Details (Optional)
                  </label>
                  <input
                    type="text"
                    value={formContact}
                    onChange={(e) => setFormContact(e.target.value)}
                    placeholder="Phone or in-charge name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as 'active' | 'inactive')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold shadow-xs cursor-pointer"
                >
                  {editingGodown ? 'Save Changes' : 'Create Godown'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingGodown && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-slate-200">
            <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>Delete Godown?</span>
            </h4>
            <p className="text-xs text-slate-600 mt-2">
              Are you sure you want to remove <strong>{deletingGodown.name}</strong>? Deletion is only allowed if this godown holds zero stock.
            </p>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setDeletingGodown(null)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
