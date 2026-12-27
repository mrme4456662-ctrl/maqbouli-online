import { useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  FileUp,
  KeyRound,
  Lock,
  LogOut,
  Shield,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { ACCOUNT_TYPE_LABELS } from '../data/catalog';
import {
  changeAccountPassword,
  markNotificationRead,
  resubmitKycDocs,
  updateAccountPin,
} from '../lib/api';
import { compressImageToDataUrl, formatDateTimeAr, formatYER } from '../lib/crypto';
import type { Account, AppNotification, IdType, Wallet } from '../types/app';

interface AccountScreenProps {
  account: Account;
  wallet: Wallet | null;
  isAdmin: boolean;
  onAccountUpdated: (acc: Account) => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
  initialKycModal?: boolean;
}

export function AccountScreen({
  account,
  wallet,
  isAdmin,
  onAccountUpdated,
  onOpenAdmin,
  onLogout,
  initialKycModal = false,
}: AccountScreenProps) {
  const [modal, setModal] = useState<'none' | 'password' | 'pin' | 'kyc'>(
    initialKycModal ? 'kyc' : 'none',
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Password form
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');

  // PIN form
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');

  // KYC form
  const [idType, setIdType] = useState<IdType>(account.idType || 'national_id');
  const [idNumber, setIdNumber] = useState(account.idNumber || '');
  const [idFrontData, setIdFrontData] = useState(account.idFrontData || '');
  const [idBackData, setIdBackData] = useState(account.idBackData || '');

  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      await changeAccountPassword(account, oldPass, newPass);
      setMsg('تم تغيير كلمة المرور بنجاح.');
      setOldPass('');
      setNewPass('');
      setModal('none');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'تعذر تغيير كلمة المرور.');
    } finally {
      setBusy(false);
    }
  };

  const handlePinSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      await updateAccountPin(account, currentPin, newPin);
      setMsg('تم تحديث رمز PIN بنجاح.');
      setCurrentPin('');
      setNewPin('');
      onAccountUpdated({ ...account, hasPin: true, pinFailedAttempts: 0, pinLockedUntil: 0 });
      setModal('none');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'تعذر تحديث PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    setBusy(true);
    try {
      await resubmitKycDocs(account, idType, idNumber, idFrontData, idBackData);
      onAccountUpdated({
        ...account,
        idType,
        idNumber,
        idFrontData,
        idBackData,
        kycStatus: 'pending',
        kycRejectReason: '',
      });
      setMsg('تمت إعادة رفع المستندات وإرسالها للمراجعة.');
      setModal('none');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'تعذر رفع المستندات.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 pb-24 space-y-4">
      <div className="card-surface p-5 flex items-center gap-3.5">
        <BrandLogo size="md" />
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-[18px] font-bold text-white truncate">{account.fullName}</h1>
          <p className="ltr-num text-sm font-bold text-[#ffd97d]">{account.code}</p>
          <p className="text-xs text-[#9AA8BC]">
            {ACCOUNT_TYPE_LABELS[account.accountType]} ·{' '}
            <span className="ltr-num">{account.phone}</span>
          </p>
        </div>
      </div>

      {/* Summary totals */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="card-surface p-3.5 space-y-1">
          <p className="text-xs text-[#9AA8BC]">إجمالي تحويلاتي</p>
          <p className="ltr-num text-[17px] font-bold text-[#ffd97d]">
            {formatYER(wallet?.totalTransfers || 0)}
          </p>
          <p className="text-[10px] text-[#9AA8BC]">ريال يمني</p>
        </div>
        <div className="card-surface p-3.5 space-y-1">
          <p className="text-xs text-[#9AA8BC]">إجمالي مشترياتي</p>
          <p className="ltr-num text-[17px] font-bold text-[#22c55e]">
            {formatYER(wallet?.totalPurchases || 0)}
          </p>
          <p className="text-[10px] text-[#9AA8BC]">ريال يمني</p>
        </div>
      </div>

      {/* Profile info */}
      <div className="card-surface p-4 space-y-2.5 text-[13px]">
        <div className="flex justify-between">
          <span className="text-[#9AA8BC]">نوع الحساب</span>
          <span className="text-white font-bold">{ACCOUNT_TYPE_LABELS[account.accountType]}</span>
        </div>
        {account.activityName && (
          <div className="flex justify-between">
            <span className="text-[#9AA8BC]">النشاط التجاري</span>
            <span className="text-white">{account.activityName} ({account.activityType || 'عام'})</span>
          </div>
        )}
        {(account.city || account.address) && (
          <div className="flex justify-between">
            <span className="text-[#9AA8BC]">العنوان</span>
            <span className="text-white text-left">
              {[account.city, account.district, account.address].filter(Boolean).join(' - ')}
            </span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-[#9AA8BC]">الحد اليومي</span>
          <span className="ltr-num text-[#ffd97d] font-bold">
            {formatYER(account.dailyTransferLimit)} YER
          </span>
        </div>
      </div>

      {msg && (
        <p className="text-xs text-[#22c55e] bg-[#22c55e]/10 border border-[#22c55e]/30 rounded-xl px-3 py-2.5">
          {msg}
        </p>
      )}
      {err && modal === 'none' && (
        <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
          {err}
        </p>
      )}

      {/* Actions */}
      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => {
            setErr('');
            setModal('password');
          }}
          className="btn-outline-gold w-full flex items-center justify-center gap-2"
        >
          <KeyRound className="w-4 h-4" />
          <span>تغيير كلمة المرور</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setErr('');
            setModal('pin');
          }}
          className="btn-outline-gold w-full flex items-center justify-center gap-2"
        >
          <Lock className="w-4 h-4" />
          <span>{account.hasPin ? 'تغيير PIN المحفظة' : 'تعيين PIN المحفظة'}</span>
        </button>

        {(account.kycStatus === 'rejected' || account.kycStatus === 'reupload') && (
          <button
            type="button"
            onClick={() => {
              setErr('');
              setModal('kyc');
            }}
            className="btn-gold w-full flex items-center justify-center gap-2"
          >
            <FileUp className="w-4 h-4" />
            <span>إعادة رفع مستندات التوثيق</span>
          </button>
        )}

        {isAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="btn-gold w-full flex items-center justify-center gap-2"
          >
            <Shield className="w-4 h-4" />
            <span>فتح لوحة الإدارة</span>
          </button>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="w-full h-[52px] rounded-[14px] border border-[#ef4444]/40 bg-[#ef4444]/10 text-[#ef4444] font-bold flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>

      {/* Password Modal */}
      {modal === 'password' && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handlePasswordSave}
            className="w-full max-w-[440px] phone-canvas-bg border border-[#ffd97d]/30 rounded-t-[24px] sm:rounded-[20px] p-5 space-y-4 animate-sheet-up"
          >
            <h3 className="text-lg font-bold text-[#e6c36e]">تغيير كلمة المرور</h3>
            <input
              type="password"
              dir="ltr"
              required
              value={oldPass}
              onChange={(e) => setOldPass(e.target.value)}
              placeholder="كلمة المرور الحالية"
              className="input-navy ltr-num w-full px-4"
            />
            <input
              type="password"
              dir="ltr"
              required
              value={newPass}
              onChange={(e) => setNewPass(e.target.value)}
              placeholder="كلمة المرور الجديدة (6 أحرف+)"
              className="input-navy ltr-num w-full px-4"
            />
            {err && <p className="text-xs text-[#ef4444]">{err}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setModal('none')} className="btn-outline-gold w-full">
                إلغاء
              </button>
              <button type="submit" disabled={busy} className="btn-gold w-full">
                {busy ? 'جاري الحفظ...' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PIN Modal */}
      {modal === 'pin' && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handlePinSave}
            className="w-full max-w-[440px] phone-canvas-bg border border-[#ffd97d]/30 rounded-t-[24px] sm:rounded-[20px] p-5 space-y-4 animate-sheet-up"
          >
            <h3 className="text-lg font-bold text-[#e6c36e]">
              {account.hasPin ? 'تغيير PIN المحفظة' : 'تعيين PIN المحفظة'}
            </h3>
            {account.hasPin && (
              <input
                type="password"
                inputMode="numeric"
                dir="ltr"
                maxLength={6}
                required
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="رمز PIN الحالي"
                className="input-navy ltr-num w-full px-4 text-center tracking-[0.4em]"
              />
            )}
            <input
              type="password"
              inputMode="numeric"
              dir="ltr"
              maxLength={6}
              required
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="رمز PIN الجديد (4 أو 6 أرقام)"
              className="input-navy ltr-num w-full px-4 text-center tracking-[0.4em]"
            />
            {err && <p className="text-xs text-[#ef4444]">{err}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setModal('none')} className="btn-outline-gold w-full">
                إلغاء
              </button>
              <button type="submit" disabled={busy} className="btn-gold w-full">
                {busy ? 'جاري الحفظ...' : 'حفظ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* KYC Re-upload Modal */}
      {modal === 'kyc' && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleKycSubmit}
            className="w-full max-w-[440px] phone-canvas-bg border border-[#ffd97d]/30 rounded-t-[24px] sm:rounded-[20px] p-5 space-y-4 animate-sheet-up max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-[#e6c36e]">إعادة رفع مستندات التوثيق</h3>
            <select
              value={idType}
              onChange={(e) => setIdType(e.target.value as IdType)}
              className="input-navy w-full px-3 text-sm"
            >
              <option value="national_id" className="bg-[#071222]">بطاقة شخصية</option>
              <option value="passport" className="bg-[#071222]">جواز سفر</option>
              <option value="license" className="bg-[#071222]">رخصة قيادة</option>
            </select>
            <input
              type="text"
              dir="ltr"
              required
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              placeholder="رقم الهوية"
              className="input-navy ltr-num w-full px-3"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <label className="cursor-pointer border border-dashed border-[#ffd97d]/40 rounded-xl p-3 text-center">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setIdFrontData(await compressImageToDataUrl(f, 850, 0.6));
                  }}
                />
                {idFrontData ? (
                  <img src={idFrontData} alt="أمامية" className="w-full h-20 object-cover rounded-lg" />
                ) : (
                  <span className="text-xs text-[#ffd97d]">صورة أمامية</span>
                )}
              </label>
              <label className="cursor-pointer border border-dashed border-[#ffd97d]/40 rounded-xl p-3 text-center">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setIdBackData(await compressImageToDataUrl(f, 850, 0.6));
                  }}
                />
                {idBackData ? (
                  <img src={idBackData} alt="خلفية" className="w-full h-20 object-cover rounded-lg" />
                ) : (
                  <span className="text-xs text-[#ffd97d]">صورة خلفية</span>
                )}
              </label>
            </div>
            {err && <p className="text-xs text-[#ef4444]">{err}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setModal('none')} className="btn-outline-gold w-full">
                إلغاء
              </button>
              <button type="submit" disabled={busy} className="btn-gold w-full">
                {busy ? 'جاري الإرسال...' : 'إرسال'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

interface NotificationsScreenProps {
  notifications: AppNotification[];
  onBack: () => void;
}

export function NotificationsScreen({ notifications, onBack }: NotificationsScreenProps) {
  const handleMarkRead = async (n: AppNotification) => {
    if (!n.id || n.isRead) return;
    await markNotificationRead(n.id);
  };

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
        <h1 className="text-[19px] font-bold text-[#e6c36e]">الإشعارات</h1>
      </div>

      {notifications.length === 0 ? (
        <div className="card-surface-soft p-6 text-center text-sm text-[#9AA8BC] space-y-2">
          <Bell className="w-6 h-6 mx-auto text-[#ffd97d]/60" />
          <p>لا توجد إشعارات جديدة حالياً.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => handleMarkRead(n)}
              className={`w-full card-surface p-4 text-right space-y-1 ${
                !n.isRead ? 'border-[#ffd97d]/50' : 'opacity-80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[14px] font-bold text-white">{n.title}</p>
                {n.isRead && <CheckCircle2 className="w-4 h-4 text-[#22c55e] shrink-0" />}
              </div>
              <p className="text-xs text-[#9AA8BC] leading-relaxed">{n.body}</p>
              <p className="text-[11px] text-[#9AA8BC]/70">{formatDateTimeAr(n.createdAt)}</p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
