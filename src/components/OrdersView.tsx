import { useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { formatUzs } from '../lib/starsPricing';
import type { OrderStatus, StarsOrder } from '../types/dashboard';
import { StatusLabel, formatProviderName, formatShortTime } from './StatusLabel';

interface OrdersViewProps {
  orders: StarsOrder[];
  onOrderAction: (orderId: string, action: 'approve' | 'reject' | 'deliver' | 'refund') => Promise<void>;
  onOpenSimulator: () => void;
}

const STATUS_FILTERS: Array<{ id: 'all' | OrderStatus; label: string }> = [
  { id: 'all', label: 'Barchasi' },
  { id: 'awaiting_verification', label: 'Tasdiq kutilmoqda' },
  { id: 'pending_payment', label: "To'lov kutilmoqda" },
  { id: 'delivered', label: 'Yetkazilgan' },
  { id: 'failed', label: 'Rad etilgan / Xato' },
  { id: 'refunded', label: 'Qaytarilgan' },
];

export function OrdersView({ orders, onOrderAction, onOpenSimulator }: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = orders.filter((order) => {
    const matchesStatus = statusFilter === 'all' || order.status === statusFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      order.id.toLowerCase().includes(q) ||
      order.recipientUsername.toLowerCase().includes(q) ||
      order.buyerUsername.toLowerCase().includes(q) ||
      (order.paymentProofNote?.toLowerCase().includes(q) ?? false);
    return matchesStatus && matchesQuery;
  });

  const handleAction = async (orderId: string, action: 'approve' | 'reject' | 'deliver' | 'refund') => {
    setBusyId(orderId);
    try {
      await onOrderAction(orderId, action);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === f.id
                  ? 'bg-white text-sky-700 ring-1 ring-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="orders-search" className="sr-only">
            Buyurtmalarni qidirish
          </label>
          <input
            id="orders-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ID yoki @username bo'yicha qidirish..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900">Mos buyurtmalar topilmadi</p>
          <p className="text-xs text-slate-500">
            Qidiruv so'zini o'zgartiring yoki bot simulyatori orqali yangi sinov buyurtmasini yarating.
          </p>
          <button
            type="button"
            onClick={onOpenSimulator}
            className="mt-2 inline-flex items-center px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
          >
            Simulyatorda sinash
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-3">Buyurtma / Chek</th>
                <th className="py-2.5 px-3">Qabul qiluvchi</th>
                <th className="py-2.5 px-3 text-right">Mahsulot</th>
                <th className="py-2.5 px-3 text-right">To'lov</th>
                <th className="py-2.5 px-3 text-right">Foyda</th>
                <th className="py-2.5 px-3">Holat</th>
                <th className="py-2.5 px-3 text-right">Boshqaruv</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((order) => (
                <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-mono text-xs font-medium text-slate-800 tabular-nums whitespace-nowrap">
                      {order.id} · {formatShortTime(order.createdAt)}
                    </div>
                    {order.paymentProofNote && (
                      <div className="mt-0.5 text-xs text-slate-500 max-w-[210px] truncate">
                        {order.paymentProofNote}
                      </div>
                    )}
                    {order.errorMessage && (
                      <div className="mt-0.5 text-xs text-rose-700 max-w-[210px] truncate">
                        {order.errorMessage}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-medium text-slate-900 max-w-[140px] truncate">{order.recipientUsername}</div>
                    <div className="text-xs text-slate-400 max-w-[140px] truncate">{order.buyerUsername}</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                    {order.productType === 'premium' && order.premiumMonths
                      ? `👑 ${order.premiumMonths} oy Premium`
                      : `${order.stars} ⭐`}
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <div className="font-mono tabular-nums text-slate-800">{formatUzs(order.amountUzs)}</div>
                    <div className="text-[11px] text-slate-400">{formatProviderName(order.paymentProvider)}</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                    +{formatUzs(order.profitUzs)}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <StatusLabel status={order.status} />
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    {order.status === 'awaiting_verification' && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => handleAction(order.id, 'approve')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Tasdiqlash</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === order.id}
                          onClick={() => handleAction(order.id, 'reject')}
                          aria-label={`${order.id} rad etish`}
                          title="Rad etish"
                          className="p-1 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {(order.status === 'pending_payment' || order.status === 'failed' || order.status === 'paid') && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => handleAction(order.id, 'deliver')}
                        className="text-xs font-medium text-sky-600 hover:text-sky-700 hover:underline disabled:opacity-50"
                      >
                        {order.status === 'failed' ? 'Qayta yuborish' : 'Tasdiqlab yuborish'}
                      </button>
                    )}
                    {order.status === 'delivered' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => handleAction(order.id, 'refund')}
                        className="text-xs font-medium text-slate-500 hover:text-rose-700 hover:underline disabled:opacity-50"
                      >
                        Qaytarish
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
