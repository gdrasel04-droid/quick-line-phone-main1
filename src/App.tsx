import React, { Component, Suspense, lazy, useState, useEffect } from 'react';
import { parsePublicInvoiceParamsFromLocation } from './utils/publicInvoiceLinks';

const PublicInvoiceView = lazy(() =>
  import('./components/public/PublicInvoiceView').then((m) => ({
    default: m.PublicInvoiceView,
  }))
);
const AuthenticatedApp = lazy(() => import('./AuthenticatedApp'));

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  AppErrorBoundaryState
> {
  declare props: { children: React.ReactNode };
  declare state: AppErrorBoundaryState;

  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const msg =
      error instanceof Error ? error.message : String(error || 'Unexpected render error');
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown) {
    console.error('[QuickBill] Application boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-800 border border-slate-700 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="text-base font-bold text-white">QUICK BILL — Display Recovery</div>
            <p className="text-xs text-slate-300 leading-relaxed">
              The interface encountered an unexpected error while rendering. Your local data and saved records remain safe.
            </p>
            {this.state.errorMessage && (
              <div className="text-[11px] font-mono text-amber-300 bg-slate-900/80 border border-slate-700 rounded-lg p-2.5 break-words">
                {this.state.errorMessage}
              </div>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [publicInvoiceRoute, setPublicInvoiceRoute] = useState(() =>
    parsePublicInvoiceParamsFromLocation()
  );

  useEffect(() => {
    const syncRoute = () => {
      setPublicInvoiceRoute(parsePublicInvoiceParamsFromLocation());
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  if (publicInvoiceRoute?.publicInvoiceId) {
    return (
      <AppErrorBoundary>
        <Suspense
          fallback={
            <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
              <div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin mb-3" />
              <div className="text-slate-300 text-xs">Loading receipt...</div>
            </div>
          }
        >
          <PublicInvoiceView
            publicInvoiceId={publicInvoiceRoute.publicInvoiceId}
            accessToken={publicInvoiceRoute.accessToken}
          />
        </Suspense>
      </AppErrorBoundary>
    );
  }

  return (
    <AppErrorBoundary>
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
            <img
              src="/quick-bill-logo.png"
              alt="QUICK BILL"
              className="w-16 h-16 rounded-2xl object-contain mb-4 shadow-xl shadow-blue-500/20"
            />
            <div className="w-8 h-8 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin mb-3" />
            <div className="text-white text-sm font-semibold tracking-wide">QUICK BILL</div>
            <div className="text-slate-400 text-xs mt-1">Loading application...</div>
          </div>
        }
      >
        <AuthenticatedApp />
      </Suspense>
    </AppErrorBoundary>
  );
}
