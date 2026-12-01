import { CheckCircle2, Clock, AlertTriangle, RotateCcw, ShieldAlert } from 'lucide-react';
import type { OrderStatus, PaymentProvider } from '../types/dashboard';

export function StatusLabel({ status }: { status: OrderStatus }) {
  switch (status) {
    case 'delivered':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Yetkazilgan
        </span>
      );
    case 'awaiting_verification':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          Tasdiq kutilmoqda
        </span>
      );
    case 'pending_payment':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          To'lov kutilmoqda
        </span>
      );
    case 'paid':
    case 'delivering':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Yuborilmoqda
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          Rad etildi / Xato
        </span>
      );
    case 'refunded':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap">
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          Qaytarilgan
        </span>
      );
  }
}

export function formatProviderName(provider: PaymentProvider): string {
  switch (provider) {
    case 'click':
      return 'Click.uz';
    case 'payme':
      return 'Payme.uz';
    case 'cryptobot':
      return 'CryptoBot';
    case 'telegram_xtr':
      return 'Telegram XTR';
    case 'card':
      return "Karta (Qo'lda)";
  }
}

export function formatShortTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });
}
