import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  ListChecks,
  Lock,
  MessageCircle,
  PlusCircle,
  RefreshCw,
  Search,
  Unlock,
  Users,
  XCircle,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { ACCOUNT_TYPE_LABELS, ACTIVITY_TYPES, YEMEN_CITIES } from '../data/catalog';
import {
  adminActivateAccount,
  adminApproveOrder,
  adminApproveTopupRequest,
  adminCreateQuickAccount,
  adminDirectTopup,
  adminFetchDashboardSnapshot,
  adminRejectAndRefundOrder,
  adminRejectTopupRequest,
  adminRequestKycReupload,
  adminToggleAccountBlock,
  adminUnlockAccountPin,
  adminUpdateDailyLimit,
  getAdminLockConfig,
  setAdminPasscode,
  verifyAdminPasscode,
} from '../lib/api';
import {
  formatDateTimeAr,
  formatYER,
  generateActivationCode,
  isSameDay,
  toWhatsAppUrl,
} from '../lib/crypto';
import type { Account, AccountType, OrderRecord, TopupRequest, Wallet } from '../types/app';

interface AdminPanelProps {
  onBackToApp: () => void;
}

export function AdminPanel({ onBackToApp }: AdminPanelProps) {
  const [unlocked, setUnlocked] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [lockLoading, setLockLoading] = useState(true);
  const [passInput, setPassInput] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [lockError, setLockError] = useState('');
  const [lockBusy, setLockBusy] = useState(false);

  // Dashboard state
  const [tab, setTab] = useState<'orders' | 'accounts' | 'add'>('orders');
  const [loading, setLoading] = useState(false);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [wallets, setWallets] = useState<Record<string, Wallet>>({});
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [topupRequests, setTopupRequests] = useState<TopupRequest[]>([]);
  const [feedback, setFeedback] = useState('');
  const [dashError, setDashError] = useState('');

  // Accounts tab state
  const [accSearch, setAccSearch] = useState('');
  const [selectedAcc, setSelectedAcc] = useState<Account | null>(null);
  const [actCodeInput, setActCodeInput] = useState('');
  const [reuploadReason, setReuploadReason] = useState('');
  const [directTopupAmt, setDirectTopupAmt] = useState('');
  const [dailyLimitInput, setDailyLimitInput] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Quick Add tab state
  const [qaName, setQaName] = useState('');
  const [qaPhone, setQaPhone] = useState('');
  const [qaType, setQaType] = useState<AccountType>('point');
  const [qaActivity, setQaActivity] = useState(ACTIVITY_TYPES[0]);
  const [qaActivityName, setQaActivityName] = useState('');
  const [qaCity, setQaCity] = useState(YEMEN_CITIES[0]);
  const [qaOpeningBal, setQaOpeningBal] = useState('');
  const [qaResult, setQaResult] = useState<{
    code: string;
    activationCode: string;
    tempPassword: string;
    phone: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const cfg = await getAdminLockConfig();
        if (!alive) return;
        setNeedsSetup(!cfg);
      } catch (err) {
        if (!alive) return;
        setLockError(err instanceof Error ? err.message : 'تعذر تحميل حالة القفل.');
      } finally {
        if (alive) setLockLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const refreshDashboard = useCallback(async () => {
    setLoading(true);
    setDashError('');
    try {
      const snap = await adminFetchDashboardSnapshot();
      setAccounts(snap.accounts);
      setWallets(snap.wallets);
      setOrders(snap.orders);
      setTopupRequests(snap.topupRequests);
      if (selectedAcc) {
        const fresh = snap.accounts.find((a) => a.id === selectedAcc.id);
        if (fresh) setSelectedAcc(fresh);
      }
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'تعذر تحميل بيانات لوحة الإدارة.');
    } finally {
      setLoading(false);
    }
  }, [selectedAcc]);

  useEffect(() => {
    if (unlocked) void refreshDashboard();
  }, [unlocked]);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockError('');
    const trimmed = passInput.trim();
    if (trimmed.length < 4) {
      setLockError('أدخل رمز الإدارة (4 خانات على الأقل).');
      return;
    }
    setLockBusy(true);
    try {
      if (needsSetup) {
        await setAdminPasscode(trimmed);
        setNeedsSetup(false);
        setUnlocked(true);
      } else {
        await verifyAdminPasscode(trimmed);
        setUnlocked(true);
      }
      setPassInput('');
    } catch (err) {
      setLockError(err instanceof Error ? err.message : 'رمز الإدارة غير صحيح.');
    } finally {
      setLockBusy(false);
    }
  };

  // KPI Counters (5 counters in 2 rows)
  const kpis = useMemo(() => {
    const totalBalance = Object.values(wallets).reduce((sum, w) => sum + Number(w.balance || 0), 0);
    const totalAccounts = accounts.length;
    const pendingOrdersCount =
      orders.filter((o) => o.status === 'pending').length +
      topupRequests.filter((t) => t.status === 'pending').length;
    const pointsCount = accounts.filter((a) => a.accountType === 'point').length;
    const todayTopups = topupRequests
      .filter((t) => t.status === 'approved' && isSameDay(t.updatedAt || t.createdAt))
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);
    return { totalBalance, totalAccounts, pendingOrdersCount, pointsCount, todayTopups };
  }, [accounts, wallets, orders, topupRequests]);

  const filteredAccounts = useMemo(() => {
    const q = accSearch.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter(
      (a) =>
        a.fullName.toLowerCase().includes(q) ||
        a.phone.includes(q) ||
        a.code.toLowerCase().includes(q) ||
        (a.activityName || '').toLowerCase().includes(q),
    );
  }, [accounts, accSearch]);

  const runAction = async (fn: () => Promise<void>, okText: string) => {
    setActionBusy(true);
    setFeedback('');
    setDashError('');
    try {
      await fn();
      setFeedback(okText);
      await refreshDashboard();
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'تعذر تنفيذ الإجراء.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusy(true);
    setFeedback('');
    setDashError('');
    setQaResult(null);
    try {
      const res = await adminCreateQuickAccount({
        fullName: qaName,
        phone: qaPhone,
        accountType: qaType,
        activityType: qaActivity,
        activityName: qaActivityName,
        city: qaCity,
        openingBalance: Number(qaOpeningBal || 0),
      });
      setQaResult({
        ...res,
        phone: qaPhone,
        name: qaName,
      });
      setQaName('');
      setQaPhone('');
      setQaActivityName('');
      setQaOpeningBal('');
      setFeedback('تم إنشاء الحساب بنجاح وتسجيل العملية في سجل المراجعة.');
      await refreshDashboard();
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'تعذر إنشاء الحساب.');
    } finally {
      setActionBusy(false);
    }
  };

  // =========================================================
  // 4.1 Admin Lock Screen
  // =========================================================
  if (!unlocked) {
    return (
      <div className="min-h-full flex flex-col justify-between p-6">
        <div className="flex justify-start">
          <button
            type="button"
            onClick={onBackToApp}
            className="h-10 px-3 rounded-xl bg-white/5 text-xs text-[#9AA8BC] hover:text-white flex items-center gap-1.5"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة للتطبيق</span>
          </button>
        </div>

        <div className="flex-1 flex flex-col justify-center items-center text-center space-y-5">
          <BrandLogo size="lg" />
          <div className="space-y-1.5">
            <h1 className="text-[22px] font-extrabold text-[#e6c36e]">لوحة الإدارة</h1>
            <p className="text-[13px] text-[#9AA8BC] leading-relaxed">
              {lockLoading
                ? 'جاري التحقق من الإعدادات...'
                : needsSetup
                  ? 'لا يوجد رمز افتراضي — اكتب الآن أي رمز من اختيارك (4 خانات أو أكثر) لتعيينه وحفظه'
                  : 'أدخل رمز الإدارة الذي قمت بتعيينه سابقاً للمتابعة'}
            </p>
          </div>

          <form onSubmit={handleUnlockSubmit} className="w-full card-surface p-5 space-y-4 text-right">
            <div className="space-y-1.5">
              <label className="text-xs text-[#9AA8BC] block">
                {needsSetup ? 'رمز الإدارة الجديد (من اختيارك)' : 'رمز الإدارة'}
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  dir="ltr"
                  value={passInput}
                  onChange={(e) => setPassInput(e.target.value.trimStart())}
                  placeholder={needsSetup ? 'مثال: 123456' : '••••••••'}
                  className="input-navy ltr-num w-full px-4 pl-12 text-center text-lg tracking-[0.2em]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label="إظهار أو إخفاء رمز الإدارة"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[#9AA8BC] hover:text-white"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {lockError && (
              <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
                {lockError}
              </p>
            )}

            <button
              type="submit"
              disabled={lockBusy || lockLoading}
              className="btn-gold w-full flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>{lockBusy ? 'جاري التحقق...' : needsSetup ? 'حفظ الرمز والدخول' : 'دخول'}</span>
            </button>

            {!needsSetup && !lockLoading && (
              <button
                type="button"
                onClick={() => {
                  setNeedsSetup(true);
                  setPassInput('');
                  setLockError('');
                }}
                className="w-full text-center text-xs text-[#ffd97d] hover:underline pt-1"
              >
                نسيت رمز الإدارة؟ تعيين رمز جديد
              </button>
            )}

            <p className="text-center text-[11px] text-[#9AA8BC]/80">
              يتم قفل اللوحة لمدة 15 دقيقة بعد 3 محاولات خاطئة
            </p>
          </form>
        </div>

        <div className="h-4" />
      </div>
    );
  }

  // =========================================================
  // Account Detail Sub-view
  // =========================================================
  if (selectedAcc) {
    const accBal = wallets[selectedAcc.id]?.balance || 0;
    const activeCode = actCodeInput.trim() || generateActivationCode();
    const waActivationMsg = `أهلاً ${selectedAcc.fullName}، كود تفعيل حسابك (${selectedAcc.code}) في المقبولي أونلاين هو:\n${activeCode}`;
    return (
      <div className="p-4 pb-24 space-y-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSelectedAcc(null)}
            aria-label="رجوع"
            className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-[#ffd97d]"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-white truncate">{selectedAcc.fullName}</h2>
            <p className="ltr-num text-xs text-[#ffd97d]">{selectedAcc.code} · {selectedAcc.phone}</p>
          </div>
        </div>

        {feedback && (
          <p className="text-xs text-[#22c55e] bg-[#22c55e]/10 border border-[#22c55e]/30 rounded-xl px-3 py-2.5">{feedback}</p>
        )}
        {dashError && (
          <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">{dashError}</p>
        )}

        <div className="card-surface p-4 space-y-2 text-[13px]">
          <div className="flex justify-between">
            <span className="text-[#9AA8BC]">الرصيد الحالي</span>
            <span className="ltr-num text-[#ffd97d] font-bold text-base">{formatYER(accBal)} YER</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9AA8BC]">نوع الحساب</span>
            <span className="text-white font-bold">{ACCOUNT_TYPE_LABELS[selectedAcc.accountType]}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9AA8BC]">حالة التوثيق KYC</span>
            <span className={selectedAcc.kycStatus === 'approved' ? 'text-[#22c55e] font-bold' : selectedAcc.kycStatus === 'rejected' ? 'text-[#ef4444] font-bold' : 'text-[#f59e0b] font-bold'}>
              {selectedAcc.kycStatus === 'approved' ? 'مفعّل' : selectedAcc.kycStatus === 'rejected' ? 'مرفوض' : 'بانتظار المراجعة'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9AA8BC]">الحد اليومي</span>
            <span className="ltr-num text-white">{formatYER(selectedAcc.dailyTransferLimit)} YER</span>
          </div>
        </div>

        {/* KYC Images Preview */}
        {(selectedAcc.idFrontData || selectedAcc.idBackData) && (
          <div className="card-surface p-4 space-y-2.5">
            <p className="text-sm font-bold text-[#ffd97d]">معاينة مستندات التوثيق</p>
            <div className="grid grid-cols-2 gap-2.5">
              {selectedAcc.idFrontData && (
                <img src={selectedAcc.idFrontData} alt="الهوية الأمامية" className="w-full h-28 object-cover rounded-xl border border-white/10" />
              )}
              {selectedAcc.idBackData && (
                <img src={selectedAcc.idBackData} alt="الهوية الخلفية" className="w-full h-28 object-cover rounded-xl border border-white/10" />
              )}
            </div>
          </div>
        )}

        {/* Activate & Send Activation Code Only via WhatsApp */}
        <div className="card-surface p-4 space-y-3">
          <p className="text-sm font-bold text-[#22c55e]">تفعيل الحساب (كود التفعيل فقط)</p>
          <input
            type="text"
            dir="ltr"
            value={actCodeInput}
            onChange={(e) => setActCodeInput(e.target.value)}
            placeholder="اتركه فارغاً لتوليد ACT-XXXXXX تلقائياً"
            className="input-navy ltr-num w-full px-3 text-sm"
          />
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => {
              const codeToUse = actCodeInput.trim() || generateActivationCode();
              setActCodeInput(codeToUse);
              void runAction(() => adminActivateAccount(selectedAcc, codeToUse), 'تم تفعيل الحساب بنجاح.');
            }}
            className="btn-gold w-full"
          >
            تفعيل الحساب
          </button>
          <a
            href={toWhatsAppUrl(selectedAcc.phone, waActivationMsg)}
            target="_blank"
            rel="noreferrer"
            className="btn-outline-gold w-full flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            <span>إرسال كود التفعيل فقط عبر واتساب</span>
          </a>
        </div>

        {/* Request KYC Re-upload */}
        <div className="card-surface p-4 space-y-2.5">
          <p className="text-sm font-bold text-[#f59e0b]">طلب إعادة رفع المستندات</p>
          <input
            type="text"
            value={reuploadReason}
            onChange={(e) => setReuploadReason(e.target.value)}
            placeholder="سبب الرفض أو الملاحظة للعميل"
            className="input-navy w-full px-3 text-sm"
          />
          <button
            type="button"
            disabled={actionBusy}
            onClick={() =>
              runAction(
                () => adminRequestKycReupload(selectedAcc, reuploadReason),
                'تم إرسال طلب إعادة رفع المستندات.',
              )
            }
            className="w-full h-11 rounded-xl border border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#f59e0b] text-xs font-bold"
          >
            طلب إعادة رفع المستندات
          </button>
        </div>

        {/* Direct Balance Top-up */}
        <div className="card-surface p-4 space-y-2.5">
          <p className="text-sm font-bold text-[#ffd97d]">تغذية رصيد مباشرة</p>
          <div className="flex gap-2">
            <input
              type="number"
              inputMode="decimal"
              dir="ltr"
              value={directTopupAmt}
              onChange={(e) => setDirectTopupAmt(e.target.value)}
              placeholder="المبلغ YER"
              className="input-navy ltr-num flex-1 px-3 text-sm"
            />
            <button
              type="button"
              disabled={actionBusy || Number(directTopupAmt) <= 0}
              onClick={() =>
                runAction(async () => {
                  await adminDirectTopup(selectedAcc, Number(directTopupAmt));
                  setDirectTopupAmt('');
                }, 'تمت تغذية المحفظة بنجاح.')
              }
              className="btn-gold px-5 h-[50px]"
            >
              تغذية
            </button>
          </div>
        </div>

        {/* Daily transfer limit */}
        <div className="card-surface p-4 space-y-2.5">
          <p className="text-sm font-bold text-white">تعديل الحد اليومي</p>
          <div className="flex gap-2">
            <input
              type="number"
              dir="ltr"
              value={dailyLimitInput}
              onChange={(e) => setDailyLimitInput(e.target.value)}
              placeholder={String(selectedAcc.dailyTransferLimit)}
              className="input-navy ltr-num flex-1 px-3 text-sm"
            />
            <button
              type="button"
              disabled={actionBusy || !dailyLimitInput}
              onClick={() =>
                runAction(async () => {
                  await adminUpdateDailyLimit(selectedAcc, Number(dailyLimitInput));
                  setDailyLimitInput('');
                }, 'تم تحديث الحد اليومي.')
              }
              className="btn-outline-gold px-5 h-[50px]"
            >
              حفظ
            </button>
          </div>
        </div>

        {/* Unlock PIN & Block/Unblock */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => runAction(() => adminUnlockAccountPin(selectedAcc), 'تم فك قفل PIN.')}
            className="h-12 rounded-xl border border-[#22c55e]/40 bg-[#22c55e]/12 text-[#22c55e] text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Unlock className="w-4 h-4" />
            <span>فك قفل PIN</span>
          </button>
          <button
            type="button"
            disabled={actionBusy}
            onClick={() =>
              runAction(
                () => adminToggleAccountBlock(selectedAcc, !selectedAcc.isBlocked),
                selectedAcc.isBlocked ? 'تم إلغاء حظر الحساب.' : 'تم حظر الحساب.',
              )
            }
            className="h-12 rounded-xl border border-[#ef4444]/40 bg-[#ef4444]/12 text-[#ef4444] text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Ban className="w-4 h-4" />
            <span>{selectedAcc.isBlocked ? 'إلغاء الحظر' : 'حظر الحساب'}</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================
  // 4.2 Admin Dashboard Main View
  // =========================================================
  return (
    <div className="p-4 pb-24 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <BrandLogo size="sm" />
          <div>
            <h1 className="text-[17px] font-bold text-[#e6c36e] leading-tight">لوحة الإدارة</h1>
            <p className="text-[11px] text-[#9AA8BC]">المقبولي أونلاين</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void refreshDashboard()}
            aria-label="تحديث البيانات"
            className="w-10 h-10 rounded-xl bg-white/5 text-[#ffd97d] flex items-center justify-center"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onBackToApp}
            className="h-10 px-3 rounded-xl border border-[#ffd97d]/30 text-[#ffd97d] text-xs font-bold"
          >
            التطبيق
          </button>
        </div>
      </div>

      {/* 5 Counters in 2 Rows */}
      <div className="space-y-2.5">
        {/* Row 1: 2 Counters */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="card-surface p-3.5 space-y-1">
            <p className="text-[11px] text-[#9AA8BC]">إجمالي الأرصدة المتداولة</p>
            <p className="ltr-num text-[18px] font-bold text-[#ffd97d] leading-tight">
              {formatYER(kpis.totalBalance)}
            </p>
            <p className="text-[10px] text-[#e6c36e]">YER</p>
          </div>
          <div className="card-surface p-3.5 space-y-1">
            <p className="text-[11px] text-[#9AA8BC]">الحسابات / النقاط</p>
            <p className="ltr-num text-[22px] font-bold text-white leading-tight">
              {kpis.totalAccounts}
            </p>
            <p className="text-[10px] text-[#9AA8BC]">حساب مسجل</p>
          </div>
        </div>

        {/* Row 2: 3 Counters */}
        <div className="grid grid-cols-3 gap-2">
          <div className="card-surface p-3 space-y-1">
            <p className="text-[10px] text-[#9AA8BC]">الطلبات المعلقة</p>
            <p
              className={`ltr-num text-[20px] font-bold leading-tight ${
                kpis.pendingOrdersCount > 5 ? 'text-[#ef4444]' : 'text-[#f59e0b]'
              }`}
            >
              {kpis.pendingOrdersCount}
            </p>
          </div>
          <div className="card-surface p-3 space-y-1">
            <p className="text-[10px] text-[#9AA8BC]">نقاط الحساب</p>
            <p className="ltr-num text-[20px] font-bold text-[#22c55e] leading-tight">
              {kpis.pointsCount}
            </p>
          </div>
          <div className="card-surface p-3 space-y-1">
            <p className="text-[10px] text-[#9AA8BC]">تغذيات اليوم</p>
            <p className="ltr-num text-[14px] font-bold text-[#22c55e] leading-tight break-all">
              {formatYER(kpis.todayTopups)}
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <p className="text-xs text-[#22c55e] bg-[#22c55e]/10 border border-[#22c55e]/30 rounded-xl px-3 py-2.5">{feedback}</p>
      )}
      {dashError && (
        <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">{dashError}</p>
      )}

      {/* TAB 1: Live Orders & Top-up Requests */}
      {tab === 'orders' && (
        <div className="space-y-4">
          {/* Pending Top-up Requests */}
          {topupRequests.filter((r) => r.status === 'pending').length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-[14px] font-bold text-[#ffd97d]">طلبات التغذية البنكية</h2>
              {topupRequests
                .filter((r) => r.status === 'pending')
                .map((req) => (
                  <div key={req.id} className="card-surface p-4 space-y-3">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <p className="text-sm font-bold text-white">{req.customerName}</p>
                        <p className="text-xs text-[#9AA8BC]">
                          <span className="ltr-num text-[#ffd97d]">{req.customerCode}</span> · {req.bankName}
                        </p>
                      </div>
                      <span className="ltr-num text-[15px] font-bold text-[#22c55e]">
                        {formatYER(req.amount)} YER
                      </span>
                    </div>
                    {req.referenceNo && (
                      <p className="text-xs text-[#9AA8BC]">
                        رقم الإشعار: <span className="ltr-num text-white">{req.referenceNo}</span>
                      </p>
                    )}
                    {req.receiptData && (
                      <img src={req.receiptData} alt="إشعار التحويل" className="w-full h-36 object-cover rounded-xl border border-white/10" />
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          runAction(() => adminApproveTopupRequest(req), 'تم اعتماد التغذية وإضافة الرصيد.')
                        }
                        className="h-11 rounded-xl bg-[#22c55e] text-[#071222] text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>اعتماد وإضافة</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => runAction(() => adminRejectTopupRequest(req), 'تم رفض طلب التغذية.')}
                        className="h-11 rounded-xl bg-[#ef4444]/15 border border-[#ef4444]/40 text-[#ef4444] text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>رفض</span>
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}

          {/* Live Service Orders */}
          <div className="space-y-2.5">
            <h2 className="text-[14px] font-bold text-[#e6c36e]">الطلبات الحية</h2>
            {orders.length === 0 ? (
              <div className="card-surface-soft p-5 text-center text-sm text-[#9AA8BC]">
                لا توجد طلبات مسجلة حالياً.
              </div>
            ) : (
              orders.map((order) => (
                <div key={order.id} className="card-surface p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="ltr-num text-xs text-[#ffd97d] font-bold">{order.orderRef}</span>
                    <span
                      className={`text-[11px] font-bold ${
                        order.status === 'pending'
                          ? 'text-[#f59e0b]'
                          : order.status === 'completed'
                            ? 'text-[#22c55e]'
                            : 'text-[#ef4444]'
                      }`}
                    >
                      {order.status === 'pending' ? 'قيد التنفيذ' : order.status === 'completed' ? 'ناجح' : 'مرفوض'}
                    </span>
                  </div>
                  <div className="space-y-0.5 text-[13px]">
                    <p className="font-bold text-white">{order.customerName}</p>
                    <p className="text-[#9AA8BC]">{order.serviceName} — {order.packageName}</p>
                    <div className="flex justify-between items-center pt-1">
                      <span className="ltr-num text-xs text-[#ffd97d]">{order.target}</span>
                      <span className="ltr-num text-sm font-bold text-white">{formatYER(order.amount)} YER</span>
                    </div>
                  </div>

                  {order.status === 'pending' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => runAction(() => adminApproveOrder(order), 'تم تنفيذ الطلب بنجاح.')}
                        className="h-11 rounded-xl bg-[#22c55e] text-[#071222] text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>قبول / تنفيذ</span>
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          runAction(
                            () => adminRejectAndRefundOrder(order),
                            order.paymentMethod === 'wallet'
                              ? 'تم رفض الطلب واسترجاع المبلغ للعميل تلقائياً.'
                              : 'تم رفض الطلب.',
                          )
                        }
                        className="h-11 rounded-xl bg-[#ef4444]/15 border border-[#ef4444]/40 text-[#ef4444] text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>رفض</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Accounts */}
      {tab === 'accounts' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#9AA8BC] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={accSearch}
              onChange={(e) => setAccSearch(e.target.value)}
              placeholder="ابحث بالاسم أو الهاتف أو MQB-..."
              className="input-navy w-full pr-10 pl-4 text-sm"
            />
          </div>

          {filteredAccounts.length === 0 ? (
            <div className="card-surface-soft p-5 text-center text-sm text-[#9AA8BC]">
              لا توجد حسابات مطابقة للبحث.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredAccounts.map((acc) => {
                const bal = wallets[acc.id]?.balance || 0;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setFeedback('');
                      setDashError('');
                      setActCodeInput('');
                      setDailyLimitInput(String(acc.dailyTransferLimit));
                      setSelectedAcc(acc);
                    }}
                    className="w-full card-surface p-4 text-right space-y-1.5 hover:border-[#ffd97d]/45 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[14px] font-bold text-white truncate">{acc.fullName}</p>
                      <span className="ltr-num text-[13px] font-bold text-[#ffd97d] shrink-0">
                        {formatYER(bal)} YER
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#9AA8BC]">
                      <span>
                        <span className="ltr-num text-white/90">{acc.code}</span> · {ACCOUNT_TYPE_LABELS[acc.accountType]}
                        {acc.activityName ? ` · ${acc.activityName}` : ''}
                      </span>
                      <span
                        className={`font-bold ${
                          acc.isBlocked
                            ? 'text-[#ef4444]'
                            : acc.kycStatus === 'approved'
                              ? 'text-[#22c55e]'
                              : acc.kycStatus === 'rejected'
                                ? 'text-[#ef4444]'
                                : 'text-[#f59e0b]'
                        }`}
                      >
                        {acc.isBlocked
                          ? 'محظور'
                          : acc.kycStatus === 'approved'
                            ? 'مفعّل'
                            : acc.kycStatus === 'rejected'
                              ? 'مرفوض'
                              : 'معلق'}
                      </span>
                    </div>
                    {acc.city && (
                      <p className="text-[11px] text-[#9AA8BC]/75">
                        {[acc.city, acc.district, acc.address].filter(Boolean).join(' - ')}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: + Quick Add Account / Point */}
      {tab === 'add' && (
        <div className="space-y-4">
          {qaResult && (
            <div className="card-surface p-4 border-[#22c55e]/45 space-y-3">
              <div className="flex items-center gap-2 text-[#22c55e]">
                <KeyRound className="w-5 h-5" />
                <p className="text-sm font-bold">تم إنشاء الحساب بنجاح</p>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#9AA8BC]">كود الحساب</span>
                  <span className="ltr-num text-[#ffd97d] font-bold">{qaResult.code}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9AA8BC]">كود التفعيل (يُرسل وحده)</span>
                  <span className="ltr-num text-[#22c55e] font-bold">{qaResult.activationCode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#9AA8BC]">كلمة المرور المؤقتة (تُسلّم منفصلة)</span>
                  <span className="ltr-num text-white">{qaResult.tempPassword}</span>
                </div>
              </div>
              <a
                href={toWhatsAppUrl(
                  qaResult.phone,
                  `أهلاً ${qaResult.name}، كود تفعيل حسابك (${qaResult.code}) في المقبولي أونلاين هو:\n${qaResult.activationCode}`,
                )}
                target="_blank"
                rel="noreferrer"
                className="btn-gold w-full flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>فتح واتساب وإرسال كود التفعيل فقط</span>
              </a>
            </div>
          )}

          <form onSubmit={handleQuickAdd} className="card-surface p-4 space-y-3.5">
            <h2 className="text-[15px] font-bold text-[#e6c36e]">إضافة حساب / نقطة سريعة</h2>
            <input
              type="text"
              required
              value={qaName}
              onChange={(e) => setQaName(e.target.value)}
              placeholder="الاسم الكامل"
              className="input-navy w-full px-3.5 text-sm"
            />
            <input
              type="tel"
              dir="ltr"
              required
              maxLength={9}
              value={qaPhone}
              onChange={(e) => setQaPhone(e.target.value.replace(/\D/g, '').slice(0, 9))}
              placeholder="رقم الهاتف اليمني (77XXXXXXX)"
              className="input-navy ltr-num w-full px-3.5 text-sm"
            />
            <select
              value={qaType}
              onChange={(e) => setQaType(e.target.value as AccountType)}
              className="input-navy w-full px-3 text-sm"
            >
              <option value="point" className="bg-[#071222]">نقطة حساب</option>
              <option value="merchant" className="bg-[#071222]">تاجر</option>
              <option value="agent" className="bg-[#071222]">وكيل</option>
              <option value="user" className="bg-[#071222]">مستخدم</option>
            </select>
            {(qaType === 'point' || qaType === 'merchant') && (
              <>
                <select
                  value={qaActivity}
                  onChange={(e) => setQaActivity(e.target.value)}
                  className="input-navy w-full px-3 text-sm"
                >
                  {ACTIVITY_TYPES.map((t) => (
                    <option key={t} value={t} className="bg-[#071222]">{t}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={qaActivityName}
                  onChange={(e) => setQaActivityName(e.target.value)}
                  placeholder="اسم المحل / النشاط (اختياري)"
                  className="input-navy w-full px-3.5 text-sm"
                />
                <select
                  value={qaCity}
                  onChange={(e) => setQaCity(e.target.value)}
                  className="input-navy w-full px-3 text-sm"
                >
                  {YEMEN_CITIES.map((c) => (
                    <option key={c} value={c} className="bg-[#071222]">{c}</option>
                  ))}
                </select>
              </>
            )}
            <input
              type="number"
              inputMode="decimal"
              dir="ltr"
              min="0"
              step="any"
              value={qaOpeningBal}
              onChange={(e) => setQaOpeningBal(e.target.value)}
              placeholder="رصيد افتتاحي اختياري (YER)"
              className="input-navy ltr-num w-full px-3.5 text-sm"
            />
            <button type="submit" disabled={actionBusy} className="btn-gold w-full">
              {actionBusy ? 'جاري الإنشاء...' : 'إنشاء الحساب'}
            </button>
          </form>
        </div>
      )}

      {/* Fixed Bottom 3 Admin Tabs */}
      <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] z-40 bg-[#071222]/95 backdrop-blur-md border-t border-[#ffd97d]/20 grid grid-cols-3 h-[66px]">
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold ${
            tab === 'orders' ? 'text-[#ffd97d]' : 'text-[#9AA8BC]'
          }`}
        >
          <ListChecks className="w-5 h-5" />
          <span>الطلبات الحية</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('accounts')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold ${
            tab === 'accounts' ? 'text-[#ffd97d]' : 'text-[#9AA8BC]'
          }`}
        >
          <Users className="w-5 h-5" />
          <span>الحسابات</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('add')}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold ${
            tab === 'add' ? 'text-[#ffd97d]' : 'text-[#9AA8BC]'
          }`}
        >
          <PlusCircle className="w-5 h-5" />
          <span>إضافة / نقطة</span>
        </button>
      </nav>
    </div>
  );
}
