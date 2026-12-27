import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  Bell,
  ClipboardList,
  Grid2x2,
  Home,
  QrCode,
  User as UserIcon,
  X,
} from 'lucide-react';
import { AccountScreen, NotificationsScreen } from './components/AccountScreen';
import { AdminPanel } from './components/AdminPanel';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { AuthScreens, ForcePasswordChangeScreen } from './components/AuthScreens';
import { BiometricLockScreen } from './components/BiometricLockScreen';
import { BrandLogo } from './components/BrandLogo';
import { CustomerHome } from './components/CustomerHome';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrdersScreen } from './components/OrdersScreen';
import { PayAtPointScreen } from './components/PayAtPointScreen';
import { ReceiptModal, type ReceiptPayload } from './components/ReceiptModal';
import { ServicesScreen } from './components/ServicesScreen';
import { StatementScreen } from './components/StatementScreen';
import { TopupScreen } from './components/TopupScreen';
import { TransferScreen } from './components/TransferScreen';
import {
  DEFAULT_POINT_COMMISSION_PERCENT,
  DEFAULT_SAR_TO_YER_RATE,
  SUPPORT_WHATSAPP_PHONE,
} from './data/catalog';
import { getAppSettings, getCurrentStaffRole } from './lib/api';
import { triggerDeviceNotification } from './lib/alerts';
import { isBiometricLockEnabled } from './lib/biometric';
import { auth, db, handleFirestoreError, OperationType, signOutUser, testConnection } from './lib/firebase';
import type {
  Account,
  AppNotification,
  AppSettings,
  CustomerScreen,
  LedgerEntry,
  OrderRecord,
  RepeatOrderDraft,
  ServiceCategory,
  StaffRoleType,
  Wallet,
} from './types/app';

function AlMaqbouliApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [staffRole, setStaffRole] = useState<StaffRoleType | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings>({
    sarToYerRate: DEFAULT_SAR_TO_YER_RATE,
    pointCommissionPercent: DEFAULT_POINT_COMMISSION_PERCENT,
    supportWhatsapp: SUPPORT_WHATSAPP_PHONE,
  });

  const [activeAccount, setActiveAccount] = useState<Account | null>(null);
  const [linkedAccount, setLinkedAccount] = useState<Account | null>(null);
  const [appLocked, setAppLocked] = useState(false);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [liveToast, setLiveToast] = useState<{ title: string; body: string } | null>(null);
  const [receiptPayload, setReceiptPayload] = useState<ReceiptPayload | null>(null);

  const [view, setView] = useState<'customer' | 'admin'>('customer');
  const [screen, setScreen] = useState<CustomerScreen>('home');
  const [selectedCategory, setSelectedCategory] = useState<ServiceCategory | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<string | undefined>(undefined);
  const [repeatDraft, setRepeatDraft] = useState<RepeatOrderDraft | null>(null);
  const [openKycModal, setOpenKycModal] = useState(false);

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifsInitializedRef = useRef(false);

  useEffect(() => {
    window.__MQB_BOOTED__ = true;
    void testConnection();
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        setAuthReady(true);
      }
    }, 1500);

    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        settled = true;
        window.clearTimeout(timeoutId);
        setFirebaseUser(user);
        setAuthReady(true);
        if (!user) {
          setStaffRole(null);
          setActiveAccount(null);
          setLinkedAccount(null);
          setAppLocked(false);
          setWallet(null);
          setLedger([]);
          setOrders([]);
          setNotifications([]);
          setView('customer');
          seenNotifIdsRef.current = new Set();
          notifsInitializedRef.current = false;
        }
      },
      (err) => {
        settled = true;
        window.clearTimeout(timeoutId);
        console.warn('Auth listener error:', err);
        setAuthReady(true);
      },
    );
    return () => {
      window.clearTimeout(timeoutId);
      unsub();
    };
  }, []);

  // Load dynamic app settings & staff role whenever Firebase user changes
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    let alive = true;
    void getAppSettings().then((s) => {
      if (alive) setAppSettings(s);
    });
    void getCurrentStaffRole(firebaseUser.email, firebaseUser.emailVerified).then((r) => {
      if (alive) setStaffRole(r);
    });
    return () => {
      alive = false;
    };
  }, [authReady, firebaseUser]);

  // Watch own account document by uid
  const uid = firebaseUser?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'accounts', uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Account;
          setLinkedAccount(data);
          setActiveAccount((prev) => (prev && prev.id === data.id ? data : prev));
        } else {
          setLinkedAccount(null);
        }
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `accounts/${uid}`);
        } catch {
          setLinkedAccount(null);
        }
      },
    );
    return unsub;
  }, [authReady, uid]);

  // Live subscriptions for active account wallet, ledger, orders, notifications
  const accountId = activeAccount?.id;
  useEffect(() => {
    if (!authReady || !uid || !accountId) return;
    seenNotifIdsRef.current = new Set();
    notifsInitializedRef.current = false;

    const unsubWallet = onSnapshot(
      doc(db, 'wallets', accountId),
      (snap) => {
        setWallet(snap.exists() ? (snap.data() as Wallet) : null);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, `wallets/${accountId}`);
        } catch {
          // Keep last known wallet state on transient network failure
        }
      },
    );

    const unsubLedger = onSnapshot(
      query(collection(db, 'ledger_entries'), where('ownerUid', '==', uid), limit(100)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as LedgerEntry) }))
          .filter((e) => e.accountId === accountId)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setLedger(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'ledger_entries');
        } catch {
          // Keep last known ledger on transient network failure
        }
      },
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('ownerUid', '==', uid), limit(60)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as OrderRecord) }))
          .filter((o) => o.accountId === accountId)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setOrders(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'orders');
        } catch {
          // Keep last known orders on transient network failure
        }
      },
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('ownerUid', '==', uid), limit(50)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as AppNotification) }))
          .filter((n) => n.accountId === accountId)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));

        if (!notifsInitializedRef.current) {
          items.forEach((n) => {
            if (n.id) seenNotifIdsRef.current.add(n.id);
          });
          notifsInitializedRef.current = true;
        } else {
          const fresh = items.find((n) => n.id && !n.isRead && !seenNotifIdsRef.current.has(n.id));
          items.forEach((n) => {
            if (n.id) seenNotifIdsRef.current.add(n.id);
          });
          if (fresh) {
            setLiveToast({ title: fresh.title, body: fresh.body });
            triggerDeviceNotification(fresh.title, fresh.body);
          }
        }
        setNotifications(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'notifications');
        } catch {
          // Keep last known notifications on transient network failure
        }
      },
    );

    return () => {
      unsubWallet();
      unsubLedger();
      unsubOrders();
      unsubNotifs();
    };
  }, [authReady, uid, accountId]);

  useEffect(() => {
    if (!liveToast) return;
    const t = window.setTimeout(() => setLiveToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [liveToast]);

  const isAdmin = Boolean(staffRole);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleLogout = async () => {
    setActiveAccount(null);
    setAppLocked(false);
    setScreen('home');
    setView('customer');
    await signOutUser();
  };

  if (!authReady) {
    return (
      <div className="min-h-screen app-shell-bg flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <BrandLogo size="lg" />
          <p className="text-sm text-[#e6c36e]">جاري تشغيل المقبولي أونلاين...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen app-shell-bg flex justify-center">
      <div className="w-full max-w-[440px] min-h-screen phone-canvas-bg sm:border-x sm:border-[#ffd97d]/15 relative shadow-2xl overflow-x-hidden">
        <AppUpdateBanner />
        {/* Live Toast Banner */}
        {liveToast && (
          <div className="no-print fixed top-3 left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-[416px] z-50 rounded-2xl bg-[#112642] border border-[#ffd97d]/60 shadow-2xl p-3.5 flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#ffd97d]/15 text-[#ffd97d] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <button
              type="button"
              onClick={() => {
                setLiveToast(null);
                setScreen('notifications');
              }}
              className="flex-1 text-right min-w-0"
            >
              <p className="text-xs font-bold text-[#ffd97d] truncate">{liveToast.title}</p>
              <p className="text-[11px] text-white/90 line-clamp-2">{liveToast.body}</p>
            </button>
            <button
              type="button"
              aria-label="إغلاق"
              onClick={() => setLiveToast(null)}
              className="text-[#9AA8BC] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {view === 'admin' && isAdmin ? (
          <AdminPanel
            staffRole={staffRole || 'super_admin'}
            onBackToApp={() => setView('customer')}
          />
        ) : !activeAccount ? (
          <AuthScreens
            firebaseUser={firebaseUser}
            existingAccount={linkedAccount}
            supportWhatsapp={appSettings.supportWhatsapp}
            onAuthenticated={(acc) => {
              setActiveAccount(acc);
              setAppLocked(isBiometricLockEnabled(acc.id));
              setScreen('home');
            }}
            onOpenAdmin={() => setView('admin')}
          />
        ) : appLocked ? (
          <BiometricLockScreen
            account={activeAccount}
            onUnlock={() => setAppLocked(false)}
            onLogout={() => void handleLogout()}
          />
        ) : activeAccount.mustChangePassword ? (
          <ForcePasswordChangeScreen
            account={activeAccount}
            onChanged={(updated) => setActiveAccount(updated)}
          />
        ) : (
          <>
            {screen === 'home' && (
              <CustomerHome
                account={activeAccount}
                wallet={wallet}
                ledger={ledger}
                appSettings={appSettings}
                unreadCount={unreadCount}
                onNavigate={(next) => setScreen(next)}
                onSelectCategory={(cat, svcId) => {
                  setSelectedCategory(cat);
                  setSelectedServiceId(svcId);
                  setScreen('services');
                }}
                onRepeatDraft={(draft) => {
                  setRepeatDraft(draft);
                  setScreen('services');
                }}
                onOpenKycReupload={() => {
                  setOpenKycModal(true);
                  setScreen('account');
                }}
              />
            )}

            {screen === 'transfer' && (
              <TransferScreen
                account={activeAccount}
                wallet={wallet}
                onBack={() => setScreen('home')}
                onSuccess={() => {}}
                onOpenReceipt={(p) => setReceiptPayload(p)}
              />
            )}

            {screen === 'topup' && (
              <TopupScreen
                account={activeAccount}
                appSettings={appSettings}
                onBack={() => setScreen('home')}
              />
            )}

            {screen === 'services' && (
              <ServicesScreen
                account={activeAccount}
                wallet={wallet}
                initialCategory={selectedCategory}
                initialServiceId={selectedServiceId}
                repeatDraft={repeatDraft}
                onRepeatDraftConsumed={() => setRepeatDraft(null)}
                onBack={() => setScreen('home')}
                onOrderCreated={() => {}}
              />
            )}

            {screen === 'pay_point' && (
              <PayAtPointScreen
                account={activeAccount}
                wallet={wallet}
                onSuccess={() => {}}
                onOpenReceipt={(p) => setReceiptPayload(p)}
              />
            )}

            {screen === 'statement' && (
              <StatementScreen
                account={activeAccount}
                ledger={ledger}
                onBack={() => setScreen('home')}
                onOpenReceipt={(p) => setReceiptPayload(p)}
              />
            )}

            {screen === 'orders' && (
              <OrdersScreen
                orders={orders}
                onOpenReceipt={(p) => setReceiptPayload(p)}
                onRepeatOrder={(draft) => {
                  setRepeatDraft(draft);
                  setScreen('services');
                }}
              />
            )}

            {screen === 'account' && (
              <AccountScreen
                account={activeAccount}
                wallet={wallet}
                isAdmin={isAdmin}
                onAccountUpdated={(updated) => setActiveAccount(updated)}
                onOpenAdmin={() => setView('admin')}
                onLogout={handleLogout}
                initialKycModal={openKycModal}
              />
            )}

            {screen === 'notifications' && (
              <NotificationsScreen
                notifications={notifications}
                onBack={() => setScreen('home')}
              />
            )}

            {/* Fixed Bottom Bar: 5 Static Icons */}
            <nav className="no-print fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] z-40 bg-[#071222]/95 backdrop-blur-md border-t border-[#ffd97d]/20 grid grid-cols-5 h-[66px]">
              <button
                type="button"
                onClick={() => {
                  setOpenKycModal(false);
                  setScreen('home');
                }}
                className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold ${
                  screen === 'home' ? 'text-[#ffd97d]' : 'text-[#9AA8BC]'
                }`}
              >
                <Home className="w-5 h-5" />
                <span>الرئيسية</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenKycModal(false);
                  setScreen('services');
                }}
                className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold ${
                  screen === 'services' ? 'text-[#ffd97d]' : 'text-[#9AA8BC]'
                }`}
              >
                <Grid2x2 className="w-5 h-5" />
                <span>الخدمات</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenKycModal(false);
                  setScreen('pay_point');
                }}
                className="flex flex-col items-center justify-center -mt-4"
              >
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center border-2 shadow-lg transition-transform active:scale-95 ${
                    screen === 'pay_point'
                      ? 'bg-[#ffd97d] text-[#071222] border-[#ffd97d]'
                      : 'bg-[#e6c36e] text-[#071222] border-[#071222]'
                  }`}
                >
                  <QrCode className="w-6 h-6" />
                </div>
                <span
                  className={`text-[10px] font-bold mt-0.5 ${
                    screen === 'pay_point' ? 'text-[#ffd97d]' : 'text-[#9AA8BC]'
                  }`}
                >
                  ادفع
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenKycModal(false);
                  setScreen('orders');
                }}
                className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold ${
                  screen === 'orders' ? 'text-[#ffd97d]' : 'text-[#9AA8BC]'
                }`}
              >
                <ClipboardList className="w-5 h-5" />
                <span>طلباتي</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenKycModal(false);
                  setScreen('account');
                }}
                className={`flex flex-col items-center justify-center gap-1 text-[10px] font-bold ${
                  screen === 'account' ? 'text-[#ffd97d]' : 'text-[#9AA8BC]'
                }`}
              >
                <UserIcon className="w-5 h-5" />
                <span>حسابي</span>
              </button>
            </nav>
          </>
        )}

        <ReceiptModal
          payload={receiptPayload}
          onClose={() => setReceiptPayload(null)}
        />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AlMaqbouliApp />
    </ErrorBoundary>
  );
}
