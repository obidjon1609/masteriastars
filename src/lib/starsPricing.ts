export interface PricingRates {
  usdToUzs: number;
  tonToUsd: number;
  /** Wholesale Fragment cost per 1 Star in USD (typically ~$0.015) */
  wholesaleUsdPerStar: number;
  /** Retail markup percentage added on top of wholesale cost (e.g., 18 means +18%) */
  markupPercent: number;
  /** Referral bonus percentage credited to referrer from profit/order */
  referralPercent: number;
}

export interface StarsPackage {
  id: string;
  stars: number;
  label: string;
  discountPercent: number;
  popular?: boolean;
  active: boolean;
}

export type PremiumMonths = 3 | 6 | 12;

export interface PremiumPlan {
  id: string;
  months: PremiumMonths;
  label: string;
  wholesaleUsd: number;
  active: boolean;
}

export interface PromoCode {
  code: string;
  discountPercent: number;
  maxUses: number;
  usedCount: number;
  active: boolean;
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
  months: PremiumMonths;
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

export const DEFAULT_PRICING_RATES: PricingRates = {
  usdToUzs: 12850,
  tonToUsd: 5.4,
  wholesaleUsdPerStar: 0.015,
  markupPercent: 18,
  referralPercent: 3,
};

export const DEFAULT_PACKAGES: StarsPackage[] = [
  { id: 'pkg-50', stars: 50, label: '50 Stars', discountPercent: 0, active: true },
  { id: 'pkg-100', stars: 100, label: '100 Stars', discountPercent: 0, popular: true, active: true },
  { id: 'pkg-250', stars: 250, label: '250 Stars', discountPercent: 2, active: true },
  { id: 'pkg-500', stars: 500, label: '500 Stars', discountPercent: 4, popular: true, active: true },
  { id: 'pkg-1000', stars: 1000, label: '1 000 Stars', discountPercent: 6, active: true },
  { id: 'pkg-2500', stars: 2500, label: '2 500 Stars', discountPercent: 8, active: true },
];

export const DEFAULT_PREMIUM_PLANS: PremiumPlan[] = [
  { id: 'prem-3', months: 3, label: '3 oy Telegram Premium', wholesaleUsd: 12.0, active: true },
  { id: 'prem-6', months: 6, label: '6 oy Telegram Premium', wholesaleUsd: 16.0, active: true },
  { id: 'prem-12', months: 12, label: '12 oy Telegram Premium', wholesaleUsd: 28.0, active: true },
];

export function roundToNearestHundred(value: number): number {
  return Math.round(value / 100) * 100;
}

export function calculateStarsPrice(
  stars: number,
  rates: PricingRates,
  packageDiscountPercent = 0,
  promoDiscountPercent = 0,
): PriceBreakdown {
  if (!Number.isFinite(stars) || stars < 1) {
    throw new Error('Stars soni kamida 1 bo‘lishi kerak');
  }

  const wholesaleUsd = Number((stars * rates.wholesaleUsdPerStar).toFixed(4));
  const wholesaleUzs = Math.round(wholesaleUsd * rates.usdToUzs);

  const markupMultiplier = 1 + Math.max(0, rates.markupPercent) / 100;
  const clampedPkgDiscount = Math.min(Math.max(0, packageDiscountPercent), 50);
  const clampedPromoDiscount = Math.min(Math.max(0, promoDiscountPercent), 50);

  const baseRetailUsd = wholesaleUsd * markupMultiplier;
  const afterPkgUsd = baseRetailUsd * (1 - clampedPkgDiscount / 100);
  const retailUzs = roundToNearestHundred(afterPkgUsd * rates.usdToUzs);

  const discountAmountUzs = roundToNearestHundred(retailUzs * (clampedPromoDiscount / 100));
  const finalUzs = Math.max(1000, retailUzs - discountAmountUzs);
  const finalUsd = Number((finalUzs / rates.usdToUzs).toFixed(2));
  const retailTon = Number((afterPkgUsd / Math.max(0.01, rates.tonToUsd)).toFixed(4));
  const finalTon = Number((finalUsd / Math.max(0.01, rates.tonToUsd)).toFixed(4));

  const netProfitUzs = finalUzs - wholesaleUzs;
  const netProfitUsd = Number((finalUsd - wholesaleUsd).toFixed(2));
  const marginPercent = finalUzs > 0 ? Number(((netProfitUzs / finalUzs) * 100).toFixed(1)) : 0;

  return {
    stars,
    wholesaleUsd,
    wholesaleUzs,
    retailUsd: Number(afterPkgUsd.toFixed(2)),
    retailUzs,
    retailTon,
    discountAmountUzs,
    finalUzs,
    finalUsd,
    finalTon,
    netProfitUzs,
    netProfitUsd,
    marginPercent,
  };
}

export function calculatePremiumPrice(
  months: PremiumMonths,
  wholesaleUsdInput: number,
  rates: PricingRates,
  promoDiscountPercent = 0,
): PremiumPriceBreakdown {
  if (!Number.isFinite(wholesaleUsdInput) || wholesaleUsdInput <= 0) {
    throw new Error('Premium ulgurji narxi 0 dan katta bo‘lishi kerak');
  }

  const wholesaleUsd = Number(wholesaleUsdInput.toFixed(2));
  const wholesaleUzs = Math.round(wholesaleUsd * rates.usdToUzs);

  const markupMultiplier = 1 + Math.max(0, rates.markupPercent) / 100;
  const clampedPromoDiscount = Math.min(Math.max(0, promoDiscountPercent), 50);

  const retailUsdRaw = wholesaleUsd * markupMultiplier;
  const retailUzs = roundToNearestHundred(retailUsdRaw * rates.usdToUzs);

  const discountAmountUzs = roundToNearestHundred(retailUzs * (clampedPromoDiscount / 100));
  const finalUzs = Math.max(1000, retailUzs - discountAmountUzs);
  const finalUsd = Number((finalUzs / rates.usdToUzs).toFixed(2));
  const retailTon = Number((retailUsdRaw / Math.max(0.01, rates.tonToUsd)).toFixed(4));
  const finalTon = Number((finalUsd / Math.max(0.01, rates.tonToUsd)).toFixed(4));

  const netProfitUzs = finalUzs - wholesaleUzs;
  const netProfitUsd = Number((finalUsd - wholesaleUsd).toFixed(2));
  const marginPercent = finalUzs > 0 ? Number(((netProfitUzs / finalUzs) * 100).toFixed(1)) : 0;

  return {
    months,
    wholesaleUsd,
    wholesaleUzs,
    retailUsd: Number(retailUsdRaw.toFixed(2)),
    retailUzs,
    retailTon,
    discountAmountUzs,
    finalUzs,
    finalUsd,
    finalTon,
    netProfitUzs,
    netProfitUsd,
    marginPercent,
  };
}

export function calculateReferralRewardUzs(orderTotalUzs: number, referralPercent: number): number {
  if (orderTotalUzs <= 0 || referralPercent <= 0) return 0;
  return roundToNearestHundred(orderTotalUzs * (Math.min(referralPercent, 25) / 100));
}

export function formatUzs(amount: number): string {
  return `${new Intl.NumberFormat('uz-UZ').format(Math.round(amount))} so'm`;
}

export function formatUsd(amount: number): string {
  return `$${amount.toFixed(2)}`;
}
