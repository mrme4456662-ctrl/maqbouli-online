import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

let appMounted = false;

function showBootError(message: string) {
  if (appMounted) return;
  const rootEl = document.getElementById('root');
  if (!rootEl) return;
  const safeMsg = String(message || 'حدث خطأ غير متوقع أثناء التشغيل').slice(0, 300);
  rootEl.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText =
    'min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:linear-gradient(180deg,#071222 0%,#0b1b30 100%);color:#fff;padding:24px;text-align:center;font-family:Tajawal,system-ui,sans-serif;direction:rtl;';

  const title = document.createElement('div');
  title.textContent = 'تعذر تشغيل المقبولي أونلاين';
  title.style.cssText = 'font-size:19px;font-weight:800;color:#ffd97d;';

  const desc = document.createElement('div');
  desc.textContent = safeMsg;
  desc.style.cssText =
    'font-size:12px;color:#9AA8BC;background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.35);border-radius:12px;padding:10px 14px;max-width:340px;word-break:break-word;direction:ltr;';

  const btn = document.createElement('button');
  btn.textContent = 'إعادة المحاولة';
  btn.style.cssText =
    'height:48px;padding:0 28px;border:none;border-radius:14px;background:#ffd97d;color:#071222;font-weight:700;font-size:15px;cursor:pointer;';
  btn.onclick = () => window.location.reload();

  wrap.appendChild(title);
  wrap.appendChild(desc);
  wrap.appendChild(btn);
  rootEl.appendChild(wrap);
}

window.addEventListener('error', (event) => {
  showBootError(event.message || 'Runtime error');
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason instanceof Error ? event.reason.message : String(event.reason || '');
  showBootError(reason);
});

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Missing #root element');
  }
  createRoot(rootEl).render(<App />);
  appMounted = true;
} catch (err) {
  showBootError(err instanceof Error ? err.message : String(err));
}
