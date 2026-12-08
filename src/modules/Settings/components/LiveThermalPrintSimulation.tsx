import React, { useEffect, useMemo, useState } from 'react';
import { Printer, Phone, Mail, MapPin } from 'lucide-react';
import {
  getThermalLogoDimensions,
  getQrCodeDimensions,
  getInvoiceThemePalette,
  InvoiceThemeOption,
  ThermalLogoSizeOption,
  QrCodeSizeOption,
} from '../../../utils/invoicePdfGenerator';
import { getThermalDarknessConfig } from '../../../utils/thermalPrintService';

export interface LiveThermalPrintSimulationProps {
  shopName: string;
  tagline?: string;
  address?: string;
  phone?: string;
  email?: string;
  crNumber?: string;
  vatNumber?: string;
  vatEnabled?: boolean;
  vatQrEnabled?: boolean;
  logoUrl?: string;
  qrCodeUrl?: string;
  invoiceTheme?: InvoiceThemeOption;
  thermalWidth: '80mm' | '58mm' | 'a4';
  thermalLogoSize: ThermalLogoSizeOption;
  thermalLogoCustomWidthMm: number;
  thermalLogoCustomHeightMm: number;
  qrCodeSize: QrCodeSizeOption;
  thermalQrCustomSizeMm: number;
  thermalLogoDarkness: number;
  thermalQrDarkness: number;
  thermalTextDarkness: number;
  thermalLogoInvert: boolean;
  thermalLogoCrispBw: boolean;
  thermalExtraEndLines: number;
  invoiceFooter?: string;
  invoiceTermsAndConditions?: string;
  currencySymbol?: string;
  taxRate?: number;
}

function SampleQrSvg({ className = '' }: { className?: string }) {
  // Deterministic crisp vector QR pattern used as visual sample when shop QR or VAT QR is previewed
  return (
    <svg
      viewBox="0 0 29 29"
      shapeRendering="crispEdges"
      className={className}
      aria-label="Sample QR Preview"
    >
      <rect width="29" height="29" fill="#ffffff" />
      <path
        fill="#000000"
        d="M1,1 h7 v7 h-7 z M2,2 v5 h5 v-5 z M3,3 h3 v3 h-3 z"
      />
      <path
        fill="#000000"
        d="M21,1 h7 v7 h-7 z M22,2 v5 h5 v-5 z M23,3 h3 v3 h-3 z"
      />
      <path
        fill="#000000"
        d="M1,21 h7 v7 h-7 z M2,22 v5 h5 v-5 z M3,23 h3 v3 h-3 z"
      />
      <path
        fill="#000000"
        d="M10,1 h2 v2 h-2 z M14,1 h1 v3 h-1 z M17,2 h2 v1 h-2 z M10,4 h3 v1 h-3 z M16,4 h3 v2 h-3 z
           M10,7 h1 v2 h-1 z M13,6 h2 v3 h-2 z M17,7 h2 v1 h-2 z
           M1,10 h2 v2 h-2 z M5,10 h3 v1 h-3 z M10,10 h4 v2 h-4 z M16,10 h2 v3 h-2 z M20,10 h3 v2 h-3 z M25,10 h3 v1 h-3 z
           M2,13 h3 v2 h-3 z M7,13 h2 v2 h-2 z M11,13 h3 v2 h-3 z M18,13 h3 v2 h-3 z M23,12 h2 v3 h-2 z M27,13 h1 v2 h-1 z
           M1,16 h2 v3 h-2 z M5,16 h4 v1 h-4 z M11,16 h2 v2 h-2 z M15,16 h3 v2 h-3 z M20,16 h2 v3 h-2 z M24,16 h4 v2 h-4 z
           M4,18 h3 v2 h-3 z M10,19 h4 v1 h-4 z M16,19 h2 v2 h-2 z M21,20 h3 v2 h-3 z M26,19 h2 v2 h-2 z
           M10,22 h3 v2 h-3 z M15,22 h4 v1 h-4 z M20,23 h3 v3 h-3 z M25,22 h3 v2 h-3 z
           M11,25 h2 v3 h-2 z M15,25 h3 v2 h-3 z M19,27 h3 v1 h-3 z M24,25 h4 v3 h-4 z"
      />
    </svg>
  );
}

export const LiveThermalPrintSimulation: React.FC<LiveThermalPrintSimulationProps> = ({
  shopName,
  tagline,
  address,
  phone,
  email,
  crNumber,
  vatNumber,
  vatEnabled = true,
  vatQrEnabled = true,
  logoUrl,
  qrCodeUrl,
  invoiceTheme = 'green',
  thermalWidth,
  thermalLogoSize,
  thermalLogoCustomWidthMm,
  thermalLogoCustomHeightMm,
  qrCodeSize,
  thermalQrCustomSizeMm,
  thermalLogoDarkness,
  thermalQrDarkness,
  thermalTextDarkness,
  thermalLogoInvert,
  thermalLogoCrispBw,
  thermalExtraEndLines,
  invoiceFooter,
  invoiceTermsAndConditions,
  currencySymbol = 'BD',
  taxRate = 10,
}) => {
  const [previewMode, setPreviewMode] = useState<'80mm' | 'a4'>(
    thermalWidth === 'a4' ? 'a4' : '80mm'
  );

  useEffect(() => {
    setPreviewMode(thermalWidth === 'a4' ? 'a4' : '80mm');
  }, [thermalWidth]);

  const isA4 = previewMode === 'a4';
  const rollWidthMm = 80;
  const safeContentMm = 67;
  const printableRollMm = 63;

  const themePalette = useMemo(
    () => getInvoiceThemePalette(invoiceTheme),
    [invoiceTheme]
  );

  const logoDims = useMemo(
    () =>
      getThermalLogoDimensions(
        thermalLogoSize,
        false,
        thermalLogoCustomWidthMm,
        thermalLogoCustomHeightMm
      ),
    [thermalLogoSize, thermalLogoCustomWidthMm, thermalLogoCustomHeightMm]
  );

  const qrDims = useMemo(
    () => getQrCodeDimensions(qrCodeSize, false, thermalQrCustomSizeMm),
    [qrCodeSize, thermalQrCustomSizeMm]
  );

  const thermalDarkness = useMemo(
    () =>
      getThermalDarknessConfig({
        thermalLogoDarkness,
        thermalQrDarkness,
        thermalTextDarkness,
        thermalLogoInvert,
        thermalLogoCrispBw,
      }),
    [
      thermalLogoDarkness,
      thermalQrDarkness,
      thermalTextDarkness,
      thermalLogoInvert,
      thermalLogoCrispBw,
    ]
  );

  const hasUploadedLogo = Boolean((logoUrl || '').trim());
  const hasUploadedQr = Boolean((qrCodeUrl || '').trim());
  const effectiveLogoMaxWidthMm = Math.max(
    12,
    Math.min(logoDims.printMaxWidthMm, printableRollMm - qrDims.printSizeMm - 3)
  );
  const logoWasClamped = !isA4 && effectiveLogoMaxWidthMm < logoDims.printMaxWidthMm;

  const normalTextStyle: React.CSSProperties = {
    color: thermalDarkness.textColor,
    WebkitTextFillColor: thermalDarkness.textColor,
    fontWeight: thermalDarkness.textWeight,
    WebkitTextStroke: thermalDarkness.textStroke,
    textShadow: thermalDarkness.textShadow,
  };

  const boldTextStyle: React.CSSProperties = {
    color: thermalDarkness.textColor,
    WebkitTextFillColor: thermalDarkness.textColor,
    fontWeight: thermalDarkness.boldWeight,
    WebkitTextStroke: thermalDarkness.boldStroke,
    textShadow: thermalDarkness.textShadow,
  };

  const sampleSubtotal = 10.0;
  const sampleVatPct = vatEnabled ? Number(taxRate) || 10 : 0;
  const sampleVatAmount = vatEnabled ? (sampleSubtotal * sampleVatPct) / 100 : 0;
  const sampleGrandTotal = sampleSubtotal + sampleVatAmount;
  const displayShopName = (shopName || '').trim() || 'YOUR SHOP NAME';
  const cleanFeedLines = Math.max(0, Math.min(25, Math.round(thermalExtraEndLines || 0)));

  return (
    <div
      id="live-thermal-print-simulation"
      className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden flex flex-col"
    >
      {/* Panel Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Printer className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="font-bold text-xs sm:text-sm text-slate-900 truncate">
              Live Print Simulation
            </h4>
            <p className="text-[11px] text-slate-500 truncate">
              {isA4
                ? `A4 Full Sheet · 210×297mm · ${themePalette.label} theme preview`
                : `${rollWidthMm}mm roll · ${safeContentMm}mm printable area · 203 DPI preview`}
            </p>
          </div>
        </div>

        {/* Interactive Format Toggle (80mm | A4) */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg shrink-0">
          {(
            [
              { id: '80mm' as const, label: '80mm' },
              { id: 'a4' as const, label: 'A4' },
            ] as const
          ).map((opt) => {
            const active = previewMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                id={`btn-sim-format-${opt.id}`}
                onClick={() => setPreviewMode(opt.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Calibrated Metrics Readout (Tabular Numerals) */}
      {isA4 ? (
        <div className="px-4 py-2 bg-white border-b border-slate-100 grid grid-cols-3 gap-2 text-[10px] font-mono tabular-nums text-slate-600">
          <div>
            <span className="text-slate-400 block">Sheet Format</span>
            <span className="font-bold text-slate-900">A4 Portrait (210×297)</span>
          </div>
          <div>
            <span className="text-slate-400 block">Active Theme</span>
            <span className="font-bold text-slate-900">{themePalette.label}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Auto-Print Mode</span>
            <span className="font-bold text-slate-900">A4 Sheet Printer</span>
          </div>
        </div>
      ) : (
        <div className="px-4 py-2 bg-white border-b border-slate-100 grid grid-cols-3 gap-2 text-[10px] font-mono tabular-nums text-slate-600">
          <div>
            <span className="text-slate-400 block">Logo Size / Dark</span>
            <span className="font-bold text-slate-900">
              {effectiveLogoMaxWidthMm}×{logoDims.printMaxHeightMm}mm · {thermalLogoDarkness}%
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">QR Size / Dark</span>
            <span className="font-bold text-slate-900">
              {qrDims.printSizeMm}×{qrDims.printSizeMm}mm · {thermalQrDarkness}%
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Text / Mode</span>
            <span className="font-bold text-slate-900">
              {thermalTextDarkness}%{thermalLogoInvert ? ' · Inv' : ''}
              {thermalLogoCrispBw ? ' · Crisp' : ''}
            </span>
          </div>
        </div>
      )}

      {logoWasClamped && (
        <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-[10px] text-amber-800 font-medium">
          Logo width auto-clamped to {effectiveLogoMaxWidthMm}mm so it fits beside the {qrDims.printSizeMm}mm QR code without right-edge clipping.
        </div>
      )}

      {/* Dark Stage */}
      <div className="bg-slate-900 p-4 sm:p-5 flex flex-col items-center justify-start overflow-x-auto">
        {isA4 ? (
          <>
            <div className="text-[10px] font-mono tabular-nums text-slate-400 mb-2 flex items-center gap-2">
              <span>A4 Full Page Invoice</span>
              <span aria-hidden="true">·</span>
              <span>210mm × 297mm</span>
            </div>

            {/* Simulated Scaled A4 Sheet */}
            <div
              id="a4-live-simulation-sheet"
              className="w-full max-w-[360px] min-h-[490px] bg-white shadow-2xl border border-slate-300 rounded-sm p-4 flex flex-col justify-between text-slate-900 font-sans select-none"
            >
              <div className="space-y-3">
                {/* Themed Top Header */}
                <div
                  className="p-2.5 rounded-lg border flex items-start justify-between gap-2"
                  style={{
                    backgroundColor: themePalette.headerBgHex,
                    borderColor: themePalette.headerBorderHex,
                    color: themePalette.headerTextHex,
                  }}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    {hasUploadedLogo ? (
                      <img
                        src={logoUrl}
                        alt={displayShopName}
                        className="h-10 w-auto max-w-[68px] object-contain rounded shrink-0 bg-white/80 p-0.5"
                      />
                    ) : (
                      <div
                        className="w-10 h-10 rounded flex items-center justify-center font-black text-[10px] shrink-0"
                        style={{
                          backgroundColor: themePalette.primaryHex,
                          color: '#ffffff',
                        }}
                      >
                        {displayShopName.slice(0, 4).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div
                        className="font-black text-[11px] uppercase leading-tight truncate"
                        style={{ color: themePalette.primaryTextHex }}
                      >
                        {displayShopName}
                      </div>
                      {(tagline || '').trim() && (
                        <div className="text-[8px] text-slate-600 truncate mt-0.5">{tagline}</div>
                      )}
                      {(address || '').trim() && (
                        <div className="text-[7.5px] text-slate-600 flex items-center gap-1 mt-0.5 truncate">
                          <MapPin className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{address}</span>
                        </div>
                      )}
                      {((phone || '').trim() || (email || '').trim()) && (
                        <div className="text-[7.5px] text-slate-600 flex flex-wrap items-center gap-2 mt-0.5">
                          {(phone || '').trim() && (
                            <span className="inline-flex items-center gap-0.5">
                              <Phone className="w-2 h-2" />
                              {phone}
                            </span>
                          )}
                          {(email || '').trim() && (
                            <span className="inline-flex items-center gap-0.5 truncate">
                              <Mail className="w-2 h-2" />
                              {email}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className="inline-block px-2 py-0.5 rounded text-[8.5px] font-black uppercase border"
                      style={{
                        backgroundColor: themePalette.badgeBgHex,
                        borderColor: themePalette.badgeBorderHex,
                        color: themePalette.badgeTextHex,
                      }}
                    >
                      TAX INVOICE
                    </div>
                    {((crNumber || '').trim() || (vatEnabled && (vatNumber || '').trim())) && (
                      <div className="text-[7px] font-mono text-slate-600 mt-1 space-y-0.5">
                        {(crNumber || '').trim() && <div>CR: {crNumber}</div>}
                        {vatEnabled && (vatNumber || '').trim() && <div>VAT: {vatNumber}</div>}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bill To + Invoice Meta Row */}
                <div className="grid grid-cols-2 gap-2 text-[8px]">
                  <div
                    className="p-2 rounded border"
                    style={{
                      backgroundColor: themePalette.cardBgHex,
                      borderColor: themePalette.cardBorderHex,
                    }}
                  >
                    <div
                      className="font-black uppercase text-[7.5px] mb-0.5"
                      style={{ color: themePalette.primaryTextHex }}
                    >
                      Bill To
                    </div>
                    <div className="font-bold text-slate-900">Walk-in Customer</div>
                    <div className="text-slate-500">Payment: Cash · Paid</div>
                  </div>
                  <div
                    className="p-2 rounded border font-mono tabular-nums text-right"
                    style={{
                      backgroundColor: themePalette.cardBgHex,
                      borderColor: themePalette.cardBorderHex,
                    }}
                  >
                    <div>
                      Invoice #: <strong className="text-slate-900">INV-2054</strong>
                    </div>
                    <div>Date: 05/12/2026</div>
                    <div>Time: 10:42 AM</div>
                  </div>
                </div>

                {/* A4 Line Items Table */}
                <table className="w-full text-[8px] border-collapse overflow-hidden rounded border border-slate-200">
                  <thead>
                    <tr
                      style={{
                        backgroundColor: themePalette.tableHeaderBgHex,
                        color: themePalette.tableHeaderTextHex,
                      }}
                    >
                      <th className="py-1 px-1.5 text-left w-[8%]">#</th>
                      <th className="py-1 px-1.5 text-left w-[48%]">Item Description</th>
                      <th className="py-1 px-1.5 text-center w-[12%]">Qty</th>
                      <th className="py-1 px-1.5 text-right w-[16%]">Price</th>
                      <th className="py-1 px-1.5 text-right w-[16%]">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
                    <tr>
                      <td className="py-1.5 px-1.5">1</td>
                      <td className="py-1.5 px-1.5 font-sans font-semibold text-slate-800">
                        Tempered Glass 5D
                      </td>
                      <td className="py-1.5 px-1.5 text-center">1</td>
                      <td className="py-1.5 px-1.5 text-right">3.000</td>
                      <td className="py-1.5 px-1.5 text-right font-bold">3.000</td>
                    </tr>
                    <tr className="bg-slate-50/70">
                      <td className="py-1.5 px-1.5">2</td>
                      <td className="py-1.5 px-1.5 font-sans font-semibold text-slate-800">
                        Fast Adapter 20W USB-C
                      </td>
                      <td className="py-1.5 px-1.5 text-center">1</td>
                      <td className="py-1.5 px-1.5 text-right">7.000</td>
                      <td className="py-1.5 px-1.5 text-right font-bold">7.000</td>
                    </tr>
                  </tbody>
                </table>

                {/* Bottom QR & Totals Row */}
                <div className="flex items-start justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2">
                    {vatEnabled && vatQrEnabled && (
                      <div className="text-center">
                        <div className="w-11 h-11 border border-slate-300 p-0.5 bg-white rounded">
                          <SampleQrSvg className="w-full h-full" />
                        </div>
                        <div className="text-[6.5px] font-bold text-slate-500 mt-0.5">VAT QR</div>
                      </div>
                    )}
                    {hasUploadedQr && (
                      <div className="text-center">
                        <img
                          src={qrCodeUrl}
                          alt="Scan To Pay"
                          className="w-11 h-11 object-contain border border-slate-300 p-0.5 bg-white rounded"
                        />
                        <div className="text-[6.5px] font-bold text-slate-500 mt-0.5">SCAN TO PAY</div>
                      </div>
                    )}
                  </div>

                  <div
                    className="w-40 p-2 rounded border text-[8px] font-mono tabular-nums space-y-1 ml-auto"
                    style={{
                      backgroundColor: themePalette.cardBgHex,
                      borderColor: themePalette.cardBorderHex,
                    }}
                  >
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal:</span>
                      <span>{sampleSubtotal.toFixed(3)} {currencySymbol}</span>
                    </div>
                    {vatEnabled && (
                      <div className="flex justify-between text-slate-600">
                        <span>VAT ({sampleVatPct}%):</span>
                        <span>{sampleVatAmount.toFixed(3)} {currencySymbol}</span>
                      </div>
                    )}
                    <div
                      className="flex justify-between font-black text-[9.5px] pt-1 border-t"
                      style={{
                        borderColor: themePalette.headerBorderHex,
                        color: themePalette.primaryTextHex,
                      }}
                    >
                      <span>Grand Total:</span>
                      <span>{sampleGrandTotal.toFixed(3)} {currencySymbol}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* A4 Terms & Thank You Footer */}
              <div className="pt-3 mt-3 border-t border-slate-200 space-y-1.5 text-[7.5px]">
                {(invoiceTermsAndConditions || '').trim() && (
                  <div className="text-slate-500 leading-snug line-clamp-2">
                    <strong className="text-slate-700">Terms: </strong>
                    {invoiceTermsAndConditions}
                  </div>
                )}
                <div
                  className="px-2.5 py-1.5 rounded border text-center font-bold"
                  style={{
                    backgroundColor: themePalette.thankYouBgHex,
                    borderColor: themePalette.thankYouBorderHex,
                    color: themePalette.thankYouTextHex,
                  }}
                >
                  {(invoiceFooter || '').trim() || 'Thank you for shopping with us!'}
                </div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="text-[10px] font-mono tabular-nums text-slate-400 mb-2 flex items-center gap-2">
              <span>{rollWidthMm}mm Paper Roll</span>
              <span aria-hidden="true">·</span>
              <span>Safe Width {safeContentMm}mm</span>
            </div>

            {/* Simulated White 80mm Thermal Receipt Paper */}
            <div
              style={{
                width: `${rollWidthMm}mm`,
                minWidth: `${rollWidthMm}mm`,
                maxWidth: `${rollWidthMm}mm`,
                paddingLeft: '6.5mm',
                paddingRight: '6.5mm',
                paddingTop: '3mm',
                paddingBottom: '3mm',
              }}
              className="bg-white shadow-xl border-x border-slate-700 box-border text-black font-sans leading-[1.15] select-none"
            >
              <div className="border-b border-dashed border-slate-300 pb-1.5 mb-2 text-center text-[8px] font-mono text-slate-400 uppercase tracking-widest">
                Thermal Feed Top
              </div>

              <div style={normalTextStyle} className="w-full overflow-hidden">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <div className="flex items-center justify-start min-w-0 flex-1">
                    {hasUploadedLogo ? (
                      <img
                        src={logoUrl}
                        alt={displayShopName}
                        className="object-contain"
                        style={{
                          height: 'auto',
                          maxHeight: `${logoDims.printMaxHeightMm}mm`,
                          maxWidth: `${effectiveLogoMaxWidthMm}mm`,
                          width: 'auto',
                          filter: thermalDarkness.logoFilter,
                          imageRendering: thermalDarkness.logoCrispBw ? 'pixelated' : 'auto',
                        }}
                      />
                    ) : (
                      <div
                        className="bg-slate-900 text-white flex items-center justify-center rounded font-black text-[10px] tracking-tight px-2 py-1 text-center"
                        style={{
                          maxHeight: `${logoDims.printMaxHeightMm}mm`,
                          maxWidth: `${effectiveLogoMaxWidthMm}mm`,
                          minWidth: '18mm',
                          minHeight: '9mm',
                          filter: thermalDarkness.logoFilter,
                          imageRendering: thermalDarkness.logoCrispBw ? 'pixelated' : 'auto',
                        }}
                      >
                        {displayShopName.slice(0, 10)}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-center shrink-0">
                    {hasUploadedQr ? (
                      <img
                        src={qrCodeUrl}
                        alt="Scan To Pay QR"
                        className="object-contain bg-white p-0.5 border border-black"
                        style={{
                          width: `${qrDims.printSizeMm}mm`,
                          height: `${qrDims.printSizeMm}mm`,
                          maxWidth: `${qrDims.printSizeMm}mm`,
                          maxHeight: `${qrDims.printSizeMm}mm`,
                          filter: thermalDarkness.qrFilter,
                          imageRendering: 'pixelated',
                        }}
                      />
                    ) : (
                      <div
                        className="bg-white p-0.5 border border-black flex items-center justify-center"
                        style={{
                          width: `${qrDims.printSizeMm}mm`,
                          height: `${qrDims.printSizeMm}mm`,
                          filter: thermalDarkness.qrFilter,
                        }}
                      >
                        <SampleQrSvg className="w-full h-full" />
                      </div>
                    )}
                    <span
                      style={boldTextStyle}
                      className="text-[7px] uppercase tracking-wider mt-0.5 leading-none"
                    >
                      Scan To Pay
                    </span>
                  </div>
                </div>

                <div className="text-center pb-1 border-b border-dashed border-black">
                  <div
                    style={boldTextStyle}
                    className="text-[12.5px] uppercase leading-[1.1] break-words"
                  >
                    {displayShopName}
                  </div>
                  {(tagline || '').trim() && (
                    <div className="text-[8.5px] leading-[1.1] break-words mt-0.5">
                      {tagline}
                    </div>
                  )}
                  {(address || '').trim() && (
                    <div className="text-[8.5px] leading-[1.1] break-words mt-0.5">
                      {address}
                    </div>
                  )}
                  {((phone || '').trim() || (email || '').trim()) && (
                    <div className="text-[8.5px] font-mono flex flex-wrap items-center justify-center gap-x-1.5 mt-0.5 leading-[1.1]">
                      {(phone || '').trim() && (
                        <span className="inline-flex items-center gap-0.5">
                          <Phone className="w-2 h-2 shrink-0" />
                          <span>Tel: {phone}</span>
                        </span>
                      )}
                      {(email || '').trim() && <span>{email}</span>}
                    </div>
                  )}
                  {((crNumber || '').trim() || (vatEnabled && (vatNumber || '').trim())) && (
                    <div className="text-[8px] font-mono flex items-center justify-between gap-1 mt-0.5 pt-0.5 border-t border-black">
                      {(crNumber || '').trim() && <span>CR: {crNumber}</span>}
                      {vatEnabled && (vatNumber || '').trim() && (
                        <span className="ml-auto">VAT: {vatNumber}</span>
                      )}
                    </div>
                  )}
                  <div
                    style={boldTextStyle}
                    className="mt-1 inline-block px-1.5 py-0.5 border border-black text-[8.5px] uppercase tracking-wide"
                  >
                    TAX INVOICE / فاتورة ضريبية
                  </div>
                </div>

                <div className="py-1 border-b border-dashed border-black text-[8.5px] font-mono tabular-nums space-y-0.5">
                  <div className="flex justify-between gap-2">
                    <span>Inv: <span style={boldTextStyle}>INV-2054</span></span>
                    <span>05/12/2026</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Customer: Walk-in</span>
                    <span>10:42 AM</span>
                  </div>
                </div>

                <table className="w-full table-fixed text-[8.5px] border-b border-dashed border-black my-1">
                  <thead>
                    <tr className="border-b border-black text-left">
                      <th style={boldTextStyle} className="py-0.5 w-[52%]">Item</th>
                      <th style={boldTextStyle} className="py-0.5 w-[14%] text-center">Qty</th>
                      <th style={boldTextStyle} className="py-0.5 w-[34%] text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    <tr>
                      <td className="py-0.5 pr-1 font-sans truncate">Tempered Glass 5D</td>
                      <td className="py-0.5 text-center">1</td>
                      <td className="py-0.5 text-right">3.000</td>
                    </tr>
                    <tr>
                      <td className="py-0.5 pr-1 font-sans truncate">Fast Adapter 20W</td>
                      <td className="py-0.5 text-center">1</td>
                      <td className="py-0.5 text-right">7.000</td>
                    </tr>
                  </tbody>
                </table>

                <div className="text-[8.5px] font-mono tabular-nums space-y-0.5 pb-1 border-b border-dashed border-black">
                  <div className="flex justify-between">
                    <span>Subtotal:</span>
                    <span>{sampleSubtotal.toFixed(3)} {currencySymbol}</span>
                  </div>
                  {vatEnabled && (
                    <div className="flex justify-between">
                      <span>VAT ({sampleVatPct}%):</span>
                      <span>{sampleVatAmount.toFixed(3)} {currencySymbol}</span>
                    </div>
                  )}
                  <div
                    style={boldTextStyle}
                    className="flex justify-between text-[10px] pt-0.5 border-t border-black"
                  >
                    <span>Grand Total:</span>
                    <span>{sampleGrandTotal.toFixed(3)} {currencySymbol}</span>
                  </div>
                </div>

                {vatEnabled && vatQrEnabled && (
                  <div className="py-1.5 flex flex-col items-center border-b border-dashed border-black">
                    <div
                      style={{
                        width: '26mm',
                        height: '26mm',
                      }}
                      className="bg-white p-0.5"
                    >
                      <SampleQrSvg className="w-full h-full" />
                    </div>
                    <span style={boldTextStyle} className="text-[7.5px] uppercase mt-0.5">
                      VAT Verification QR
                    </span>
                  </div>
                )}

                <div className="pt-1 text-center text-[8px] leading-tight">
                  <div className="break-words">
                    {(invoiceFooter || '').trim() || 'Thank you for shopping with us!'}
                  </div>
                  {cleanFeedLines > 0 && (
                    <div
                      style={{ height: `${Math.min(18, cleanFeedLines * 2.2)}mm` }}
                      className="mt-1 border-t border-dotted border-slate-300 flex items-end justify-center pb-0.5 text-[7px] font-mono text-slate-400"
                    >
                      +{cleanFeedLines} feed line{cleanFeedLines === 1 ? '' : 's'} before auto-cut
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Bottom Helper Caption */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-600 flex items-center justify-between gap-2">
        <span>
          {isA4
            ? `Showing A4 Full-Page Invoice preview with "${themePalette.label}" theme.`
            : hasUploadedLogo
            ? 'Showing your uploaded shop logo with active thermal filters.'
            : 'Showing sample dark emblem. Upload your logo in Shop Details.'}
        </span>
        <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
          {isA4 ? 'A4 Invoice' : '80mm Thermal'}
        </span>
      </div>
    </div>
  );
};
