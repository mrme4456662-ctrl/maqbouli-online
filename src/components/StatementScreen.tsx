import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, FileDown, ReceiptText, Search } from 'lucide-react';
import type { ReceiptPayload } from './ReceiptModal';
import { formatDateKey, formatDateTimeAr, formatYER } from '../lib/crypto';
import type { Account, LedgerEntry, TxType } from '../types/app';

const FILTERS: { id: 'all' | TxType; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'transfer', label: 'تحويل' },
  { id: 'topup', label: 'تغذية' },
  { id: 'purchase', label: 'شراء' },
  { id: 'exchange', label: 'تحويل عملة' },
  { id: 'commission', label: 'عمولة' },
  { id: 'refund', label: 'استرجاع' },
];

const TX_LABELS: Record<string, string> = {
  transfer: 'تحويل مالي',
  topup: 'تغذية رصيد',
  purchase: 'شراء خدمة',
  commission: 'عمولة نقطة',
  refund: 'استرجاع مبلغ',
  point_pay: 'دفع في نقطة',
  exchange: 'تحويل عملة',
};

interface StatementScreenProps {
  account: Account;
  ledger: LedgerEntry[];
  onBack: () => void;
  onOpenReceipt?: (payload: ReceiptPayload) => void;
}

export function StatementScreen({ account, ledger, onBack, onOpenReceipt }: StatementScreenProps) {
  const [filter, setFilter] = useState<'all' | TxType>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ledger.filter((entry) => {
      const matchType =
        filter === 'all' ||
        entry.txType === filter ||
        (filter === 'transfer' && entry.txType === 'point_pay');
      if (!matchType) return false;
      if (!q) return true;
      const dateKey = formatDateKey(entry.createdAt);
      return (
        dateKey.includes(q) ||
        String(entry.amount).includes(q) ||
        entry.note.toLowerCase().includes(q) ||
        entry.txRef.toLowerCase().includes(q)
      );
    });
  }, [ledger, filter, searchQuery]);

  const summary = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    for (const e of filtered) {
      if (e.currency === 'SAR' || e.txType === 'exchange') continue;
      if (e.side === 'credit') totalIn += Number(e.amount || 0);
      else totalOut += Number(e.amount || 0);
    }
    return { totalIn, totalOut };
  }, [filtered]);

  return (
    <div className="p-4 pb-24 space-y-4 print-area">
      <div className="flex items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="رجوع"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#ffd97d]"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-[19px] font-bold text-[#e6c36e]">كشف الحساب</h1>
            <p className="ltr-num text-xs text-[#9AA8BC]">{account.code}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="px-3.5 h-10 rounded-xl bg-[#112642] border border-[#ffd97d]/40 text-[#ffd97d] text-xs font-bold flex items-center gap-1.5 shrink-0"
        >
          <FileDown className="w-4 h-4" />
          <span>تصدير PDF</span>
        </button>
      </div>

      {/* Print-only header */}
      <div className="hidden print:block border-b pb-3 mb-4">
        <h2 className="text-xl font-bold">المقبولي أونلاين — كشف حساب مالي</h2>
        <p className="text-sm">الاسم: {account.fullName} · الكود: {account.code}</p>
        <p className="text-xs">تاريخ الإصدار: {new Date().toLocaleDateString('ar-YE')}</p>
      </div>

      {/* Filters */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1 no-print">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`px-3.5 h-9 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition-colors ${
              filter === f.id
                ? 'bg-[#e6c36e] text-[#071222] border-[#ffd97d]'
                : 'bg-[#0d1e34] text-[#9AA8BC] border-white/10'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Search by date or amount */}
      <div className="relative no-print">
        <Search className="w-4 h-4 text-[#9AA8BC] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="ابحث بالتاريخ (YYYY-MM-DD) أو المبلغ أو المرجع..."
          className="input-navy w-full pr-10 pl-4 text-[13px]"
        />
      </div>

      {filtered.length > 0 && (
        <div className="grid grid-cols-2 gap-2 no-print">
          <div className="card-surface p-3 flex items-center justify-between">
            <span className="text-[11px] text-[#9AA8BC]">إجمالي الوارد</span>
            <span className="ltr-num text-xs font-bold text-[#22c55e]">+{formatYER(summary.totalIn)}</span>
          </div>
          <div className="card-surface p-3 flex items-center justify-between">
            <span className="text-[11px] text-[#9AA8BC]">إجمالي الصادر</span>
            <span className="ltr-num text-xs font-bold text-[#ef4444]">-{formatYER(summary.totalOut)}</span>
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card-surface-soft p-6 text-center text-sm text-[#9AA8BC]">
          لا توجد عمليات مطابقة للبحث أو الفلتر المحدد.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((entry, idx) => {
            const isCredit = entry.side === 'credit';
            return (
              <div
                key={entry.id || `${entry.idempotencyKey}_${idx}`}
                onClick={() => {
                  if (!onOpenReceipt) return;
                  const cur = entry.currency === 'SAR' ? 'SAR' : 'YER';
                  onOpenReceipt({
                    title: TX_LABELS[entry.txType] || entry.txType,
                    ref: entry.txRef,
                    amount: entry.amount,
                    currency: cur,
                    statusLabel: isCredit ? 'عملية واردة مكتملة' : 'عملية صادرة مكتملة',
                    statusTone: isCredit ? 'success' : 'warning',
                    date: entry.createdAt,
                    rows: [
                      { label: 'الحساب', value: `${account.fullName} (${account.code})` },
                      { label: 'البيان', value: entry.note },
                      { label: 'الرصيد قبل', value: `${formatYER(entry.balanceBefore)} ${cur}`, ltr: true },
                      { label: 'الرصيد بعد', value: `${formatYER(entry.balanceAfter)} ${cur}`, ltr: true },
                    ],
                  });
                }}
                className="card-surface p-3.5 space-y-2.5 cursor-pointer hover:border-[#ffd97d]/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isCredit ? 'bg-[#22c55e]/15 text-[#22c55e]' : 'bg-[#ef4444]/15 text-[#ef4444]'
                      }`}
                    >
                      {isCredit ? <ArrowDownLeft className="w-5 h-5" /> : <ArrowUpRight className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-white">
                        {TX_LABELS[entry.txType] || entry.txType}
                      </p>
                      <p className="text-[12px] text-[#9AA8BC] break-words">{entry.note}</p>
                      <p className="text-[11px] text-[#9AA8BC]/75 mt-0.5">
                        {formatDateTimeAr(entry.createdAt)} · <span className="ltr-num">{entry.txRef}</span>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`ltr-num text-[14px] font-bold ${
                        isCredit ? 'text-[#22c55e]' : 'text-[#ef4444]'
                      }`}
                    >
                      {isCredit ? '+' : '-'}{formatYER(entry.amount)} {entry.currency === 'SAR' ? 'SAR' : 'YER'}
                    </span>
                    {onOpenReceipt && (
                      <span className="no-print text-[10px] text-[#ffd97d] flex items-center gap-0.5">
                        <ReceiptText className="w-3 h-3" />
                        <span>إيصال</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="border-t border-white/8 pt-2 flex items-center justify-between text-[11px] text-[#9AA8BC]">
                  <span>
                    الرصيد قبل: <span className="ltr-num text-white">{formatYER(entry.balanceBefore)}</span>
                  </span>
                  <span>
                    الرصيد بعد: <span className="ltr-num text-[#ffd97d] font-bold">{formatYER(entry.balanceAfter)}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
