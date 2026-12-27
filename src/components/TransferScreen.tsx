import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  MessageCircle,
  Search,
  UserCheck,
} from 'lucide-react';
import { PinPadModal } from './PinPadModal';
import { ACCOUNT_TYPE_LABELS } from '../data/catalog';
import { executeAtomicTransfer, lookupDirectory } from '../lib/api';
import { formatYER, generateIdempotencyKey, toWhatsAppUrl } from '../lib/crypto';
import type { Account, DirectoryEntry, Wallet } from '../types/app';

interface TransferScreenProps {
  account: Account;
  wallet: Wallet | null;
  onBack: () => void;
  onSuccess: () => void;
}

export function TransferScreen({ account, wallet, onBack, onSuccess }: TransferScreenProps) {
  const [targetInput, setTargetInput] = useState('');
  const [recipient, setRecipient] = useState<DirectoryEntry | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [note, setNote] = useState('');
  const [step, setStep] = useState<'form' | 'confirm' | 'receipt'>('form');
  const [pinOpen, setPinOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey('trf'));
  const [receipt, setReceipt] = useState<{ txRef: string; amount: number; balanceAfter: number } | null>(null);

  const amount = Number(amountStr);

  useEffect(() => {
    const trimmed = targetInput.trim();
    setRecipient(null);
    setLookupError('');
    if (trimmed.length < 9) return;
    const timer = window.setTimeout(async () => {
      setLookupBusy(true);
      try {
        const entry = await lookupDirectory(trimmed);
        if (!entry) {
          setLookupError('لم يتم العثور على حساب بهذا الرقم أو الكود.');
        } else if (entry.accountId === account.id) {
          setLookupError('لا يمكنك التحويل إلى حسابك الشخصي.');
        } else if (entry.isBlocked) {
          setLookupError('هذا الحساب محظور حالياً.');
        } else {
          setRecipient(entry);
        }
      } catch {
        setLookupError('تعذر البحث عن الحساب الآن.');
      } finally {
        setLookupBusy(false);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [targetInput, account.id]);

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!recipient) {
      setError('يرجى إدخال رقم حساب أو هاتف صحيح وانتظار ظهور اسم المستقبل.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('يرجى إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    if ((wallet?.balance || 0) < amount) {
      setError('رصيدك الحالي غير كافٍ لإتمام التحويل.');
      return;
    }
    setStep('confirm');
  };

  const handleConfirmWithPin = async (pin: string) => {
    if (!recipient) return;
    setBusy(true);
    setError('');
    try {
      const res = await executeAtomicTransfer({
        sender: account,
        recipient,
        amount,
        note,
        pin,
        idempotencyKey,
        txType: 'transfer',
      });
      setPinOpen(false);
      setReceipt({ txRef: res.txRef, amount, balanceAfter: res.balanceAfter });
      setStep('receipt');
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إتمام التحويل.');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'receipt' && receipt && recipient) {
    const receiptText = `إيصال تحويل مالي - المقبولي أونلاين\nرقم المرجع: ${receipt.txRef}\nالمرسل: ${account.fullName} (${account.code})\nالمستلم: ${recipient.fullName} (${recipient.code})\nالمبلغ: ${formatYER(receipt.amount)} ريال يمني\nالعمولة: 0.00 ريال\nالحالة: مكتمل بنجاح`;
    return (
      <div className="p-4 pb-24 space-y-5">
        <div className="card-surface p-6 text-center space-y-4 border-[#22c55e]/45">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#22c55e]/15 text-[#22c55e] flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div className="space-y-1">
            <h2 className="text-[20px] font-bold text-white">تم التحويل بنجاح</h2>
            <p className="ltr-num text-[13px] text-[#ffd97d]">{receipt.txRef}</p>
          </div>
          <div className="border-t border-white/10 pt-4 space-y-2.5 text-[14px]">
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">المستقبل</span>
              <span className="font-bold text-white">{recipient.fullName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">كود المستقبل</span>
              <span className="ltr-num text-[#ffd97d]">{recipient.code}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">المبلغ</span>
              <span className="ltr-num font-bold text-[#22c55e]">{formatYER(receipt.amount)} YER</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">العمولة</span>
              <span className="ltr-num text-white">0.00 YER</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">رصيدك بعد العملية</span>
              <span className="ltr-num text-white font-bold">{formatYER(receipt.balanceAfter)} YER</span>
            </div>
          </div>
        </div>

        <a
          href={toWhatsAppUrl('', receiptText)}
          target="_blank"
          rel="noreferrer"
          className="btn-gold w-full flex items-center justify-center gap-2"
        >
          <MessageCircle className="w-5 h-5" />
          <span>مشاركة الإيصال عبر واتساب</span>
        </a>

        <button
          type="button"
          onClick={() => {
            setIdempotencyKey(generateIdempotencyKey('trf'));
            setAmountStr('');
            setNote('');
            setTargetInput('');
            setRecipient(null);
            setReceipt(null);
            setStep('form');
          }}
          className="btn-outline-gold w-full"
        >
          تحويل جديد
        </button>

        <button type="button" onClick={onBack} className="w-full h-11 text-sm text-[#9AA8BC] hover:text-white">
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
          onClick={step === 'confirm' ? () => setStep('form') : onBack}
          aria-label="رجوع"
          className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#ffd97d]"
        >
          <ArrowRight className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-[19px] font-bold text-[#e6c36e]">تحويل لحساب</h1>
          <p className="text-xs text-[#9AA8BC]">
            الرصيد المتاح: <span className="ltr-num text-white font-bold">{formatYER(wallet?.balance || 0)} YER</span>
          </p>
        </div>
      </div>

      {step === 'form' ? (
        <form onSubmit={handleContinue} className="card-surface p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[13px] text-[#9AA8BC] block">رقم الحساب أو الهاتف (MQB-XXXXX / 77...)</label>
            <div className="relative">
              <input
                type="text"
                dir="ltr"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder="MQB-10002 أو 77XXXXXXX"
                className="input-navy ltr-num w-full px-4 pl-10 text-[15px]"
              />
              <Search className="w-4 h-4 text-[#9AA8BC] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {lookupBusy && <p className="text-xs text-[#ffd97d]">جاري البحث عن المستقبل...</p>}
            {lookupError && <p className="text-xs text-[#ef4444]">{lookupError}</p>}
            {recipient && (
              <div className="rounded-xl border border-[#22c55e]/40 bg-[#22c55e]/10 p-3 flex items-center gap-2.5">
                <UserCheck className="w-5 h-5 text-[#22c55e] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[14px] font-bold text-white truncate">{recipient.fullName}</p>
                  <p className="text-[11px] text-[#9AA8BC]">
                    <span className="ltr-num text-[#22c55e]">{recipient.code}</span> · {ACCOUNT_TYPE_LABELS[recipient.accountType]}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-[13px] text-[#9AA8BC] block">المبلغ (ريال يمني)</label>
            <input
              type="number"
              inputMode="decimal"
              dir="ltr"
              min="1"
              step="any"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="0.00"
              className="input-navy ltr-num w-full px-4 text-xl font-bold text-[#ffd97d]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[13px] text-[#9AA8BC] block">ملاحظة (اختياري)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="سبب التحويل..."
              className="input-navy w-full px-4 text-sm"
            />
          </div>

          {error && (
            <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
              {error}
            </p>
          )}

          <button type="submit" className="btn-gold w-full">
            متابعة
          </button>
        </form>
      ) : (
        <div className="card-surface p-5 space-y-4">
          <h2 className="text-[17px] font-bold text-[#ffd97d]">تأكيد التحويل</h2>
          <div className="space-y-3 text-[14px]">
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">اسم المستقبل</span>
              <span className="font-bold text-white">{recipient?.fullName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">كود المستقبل</span>
              <span className="ltr-num text-[#ffd97d]">{recipient?.code}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">المبلغ</span>
              <span className="ltr-num text-white font-bold">{formatYER(amount)} YER</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">العمولة</span>
              <span className="ltr-num text-[#22c55e] font-bold">0.00 YER</span>
            </div>
            <div className="border-t border-white/10 pt-3 flex justify-between">
              <span className="text-white font-bold">الإجمالي</span>
              <span className="ltr-num text-[#ffd97d] text-lg font-bold">{formatYER(amount)} YER</span>
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              setError('');
              setPinOpen(true);
            }}
            className="btn-gold w-full"
          >
            تأكيد التحويل بـ PIN
          </button>
          <button type="button" onClick={() => setStep('form')} className="btn-outline-gold w-full">
            تعديل البيانات
          </button>
        </div>
      )}

      <PinPadModal
        open={pinOpen}
        title="تأكيد التحويل"
        subtitle={`تحويل ${formatYER(amount || 0)} ريال إلى ${recipient?.fullName || ''}`}
        confirmLabel="تأكيد التحويل"
        busy={busy}
        error={error}
        onClose={() => setPinOpen(false)}
        onConfirm={handleConfirmWithPin}
      />
    </div>
  );
}
