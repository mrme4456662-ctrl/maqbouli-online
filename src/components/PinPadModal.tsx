import { useState } from 'react';
import { Lock, X } from 'lucide-react';

interface PinPadModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  confirmLabel?: string;
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: (pin: string) => void;
}

export function PinPadModal({
  open,
  title = 'أدخل رمز PIN المحفظة',
  subtitle = 'أدخل رمز المحفظة المكون من 4 أو 6 أرقام لتأكيد العملية',
  confirmLabel = 'تأكيد العملية',
  busy = false,
  error,
  onClose,
  onConfirm,
}: PinPadModalProps) {
  const [pin, setPin] = useState('');

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}(\d{2})?$/.test(pin.trim())) return;
    onConfirm(pin.trim());
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-[440px] phone-canvas-bg border border-[#ffd97d]/25 rounded-t-[24px] sm:rounded-[20px] p-5 space-y-4 animate-sheet-up">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#e6c36e]/15 text-[#ffd97d] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-[16px] font-bold text-white">{title}</h3>
              <p className="text-xs text-[#9AA8BC]">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPin('');
              onClose();
            }}
            aria-label="إغلاق"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#9AA8BC]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <input
            type="password"
            inputMode="numeric"
            autoFocus
            maxLength={6}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="••••"
            className="input-navy ltr-num w-full text-center text-2xl tracking-[0.55em] px-4"
          />

          {error && (
            <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
              {error}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setPin('');
                onClose();
              }}
              className="btn-outline-gold w-full"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy || !/^\d{4}(\d{2})?$/.test(pin.trim())}
              className="btn-gold w-full"
            >
              {busy ? 'جاري التحقق...' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
