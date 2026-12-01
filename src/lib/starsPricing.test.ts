import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePremiumPrice,
  calculateStarsPrice,
  calculateReferralRewardUzs,
  DEFAULT_PREMIUM_PLANS,
  DEFAULT_PRICING_RATES,
  formatUzs,
} from './starsPricing';

test('calculateStarsPrice computes wholesale, retail, and profit accurately', () => {
  const result = calculateStarsPrice(100, DEFAULT_PRICING_RATES, 0, 0);
  assert.equal(result.stars, 100);
  assert.equal(result.wholesaleUsd, 1.5);
  assert.equal(result.wholesaleUzs, 19275);
  assert.ok(result.finalUzs > result.wholesaleUzs);
  assert.ok(result.netProfitUzs > 0);
  assert.ok(result.finalTon > 0);
});

test('calculateStarsPrice applies package and promo discounts correctly', () => {
  const base = calculateStarsPrice(500, DEFAULT_PRICING_RATES, 0, 0);
  const discounted = calculateStarsPrice(500, DEFAULT_PRICING_RATES, 5, 10);
  assert.ok(discounted.finalUzs < base.finalUzs);
  assert.ok(discounted.discountAmountUzs > 0);
});

test('calculateStarsPrice rejects invalid star counts', () => {
  assert.throws(() => calculateStarsPrice(0, DEFAULT_PRICING_RATES));
  assert.throws(() => calculateStarsPrice(-10, DEFAULT_PRICING_RATES));
});

test('calculatePremiumPrice computes wholesale, retail, profit, and promo discounts', () => {
  assert.equal(DEFAULT_PREMIUM_PLANS.length, 3);
  const base = calculatePremiumPrice(6, 16.0, DEFAULT_PRICING_RATES, 0);
  assert.equal(base.months, 6);
  assert.equal(base.wholesaleUsd, 16);
  assert.ok(base.finalUzs > base.wholesaleUzs);
  assert.ok(base.netProfitUzs > 0);

  const discounted = calculatePremiumPrice(6, 16.0, DEFAULT_PRICING_RATES, 10);
  assert.ok(discounted.finalUzs < base.finalUzs);
  assert.ok(discounted.discountAmountUzs > 0);
  assert.throws(() => calculatePremiumPrice(3, 0, DEFAULT_PRICING_RATES));
});

test('calculateReferralRewardUzs caps percentage and rounds cleanly', () => {
  assert.equal(calculateReferralRewardUzs(100000, 3), 3000);
  assert.equal(calculateReferralRewardUzs(100000, 50), 25000);
  assert.equal(calculateReferralRewardUzs(0, 5), 0);
});

test('formatUzs produces readable Uzbek currency string', () => {
  const formatted = formatUzs(22700);
  assert.ok(formatted.endsWith("so'm"));
  assert.ok(formatted.includes('22'));
});
