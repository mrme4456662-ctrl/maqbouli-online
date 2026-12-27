import { useState } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { hasRegisteredBiometricCredential, verifyBiometricUnlock } from '../lib/biometric';
import { verifySecret } from '../lib/crypto';
import type { Account } from '../types/app';

interface BiometricLockScreenProps {
  account: Account;
  onUnlock: () => void;
  onLogout: () => void;
}

export function BiometricLockScreen({ account, onUnlock, onLogout }: BiometricLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canUseBio = hasRegisteredBiometricCredential(account.id);

  const handleBiometric = async () => {
    setError('');
    setBusy(true);
    try {
      const ok = await verifyBiometricUnlock(account.id);
      if (ok) {
        onUnlock();
      } else {
        setError('لم يتم التحقق بالبصمة. يمكنك فتح القفل باستخدام رمز PIN.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePinUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!account.pinHash) {
      onUnlock();
      return;
    }
    setBusy(true);
    try {
      const ok = await verifySecret(pin, account.pinHash);
      if (ok) {
        setPin('');
        onUnlock();
      } else {
        setError('رمز PIN غير صحيح.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-between p-6">
      <div className="h-4" />
      <div className="flex flex-col items-center text-center space-y-5">
        <BrandLogo size="lg" />
        <div className="space-y-1">
          <h1 className="text-[20px] font-extrabold text-[#e6c36e]">التطبيق مقفل</h1>
          <p className="text-xs text-[#9AA8BC]">
            {account.fullName} · <span className="ltr-num text-[#ffd97d]">{account.code}</span>
          </p>
        </div>

        <div className="w-full card-surface p-5 space-y-4">
          {canUseBio && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBiometric()}
              className="btn-gold w-full flex items-center justify-center gap-2"
            >
              <Fingerprint className="w-5 h-5" />
              <span>{busy ? 'جاري التحقق...' : 'فتح القفل بالبصمة'}</span>
            </button>
          )}

          <form onSubmit={handlePinUnlock} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              dir="ltr"
              maxLength={6}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="أدخل رمز PIN لفتح المحفظة"
              className="input-navy ltr-num w-full px-4 text-center text-lg tracking-[0.35em]"
            />
            {error && <p className="text-xs text-[#ef4444]">{error}</p>}
            <button
              type="submit"
              disabled={busy || pin.length < 4}
              className="btn-outline-gold w-full flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>فتح برمز PIN</span>
            </button>
          </form>
        </div>
      </div>

      <button
        type="button"
        onClick={onLogout}
        className="w-full text-center text-xs text-[#9AA8BC] hover:text-[#ef4444] pb-2"
      >
        تبديل الحساب / تسجيل الخروج
      </button>
    </div>
  );
}
