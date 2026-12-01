import { useState } from 'react';
import { ArrowRight, Calculator, Check, Star, X } from 'lucide-react';
import { calculateStarsPrice, formatUsd, formatUzs } from '../lib/starsPricing';
import type { DashboardData } from '../types/dashboard';
import { StatusLabel, formatProviderName, formatShortTime } from './StatusLabel';

interface OverviewViewProps {
  data: DashboardData;
  onNavigate: (tab: 'simulator' | 'packages' | 'orders' | 'integrations') => void;
  onOrderAction: (orderId: string, action: 'approve' | 'reject' | 'deliver') => void;
}

export function OverviewView({ data, onNavigate, onOrderAction }: OverviewViewProps) {
  const { metrics, orders, config } = data;
  const recentOrders = orders.slice(0, 5);
  const [widgetStars, setWidgetStars] = useState(250);
  const [widgetPromo, setWidgetPromo] = useState('');

  const matchedPromo = data.promoCodes.find(
    (p) => p.active && p.code.toUpperCase() === widgetPromo.trim().toUpperCase(),
  );
  const widgetCalc = calculateStarsPrice(
    Math.min(100000, Math.max(50, Number(widgetStars) || 50)),
    data.rates,
    0,
    matchedPromo ? matchedPromo.discountPercent : 0,
  );

  const paymentModeLabel =
    config.paymentMode === 'manual' ? "Qo'lda tasdiqlash (Karta)" : "Avto to'lov (Webhook)";

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section aria-label="Asosiy ko'rsatkichlar" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Jami tushum</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
            {formatUzs(metrics.totalRevenueUzs)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {metrics.deliveredOrders} ta bajarilgan buyurtma
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Sof foyda</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-emerald-700 font-mono tabular-nums">
            +{formatUzs(metrics.totalProfitUzs)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            Ustama: {data.rates.markupPercent}% · Taklif: {data.rates.referralPercent}%
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Sotilgan Telegram Stars</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums flex items-center gap-1.5">
            <Star className="w-5 h-5 text-amber-500 fill-amber-500 shrink-0" />
            {new Intl.NumberFormat('uz-UZ').format(metrics.totalStarsSold)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
            {metrics.activeUsersCount} ta ro'yxatdan o'tgan xaridor
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Tasdiq kutilmoqda</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-sky-700 font-mono tabular-nums">
            {metrics.awaitingVerificationCount} ta chek
          </p>
          <p className="mt-1.5 text-xs text-slate-500 truncate">
            Rejim: {paymentModeLabel}
          </p>
        </div>
      </section>

      {/* Main Split: Action Readiness + Recent Orders */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Bot va to'lov holati</h2>
            <p className="mt-1 text-sm text-slate-600 leading-relaxed">
              Hozirda to'lovlar karta orqali qo'lda tasdiqlanadi. Avto to'lovlar kerak bo'lganda keyinchalik Telegram admin panelga qo'shiladi.
            </p>
          </div>

          <div className="divide-y divide-slate-100 text-sm">
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">To'lov rejimi</span>
              <span className={`font-medium ${config.paymentMode === 'manual' ? 'text-sky-700' : 'text-emerald-700'}`}>
                {config.paymentMode === 'manual' ? "Qo'lda tasdiqlash" : "Avto to'lov"}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">Qabul kartasi</span>
              <span className="font-mono text-xs text-slate-800 truncate">
                {config.manualCardNumber}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">Telegram Bot API</span>
              <span className={`font-medium ${config.hasTelegramBotToken ? 'text-emerald-700' : 'text-amber-700'}`}>
                {config.hasTelegramBotToken
                  ? config.telegramBotUsername.startsWith('@')
                    ? config.telegramBotUsername
                    : `@${config.telegramBotUsername}`
                  : 'Sandbox tayyor'}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-slate-600">Fragment API</span>
              <span className={`font-medium ${config.hasFragmentCredentials ? 'text-emerald-700' : 'text-amber-700'}`}>
                {config.hasFragmentCredentials ? 'Ulangan' : 'Sandbox'}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('simulator')}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Bot simulyatorini ochish
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('integrations')}
              className="w-full inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              To'lov rejimi va API sozlamalari
            </button>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">So'nggi buyurtmalar</h2>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-sm font-medium text-sky-600 hover:text-sky-700 transition-colors whitespace-nowrap shrink-0"
            >
              Barchasini ko'rish
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-3">Buyurtma</th>
                  <th className="py-2.5 px-3">Qabul qiluvchi</th>
                  <th className="py-2.5 px-2.5 text-right">Mahsulot</th>
                  <th className="py-2.5 px-2.5 text-right">Summa</th>
                  <th className="py-2.5 px-2.5">Holat</th>
                  <th className="py-2.5 px-3 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-mono text-xs font-medium text-slate-800 tabular-nums">
                        {order.id}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {formatProviderName(order.paymentProvider)} · {formatShortTime(order.createdAt)}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900 max-w-[130px] truncate">
                      {order.recipientUsername}
                    </td>
                    <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {order.productType === 'premium' && order.premiumMonths
                        ? `👑 ${order.premiumMonths} oy`
                        : `${order.stars} ⭐`}
                    </td>
                    <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatUzs(order.amountUzs)}
                    </td>
                    <td className="py-3 px-2.5 whitespace-nowrap">
                      <StatusLabel status={order.status} />
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      {order.status === 'awaiting_verification' && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOrderAction(order.id, 'approve')}
                            aria-label={`${order.id} tasdiqlash`}
                            title="Tasdiqlash"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5 shrink-0" />
                            <span>Tasdiqlash</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOrderAction(order.id, 'reject')}
                            aria-label={`${order.id} rad etish`}
                            title="Rad etish"
                            className="p-1 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      {(order.status === 'pending_payment' || order.status === 'failed') && (
                        <button
                          type="button"
                          onClick={() => onOrderAction(order.id, 'deliver')}
                          className="text-xs font-medium text-sky-600 hover:text-sky-700 hover:underline whitespace-nowrap"
                        >
                          Yuborish
                        </button>
                      )}
                      {order.status === 'delivered' && (
                        <span className="text-xs font-mono text-slate-400">
                          {order.fragmentTxHash?.slice(0, 10) || 'Tayyor'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Interactive Stars Calculator Widget */}
      <section aria-label="Tezkor Stars kalkulyator widgeti" className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <Calculator className="w-5 h-5 text-sky-600 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Tezkor Stars Kalkulyator Widgeti</h2>
              <p className="text-xs text-slate-500">
                Xaridor uchun tezkor narx va sof foydani hisoblang yoki bot simulyatorida sinang
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {[100, 250, 500, 1000, 2500].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setWidgetStars(preset)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  widgetStars === preset
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {preset} ⭐
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-2">
            <label htmlFor="overview-calc-stars" className="block text-xs font-medium text-slate-700 mb-1">
              Stars (50–100 000)
            </label>
            <input
              id="overview-calc-stars"
              type="number"
              min={50}
              max={100000}
              value={widgetStars}
              onChange={(e) => setWidgetStars(Number(e.target.value) || 50)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="overview-calc-promo" className="block text-xs font-medium text-slate-700 mb-1">
              Promokod (ixtiyoriy)
            </label>
            <input
              id="overview-calc-promo"
              type="text"
              value={widgetPromo}
              onChange={(e) => setWidgetPromo(e.target.value)}
              placeholder="START10"
              className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="md:col-span-5 grid grid-cols-3 gap-3 text-sm">
            <div>
              <p className="text-xs text-slate-500">Mijoz narxi</p>
              <p className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                {formatUzs(widgetCalc.finalUzs)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">USD / TON</p>
              <p className="mt-0.5 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                {formatUsd(widgetCalc.finalUsd)} · {widgetCalc.finalTon}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Sof foyda</p>
              <p className="mt-0.5 font-mono font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                +{formatUzs(widgetCalc.netProfitUzs)}
              </p>
            </div>
          </div>

          <div className="md:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={() => onNavigate('simulator')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Botda sinash
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
