import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { pwaService } from './services/pwaService';

if (typeof window !== 'undefined') {
  try {
    (window as any).__qbClearBootTimer?.();
  } catch {}
  pwaService.init();
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
