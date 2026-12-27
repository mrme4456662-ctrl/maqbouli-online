import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Coins,
  Cpu,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Gamepad2,
  Globe,
  MessageCircle,
  Plus,
  Receipt,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PinPadModal } from './PinPadModal';
import { BALANCE_CARD_BG_URL, DEFAULT_SAR_TO_YER_RATE, SERVICE_CATEGORIES } from '../data/catalog';
import { exchangeWalletCurrency, settlePointCommissions } from '../lib/api';
import { formatDateTimeAr, formatYER, toWesternDigits } from '../lib/crypto';
import type {
  Account,
  AppSettings,
  BillReminder,
  CustomerScreen,
  LedgerEntry,
  RepeatOrderDraft,
  ServiceCategory,
  Wallet,
} from '../types/app';

const ICON_MAP = {
  MessageCircle,
  Gamepad2,
  Smartphone,
  Wifi,
  Globe,
  Cpu,
  Sparkles,
  Receipt,
  CreditCard,
};

const TX_LABELS: Record<string, string> = {
  transfer: 'تحويل مالي',
  topup: 'تغذية رصيد',
  purchase: 'شراء خدمة',
  commission: 'عمولة نقطة',
  refund: 'استرجاع مبلغ',
  point_pay: 'دفع في نقطة',
  exchange: 'تحويل عملة',
};

interface CustomerHomeProps {
  account: Account;
  wallet: Wallet | null;
  ledger: LedgerEntry[];
  appSettings?: AppSettings;
  unreadCount: number;
  onNavigate: (screen: CustomerScreen) => void;
  onSelectCategory: (cat: ServiceCategory, initialServiceId?: string) => void;
  onRepeatDraft?: (draft: RepeatOrderDraft) => void;
  onOpenKycReupload: () => void;
}

export function CustomerHome({
  account,
  wallet,
  ledger,
  appSettings,
  unreadCount,
  onNavigate,
  onSelectCategory,
  onRepeatDraft,
  onOpenKycReupload,
}: CustomerHomeProps) {
  const sarRate = Number(appSettings?.sarToYerRate || DEFAULT_SAR_TO_YER_RATE);
  const [search, setSearch] = useState('');
  const [fxOpen, setFxOpen] = useState(false);
  const [fxDir, setFxDir] = useState<'SAR_TO_YER' | 'YER_TO_SAR'>('SAR_TO_YER');
  const [fxAmount, setFxAmount] = useState('');
  const [fxPinOpen, setFxPinOpen] = useState(false);
  const [fxBusy, setFxBusy] = useState(false);
  const [fxMsg, setFxMsg] = useState('');
  const [fxErr, setFxErr] = useState('');
  const [reminders, setReminders] = useState<BillReminder[]>(() => {
    try {
      const raw = window.localStorage.getItem(`mqb_bill_reminders_${account.id}`);
      return raw ? (JSON.parse(raw) as BillReminder[]) : [];
    } catch {
      return [];
    }
  });
  const [hideBalance, setHideBalance] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('mqb_hide_balance') === '1';
    } catch {
      return false;
    }
  });
  const [commBusy, setCommBusy] = useState(false);
  const [commMsg, setCommMsg] = useState('');

  const toggleHideBalance = () => {
    setHideBalance((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('mqb_hide_balance', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleSettleCommission = async () => {
    setCommBusy(true);
    setCommMsg('');
    try {
      const res = await settlePointCommissions(account);
      setCommMsg(`تم ترحيل ${formatYER(res.amount)} ريال إلى رصيدك الأساسي (${res.txRef}).`);
    } catch (err) {
      setCommMsg(err instanceof Error ? err.message : 'تعذر ترحيل العمولات.');
    } finally {
      setCommBusy(false);
    }
  };

  const monthlyStats = useMemo(() => {
    const now = new Date();
    const curMonth = now.getMonth();
    const curYear = now.getFullYear();
    let totalIn = 0;
    let totalOut = 0;
    for (const e of ledger) {
      if (e.currency === 'SAR' || e.txType === 'exchange') continue;
      const raw = e.createdAt as { toDate?: () => Date } | null;
      const d = raw && typeof raw.toDate === 'function' ? raw.toDate() : null;
      if (!d || d.getMonth() !== curMonth || d.getFullYear() !== curYear) continue;
      if (e.side === 'credit') totalIn += Number(e.amount || 0);
      else totalOut += Number(e.amount || 0);
    }
    const total = totalIn + totalOut;
    const inPercent = total > 0 ? Math.round((totalIn / total) * 100) : 50;
    return { totalIn, totalOut, inPercent, hasData: total > 0 };
  }, [ledger]);

  const removeReminder = (id: string) => {
    setReminders((prev) => {
      const next = prev.filter((r) => r.id !== id);
      try {
        window.localStorage.setItem(`mqb_bill_reminders_${account.id}`, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const parsedFxAmount = Number(toWesternDigits(fxAmount));
  const fxPreview =
    Number.isFinite(parsedFxAmount) && parsedFxAmount > 0
      ? fxDir === 'SAR_TO_YER'
        ? Math.round(parsedFxAmount * sarRate * 100) / 100
        : Math.round((parsedFxAmount / sarRate) * 100) / 100
      : 0;

  const handleConfirmFx = async (pin: string) => {
    setFxBusy(true);
    setFxErr('');
    setFxMsg('');
    try {
      const res = await exchangeWalletCurrency({
        account,
        direction: fxDir,
        amount: parsedFxAmount,
        pin,
      });
      setFxPinOpen(false);
      setFxAmount('');
      setFxMsg(
        `تم التحويل بنجاح (${res.txRef}): استلمت ${formatYER(res.convertedAmount)} ${
          fxDir === 'SAR_TO_YER' ? 'YER' : 'SAR'
        }.`,
      );
    } catch (err) {
      setFxErr(err instanceof Error ? err.message : 'تعذر تحويل العملة.');
    } finally {
      setFxBusy(false);
    }
  };

  const isBusinessAccount =
    account.accountType === 'point' || account.accountType === 'merchant' || account.accountType === 'agent';
  const commBalance = Number(wallet?.commissionBalance || 0);
  const commEarned = Number(wallet?.commissionEarned || 0);

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const matches: { category: ServiceCategory; serviceId: string; serviceName: string; samplePrice: number }[] = [];
    for (const cat of SERVICE_CATEGORIES) {
      for (const svc of cat.services) {
        const hit =
          cat.title.toLowerCase().includes(q) ||
          svc.name.toLowerCase().includes(q) ||
          svc.packages.some((p) => p.name.toLowerCase().includes(q));
        if (hit) {
          matches.push({
            category: cat,
            serviceId: svc.id,
            serviceName: svc.name,
            samplePrice: svc.packages[0]?.priceYER || 0,
          });
        }
      }
    }
    return matches.slice(0, 6);
  }, [search]);

  const recentThree = ledger.slice(0, 3);

  return (
    <div className="p-4 pb-24 space-y-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo size="sm" />
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-white truncate">
              مرحباً، {account.fullName.split(' ')[0]}
            </p>
            <p className="text-[12px] text-[#ffd97d] ltr-num text-right">{account.code}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('notifications')}
          aria-label="الإشعارات"
          className="relative w-11 h-11 rounded-2xl bg-[#112642]/80 border border-[#ffd97d]/20 flex items-center justify-center text-[#ffd97d] hover:bg-[#183354] shrink-0"
        >
          <Bell className="w-5 h-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -left-1 min-w-[20px] h-5 px-1 rounded-full bg-[#ef4444] text-white text-[11px] font-bold flex items-center justify-center ltr-num">
              {unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* KYC Status Banner (3.2 states) */}
      {account.kycStatus === 'pending' && (
        <div className="rounded-[16px] border border-[#f59e0b]/45 bg-[#f59e0b]/12 p-3.5 flex items-center gap-3">
          <Clock3 className="w-5 h-5 text-[#f59e0b] shrink-0" />
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-[#f59e0b]">حسابك بانتظار المراجعة</p>
            <p className="text-[12px] text-[#9AA8BC]">
              سيتم تفعيل حسابك <span className="ltr-num text-white">{account.code}</span> بعد مراجعة المستندات.
            </p>
          </div>
        </div>
      )}

      {account.kycStatus === 'approved' && (
        <div className="rounded-[16px] border border-[#22c55e]/35 bg-[#22c55e]/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#22c55e]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="text-[12px] font-bold">الحساب مفعّل</span>
          </div>
          <span className="text-[12px] text-[#22c55e] ltr-num font-bold">{account.code}</span>
        </div>
      )}

      {(account.kycStatus === 'rejected' || account.kycStatus === 'reupload') && (
        <div className="rounded-[16px] border border-[#ef4444]/45 bg-[#ef4444]/12 p-3.5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-[#ef4444] shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-[13px] font-bold text-[#ef4444]">مستندات التوثيق مرفوضة</p>
              <p className="text-[12px] text-[#9AA8BC]">
                {account.kycRejectReason || 'يرجى إعادة رفع صور الهوية بشكل واضح.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenKycReupload}
            className="w-full h-10 rounded-xl bg-[#ef4444]/20 border border-[#ef4444]/45 text-white text-xs font-bold"
          >
            إعادة رفع المستندات
          </button>
        </div>
      )}

      {/* Hero Balance Card */}
      <div
        className="relative overflow-hidden rounded-[20px] border-[1.5px] border-[#ffd97d]/80 p-5 space-y-5"
        style={{
          backgroundImage: `linear-gradient(145deg, rgba(16, 40, 72, 0.88), rgba(7, 18, 34, 0.94)), url(${BALANCE_CARD_BG_URL})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <p className="text-[13px] text-[#9AA8BC]">رصيدك الحالي</p>
              <button
                type="button"
                onClick={toggleHideBalance}
                aria-label={hideBalance ? 'إظهار الرصيد' : 'إخفاء الرصيد'}
                className="w-7 h-7 rounded-lg bg-white/10 text-[#ffd97d] flex items-center justify-center"
              >
                {hideBalance ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="ltr-num text-[32px] font-bold text-[#ffd97d] leading-none">
                {hideBalance ? '••••••' : formatYER(wallet?.balance || 0)}
              </span>
              <span className="text-[13px] text-[#e6c36e] font-medium">ريال يمني</span>
            </div>
            <div className="pt-1 flex items-center gap-2">
              <span className="text-[11px] text-[#9AA8BC]">محفظة السعودي:</span>
              <span className="ltr-num text-[13px] font-bold text-white">
                {hideBalance ? '••••' : formatYER(wallet?.sarBalance || 0)} SAR
              </span>
              <button
                type="button"
                onClick={() => {
                  setFxErr('');
                  setFxMsg('');
                  setFxOpen(true);
                }}
                className="text-[10px] font-bold text-[#071222] bg-[#ffd97d] px-2 py-0.5 rounded-lg"
              >
                تحويل بين العملتين
              </button>
            </div>
          </div>
          <BrandLogo size="sm" className="border-[#ffd97d]/60" />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onNavigate('topup')}
            className="h-11 rounded-[12px] bg-[#ffd97d] text-[#071222] text-[13px] font-bold flex items-center justify-center gap-1 active:scale-[0.98] transition-transform whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>تغذية</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('transfer')}
            className="h-11 rounded-[12px] bg-[#112642]/90 border border-[#ffd97d]/35 text-white text-[12px] font-bold flex items-center justify-center gap-1 hover:bg-[#183354] active:scale-[0.98] transition-transform whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#ffd97d] shrink-0" />
            <span>تحويل لحساب</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('statement')}
            className="h-11 rounded-[12px] bg-[#112642]/90 border border-[#ffd97d]/35 text-white text-[12px] font-bold flex items-center justify-center gap-1 hover:bg-[#183354] active:scale-[0.98] transition-transform whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-[#ffd97d] shrink-0" />
            <span>كشف حساب</span>
          </button>
        </div>
      </div>

      {/* Point / Merchant Commissions Card */}
      {isBusinessAccount && (commBalance > 0 || commEarned > 0) && (
        <div className="card-surface p-4 space-y-2.5 border-[#22c55e]/35">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#22c55e]">
              <Coins className="w-4 h-4" />
              <p className="text-[13px] font-bold">أرباح وعمولات النقطة</p>
            </div>
            <span className="ltr-num text-[14px] font-bold text-[#ffd97d]">
              {hideBalance ? '••••' : formatYER(commBalance)} YER
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#9AA8BC]">
            <span>إجمالي العمولات المكتسبة</span>
            <span className="ltr-num text-white">{hideBalance ? '••••' : formatYER(commEarned)} YER</span>
          </div>
          {commMsg && <p className="text-[11px] text-[#22c55e]">{commMsg}</p>}
          {commBalance > 0 && (
            <button
              type="button"
              disabled={commBusy}
              onClick={() => void handleSettleCommission()}
              className="w-full h-10 rounded-xl bg-[#22c55e]/15 border border-[#22c55e]/45 text-[#22c55e] text-xs font-bold"
            >
              {commBusy ? 'جاري الترحيل...' : 'ترحيل العمولات للرصيد الأساسي'}
            </button>
          )}
        </div>
      )}

      {/* Monthly In/Out Analytics Mini-card */}
      {monthlyStats.hasData && (
        <div className="card-surface p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#9AA8BC]">ملخص حركة هذا الشهر</span>
            <span className="text-[#ffd97d] font-bold">
              الوارد <span className="ltr-num">{monthlyStats.inPercent}%</span>
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#ef4444]/35 overflow-hidden">
            <div
              className="h-full bg-[#22c55e] rounded-full transition-all"
              style={{ width: `${monthlyStats.inPercent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#22c55e] ltr-num font-bold">
              +{hideBalance ? '••••' : formatYER(monthlyStats.totalIn)}
            </span>
            <span className="text-[#ef4444] ltr-num font-bold">
              -{hideBalance ? '••••' : formatYER(monthlyStats.totalOut)}
            </span>
          </div>
        </div>
      )}

      {/* Monthly Bill Reminders */}
      {reminders.length > 0 && (
        <div className="card-surface p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#ffd97d]">
            <CalendarClock className="w-4 h-4" />
            <h2 className="text-[13px] font-bold">تذكيرات الفواتير الشهرية</h2>
          </div>
          <div className="space-y-2">
            {reminders.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 bg-[#071222]/80 rounded-xl px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-white truncate">
                    {r.serviceName} — {r.packageName}
                  </p>
                  <p className="text-[11px] text-[#9AA8BC] truncate">
                    <span className="ltr-num text-[#ffd97d]">{r.target}</span> · كل يوم {r.dayOfMonth} من الشهر
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {onRepeatDraft && (
                    <button
                      type="button"
                      onClick={() =>
                        onRepeatDraft({
                          categoryTitle: r.categoryTitle,
                          serviceName: r.serviceName,
                          packageName: r.packageName,
                          target: r.target,
                        })
                      }
                      className="px-2.5 h-8 rounded-lg bg-[#ffd97d] text-[#071222] text-[11px] font-bold"
                    >
                      سداد
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="حذف التذكير"
                    onClick={() => removeReminder(r.id)}
                    className="w-8 h-8 rounded-lg bg-[#ef4444]/15 text-[#ef4444] flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#9AA8BC] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث عن خدمة، لعبة، باقة..."
          className="input-navy w-full pr-10 pl-4 text-[14px]"
        />
        {searchResults.length > 0 && (
          <div className="mt-2 card-surface p-2 space-y-1">
            {searchResults.map((item) => (
              <button
                key={item.serviceId}
                type="button"
                onClick={() => {
                  setSearch('');
                  onSelectCategory(item.category, item.serviceId);
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/5 flex items-center justify-between text-right"
              >
                <div>
                  <p className="text-[13px] font-bold text-white">{item.serviceName}</p>
                  <p className="text-[11px] text-[#9AA8BC]">{item.category.title}</p>
                </div>
                <span className="text-[12px] text-[#ffd97d] ltr-num">
                  من {formatYER(item.samplePrice)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 9-Category Grid */}
      <section className="space-y-3">
        <h2 className="text-[16px] font-bold text-[#e6c36e]">الخدمات والأقسام</h2>
        <div className="grid grid-cols-3 gap-2.5">
          {SERVICE_CATEGORIES.map((cat) => {
            const Icon = ICON_MAP[cat.iconName];
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className="card-surface p-3 min-h-[96px] flex flex-col items-center justify-center gap-2 text-center hover:border-[#ffd97d]/45 active:scale-[0.98] transition-transform"
              >
                <div className="w-10 h-10 rounded-xl bg-[#e6c36e]/12 text-[#ffd97d] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[12px] font-medium text-white leading-tight">
                  {cat.shortTitle}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Last 3 Transactions */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-bold text-[#e6c36e]">آخر 3 عمليات</h2>
          <button
            type="button"
            onClick={() => onNavigate('statement')}
            className="text-[12px] text-[#ffd97d] hover:underline"
          >
            عرض الكل
          </button>
        </div>

        {recentThree.length === 0 ? (
          <div className="card-surface-soft p-5 text-center text-[13px] text-[#9AA8BC]">
            لا توجد عمليات مالية حتى الآن. ابدأ بتغذية محفظتك أو استخدام الخدمات.
          </div>
        ) : (
          <div className="card-surface divide-y divide-white/8 overflow-hidden">
            {recentThree.map((entry, idx) => {
              const isCredit = entry.side === 'credit';
              return (
                <div key={entry.id || `${entry.idempotencyKey}_${idx}`} className="p-3.5 flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isCredit ? 'bg-[#22c55e]/15 text-[#22c55e]' : 'bg-[#ef4444]/15 text-[#ef4444]'
                    }`}
                  >
                    {isCredit ? <ArrowDownLeft className="w-5 h-5" /> : <ArrowUpRight className="w-5 h-5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-bold text-white truncate">
                      {TX_LABELS[entry.txType] || entry.txType}
                    </p>
                    <p className="text-[11px] text-[#9AA8BC] truncate">{entry.note}</p>
                    <p className="text-[11px] text-[#9AA8BC]/75">{formatDateTimeAr(entry.createdAt)}</p>
                  </div>
                  <div className="text-left shrink-0">
                    <p
                      className={`ltr-num text-[14px] font-bold ${
                        isCredit ? 'text-[#22c55e]' : 'text-[#ef4444]'
                      }`}
                    >
                      {isCredit ? '+' : '-'}{formatYER(entry.amount)}{entry.currency === 'SAR' ? ' SAR' : ''}
                    </p>
                    <p className="text-[10px] text-[#22c55e]">مكتملة</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Dual-Currency Exchange Modal (YER <-> SAR) */}
      {fxOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-[440px] phone-canvas-bg border border-[#ffd97d]/35 rounded-t-[24px] sm:rounded-[20px] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-[#e6c36e]">تحويل بين المحفظتين (SAR ↔ YER)</h2>
              <button
                type="button"
                onClick={() => setFxOpen(false)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-[#9AA8BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-[#071222]/85 border border-white/10 p-3">
                <p className="text-[#9AA8BC]">رصيد YER</p>
                <p className="ltr-num font-bold text-[#ffd97d] text-sm">{formatYER(wallet?.balance || 0)}</p>
              </div>
              <div className="rounded-xl bg-[#071222]/85 border border-white/10 p-3">
                <p className="text-[#9AA8BC]">رصيد SAR</p>
                <p className="ltr-num font-bold text-white text-sm">{formatYER(wallet?.sarBalance || 0)}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#071222] border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setFxDir('SAR_TO_YER');
                  setFxErr('');
                  setFxMsg('');
                }}
                className={`h-10 rounded-lg text-xs font-bold ${
                  fxDir === 'SAR_TO_YER' ? 'bg-[#e6c36e] text-[#071222]' : 'text-[#9AA8BC]'
                }`}
              >
                من SAR إلى YER
              </button>
              <button
                type="button"
                onClick={() => {
                  setFxDir('YER_TO_SAR');
                  setFxErr('');
                  setFxMsg('');
                }}
                className={`h-10 rounded-lg text-xs font-bold ${
                  fxDir === 'YER_TO_SAR' ? 'bg-[#e6c36e] text-[#071222]' : 'text-[#9AA8BC]'
                }`}
              >
                من YER إلى SAR
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#9AA8BC] block">
                المبلغ المراد تحويله ({fxDir === 'SAR_TO_YER' ? 'SAR' : 'YER'}) — سعر الصرف: 1 SAR = {sarRate} YER
              </label>
              <input
                type="number"
                inputMode="decimal"
                dir="ltr"
                min="0"
                step="any"
                value={fxAmount}
                onChange={(e) => setFxAmount(toWesternDigits(e.target.value))}
                placeholder="0.00"
                className="input-navy ltr-num w-full px-4 text-lg font-bold text-[#ffd97d]"
              />
              {fxPreview > 0 && (
                <p className="text-xs text-[#22c55e] font-bold">
                  ستستلم:{' '}
                  <span className="ltr-num">
                    {formatYER(fxPreview)} {fxDir === 'SAR_TO_YER' ? 'YER' : 'SAR'}
                  </span>
                </p>
              )}
            </div>

            {fxMsg && (
              <p className="text-xs text-[#22c55e] bg-[#22c55e]/10 border border-[#22c55e]/30 rounded-xl px-3 py-2">
                {fxMsg}
              </p>
            )}
            {fxErr && (
              <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2">
                {fxErr}
              </p>
            )}

            <button
              type="button"
              disabled={fxBusy || !Number.isFinite(parsedFxAmount) || parsedFxAmount <= 0}
              onClick={() => {
                setFxErr('');
                setFxPinOpen(true);
              }}
              className="btn-gold w-full"
            >
              تأكيد التحويل الفوري (مع PIN)
            </button>
          </div>
        </div>
      )}

      <PinPadModal
        open={fxPinOpen}
        title="تأكيد تحويل العملة"
        subtitle={`${formatYER(parsedFxAmount || 0)} ${fxDir === 'SAR_TO_YER' ? 'SAR → YER' : 'YER → SAR'}`}
        confirmLabel="تنفيذ التحويل"
        busy={fxBusy}
        error={fxErr}
        onClose={() => setFxPinOpen(false)}
        onConfirm={(pin) => void handleConfirmFx(pin)}
      />
    </div>
  );
}
