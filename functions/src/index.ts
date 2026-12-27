import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

admin.initializeApp();
const db = admin.firestore();

const SUPER_ADMIN_EMAIL = 'mrme4456662@gmail.com';
const PBKDF2_ITERATIONS = 100000;

function verifyPbkdf2(secret: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]) || PBKDF2_ITERATIONS;
  const saltHex = parts[2];
  const expectedHex = parts[3];
  const derived = crypto.pbkdf2Sync(secret, Buffer.from(saltHex, 'hex'), iterations, 32, 'sha256').toString('hex');
  return crypto.timingSafeEqual(Buffer.from(derived, 'hex'), Buffer.from(expectedHex, 'hex'));
}

async function assertStaffRole(
  auth: { uid: string; token: Record<string, unknown> } | undefined,
  allowedRoles: Array<'super_admin' | 'accountant' | 'support'>,
): Promise<string> {
  if (!auth || !auth.token.email_verified || typeof auth.token.email !== 'string') {
    throw new HttpsError('unauthenticated', 'يتطلب حساب Google موثّق.');
  }
  const email = auth.token.email.toLowerCase();
  if (email === SUPER_ADMIN_EMAIL) return 'super_admin';
  const snap = await db.collection('staff_roles').doc(email).get();
  if (!snap.exists) throw new HttpsError('permission-denied', 'غير مصرح لك بهذا الإجراء.');
  const data = snap.data() as { role: 'super_admin' | 'accountant' | 'support'; isActive: boolean };
  if (!data.isActive || !allowedRoles.includes(data.role)) {
    throw new HttpsError('permission-denied', 'صلاحيتك لا تسمح بتنفيذ هذا الإجراء.');
  }
  return data.role;
}

/**
 * Server-authoritative atomic transfer / point payment with PBKDF2 PIN check
 */
export const mqbTransfer = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'سجّل الدخول أولاً.');
  const { senderAccountId, recipientCode, amount, pin, idempotencyKey, txType = 'transfer', note = '' } = request.data as {
    senderAccountId: string;
    recipientCode: string;
    amount: number;
    pin: string;
    idempotencyKey: string;
    txType?: 'transfer' | 'point_pay';
    note?: string;
  };
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new HttpsError('invalid-argument', 'أدخل مبلغاً صحيحاً.');
  }
  const senderSnap = await db.collection('accounts').doc(senderAccountId).get();
  if (!senderSnap.exists) throw new HttpsError('not-found', 'حساب المرسل غير موجود.');
  const sender = senderSnap.data() as {
    id: string;
    ownerUid: string;
    fullName: string;
    code: string;
    pinHash: string;
    isBlocked: boolean;
    dailyTransferLimit: number;
  };
  if (sender.ownerUid !== request.auth.uid) {
    throw new HttpsError('permission-denied', 'لا تملك صلاحية التحويل من هذا الحساب.');
  }
  if (sender.isBlocked) throw new HttpsError('failed-precondition', 'الحساب محظور.');
  if (!verifyPbkdf2(String(pin || ''), sender.pinHash)) {
    throw new HttpsError('permission-denied', 'رمز PIN غير صحيح.');
  }

  const dirSnap = await db.collection('directory').doc(recipientCode.trim().toUpperCase()).get();
  if (!dirSnap.exists) throw new HttpsError('not-found', 'حساب المستقبل غير موجود.');
  const recipient = dirSnap.data() as {
    accountId: string;
    ownerUid: string;
    fullName: string;
    activityName?: string;
    accountType: string;
    isBlocked: boolean;
  };
  if (recipient.isBlocked) throw new HttpsError('failed-precondition', 'حساب المستقبل محظور.');

  const settingsSnap = await db.collection('app_settings').doc('global').get();
  const commPercent = settingsSnap.exists ? Number(settingsSnap.data()?.pointCommissionPercent ?? 1.5) : 1.5;
  const commission =
    txType === 'point_pay' && ['point', 'merchant', 'agent'].includes(recipient.accountType)
      ? Math.round(amount * (commPercent / 100) * 100) / 100
      : 0;

  return db.runTransaction(async (tx) => {
    const txRefDoc = db.collection('transactions').doc(idempotencyKey);
    const existing = await tx.get(txRefDoc);
    if (existing.exists) return existing.data();

    const sWalletRef = db.collection('wallets').doc(sender.id);
    const rWalletRef = db.collection('wallets').doc(recipient.accountId);
    const [sW, rW] = await Promise.all([tx.get(sWalletRef), tx.get(rWalletRef)]);
    const sBal = Number(sW.data()?.balance || 0);
    const rBal = Number(rW.data()?.balance || 0);
    if (sBal < amount) throw new HttpsError('failed-precondition', 'رصيدك غير كافٍ.');

    const sAfter = Number((sBal - amount).toFixed(2));
    const rAfter = Number((rBal + amount).toFixed(2));
    const txRef = `${txType === 'point_pay' ? 'PAY' : 'TX'}-${Date.now().toString(36).toUpperCase()}`;

    tx.set(txRefDoc, {
      txRef,
      idempotencyKey,
      txType,
      fromAccountId: sender.id,
      toAccountId: recipient.accountId,
      fromOwnerUid: sender.ownerUid,
      toOwnerUid: recipient.ownerUid,
      participants: Array.from(new Set([sender.ownerUid, recipient.ownerUid])),
      amount,
      fee: 0,
      status: 'completed',
      note: String(note || `تحويل إلى ${recipient.fullName}`).slice(0, 300),
      fromName: sender.fullName,
      toName: recipient.activityName || recipient.fullName,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    tx.update(sWalletRef, {
      balance: sAfter,
      totalTransfers: Number((Number(sW.data()?.totalTransfers || 0) + amount).toFixed(2)),
      lastTxKey: idempotencyKey,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    tx.update(rWalletRef, {
      balance: rAfter,
      commissionBalance: Number((Number(rW.data()?.commissionBalance || 0) + commission).toFixed(2)),
      commissionEarned: Number((Number(rW.data()?.commissionEarned || 0) + commission).toFixed(2)),
      lastTxKey: idempotencyKey,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { txRef, balanceAfter: sAfter, commissionEarned: commission };
  });
});

/**
 * Server-authoritative top-up approval (Accountant / Super Admin only)
 */
export const mqbApproveTopup = onCall(async (request) => {
  await assertStaffRole(request.auth, ['super_admin', 'accountant']);
  const { requestId } = request.data as { requestId: string };
  if (!requestId) throw new HttpsError('invalid-argument', 'requestId مطلوب.');

  return db.runTransaction(async (tx) => {
    const reqRef = db.collection('topup_requests').doc(requestId);
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists) throw new HttpsError('not-found', 'الطلب غير موجود.');
    const reqData = reqSnap.data() as {
      accountId: string;
      ownerUid: string;
      customerName: string;
      bankName: string;
      requestRef: string;
      amount: number;
      status: string;
    };
    if (reqData.status !== 'pending') throw new HttpsError('failed-precondition', 'تمت معالجة الطلب مسبقاً.');

    const wRef = db.collection('wallets').doc(reqData.accountId);
    const wSnap = await tx.get(wRef);
    const before = Number(wSnap.data()?.balance || 0);
    const after = Number((before + reqData.amount).toFixed(2));
    const txKey = `top_${requestId}`;
    const txRef = `TOP-${Date.now().toString(36).toUpperCase()}`;

    tx.update(reqRef, { status: 'approved', updatedAt: admin.firestore.FieldValue.serverTimestamp() });
    tx.update(wRef, {
      balance: after,
      lastTxKey: txKey,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    tx.set(db.collection('notifications').doc(), {
      accountId: reqData.accountId,
      ownerUid: reqData.ownerUid,
      title: 'تم اعتماد التغذية وإضافة الرصيد',
      body: `أُضيف ${reqData.amount.toLocaleString('en-US')} ريال لمحفظتك (${txRef}).`,
      kind: 'success',
      isRead: false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { txRef, balanceAfter: after };
  });
});

/**
 * Push notification hook (FCM) triggered on every new /notifications/{id} doc
 */
export const mqbPushOnNotification = onDocumentCreated('notifications/{notifId}', async (event) => {
  const data = event.data?.data() as { ownerUid?: string; title?: string; body?: string } | undefined;
  if (!data?.ownerUid || !data.title) return;

  const tokenSnap = await db.collection('fcm_tokens').doc(data.ownerUid).get();
  const token = tokenSnap.data()?.token as string | undefined;
  if (!token) return;

  await admin.messaging().send({
    token,
    notification: { title: data.title, body: data.body || '' },
  });
});
