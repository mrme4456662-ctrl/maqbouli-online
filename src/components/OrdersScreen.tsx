import { useState } from 'react';
import { CheckCircle2, Clock3, ReceiptText, RotateCcw, X, XCircle } from 'lucide-react';
import type { ReceiptPayload } from './ReceiptModal';
import { formatDateTimeAr, formatYER } from '../lib/crypto';
import type { OrderRecord, OrderStatus, RepeatOrderDraft } from '../types/app';

const STATUS_META: Record<OrderStatus, { label: string; color: string; bg: string; icon: typeof Clock3 }> = {
  pending: { label: 'قيد التنفيذ', color: 'text-[#f59e0b]', bg: 'bg-[#f59e0b]/12 border-[#f59e0b]/35', icon: Clock3 },
  completed: { label: 'ناجح', color: 'text-[#22c55e]', bg: 'bg-[#22c55e]/12 border-[#22c55e]/35', icon: CheckCircle2 },
  failed: { label: 'فشل + استرجاع تلقائي', color: 'text-[#ef4444]', bg: 'bg-[#ef4444]/12 border-[#ef4444]/35', icon: XCircle },
  rejected: { label: 'مرفوض', color: 'text-[#ef4444]', bg: 'bg-[#ef4444]/12 border-[#ef4444]/35', icon: XCircle },
};

interface OrdersScreenProps {
  orders: OrderRecord[];
  onOpenReceipt?: (payload: ReceiptPayload) => void;
  onRepeatOrder?: (draft: RepeatOrderDraft) => void;
}

export function OrdersScreen({ orders, onOpenReceipt, onRepeatOrder }: OrdersScreenProps) {
  const [selected, setSelected] = useState<OrderRecord | null>(null);

  return (
    <div className="p-4 pb-24 space-y-4">
      <div className="space-y-1">
        <h1 className="text-[20px] font-bold text-[#e6c36e]">طلباتي</h1>
        <p className="text-xs text-[#9AA8BC]">اضغط على أي طلب لعرض التفاصيل الكاملة</p>
      </div>

      {orders.length === 0 ? (
        <div className="card-surface-soft p-6 text-center text-sm text-[#9AA8BC]">
          لا توجد طلبات مسجلة حتى الآن.
        </div>
      ) : (
        <div className="space-y-2.5">
          {orders.map((order) => {
            const meta = STATUS_META[order.status] || STATUS_META.pending;
            const Icon = meta.icon;
            return (
              <button
                key={order.id || order.orderRef}
                type="button"
                onClick={() => setSelected(order)}
                className="w-full card-surface p-4 text-right space-y-2.5 hover:border-[#ffd97d]/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="ltr-num text-xs text-[#ffd97d] font-bold">{order.orderRef}</span>
                  <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${meta.color}`}>
                    <Icon className="w-3.5 h-3.5" />
                    {meta.label}
                  </span>
                </div>

                <div className="flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-white truncate">
                      {order.serviceName} — {order.packageName}
                    </p>
                    <p className="text-xs text-[#9AA8BC] truncate">
                      المستهدف: <span className="ltr-num text-white/90">{order.target}</span>
                    </p>
                  </div>
                  <span className="ltr-num text-[14px] font-bold text-[#e6c36e] shrink-0">
                    {formatYER(order.amount)} YER
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-[440px] phone-canvas-bg border border-[#ffd97d]/30 rounded-t-[24px] sm:rounded-[20px] p-5 space-y-4 animate-sheet-up">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-[#e6c36e]">تفاصيل الطلب</h2>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-white/5 flex items-center justify-center text-[#9AA8BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-[13px]">
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">رقم الطلب</span>
                <span className="ltr-num text-[#ffd97d] font-bold">{selected.orderRef}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">القسم</span>
                <span className="text-white">{selected.category}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">الخدمة</span>
                <span className="text-white font-bold">{selected.serviceName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">الباقة</span>
                <span className="text-white">{selected.packageName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">الرقم المستهدف</span>
                <span className="ltr-num text-white">{selected.target}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">طريقة الدفع</span>
                <span className="text-white">{selected.paymentMethod === 'wallet' ? 'رصيد المحفظة' : 'واتساب'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">المبلغ</span>
                <span className="ltr-num text-[#ffd97d] font-bold">{formatYER(selected.amount)} YER</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">التاريخ</span>
                <span className="text-white">{formatDateTimeAr(selected.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9AA8BC]">الحالة</span>
                <span className={`font-bold ${STATUS_META[selected.status]?.color || 'text-white'}`}>
                  {STATUS_META[selected.status]?.label || selected.status}
                </span>
              </div>
              {selected.status === 'rejected' && selected.paymentMethod === 'wallet' && (
                <p className="text-xs text-[#22c55e] bg-[#22c55e]/10 border border-[#22c55e]/30 rounded-xl px-3 py-2">
                  تم استرجاع مبلغ هذا الطلب تلقائياً إلى رصيد محفظتك.
                </p>
              )}
            </div>

            {onOpenReceipt && (
              <button
                type="button"
                onClick={() =>
                  onOpenReceipt({
                    title: `إيصال طلب - ${selected.serviceName}`,
                    ref: selected.orderRef,
                    amount: selected.amount,
                    currency: 'YER',
                    statusLabel: STATUS_META[selected.status]?.label || selected.status,
                    statusTone:
                      selected.status === 'completed'
                        ? 'success'
                        : selected.status === 'pending'
                          ? 'warning'
                          : 'danger',
                    date: selected.createdAt,
                    rows: [
                      { label: 'القسم', value: selected.category },
                      { label: 'الخدمة', value: selected.serviceName },
                      { label: 'الباقة', value: selected.packageName },
                      { label: 'المستهدف', value: selected.target, ltr: true },
                      { label: 'طريقة الدفع', value: selected.paymentMethod === 'wallet' ? 'رصيد المحفظة' : 'واتساب' },
                    ],
                  })
                }
                className="btn-outline-gold w-full flex items-center justify-center gap-2"
              >
                <ReceiptText className="w-4 h-4" />
                <span>عرض وتحميل الإيصال (PNG)</span>
              </button>
            )}

            {onRepeatOrder && (
              <button
                type="button"
                onClick={() => {
                  const draft: RepeatOrderDraft = {
                    categoryTitle: selected.category,
                    serviceName: selected.serviceName,
                    packageName: selected.packageName,
                    target: selected.target,
                  };
                  setSelected(null);
                  onRepeatOrder(draft);
                }}
                className="btn-gold w-full flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>إعادة هذا الطلب</span>
              </button>
            )}

            <button type="button" onClick={() => setSelected(null)} className="w-full h-10 text-xs text-[#9AA8BC]">
              إغلاق
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
