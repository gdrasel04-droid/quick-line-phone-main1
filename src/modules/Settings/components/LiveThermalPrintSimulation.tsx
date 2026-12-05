import React, { useEffect, useMemo, useState } from 'react';
import { Printer, Phone } from 'lucide-react';
import {
  getThermalLogoDimensions,
  getQrCodeDimensions,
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
      {/* Top-left finder */}
      <path
        fill="#000000"
        d="M1,1 h7 v7 h-7 z M2,2 v5 h5 v-5 z M3,3 h3 v3 h-3 z"
      />
      {/* Top-right finder */}
      <path
        fill="#000000"
        d="M21,1 h7 v7 h-7 z M22,2 v5 h5 v-5 z M23,3 h3 v3 h-3 z"
      />
      {/* Bottom-left finder */}
      <path
        fill="#000000"
        d="M1,21 h7 v7 h-7 z M2,22 v5 h5 v-5 z M3,23 h3 v3 h-3 z"
      />
      {/* Timing & data modules */}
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
  currencySymbol = 'BD',
  taxRate = 10,
}) => {
  const [previewRoll, setPreviewRoll] = useState<'80mm' | '58mm'>(
    thermalWidth === '58mm' ? '58mm' : '80mm'
  );

  useEffect(() => {
    if (thermalWidth === '58mm') {
      setPreviewRoll('58mm');
    } else if (thermalWidth === '80mm') {
      setPreviewRoll('80mm');
    }
  }, [thermalWidth]);

  const is58 = previewRoll === '58mm';
  const rollWidthMm = is58 ? 58 : 80;
  const safeContentMm = is58 ? 46 : 67;
  const printableRollMm = is58 ? 43 : 63;

  const logoDims = useMemo(
    () =>
      getThermalLogoDimensions(
        thermalLogoSize,
        is58,
        thermalLogoCustomWidthMm,
        thermalLogoCustomHeightMm
      ),
    [thermalLogoSize, is58, thermalLogoCustomWidthMm, thermalLogoCustomHeightMm]
  );

  const qrDims = useMemo(
    () => getQrCodeDimensions(qrCodeSize, is58, thermalQrCustomSizeMm),
    [qrCodeSize, is58, thermalQrCustomSizeMm]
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
  // Mirror PrintInvoiceModal right-edge clamp so user sees exact side-by-side logo & QR fit
  const effectiveLogoMaxWidthMm = Math.max(
    12,
    Math.min(logoDims.printMaxWidthMm, printableRollMm - qrDims.printSizeMm - 3)
  );
  const logoWasClamped = effectiveLogoMaxWidthMm < logoDims.printMaxWidthMm;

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
              {rollWidthMm}mm roll · {safeContentMm}mm printable area · 203 DPI preview
            </p>
          </div>
        </div>

        {/* Interactive Roll Width Selector */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/75 rounded-lg shrink-0">
          {(['80mm', '58mm'] as const).map((w) => {
            const active = previewRoll === w;
            return (
              <button
                key={w}
                type="button"
                onClick={() => setPreviewRoll(w)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {w}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Calibrated Metrics Readout (Tabular Numerals) */}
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

      {logoWasClamped && (
        <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-[10px] text-amber-800 font-medium">
          Logo width auto-clamped to {effectiveLogoMaxWidthMm}mm so it fits beside the {qrDims.printSizeMm}mm QR code without right-edge clipping.
        </div>
      )}

      {/* Dark Thermal Paper Stage */}
      <div className="bg-slate-900 p-4 sm:p-5 flex flex-col items-center justify-start overflow-x-auto">
        <div className="text-[10px] font-mono tabular-nums text-slate-400 mb-2 flex items-center gap-2">
          <span>{rollWidthMm}mm Paper Roll</span>
          <span aria-hidden="true">·</span>
          <span>Safe Width {safeContentMm}mm</span>
        </div>

        {/* Simulated White Thermal Receipt Paper */}
        <div
          style={{
            width: `${rollWidthMm}mm`,
            minWidth: `${rollWidthMm}mm`,
            maxWidth: `${rollWidthMm}mm`,
            paddingLeft: is58 ? '6mm' : '6.5mm',
            paddingRight: is58 ? '6mm' : '6.5mm',
            paddingTop: '3mm',
            paddingBottom: '3mm',
          }}
          className="bg-white shadow-xl border-x border-slate-700 box-border text-black font-sans leading-[1.15] select-none"
        >
          {/* Top serrated paper edge cue */}
          <div className="border-b border-dashed border-slate-300 pb-1.5 mb-2 text-center text-[8px] font-mono text-slate-400 uppercase tracking-widest">
            Thermal Feed Top
          </div>

          {/* Receipt Inner Printable Safe Box */}
          <div style={normalTextStyle} className="w-full overflow-hidden">
            {/* Header Logo + Scan To Pay QR Row (mirrors PrintInvoiceModal) */}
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

            {/* Store Identity Block */}
            <div className="text-center pb-1 border-b border-dashed border-black">
              <div
                style={boldTextStyle}
                className={`${is58 ? 'text-[11px]' : 'text-[12.5px]'} uppercase leading-[1.1] break-words`}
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

            {/* Meta Grid */}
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

            {/* Sample Line Items */}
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

            {/* Totals Block */}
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

            {/* VAT Verification QR */}
            {vatEnabled && vatQrEnabled && (
              <div className="py-1.5 flex flex-col items-center border-b border-dashed border-black">
                <div
                  style={{
                    width: is58 ? '22mm' : '26mm',
                    height: is58 ? '22mm' : '26mm',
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

            {/* Footer & Extra Cut Lines */}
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
      </div>

      {/* Bottom Helper Caption */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-600 flex items-center justify-between gap-2">
        <span>
          {hasUploadedLogo
            ? 'Showing your uploaded shop logo with active thermal filters.'
            : 'Showing sample dark emblem. Upload your logo in Shop Details.'}
        </span>
        <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
          Thermal Only
        </span>
      </div>
    </div>
  );
};
