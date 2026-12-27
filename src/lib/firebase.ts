import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  signInAnonymously,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore if browser/WebView restricts explicit persistence setup
});
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch {
    // Offline or restricted — ignore silently during boot
  }
}

function mapFirebaseAuthError(error: unknown, context: 'google' | 'anonymous'): string {
  const code = (error as { code?: string })?.code || '';
  const message = error instanceof Error ? error.message : '';

  if (code === 'auth/network-request-failed') {
    return 'تعذر الاتصال بالإنترنت. تحقق من الشبكة وحاول مجدداً.';
  }
  if (code === 'auth/too-many-requests') {
    return 'محاولات تسجيل دخول كثيرة جداً. انتظر دقائق ثم أعد المحاولة.';
  }
  if (code === 'auth/user-disabled') {
    return 'تم تعطيل هذا الحساب من قبل الإدارة.';
  }

  if (context === 'google') {
    if (code === 'auth/popup-closed-by-user') {
      return 'تم إغلاق نافذة تسجيل الدخول بحساب Google قبل الإكمال.';
    }
    if (code === 'auth/cancelled-popup-request') {
      return 'تم إلغاء الطلب السابق. اضغط مرة أخرى للمتابعة بحساب Google.';
    }
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment' ||
      code === 'auth/web-storage-unsupported'
    ) {
      return 'المتصفح أو التطبيق منع فتح نافذة Google. جرّب زر "الدخول المباشر برقم الهاتف" أو افتح التطبيق في متصفح Chrome.';
    }
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return `هذا النطاق (${host}) غير مصرح به في Firebase Auth. أضفه في Authorized domains أو استخدم الدخول المباشر برقم الهاتف.`;
    }
    if (code === 'auth/account-exists-with-different-credential') {
      return 'هذا البريد مسجل بطريقة دخول مختلفة.';
    }
    if (code === 'auth/internal-error') {
      return 'حدث خطأ داخلي أثناء الاتصال بـ Google. تحقق من اتصال الشبكة أو استخدم الدخول المباشر برقم الهاتف.';
    }
  } else {
    if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
      return 'الدخول المباشر بدون Google غير مفعّل بعد في لوحة Firebase (Authentication ← Sign-in method ← Anonymous). فعّله أو استخدم المتابعة بحساب Google.';
    }
  }

  return message && /[\u0600-\u06FF]/.test(message)
    ? message
    : 'تعذر تسجيل الدخول حالياً. تحقق من الاتصال بالإنترنت وحاول مجدداً.';
}

export async function signInWithGoogle() {
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error, 'google'));
  }
}

export async function signInDirectPhoneSession() {
  try {
    return await signInAnonymously(auth);
  } catch (error) {
    throw new Error(mapFirebaseAuthError(error, 'anonymous'));
  }
}

export async function signOutUser() {
  return signOut(auth);
}
