import crypto from 'node:crypto';

export type OrderStatus =
  | 'pending_payment'
  | 'awaiting_verification'
  | 'paid'
  | 'delivering'
  | 'delivered'
  | 'failed'
  | 'refunded';

export type PaymentProvider = 'click' | 'payme' | 'cryptobot' | 'card' | 'telegram_xtr';

export type OrderProductType = 'stars' | 'premium';
export type PremiumDurationMonths = 3 | 6 | 12;

export interface StarsOrder {
  id: string;
  telegramUserId: number;
  buyerUsername: string;
  recipientUsername: string;
  productType?: OrderProductType;
  premiumMonths?: PremiumDurationMonths;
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

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['awaiting_verification', 'paid', 'failed'],
  awaiting_verification: ['paid', 'delivering', 'delivered', 'failed'],
  paid: ['delivering', 'delivered', 'failed', 'refunded'],
  delivering: ['delivered', 'failed'],
  delivered: ['refunded'],
  failed: ['awaiting_verification', 'delivering', 'refunded'],
  refunded: [],
};

export function normalizeTelegramUsername(raw: string): string {
  const trimmed = raw.trim();
  const clean = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
  return clean;
}

export function validateTelegramUsername(raw: string): { valid: boolean; normalized?: string; error?: string } {
  const normalized = normalizeTelegramUsername(raw);
  if (!normalized) {
    return { valid: false, error: 'Telegram username kiritilishi shart (masalan: @username).' };
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_]{3,30}[a-zA-Z0-9]$/.test(normalized)) {
    return {
      valid: false,
      error: "Username 5–32 ta belgi bo'lishi, harf bilan boshlanishi va faqat lotin harflari, raqamlar hamda _ dan iborat bo'lishi kerak.",
    };
  }
  return { valid: true, normalized: `@${normalized}` };
}

export function validateStarsQuantity(stars: number): { valid: boolean; error?: string } {
  if (!Number.isInteger(stars) || stars < 50 || stars > 100000) {
    return {
      valid: false,
      error: 'Telegram Stars miqdori 50 dan 100 000 gacha butun son bo‘lishi kerak.',
    };
  }
  return { valid: true };
}

export function validatePremiumMonths(months: number): months is PremiumDurationMonths {
  return months === 3 || months === 6 || months === 12;
}

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export function transitionOrderStatus(
  order: StarsOrder,
  nextStatus: OrderStatus,
  meta?: { fragmentTxHash?: string; errorMessage?: string; paymentProofNote?: string },
): StarsOrder {
  if (!canTransitionOrder(order.status, nextStatus)) {
    throw new Error(`Buyurtma holatini '${order.status}' dan '${nextStatus}' ga o'zgartirib bo'lmaydi.`);
  }
  return {
    ...order,
    status: nextStatus,
    fragmentTxHash: meta?.fragmentTxHash ?? order.fragmentTxHash,
    paymentProofNote: meta?.paymentProofNote ?? order.paymentProofNote,
    errorMessage: nextStatus === 'failed' ? meta?.errorMessage : undefined,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Verifies Click.uz MD5 signature:
 * md5(click_trans_id + service_id + secret_key + merchant_trans_id + (merchant_prepare_id || '') + amount + action + sign_time)
 */
export function verifyClickSignature(params: {
  clickTransId: string;
  serviceId: string;
  secretKey: string;
  merchantTransId: string;
  merchantPrepareId?: string;
  amount: string;
  action: string;
  signTime: string;
  signString: string;
}): boolean {
  if (!params.secretKey || !params.signString) return false;
  const payload = [
    params.clickTransId,
    params.serviceId,
    params.secretKey,
    params.merchantTransId,
    params.merchantPrepareId ?? '',
    params.amount,
    params.action,
    params.signTime,
  ].join('');
  const expected = crypto.createHash('md5').update(payload).digest('hex');
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected.toLowerCase()),
      Buffer.from(params.signString.toLowerCase()),
    );
  } catch {
    return false;
  }
}

/**
 * Verifies CryptoBot (Crypto Pay API) HMAC-SHA256 webhook signature
 * Header: crypto-pay-api-signature
 */
export function verifyCryptoBotSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  apiToken: string,
): boolean {
  if (!signatureHeader || !apiToken) return false;
  const secret = crypto.createHash('sha256').update(apiToken).digest();
  const hmac = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  try {
    return crypto.timingSafeEqual(
      Buffer.from(hmac.toLowerCase()),
      Buffer.from(signatureHeader.toLowerCase()),
    );
  } catch {
    return false;
  }
}

export function maskSecret(secret?: string): string {
  if (!secret || secret.trim().length === 0) return '';
  const trimmed = secret.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export interface PaymentAvailabilityConfig {
  paymentMode: 'manual' | 'auto';
  clickEnabled: boolean;
  paymeEnabled: boolean;
  cryptobotEnabled: boolean;
  telegramXtrEnabled: boolean;
}

export function getAvailablePaymentProviders(cfg: PaymentAvailabilityConfig): PaymentProvider[] {
  const providers: PaymentProvider[] = [];
  if (cfg.paymentMode === 'auto') {
    if (cfg.clickEnabled) providers.push('click');
    if (cfg.paymeEnabled) providers.push('payme');
    if (cfg.cryptobotEnabled) providers.push('cryptobot');
    if (cfg.telegramXtrEnabled) providers.push('telegram_xtr');
  }
  providers.push('card');
  return providers;
}

export function isPaymentProviderEnabled(
  provider: PaymentProvider,
  cfg: PaymentAvailabilityConfig,
): boolean {
  return getAvailablePaymentProviders(cfg).includes(provider);
}

export function parseClickAdminCredentials(
  raw: string,
): { ok: true; serviceId: string; merchantId: string; secretKey: string } | { ok: false; error: string } {
  const parts = raw
    .trim()
    .split(/[\s,|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 3) {
    return {
      ok: false,
      error: "3 ta qiymat kiriting: ServiceID MerchantID SecretKey (bo'shliq bilan ajratib).",
    };
  }
  return {
    ok: true,
    serviceId: parts[0],
    merchantId: parts[1],
    secretKey: parts.slice(2).join(''),
  };
}

export function parsePaymeAdminCredentials(
  raw: string,
): { ok: true; merchantId: string; secretKey: string } | { ok: false; error: string } {
  const parts = raw
    .trim()
    .split(/[\s,|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 2) {
    return {
      ok: false,
      error: "2 ta qiymat kiriting: MerchantID SecretKey (bo'shliq bilan ajratib).",
    };
  }
  return {
    ok: true,
    merchantId: parts[0],
    secretKey: parts.slice(1).join(''),
  };
}

