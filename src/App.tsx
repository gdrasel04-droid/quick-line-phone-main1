import React, { Suspense, lazy, useState, useEffect } from 'react';
import { PublicInvoiceView } from './components/public/PublicInvoiceView';
import { parsePublicInvoiceParamsFromLocation } from './utils/publicInvoiceLinks';

const AuthenticatedApp = lazy(() => import('./AuthenticatedApp'));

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
      <PublicInvoiceView
        publicInvoiceId={publicInvoiceRoute.publicInvoiceId}
        accessToken={publicInvoiceRoute.accessToken}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
          <div className="w-10 h-10 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin mb-4" />
          <div className="text-white text-sm font-semibold tracking-wide">QUICK BILL</div>
          <div className="text-slate-400 text-xs mt-1">Loading application...</div>
        </div>
      }
    >
      <AuthenticatedApp />
    </Suspense>
  );
}
