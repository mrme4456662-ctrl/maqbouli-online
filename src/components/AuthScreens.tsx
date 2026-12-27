import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileUp,
  KeyRound,
  Lock,
  LogOut,
  MessageCircle,
  ShieldCheck,
  Store,
  UserPlus,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import {
  ACCOUNT_TYPE_LABELS,
  ACTIVITY_TYPES,
  SUPPORT_WHATSAPP_PHONE,
  YEMEN_CITIES,
} from '../data/catalog';
import {
  changeAccountPassword,
  getAccountByLoginIdentifier,
  isUserAdminEmail,
  registerAccount,
} from '../lib/api';
import {
  compressImageToDataUrl,
  isValidYemenPhone,
  normalizeYemenPhone,
  toWesternDigits,
  toWhatsAppUrl,
  verifySecret,
} from '../lib/crypto';
import { signInDirectPhoneSession, signInWithGoogle, signOutUser } from '../lib/firebase';
import type { Account, AccountType, IdType } from '../types/app';

interface AuthScreensProps {
  firebaseUser: User | null;
  existingAccount: Account | null;
  supportWhatsapp?: string;
  onAuthenticated: (account: Account) => void;
  onOpenAdmin: () => void;
}

export function AuthScreens({
  firebaseUser,
  existingAccount,
  supportWhatsapp,
  onAuthenticated,
  onOpenAdmin,
}: AuthScreensProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Register fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('user');
  const [regPassword, setRegPassword] = useState('');
  const [regPin, setRegPin] = useState('');
  const [activityType, setActivityType] = useState(ACTIVITY_TYPES[0]);
  const [activityName, setActivityName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState(YEMEN_CITIES[0]);
  const [district, setDistrict] = useState('');
  const [idType, setIdType] = useState<IdType>('national_id');
  const [idNumber, setIdNumber] = useState('');
  const [idFrontData, setIdFrontData] = useState('');
  const [idBackData, setIdBackData] = useState('');

  const showBusinessSection = accountType === 'point' || accountType === 'merchant';
  const isAdmin = isUserAdminEmail(firebaseUser?.email);

  const handleGoogleSignIn = async () => {
    setError('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول بحساب Google.');
    } finally {
      setBusy(false);
    }
  };

  const handleDirectPhoneSignIn = async () => {
    setError('');
    setBusy(true);
    try {
      await signInDirectPhoneSession();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر بدء جلسة الدخول المباشر.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!firebaseUser) {
      setError('يرجى التحقق بحساب Google أو الدخول المباشر برقم الهاتف أولاً.');
      return;
    }
    const cleanId = toWesternDigits(identifier).trim();
    const cleanPass = loginPassword;
    if (!cleanId || !cleanPass.trim()) {
      setError('يرجى إدخال رقم الهاتف أو كود MQB وكلمة المرور.');
      return;
    }
    setBusy(true);
    try {
      const account = await getAccountByLoginIdentifier(cleanId);
      if (!account) {
        setError('لم يتم العثور على حساب بهذا الرقم أو الكود. تحقق من الرقم أو أنشئ حساباً جديداً.');
        return;
      }
      const ok = await verifySecret(cleanPass, account.passwordHash);
      if (!ok) {
        setError('كلمة المرور غير صحيحة. تأكد من الأحرف الكبيرة والصغيرة أو تواصل مع الدعم.');
        return;
      }
      onAuthenticated(account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (file: File | undefined, side: 'front' | 'back') => {
    if (!file) return;
    setError('');
    try {
      const compressed = await compressImageToDataUrl(file, 850, 0.62);
      if (side === 'front') setIdFrontData(compressed);
      else setIdBackData(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر معالجة صورة الهوية.');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!firebaseUser) {
      setError('يرجى المتابعة بحساب Google أولاً.');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('أدخل الاسم الكامل بشكل صحيح.');
      return;
    }
    const cleanPhone = normalizeYemenPhone(phone);
    const cleanPin = toWesternDigits(regPin).trim();
    const cleanIdNum = toWesternDigits(idNumber).trim();
    if (!isValidYemenPhone(cleanPhone)) {
      setError('رقم الهاتف يجب أن يكون 9 أرقام يبدأ بـ 77 أو 73 أو 71 أو 70.');
      return;
    }
    if (regPassword.trim().length < 6) {
      setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
      return;
    }
    if (!/^\d{4}(\d{2})?$/.test(cleanPin)) {
      setError('رمز PIN المحفظة يجب أن يكون 4 أو 6 أرقام.');
      return;
    }
    if (!cleanIdNum) {
      setError('يرجى إدخال رقم الهوية.');
      return;
    }
    setBusy(true);
    try {
      const { account } = await registerAccount({
        fullName,
        phone: cleanPhone,
        password: regPassword,
        pin: cleanPin,
        accountType,
        activityType: showBusinessSection ? activityType : '',
        activityName: showBusinessSection ? activityName : '',
        address: showBusinessSection ? address : '',
        city: showBusinessSection ? city : '',
        district: showBusinessSection ? district : '',
        idType,
        idNumber: cleanIdNum,
        idFrontData,
        idBackData,
      });
      onAuthenticated(account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر فتح الحساب.');
    } finally {
      setBusy(false);
    }
  };

  // Unauthenticated Firebase gate screen (styled identically to 3.1 Login)
  if (!firebaseUser) {
    return (
      <div className="min-h-full flex flex-col justify-between p-6">
        <div className="flex-1 flex flex-col justify-center items-center text-center space-y-6 py-8">
          <BrandLogo size="lg" />
          <div className="space-y-2">
            <h1 className="text-[22px] font-extrabold text-[#e6c36e] tracking-tight">
              المقبولي أونلاين
            </h1>
            <p className="text-[15px] text-white font-medium">
              أهلاً بك في المقبولي أونلاين
            </p>
            <p className="text-[13px] text-[#9AA8BC] max-w-[300px] leading-relaxed">
              محفظة إلكترونية ونظام سداد وشبكة نقاط حساب موثوقة في اليمن
            </p>
          </div>

          <div className="w-full card-surface p-5 space-y-4 text-right">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#e6c36e]/15 text-[#ffd97d] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-[14px] font-bold text-white">تأمين الجلسة أولاً</h2>
                <p className="text-[12px] text-[#9AA8BC] leading-relaxed">
                  قم بتسجيل الدخول الآمن عبر حساب Google لحماية محفظتك ومزامنة رصيدك مباشرة مع قاعدة البيانات.
                </p>
              </div>
            </div>

            {error && (
              <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="btn-gold w-full flex items-center justify-center gap-2.5"
            >
              <Lock className="w-4 h-4" />
              <span>{busy ? 'جاري التحقق...' : 'المتابعة بحساب Google'}</span>
            </button>

            <div className="relative flex items-center justify-center py-0.5">
              <div className="w-full border-t border-white/10" />
              <span className="px-3 text-[11px] text-[#9AA8BC] bg-[#0b1b30] shrink-0">أو</span>
              <div className="w-full border-t border-white/10" />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleDirectPhoneSignIn}
              className="btn-outline-gold w-full flex items-center justify-center gap-2 text-[13px]"
            >
              <UserPlus className="w-4 h-4" />
              <span>الدخول المباشر برقم الهاتف (بدون Google)</span>
            </button>

            <p className="text-[11px] text-[#9AA8BC]/85 leading-relaxed text-center">
              حسابات الإدارة والموظفين تتطلب الدخول عبر Google الموثّق.
            </p>
          </div>
        </div>

        <p className="text-center text-[11px] text-[#9AA8BC]/80 pb-2">
          محفظة · سداد · نقاط حساب · ريال يمني YER
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-full p-5 space-y-5">
      {/* Header brand */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <BrandLogo size="sm" />
          <div>
            <p className="text-[15px] font-bold text-[#e6c36e] leading-tight">المقبولي أونلاين</p>
            <p className="text-[11px] text-[#9AA8BC] truncate max-w-[180px] ltr-num">
              {firebaseUser.isAnonymous ? 'جلسة هاتف مباشرة' : firebaseUser.email || 'جلسة موثقة'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="px-3 h-9 rounded-xl border border-[#ffd97d]/40 text-[#ffd97d] text-xs font-bold hover:bg-[#e6c36e]/10"
            >
              لوحة الإدارة
            </button>
          )}
          <button
            type="button"
            onClick={() => signOutUser()}
            aria-label="تسجيل الخروج"
            className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 text-[#9AA8BC] flex items-center justify-center"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mode 1: Login */}
      {mode === 'login' && (
        <div className="space-y-5 pt-2">
          <div className="text-center space-y-2 py-2">
            <h1 className="text-[22px] font-extrabold text-[#e6c36e]">أهلاً بك في المقبولي أونلاين</h1>
            <p className="text-[14px] text-[#9AA8BC]">سجّل دخولك برقم الهاتف أو كود الحساب</p>
          </div>

          {existingAccount && (
            <button
              type="button"
              onClick={() => onAuthenticated(existingAccount)}
              className="w-full card-surface p-4 flex items-center justify-between text-right hover:border-[#ffd97d]/45 transition-colors"
            >
              <div className="space-y-0.5">
                <p className="text-[13px] font-bold text-white">الدخول السريع إلى محفظتك</p>
                <p className="text-[12px] text-[#9AA8BC]">
                  {existingAccount.fullName} · <span className="ltr-num text-[#ffd97d]">{existingAccount.code}</span>
                </p>
              </div>
              <ArrowRight className="w-5 h-5 text-[#ffd97d] rotate-180 shrink-0" />
            </button>
          )}

          <form onSubmit={handleLogin} className="card-surface p-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-[13px] text-[#9AA8BC] block">رقم الهاتف أو MQB-XXXXX</label>
              <input
                type="text"
                dir="ltr"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="77XXXXXXX أو MQB-10001"
                className="input-navy ltr-num w-full px-4 text-[15px]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[13px] text-[#9AA8BC] block">كلمة المرور</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  dir="ltr"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-navy ltr-num w-full px-4 pl-12 text-[15px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label="إظهار أو إخفاء كلمة المرور"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-[#9AA8BC] hover:text-white"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="space-y-2 text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
                <p>{error}</p>
                {error.includes('مرتبط بمستخدم آخر') && (
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="text-[#ffd97d] font-bold underline block"
                  >
                    تبديل حساب Google / الخروج من الجلسة الحالية
                  </button>
                )}
              </div>
            )}

            <button type="submit" disabled={busy} className="btn-gold w-full">
              {busy ? 'جاري التحقق...' : 'دخول'}
            </button>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('forgot');
                }}
                className="text-[13px] text-[#9AA8BC] hover:text-[#ffd97d]"
              >
                نسيت كلمة المرور؟
              </button>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('register');
                }}
                className="text-[13px] font-bold text-[#ffd97d] hover:underline flex items-center gap-1"
              >
                <UserPlus className="w-4 h-4" />
                <span>فتح حساب جديد</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mode 2: Forgot Password */}
      {mode === 'forgot' && (
        <div className="card-surface p-5 space-y-4">
          <h2 className="text-[18px] font-bold text-[#e6c36e]">استعادة كلمة المرور</h2>
          <p className="text-[13px] text-[#9AA8BC] leading-relaxed">
            لحماية حسابك، تتم استعادة كلمة المرور عبر فريق الدعم الفني. سيتم التحقق من هويتك وإرسال إجراء الاستعادة الآمن، ولن يُطلب منك رمز PIN المحفظة أبداً.
          </p>
          <a
            href={toWhatsAppUrl(
              supportWhatsapp || SUPPORT_WHATSAPP_PHONE,
              `السلام عليكم، أحتاج مساعدة في استعادة كلمة المرور لحسابي في المقبولي أونلاين.\nالهاتف أو الكود: ${identifier || '—'}`,
            )}
            target="_blank"
            rel="noreferrer"
            className="btn-gold w-full flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            <span>التواصل عبر واتساب</span>
          </a>
          <button type="button" onClick={() => setMode('login')} className="btn-outline-gold w-full">
            العودة للدخول
          </button>
        </div>
      )}

      {/* Mode 3: Register / Point Account + KYC (3.2) */}
      {mode === 'register' && (
        <form onSubmit={handleRegister} className="space-y-4 pb-8">
          <div className="flex items-center justify-between">
            <h1 className="text-[20px] font-bold text-[#e6c36e]">فتح حساب / نقطة حساب</h1>
            <button
              type="button"
              onClick={() => {
                setError('');
                setMode('login');
              }}
              className="text-xs text-[#9AA8BC] hover:text-white"
            >
              لديك حساب؟ دخول
            </button>
          </div>

          {/* Section 1: Personal Data */}
          <div className="card-surface p-4 space-y-3.5">
            <h2 className="text-[14px] font-bold text-[#ffd97d]">1. البيانات الشخصية</h2>

            <div className="space-y-1">
              <label className="text-xs text-[#9AA8BC] block">الاسم الكامل</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="الاسم الرباعي كما في الهوية"
                className="input-navy w-full px-3.5 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#9AA8BC] block">رقم الهاتف اليمني (77 / 73 / 71 / 70)</label>
              <input
                type="tel"
                dir="ltr"
                required
                maxLength={9}
                value={phone}
                onChange={(e) => setPhone(toWesternDigits(e.target.value).replace(/\D/g, '').slice(0, 9))}
                placeholder="771234567"
                className="input-navy ltr-num w-full px-3.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#9AA8BC] block">نوع الحساب</label>
              <div className="grid grid-cols-2 gap-2">
                {(['user', 'agent', 'merchant', 'point'] as AccountType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setAccountType(type)}
                    className={`h-11 rounded-xl text-[13px] font-bold border transition-colors ${
                      accountType === type
                        ? 'bg-[#e6c36e] text-[#071222] border-[#ffd97d]'
                        : 'bg-[#071222]/70 text-[#9AA8BC] border-white/10 hover:border-[#ffd97d]/40'
                    }`}
                  >
                    {ACCOUNT_TYPE_LABELS[type]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs text-[#9AA8BC] block">كلمة المرور</label>
                <input
                  type="password"
                  dir="ltr"
                  required
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="6 أحرف+"
                  className="input-navy ltr-num w-full px-3 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#9AA8BC] block">PIN المحفظة (4-6 أرقام)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  dir="ltr"
                  required
                  maxLength={6}
                  value={regPin}
                  onChange={(e) => setRegPin(toWesternDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••"
                  className="input-navy ltr-num w-full px-3 text-sm"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Business Details (Only for Point / Merchant) */}
          {showBusinessSection && (
            <div className="card-surface p-4 space-y-3.5">
              <div className="flex items-center gap-2 text-[#ffd97d]">
                <Store className="w-4 h-4" />
                <h2 className="text-[14px] font-bold">2. بيانات النشاط</h2>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-[#9AA8BC] block">نوع النشاط</label>
                <select
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value)}
                  className="input-navy w-full px-3 text-sm"
                >
                  {ACTIVITY_TYPES.map((t) => (
                    <option key={t} value={t} className="bg-[#071222]">
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-[#9AA8BC] block">اسم النشاط التجاري</label>
                <input
                  type="text"
                  value={activityName}
                  onChange={(e) => setActivityName(e.target.value)}
                  placeholder="مثال: بقالة الأمانة / صيدلية الشفاء"
                  className="input-navy w-full px-3.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs text-[#9AA8BC] block">المحافظة</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="input-navy w-full px-3 text-sm"
                  >
                    {YEMEN_CITIES.map((c) => (
                      <option key={c} value={c} className="bg-[#071222]">
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[#9AA8BC] block">المديرية</label>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="مثال: السبعين"
                    className="input-navy w-full px-3 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-[#9AA8BC] block">العنوان التفصيلي</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="الشارع / المعلم القريب"
                  className="input-navy w-full px-3.5 text-sm"
                />
              </div>
            </div>
          )}

          {/* Section 3: KYC */}
          <div className="card-surface p-4 space-y-3.5">
            <h2 className="text-[14px] font-bold text-[#ffd97d]">
              {showBusinessSection ? '3. التوثيق (KYC)' : '2. التوثيق (KYC)'}
            </h2>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['national_id', 'بطاقة شخصية'],
                  ['passport', 'جواز سفر'],
                  ['license', 'رخصة قيادة'],
                ] as [IdType, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setIdType(key)}
                  className={`h-10 rounded-xl text-xs font-bold border ${
                    idType === key
                      ? 'bg-[#e6c36e] text-[#071222] border-[#ffd97d]'
                      : 'bg-[#071222]/70 text-[#9AA8BC] border-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <label className="text-xs text-[#9AA8BC] block">رقم الهوية</label>
              <input
                type="text"
                dir="ltr"
                required
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
                placeholder="01010012345"
                className="input-navy ltr-num w-full px-3.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="cursor-pointer border border-dashed border-[#ffd97d]/35 rounded-xl p-3 text-center hover:bg-[#e6c36e]/5 space-y-1.5">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0], 'front')}
                />
                {idFrontData ? (
                  <img src={idFrontData} alt="صورة الهوية الأمامية" className="w-full h-20 object-cover rounded-lg" />
                ) : (
                  <div className="h-20 flex flex-col items-center justify-center text-[#9AA8BC] gap-1">
                    <FileUp className="w-5 h-5 text-[#ffd97d]" />
                    <span className="text-xs">صورة أمامية</span>
                  </div>
                )}
                {idFrontData && (
                  <span className="text-[11px] text-[#22c55e] flex items-center justify-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> مرفوعة
                  </span>
                )}
              </label>

              <label className="cursor-pointer border border-dashed border-[#ffd97d]/35 rounded-xl p-3 text-center hover:bg-[#e6c36e]/5 space-y-1.5">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0], 'back')}
                />
                {idBackData ? (
                  <img src={idBackData} alt="صورة الهوية الخلفية" className="w-full h-20 object-cover rounded-lg" />
                ) : (
                  <div className="h-20 flex flex-col items-center justify-center text-[#9AA8BC] gap-1">
                    <FileUp className="w-5 h-5 text-[#ffd97d]" />
                    <span className="text-xs">صورة خلفية</span>
                  </div>
                )}
                {idBackData && (
                  <span className="text-[11px] text-[#22c55e] flex items-center justify-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> مرفوعة
                  </span>
                )}
              </label>
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
              {error}
            </p>
          )}

          <button type="submit" disabled={busy} className="btn-gold w-full">
            {busy ? 'جاري إرسال الطلب...' : 'إرسال للمراجعة وفتح الحساب'}
          </button>
        </form>
      )}
    </div>
  );
}

interface ForcePasswordChangeProps {
  account: Account;
  onChanged: (updated: Account) => void;
}

export function ForcePasswordChangeScreen({ account, onChanged }: ForcePasswordChangeProps) {
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPass.trim().length < 6) {
      setError('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.');
      return;
    }
    if (newPass !== confirmPass) {
      setError('تأكيد كلمة المرور غير مطابق.');
      return;
    }
    setBusy(true);
    try {
      await changeAccountPassword(account, oldPass, newPass);
      onChanged({ ...account, mustChangePassword: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تغيير كلمة المرور.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col justify-center p-6 space-y-5">
      <div className="text-center space-y-2">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#f59e0b]/15 text-[#f59e0b] flex items-center justify-center">
          <KeyRound className="w-7 h-7" />
        </div>
        <h1 className="text-[20px] font-bold text-[#e6c36e]">تغيير كلمة المرور إلزامي</h1>
        <p className="text-[13px] text-[#9AA8BC] leading-relaxed">
          لأمان حسابك عند أول دخول، يرجى تعيين كلمة مرور جديدة خاصة بك للمتابعة.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card-surface p-5 space-y-4">
        <div className="space-y-1">
          <label className="text-xs text-[#9AA8BC] block">كلمة المرور المؤقتة الحالية</label>
          <input
            type="password"
            dir="ltr"
            required
            value={oldPass}
            onChange={(e) => setOldPass(e.target.value)}
            className="input-navy ltr-num w-full px-3.5"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-[#9AA8BC] block">كلمة المرور الجديدة</label>
          <input
            type="password"
            dir="ltr"
            required
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            className="input-navy ltr-num w-full px-3.5"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-[#9AA8BC] block">تأكيد كلمة المرور الجديدة</label>
          <input
            type="password"
            dir="ltr"
            required
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
            className="input-navy ltr-num w-full px-3.5"
          />
        </div>

        {error && (
          <p className="text-xs text-[#ef4444] bg-[#ef4444]/10 border border-[#ef4444]/30 rounded-xl px-3 py-2.5">
            {error}
          </p>
        )}

        <button type="submit" disabled={busy} className="btn-gold w-full">
          {busy ? 'جاري التحديث...' : 'حفظ كلمة المرور والمتابعة'}
        </button>
      </form>
    </div>
  );
}
