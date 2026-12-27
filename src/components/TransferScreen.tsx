import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  MessageCircle,
  ReceiptText,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { PinPadModal } from './PinPadModal';
import type { ReceiptPayload } from './ReceiptModal';
import { ACCOUNT_TYPE_LABELS } from '../data/catalog';
import { executeAtomicTransfer, lookupDirectory } from '../lib/api';
import { formatYER, generateIdempotencyKey, toWhatsAppUrl } from '../lib/crypto';
import type { Account, DirectoryEntry, SavedBeneficiary, Wallet } from '../types/app';

interface TransferScreenProps {
  account: Account;
  wallet: Wallet | null;
  onBack: () => void;
  onSuccess: () => void;
  onOpenReceipt?: (payload: ReceiptPayload) => void;
}

export function TransferScreen({ account, wallet, onBack, onSuccess, onOpenReceipt }: TransferScreenProps) {
  const storageKey = `mqb_beneficiaries_${account.id}`;
  const [savedList, setSavedList] = useState<SavedBeneficiary[]>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as SavedBeneficiary[]) : [];
    } catch {
      return [];
    }
  });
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

  const persistBeneficiary = (entry: DirectoryEntry) => {
    const next: SavedBeneficiary[] = [
      { code: entry.code, fullName: entry.activityName || entry.fullName, accountType: entry.accountType },
      ...savedList.filter((b) => b.code !== entry.code),
    ].slice(0, 8);
    setSavedList(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const removeBeneficiary = (code: string) => {
    const next = savedList.filter((b) => b.code !== code);
    setSavedList(next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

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
      persistBeneficiary(recipient);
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

        {onOpenReceipt && (
          <button
            type="button"
            onClick={() =>
              onOpenReceipt({
                title: 'إيصال تحويل مالي',
                ref: receipt.txRef,
                amount: receipt.amount,
                currency: 'YER',
                statusLabel: 'تحويل مكتمل بنجاح',
                statusTone: 'success',
                rows: [
                  { label: 'المرسل', value: `${account.fullName} (${account.code})` },
                  { label: 'المستلم', value: recipient.fullName },
                  { label: 'كود المستلم', value: recipient.code, ltr: true },
                  { label: 'العمولة', value: '0.00 YER', ltr: true },
                  { label: 'رصيدك بعد العملية', value: `${formatYER(receipt.balanceAfter)} YER`, ltr: true },
                ],
              })
            }
            className="btn-gold w-full flex items-center justify-center gap-2"
          >
            <ReceiptText className="w-5 h-5" />
            <span>عرض وتحميل الإيصال (PNG)</span>
          </button>
        )}

        <a
          href={toWhatsAppUrl('', receiptText)}
          target="_blank"
          rel="noreferrer"
          className="btn-outline-gold w-full flex items-center justify-center gap-2"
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
          {savedList.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs text-[#ffd97d] font-bold">
                <Bookmark className="w-3.5 h-3.5" />
                <span>المستفيدون المحفوظون</span>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {savedList.map((b) => (
                  <div
                    key={b.code}
                    className="flex items-center gap-1.5 bg-[#071222] border border-[#ffd97d]/25 rounded-xl px-2.5 py-1.5 shrink-0"
                  >
                    <button
                      type="button"
                      onClick={() => setTargetInput(b.code)}
                      className="text-right"
                    >
                      <p className="text-[11px] font-bold text-white leading-tight">{b.fullName.slice(0, 14)}</p>
                      <p className="ltr-num text-[10px] text-[#ffd97d]">{b.code}</p>
                    </button>
                    <button
                      type="button"
                      aria-label="حذف"
                      onClick={() => removeBeneficiary(b.code)}
                      className="text-[#9AA8BC] hover:text-[#ef4444]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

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
              <div className="rounded-xl border border-[#22c55e]/40 bg-[#22c55e]/10 p-3 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserCheck className="w-5 h-5 text-[#22c55e] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-white truncate">{recipient.fullName}</p>
                    <p className="text-[11px] text-[#9AA8BC]">
                      <span className="ltr-num text-[#22c55e]">{recipient.code}</span> · {ACCOUNT_TYPE_LABELS[recipient.accountType]}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => persistBeneficiary(recipient)}
                  aria-label="حفظ المستفيد"
                  className="text-[#ffd97d] hover:text-white shrink-0"
                >
                  <Bookmark className="w-4 h-4" />
                </button>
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
