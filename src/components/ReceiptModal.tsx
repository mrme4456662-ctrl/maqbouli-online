import { useState } from 'react';
import { CheckCircle2, Download, MessageCircle, Printer, Share2, X } from 'lucide-react';
import { formatDateTimeAr, formatYER, toWhatsAppUrl } from '../lib/crypto';

export interface ReceiptPayload {
  title: string;
  ref: string;
  amount: number;
  currency?: string;
  statusLabel?: string;
  statusTone?: 'success' | 'warning' | 'danger';
  date?: unknown;
  rows: { label: string; value: string; ltr?: boolean }[];
}

function drawReceiptCanvas(payload: ReceiptPayload): HTMLCanvasElement {
  const width = 760;
  const rowCount = payload.rows.length + 2;
  const height = 430 + rowCount * 54;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Background gradient (royal navy)
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#071222');
  bg.addColorStop(1, '#0b1b30');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Outer gold frame
  ctx.strokeStyle = '#ffd97d';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  // Header brand bar
  ctx.fillStyle = '#112642';
  ctx.fillRect(28, 28, width - 56, 118);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd97d';
  ctx.font = 'bold 34px Tajawal, Arial, sans-serif';
  ctx.fillText('المقبولي أونلاين', width / 2, 82);

  ctx.fillStyle = '#9AA8BC';
  ctx.font = '18px Tajawal, Arial, sans-serif';
  ctx.fillText('إيصال عملية مالية إلكترونية موثّق', width / 2, 118);

  // Title & Amount box
  ctx.fillStyle = '#e6c36e';
  ctx.font = 'bold 26px Tajawal, Arial, sans-serif';
  ctx.fillText(payload.title, width / 2, 198);

  ctx.fillStyle = 'rgba(255,217,125,0.12)';
  ctx.fillRect(68, 222, width - 136, 98);
  ctx.strokeStyle = 'rgba(255,217,125,0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(68, 222, width - 136, 98);

  ctx.fillStyle = '#ffd97d';
  ctx.font = 'bold 42px monospace';
  ctx.fillText(`${formatYER(payload.amount)} ${payload.currency || 'YER'}`, width / 2, 274);

  const badgeColor =
    payload.statusTone === 'danger'
      ? '#ef4444'
      : payload.statusTone === 'warning'
        ? '#f59e0b'
        : '#22c55e';
  ctx.fillStyle = badgeColor;
  ctx.font = 'bold 20px Tajawal, Arial, sans-serif';
  ctx.fillText(payload.statusLabel || 'عملية مكتملة بنجاح', width / 2, 306);

  // Detail rows
  let y = 372;
  const allRows = [
    { label: 'رقم المرجع', value: payload.ref, ltr: true },
    { label: 'التاريخ والوقت', value: payload.date ? formatDateTimeAr(payload.date) : new Date().toLocaleString('ar-YE'), ltr: false },
    ...payload.rows,
  ];

  allRows.forEach((row, idx) => {
    if (idx > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(68, y - 30);
      ctx.lineTo(width - 68, y - 30);
      ctx.stroke();
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9AA8BC';
    ctx.font = '20px Tajawal, Arial, sans-serif';
    ctx.fillText(row.label, width - 72, y);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = row.ltr ? 'bold 20px monospace' : 'bold 20px Tajawal, Arial, sans-serif';
    ctx.fillText(String(row.value || '—').slice(0, 42), 72, y);
    y += 54;
  });

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9AA8BC';
  ctx.font = '16px Tajawal, Arial, sans-serif';
  ctx.fillText('تم إصدار هذا الإيصال إلكترونياً عبر محفظة المقبولي أونلاين', width / 2, height - 54);
  return canvas;
}

export function ReceiptModal({
  payload,
  onClose,
}: {
  payload: ReceiptPayload | null;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  if (!payload) return null;

  const textSummary = [
    `إيصال - المقبولي أونلاين`,
    payload.title,
    `المرجع: ${payload.ref}`,
    `المبلغ: ${formatYER(payload.amount)} ${payload.currency || 'YER'}`,
    `الحالة: ${payload.statusLabel || 'مكتملة'}`,
    ...payload.rows.map((r) => `${r.label}: ${r.value}`),
  ].join('\n');

  const handleDownloadPng = () => {
    try {
      const canvas = drawReceiptCanvas(payload);
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `almaqbouli-${payload.ref.replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
      a.click();
      setMsg('تم تحميل صورة الإيصال بنجاح.');
    } catch {
      setMsg('تعذر إنشاء الصورة على هذا الجهاز.');
    }
  };

  const handleShare = async () => {
    setBusy(true);
    setMsg('');
    try {
      const canvas = drawReceiptCanvas(payload);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob && navigator.share) {
        const file = new File([blob], `receipt-${payload.ref}.png`, { type: 'image/png' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'إيصال المقبولي أونلاين',
            text: textSummary,
            files: [file],
          });
          setMsg('تمت مشاركة الإيصال.');
          return;
        }
        await navigator.share({ title: 'إيصال المقبولي أونلاين', text: textSummary });
        setMsg('تمت مشاركة الإيصال النصي.');
        return;
      }
      handleDownloadPng();
    } catch {
      setMsg('يمكنك استخدام زر التحميل أو الإرسال عبر واتساب بالأسفل.');
    } finally {
      setBusy(false);
    }
  };

  const badgeClass =
    payload.statusTone === 'danger'
      ? 'text-[#ef4444]'
      : payload.statusTone === 'warning'
        ? 'text-[#f59e0b]'
        : 'text-[#22c55e]';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-[440px] phone-canvas-bg border border-[#ffd97d]/40 rounded-t-[24px] sm:rounded-[20px] p-5 space-y-4 animate-sheet-up max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-[17px] font-bold text-[#e6c36e]">الإيصال الإلكتروني</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-xl bg-white/5 text-[#9AA8BC] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="card-surface p-4 border-[#ffd97d]/45 space-y-3 text-center">
          <CheckCircle2 className={`w-9 h-9 mx-auto ${badgeClass}`} />
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-white">{payload.title}</p>
            <p className="ltr-num text-xl font-bold text-[#ffd97d]">
              {formatYER(payload.amount)} {payload.currency || 'YER'}
            </p>
            <p className={`text-xs font-bold ${badgeClass}`}>{payload.statusLabel || 'عملية مكتملة'}</p>
          </div>
          <div className="border-t border-white/10 pt-3 space-y-2 text-xs text-right">
            <div className="flex justify-between gap-2">
              <span className="text-[#9AA8BC]">رقم المرجع</span>
              <span className="ltr-num text-[#ffd97d] font-bold">{payload.ref}</span>
            </div>
            {payload.rows.map((r, i) => (
              <div key={`${r.label}_${i}`} className="flex justify-between gap-2">
                <span className="text-[#9AA8BC]">{r.label}</span>
                <span className={`${r.ltr ? 'ltr-num' : ''} text-white font-medium text-left break-all`}>
                  {r.value || '—'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {msg && <p className="text-xs text-[#22c55e] text-center">{msg}</p>}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleShare()}
            className="btn-gold w-full flex items-center justify-center gap-1.5 text-sm"
          >
            <Share2 className="w-4 h-4" />
            <span>مشاركة صورة</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            className="btn-outline-gold w-full flex items-center justify-center gap-1.5 text-sm"
          >
            <Download className="w-4 h-4" />
            <span>حفظ PNG</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <a
            href={toWhatsAppUrl('', textSummary)}
            target="_blank"
            rel="noreferrer"
            className="h-11 rounded-xl border border-[#22c55e]/40 bg-[#22c55e]/12 text-[#22c55e] text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <MessageCircle className="w-4 h-4" />
            <span>إرسال واتساب</span>
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-11 rounded-xl border border-white/15 bg-white/5 text-white text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>طباعة</span>
          </button>
        </div>
      </div>
    </div>
  );
}
