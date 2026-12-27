import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  generateActivationCode,
  generateIdempotencyKey,
  generateSixDigitCode,
  generateTempPassword,
  generateTxRef,
  hashSecret,
  hashShortCode,
  needsHashUpgrade,
  normalizeYemenPhone,
  sanitizeFirestoreId,
  verifySecret,
} from './crypto';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ADMIN_EMAIL,
  ADMIN_EMAILS,
  DEFAULT_POINT_COMMISSION_PERCENT,
  DEFAULT_SAR_TO_YER_RATE,
  SUPPORT_WHATSAPP_PHONE,
} from '../data/catalog';
import type {
  Account,
  AccountType,
  AdminConfig,
  AppSettings,
  BankName,
  CurrencyCode,
  DirectoryEntry,
  IdType,
  OrderRecord,
  ShortPayCode,
  StaffMember,
  StaffRoleType,
  SupportTicket,
  TopupRequest,
  Wallet,
} from '../types/app';

const LOCKOUT_MS = 15 * 60 * 1000;
const SHORT_CODE_TTL_MS = 2 * 60 * 1000;

export function isUserAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export async function lookupDirectory(rawInput: string): Promise<DirectoryEntry | null> {
  const trimmed = rawInput.trim().toUpperCase();
  if (!trimmed) return null;
  let key = '';
  if (/^MQB-\d{5,8}$/.test(trimmed)) {
    key = trimmed;
  } else {
    const phone = normalizeYemenPhone(rawInput);
    if (/^(77|73|71|70)\d{7}$/.test(phone)) {
      key = `PHONE_${phone}`;
    } else {
      return null;
    }
  }
  try {
    const snap = await getDoc(doc(db, 'directory', key));
    if (!snap.exists()) return null;
    return snap.data() as DirectoryEntry;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `directory/${key}`);
  }
}

export async function getAccountById(accountId: string): Promise<Account | null> {
  try {
    const snap = await getDoc(doc(db, 'accounts', accountId));
    return snap.exists() ? (snap.data() as Account) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `accounts/${accountId}`);
  }
}

export async function getAccountByLoginIdentifier(raw: string): Promise<Account | null> {
  const entry = await lookupDirectory(raw);
  if (!entry) return null;
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  if (entry.ownerUid !== uid && !isUserAdminEmail(auth.currentUser?.email)) {
    throw new Error('هذا الحساب مرتبط بمستخدم آخر. يرجى تسجيل الدخول بحساب Google المرتبط به أو إنشاء حساب جديد.');
  }
  return getAccountById(entry.accountId);
}

export interface RegisterAccountInput {
  fullName: string;
  phone: string;
  password: string;
  pin: string;
  accountType: AccountType;
  activityType?: string;
  activityName?: string;
  address?: string;
  city?: string;
  district?: string;
  idType: IdType;
  idNumber: string;
  idFrontData: string;
  idBackData: string;
}

export async function registerAccount(input: RegisterAccountInput): Promise<{ account: Account; code: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('يرجى تسجيل الدخول بحساب Google أولاً.');
  const phone = normalizeYemenPhone(input.phone);
  if (!/^(77|73|71|70)\d{7}$/.test(phone)) {
    throw new Error('رقم الهاتف يجب أن يكون يمنياً ويبدأ بـ 77 أو 73 أو 71 أو 70.');
  }
  const accountId = sanitizeFirestoreId(user.uid);
  const existingAccount = await getDoc(doc(db, 'accounts', accountId));
  if (existingAccount.exists()) {
    throw new Error('لديك حساب مفعّل أو قيد المراجعة بالفعل على هذا البريد.');
  }
  const phoneDir = await getDoc(doc(db, 'directory', `PHONE_${phone}`));
  if (phoneDir.exists()) {
    throw new Error('رقم الهاتف مسجل مسبقاً في المقبولي أونلاين.');
  }

  const passwordHash = await hashSecret(input.password);
  const pinHash = await hashSecret(input.pin);

  try {
    const result = await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'counters', 'account_seq');
      const counterSnap = await tx.get(counterRef);
      let seqNumber = 10001;
      if (!counterSnap.exists()) {
        seqNumber = 10001;
        tx.set(counterRef, {
          nextNumber: 10002,
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = Number(counterSnap.data().nextNumber || 10001);
        seqNumber = current;
        tx.update(counterRef, {
          nextNumber: current + 1,
          updatedAt: serverTimestamp(),
        });
      }

      const code = `MQB-${seqNumber}`;
      const accountData = {
        id: accountId,
        ownerUid: user.uid,
        code,
        fullName: input.fullName.trim().slice(0, 150),
        phone,
        passwordHash,
        mustChangePassword: false,
        hasPin: true,
        pinHash,
        pinFailedAttempts: 0,
        pinLockedUntil: 0,
        accountType: input.accountType,
        kycStatus: 'pending' as const,
        kycRejectReason: '',
        idType: input.idType,
        idNumber: input.idNumber.trim().slice(0, 50),
        idFrontData: input.idFrontData.slice(0, 260000),
        idBackData: input.idBackData.slice(0, 260000),
        activationCodeHash: '',
        isBlocked: false,
        activityType: (input.activityType || '').trim().slice(0, 60),
        activityName: (input.activityName || '').trim().slice(0, 150),
        address: (input.address || '').trim().slice(0, 250),
        city: (input.city || '').trim().slice(0, 80),
        district: (input.district || '').trim().slice(0, 80),
        dailyTransferLimit: 200000,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(doc(db, 'accounts', accountId), accountData);
      tx.set(doc(db, 'wallets', accountId), {
        accountId,
        ownerUid: user.uid,
        currency: 'YER',
        balance: 0,
        totalTransfers: 0,
        totalPurchases: 0,
        updatedAt: serverTimestamp(),
      });

      const dirEntry = {
        accountId,
        ownerUid: user.uid,
        code,
        fullName: accountData.fullName,
        accountType: input.accountType,
        activityType: accountData.activityType,
        activityName: accountData.activityName,
        city: accountData.city,
        district: accountData.district,
        isBlocked: false,
        updatedAt: serverTimestamp(),
      };
      tx.set(doc(db, 'directory', code), dirEntry);
      tx.set(doc(db, 'directory', `PHONE_${phone}`), dirEntry);

      tx.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
        accountId,
        ownerUid: user.uid,
        title: 'تم استلام طلب فتح الحساب',
        body: `تم إنشاء رقم حسابك المبدئي ${code} وحالته الآن بانتظار المراجعة والتفعيل.`,
        kind: 'warning',
        isRead: false,
        createdAt: serverTimestamp(),
      });

      return { code, accountData };
    });

    const fresh = await getAccountById(accountId);
    if (!fresh) throw new Error('تم الإنشاء ولكن تعذر تحميل البيانات.');
    return { account: fresh, code: result.code };
  } catch (error) {
    if (error instanceof Error && !error.message.includes('permission')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `accounts/${accountId}`);
  }
}

export async function verifyAccountPinOrLock(account: Account, rawPin: string): Promise<void> {
  const now = Date.now();
  if (account.pinLockedUntil && account.pinLockedUntil > now) {
    const mins = Math.ceil((account.pinLockedUntil - now) / 60000);
    throw new Error(`تم قفل PIN مؤقتاً بسبب محاولات خاطئة. حاول بعد ${mins} دقيقة.`);
  }
  if (!account.hasPin || !account.pinHash) {
    throw new Error('لم يتم تعيين رمز PIN للمحفظة بعد. يرجى تعيينه من شاشة حسابي.');
  }
  const ok = await verifySecret(rawPin.trim(), account.pinHash);
  const accRef = doc(db, 'accounts', account.id);
  if (!ok) {
    const nextAttempts = (account.pinFailedAttempts || 0) + 1;
    const lockedUntil = nextAttempts >= 3 ? now + LOCKOUT_MS : 0;
    await updateDoc(accRef, {
      pinFailedAttempts: nextAttempts >= 3 ? 0 : nextAttempts,
      pinLockedUntil: lockedUntil,
      updatedAt: serverTimestamp(),
    });
    if (lockedUntil > 0) {
      throw new Error('تم إدخال PIN خطأ 3 مرات. تم قفل المحفظة لمدة 15 دقيقة.');
    }
    throw new Error(`رمز PIN غير صحيح. تبقى لديك ${3 - nextAttempts} محاولة.`);
  }
  if (needsHashUpgrade(account.pinHash)) {
    const upgradedPinHash = await hashSecret(rawPin.trim());
    await updateDoc(accRef, {
      pinHash: upgradedPinHash,
      pinFailedAttempts: 0,
      pinLockedUntil: 0,
      updatedAt: serverTimestamp(),
    });
  } else if (account.pinFailedAttempts > 0 || account.pinLockedUntil > 0) {
    await updateDoc(accRef, {
      pinFailedAttempts: 0,
      pinLockedUntil: 0,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function changeAccountPassword(account: Account, oldPassword: string, newPassword: string): Promise<void> {
  const ok = await verifySecret(oldPassword, account.passwordHash);
  if (!ok) throw new Error('كلمة المرور الحالية غير صحيحة.');
  if (newPassword.trim().length < 6) throw new Error('كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل.');
  const passwordHash = await hashSecret(newPassword);
  await updateDoc(doc(db, 'accounts', account.id), {
    passwordHash,
    mustChangePassword: false,
    updatedAt: serverTimestamp(),
  });
}

export async function updateAccountPin(account: Account, currentPin: string, newPin: string): Promise<void> {
  if (!/^\d{4}(\d{2})?$/.test(newPin.trim())) {
    throw new Error('رمز PIN يجب أن يكون 4 أو 6 أرقام.');
  }
  if (account.hasPin && account.pinHash) {
    await verifyAccountPinOrLock(account, currentPin);
  }
  const pinHash = await hashSecret(newPin);
  await updateDoc(doc(db, 'accounts', account.id), {
    hasPin: true,
    pinHash,
    pinFailedAttempts: 0,
    pinLockedUntil: 0,
    updatedAt: serverTimestamp(),
  });
}

export async function resubmitKycDocs(
  account: Account,
  idType: IdType,
  idNumber: string,
  idFrontData: string,
  idBackData: string,
): Promise<void> {
  await updateDoc(doc(db, 'accounts', account.id), {
    idType,
    idNumber: idNumber.trim().slice(0, 50),
    idFrontData: idFrontData.slice(0, 260000),
    idBackData: idBackData.slice(0, 260000),
    kycStatus: 'pending',
    kycRejectReason: '',
    updatedAt: serverTimestamp(),
  });
}

export async function executeAtomicTransfer(params: {
  sender: Account;
  recipient: DirectoryEntry;
  amount: number;
  note: string;
  pin: string;
  idempotencyKey: string;
  txType?: 'transfer' | 'point_pay';
}): Promise<{ txRef: string; balanceAfter: number; commissionEarned?: number }> {
  const { sender, recipient, amount, note, pin, idempotencyKey, txType = 'transfer' } = params;
  if (sender.isBlocked) throw new Error('حسابك محظور حالياً. تواصل مع الإدارة.');
  if (recipient.isBlocked) throw new Error('حساب المستقبل محظور ولا يمكن التحويل إليه.');
  if (sender.id === recipient.accountId) throw new Error('لا يمكن التحويل إلى نفس الحساب.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('أدخل مبلغاً صحيحاً أكبر من صفر.');
  if (amount > sender.dailyTransferLimit) {
    throw new Error(`المبلغ يتجاوز الحد اليومي المسموح لحسابك (${sender.dailyTransferLimit.toLocaleString('en-US')} ريال).`);
  }

  await verifyAccountPinOrLock(sender, pin);

  let commissionPercent = 0;
  if (
    txType === 'point_pay' &&
    (recipient.accountType === 'point' || recipient.accountType === 'merchant' || recipient.accountType === 'agent')
  ) {
    try {
      const settings = await getAppSettings();
      commissionPercent = Number(settings.pointCommissionPercent || 0);
    } catch {
      commissionPercent = DEFAULT_POINT_COMMISSION_PERCENT;
    }
  }
  const computedCommission =
    commissionPercent > 0 ? Math.round((amount * commissionPercent) / 100 * 100) / 100 : 0;

  const txKey = sanitizeFirestoreId(idempotencyKey);
  const txRef = generateTxRef(txType === 'point_pay' ? 'PAY' : 'TX');
  const cleanNote = (note || (txType === 'point_pay' ? `سداد في نقطة ${recipient.activityName || recipient.fullName}` : `تحويل إلى ${recipient.fullName}`)).trim().slice(0, 300);

  try {
    return await runTransaction(db, async (tx) => {
      const txDocRef = doc(db, 'transactions', txKey);
      const existingTx = await tx.get(txDocRef);
      if (existingTx.exists()) {
        const senderSnap = await tx.get(doc(db, 'wallets', sender.id));
        return {
          txRef: String(existingTx.data().txRef),
          balanceAfter: Number(senderSnap.data()?.balance || 0),
          commissionEarned: computedCommission,
        };
      }

      const senderWalletRef = doc(db, 'wallets', sender.id);
      const recvWalletRef = doc(db, 'wallets', recipient.accountId);
      const [senderWalletSnap, recvWalletSnap] = await Promise.all([
        tx.get(senderWalletRef),
        tx.get(recvWalletRef),
      ]);

      if (!senderWalletSnap.exists()) throw new Error('محفظة المرسل غير موجودة.');
      if (!recvWalletSnap.exists()) throw new Error('محفظة المستقبل غير موجودة.');

      const senderBal = Number(senderWalletSnap.data().balance || 0);
      const recvBal = Number(recvWalletSnap.data().balance || 0);
      const recvCommBal = Number(recvWalletSnap.data().commissionBalance || 0);
      const recvCommEarned = Number(recvWalletSnap.data().commissionEarned || 0);
      const senderTransfers = Number(senderWalletSnap.data().totalTransfers || 0);

      if (senderBal < amount) {
        throw new Error('رصيدك غير كافٍ لإتمام هذه العملية.');
      }

      const senderAfter = Number((senderBal - amount).toFixed(2));
      const recvAfter = Number((recvBal + amount).toFixed(2));

      tx.set(txDocRef, {
        txRef,
        idempotencyKey: txKey,
        txType,
        fromAccountId: sender.id,
        toAccountId: recipient.accountId,
        fromOwnerUid: sender.ownerUid,
        toOwnerUid: recipient.ownerUid,
        participants: Array.from(new Set([sender.ownerUid, recipient.ownerUid])),
        amount,
        fee: 0,
        status: 'completed',
        note: cleanNote,
        fromName: sender.fullName,
        toName: recipient.activityName || recipient.fullName,
        createdAt: serverTimestamp(),
      });

      tx.update(senderWalletRef, {
        balance: senderAfter,
        totalTransfers: Number((senderTransfers + amount).toFixed(2)),
        lastTxKey: txKey,
        updatedAt: serverTimestamp(),
      });

      const recvUpdate: Record<string, unknown> = {
        balance: recvAfter,
        lastTxKey: txKey,
        updatedAt: serverTimestamp(),
      };
      if (computedCommission > 0) {
        recvUpdate.commissionBalance = Number((recvCommBal + computedCommission).toFixed(2));
        recvUpdate.commissionEarned = Number((recvCommEarned + computedCommission).toFixed(2));
      }
      tx.update(recvWalletRef, recvUpdate);

      tx.set(doc(db, 'ledger_entries', `${txKey}_debit`), {
        txRef,
        idempotencyKey: txKey,
        accountId: sender.id,
        ownerUid: sender.ownerUid,
        txType,
        side: 'debit',
        amount,
        balanceBefore: senderBal,
        balanceAfter: senderAfter,
        note: cleanNote,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'ledger_entries', `${txKey}_credit`), {
        txRef,
        idempotencyKey: txKey,
        accountId: recipient.accountId,
        ownerUid: recipient.ownerUid,
        txType,
        side: 'credit',
        amount,
        balanceBefore: recvBal,
        balanceAfter: recvAfter,
        note: `استلام من ${sender.fullName} (${sender.code})`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
        accountId: recipient.accountId,
        ownerUid: recipient.ownerUid,
        title: txType === 'point_pay' ? 'تم استلام دفعة نقطة حساب' : 'تم استلام تحويل مالي',
        body:
          computedCommission > 0
            ? `وصلك مبلغ ${amount.toLocaleString('en-US')} ريال + عمولة نقطة ${computedCommission.toLocaleString('en-US')} ريال من ${sender.fullName} (${txRef}).`
            : `وصلك مبلغ ${amount.toLocaleString('en-US')} ريال من ${sender.fullName} (${txRef}).`,
        kind: 'success',
        isRead: false,
        createdAt: serverTimestamp(),
      });

      return { txRef, balanceAfter: senderAfter, commissionEarned: computedCommission };
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('رصيدك') || error.message.includes('محفظة') || error.message.includes('PIN'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txKey}`);
  }
}

export async function settlePointCommissions(account: Account): Promise<{ txRef: string; amount: number; balanceAfter: number }> {
  const txKey = generateIdempotencyKey('comm');
  const txRef = generateTxRef('COM');

  return runTransaction(db, async (tx) => {
    const walletRef = doc(db, 'wallets', account.id);
    const wSnap = await tx.get(walletRef);
    if (!wSnap.exists()) throw new Error('المحفظة غير موجودة.');
    const before = Number(wSnap.data().balance || 0);
    const commBal = Number(wSnap.data().commissionBalance || 0);
    if (commBal <= 0) throw new Error('لا توجد عمولات متاحة للترحيل حالياً.');
    const after = Number((before + commBal).toFixed(2));

    tx.set(doc(db, 'transactions', txKey), {
      txRef,
      idempotencyKey: txKey,
      txType: 'commission',
      fromAccountId: account.id,
      toAccountId: account.id,
      fromOwnerUid: account.ownerUid,
      toOwnerUid: account.ownerUid,
      participants: [account.ownerUid],
      amount: commBal,
      fee: 0,
      status: 'completed',
      note: 'ترحيل عمولات النقطة إلى الرصيد الأساسي',
      fromName: 'محفظة العمولات',
      toName: account.fullName,
      createdAt: serverTimestamp(),
    });

    tx.update(walletRef, {
      balance: after,
      commissionBalance: 0,
      lastTxKey: txKey,
      updatedAt: serverTimestamp(),
    });

    tx.set(doc(db, 'ledger_entries', `${txKey}_credit`), {
      txRef,
      idempotencyKey: txKey,
      accountId: account.id,
      ownerUid: account.ownerUid,
      txType: 'commission',
      side: 'credit',
      amount: commBal,
      balanceBefore: before,
      balanceAfter: after,
      note: 'ترحيل أرباح وعمولات النقطة للمحفظة الأساسية',
      createdAt: serverTimestamp(),
    });

    return { txRef, amount: commBal, balanceAfter: after };
  });
}

export async function purchaseServiceOrder(params: {
  account: Account;
  category: string;
  serviceName: string;
  packageName: string;
  target: string;
  amount: number;
  paymentMethod: 'wallet' | 'whatsapp';
  pin?: string;
  idempotencyKey: string;
}): Promise<{ orderRef: string; balanceAfter?: number }> {
  const { account, category, serviceName, packageName, target, amount, paymentMethod, pin, idempotencyKey } = params;
  if (account.isBlocked) throw new Error('حسابك محظور حالياً.');
  const txKey = sanitizeFirestoreId(idempotencyKey);
  const orderRef = generateTxRef('ORD');
  const txRef = generateTxRef('PUR');

  if (paymentMethod === 'wallet') {
    await verifyAccountPinOrLock(account, pin || '');
  }

  try {
    return await runTransaction(db, async (tx) => {
      const orderDocRef = doc(db, 'orders', txKey);
      const existingOrder = await tx.get(orderDocRef);
      if (existingOrder.exists()) {
        const wSnap = await tx.get(doc(db, 'wallets', account.id));
        return { orderRef: String(existingOrder.data().orderRef), balanceAfter: Number(wSnap.data()?.balance || 0) };
      }

      let balanceAfter: number | undefined;

      if (paymentMethod === 'wallet') {
        const walletRef = doc(db, 'wallets', account.id);
        const walletSnap = await tx.get(walletRef);
        if (!walletSnap.exists()) throw new Error('المحفظة غير موجودة.');
        const before = Number(walletSnap.data().balance || 0);
        const totalPurchases = Number(walletSnap.data().totalPurchases || 0);
        if (before < amount) throw new Error('رصيدك غير كافٍ لشراء هذه الباقة.');
        balanceAfter = Number((before - amount).toFixed(2));

        tx.set(doc(db, 'transactions', txKey), {
          txRef,
          idempotencyKey: txKey,
          txType: 'purchase',
          fromAccountId: account.id,
          toAccountId: '',
          fromOwnerUid: account.ownerUid,
          toOwnerUid: '',
          participants: [account.ownerUid],
          amount,
          fee: 0,
          status: 'completed',
          note: `${serviceName} - ${packageName} (${target})`,
          fromName: account.fullName,
          toName: 'المقبولي أونلاين',
          createdAt: serverTimestamp(),
        });

        tx.update(walletRef, {
          balance: balanceAfter,
          totalPurchases: Number((totalPurchases + amount).toFixed(2)),
          lastTxKey: txKey,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'ledger_entries', `${txKey}_debit`), {
          txRef,
          idempotencyKey: txKey,
          accountId: account.id,
          ownerUid: account.ownerUid,
          txType: 'purchase',
          side: 'debit',
          amount,
          balanceBefore: before,
          balanceAfter,
          note: `شراء ${serviceName} - ${packageName}`,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(orderDocRef, {
        orderRef,
        accountId: account.id,
        ownerUid: account.ownerUid,
        customerName: account.fullName,
        idempotencyKey: txKey,
        paymentMethod,
        category: category.slice(0, 80),
        serviceName: serviceName.slice(0, 120),
        packageName: packageName.slice(0, 120),
        target: target.trim().slice(0, 120),
        amount,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { orderRef, balanceAfter };
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('رصيدك') || error.message.includes('PIN'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `orders/${txKey}`);
  }
}

export async function submitTopupRequest(params: {
  account: Account;
  bankName: BankName;
  amount: number;
  currency?: CurrencyCode;
  originalAmount?: number;
  exchangeRate?: number;
  referenceNo: string;
  receiptData: string;
}): Promise<string> {
  const { account, bankName, amount, currency = 'YER', originalAmount, exchangeRate, referenceNo, receiptData } = params;
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('أدخل مبلغ التغذية الصحيح.');
  const reqId = generateIdempotencyKey('topreq');
  const requestRef = generateTxRef('TOP');
  const payload: Record<string, unknown> = {
    requestRef,
    accountId: account.id,
    ownerUid: account.ownerUid,
    customerName: account.fullName,
    customerCode: account.code,
    bankName,
    amount: Math.round(amount * 100) / 100,
    currency,
    referenceNo: referenceNo.trim().slice(0, 80),
    receiptData: receiptData.slice(0, 260000),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (currency === 'SAR' && originalAmount && originalAmount > 0) {
    payload.originalAmount = Math.round(originalAmount * 100) / 100;
    if (exchangeRate && exchangeRate >= 1) {
      payload.exchangeRate = Math.round(exchangeRate * 100) / 100;
    }
  }
  await setDoc(doc(db, 'topup_requests', reqId), payload);
  return requestRef;
}

export async function createShortPayCode(account: Account): Promise<{ code: string; expiresAt: number }> {
  const code = generateSixDigitCode();
  const codeHash = await hashShortCode(code);
  const expiresAt = Date.now() + SHORT_CODE_TTL_MS;
  await setDoc(doc(db, 'short_pay_codes', codeHash), {
    accountId: account.id,
    ownerUid: account.ownerUid,
    customerName: account.fullName,
    customerCode: account.code,
    codeHash,
    expiresAt,
    usedAt: 0,
    attempts: 0,
    createdAt: serverTimestamp(),
  });
  return { code, expiresAt };
}

export async function markShortPayCodeUsed(rawCode: string): Promise<ShortPayCode> {
  const codeHash = await hashShortCode(rawCode);
  const ref = doc(db, 'short_pay_codes', codeHash);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('الكود غير صحيح أو غير موجود.');
  const data = snap.data() as ShortPayCode;
  if (data.usedAt > 0) throw new Error('تم استخدام هذا الكود مسبقاً.');
  if (Date.now() > data.expiresAt) throw new Error('انتهت صلاحية الكود (أكثر من دقيقتين).');
  await updateDoc(ref, { usedAt: Date.now(), attempts: (data.attempts || 0) + 1 });
  return data;
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  await updateDoc(doc(db, 'notifications', notificationId), { isRead: true });
}

// =====================================================================
// Admin Lock Screen & Passcode Helpers (3-attempt 15-min lockout)
// =====================================================================

export async function getAdminLockConfig(): Promise<AdminConfig | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const snap = await getDoc(doc(db, 'admins', sanitizeFirestoreId(user.uid)));
  return snap.exists() ? (snap.data() as AdminConfig) : null;
}

export async function setAdminPasscode(passcode: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('يرجى تسجيل الدخول أولاً.');
  const clean = passcode.trim();
  if (clean.length < 4) throw new Error('رمز الإدارة يجب أن يكون 4 خانات على الأقل.');
  const adminId = sanitizeFirestoreId(user.uid);
  const ref = doc(db, 'admins', adminId);
  const existing = await getDoc(ref);
  const passcodeHash = await hashSecret(clean);
  if (!existing.exists()) {
    await setDoc(ref, {
      email: user.email || ADMIN_EMAIL,
      passcodeHash,
      failedAttempts: 0,
      lockedUntil: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(ref, {
      passcodeHash,
      failedAttempts: 0,
      lockedUntil: 0,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function verifyAdminPasscode(rawPasscode: string): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) throw new Error('يرجى تسجيل الدخول أولاً.');
  const clean = rawPasscode.trim();
  const adminId = sanitizeFirestoreId(user.uid);
  const ref = doc(db, 'admins', adminId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('لم يتم تعيين رمز الإدارة بعد.');
  const config = snap.data() as AdminConfig;
  const now = Date.now();
  if (config.lockedUntil && config.lockedUntil > now) {
    const mins = Math.ceil((config.lockedUntil - now) / 60000);
    throw new Error(`تم قفل لوحة الإدارة مؤقتاً. يرجى المحاولة بعد ${mins} دقيقة.`);
  }
  const ok = await verifySecret(clean, config.passcodeHash);
  if (!ok) {
    const nextAttempts = (config.failedAttempts || 0) + 1;
    const lockedUntil = nextAttempts >= 3 ? now + LOCKOUT_MS : 0;
    await updateDoc(ref, {
      failedAttempts: nextAttempts >= 3 ? 0 : nextAttempts,
      lockedUntil,
      updatedAt: serverTimestamp(),
    });
    if (lockedUntil > 0) {
      throw new Error('3 محاولات خاطئة! تم قفل لوحة الإدارة لمدة 15 دقيقة.');
    }
    throw new Error(`رمز الإدارة غير صحيح. المحاولات المتبقية: ${3 - nextAttempts}`);
  }
  if (needsHashUpgrade(config.passcodeHash)) {
    const upgradedHash = await hashSecret(clean);
    await updateDoc(ref, {
      passcodeHash: upgradedHash,
      failedAttempts: 0,
      lockedUntil: 0,
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(ref, {
      failedAttempts: 0,
      lockedUntil: 0,
      updatedAt: serverTimestamp(),
    });
  }
  return true;
}

// =====================================================================
// Admin Operations (Every action logs to immutable /audit_logs)
// =====================================================================

function auditPayload(action: string, targetAccountId: string, details: string) {
  const user = auth.currentUser!;
  return {
    actorUid: user.uid,
    actorEmail: user.email || ADMIN_EMAIL,
    role: 'admin',
    action: action.slice(0, 80),
    targetAccountId: targetAccountId.slice(0, 128),
    details: details.slice(0, 500),
    createdAt: serverTimestamp(),
  };
}

export async function adminApproveOrder(order: OrderRecord): Promise<void> {
  if (!order.id) return;
  const batch = writeBatch(db);
  batch.update(doc(db, 'orders', order.id), {
    status: 'completed',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
    accountId: order.accountId,
    ownerUid: order.ownerUid,
    title: 'تم تنفيذ طلبك بنجاح',
    body: `الطلب ${order.orderRef} (${order.serviceName} - ${order.packageName}) اكتمل بنجاح.`,
    kind: 'success',
    isRead: false,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'order_completed',
    order.accountId,
    `تنفيذ الطلب ${order.orderRef} بمبلغ ${order.amount} ريال`,
  ));
  await batch.commit();
}

export async function adminRejectAndRefundOrder(order: OrderRecord, reason = 'تم رفض الطلب واسترجاع المبلغ تلقائياً'): Promise<void> {
  if (!order.id) return;
  await runTransaction(db, async (tx) => {
    const orderRef = doc(db, 'orders', order.id!);
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists()) throw new Error('الطلب غير موجود.');
    if (orderSnap.data().status !== 'pending') throw new Error('تمت معالجة هذا الطلب مسبقاً.');

    tx.update(orderRef, {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });

    if (order.paymentMethod === 'wallet') {
      const walletRef = doc(db, 'wallets', order.accountId);
      const wSnap = await tx.get(walletRef);
      if (wSnap.exists()) {
        const before = Number(wSnap.data().balance || 0);
        const after = Number((before + order.amount).toFixed(2));
        const rfdKey = sanitizeFirestoreId(`rfd_${order.id}`);
        const txRef = generateTxRef('RFD');

        tx.set(doc(db, 'transactions', rfdKey), {
          txRef,
          idempotencyKey: rfdKey,
          txType: 'refund',
          fromAccountId: '',
          toAccountId: order.accountId,
          fromOwnerUid: auth.currentUser?.uid || '',
          toOwnerUid: order.ownerUid,
          participants: [order.ownerUid],
          amount: order.amount,
          fee: 0,
          status: 'completed',
          note: `${reason} (${order.orderRef})`.slice(0, 300),
          fromName: 'المقبولي أونلاين',
          toName: order.customerName,
          createdAt: serverTimestamp(),
        });

        tx.update(walletRef, {
          balance: after,
          lastTxKey: rfdKey,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'ledger_entries', `${rfdKey}_credit`), {
          txRef,
          idempotencyKey: rfdKey,
          accountId: order.accountId,
          ownerUid: order.ownerUid,
          txType: 'refund',
          side: 'credit',
          amount: order.amount,
          balanceBefore: before,
          balanceAfter: after,
          note: `استرجاع مبلغ الطلب المرفوض ${order.orderRef}`,
          createdAt: serverTimestamp(),
        });
      }
    }

    tx.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
      accountId: order.accountId,
      ownerUid: order.ownerUid,
      title: order.paymentMethod === 'wallet' ? 'رفض طلب واسترجاع الرصيد' : 'تم رفض الطلب',
      body: order.paymentMethod === 'wallet'
        ? `تم رفض الطلب ${order.orderRef} واسترجاع ${order.amount.toLocaleString('en-US')} ريال لمحفظتك.`
        : `تم رفض الطلب ${order.orderRef}. السبب: ${reason}`,
      kind: 'danger',
      isRead: false,
      createdAt: serverTimestamp(),
    });

    tx.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
      order.paymentMethod === 'wallet' ? 'order_rejected_refunded' : 'order_rejected',
      order.accountId,
      `رفض الطلب ${order.orderRef} (${order.amount} ريال) - ${reason}`,
    ));
  });
}

export async function adminApproveTopupRequest(req: TopupRequest): Promise<void> {
  if (!req.id) return;
  await runTransaction(db, async (tx) => {
    const reqRef = doc(db, 'topup_requests', req.id!);
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists()) throw new Error('الطلب غير موجود.');
    if (reqSnap.data().status !== 'pending') throw new Error('تمت معالجة الطلب مسبقاً.');

    const walletRef = doc(db, 'wallets', req.accountId);
    const wSnap = await tx.get(walletRef);
    if (!wSnap.exists()) throw new Error('محفظة العميل غير موجودة.');

    const before = Number(wSnap.data().balance || 0);
    const after = Number((before + req.amount).toFixed(2));
    const txKey = sanitizeFirestoreId(`top_${req.id}`);
    const txRef = generateTxRef('TOP');

    const sarNote =
      req.currency === 'SAR' && req.originalAmount
        ? ` (${req.originalAmount} SAR × ${req.exchangeRate || ''})`
        : '';

    tx.update(reqRef, { status: 'approved', updatedAt: serverTimestamp() });
    tx.set(doc(db, 'transactions', txKey), {
      txRef,
      idempotencyKey: txKey,
      txType: 'topup',
      fromAccountId: '',
      toAccountId: req.accountId,
      fromOwnerUid: auth.currentUser?.uid || '',
      toOwnerUid: req.ownerUid,
      participants: [req.ownerUid],
      amount: req.amount,
      fee: 0,
      status: 'completed',
      note: `تغذية عبر ${req.bankName}${sarNote} (${req.requestRef})`.slice(0, 300),
      fromName: req.bankName,
      toName: req.customerName,
      createdAt: serverTimestamp(),
    });
    tx.update(walletRef, {
      balance: after,
      lastTxKey: txKey,
      updatedAt: serverTimestamp(),
    });
    tx.set(doc(db, 'ledger_entries', `${txKey}_credit`), {
      txRef,
      idempotencyKey: txKey,
      accountId: req.accountId,
      ownerUid: req.ownerUid,
      txType: 'topup',
      side: 'credit',
      amount: req.amount,
      balanceBefore: before,
      balanceAfter: after,
      note: `اعتماد تغذية ${req.bankName}${sarNote} - ${req.requestRef}`.slice(0, 300),
      createdAt: serverTimestamp(),
    });
    tx.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
      accountId: req.accountId,
      ownerUid: req.ownerUid,
      title: 'تم اعتماد التغذية وإضافة الرصيد',
      body: `أُضيف ${req.amount.toLocaleString('en-US')} ريال إلى محفظتك (${txRef}).`,
      kind: 'success',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    tx.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
      'topup_approved',
      req.accountId,
      `اعتماد طلب تغذية ${req.requestRef} بمبلغ ${req.amount} ريال`,
    ));
  });
}

export async function adminRejectTopupRequest(req: TopupRequest): Promise<void> {
  if (!req.id) return;
  const batch = writeBatch(db);
  batch.update(doc(db, 'topup_requests', req.id), {
    status: 'rejected',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
    accountId: req.accountId,
    ownerUid: req.ownerUid,
    title: 'تم رفض طلب التغذية',
    body: `تعذر اعتماد طلب التغذية ${req.requestRef}. يرجى التحقق من الإشعار والمحاولة مجدداً.`,
    kind: 'danger',
    isRead: false,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'topup_rejected',
    req.accountId,
    `رفض طلب تغذية ${req.requestRef} (${req.amount} ريال)`,
  ));
  await batch.commit();
}

export async function adminDirectTopup(account: Account, amount: number, note = 'تغذية رصيد مباشرة من الإدارة'): Promise<string> {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('أدخل مبلغاً صحيحاً.');
  const txKey = generateIdempotencyKey('admtop');
  const txRef = generateTxRef('TOP');

  await runTransaction(db, async (tx) => {
    const walletRef = doc(db, 'wallets', account.id);
    const wSnap = await tx.get(walletRef);
    if (!wSnap.exists()) throw new Error('محفظة الحساب غير موجودة.');
    const before = Number(wSnap.data().balance || 0);
    const after = Number((before + amount).toFixed(2));

    tx.set(doc(db, 'transactions', txKey), {
      txRef,
      idempotencyKey: txKey,
      txType: 'topup',
      fromAccountId: '',
      toAccountId: account.id,
      fromOwnerUid: auth.currentUser?.uid || '',
      toOwnerUid: account.ownerUid,
      participants: [account.ownerUid],
      amount,
      fee: 0,
      status: 'completed',
      note: note.slice(0, 300),
      fromName: 'الإدارة',
      toName: account.fullName,
      createdAt: serverTimestamp(),
    });
    tx.update(walletRef, {
      balance: after,
      lastTxKey: txKey,
      updatedAt: serverTimestamp(),
    });
    tx.set(doc(db, 'ledger_entries', `${txKey}_credit`), {
      txRef,
      idempotencyKey: txKey,
      accountId: account.id,
      ownerUid: account.ownerUid,
      txType: 'topup',
      side: 'credit',
      amount,
      balanceBefore: before,
      balanceAfter: after,
      note: note.slice(0, 300),
      createdAt: serverTimestamp(),
    });
    tx.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
      accountId: account.id,
      ownerUid: account.ownerUid,
      title: 'تغذية رصيد جديدة',
      body: `تمت تغذية محفظتك بمبلغ ${amount.toLocaleString('en-US')} ريال من الإدارة (${txRef}).`,
      kind: 'success',
      isRead: false,
      createdAt: serverTimestamp(),
    });
    tx.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
      'direct_topup',
      account.id,
      `تغذية مباشرة بمبلغ ${amount} ريال للحساب ${account.code}`,
    ));
  });

  return txRef;
}

export async function adminActivateAccount(account: Account, activationCode: string): Promise<void> {
  const cleanCode = activationCode.trim() || generateActivationCode();
  const activationCodeHash = await hashSecret(cleanCode);
  const batch = writeBatch(db);
  batch.update(doc(db, 'accounts', account.id), {
    kycStatus: 'approved',
    kycRejectReason: '',
    activationCodeHash,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
    accountId: account.id,
    ownerUid: account.ownerUid,
    title: 'تم تفعيل حسابك بنجاح',
    body: `أصبح حسابك ${account.code} مفعّلاً وجاهزاً لإجراء التحويلات وسداد الخدمات.`,
    kind: 'success',
    isRead: false,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'account_activated',
    account.id,
    `تفعيل الحساب ${account.code} مع كود تفعيل مشفر`,
  ));
  await batch.commit();
}

export async function adminRequestKycReupload(account: Account, reason: string): Promise<void> {
  const cleanReason = reason.trim() || 'الصور غير واضحة، يرجى إعادة رفع صورة الهوية الأمامية والخلفية.';
  const batch = writeBatch(db);
  batch.update(doc(db, 'accounts', account.id), {
    kycStatus: 'rejected',
    kycRejectReason: cleanReason.slice(0, 300),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
    accountId: account.id,
    ownerUid: account.ownerUid,
    title: 'يرجى إعادة رفع مستندات التوثيق',
    body: cleanReason.slice(0, 300),
    kind: 'warning',
    isRead: false,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'kyc_reupload_requested',
    account.id,
    `طلب إعادة رفع مستندات للحساب ${account.code}: ${cleanReason}`,
  ));
  await batch.commit();
}

export async function adminUpdateDailyLimit(account: Account, newLimit: number): Promise<void> {
  if (!Number.isFinite(newLimit) || newLimit < 0) throw new Error('أدخل حداً يومياً صحيحاً.');
  const batch = writeBatch(db);
  batch.update(doc(db, 'accounts', account.id), {
    dailyTransferLimit: newLimit,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'daily_limit_updated',
    account.id,
    `تعديل الحد اليومي للحساب ${account.code} إلى ${newLimit} ريال`,
  ));
  await batch.commit();
}

export async function adminUnlockAccountPin(account: Account): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'accounts', account.id), {
    pinFailedAttempts: 0,
    pinLockedUntil: 0,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
    accountId: account.id,
    ownerUid: account.ownerUid,
    title: 'تم فك قفل رمز PIN',
    body: 'يمكنك الآن استخدام رمز PIN المحفظة مجدداً.',
    kind: 'info',
    isRead: false,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'pin_unlocked',
    account.id,
    `فك قفل PIN للحساب ${account.code}`,
  ));
  await batch.commit();
}

export async function adminToggleAccountBlock(account: Account, block: boolean): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'accounts', account.id), {
    isBlocked: block,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'directory', account.code), {
    isBlocked: block,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'directory', `PHONE_${account.phone}`), {
    isBlocked: block,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    block ? 'account_blocked' : 'account_unblocked',
    account.id,
    `${block ? 'حظر' : 'إلغاء حظر'} الحساب ${account.code}`,
  ));
  await batch.commit();
}

export async function adminCreateQuickAccount(input: {
  fullName: string;
  phone: string;
  accountType: AccountType;
  activityType?: string;
  activityName?: string;
  city?: string;
  openingBalance?: number;
}): Promise<{ code: string; activationCode: string; tempPassword: string; accountId: string }> {
  const adminUser = auth.currentUser;
  if (!adminUser) throw new Error('يجب تسجيل الدخول بحساب الإدارة.');
  const phone = normalizeYemenPhone(input.phone);
  if (!/^(77|73|71|70)\d{7}$/.test(phone)) {
    throw new Error('رقم الهاتف يجب أن يكون يمنياً ويبدأ بـ 77 / 73 / 71 / 70.');
  }
  const existingPhone = await getDoc(doc(db, 'directory', `PHONE_${phone}`));
  if (existingPhone.exists()) throw new Error('رقم الهاتف مسجل مسبقاً.');

  const activationCode = generateActivationCode();
  const tempPassword = generateTempPassword();
  const [activationCodeHash, passwordHash] = await Promise.all([
    hashSecret(activationCode),
    hashSecret(tempPassword),
  ]);
  const openingBalance = Math.max(0, Number(input.openingBalance || 0));

  const created = await runTransaction(db, async (tx) => {
    const counterRef = doc(db, 'counters', 'account_seq');
    const cSnap = await tx.get(counterRef);
    let seqNumber = 10001;
    if (!cSnap.exists()) {
      tx.set(counterRef, { nextNumber: 10002, updatedAt: serverTimestamp() });
    } else {
      seqNumber = Number(cSnap.data().nextNumber || 10001);
      tx.update(counterRef, { nextNumber: seqNumber + 1, updatedAt: serverTimestamp() });
    }
    const code = `MQB-${seqNumber}`;
    const accountId = `mqb_${seqNumber}`;

    tx.set(doc(db, 'accounts', accountId), {
      id: accountId,
      ownerUid: adminUser.uid,
      code,
      fullName: input.fullName.trim().slice(0, 150),
      phone,
      passwordHash,
      mustChangePassword: true,
      hasPin: false,
      pinHash: '',
      pinFailedAttempts: 0,
      pinLockedUntil: 0,
      accountType: input.accountType,
      kycStatus: 'approved',
      kycRejectReason: '',
      idType: '',
      idNumber: '',
      idFrontData: '',
      idBackData: '',
      activationCodeHash,
      isBlocked: false,
      activityType: (input.activityType || '').slice(0, 60),
      activityName: (input.activityName || '').slice(0, 150),
      address: '',
      city: (input.city || '').slice(0, 80),
      district: '',
      dailyTransferLimit: input.accountType === 'point' || input.accountType === 'agent' ? 500000 : 200000,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.set(doc(db, 'wallets', accountId), {
      accountId,
      ownerUid: adminUser.uid,
      currency: 'YER',
      balance: openingBalance,
      totalTransfers: 0,
      totalPurchases: 0,
      updatedAt: serverTimestamp(),
    });

    const dirEntry = {
      accountId,
      ownerUid: adminUser.uid,
      code,
      fullName: input.fullName.trim().slice(0, 150),
      accountType: input.accountType,
      activityType: (input.activityType || '').slice(0, 60),
      activityName: (input.activityName || '').slice(0, 150),
      city: (input.city || '').slice(0, 80),
      district: '',
      isBlocked: false,
      updatedAt: serverTimestamp(),
    };
    tx.set(doc(db, 'directory', code), dirEntry);
    tx.set(doc(db, 'directory', `PHONE_${phone}`), dirEntry);

    if (openingBalance > 0) {
      const txKey = generateIdempotencyKey('open');
      const txRef = generateTxRef('OPN');
      tx.set(doc(db, 'transactions', txKey), {
        txRef,
        idempotencyKey: txKey,
        txType: 'topup',
        fromAccountId: '',
        toAccountId: accountId,
        fromOwnerUid: adminUser.uid,
        toOwnerUid: adminUser.uid,
        participants: [adminUser.uid],
        amount: openingBalance,
        fee: 0,
        status: 'completed',
        note: 'رصيد افتتاحي عند إنشاء الحساب من الإدارة',
        fromName: 'الإدارة',
        toName: input.fullName.trim(),
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'ledger_entries', `${txKey}_credit`), {
        txRef,
        idempotencyKey: txKey,
        accountId,
        ownerUid: adminUser.uid,
        txType: 'topup',
        side: 'credit',
        amount: openingBalance,
        balanceBefore: 0,
        balanceAfter: openingBalance,
        note: 'رصيد افتتاحي',
        createdAt: serverTimestamp(),
      });
    }

    tx.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
      'quick_account_created',
      accountId,
      `إنشاء حساب سريع ${code} (${input.accountType}) برصيد افتتاحي ${openingBalance} ريال`,
    ));

    return { code, accountId };
  });

  return { ...created, activationCode, tempPassword };
}

export async function getAppSettings(): Promise<AppSettings> {
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'global'));
    if (snap.exists()) {
      const data = snap.data() as Partial<AppSettings>;
      return {
        sarToYerRate: Number(data.sarToYerRate || DEFAULT_SAR_TO_YER_RATE),
        pointCommissionPercent: Number(
          data.pointCommissionPercent !== undefined ? data.pointCommissionPercent : DEFAULT_POINT_COMMISSION_PERCENT,
        ),
        supportWhatsapp: String(data.supportWhatsapp || SUPPORT_WHATSAPP_PHONE),
        updatedAt: data.updatedAt,
      };
    }
  } catch {
    // Fall back to catalog defaults if settings doc is not initialized yet
  }
  return {
    sarToYerRate: DEFAULT_SAR_TO_YER_RATE,
    pointCommissionPercent: DEFAULT_POINT_COMMISSION_PERCENT,
    supportWhatsapp: SUPPORT_WHATSAPP_PHONE,
  };
}

export async function adminSaveAppSettings(input: {
  sarToYerRate: number;
  pointCommissionPercent: number;
  supportWhatsapp: string;
}): Promise<AppSettings> {
  const sarToYerRate = Number(input.sarToYerRate);
  const pointCommissionPercent = Number(input.pointCommissionPercent);
  const supportWhatsapp = input.supportWhatsapp.replace(/[^\d+]/g, '').slice(0, 20);
  if (!Number.isFinite(sarToYerRate) || sarToYerRate < 1 || sarToYerRate > 10000) {
    throw new Error('أدخل سعر صرف ريال سعودي صحيح.');
  }
  if (!Number.isFinite(pointCommissionPercent) || pointCommissionPercent < 0 || pointCommissionPercent > 25) {
    throw new Error('نسبة عمولة النقاط يجب أن تكون بين 0% و 25%.');
  }
  if (supportWhatsapp.length < 6) {
    throw new Error('أدخل رقم واتساب الدعم بشكل صحيح.');
  }
  await setDoc(doc(db, 'app_settings', 'global'), {
    sarToYerRate,
    pointCommissionPercent,
    supportWhatsapp,
    updatedAt: serverTimestamp(),
  });
  await setDoc(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'settings_updated',
    'global',
    `تعديل الإعدادات: سعر السعودي ${sarToYerRate} · عمولة النقاط ${pointCommissionPercent}%`,
  ));
  return { sarToYerRate, pointCommissionPercent, supportWhatsapp };
}

export async function getCurrentStaffRole(email?: string | null, emailVerified?: boolean): Promise<StaffRoleType | null> {
  if (!email) return null;
  const normalized = email.trim().toLowerCase();
  if (isUserAdminEmail(normalized)) return 'super_admin';
  if (!emailVerified) return null;
  try {
    const snap = await getDoc(doc(db, 'staff_roles', normalized));
    if (!snap.exists()) return null;
    const data = snap.data() as StaffMember;
    return data.isActive ? data.role : null;
  } catch {
    return null;
  }
}

export async function adminFetchStaffMembers(): Promise<StaffMember[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staff_roles'), limit(50)));
    return snap.docs.map((d) => d.data() as StaffMember);
  } catch {
    return [];
  }
}

export async function adminSaveStaffMember(input: {
  email: string;
  name: string;
  role: StaffRoleType;
  isActive: boolean;
}): Promise<void> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('أدخل بريداً إلكترونياً صحيحاً.');
  }
  const ref = doc(db, 'staff_roles', email);
  const existing = await getDoc(ref);
  await setDoc(ref, {
    email,
    name: input.name.trim().slice(0, 120) || email,
    role: input.role,
    isActive: input.isActive,
    createdAt: existing.exists() ? existing.data().createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await setDoc(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'staff_role_saved',
    email,
    `صلاحية موظف ${email}: ${input.role} (${input.isActive ? 'نشط' : 'معطل'})`,
  ));
}

export async function adminDeleteStaffMember(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  await deleteDoc(doc(db, 'staff_roles', normalized));
  await setDoc(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'staff_role_deleted',
    normalized,
    `حذف صلاحية الموظف ${normalized}`,
  ));
}

export async function fetchVerifiedPoints(city?: string, activityType?: string): Promise<DirectoryEntry[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'directory'),
        where('accountType', 'in', ['point', 'merchant', 'agent']),
        limit(80),
      ),
    );
    const seen = new Set<string>();
    const results: DirectoryEntry[] = [];
    for (const d of snap.docs) {
      const entry = d.data() as DirectoryEntry;
      if (entry.isBlocked) continue;
      if (seen.has(entry.accountId)) continue;
      if (city && city !== 'الكل' && entry.city !== city) continue;
      if (activityType && activityType !== 'الكل' && entry.activityType !== activityType) continue;
      seen.add(entry.accountId);
      results.push(entry);
    }
    return results.sort((a, b) => (a.activityName || a.fullName).localeCompare(b.activityName || b.fullName, 'ar'));
  } catch (error) {
    console.warn('fetchVerifiedPoints error:', error);
    return [];
  }
}

export async function submitSupportTicket(params: {
  account: Account;
  subject: string;
  message: string;
  txRef?: string;
}): Promise<string> {
  const subject = params.subject.trim();
  const message = params.message.trim();
  if (subject.length < 2) throw new Error('أدخل عنوان التذكرة.');
  if (message.length < 5) throw new Error('اشرح مشكلتك بوضوح (5 أحرف على الأقل).');
  const ticketId = generateIdempotencyKey('tkt');
  const ticketRef = generateTxRef('TKT');
  const payload: Record<string, unknown> = {
    ticketRef,
    accountId: params.account.id,
    ownerUid: params.account.ownerUid,
    customerName: params.account.fullName,
    customerCode: params.account.code,
    subject: subject.slice(0, 150),
    message: message.slice(0, 1000),
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.txRef && params.txRef.trim()) {
    payload.txRef = params.txRef.trim().slice(0, 60);
  }
  await setDoc(doc(db, 'support_tickets', ticketId), payload);
  return ticketRef;
}

export async function fetchMyTickets(accountId: string, ownerUid: string): Promise<SupportTicket[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'support_tickets'), where('ownerUid', '==', ownerUid), limit(30)),
    );
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as SupportTicket) }))
      .filter((t) => t.accountId === accountId)
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch {
    return [];
  }
}

export async function adminReplyTicket(ticket: SupportTicket, reply: string, status: 'open' | 'resolved' = 'resolved'): Promise<void> {
  if (!ticket.id) return;
  const cleanReply = reply.trim();
  if (cleanReply.length < 2) throw new Error('أدخل نص الرد أولاً.');
  const batch = writeBatch(db);
  batch.update(doc(db, 'support_tickets', ticket.id), {
    adminReply: cleanReply.slice(0, 1000),
    status,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', generateIdempotencyKey('notif')), {
    accountId: ticket.accountId,
    ownerUid: ticket.ownerUid,
    title: `رد الدعم على التذكرة ${ticket.ticketRef}`,
    body: cleanReply.slice(0, 380),
    kind: 'info',
    isRead: false,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'audit_logs', generateIdempotencyKey('audit')), auditPayload(
    'ticket_replied',
    ticket.accountId,
    `الرد على التذكرة ${ticket.ticketRef} (${status})`,
  ));
  await batch.commit();
}

export async function adminFetchDashboardSnapshot(role: StaffRoleType = 'super_admin'): Promise<{
  accounts: Account[];
  wallets: Record<string, Wallet>;
  orders: OrderRecord[];
  topupRequests: TopupRequest[];
  tickets: SupportTicket[];
  staffMembers: StaffMember[];
  settings: AppSettings;
  auditLogs: { id: string; action: string; details: string; createdAt: Timestamp }[];
}> {
  const safeDocs = async <T,>(p: Promise<{ docs: { id: string; data: () => unknown }[] }>): Promise<{ id: string; data: () => T }[]> => {
    try {
      const s = await p;
      return s.docs as { id: string; data: () => T }[];
    } catch {
      return [];
    }
  };

  const [accDocs, walDocs, ordDocs, topDocs, audDocs, tktDocs, settings, staffMembers] = await Promise.all([
    safeDocs<Account>(getDocs(query(collection(db, 'accounts'), limit(200)))),
    safeDocs<Wallet>(getDocs(query(collection(db, 'wallets'), limit(200)))),
    safeDocs<OrderRecord>(getDocs(query(collection(db, 'orders'), limit(100)))),
    safeDocs<TopupRequest>(getDocs(query(collection(db, 'topup_requests'), limit(100)))),
    safeDocs<{ action: string; details: string; createdAt: Timestamp }>(getDocs(query(collection(db, 'audit_logs'), limit(80)))),
    role === 'accountant'
      ? Promise.resolve([])
      : safeDocs<SupportTicket>(getDocs(query(collection(db, 'support_tickets'), limit(80)))),
    getAppSettings(),
    role === 'super_admin' ? adminFetchStaffMembers() : Promise.resolve([]),
  ]);

  const accounts = accDocs.map((d) => d.data());
  const wallets: Record<string, Wallet> = {};
  walDocs.forEach((d) => {
    wallets[d.id] = d.data();
  });
  const orders = ordDocs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  const topupRequests = topDocs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  const tickets = tktDocs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  const auditLogs = audDocs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

  return { accounts, wallets, orders, topupRequests, tickets, staffMembers, settings, auditLogs };
}

export async function findShortCodeAccountByPhone(phone: string): Promise<Account | null> {
  const clean = normalizeYemenPhone(phone);
  const snap = await getDocs(query(collection(db, 'accounts'), where('phone', '==', clean), limit(1)));
  if (snap.empty) return null;
  return snap.docs[0].data() as Account;
}
