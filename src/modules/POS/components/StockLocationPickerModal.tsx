import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, MapPin, Package, Warehouse, X } from 'lucide-react';
import { Godown, Product } from '../../../types';
import {
  MAIN_SHOWROOM_ID,
  MAIN_SHOWROOM_NAME,
  getAllLocationsAvailabilityForProduct,
  getLocationAvailableQty,
} from '../../../utils/godownStockHelpers';

export interface StockLocationPickerModalProps {
  isOpen: boolean;
  mode: 'insufficient_showroom' | 'switch_location';
  product: Product;
  godowns: Godown[];
  requestedQty: number;
  currentLocationId?: string;
  alreadyAllocatedByLocation?: Record<string, number>;
  onConfirm: (locationId: string, locationName: string, confirmedQty: number) => void;
  onClose: () => void;
}

export const StockLocationPickerModal: React.FC<StockLocationPickerModalProps> = ({
  isOpen,
  mode,
  product,
  godowns,
  requestedQty,
  currentLocationId,
  alreadyAllocatedByLocation = {},
  onConfirm,
  onClose,
}) => {
  const availabilityRows = useMemo(() => {
    const raw = getAllLocationsAvailabilityForProduct(product, godowns);
    return raw.map((row) => {
      const inCart = alreadyAllocatedByLocation[row.locationId] || 0;
      const remaining = Math.max(0, Number((row.availableQty - inCart).toFixed(3)));
      return {
        ...row,
        inCart,
        remaining,
      };
    });
  }, [product, godowns, alreadyAllocatedByLocation]);

  const showroomRow = availabilityRows.find((r) => r.locationId === MAIN_SHOWROOM_ID);
  const showroomRemaining = showroomRow?.remaining ?? getLocationAvailableQty(product, MAIN_SHOWROOM_ID);
  const totalAvailableAllLocations = availabilityRows.reduce((s, r) => s + r.remaining, 0);

  const defaultSelectedLocationId = useMemo(() => {
    if (mode === 'switch_location' && currentLocationId) {
      const current = availabilityRows.find((r) => r.locationId === currentLocationId);
      if (current && current.remaining > 0) return current.locationId;
    }
    const exactFitGodown = availabilityRows.find(
      (r) => !r.isMainShowroom && r.status === 'active' && r.remaining >= Math.max(1, requestedQty)
    );
    if (exactFitGodown) return exactFitGodown.locationId;

    const anyActiveGodownWithStock = availabilityRows
      .filter((r) => !r.isMainShowroom && r.status === 'active' && r.remaining > 0)
      .sort((a, b) => b.remaining - a.remaining)[0];
    if (anyActiveGodownWithStock) return anyActiveGodownWithStock.locationId;

    const anyWithStock = availabilityRows
      .filter((r) => r.remaining > 0)
      .sort((a, b) => b.remaining - a.remaining)[0];
    return anyWithStock?.locationId || '';
  }, [availabilityRows, mode, currentLocationId, requestedQty]);

  const [selectedLocationId, setSelectedLocationId] = useState<string>(defaultSelectedLocationId);
  const [qtyInput, setQtyInput] = useState<string>(String(Math.max(1, requestedQty || 1)));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedLocationId(defaultSelectedLocationId);
    const chosen = availabilityRows.find((r) => r.locationId === defaultSelectedLocationId);
    const maxAvail = chosen?.remaining ?? 0;
    const initialQty =
      maxAvail > 0 ? Math.min(Math.max(1, requestedQty || 1), maxAvail) : Math.max(1, requestedQty || 1);
    setQtyInput(String(initialQty));
    setErrorMsg(null);
  }, [isOpen, defaultSelectedLocationId, availabilityRows, requestedQty]);

  if (!isOpen) return null;

  const selectedRow = availabilityRows.find((r) => r.locationId === selectedLocationId);
  const maxForSelected = selectedRow?.remaining ?? 0;

  const handleSelectRow = (locId: string, remaining: number) => {
    setSelectedLocationId(locId);
    setErrorMsg(null);
    if (remaining > 0) {
      const parsedCurrent = parseFloat(qtyInput) || requestedQty || 1;
      setQtyInput(String(Math.min(Math.max(1, parsedCurrent), remaining)));
    }
  };

  const handleConfirm = () => {
    if (!selectedRow) {
      setErrorMsg('Please select a stock location with available inventory.');
      return;
    }
    if (selectedRow.remaining <= 0) {
      setErrorMsg(`${selectedRow.locationName} has 0 remaining units available.`);
      return;
    }
    const parsedQty = parseFloat(qtyInput);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setErrorMsg('Quantity must be greater than 0.');
      return;
    }
    if (parsedQty > selectedRow.remaining) {
      setErrorMsg(
        `Cannot sell ${parsedQty} units from ${selectedRow.locationName}. Only ${selectedRow.remaining} available.`
      );
      return;
    }
    onConfirm(selectedRow.locationId, selectedRow.locationName, parsedQty);
  };

  return (
    <div
      id="stock-location-picker-modal"
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
              <Warehouse className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                {mode === 'insufficient_showroom'
                  ? 'Select Godown Stock Location'
                  : 'Change Stock Location'}
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                {product.brand ? `${product.brand} ` : ''}
                {product.name} · Requested Qty:{' '}
                <span className="font-mono tabular-nums font-bold text-white">{requestedQty}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Alert Banner */}
        <div className="p-4 space-y-3 overflow-y-auto">
          {mode === 'insufficient_showroom' && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2.5 text-xs">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  {showroomRemaining <= 0
                    ? `${MAIN_SHOWROOM_NAME} is out of stock (0 available).`
                    : `Insufficient stock in ${MAIN_SHOWROOM_NAME} (${showroomRemaining} remaining, requested ${requestedQty}).`}
                </div>
                <div className="text-amber-800 mt-0.5">
                  {totalAvailableAllLocations > 0
                    ? 'Stock is available in the godown location(s) listed below. Select a warehouse to fulfill this item.'
                    : 'No units are currently available in Main Showroom or any godown.'}
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          {/* Location Availability List */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center justify-between">
              <span>Available Stock Across Locations</span>
              <span className="font-mono tabular-nums">
                Total Remaining: {totalAvailableAllLocations} {product.unit || 'pcs'}
              </span>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {availabilityRows.map((row) => {
                const isSelected = selectedLocationId === row.locationId;
                const isDisabled = row.remaining <= 0;
                return (
                  <button
                    key={row.locationId}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => handleSelectRow(row.locationId, row.remaining)}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                      isDisabled
                        ? 'bg-slate-50 text-slate-400 cursor-not-allowed'
                        : isSelected
                        ? 'bg-blue-50 text-slate-900 cursor-pointer'
                        : 'bg-white hover:bg-slate-50 text-slate-800 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 border ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600'
                            : row.isMainShowroom
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        }`}
                      >
                        {isSelected ? <Check className="w-4 h-4" /> : <MapPin className="w-3.5 h-3.5" />}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate flex items-center gap-1.5">
                          <span>{row.locationName}</span>
                          {row.isMainShowroom && (
                            <span className="text-[10px] font-medium text-slate-500">· Default</span>
                          )}
                          {row.status === 'inactive' && (
                            <span className="text-[10px] font-semibold text-amber-700">· Inactive</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.inCart > 0
                            ? `Total: ${row.availableQty} · Already in bill: ${row.inCart}`
                            : row.remaining > 0
                            ? 'Ready for fulfillment'
                            : 'Out of stock'}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`font-mono tabular-nums text-sm font-bold ${
                          row.remaining > 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {row.remaining}
                      </div>
                      <div className="text-[10px] text-slate-500">{product.unit || 'pcs'} avail</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity Input when a valid location is selected */}
          {selectedRow && maxForSelected > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3">
              <div className="text-xs text-slate-700">
                <div className="font-bold">Fulfill from {selectedRow.locationName}</div>
                <div className="text-[11px] text-slate-500">
                  Max available: <span className="font-mono tabular-nums font-semibold">{maxForSelected}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-600">Qty:</label>
                <input
                  type="number"
                  min={1}
                  max={maxForSelected}
                  value={qtyInput}
                  onChange={(e) => {
                    setQtyInput(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-20 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-center font-mono tabular-nums font-bold text-xs text-slate-900 focus:outline-hidden focus:border-blue-500"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/70 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedRow || maxForSelected <= 0}
            onClick={handleConfirm}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            <span>
              {selectedRow && maxForSelected > 0
                ? `Use ${selectedRow.locationName}`
                : 'Out of Stock'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
