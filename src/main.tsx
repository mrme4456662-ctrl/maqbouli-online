import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __MQB_BOOTED__?: boolean;
    __MQB_SHOW_ERROR__?: (msg: string) => void;
  }
}

function reportBootError(message: string) {
  if (typeof window.__MQB_SHOW_ERROR__ === 'function') {
    window.__MQB_SHOW_ERROR__(message);
  }
}

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Missing #root element');
  }
  createRoot(rootEl).render(<App />);
} catch (err) {
  reportBootError(err instanceof Error ? err.message : String(err));
}
