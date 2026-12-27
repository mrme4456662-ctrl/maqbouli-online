import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { QRCodeSVG } from 'qrcode.react';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  QrCode,
  RefreshCw,
  StopCircle,
} from 'lucide-react';
import { PinPadModal } from './PinPadModal';
import {
  createShortPayCode,
  executeAtomicTransfer,
  lookupDirectory,
  markShortPayCodeUsed,
} from '../lib/api';
import { formatYER, generateIdempotencyKey } from '../lib/crypto';
import type { Account, DirectoryEntry, Wallet } from '../types/app';

interface PayAtPointScreenProps {
  account: Account;
  wallet: Wallet | null;
  onSuccess: () => void;
}

export function PayAtPointScreen({ account, wallet, onSuccess }: PayAtPointScreenProps) {
  const [tab, setTab] = useState<'qr' | 'short_code'>('qr');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [pointRecipient, setPointRecipient] = useState<DirectoryEntry | null>(null);
  const [payAmountStr, setPayAmountStr] = useState('');
  const [manualPointCode, setManualPointCode] = useState('');
  const [pinOpen, setPinOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [txRef, setTxRef] = useState('');

  // Short code state
  const [shortCode, setShortCode] = useState('');
  const [expiresAt, setExpiresAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [codeBusy, setCodeBusy] = useState(false);
  const [codeError, setCodeError] = useState('');
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyMsg, setVerifyMsg] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  useEffect(() => {
    if (!expiresAt) return;
    const tick = () => {
      const left = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      setSecondsLeft(left);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [expiresAt]);

  const handleParsedQr = async (raw: string) => {
    setScanError('');
    try {
      let code = raw.trim();
      let amt = '';
      if (raw.startsWith('{')) {
        const parsed = JSON.parse(raw) as { code?: string; amount?: number | string };
        code = String(parsed.code || '');
        amt = parsed.amount ? String(parsed.amount) : '';
      } else if (raw.startsWith('MQB:')) {
        const parts = raw.split(':');
        code = parts[1] || '';
        amt = parts[2] || '';
      }
      const entry = await lookupDirectory(code);
      if (!entry) {
        setScanError('لم يتم العثور على نقطة حساب مطابقة لهذا الـ QR.');
        return;
      }
      setPointRecipient(entry);
      if (amt) setPayAmountStr(amt);
      stopCamera();
    } catch {
      setScanError('صيغة رمز QR غير مدعومة.');
    }
  };

  const startCamera = async () => {
    setScanError('');
    setTxRef('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        const scanFrame = () => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || !streamRef.current) return;
          if (video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                void handleParsedQr(decoded.data);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      }, 150);
    } catch {
      setScanError('تعذر فتح الكاميرا. يمكنك إدخال كود النقطة يدوياً بالأسفل.');
    }
  };

  const handleConfirmQrPay = async (pin: string) => {
    if (!pointRecipient) return;
    const amt = Number(payAmountStr);
    if (!Number.isFinite(amt) || amt <= 0) {
      setScanError('أدخل مبلغاً صحيحاً.');
      return;
    }
    setBusy(true);
    setScanError('');
    try {
      const res = await executeAtomicTransfer({
        sender: account,
        recipient: pointRecipient,
        amount: amt,
        note: `دفع في نقطة ${pointRecipient.activityName || pointRecipient.fullName}`,
        pin,
        idempotencyKey: generateIdempotencyKey('ptpay'),
        txType: 'point_pay',
      });
      setPinOpen(false);
      setTxRef(res.txRef);
      onSuccess();
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'تعذر إتمام السداد.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateCode = async () => {
    setCodeError('');
    setVerifyMsg('');
    setCodeBusy(true);
    try {
      const res = await createShortPayCode(account);
      setShortCode(res.code);
      setExpiresAt(res.expiresAt);
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'تعذر توليد الكود القصير.');
    } finally {
      setCodeBusy(false);
    }
  };

  const handleVerifyShortCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCodeError('');
    setVerifyMsg('');
    if (!/^\d{6}$/.test(verifyInput.trim())) {
      setCodeError('أدخل الكود المكون من 6 أرقام.');
      return;
    }
    setCodeBusy(true);
    try {
      const data = await markShortPayCodeUsed(verifyInput.trim());
      setVerifyMsg(`تم التحقق من الكود للعميل ${data.customerName} (${data.customerCode}) وتم تأمينه ضد إعادة الاستخدام.`);
      setVerifyInput('');
    } catch (err) {
      setCodeError(err instanceof Error ? err.message : 'تعذر التحقق من الكود.');
    } finally {
      setCodeBusy(false);
    }
  };

  const myPointQrValue = JSON.stringify({
    code: account.code,
    name: account.activityName || account.fullName,
  });

  return (
    <div className="p-4 pb-24 space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] font-bold text-[#e6c36e]">الدفع في النقطة</h1>
        <p className="text-xs text-[#9AA8BC]">
          الرصيد المتاح: <span className="ltr-num text-white font-bold">{formatYER(wallet?.balance || 0)} YER</span>
        </p>
      </div>

      {/* Mode switcher */}
      <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-[#071222]/90 border border-white/10">
        <button
          type="button"
          onClick={() => {
            setTab('qr');
          }}
          className={`h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
            tab === 'qr' ? 'bg-[#e6c36e] text-[#071222]' : 'text-[#9AA8BC]'
          }`}
        >
          <QrCode className="w-4 h-4" />
          <span>مسح QR</span>
        </button>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            setTab('short_code');
          }}
          className={`h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
            tab === 'short_code' ? 'bg-[#e6c36e] text-[#071222]' : 'text-[#9AA8BC]'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          <span>كود قصير (6 أرقام)</span>
        </button>
      </div>

      {tab === 'qr' ? (
        <div className="space-y-4">
          {txRef && (
            <div className="card-surface p-4 border-[#22c55e]/45 flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-[#22c55e] shrink-0" />
              <div>
                <p className="text-sm font-bold text-[#22c55e]">تم الدفع للنقطة بنجاح</p>
                <p className="ltr-num text-xs text-white">{txRef}</p>
              </div>
            </div>
          )}

          {/* Camera scanner */}
          <div className="card-surface p-4 space-y-3">
            {scanning ? (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-2xl border border-[#ffd97d]/40 bg-black aspect-square max-h-[260px] mx-auto">
                  <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                  <canvas ref={canvasRef} className="hidden" />
                </div>
                <button type="button" onClick={stopCamera} className="btn-outline-gold w-full flex items-center justify-center gap-2">
                  <StopCircle className="w-4 h-4" />
                  <span>إيقاف الكاميرا</span>
                </button>
              </div>
            ) : (
              <button type="button" onClick={startCamera} className="btn-gold w-full flex items-center justify-center gap-2">
                <Camera className="w-5 h-5" />
                <span>مسح QR النقطة</span>
              </button>
            )}

            <div className="flex gap-2 pt-1">
              <input
                type="text"
                dir="ltr"
                value={manualPointCode}
                onChange={(e) => setManualPointCode(e.target.value)}
                placeholder="أو أدخل كود النقطة MQB-10001"
                className="input-navy ltr-num flex-1 px-3 text-xs"
              />
              <button
                type="button"
                onClick={() => handleParsedQr(manualPointCode)}
                className="px-4 h-[50px] rounded-[14px] bg-[#183354] border border-[#ffd97d]/35 text-[#ffd97d] text-xs font-bold shrink-0"
              >
                تحقق
              </button>
            </div>

            {scanError && <p className="text-xs text-[#ef4444]">{scanError}</p>}
          </div>

          {pointRecipient && (
            <div className="card-surface p-4 space-y-3 border-[#ffd97d]/50">
              <div>
                <p className="text-xs text-[#9AA8BC]">نقطة الحساب</p>
                <p className="text-[16px] font-bold text-white">
                  {pointRecipient.activityName || pointRecipient.fullName}
                </p>
                <p className="ltr-num text-xs text-[#ffd97d]">{pointRecipient.code}</p>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#9AA8BC] block">المبلغ المطلوب (ريال يمني)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  dir="ltr"
                  value={payAmountStr}
                  onChange={(e) => setPayAmountStr(e.target.value)}
                  placeholder="0.00"
                  className="input-navy ltr-num w-full px-4 text-lg font-bold text-[#ffd97d]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setScanError('');
                  setPinOpen(true);
                }}
                className="btn-gold w-full"
              >
                تأكيد الدفع بـ PIN
              </button>
            </div>
          )}

          {/* Display own QR for merchant / point accounts */}
          <div className="card-surface p-4 text-center space-y-3">
            <p className="text-sm font-bold text-[#e6c36e]">رمز QR الخاص بحسابك</p>
            <div className="inline-flex p-3.5 rounded-2xl bg-white">
              <QRCodeSVG value={myPointQrValue} size={156} fgColor="#071222" bgColor="#ffffff" />
            </div>
            <p className="ltr-num text-xs text-[#ffd97d]">{account.code}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="card-surface p-5 text-center space-y-4">
            <p className="text-sm text-[#9AA8BC] leading-relaxed">
              ولّد كود دفع مؤقت من 6 أرقام صالح لمدة دقيقتين فقط، وأعطه لنقطة الحساب.
            </p>

            {shortCode && secondsLeft > 0 ? (
              <div className="space-y-2 py-2">
                <div className="rounded-2xl border border-[#ffd97d]/50 bg-[#071222] py-4 px-3">
                  <p className="ltr-num text-[34px] font-bold tracking-[0.28em] text-[#ffd97d]">
                    {shortCode}
                  </p>
                </div>
                <p className="text-xs text-[#f59e0b]">
                  صالح لمدة{' '}
                  <span className="ltr-num font-bold">
                    {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:
                    {String(secondsLeft % 60).padStart(2, '0')}
                  </span>
                </p>
              </div>
            ) : shortCode && secondsLeft === 0 ? (
              <p className="text-xs text-[#ef4444] font-bold">انتهت صلاحية الكود السابق — ولّد كوداً جديداً</p>
            ) : null}

            {codeError && <p className="text-xs text-[#ef4444]">{codeError}</p>}

            <button
              type="button"
              disabled={codeBusy}
              onClick={handleGenerateCode}
              className="btn-gold w-full flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{codeBusy ? 'جاري التوليد...' : shortCode ? 'توليد كود جديد' : 'توليد كود الدفع'}</span>
            </button>
          </div>

          {/* Merchant / Point short code redemption check */}
          {(account.accountType === 'point' || account.accountType === 'merchant' || account.accountType === 'agent') && (
            <form onSubmit={handleVerifyShortCode} className="card-surface p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#ffd97d]">التحقق من كود عميل (للنقاط)</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={6}
                  value={verifyInput}
                  onChange={(e) => setVerifyInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="123456"
                  className="input-navy ltr-num flex-1 px-3 text-center text-lg tracking-[0.2em]"
                />
                <button type="submit" disabled={codeBusy} className="btn-outline-gold px-5 h-[50px]">
                  تحقق
                </button>
              </div>
              {verifyMsg && <p className="text-xs text-[#22c55e]">{verifyMsg}</p>}
            </form>
          )}
        </div>
      )}

      <PinPadModal
        open={pinOpen}
        title="تأكيد الدفع في النقطة"
        subtitle={`${pointRecipient?.activityName || pointRecipient?.fullName || ''} — ${formatYER(Number(payAmountStr) || 0)} YER`}
        confirmLabel="تأكيد السداد"
        busy={busy}
        error={scanError}
        onClose={() => setPinOpen(false)}
        onConfirm={handleConfirmQrPay}
      />
    </div>
  );
}
