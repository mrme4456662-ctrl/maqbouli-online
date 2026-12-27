import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  ClipboardList,
  Grid2x2,
  Home,
  QrCode,
  User as UserIcon,
} from 'lucide-react';
import { AccountScreen, NotificationsScreen } from './components/AccountScreen';
import { AdminPanel } from './components/AdminPanel';
import { AuthScreens, ForcePasswordChangeScreen } from './components/AuthScreens';
import { BrandLogo } from './components/BrandLogo';
import { CustomerHome } from './components/CustomerHome';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OrdersScreen } from './components/OrdersScreen';
import { PayAtPointScreen } from './components/PayAtPointScreen';
import { ServicesScreen } from './components/ServicesScreen';
import { StatementScreen } from './components/StatementScreen';
import { TopupScreen } from './components/TopupScreen';
import { TransferScreen } from './components/TransferScreen';
import { isUserAdminEmail } from './lib/api';
import { auth, db, handleFirestoreError, OperationType, signOutUser, testConnection } from './lib/firebase';
import type {
  Account,
  AppNotification,
  CustomerScreen,
  LedgerEntry,
  OrderRecord,
  ServiceCategory,
  Wallet,
} from './types/app';

function AlMaqbouliApp() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [activeAccount, setActiveAccount] = useState<Account | null>(null);
  const [linkedAccount, setLinkedAccount] = useState<Account | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [view, setView] = useState<'customer' | 'admin'>('customer');
  const [screen, setScreen] = useState<CustomerScreen>('home');
  const [selectedCategory, setSelectedCategory] = useState<ServiceCategory | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState<string | undefined>(undefined);
  const [openKycModal, setOpenKycModal] = useState(false);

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
          setActiveAccount(null);
          setLinkedAccount(null);
          setWallet(null);
          setLedger([]);
          setOrders([]);
          setNotifications([]);
          setView('customer');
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

  const isAdmin = isUserAdminEmail(firebaseUser?.email);
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleLogout = async () => {
    setActiveAccount(null);
    setScreen('home');
    setView('customer');
    await signOutUser();
  };

  // Loading state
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

  // Phone-only centered shell (max-width 440px per Golden Reference)
  return (
    <div className="min-h-screen app-shell-bg flex justify-center">
      <div className="w-full max-w-[440px] min-h-screen phone-canvas-bg sm:border-x sm:border-[#ffd97d]/15 relative shadow-2xl overflow-x-hidden">
        {view === 'admin' && isAdmin ? (
          <AdminPanel onBackToApp={() => setView('customer')} />
        ) : !activeAccount ? (
          <AuthScreens
            firebaseUser={firebaseUser}
            existingAccount={linkedAccount}
            onAuthenticated={(acc) => {
              setActiveAccount(acc);
              setScreen('home');
            }}
            onOpenAdmin={() => setView('admin')}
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
                unreadCount={unreadCount}
                onNavigate={(next) => setScreen(next)}
                onSelectCategory={(cat, svcId) => {
                  setSelectedCategory(cat);
                  setSelectedServiceId(svcId);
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
              />
            )}

            {screen === 'topup' && (
              <TopupScreen
                account={activeAccount}
                onBack={() => setScreen('home')}
              />
            )}

            {screen === 'services' && (
              <ServicesScreen
                account={activeAccount}
                wallet={wallet}
                initialCategory={selectedCategory}
                initialServiceId={selectedServiceId}
                onBack={() => setScreen('home')}
                onOrderCreated={() => {}}
              />
            )}

            {screen === 'pay_point' && (
              <PayAtPointScreen
                account={activeAccount}
                wallet={wallet}
                onSuccess={() => {}}
              />
            )}

            {screen === 'statement' && (
              <StatementScreen
                account={activeAccount}
                ledger={ledger}
                onBack={() => setScreen('home')}
              />
            )}

            {screen === 'orders' && <OrdersScreen orders={orders} />}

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

            {/* Fixed Bottom Bar: 5 Static Icons per Golden Reference */}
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
