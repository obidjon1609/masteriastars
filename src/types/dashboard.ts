import type { CustomEmojiMap } from '../lib/telegramRichText';

export type OrderStatus =
  | 'pending_payment'
  | 'awaiting_verification'
  | 'paid'
  | 'delivering'
  | 'delivered'
  | 'failed'
  | 'refunded';

export type PaymentProvider = 'click' | 'payme' | 'cryptobot' | 'card' | 'telegram_xtr';

export interface PricingRates {
  usdToUzs: number;
  tonToUsd: number;
  wholesaleUsdPerStar: number;
  markupPercent: number;
  referralPercent: number;
}

export interface PriceBreakdown {
  stars: number;
  wholesaleUsd: number;
  wholesaleUzs: number;
  retailUsd: number;
  retailUzs: number;
  retailTon: number;
  discountAmountUzs: number;
  finalUzs: number;
  finalUsd: number;
  finalTon: number;
  netProfitUzs: number;
  netProfitUsd: number;
  marginPercent: number;
}

export interface PremiumPriceBreakdown {
  months: 3 | 6 | 12;
  wholesaleUsd: number;
  wholesaleUzs: number;
  retailUsd: number;
  retailUzs: number;
  retailTon: number;
  discountAmountUzs: number;
  finalUzs: number;
  finalUsd: number;
  finalTon: number;
  netProfitUzs: number;
  netProfitUsd: number;
  marginPercent: number;
}

export interface PremiumPlanWithPrice {
  id: string;
  months: 3 | 6 | 12;
  label: string;
  wholesaleUsd: number;
  active: boolean;
  pricing: PremiumPriceBreakdown;
}

export interface StarsPackageWithPrice {
  id: string;
  stars: number;
  label: string;
  discountPercent: number;
  popular?: boolean;
  active: boolean;
  pricing: PriceBreakdown;
}

export interface PromoCode {
  code: string;
  discountPercent: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
}

export interface StarsOrder {
  id: string;
  telegramUserId: number;
  buyerUsername: string;
  recipientUsername: string;
  productType?: 'stars' | 'premium';
  premiumMonths?: 3 | 6 | 12;
  stars: number;
  amountUzs: number;
  amountUsd: number;
  wholesaleUsd: number;
  profitUzs: number;
  paymentProvider: PaymentProvider;
  promoCode?: string;
  status: OrderStatus;
  paymentProofNote?: string;
  fragmentTxHash?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApiLogEntry {
  id: string;
  timestamp: string;
  source: 'telegram' | 'fragment' | 'click' | 'payme' | 'cryptobot' | 'simulator';
  method: string;
  endpoint: string;
  status: 'ok' | 'error' | 'sandbox';
  summary: string;
  payload?: unknown;
}

export interface MaskedConfig {
  telegramBotTokenMasked: string;
  hasTelegramBotToken: boolean;
  telegramBotUsername: string;
  telegramWebhookSecret?: never;
  hasTelegramWebhookSecret: boolean;
  botMode: 'sandbox' | 'polling' | 'webhook';
  paymentMode: 'manual' | 'auto';
  manualCardNumber: string;
  manualCardHolder: string;
  manualPaymentNote: string;
  fragmentHashMasked: string;
  hasFragmentCredentials: boolean;
  tonWalletAddress: string;
  clickServiceId: string;
  clickMerchantId: string;
  hasClickSecret: boolean;
  clickEnabled: boolean;
  paymeMerchantId: string;
  hasPaymeSecret: boolean;
  paymeEnabled: boolean;
  cryptobotTokenMasked: string;
  hasCryptobotToken: boolean;
  cryptobotEnabled: boolean;
  telegramXtrEnabled: boolean;
  supportUsername: string;
  adminTelegramId: string;
  webAppUrl: string;
  customEmojisEnabled: boolean;
  richMessagesEnabled: boolean;
  customEmojis: CustomEmojiMap;
}

export interface DashboardData {
  metrics: {
    totalOrders: number;
    deliveredOrders: number;
    awaitingVerificationCount: number;
    pendingOrders: number;
    failedOrders: number;
    totalRevenueUzs: number;
    totalProfitUzs: number;
    totalStarsSold: number;
    activeUsersCount: number;
  };
  rates: PricingRates;
  packages: StarsPackageWithPrice[];
  premiumPlans: PremiumPlanWithPrice[];
  promoCodes: PromoCode[];
  orders: StarsOrder[];
  logs: ApiLogEntry[];
  config: MaskedConfig;
  pollingRunning: boolean;
  webhookUrls: {
    telegram: string;
    click: string;
    payme: string;
    cryptobot: string;
  };
}

export interface AuthStatus {
  claimed: boolean;
  envManaged: boolean;
  authenticated: boolean;
  canResetViaTelegram?: boolean;
}

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
  copy_text?: { text: string };
  icon_custom_emoji_id?: string;
  style?: 'primary' | 'success' | 'danger';
}

export interface BotWidgetCard {
  type: 'calculator' | 'order_progress' | 'rate_ticker';
  title: string;
  subtitle?: string;
  stars?: number;
  premiumMonths?: 3 | 6 | 12;
  amountUzs?: number;
  amountUsd?: number;
  finalTon?: number;
  orderId?: string;
  statusLabel?: string;
  progressPercent?: number;
}

export interface BotReplyMessage {
  text: string;
  inlineKeyboard?: InlineKeyboardButton[][];
  replaceLastWidget?: boolean;
  widget?: BotWidgetCard;
  invoiceSummary?: {
    orderId: string;
    stars: number;
    premiumMonths?: 3 | 6 | 12;
    recipientUsername: string;
    amountUzs: number;
    amountUsd: number;
    provider: PaymentProvider;
    checkoutUrl?: string;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        initDataUnsafe?: {
          user?: {
            id: number;
            username?: string;
            first_name?: string;
          };
        };
        platform?: string;
        ready: () => void;
        expand: () => void;
        close: () => void;
      };
    };
  }
}
