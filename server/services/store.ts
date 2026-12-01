import crypto from 'node:crypto';
import {
  DEFAULT_PACKAGES,
  DEFAULT_PREMIUM_PLANS,
  DEFAULT_PRICING_RATES,
  type PremiumMonths,
  type PremiumPlan,
  type PricingRates,
  type PromoCode,
  type StarsPackage,
} from '../../src/lib/starsPricing';
import {
  DEFAULT_CUSTOM_EMOJIS,
  sanitizeCustomEmojiId,
  type CustomEmojiKey,
  type CustomEmojiMap,
} from '../../src/lib/telegramRichText';
import { maskSecret, type StarsOrder } from './orderStateMachine';
import { createAdminAuthService, hashPassword } from './adminAuth';

export interface IntegrationConfig {
  telegramBotToken: string;
  telegramBotUsername: string;
  telegramWebhookSecret: string;
  botMode: 'sandbox' | 'polling' | 'webhook';
  paymentMode: 'manual' | 'auto';
  manualCardNumber: string;
  manualCardHolder: string;
  manualPaymentNote: string;
  fragmentHash: string;
  fragmentCookie: string;
  tonWalletAddress: string;
  clickServiceId: string;
  clickMerchantId: string;
  clickSecretKey: string;
  clickEnabled: boolean;
  paymeMerchantId: string;
  paymeSecretKey: string;
  paymeEnabled: boolean;
  cryptobotToken: string;
  cryptobotEnabled: boolean;
  telegramXtrEnabled: boolean;
  supportUsername: string;
  adminTelegramId: string;
  webAppUrl: string;
  customEmojisEnabled: boolean;
  richMessagesEnabled: boolean;
  customEmojis: CustomEmojiMap;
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

export interface BotUserProfile {
  telegramUserId: number;
  username: string;
  firstName: string;
  totalOrders: number;
  totalStarsBought: number;
  referralCode: string;
  referredBy?: string;
  referralEarningsUzs: number;
}

export interface BotSessionState {
  step:
    | 'idle'
    | 'awaiting_custom_stars'
    | 'awaiting_recipient_username'
    | 'awaiting_promo_code'
    | 'awaiting_payment_method'
    | 'awaiting_payment_receipt'
    | 'admin_awaiting_click_config'
    | 'admin_awaiting_payme_config'
    | 'admin_awaiting_card_config'
    | 'admin_awaiting_web_password';
  productType?: 'stars' | 'premium';
  selectedStars?: number;
  premiumMonths?: PremiumMonths;
  packageDiscountPercent?: number;
  recipientUsername?: string;
  promoCode?: string;
  promoDiscountPercent?: number;
  pendingOrderId?: string;
}

const authService = createAdminAuthService();

export { hashPassword };
export const isEnvPasscodeConfigured = authService.isEnvPasscodeConfigured;
export const isAdminClaimed = authService.isAdminClaimed;
export const claimAdminPasscode = authService.claimAdminPasscode;
export const verifyAdminPasscode = authService.verifyAdminPasscode;
export const issueAdminToken = authService.issueAdminToken;
export const verifyAdminToken = authService.verifyAdminToken;
export const revokeAdminToken = authService.revokeToken;
export const setNewAdminPasscode = authService.setNewAdminPasscode;
export const createAdminResetOtp = authService.createResetOtp;
export const verifyAdminResetOtpAndSetPassword = authService.verifyResetOtpAndSetPassword;

const config: IntegrationConfig = {
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  telegramBotUsername: (process.env.TELEGRAM_BOT_USERNAME || 'StarsFlowSellerBot').replace(/^@/, ''),
  telegramWebhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET || crypto.randomBytes(16).toString('hex'),
  botMode: process.env.TELEGRAM_BOT_TOKEN ? 'polling' : 'sandbox',
  paymentMode: process.env.PAYMENT_MODE === 'auto' ? 'auto' : 'manual',
  manualCardNumber: process.env.MANUAL_CARD_NUMBER || '8600 1204 7788 4512',
  manualCardHolder: process.env.MANUAL_CARD_HOLDER || 'STARSFLOW ADMIN',
  manualPaymentNote:
    process.env.MANUAL_PAYMENT_NOTE ||
    "Ko'rsatilgan kartaga aniq summani o'tkazing va to'lov cheki (skrinshot yoki xabar) ni yuboring.",
  fragmentHash: process.env.FRAGMENT_HASH || '',
  fragmentCookie: process.env.FRAGMENT_COOKIE || '',
  tonWalletAddress: process.env.TON_WALLET_ADDRESS || '',
  clickServiceId: process.env.CLICK_SERVICE_ID || '',
  clickMerchantId: process.env.CLICK_MERCHANT_ID || '',
  clickSecretKey: process.env.CLICK_SECRET_KEY || '',
  clickEnabled: process.env.CLICK_ENABLED === 'true',
  paymeMerchantId: process.env.PAYME_MERCHANT_ID || '',
  paymeSecretKey: process.env.PAYME_SECRET_KEY || '',
  paymeEnabled: process.env.PAYME_ENABLED === 'true',
  cryptobotToken: process.env.CRYPTOBOT_TOKEN || '',
  cryptobotEnabled: process.env.CRYPTOBOT_ENABLED === 'true',
  telegramXtrEnabled: process.env.TELEGRAM_XTR_ENABLED === 'true',
  supportUsername: process.env.SUPPORT_USERNAME || '@starsflow_support',
  adminTelegramId: process.env.ADMIN_TELEGRAM_ID || '',
  webAppUrl: (process.env.WEB_APP_URL || process.env.APP_URL || '').replace(/\/$/, ''),
  customEmojisEnabled: process.env.CUSTOM_EMOJIS_ENABLED !== 'false',
  richMessagesEnabled: process.env.RICH_MESSAGES_ENABLED !== 'false',
  customEmojis: Object.fromEntries(
    Object.entries(DEFAULT_CUSTOM_EMOJIS).map(([k, v]) => [k, { ...v }]),
  ) as CustomEmojiMap,
};

let pricingRates: PricingRates = { ...DEFAULT_PRICING_RATES };
let packages: StarsPackage[] = DEFAULT_PACKAGES.map((p) => ({ ...p }));
let premiumPlans: PremiumPlan[] = DEFAULT_PREMIUM_PLANS.map((p) => ({ ...p }));

const promoCodes: PromoCode[] = [
  { code: 'START10', discountPercent: 10, maxUses: 500, usedCount: 42, active: true },
  { code: 'VIP5', discountPercent: 5, maxUses: 1000, usedCount: 118, active: true },
];

const orders: StarsOrder[] = [
  {
    id: 'ORD-8422',
    telegramUserId: 641990112,
    buyerUsername: '@sardor_uzb',
    recipientUsername: '@sardor_uzb',
    stars: 250,
    amountUzs: 55800,
    amountUsd: 4.34,
    wholesaleUsd: 3.75,
    profitUzs: 7612,
    paymentProvider: 'card',
    status: 'awaiting_verification',
    paymentProofNote: "Chek yuborildi · Uzcard 55 800 so'm",
    createdAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 4).toISOString(),
  },
  {
    id: 'ORD-8421',
    telegramUserId: 591023441,
    buyerUsername: '@jasur_uz',
    recipientUsername: '@jasur_uz',
    stars: 500,
    amountUzs: 109400,
    amountUsd: 8.51,
    wholesaleUsd: 7.5,
    profitUzs: 13025,
    paymentProvider: 'click',
    status: 'delivered',
    fragmentTxHash: 'frag_tx_9f8a21c4e0',
    createdAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 17).toISOString(),
  },
  {
    id: 'ORD-8420',
    telegramUserId: 712309811,
    buyerUsername: '@madina_design',
    recipientUsername: '@bekzod_official',
    stars: 1000,
    amountUzs: 214200,
    amountUsd: 16.67,
    wholesaleUsd: 15.0,
    profitUzs: 21450,
    paymentProvider: 'payme',
    promoCode: 'VIP5',
    status: 'delivered',
    fragmentTxHash: 'frag_tx_3b119d7a22',
    createdAt: new Date(Date.now() - 1000 * 60 * 54).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 53).toISOString(),
  },
  {
    id: 'ORD-8419',
    telegramUserId: 409123775,
    buyerUsername: '@azizbek_ton',
    recipientUsername: '@azizbek_ton',
    stars: 250,
    amountUzs: 55800,
    amountUsd: 4.34,
    wholesaleUsd: 3.75,
    profitUzs: 7612,
    paymentProvider: 'cryptobot',
    status: 'delivered',
    fragmentTxHash: 'frag_tx_7c401a9f18',
    createdAt: new Date(Date.now() - 1000 * 60 * 115).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 114).toISOString(),
  },
  {
    id: 'ORD-8418',
    telegramUserId: 882310992,
    buyerUsername: '@dilshod_gamer',
    recipientUsername: '@dilshod_gamer',
    stars: 100,
    amountUzs: 22700,
    amountUsd: 1.77,
    wholesaleUsd: 1.5,
    profitUzs: 3425,
    paymentProvider: 'click',
    status: 'pending_payment',
    createdAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
  },
  {
    id: 'ORD-8417',
    telegramUserId: 311904412,
    buyerUsername: '@umid_pro',
    recipientUsername: '@umid_channel_owner',
    stars: 2500,
    amountUzs: 523500,
    amountUsd: 40.74,
    wholesaleUsd: 37.5,
    profitUzs: 41625,
    paymentProvider: 'payme',
    status: 'failed',
    errorMessage: "Fragment API hamyonida TON balansi yetarli emas (sinov xatosi).",
    createdAt: new Date(Date.now() - 1000 * 60 * 240).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 238).toISOString(),
  },
];

const botUsers = new Map<number, BotUserProfile>([
  [
    591023441,
    {
      telegramUserId: 591023441,
      username: '@jasur_uz',
      firstName: 'Jasur',
      totalOrders: 3,
      totalStarsBought: 1250,
      referralCode: 'ref_591023441',
      referralEarningsUzs: 9400,
    },
  ],
  [
    999000111,
    {
      telegramUserId: 999000111,
      username: '@demo_xaridor',
      firstName: 'Demo Foydalanuvchi',
      totalOrders: 1,
      totalStarsBought: 100,
      referralCode: 'ref_999000111',
      referralEarningsUzs: 0,
    },
  ],
]);

const botSessions = new Map<number, BotSessionState>();

const apiLogs: ApiLogEntry[] = [
  {
    id: 'log-1',
    timestamp: new Date(Date.now() - 1000 * 60 * 17).toISOString(),
    source: 'fragment',
    method: 'POST',
    endpoint: 'https://fragment.com/api?method=initBuyStarsRequest',
    status: 'sandbox',
    summary: '500 Stars @jasur_uz hisobiga muvaffaqiyatli yuborildi (ORD-8421)',
    payload: { recipient: 'jasur_uz', quantity: 500, txHash: 'frag_tx_9f8a21c4e0' },
  },
  {
    id: 'log-2',
    timestamp: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    source: 'click',
    method: 'POST',
    endpoint: '/api/webhooks/click',
    status: 'ok',
    summary: 'Click.uz Complete webhook qabul qilindi: 109 400 so‘m (ORD-8421)',
    payload: { merchant_trans_id: 'ORD-8421', amount: 109400, action: 1 },
  },
];

export const store = {
  getConfig(): IntegrationConfig {
    return config;
  },
  getMaskedConfig() {
    return {
      telegramBotTokenMasked: maskSecret(config.telegramBotToken),
      hasTelegramBotToken: Boolean(config.telegramBotToken),
      telegramBotUsername: config.telegramBotUsername,
      hasTelegramWebhookSecret: Boolean(config.telegramWebhookSecret),
      botMode: config.botMode,
      paymentMode: config.paymentMode,
      manualCardNumber: config.manualCardNumber,
      manualCardHolder: config.manualCardHolder,
      manualPaymentNote: config.manualPaymentNote,
      fragmentHashMasked: maskSecret(config.fragmentHash),
      hasFragmentCredentials: Boolean(config.fragmentHash && config.fragmentCookie),
      tonWalletAddress: config.tonWalletAddress,
      clickServiceId: config.clickServiceId,
      clickMerchantId: config.clickMerchantId,
      hasClickSecret: Boolean(config.clickSecretKey),
      clickEnabled: config.clickEnabled,
      paymeMerchantId: config.paymeMerchantId,
      hasPaymeSecret: Boolean(config.paymeSecretKey),
      paymeEnabled: config.paymeEnabled,
      cryptobotTokenMasked: maskSecret(config.cryptobotToken),
      hasCryptobotToken: Boolean(config.cryptobotToken),
      cryptobotEnabled: config.cryptobotEnabled,
      telegramXtrEnabled: config.telegramXtrEnabled,
      supportUsername: config.supportUsername,
      adminTelegramId: config.adminTelegramId,
      webAppUrl: config.webAppUrl,
      customEmojisEnabled: config.customEmojisEnabled,
      richMessagesEnabled: config.richMessagesEnabled,
      customEmojis: Object.fromEntries(
        Object.entries(config.customEmojis).map(([k, v]) => [k, { ...v }]),
      ) as CustomEmojiMap,
    };
  },
  updateConfig(patch: Partial<IntegrationConfig>) {
    for (const [key, value] of Object.entries(patch)) {
      if (typeof value === 'string') {
        const typedKey = key as keyof IntegrationConfig;
        if (
          value.trim().length > 0 ||
          [
            'supportUsername',
            'adminTelegramId',
            'tonWalletAddress',
            'telegramBotUsername',
            'clickServiceId',
            'clickMerchantId',
            'paymeMerchantId',
            'manualCardNumber',
            'manualCardHolder',
            'manualPaymentNote',
            'webAppUrl',
          ].includes(key)
        ) {
          const cleaned = key === 'webAppUrl' ? value.trim().replace(/\/$/, '') : value.trim();
          (config[typedKey] as unknown as string) = cleaned;
        }
      }
    }
    if (typeof patch.clickEnabled === 'boolean') {
      config.clickEnabled = patch.clickEnabled;
    }
    if (typeof patch.paymeEnabled === 'boolean') {
      config.paymeEnabled = patch.paymeEnabled;
    }
    if (typeof patch.cryptobotEnabled === 'boolean') {
      config.cryptobotEnabled = patch.cryptobotEnabled;
    }
    if (typeof patch.telegramXtrEnabled === 'boolean') {
      config.telegramXtrEnabled = patch.telegramXtrEnabled;
    }
    if (typeof patch.customEmojisEnabled === 'boolean') {
      config.customEmojisEnabled = patch.customEmojisEnabled;
    }
    if (typeof patch.richMessagesEnabled === 'boolean') {
      config.richMessagesEnabled = patch.richMessagesEnabled;
    }
    if (patch.customEmojis && typeof patch.customEmojis === 'object') {
      for (const key of Object.keys(DEFAULT_CUSTOM_EMOJIS) as CustomEmojiKey[]) {
        const nextEntry = patch.customEmojis[key];
        if (nextEntry && typeof nextEntry === 'object') {
          const cleanId = sanitizeCustomEmojiId(String(nextEntry.emojiId || ''));
          if (cleanId) {
            config.customEmojis[key].emojiId = cleanId;
          }
          if (typeof nextEntry.fallback === 'string' && nextEntry.fallback.trim()) {
            config.customEmojis[key].fallback = nextEntry.fallback.trim().slice(0, 8);
          }
        }
      }
    }
    if (patch.botMode && ['sandbox', 'polling', 'webhook'].includes(patch.botMode)) {
      config.botMode = patch.botMode;
    }
    if (patch.paymentMode && ['manual', 'auto'].includes(patch.paymentMode)) {
      config.paymentMode = patch.paymentMode;
    }
    return this.getMaskedConfig();
  },
  getPricingRates(): PricingRates {
    return { ...pricingRates };
  },
  updatePricingRates(patch: Partial<PricingRates>): PricingRates {
    pricingRates = {
      ...pricingRates,
      ...patch,
    };
    return { ...pricingRates };
  },
  getPackages(): StarsPackage[] {
    return packages.map((p) => ({ ...p }));
  },
  setPackages(next: StarsPackage[]): StarsPackage[] {
    packages = next.map((p) => ({ ...p }));
    return this.getPackages();
  },
  getPremiumPlans(): PremiumPlan[] {
    return premiumPlans.map((p) => ({ ...p }));
  },
  setPremiumPlans(next: PremiumPlan[]): PremiumPlan[] {
    premiumPlans = next
      .filter((p) => p.months === 3 || p.months === 6 || p.months === 12)
      .map((p) => ({
        id: p.id || `prem-${p.months}`,
        months: p.months,
        label: p.label?.trim() || `${p.months} oy Telegram Premium`,
        wholesaleUsd: Math.max(1, Number(p.wholesaleUsd) || 1),
        active: Boolean(p.active),
      }));
    return this.getPremiumPlans();
  },
  getPromoCodes(): PromoCode[] {
    return promoCodes.map((p) => ({ ...p }));
  },
  findActivePromo(code: string): PromoCode | undefined {
    const upper = code.trim().toUpperCase();
    return promoCodes.find((p) => p.code === upper && p.active && p.usedCount < p.maxUses);
  },
  addPromoCode(promo: PromoCode): PromoCode[] {
    const cleanCode = promo.code.trim().toUpperCase();
    const existing = promoCodes.find((p) => p.code === cleanCode);
    if (existing) {
      existing.discountPercent = promo.discountPercent;
      existing.maxUses = promo.maxUses;
      existing.active = promo.active;
    } else {
      promoCodes.unshift({ ...promo, code: cleanCode, usedCount: 0 });
    }
    return this.getPromoCodes();
  },
  togglePromoCode(code: string): PromoCode[] {
    const item = promoCodes.find((p) => p.code === code.toUpperCase());
    if (item) item.active = !item.active;
    return this.getPromoCodes();
  },
  incrementPromoUsage(code: string) {
    const item = promoCodes.find((p) => p.code === code.toUpperCase());
    if (item) item.usedCount += 1;
  },
  getOrders(): StarsOrder[] {
    return [...orders];
  },
  getOrderById(id: string): StarsOrder | undefined {
    return orders.find((o) => o.id === id);
  },
  addOrder(order: StarsOrder): StarsOrder {
    orders.unshift(order);
    return order;
  },
  updateOrder(updated: StarsOrder): StarsOrder {
    const idx = orders.findIndex((o) => o.id === updated.id);
    if (idx !== -1) {
      orders[idx] = updated;
    }
    return updated;
  },
  getOrCreateBotUser(telegramUserId: number, username?: string, firstName?: string): BotUserProfile {
    let user = botUsers.get(telegramUserId);
    if (!user) {
      user = {
        telegramUserId,
        username: username ? (username.startsWith('@') ? username : `@${username}`) : `@user_${telegramUserId}`,
        firstName: firstName || 'Foydalanuvchi',
        totalOrders: 0,
        totalStarsBought: 0,
        referralCode: `ref_${telegramUserId}`,
        referralEarningsUzs: 0,
      };
      botUsers.set(telegramUserId, user);
    } else if (username || firstName) {
      if (username) user.username = username.startsWith('@') ? username : `@${username}`;
      if (firstName) user.firstName = firstName;
    }
    return user;
  },
  getSession(telegramUserId: number): BotSessionState {
    let s = botSessions.get(telegramUserId);
    if (!s) {
      s = { step: 'idle' };
      botSessions.set(telegramUserId, s);
    }
    return s;
  },
  setSession(telegramUserId: number, state: BotSessionState) {
    botSessions.set(telegramUserId, state);
  },
  addLog(entry: Omit<ApiLogEntry, 'id' | 'timestamp'>): ApiLogEntry {
    const full: ApiLogEntry = {
      id: `log-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    apiLogs.unshift(full);
    if (apiLogs.length > 80) {
      apiLogs.pop();
    }
    return full;
  },
  getLogs(): ApiLogEntry[] {
    return [...apiLogs];
  },
  getMetrics() {
    const delivered = orders.filter((o) => o.status === 'delivered');
    const awaitingVerification = orders.filter((o) => o.status === 'awaiting_verification').length;
    const pending = orders.filter(
      (o) =>
        o.status === 'pending_payment' ||
        o.status === 'awaiting_verification' ||
        o.status === 'delivering' ||
        o.status === 'paid',
    );
    const totalRevenueUzs = delivered.reduce((acc, o) => acc + o.amountUzs, 0);
    const totalProfitUzs = delivered.reduce((acc, o) => acc + o.profitUzs, 0);
    const totalStarsSold = delivered.reduce((acc, o) => acc + o.stars, 0);
    return {
      totalOrders: orders.length,
      deliveredOrders: delivered.length,
      awaitingVerificationCount: awaitingVerification,
      pendingOrders: pending.length,
      failedOrders: orders.filter((o) => o.status === 'failed').length,
      totalRevenueUzs,
      totalProfitUzs,
      totalStarsSold,
      activeUsersCount: botUsers.size,
    };
  },
};
