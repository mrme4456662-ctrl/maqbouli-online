import { useMemo, useState } from 'react';
import { ArrowRight, ArrowLeftRight, Check, CheckCircle2, Copy, FileUp } from 'lucide-react';
import { DEFAULT_SAR_TO_YER_RATE, TOPUP_BANK_ACCOUNTS } from '../data/catalog';
import { submitTopupRequest } from '../lib/api';
import { compressImageToDataUrl, formatYER, toWesternDigits } from '../lib/crypto';
import type { Account, AppSettings, BankName, CurrencyCode } from '../types/app';

interface TopupScreenProps {
  account: Account;
  appSettings?: AppSettings;
  onBack: () => void;
}

export function TopupScreen({ account, appSettings, onBack }: TopupScreenProps) {
  const sarRate = Number(appSettings?.sarToYerRate || DEFAULT_SAR_TO_YER_RATE);
  const [currency, setCurrency] = useState<CurrencyCode>('YER');
  const [creditCurrency, setCreditCurrency] = useState<CurrencyCode>('YER');
  const [selectedBank, setSelectedBank] = useState<BankName>('الحساب اليمني');
  const [copiedBank, setCopiedBank] = useState<string>('');
  const [amountStr, setAmountStr] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [receiptData, setReceiptData] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [doneRef, setDoneRef] = useState('');
  const [doneYer, setDoneYer] = useState(0);

  const rawAmount = Number(amountStr);
  const convertedYer = useMemo(() => {
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) return 0;
    return currency === 'SAR' ? Math.round(rawAmount * sarRate * 100) / 100 : Math.round(rawAmount * 100) / 100;
  }, [rawAmount, currency, sarRate]);

  const sortedBanks = useMemo(() => {
    return [...TOPUP_BANK_ACCOUNTS].sort((a, b) => {
      const aMatch = a.currency === currency ? 0 : 1;
      const bMatch = b.currency === currency ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [currency]);

  const handleCurrencyChange = (next: CurrencyCode) => {
    setCurrency(next);
    setSelectedBank(next === 'SAR' ? 'الحساب السعودي' : 'الحساب اليمني');
    setCreditCurrency(next === 'SAR' ? 'SAR' : 'YER');
    setAmountStr('');
    setError('');
  };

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

  const selectedBankInfo = TOPUP_BANK_ACCOUNTS.find((b) => b.name === selectedBank);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanAmt = Number(toWesternDigits(amountStr));
    if (!Number.isFinite(cleanAmt) || cleanAmt <= 0) {
      setError('أدخل المبلغ الذي قمت بتحويله بشكل صحيح.');
      return;
    }
    const finalRef = toWesternDigits(referenceNo).trim();
    if (!finalRef) {
      setError('أدخل رقم الإشعار/الحوالة البنكية لمنع تكرار الإيداع وللمطابقة المحاسبية الدقيقة.');
      return;
    }
    const calcYer =
      currency === 'SAR'
        ? Math.round(cleanAmt * sarRate * 100) / 100
        : Math.round(cleanAmt * 100) / 100;
    const finalCreditAmount = currency === 'SAR' && creditCurrency === 'SAR' ? cleanAmt : calcYer;
    setBusy(true);
    try {
      const ref = await submitTopupRequest({
        account,
        bankName: selectedBank,
        bankAccountNumber: selectedBankInfo?.accountNumber || '',
        amount: finalCreditAmount,
        currency,
        creditCurrency: currency === 'SAR' ? creditCurrency : 'YER',
        originalAmount: currency === 'SAR' ? cleanAmt : undefined,
        exchangeRate: currency === 'SAR' ? sarRate : undefined,
        referenceNo: finalRef,
        receiptData,
      });
      setDoneYer(calcYer);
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
            {currency === 'SAR' ? (
              creditCurrency === 'SAR' ? (
                <>
                  تحويل <span className="ltr-num text-white font-bold">{formatYER(rawAmount)} SAR</span>{' '}
                  سيُضاف مباشرة إلى <span className="text-[#ffd97d] font-bold">محفظة الريال السعودي (SAR)</span> عبر {selectedBank}.
                </>
              ) : (
                <>
                  تحويل <span className="ltr-num text-white font-bold">{formatYER(rawAmount)} SAR</span>{' '}
                  (المعادل <span className="ltr-num text-[#ffd97d] font-bold">{formatYER(doneYer)} YER</span> بسعر{' '}
                  <span className="ltr-num text-white">{sarRate}</span>) عبر {selectedBank}.
                </>
              )
            ) : (
              <>
                طلب تغذية بمبلغ <span className="ltr-num text-white font-bold">{formatYER(doneYer)} YER</span> عبر {selectedBank}.
              </>
            )}
            <br />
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
          <p className="text-xs text-[#9AA8BC]">حوّل إلى الحساب اليمني أو السعودي ثم أرسل الإشعار</p>
        </div>
      </div>

      {/* Currency Switcher (YER / SAR) */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#071222]/90 border border-white/10">
        <button
          type="button"
          onClick={() => handleCurrencyChange('YER')}
          className={`h-11 rounded-xl text-xs font-bold transition-colors ${
            currency === 'YER' ? 'bg-[#e6c36e] text-[#071222]' : 'text-[#9AA8BC]'
          }`}
        >
          ريال يمني (YER)
        </button>
        <button
          type="button"
          onClick={() => handleCurrencyChange('SAR')}
          className={`h-11 rounded-xl text-xs font-bold transition-colors ${
            currency === 'SAR' ? 'bg-[#e6c36e] text-[#071222]' : 'text-[#9AA8BC]'
          }`}
        >
          ريال سعودي (SAR)
        </button>
      </div>

      {/* SAR Wallet Credit Choice + Exchange Rate */}
      {currency === 'SAR' && (
        <div className="card-surface p-3.5 border-[#ffd97d]/40 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#ffd97d]">
              <ArrowLeftRight className="w-4 h-4 shrink-0" />
              <span className="text-xs font-bold">سعر الصرف المعتمد</span>
            </div>
            <span className="ltr-num text-xs font-bold text-white">1 SAR = {sarRate} YER</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setCreditCurrency('SAR')}
              className={`h-9 rounded-xl text-[11px] font-bold border ${
                creditCurrency === 'SAR'
                  ? 'bg-[#e6c36e] text-[#071222] border-[#ffd97d]'
                  : 'bg-[#071222]/80 text-[#9AA8BC] border-white/10'
              }`}
            >
              إيداع في محفظة SAR
            </button>
            <button
              type="button"
              onClick={() => setCreditCurrency('YER')}
              className={`h-9 rounded-xl text-[11px] font-bold border ${
                creditCurrency === 'YER'
                  ? 'bg-[#e6c36e] text-[#071222] border-[#ffd97d]'
                  : 'bg-[#071222]/80 text-[#9AA8BC] border-white/10'
              }`}
            >
              تحويل تلقائي لـ YER
            </button>
          </div>
        </div>
      )}

      {/* Bank Accounts */}
      <div className="space-y-2.5">
        {sortedBanks.map((bank) => {
          const active = selectedBank === bank.name;
          return (
            <div
              key={bank.name}
              onClick={() => {
                setSelectedBank(bank.name);
                if (bank.currency === 'SAR' && currency !== 'SAR') setCurrency('SAR');
                if (bank.currency === 'YER' && currency !== 'YER') setCurrency('YER');
              }}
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
                  <div className="flex items-center gap-2">
                    <p className="text-[14px] font-bold text-[#ffd97d]">{bank.name}</p>
                    <span className="text-[10px] font-bold text-[#071222] bg-[#ffd97d] px-1.5 py-0.5 rounded">
                      {bank.currency}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#9AA8BC] truncate">{bank.accountHolder}</p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCopy(bank.name, bank.accountNumber);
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
                <span className="ltr-num text-[17px] font-bold text-white tracking-wider">{bank.accountNumber}</span>
                <span className="text-[11px] text-[#9AA8BC]">{bank.hint}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Submission form */}
      <form onSubmit={handleSubmit} className="card-surface p-4 space-y-3.5">
        <div className="space-y-1">
          <label className="text-xs text-[#9AA8BC] block">
            {currency === 'SAR' ? 'المبلغ الذي حولته (ريال سعودي SAR)' : 'المبلغ الذي حولته (ريال يمني YER)'}
          </label>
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
          {currency === 'SAR' && convertedYer > 0 && (
            <div className="mt-2 rounded-xl bg-[#22c55e]/10 border border-[#22c55e]/35 px-3 py-2 flex items-center justify-between">
              <span className="text-xs text-[#9AA8BC]">
                {creditCurrency === 'SAR' ? 'سيُضاف لمحفظة الريال السعودي' : 'سيُضاف لمحفظة الريال اليمني'}
              </span>
              <span className="ltr-num text-sm font-bold text-[#22c55e]">
                {creditCurrency === 'SAR' ? `${formatYER(rawAmount)} SAR` : `${formatYER(convertedYer)} YER`}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <label className="text-xs text-[#9AA8BC] block">رقم الإشعار / الحوالة البنكية (مطلوب للمطابقة ومنع التكرار)</label>
          <input
            type="text"
            dir="ltr"
            required
            value={referenceNo}
            onChange={(e) => setReferenceNo(toWesternDigits(e.target.value))}
            placeholder="رقم العملية في البنك"
            className="input-navy ltr-num w-full px-4 text-sm"
          />
        </div>

        <label className="cursor-pointer block border border-dashed border-[#ffd97d]/35 rounded-xl p-4 text-center hover:bg-[#e6c36e]/5">
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handleReceipt(e.target.files?.[0])}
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
