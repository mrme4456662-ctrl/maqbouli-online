import type { Timestamp } from 'firebase/firestore';

export type AccountType = 'user' | 'agent' | 'merchant' | 'point';
export type KycStatus = 'pending' | 'approved' | 'rejected' | 'reupload';
export type IdType = 'national_id' | 'passport' | 'license' | '';
export type TxType = 'transfer' | 'topup' | 'purchase' | 'commission' | 'refund' | 'point_pay' | 'exchange';
export type OrderStatus = 'pending' | 'completed' | 'failed' | 'rejected';
export type TopupStatus = 'pending' | 'approved' | 'rejected';
export type BankName =
  | 'الحساب اليمني'
  | 'الحساب السعودي'
  | 'الكريمي'
  | 'أم فلوس'
  | 'ون كاش'
  | 'حوالة';
export type CurrencyCode = 'YER' | 'SAR';
export type StaffRoleType = 'super_admin' | 'accountant' | 'support';

export interface Account {
  id: string;
  ownerUid: string;
  code: string;
  fullName: string;
  phone: string;
  passwordHash: string;
  mustChangePassword: boolean;
  hasPin: boolean;
  pinHash: string;
  pinFailedAttempts: number;
  pinLockedUntil: number;
  accountType: AccountType;
  kycStatus: KycStatus;
  kycRejectReason?: string;
  idType?: IdType;
  idNumber?: string;
  idFrontData?: string;
  idBackData?: string;
  activationCodeHash?: string;
  isBlocked: boolean;
  activityType?: string;
  activityName?: string;
  address?: string;
  city?: string;
  district?: string;
  dailyTransferLimit: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DirectoryEntry {
  accountId: string;
  ownerUid: string;
  code: string;
  fullName: string;
  accountType: AccountType;
  activityType?: string;
  activityName?: string;
  city?: string;
  district?: string;
  isBlocked: boolean;
  updatedAt: Timestamp;
}

export interface Wallet {
  accountId: string;
  ownerUid: string;
  currency: 'YER';
  balance: number;
  sarBalance?: number;
  totalTransfers: number;
  totalPurchases: number;
  commissionBalance?: number;
  commissionEarned?: number;
  lastTxKey?: string;
  updatedAt: Timestamp;
}

export interface TransactionRecord {
  txRef: string;
  idempotencyKey: string;
  txType: TxType;
  fromAccountId: string;
  toAccountId: string;
  fromOwnerUid: string;
  toOwnerUid: string;
  participants: string[];
  amount: number;
  fee: number;
  currency?: CurrencyCode;
  status: 'completed' | 'pending' | 'rejected';
  note: string;
  fromName: string;
  toName: string;
  createdAt: Timestamp;
}

export interface LedgerEntry {
  id?: string;
  txRef: string;
  idempotencyKey: string;
  accountId: string;
  ownerUid: string;
  txType: TxType;
  side: 'debit' | 'credit';
  currency?: CurrencyCode;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  note: string;
  createdAt: Timestamp;
}

export interface OrderRecord {
  id?: string;
  orderRef: string;
  accountId: string;
  ownerUid: string;
  customerName: string;
  idempotencyKey: string;
  paymentMethod: 'wallet' | 'whatsapp';
  category: string;
  serviceName: string;
  packageName: string;
  target: string;
  amount: number;
  promoCode?: string;
  discountAmount?: number;
  status: OrderStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TopupRequest {
  id?: string;
  requestRef: string;
  accountId: string;
  ownerUid: string;
  customerName: string;
  customerCode: string;
  bankName: BankName;
  bankAccountNumber?: string;
  amount: number;
  currency?: CurrencyCode;
  creditCurrency?: CurrencyCode;
  originalAmount?: number;
  exchangeRate?: number;
  referenceNo?: string;
  receiptData?: string;
  status: TopupStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ShortPayCode {
  accountId: string;
  ownerUid: string;
  customerName: string;
  customerCode: string;
  codeHash: string;
  expiresAt: number;
  usedAt: number;
  attempts: number;
  createdAt: Timestamp;
}

export interface AppNotification {
  id?: string;
  accountId: string;
  ownerUid: string;
  title: string;
  body: string;
  kind: 'info' | 'success' | 'warning' | 'danger';
  isRead: boolean;
  createdAt: Timestamp;
}

export interface AuditLog {
  id?: string;
  actorUid: string;
  actorEmail: string;
  role: string;
  action: string;
  targetAccountId: string;
  details: string;
  createdAt: Timestamp;
}

export interface AdminConfig {
  email: string;
  passcodeHash: string;
  failedAttempts: number;
  lockedUntil: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface AppSettings {
  sarToYerRate: number;
  pointCommissionPercent: number;
  supportWhatsapp: string;
  updatedAt?: Timestamp;
}

export interface StaffMember {
  email: string;
  name: string;
  role: StaffRoleType;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SupportTicket {
  id?: string;
  ticketRef: string;
  accountId: string;
  ownerUid: string;
  customerName: string;
  customerCode: string;
  subject: string;
  message: string;
  txRef?: string;
  status: 'open' | 'resolved';
  adminReply?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface SavedBeneficiary {
  code: string;
  fullName: string;
  accountType: AccountType;
  activityName?: string;
}

export interface PromoCode {
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BillReminder {
  id: string;
  categoryTitle: string;
  serviceName: string;
  packageName: string;
  target: string;
  dayOfMonth: number;
  amountYER: number;
}

export interface RepeatOrderDraft {
  categoryTitle: string;
  serviceName: string;
  packageName: string;
  target: string;
}

export type CustomerScreen =
  | 'home'
  | 'transfer'
  | 'topup'
  | 'services'
  | 'pay_point'
  | 'statement'
  | 'orders'
  | 'account'
  | 'notifications'
  | 'security';

export interface ServicePackage {
  id: string;
  name: string;
  priceYER: number;
  description: string;
}

export interface ServiceItem {
  id: string;
  name: string;
  targetLabel: string;
  targetPlaceholder: string;
  packages: ServicePackage[];
}

export interface ServiceCategory {
  id: string;
  title: string;
  shortTitle: string;
  iconName:
    | 'MessageCircle'
    | 'Gamepad2'
    | 'Smartphone'
    | 'Wifi'
    | 'Globe'
    | 'Cpu'
    | 'Sparkles'
    | 'Receipt'
    | 'CreditCard';
  services: ServiceItem[];
}
