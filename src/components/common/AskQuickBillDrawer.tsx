import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Download,
  FileText,
  Printer,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { ModuleId, Sale } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { getBahrainNowDate } from '../../utils/dateUtils';
import { triggerBlobDownload } from '../../utils/invoicePdfGenerator';
import {
  AskQuickBillAction,
  AskQuickBillHistoryMessage,
  ReadyPdfAttachment,
  generateScopedPdfForAction,
  resolveAskQuickBillShopContext,
  sendAskQuickBillMessage,
} from '../../services/askQuickBillClient';

interface AskQuickBillDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (module: ModuleId, tabOrId?: string) => void;
  onOpenNewSale?: () => void;
  onOpenQuickSale?: () => void;
  onOpenNewPurchase?: () => void;
  onOpenInvoiceModal?: (sale: Sale) => void;
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  readyPdfs?: ReadyPdfAttachment[];
  navigations?: Array<Extract<AskQuickBillAction, { type: 'navigate' }>>;
  isError?: boolean;
}

function renderInlineSegments(line: string, keyPrefix: string): React.ReactNode[] {
  const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, idx) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-slate-900">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${idx}`}>{tok}</React.Fragment>;
  });
}

function FormattedAssistantText({ text }: { text: string }) {
  const lines = String(text || '').split(/\r?\n/);
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-slate-700">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) {
          return <div key={`sp-${idx}`} className="h-1" />;
        }
        const bulletMatch = trimmed.match(/^(?:[-•*]|\d+\.)\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={`li-${idx}`} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1 h-1 rounded-full bg-slate-400 shrink-0" />
              <div className="flex-1 min-w-0">
                {renderInlineSegments(bulletMatch[1], `li-${idx}`)}
              </div>
            </div>
          );
        }
        return (
          <p key={`p-${idx}`} className="break-words">
            {renderInlineSegments(trimmed, `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

const QUICK_STARTERS = [
  {
    label: "Today's Summary & Credits",
    prompt: 'Ajker sale, credit note deduction, expense ar net hisab koto?',
  },
  {
    label: 'Customer Dues & Follow-up',
    prompt: 'Kon kon customer er kache baki (due) ache? Total baki koto?',
  },
  {
    label: 'Stock, IMEI & Consignment',
    prompt: 'Shop er low stock item, IMEI ar consignment stock er obostha dekhao.',
  },
  {
    label: 'Suppliers, Reports & Settings',
    prompt: 'Shop er VAT/CR settings, supplier payable ar top selling item dekhao.',
  },
  {
    label: "Today's Invoice PDF",
    prompt: 'Ajker sob invoice er Detailed PDF ready kore daw.',
  },
];

export const AskQuickBillDrawer: React.FC<AskQuickBillDrawerProps> = ({
  isOpen,
  onClose,
  onNavigate,
  onOpenNewSale,
  onOpenQuickSale,
  onOpenNewPurchase,
  onOpenInvoiceModal,
}) => {
  const { state, storage, activeUser } = useStorage();
  const today = useMemo(() => getBahrainNowDate(), []);

  const shopContext = useMemo(
    () => resolveAskQuickBillShopContext(state, storage, activeUser),
    [state, storage, activeUser]
  );

  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  const [showDatePdfBar, setShowDatePdfBar] = useState(false);
  const [pdfStartDate, setPdfStartDate] = useState(today);
  const [pdfEndDate, setPdfEndDate] = useState(today);
  const [pdfReportType, setPdfReportType] = useState<'detailed' | 'vat'>('detailed');
  const [isGeneratingDirectPdf, setIsGeneratingDirectPdf] = useState(false);

  const listEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 120);
    }
  }, [isOpen]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleResetChat = () => {
    setMessages([]);
    setInput('');
    inputRef.current?.focus();
  };

  const handleNavigationAction = (
    target: Extract<AskQuickBillAction, { type: 'navigate' }>['target']
  ) => {
    if (target === 'new_sale') {
      onClose();
      if (onOpenNewSale) onOpenNewSale();
      else onNavigate('pos');
      return;
    }
    if (target === 'quick_sale') {
      onClose();
      if (onOpenQuickSale) onOpenQuickSale();
      else onNavigate('pos');
      return;
    }
    if (target === 'new_purchase') {
      onClose();
      if (onOpenNewPurchase) onOpenNewPurchase();
      else onNavigate('purchases');
      return;
    }
    onClose();
    onNavigate(target as ModuleId);
  };

  const handleSend = async (overridePrompt?: string) => {
    const query = (overridePrompt ?? input).trim();
    if (!query || isSending) return;

    const userMsg: ChatEntry = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: query,
    };

    const historyForApi: AskQuickBillHistoryMessage[] = messages
      .filter((m) => !m.isError)
      .slice(-8)
      .map((m) => ({
        role: m.role,
        text: m.text,
      }));

    setMessages((prev) => [...prev, userMsg]);
    if (!overridePrompt) setInput('');
    setIsSending(true);

    try {
      const liveState = storage.getState ? storage.getState() : state;
      const result = await sendAskQuickBillMessage({
        message: query,
        history: historyForApi,
        state: liveState,
        storage,
        activeUser,
      });

      const assistantMsg: ChatEntry = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: result.response.answerText,
        readyPdfs: result.readyPdfs,
        navigations: result.navigations,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: err?.message || 'Unable to process your request right now.',
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleQuickDatePdfGenerate = async () => {
    if (isGeneratingDirectPdf) return;
    const sDate = pdfStartDate || today;
    const eDate = pdfEndDate || sDate;
    const [startDate, endDate] = sDate <= eDate ? [sDate, eDate] : [eDate, sDate];

    setIsGeneratingDirectPdf(true);
    try {
      const attachment = await generateScopedPdfForAction({
        action: {
          type: 'prepare_invoices_pdf',
          startDate,
          endDate,
          reportType: pdfReportType,
          invoiceCount: 0,
          creditNotesCount: 0,
          creditNotesAmount: 0,
          netTotal: 0,
        },
        state,
        storage,
        activeUser,
      });

      if (!attachment || (attachment.invoiceCount === 0 && attachment.creditNotesCount === 0)) {
        setMessages((prev) => [
          ...prev,
          {
            id: `pdf-empty-${Date.now()}`,
            role: 'assistant',
            text: `No active invoices or credit notes found in **${shopContext.shopName}** for **${startDate === endDate ? startDate : `${startDate} to ${endDate}`}**.`,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `pdf-ready-${Date.now()}`,
            role: 'assistant',
            text: `Prepared **${pdfReportType === 'vat' ? 'Sales VAT PDF' : 'Detailed Invoices PDF'}** for **${attachment.periodLabel}** (${attachment.invoiceCount} invoice(s)${
              attachment.creditNotesAmount > 0
                ? `, less ${attachment.creditNotesCount} credit note(s): -${attachment.creditNotesAmount.toFixed(3)} ${attachment.currency}`
                : ''
            }).`,
            readyPdfs: [attachment],
          },
        ]);
      }
      setShowDatePdfBar(false);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `pdf-err-${Date.now()}`,
          role: 'assistant',
          text: err?.message || 'Failed to generate PDF for the selected date.',
          isError: true,
        },
      ]);
    } finally {
      setIsGeneratingDirectPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        className="relative z-10 w-full max-w-[460px] h-full bg-white border-l border-slate-200 shadow-2xl flex flex-col"
        role="dialog"
        aria-label="Ask Quick Bill Assistant"
      >
        {/* Top Bar */}
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold leading-tight text-white truncate">
                Ask Quick Bill
              </h2>
              <p className="text-[11px] text-slate-300 truncate">{shopContext.shopName}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowDatePdfBar((prev) => !prev)}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showDatePdfBar
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
              }`}
              title="Select dates to prepare an Invoice PDF"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Date PDF</span>
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleResetChat}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title="Start new conversation"
                aria-label="Reset conversation"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title="Close Ask Quick Bill"
              aria-label="Close Ask Quick Bill"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Collapsible Date Invoice PDF Quick Picker */}
        {showDatePdfBar && (
          <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Prepare Invoice PDF by Date
              </span>
              <span className="text-[11px] text-slate-500">
                Credit notes deducted automatically
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[11px] text-slate-500 mb-1">From Date</span>
                <input
                  type="date"
                  value={pdfStartDate}
                  onChange={(e) => setPdfStartDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </label>
              <label className="block">
                <span className="block text-[11px] text-slate-500 mb-1">To Date</span>
                <input
                  type="date"
                  value={pdfEndDate}
                  onChange={(e) => setPdfEndDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPdfReportType('detailed')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                    pdfReportType === 'detailed'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Detailed PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPdfReportType('vat')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                    pdfReportType === 'vat'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Sales VAT PDF
                </button>
              </div>

              <button
                type="button"
                disabled={isGeneratingDirectPdf}
                onClick={handleQuickDatePdfGenerate}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{isGeneratingDirectPdf ? 'Preparing...' : 'Ready PDF'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-slate-50/60">
          {messages.length === 0 ? (
            <div className="py-4 space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Welcome to Ask Quick Bill
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  I&apos;m your friendly shop assistant for <strong>{shopContext.shopName}</strong>.
                  Ask me anything about your customers, dues, stock &amp; IMEI, consignment items,
                  suppliers, repairs, shop settings, reports, warranties, or prepare date-wise
                  invoice PDFs.
                </p>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
                  Quick Prompts
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {QUICK_STARTERS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => void handleSend(item.prompt)}
                      className="w-full text-left px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800 group-hover:text-indigo-700">
                          {item.label}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 shrink-0" />
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {item.prompt}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-slate-900 text-white px-3.5 py-2.5 text-[13px] leading-relaxed shadow-2xs">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex justify-start">
                  <div
                    className={`w-full max-w-[95%] rounded-2xl rounded-tl-sm px-3.5 py-3 border shadow-2xs space-y-2.5 ${
                      msg.isError
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-white border-slate-200 text-slate-800'
                    }`}
                  >
                    {msg.isError ? (
                      <div className="flex items-start gap-2 text-xs text-rose-800">
                        <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>{msg.text}</span>
                      </div>
                    ) : (
                      <FormattedAssistantText text={msg.text} />
                    )}

                    {/* Ready PDF Download Cards */}
                    {msg.readyPdfs && msg.readyPdfs.length > 0 && (
                      <div className="space-y-2 pt-1">
                        {msg.readyPdfs.map((pdf) => (
                          <div
                            key={pdf.id}
                            className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 truncate">
                                  <FileText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                  <span className="truncate">{pdf.fileName}</span>
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Period: {pdf.periodLabel} • {pdf.invoiceCount} invoice(s)
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-xs font-semibold font-mono tabular-nums text-slate-900">
                                  {pdf.netTotal.toFixed(3)} {pdf.currency}
                                </div>
                                {pdf.creditNotesAmount > 0 && (
                                  <div className="text-[10px] font-mono tabular-nums text-rose-600">
                                    -{pdf.creditNotesAmount.toFixed(3)} Cr
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => triggerBlobDownload(pdf.blob, pdf.fileName)}
                                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Download PDF</span>
                              </button>
                              {pdf.sale && onOpenInvoiceModal && (
                                <button
                                  type="button"
                                  onClick={() => onOpenInvoiceModal(pdf.sale!)}
                                  className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-medium transition-colors cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>Print View</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Navigation Action Buttons */}
                    {msg.navigations && msg.navigations.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {msg.navigations.map((nav, idx) => (
                          <button
                            key={`${nav.target}-${idx}`}
                            type="button"
                            onClick={() => handleNavigationAction(nav.target)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer"
                          >
                            <span>{nav.label}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {isSending && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-tl-sm bg-white border border-slate-200 px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-500">
                <span className="w-3.5 h-3.5 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
                <span>Checking {shopContext.shopName} records...</span>
              </div>
            </div>
          )}
          <div ref={listEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="border-t border-slate-200 bg-white p-3 shrink-0"
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="Ask about customers, dues, items, warranty, or invoice PDF..."
              className="flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Ask</span>
            </button>
          </div>
          <div className="mt-1.5 text-[10px] text-slate-400 px-0.5">
            Scoped strictly to {shopContext.shopName} • Enter to send, Shift+Enter for new line
          </div>
        </form>
      </aside>
    </div>
  );
};
