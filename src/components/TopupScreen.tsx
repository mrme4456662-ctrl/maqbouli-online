import { useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Copy, FileUp } from 'lucide-react';
import { TOPUP_BANK_ACCOUNTS } from '../data/catalog';
import { submitTopupRequest } from '../lib/api';
import { compressImageToDataUrl, formatYER } from '../lib/crypto';
import type { Account, BankName } from '../types/app';

interface TopupScreenProps {
  account: Account;
  onBack: () => void;
}

export function TopupScreen({ account, onBack }: TopupScreenProps) {
  const [selectedBank, setSelectedBank] = useState<BankName>(TOPUP_BANK_ACCOUNTS[0].name);
  const [copiedBank, setCopiedBank] = useState<string>('');
  const [amountStr, setAmountStr] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [receiptData, setReceiptData] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneRef, setDoneRef] = useState('');

  const handleCopy = async (bankName: string, number: string) => {
    try {
      await navigator.clipboard.writeText(number);
      setCopiedBank(bankName);
      window.setTimeout(() => setCopiedBank(''), 1800);
    } catch {
      setCopiedBank('');
    }
  };

  const handleReceipt = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageToDataUrl(file, 900, 0.62);
      setReceiptData(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر قراءة صورة الإشعار.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const amount = Number(amountStr);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('أدخل المبلغ الذي قمت بتحويله بشكل صحيح.');
      return;
    }
    setBusy(true);
    try {
      const ref = await submitTopupRequest({
        account,
        bankName: selectedBank,
        amount,
        referenceNo,
        receiptData,
      });
      setDoneRef(ref);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال طلب التغذية.');
    } finally {
      setBusy(false);
    }
  };

  if (doneRef) {
    return (
      <div className="p-4 pb-24 space-y-4">
        <div className="card-surface p-6 text-center space-y-3 border-[#22c55e]/45">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#22c55e]/15 text-[#22c55e] flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h2 className="text-[20px] font-bold text-white">تم إرسال طلب التغذية</h2>
          <p className="ltr-num text-[14px] text-[#ffd97d]">{doneRef}</p>
          <p className="text-[13px] text-[#9AA8BC] leading-relaxed">
            طلب تغذية بمبلغ <span className="ltr-num text-white font-bold">{formatYER(Number(amountStr))} YER</span> عبر {selectedBank}.
            سيتم مراجعة طلبك وإضافة الرصيد خلال دقائق.
          </p>
        </div>
        <button type="button" onClick={onBack} className="btn-gold w-full">
          العودة للرئيسية
        </button>
      </div>
    );
  }

  return (
    <div className="p-4 pb-24 space-y-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="رجوع"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#ffd97d]"
        >
          <ArrowRight className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-[19px] font-bold text-[#e6c36e]">تغذية الرصيد</h1>
          <p className="text-xs text-[#9AA8BC]">حوّل إلى أحد حسابات المقبولي ثم أرسل الإشعار</p>
        </div>
      </div>

      {/* Bank Accounts */}
      <div className="space-y-2.5">
        {TOPUP_BANK_ACCOUNTS.map((bank) => {
          const active = selectedBank === bank.name;
          return (
            <div
              key={bank.name}
              onClick={() => setSelectedBank(bank.name)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setSelectedBank(bank.name);
              }}
              className={`card-surface p-3.5 transition-colors cursor-pointer ${
                active ? 'border-[#ffd97d]' : 'border-white/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-[#ffd97d]">{bank.name}</p>
                  <p className="text-[12px] text-[#9AA8BC] truncate">{bank.accountHolder}</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCopy(bank.name, bank.accountNumber);
                  }}
                  className="px-3 h-9 rounded-xl bg-[#112642] border border-[#ffd97d]/30 text-xs font-bold text-[#ffd97d] flex items-center gap-1.5 shrink-0"
                >
                  {copiedBank === bank.name ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#22c55e]" />
                      <span className="text-[#22c55e]">تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ</span>
                    </>
                  )}
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="ltr-num text-[15px] font-bold text-white">{bank.accountNumber}</span>
                <span className="text-[11px] text-[#9AA8BC]">{bank.hint}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Submission form */}
      <form onSubmit={handleSubmit} className="card-surface p-4 space-y-3.5">
        <div className="space-y-1">
          <label className="text-xs text-[#9AA8BC] block">المبلغ الذي حولته (ريال يمني)</label>
          <input
            type="number"
            inputMode="decimal"
            dir="ltr"
            required
            min="1"
            step="any"
            value={amountStr}
            onChange={(e) => setAmountStr(e.target.value)}
            placeholder="0.00"
            className="input-navy ltr-num w-full px-4 text-lg font-bold text-[#ffd97d]"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs text-[#9AA8BC] block">رقم الإشعار / الحوالة (اختياري)</label>
          <input
            type="text"
            dir="ltr"
            value={referenceNo}
            onChange={(e) => setReferenceNo(e.target.value)}
            placeholder="رقم العملية في البنك"
            className="input-navy ltr-num w-full px-4 text-sm"
          />
        </div>

        <label className="cursor-pointer block border border-dashed border-[#ffd97d]/35 rounded-xl p-4 text-center hover:bg-[#e6c36e]/5">
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleReceipt(e.target.files?.[0])}
          />
          {receiptData ? (
            <div className="space-y-2">
              <img src={receiptData} alt="صورة الإشعار" className="w-full h-36 object-cover rounded-xl" />
              <p className="text-xs text-[#22c55e] font-bold">تم إرفاق صورة الإشعار — اضغط للتغيير</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5 text-[#9AA8BC]">
              <FileUp className="w-6 h-6 text-[#ffd97d]" />
              <span className="text-sm font-medium text-white">رفع صورة الإشعار</span>
              <span className="text-[11px]">JPG أو PNG (يتم ضغطها تلقائياً)</span>
            </div>
          )}
        </label>

        {error && (
          <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
            {error}
          </p>
        )}

        <button type="submit" disabled={busy} className="btn-gold w-full">
          {busy ? 'جاري إرسال الطلب...' : 'إرسال طلب تغذية'}
        </button>

        <p className="text-center text-xs text-[#f59e0b]">
          سيتم مراجعة طلبك خلال دقائق
        </p>
      </form>
    </div>
  );
}
