import { useEffect, useState } from 'react';
import { ArrowRight, CalendarPlus, CheckCircle2, MessageCircle, Tag, Wallet as WalletIcon } from 'lucide-react';
import { PinPadModal } from './PinPadModal';
import { SERVICE_CATEGORIES, SUPPORT_WHATSAPP_PHONE } from '../data/catalog';
import { purchaseServiceOrder, validatePromoCode } from '../lib/api';
import { formatYER, generateIdempotencyKey, toWesternDigits, toWhatsAppUrl } from '../lib/crypto';
import type {
  Account,
  BillReminder,
  RepeatOrderDraft,
  ServiceCategory,
  ServiceItem,
  ServicePackage,
  Wallet,
} from '../types/app';

interface ServicesScreenProps {
  account: Account;
  wallet: Wallet | null;
  initialCategory?: ServiceCategory | null;
  initialServiceId?: string;
  repeatDraft?: RepeatOrderDraft | null;
  onRepeatDraftConsumed?: () => void;
  onBack: () => void;
  onOrderCreated: () => void;
}

export function ServicesScreen({
  account,
  wallet,
  initialCategory,
  initialServiceId,
  repeatDraft,
  onRepeatDraftConsumed,
  onBack,
  onOrderCreated,
}: ServicesScreenProps) {
  const [category, setCategory] = useState<ServiceCategory>(initialCategory || SERVICE_CATEGORIES[0]);
  const initialSvc =
    category.services.find((s) => s.id === initialServiceId) || category.services[0];
  const [service, setService] = useState<ServiceItem>(initialSvc);
  const [pkg, setPkg] = useState<ServicePackage | null>(initialSvc.packages[0] || null);
  const [target, setTarget] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountAmount: number;
    label: string;
  } | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMsg, setPromoMsg] = useState('');
  const [reminderSaved, setReminderSaved] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey('ord'));
  const [createdOrder, setCreatedOrder] = useState<{
    orderRef: string;
    method: 'wallet' | 'whatsapp';
    balanceAfter?: number;
    finalAmount: number;
    discountAmount: number;
  } | null>(null);

  useEffect(() => {
    if (!repeatDraft) return;
    const cat =
      SERVICE_CATEGORIES.find((c) => c.title === repeatDraft.categoryTitle) || SERVICE_CATEGORIES[0];
    const svc = cat.services.find((s) => s.name === repeatDraft.serviceName) || cat.services[0];
    const matchedPkg =
      svc.packages.find((p) => p.name === repeatDraft.packageName) || svc.packages[0] || null;
    setCategory(cat);
    setService(svc);
    setPkg(matchedPkg);
    setTarget(repeatDraft.target || '');
    setAppliedPromo(null);
    setPromoMsg('');
    if (onRepeatDraftConsumed) onRepeatDraftConsumed();
  }, [repeatDraft, onRepeatDraftConsumed]);

  const selectCategory = (cat: ServiceCategory) => {
    setCategory(cat);
    const firstSvc = cat.services[0];
    setService(firstSvc);
    setPkg(firstSvc?.packages[0] || null);
    setAppliedPromo(null);
    setPromoMsg('');
    setError('');
  };

  const selectService = (svc: ServiceItem) => {
    setService(svc);
    setPkg(svc.packages[0] || null);
    setAppliedPromo(null);
    setPromoMsg('');
    setError('');
  };

  const balance = wallet?.balance || 0;
  const discountAmount = appliedPromo ? Math.min(appliedPromo.discountAmount, Math.max(0, (pkg?.priceYER || 0) - 1)) : 0;
  const finalPrice = pkg ? Math.max(1, Math.round((pkg.priceYER - discountAmount) * 100) / 100) : 0;
  const remaining = pkg ? balance - finalPrice : balance;

  const handleApplyPromo = async () => {
    if (!pkg || !promoInput.trim()) return;
    setPromoBusy(true);
    setPromoMsg('');
    setError('');
    try {
      const res = await validatePromoCode(promoInput, pkg.priceYER);
      setAppliedPromo({ code: res.code, discountAmount: res.discountAmount, label: res.label });
      setPromoMsg(`تم تطبيق ${res.code} (${res.label} = -${formatYER(res.discountAmount)} YER).`);
    } catch (err) {
      setAppliedPromo(null);
      setPromoMsg(err instanceof Error ? err.message : 'كود الخصم غير صالح.');
    } finally {
      setPromoBusy(false);
    }
  };

  const handleSaveReminder = () => {
    if (!pkg || !target.trim()) {
      setError(`أدخل ${service.targetLabel} أولاً لحفظ التذكير الشهري.`);
      return;
    }
    try {
      const key = `mqb_bill_reminders_${account.id}`;
      const raw = window.localStorage.getItem(key);
      const list = raw ? (JSON.parse(raw) as BillReminder[]) : [];
      const day = Math.min(28, Math.max(1, new Date().getDate()));
      const next: BillReminder[] = [
        {
          id: `${service.id}_${target.trim()}`,
          categoryTitle: category.title,
          serviceName: service.name,
          packageName: pkg.name,
          target: target.trim(),
          dayOfMonth: day,
          amountYER: pkg.priceYER,
        },
        ...list.filter((r) => r.id !== `${service.id}_${target.trim()}`),
      ].slice(0, 10);
      window.localStorage.setItem(key, JSON.stringify(next));
      setReminderSaved(true);
      window.setTimeout(() => setReminderSaved(false), 2500);
    } catch {
      setError('تعذر حفظ التذكير محلياً.');
    }
  };

  const submitOrder = async (method: 'wallet' | 'whatsapp', pin?: string) => {
    if (!pkg) return;
    setError('');
    if (!target.trim()) {
      setError(`يرجى إدخال ${service.targetLabel} أولاً.`);
      return;
    }
    setBusy(true);
    try {
      const res = await purchaseServiceOrder({
        account,
        category: category.title,
        serviceName: service.name,
        packageName: pkg.name,
        target: toWesternDigits(target).trim(),
        amount: pkg.priceYER,
        paymentMethod: method,
        promoCode: appliedPromo?.code,
        pin,
        idempotencyKey,
      });
      setPinOpen(false);
      setCreatedOrder({
        orderRef: res.orderRef,
        method,
        balanceAfter: res.balanceAfter,
        finalAmount: res.finalAmount,
        discountAmount: res.discountAmount,
      });
      onOrderCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تنفيذ الطلب.');
    } finally {
      setBusy(false);
    }
  };

  if (createdOrder && pkg) {
    const waMsg = `طلب جديد - المقبولي أونلاين\nرقم الطلب: ${createdOrder.orderRef}\nالعميل: ${account.fullName} (${account.code})\nالخدمة: ${service.name}\nالباقة: ${pkg.name}\nالرقم/الآيدي: ${target}\nالمبلغ: ${formatYER(createdOrder.finalAmount)} ريال`;
    return (
      <div className="p-4 pb-24 space-y-4">
        <div className="card-surface p-6 text-center space-y-3 border-[#22c55e]/45">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#22c55e]/15 text-[#22c55e] flex items-center justify-center">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h2 className="text-[20px] font-bold text-white">تم تسجيل الطلب بنجاح</h2>
          <p className="ltr-num text-[14px] text-[#ffd97d]">{createdOrder.orderRef}</p>
          <p className="text-xs text-[#f59e0b] font-bold">الحالة: قيد التنفيذ</p>
          <div className="border-t border-white/10 pt-3 space-y-2 text-[13px]">
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">الخدمة</span>
              <span className="text-white font-bold">{service.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">الباقة</span>
              <span className="text-white">{pkg.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">المستهدف</span>
              <span className="ltr-num text-[#ffd97d]">{target}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">المبلغ</span>
              <span className="ltr-num text-white font-bold">{formatYER(createdOrder.finalAmount)} YER</span>
            </div>
            {createdOrder.discountAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-[#22c55e]">قيمة الخصم</span>
                <span className="ltr-num text-[#22c55e] font-bold">-{formatYER(createdOrder.discountAmount)} YER</span>
              </div>
            )}
            {createdOrder.balanceAfter !== undefined && (
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">الرصيد المتبقي</span>
                <span className="ltr-num text-[#22c55e] font-bold">{formatYER(createdOrder.balanceAfter)} YER</span>
              </div>
            )}
          </div>
        </div>

        {createdOrder.method === 'whatsapp' && (
          <a
            href={toWhatsAppUrl(SUPPORT_WHATSAPP_PHONE, waMsg)}
            target="_blank"
            rel="noreferrer"
            className="btn-gold w-full flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-5 h-5" />
            <span>إرسال تفاصيل الطلب عبر واتساب</span>
          </a>
        )}

        <button
          type="button"
          onClick={() => {
            setIdempotencyKey(generateIdempotencyKey('ord'));
            setCreatedOrder(null);
            setTarget('');
          }}
          className="btn-outline-gold w-full"
        >
          شراء باقة أخرى
        </button>
        <button type="button" onClick={onBack} className="w-full h-11 text-sm text-[#9AA8BC]">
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
          <h1 className="text-[19px] font-bold text-[#e6c36e]">{category.title}</h1>
          <p className="text-xs text-[#9AA8BC]">
            رصيدك الحالي: <span className="ltr-num text-white font-bold">{formatYER(balance)} YER</span>
          </p>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {SERVICE_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => selectCategory(cat)}
            className={`px-3.5 h-10 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition-colors ${
              category.id === cat.id
                ? 'bg-[#e6c36e] text-[#071222] border-[#ffd97d]'
                : 'bg-[#0d1e34] text-[#9AA8BC] border-white/10'
            }`}
          >
            {cat.shortTitle}
          </button>
        ))}
      </div>

      {/* Service selection */}
      <div className="space-y-2">
        <p className="text-xs text-[#9AA8BC]">اختر الخدمة</p>
        <div className="grid grid-cols-2 gap-2">
          {category.services.map((svc) => (
            <button
              key={svc.id}
              type="button"
              onClick={() => selectService(svc)}
              className={`min-h-[48px] px-3 rounded-xl text-xs font-bold border text-center transition-colors ${
                service.id === svc.id
                  ? 'bg-[#183354] text-[#ffd97d] border-[#ffd97d]'
                  : 'bg-[#0d1e34] text-white border-white/10'
              }`}
            >
              {svc.name}
            </button>
          ))}
        </div>
      </div>

      {/* Target ID / phone */}
      <div className="card-surface p-4 space-y-2">
        <label className="text-xs text-[#9AA8BC] block">{service.targetLabel}</label>
        <input
          type="text"
          dir="ltr"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder={service.targetPlaceholder}
          className="input-navy ltr-num w-full px-4 text-[15px]"
        />
      </div>

      {/* Packages */}
      <div className="space-y-2">
        <p className="text-xs text-[#9AA8BC]">اختر الباقة</p>
        <div className="space-y-2">
          {service.packages.map((p) => {
            const active = pkg?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPkg(p)}
                className={`w-full card-surface p-3.5 flex items-center justify-between text-right transition-colors ${
                  active ? 'border-[#ffd97d] bg-[#183354]/90' : 'border-white/10'
                }`}
              >
                <div>
                  <p className="text-[14px] font-bold text-white">{p.name}</p>
                  <p className="text-[11px] text-[#9AA8BC]">{p.description}</p>
                </div>
                <span className="ltr-num text-[14px] font-bold text-[#ffd97d] shrink-0">
                  {formatYER(p.priceYER)} YER
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Price, Promo Code, Reminder & Remaining Balance */}
      {pkg && (
        <div className="space-y-2.5">
          <div className="card-surface p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs text-[#ffd97d] font-bold">
              <Tag className="w-3.5 h-3.5" />
              <span>كود خصم على الفاتورة (اختياري)</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={promoInput}
                onChange={(e) => setPromoInput(toWesternDigits(e.target.value).toUpperCase())}
                placeholder="مثال: SAVE10"
                className="input-navy ltr-num flex-1 px-3 h-10 text-xs"
              />
              <button
                type="button"
                disabled={promoBusy || !promoInput.trim()}
                onClick={() => void handleApplyPromo()}
                className="btn-outline-gold px-4 h-10 text-xs"
              >
                {promoBusy ? '...' : 'تطبيق'}
              </button>
            </div>
            {promoMsg && (
              <p className={`text-[11px] ${appliedPromo ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
                {promoMsg}
              </p>
            )}
          </div>

          <div className="card-surface p-4 space-y-2 text-[13px]">
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">السعر الأساسي</span>
              <span className={`ltr-num font-bold ${discountAmount > 0 ? 'line-through text-[#9AA8BC]' : 'text-[#ffd97d]'}`}>
                {formatYER(pkg.priceYER)} YER
              </span>
            </div>
            {discountAmount > 0 && (
              <>
                <div className="flex justify-between">
                  <span className="text-[#22c55e]">الخصم ({appliedPromo?.code})</span>
                  <span className="ltr-num font-bold text-[#22c55e]">-{formatYER(discountAmount)} YER</span>
                </div>
                <div className="flex justify-between border-t border-white/10 pt-1.5">
                  <span className="text-white font-bold">الإجمالي بعد الخصم</span>
                  <span className="ltr-num font-bold text-[#ffd97d]">{formatYER(finalPrice)} YER</span>
                </div>
              </>
            )}
            <div className="flex justify-between">
              <span className="text-[#9AA8BC]">الرصيد المتبقي بعد الشراء</span>
              <span className={`ltr-num font-bold ${remaining >= 0 ? 'text-[#22c55e]' : 'text-[#ef4444]'}`}>
                {formatYER(remaining)} YER
              </span>
            </div>
            <button
              type="button"
              onClick={handleSaveReminder}
              className="w-full h-9 rounded-xl border border-white/15 bg-white/5 text-xs text-[#ffd97d] font-bold flex items-center justify-center gap-1.5 mt-1"
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>{reminderSaved ? 'تم حفظ التذكير الشهري!' : 'حفظ كتذكير شهري في الرئيسية'}</span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
          {error}
        </p>
      )}

      <div className="space-y-2.5">
        <button
          type="button"
          disabled={busy || !pkg}
          onClick={() => {
            setError('');
            if (!target.trim()) {
              setError(`يرجى إدخال ${service.targetLabel} أولاً.`);
              return;
            }
            if (remaining < 0) {
              setError('رصيدك غير كافٍ للدفع من المحفظة. يمكنك التغذية أو الطلب عبر واتساب.');
              return;
            }
            setPinOpen(true);
          }}
          className="btn-gold w-full flex items-center justify-center gap-2"
        >
          <WalletIcon className="w-5 h-5" />
          <span>دفع من الرصيد (مع PIN)</span>
        </button>

        <button
          type="button"
          disabled={busy || !pkg}
          onClick={() => submitOrder('whatsapp')}
          className="btn-outline-gold w-full flex items-center justify-center gap-2"
        >
          <MessageCircle className="w-5 h-5" />
          <span>إرسال عبر واتساب</span>
        </button>
      </div>

      <PinPadModal
        open={pinOpen}
        title="تأكيد شراء الباقة"
        subtitle={`${service.name} - ${pkg?.name || ''} (${formatYER(finalPrice)} YER)`}
        confirmLabel="تأكيد الدفع"
        busy={busy}
        error={error}
        onClose={() => setPinOpen(false)}
        onConfirm={(pin) => submitOrder('wallet', pin)}
      />
    </div>
  );
}
