import crypto from 'node:crypto';
import {
  calculatePremiumPrice,
  calculateReferralRewardUzs,
  calculateStarsPrice,
  formatUsd,
  formatUzs,
  type PremiumMonths,
  type PricingRates,
} from '../../src/lib/starsPricing';
import { formatCustomEmojiTag, type CustomEmojiKey } from '../../src/lib/telegramRichText';
import type { BotWidgetCard } from '../../src/types/dashboard';
import { giftPremiumViaFragment, sendStarsViaFragment } from './fragmentApi';
import {
  getAvailablePaymentProviders,
  isPaymentProviderEnabled,
  transitionOrderStatus,
  validatePremiumMonths,
  validateStarsQuantity,
  validateTelegramUsername,
  type PaymentProvider,
  type StarsOrder,
} from './orderStateMachine';
import { createPaymentCheckout } from './paymentApis';
import { setNewAdminPasscode, store, type IntegrationConfig } from './store';
import { telegramApi, type InlineKeyboardButton } from './telegramApi';

export interface BotReplyMessage {
  text: string;
  inlineKeyboard?: InlineKeyboardButton[][];
  replaceLastWidget?: boolean;
  widget?: BotWidgetCard;
  invoiceSummary?: {
    orderId: string;
    stars: number;
    premiumMonths?: PremiumMonths;
    recipientUsername: string;
    amountUzs: number;
    amountUsd: number;
    provider: PaymentProvider;
    checkoutUrl?: string;
  };
}

export interface IncomingBotInput {
  telegramUserId: number;
  username?: string;
  firstName?: string;
  text?: string;
  callbackData?: string;
  callbackQueryId?: string;
  chatId?: number;
  appBaseUrl: string;
}

function isBotAdmin(telegramUserId: number, cfg: IntegrationConfig): boolean {
  if (telegramUserId === 999000111) return true;
  return Boolean(cfg.adminTelegramId && String(telegramUserId) === cfg.adminTelegramId.trim());
}

function te(key: CustomEmojiKey, cfg: IntegrationConfig): string {
  const entry = cfg.customEmojis?.[key];
  if (!entry) return '';
  return formatCustomEmojiTag(entry.emojiId, entry.fallback, cfg.customEmojisEnabled);
}

function iconId(key: CustomEmojiKey, cfg: IntegrationConfig): string | undefined {
  if (!cfg.customEmojisEnabled) return undefined;
  return cfg.customEmojis?.[key]?.emojiId || undefined;
}

function bq(content: string, cfg: IntegrationConfig, expandable = false): string {
  if (!cfg.richMessagesEnabled) return content;
  return expandable ? `<blockquote expandable>${content}</blockquote>` : `<blockquote>${content}</blockquote>`;
}

function formatOrderItemText(
  item: { productType?: 'stars' | 'premium'; stars: number; premiumMonths?: PremiumMonths },
  cfg?: IntegrationConfig,
): string {
  if (item.productType === 'premium' && item.premiumMonths) {
    return `${item.premiumMonths} oy Telegram Premium`;
  }
  const starIcon = cfg ? te('star', cfg) : '⭐';
  return `${new Intl.NumberFormat('uz-UZ').format(item.stars)} ${starIcon}`;
}

function buildMainMenuKeyboard(isAdmin = false, cfg = store.getConfig()): InlineKeyboardButton[][] {
  const rows: InlineKeyboardButton[][] = [
    [
      {
        text: '⭐ Stars sotib olish',
        callback_data: 'menu_buy',
        style: 'primary',
        icon_custom_emoji_id: iconId('star', cfg),
      },
      {
        text: '👑 Telegram Premium',
        callback_data: 'menu_premium',
        icon_custom_emoji_id: iconId('diamond', cfg),
      },
    ],
    [
      { text: '🧮 Kalkulyator widget', callback_data: 'menu_calc', icon_custom_emoji_id: iconId('bolt', cfg) },
      { text: '💎 Narxlar', callback_data: 'menu_prices', icon_custom_emoji_id: iconId('diamond', cfg) },
    ],
    [
      { text: '👤 Hisobim', callback_data: 'menu_profile' },
      { text: '🎁 Taklif dasturi', callback_data: 'menu_referral', icon_custom_emoji_id: iconId('gift', cfg) },
    ],
    [{ text: '💬 Yordam', callback_data: 'menu_support' }],
  ];
  if (isAdmin) {
    rows.push([
      {
        text: '🛠️ Bot Admin Paneli',
        callback_data: 'admin_home',
        icon_custom_emoji_id: iconId('crown', cfg),
      },
    ]);
  }
  return rows;
}

export function buildCalculatorWidgetReply(
  rawStars: number,
  cfg: IntegrationConfig,
  rates: PricingRates,
  replaceLastWidget = false,
): BotReplyMessage {
  const stars = Math.min(100000, Math.max(50, Math.round(rawStars)));
  const calc = calculateStarsPrice(stars, rates);
  const minus100 = Math.max(50, stars - 100);
  const minus50 = Math.max(50, stars - 50);
  const plus50 = Math.min(100000, stars + 50);
  const plus250 = Math.min(100000, stars + 250);

  const quoteBody =
    `${te('star', cfg)} Miqdor: <b>${new Intl.NumberFormat('uz-UZ').format(stars)} Stars</b>\n` +
    `${te('card', cfg)} So'mda: <b>${formatUzs(calc.finalUzs)}</b>\n` +
    `${te('diamond', cfg)} Valyuta: <code>${formatUsd(calc.finalUsd)}</code> · <code>${calc.finalTon} TON</code>`;

  return {
    replaceLastWidget,
    widget: {
      type: 'calculator',
      title: 'Tezkor Stars Kalkulyator Widget',
      subtitle: 'Tugmalar orqali miqdorni jonli o‘zgartiring',
      stars,
      amountUzs: calc.finalUzs,
      amountUsd: calc.finalUsd,
      finalTon: calc.finalTon,
    },
    text:
      `${te('bolt', cfg)} <b>Stars Kalkulyator Widget</b>\n\n` +
      `${bq(quoteBody, cfg)}\n\n` +
      `<i>Pastdagi tugmalar yordamida miqdorni o'zgartiring yoki darhol xarid qiling:</i>`,
    inlineKeyboard: [
      [
        { text: '➖ 100', callback_data: `calc:${minus100}` },
        { text: '➖ 50', callback_data: `calc:${minus50}` },
        { text: '➕ 50', callback_data: `calc:${plus50}` },
        { text: '➕ 250', callback_data: `calc:${plus250}` },
      ],
      [
        {
          text: `⚡ ${stars} Stars sotib olish`,
          callback_data: `pkg:${stars}:0`,
          style: 'primary',
          icon_custom_emoji_id: iconId('star', cfg),
        },
      ],
      [{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }],
    ],
  };
}

export function buildRichShowcaseMessage(cfg: IntegrationConfig, rates: PricingRates): BotReplyMessage {
  const sample = calculateStarsPrice(500, rates, 4);
  const cardQuote =
    `${te('star', cfg)} <b>500 Telegram Stars</b> — <b>${formatUzs(sample.finalUzs)}</b>\n` +
    `${te('bolt', cfg)} Yetkazib berish: Fragment API orqali 15 soniyada\n` +
    `${te('shield', cfg)} Maxfiy promokod: <tg-spoiler>START10</tg-spoiler> (-10% chegirma)`;

  return {
    widget: {
      type: 'rate_ticker',
      title: 'Rich Message & Custom Emoji Namoyishi',
      subtitle: 'Blockquote · Spoiler · Custom Emoji · Copy Button',
      stars: 500,
      amountUzs: sample.finalUzs,
      amountUsd: sample.finalUsd,
      finalTon: sample.finalTon,
    },
    text:
      `${te('crown', cfg)} <b>StarsFlow Rich Message Showcase</b>\n\n` +
      `${bq(cardQuote, cfg, true)}\n\n` +
      `${te('check', cfg)} Telegram Premium custom emojilar, yig'iladigan iqtibos (blockquote) va tezkor nusxalash tugmasi faol.`,
    inlineKeyboard: [
      [
        {
          text: '📋 Kartani nusxalash',
          copy_text: { text: cfg.manualCardNumber },
        },
        {
          text: '🧮 Kalkulyator',
          callback_data: 'menu_calc',
          style: 'primary',
          icon_custom_emoji_id: iconId('bolt', cfg),
        },
      ],
    ],
  };
}

export function resolveAdminWebAppUrl(appBaseUrl: string, cfg: IntegrationConfig): string {
  const base = (cfg.webAppUrl || appBaseUrl || '').trim().replace(/\/$/, '');
  if (!base) return '';
  if (base.includes('?')) return base;
  return `${base}/?tab=overview&tgWebApp=1`;
}

export function buildAdminHomeReply(appBaseUrl: string, isLiveTelegramAdmin = false): BotReplyMessage {
  const cfg = store.getConfig();
  const metrics = store.getMetrics();
  const awaitingCount = metrics.awaitingVerificationCount;
  const adminWebAppUrl = resolveAdminWebAppUrl(appBaseUrl, cfg);
  const canAttachWebApp =
    Boolean(adminWebAppUrl) && (!isLiveTelegramAdmin || adminWebAppUrl.startsWith('https://'));

  const keyboard: InlineKeyboardButton[][] = [];
  if (canAttachWebApp) {
    keyboard.push([
      {
        text: '🌐 Admin Web App ni ochish',
        web_app: { url: adminWebAppUrl },
        style: 'primary',
        icon_custom_emoji_id: iconId('crown', cfg),
      },
    ]);
  }
  keyboard.push([{ text: `⏳ Kutilayotgan cheklar (${awaitingCount})`, callback_data: 'admin_pending_orders' }]);
  keyboard.push([{ text: "💳 Karta ma'lumotlari", callback_data: 'admin_card_menu' }]);
  if (isLiveTelegramAdmin) {
    keyboard.push([{ text: '🔐 Web admin parolini yangilash', callback_data: 'admin_reset_web_pass' }]);
  }
  keyboard.push([{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]);

  const webAppStatusLine = canAttachWebApp
    ? `• Web App: <b>Ulangan</b>`
    : `• Web App: <i>HTTPS manzil API sozlamalaridan ulanadi</i>`;

  const adminSummary =
    `• Tasdiq kutilayotgan cheklar: <b>${awaitingCount} ta</b>\n` +
    `• Bajarilgan buyurtmalar: <b>${metrics.deliveredOrders} ta</b> (${new Intl.NumberFormat('uz-UZ').format(metrics.totalStarsSold)} ${te('star', cfg)})\n` +
    `• Qabul kartasi: <code>${cfg.manualCardNumber}</code> (${cfg.manualCardHolder})\n` +
    `• Custom Emoji: <b>${cfg.customEmojisEnabled ? 'Yoqilgan' : "O'chirilgan"}</b>\n` +
    `${webAppStatusLine}`;

  return {
    text:
      `${te('crown', cfg)} <b>Bot Admin Paneli</b>\n\n` +
      `${bq(adminSummary, cfg)}\n\n` +
      `Kerakli bo'limni tanlang:`,
    inlineKeyboard: keyboard,
  };
}

function buildPaymentKeyboard(cfg: IntegrationConfig): InlineKeyboardButton[][] {
  const available = getAvailablePaymentProviders(cfg);
  const rows: InlineKeyboardButton[][] = [];
  const autoLocal: InlineKeyboardButton[] = [];
  if (available.includes('click')) autoLocal.push({ text: '💳 Click.uz', callback_data: 'pay:click' });
  if (available.includes('payme')) autoLocal.push({ text: '🟦 Payme.uz', callback_data: 'pay:payme' });
  if (autoLocal.length > 0) rows.push(autoLocal);

  const autoGlobal: InlineKeyboardButton[] = [];
  if (available.includes('cryptobot')) {
    autoGlobal.push({ text: '🤖 CryptoBot (USDT/TON)', callback_data: 'pay:cryptobot' });
  }
  if (available.includes('telegram_xtr')) {
    autoGlobal.push({ text: '⭐ Telegram XTR', callback_data: 'pay:telegram_xtr' });
  }
  if (autoGlobal.length > 0) rows.push(autoGlobal);

  rows.push([{ text: "💳 Karta orqali o'tkazma (Qo'lda tasdiqlash)", callback_data: 'pay:card' }]);
  rows.push([{ text: '❌ Bekor qilish', callback_data: 'menu_home' }]);
  return rows;
}

function buildPackagesKeyboard(): InlineKeyboardButton[][] {
  const rates = store.getPricingRates();
  const activePacks = store.getPackages().filter((p) => p.active);
  const rows: InlineKeyboardButton[][] = [];

  for (let i = 0; i < activePacks.length; i += 2) {
    const row: InlineKeyboardButton[] = [];
    for (const pkg of activePacks.slice(i, i + 2)) {
      const calc = calculateStarsPrice(pkg.stars, rates, pkg.discountPercent);
      row.push({
        text: `${pkg.stars} ⭐ — ${formatUzs(calc.finalUzs)}`,
        callback_data: `pkg:${pkg.stars}:${pkg.discountPercent}`,
      });
    }
    rows.push(row);
  }

  rows.push([{ text: '✏️ Boshqa miqdor kiritish (50–100 000)', callback_data: 'pkg_custom' }]);
  rows.push([{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]);
  return rows;
}

function buildPremiumPlansKeyboard(cfg = store.getConfig()): InlineKeyboardButton[][] {
  const rates = store.getPricingRates();
  const activePlans = store.getPremiumPlans().filter((p) => p.active);
  const rows: InlineKeyboardButton[][] = activePlans.map((plan) => {
    const calc = calculatePremiumPrice(plan.months, plan.wholesaleUsd, rates);
    return [
      {
        text: `👑 ${plan.months} oy Premium — ${formatUzs(calc.finalUzs)}`,
        callback_data: `prem:${plan.months}`,
        style: plan.months === 6 ? 'primary' : undefined,
        icon_custom_emoji_id: plan.months === 6 ? iconId('crown', cfg) : undefined,
      },
    ];
  });
  rows.push([{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]);
  return rows;
}

export async function fulfillPaidOrder(orderId: string): Promise<{
  ok: boolean;
  order?: StarsOrder;
  message: string;
}> {
  const existing = store.getOrderById(orderId);
  if (!existing) {
    return { ok: false, message: `Buyurtma topilmadi: ${orderId}` };
  }
  if (existing.status === 'delivered') {
    return { ok: true, order: existing, message: 'Buyurtma allaqachon yetkazilgan.' };
  }

  let current = existing;
  if (current.status === 'pending_payment') {
    current = transitionOrderStatus(current, 'paid');
    store.updateOrder(current);
  }
  if (current.status === 'paid' || current.status === 'failed') {
    current = transitionOrderStatus(current, 'delivering');
    store.updateOrder(current);
  }

  const isPremium = current.productType === 'premium' && Boolean(current.premiumMonths);
  const delivery = isPremium
    ? await giftPremiumViaFragment(current.recipientUsername, current.premiumMonths!)
    : await sendStarsViaFragment(current.recipientUsername, current.stars);

  if (delivery.ok) {
    const delivered = transitionOrderStatus(current, 'delivered', {
      fragmentTxHash: delivery.txHash,
    });
    store.updateOrder(delivered);

    const user = store.getOrCreateBotUser(delivered.telegramUserId, delivered.buyerUsername);
    user.totalOrders += 1;
    if (!isPremium) {
      user.totalStarsBought += delivered.stars;
    }

    if (delivered.promoCode) {
      store.incrementPromoUsage(delivered.promoCode);
    }

    if (user.referredBy) {
      const refId = Number(user.referredBy.replace('ref_', ''));
      if (Number.isFinite(refId)) {
        const refUser = store.getOrCreateBotUser(refId);
        const reward = calculateReferralRewardUzs(
          delivered.amountUzs,
          store.getPricingRates().referralPercent,
        );
        refUser.referralEarningsUzs += reward;
      }
    }

    const itemLine = isPremium
      ? `👑 Obuna: <b>${delivered.premiumMonths} oylik Telegram Premium</b>`
      : `⭐ Miqdor: <b>${delivered.stars} Stars</b>`;

    // Notify Telegram user if bot token is active and user ID is real
    const cfg = store.getConfig();
    if (cfg.telegramBotToken && delivered.telegramUserId !== 999000111) {
      await telegramApi.sendMessage(cfg.telegramBotToken, {
        chat_id: delivered.telegramUserId,
        parse_mode: 'HTML',
        text:
          `✅ <b>Buyurtma muvaffaqiyatli bajarildi!</b>\n\n` +
          `🆔 Buyurtma: <code>${delivered.id}</code>\n` +
          `${itemLine}\n` +
          `👤 Qabul qiluvchi: <b>${delivered.recipientUsername}</b>\n` +
          `🔗 Tranzaksiya: <code>${delivered.fragmentTxHash}</code>\n\n` +
          `Xaridingiz uchun rahmat!`,
      });
    }

    return {
      ok: true,
      order: delivered,
      message: isPremium
        ? `${delivered.premiumMonths} oylik Telegram Premium ${delivered.recipientUsername} hisobiga faollashtirildi.`
        : `${delivered.stars} Stars ${delivered.recipientUsername} hisobiga yuborildi.`,
    };
  }

  const failed = transitionOrderStatus(current, 'failed', {
    errorMessage: delivery.error || 'Fragment yetkazib berish xatosi',
  });
  store.updateOrder(failed);

  return {
    ok: false,
    order: failed,
    message: delivery.error || 'Yetkazib berishda xatolik yuz berdi.',
  };
}

export async function rejectOrderPayment(orderId: string, reason?: string): Promise<{
  ok: boolean;
  order?: StarsOrder;
  message: string;
}> {
  const existing = store.getOrderById(orderId);
  if (!existing) {
    return { ok: false, message: `Buyurtma topilmadi: ${orderId}` };
  }
  const errorMsg = reason?.trim() || "To'lov tasdiqlanmadi (chek mos kelmadi).";
  const rejected = transitionOrderStatus(existing, 'failed', {
    errorMessage: errorMsg,
  });
  store.updateOrder(rejected);

  const cfg = store.getConfig();
  if (cfg.telegramBotToken && rejected.telegramUserId !== 999000111) {
    await telegramApi.sendMessage(cfg.telegramBotToken, {
      chat_id: rejected.telegramUserId,
      parse_mode: 'HTML',
      text:
        `❌ <b>To'lov tasdiqlanmadi</b>\n\n` +
        `🆔 Buyurtma: <code>${rejected.id}</code>\n` +
        `Sabab: ${errorMsg}\n\n` +
        `Savollar bo'lsa adminga murojaat qiling: ${cfg.supportUsername}`,
    });
  }

  return {
    ok: true,
    order: rejected,
    message: `Buyurtma ${rejected.id} rad etildi.`,
  };
}

async function submitManualPaymentProof(
  orderId: string,
  proofNote: string,
): Promise<{ ok: boolean; order?: StarsOrder; message: string }> {
  const existing = store.getOrderById(orderId);
  if (!existing) {
    return { ok: false, message: `Buyurtma topilmadi: ${orderId}` };
  }
  if (existing.status === 'delivered') {
    return { ok: true, order: existing, message: 'Bu buyurtma allaqachon yetkazilgan.' };
  }
  const updated = transitionOrderStatus(existing, 'awaiting_verification', {
    paymentProofNote: proofNote,
  });
  store.updateOrder(updated);

  store.addLog({
    source: 'simulator',
    method: 'POST',
    endpoint: '/bot/manual-receipt',
    status: 'ok',
    summary: `Qo'lda to'lov cheki yuborildi (${updated.id} · ${updated.amountUzs} so'm)`,
    payload: { orderId: updated.id, proofNote },
  });

  const cfg = store.getConfig();
  if (cfg.telegramBotToken && cfg.adminTelegramId) {
    const itemDesc = formatOrderItemText(updated);
    await telegramApi.sendMessage(cfg.telegramBotToken, {
      chat_id: cfg.adminTelegramId,
      parse_mode: 'HTML',
      text:
        `🔔 <b>Yangi to'lov tasdiqlash so'rovi!</b>\n\n` +
        `🆔 Buyurtma: <code>${updated.id}</code>\n` +
        `👤 Xaridor: ${updated.buyerUsername}\n` +
        `📦 Qabul qiluvchi: <b>${updated.recipientUsername}</b> (${itemDesc})\n` +
        `💰 Summa: <b>${formatUzs(updated.amountUzs)}</b>\n` +
        `🧾 Chek: ${proofNote}`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: '✅ Tasdiqlash va yuborish', callback_data: `admin_approve:${updated.id}` },
            { text: '❌ Rad etish', callback_data: `admin_reject:${updated.id}` },
          ],
        ],
      },
    });
  }

  return {
    ok: true,
    order: updated,
    message: 'Chek admin tekshiruviga yuborildi.',
  };
}

export async function processBotInput(input: IncomingBotInput): Promise<BotReplyMessage[]> {
  const user = store.getOrCreateBotUser(input.telegramUserId, input.username, input.firstName);
  const session = store.getSession(input.telegramUserId);
  const rates = store.getPricingRates();
  const cfg = store.getConfig();

  const text = (input.text || '').trim();
  const cb = (input.callbackData || '').trim();
  const adminAllowed = isBotAdmin(input.telegramUserId, cfg);
  const isLiveTelegramAdmin =
    input.telegramUserId !== 999000111 &&
    Boolean(cfg.adminTelegramId && String(input.telegramUserId) === cfg.adminTelegramId.trim());

  if (text === '/admin' || cb === 'admin_home') {
    if (!adminAllowed) {
      return [
        {
          text: "⛔ Bu bo'lim faqat bot egasi (admin) uchun. API sozlamalaridan Admin Telegram ID ni kiriting.",
          inlineKeyboard: [[{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]],
        },
      ];
    }
    store.setSession(input.telegramUserId, { step: 'idle' });
    return [buildAdminHomeReply(input.appBaseUrl, isLiveTelegramAdmin)];
  }

  if (text === '/parol' || cb === 'admin_reset_web_pass') {
    if (!isLiveTelegramAdmin) {
      return [
        {
          text: "⛔ Web admin parolini bu yerdan yangilash faqat haqiqiy Telegram admin chatidan bajariladi.",
          inlineKeyboard: [[{ text: '⬅️ Admin panel', callback_data: 'admin_home' }]],
        },
      ];
    }
    store.setSession(input.telegramUserId, { step: 'admin_awaiting_web_password' });
    return [
      {
        text: "🔐 Yangi Web Admin parolini kiriting (kamida 6 ta belgi):",
        inlineKeyboard: [[{ text: '❌ Bekor qilish', callback_data: 'admin_home' }]],
      },
    ];
  }

  if (session.step === 'admin_awaiting_web_password' && text && !text.startsWith('/')) {
    if (!isLiveTelegramAdmin) {
      store.setSession(input.telegramUserId, { step: 'idle' });
      return [{ text: "⛔ Faqat haqiqiy Telegram admin chatidan ruxsat etiladi." }];
    }
    try {
      setNewAdminPasscode(text);
      store.setSession(input.telegramUserId, { step: 'idle' });
      return [
        {
          text: "✅ Yangi Web Admin paroli saqlandi! Endi veb-panelda shu yangi parol bilan kirishingiz mumkin.",
          inlineKeyboard: [[{ text: '⬅️ Admin panel', callback_data: 'admin_home' }]],
        },
      ];
    } catch (err) {
      return [
        {
          text: `⚠️ ${err instanceof Error ? err.message : "Parol noto'g'ri"}`,
          inlineKeyboard: [[{ text: '❌ Bekor qilish', callback_data: 'admin_home' }]],
        },
      ];
    }
  }

  if (cb === 'admin_card_menu') {
    if (!adminAllowed) return [{ text: "⛔ Faqat admin uchun." }];
    return [
      {
        text:
          `💳 <b>Qo'lda to'lov kartasi</b>\n\n` +
          `• Karta: <code>${cfg.manualCardNumber}</code>\n` +
          `• Egasi: <b>${cfg.manualCardHolder}</b>`,
        inlineKeyboard: [
          [{ text: "✏️ Karta raqamini o'zgartirish", callback_data: 'admin_edit_card' }],
          [{ text: '⬅️ Admin panel', callback_data: 'admin_home' }],
        ],
      },
    ];
  }

  if (cb === 'admin_edit_card') {
    if (!adminAllowed) return [{ text: "⛔ Faqat admin uchun." }];
    store.setSession(input.telegramUserId, { step: 'admin_awaiting_card_config' });
    return [
      {
        text: `✏️ Yangi karta raqami va egasini <code>|</code> bilan ajratib yuboring:\nMasalan: <code>8600 1204 7788 4512 | AKMAL KARIMOV</code>`,
        inlineKeyboard: [[{ text: '❌ Bekor qilish', callback_data: 'admin_card_menu' }]],
      },
    ];
  }

  if (session.step === 'admin_awaiting_card_config' && text && !text.startsWith('/')) {
    if (!adminAllowed) return [{ text: "⛔ Faqat admin uchun." }];
    const [cardNum, cardHolder] = text.split('|').map((s) => s.trim());
    if (!cardNum || cardNum.replace(/\s+/g, '').length < 16) {
      return [
        {
          text: "⚠️ Karta raqami kamida 16 ta raqamdan iborat bo'lishi kerak.",
          inlineKeyboard: [[{ text: '❌ Bekor qilish', callback_data: 'admin_card_menu' }]],
        },
      ];
    }
    store.updateConfig({
      manualCardNumber: cardNum,
      ...(cardHolder ? { manualCardHolder: cardHolder } : {}),
    });
    store.setSession(input.telegramUserId, { step: 'idle' });
    return [
      {
        text: `✅ Karta yangilandi: <code>${cardNum}</code>`,
        inlineKeyboard: [[{ text: '⬅️ Admin panel', callback_data: 'admin_home' }]],
      },
    ];
  }

  if (cb === 'admin_pending_orders') {
    if (!adminAllowed) return [{ text: "⛔ Faqat admin uchun." }];
    const awaiting = store.getOrders().filter((o) => o.status === 'awaiting_verification');
    if (awaiting.length === 0) {
      return [
        {
          text: "✅ Hozircha tasdiq kutilayotgan cheklar yo'q.",
          inlineKeyboard: [[{ text: '⬅️ Admin panel', callback_data: 'admin_home' }]],
        },
      ];
    }
    const listText = awaiting
      .slice(0, 5)
      .map(
        (o) =>
          `• <code>${o.id}</code> — ${formatOrderItemText(o)} -> ${o.recipientUsername} (${formatUzs(o.amountUzs)})\n  <i>${o.paymentProofNote || 'Chek yuborilgan'}</i>`,
      )
      .join('\n\n');
    const actionRows: InlineKeyboardButton[][] = awaiting.slice(0, 5).map((o) => [
      { text: `✅ Tasdiqlash (${o.id})`, callback_data: `admin_approve:${o.id}` },
      { text: `❌ Rad etish (${o.id})`, callback_data: `admin_reject:${o.id}` },
    ]);
    actionRows.push([{ text: '⬅️ Admin panel', callback_data: 'admin_home' }]);
    return [
      {
        text: `⏳ <b>Tasdiq kutilayotgan buyurtmalar:</b>\n\n${listText}`,
        inlineKeyboard: actionRows,
      },
    ];
  }

  if (text.startsWith('/start') || cb === 'menu_home') {
    const parts = text.split(/\s+/);
    if (parts[1] && parts[1].startsWith('ref_') && !user.referredBy && parts[1] !== user.referralCode) {
      user.referredBy = parts[1];
    }
    store.setSession(input.telegramUserId, { step: 'idle' });
    const availableProviders = getAvailablePaymentProviders(cfg);
    const hasAuto = availableProviders.some((p) => p !== 'card');
    const paymentDesc = hasAuto
      ? "Karta (qo'lda) va faol avto to'lov tizimlari"
      : "Karta orqali o'tkazma (admin tasdig'i bilan)";
    const samplePrice = calculateStarsPrice(100, rates);
    const welcomeQuote =
      `${te('bolt', cfg)} Yetkazib berish: <b>Fragment API</b> orqali tezkor\n` +
      `${te('card', cfg)} To'lov turi: ${paymentDesc}\n` +
      `${te('diamond', cfg)} Joriy kurs: 100 ${te('star', cfg)} = <b>${formatUzs(samplePrice.finalUzs)}</b>\n` +
      `${te('gift', cfg)} Promokod: <tg-spoiler>START10</tg-spoiler> (-10% chegirma)`;

    return [
      {
        widget: {
          type: 'rate_ticker',
          title: 'Jonli Stars Kursi',
          subtitle: paymentDesc,
          stars: 100,
          amountUzs: samplePrice.finalUzs,
          amountUsd: samplePrice.finalUsd,
          finalTon: samplePrice.finalTon,
        },
        text:
          `Assalomu alaykum, <b>${user.firstName}</b>!\n\n` +
          `${te('star', cfg)} <b>StarsFlow Bot</b> orqali Telegram Stars ni tez, ishonchli va qulay narxlarda xarid qilishingiz mumkin.\n\n` +
          `${bq(welcomeQuote, cfg)}`,
        inlineKeyboard: buildMainMenuKeyboard(adminAllowed, cfg),
      },
    ];
  }

  if (text === '/calc' || cb === 'menu_calc') {
    const initialStars = session.selectedStars || 250;
    return [buildCalculatorWidgetReply(initialStars, cfg, rates, false)];
  }

  if (cb.startsWith('calc:')) {
    const nextStars = Number(cb.slice('calc:'.length)) || 250;
    return [buildCalculatorWidgetReply(nextStars, cfg, rates, true)];
  }

  if (text === '/widget' || text === '/rich') {
    return [buildRichShowcaseMessage(cfg, rates)];
  }

  if (text === '/buy' || cb === 'menu_buy') {
    store.setSession(input.telegramUserId, { step: 'idle', productType: 'stars' });
    return [
      {
        text: `${te('star', cfg)} <b>Kerakli Telegram Stars paketini tanlang:</b>\n\nKatta paketlarda avtomatik chegirma amal qiladi.`,
        inlineKeyboard: buildPackagesKeyboard(),
      },
    ];
  }

  if (text === '/premium' || cb === 'menu_premium') {
    store.setSession(input.telegramUserId, { step: 'idle', productType: 'premium' });
    const premPlans = store.getPremiumPlans().filter((p) => p.active);
    if (premPlans.length === 0) {
      return [
        {
          text: `⚠️ Hozircha Telegram Premium tariflari admin paneldan o'chirilgan.`,
          inlineKeyboard: [[{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]],
        },
      ];
    }
    const premSummary = premPlans
      .map((p) => {
        const calc = calculatePremiumPrice(p.months, p.wholesaleUsd, rates);
        return `${te('crown', cfg)} <b>${p.months} oy</b> — <b>${formatUzs(calc.finalUzs)}</b> (<code>${formatUsd(calc.finalUsd)}</code>)`;
      })
      .join('\n');
    return [
      {
        text:
          `${te('crown', cfg)} <b>Telegram Premium obunasi (Sovg'a usulida)</b>\n\n` +
          `${bq(
            `${premSummary}\n\n${te('shield', cfg)} Akkauntga kirmasdan, faqat <b>@username</b> orqali Fragment API da tezkor ulanadi.`,
            cfg,
          )}\n\n` +
          `Kerakli muddatni tanlang:`,
        inlineKeyboard: buildPremiumPlansKeyboard(cfg),
      },
    ];
  }

  if (text === '/prices' || cb === 'menu_prices') {
    const activePacks = store.getPackages().filter((p) => p.active);
    const starLines = activePacks.map((pkg) => {
      const p = calculateStarsPrice(pkg.stars, rates, pkg.discountPercent);
      return `${te('star', cfg)} <b>${pkg.stars} Stars</b> — ${formatUzs(p.finalUzs)} (<code>${formatUsd(p.finalUsd)}</code> / ${p.finalTon} TON)`;
    });
    const activePrem = store.getPremiumPlans().filter((p) => p.active);
    const premLines = activePrem.map((plan) => {
      const p = calculatePremiumPrice(plan.months, plan.wholesaleUsd, rates);
      return `${te('crown', cfg)} <b>${plan.months} oy Premium</b> — ${formatUzs(p.finalUzs)} (<code>${formatUsd(p.finalUsd)}</code> / ${p.finalTon} TON)`;
    });
    const priceBlock =
      `${starLines.join('\n')}` +
      `${premLines.length > 0 ? `\n\n<b>Telegram Premium:</b>\n${premLines.join('\n')}` : ''}` +
      `\n\nKurs: 1 USD = ${new Intl.NumberFormat('uz-UZ').format(rates.usdToUzs)} so'm · 1 TON = $${rates.tonToUsd}`;
    return [
      {
        text: `${te('diamond', cfg)} <b>Joriy narxlar jadvali:</b>\n\n${bq(priceBlock, cfg, true)}`,
        inlineKeyboard: [
          [
            {
              text: '⭐ Stars xarid qilish',
              callback_data: 'menu_buy',
              style: 'primary',
              icon_custom_emoji_id: iconId('star', cfg),
            },
            {
              text: '👑 Telegram Premium',
              callback_data: 'menu_premium',
              icon_custom_emoji_id: iconId('diamond', cfg),
            },
          ],
          [
            {
              text: '🧮 Kalkulyator widget',
              callback_data: 'menu_calc',
              icon_custom_emoji_id: iconId('bolt', cfg),
            },
          ],
          [{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }],
        ],
      },
    ];
  }

  if (text === '/profile' || cb === 'menu_profile') {
    const userOrders = store.getOrders().filter((o) => o.telegramUserId === user.telegramUserId);
    const recentLines =
      userOrders.length > 0
        ? userOrders
            .slice(0, 3)
            .map(
              (o) =>
                `• <code>${o.id}</code> — ${formatOrderItemText(o, cfg)} (${o.recipientUsername}) · <b>${o.status}</b>`,
            )
            .join('\n')
        : 'Hozircha buyurtmalar mavjud emas.';

    const latestOrder = userOrders[0];
    const progressPct =
      latestOrder?.status === 'delivered'
        ? 100
        : latestOrder?.status === 'delivering'
          ? 80
          : latestOrder?.status === 'awaiting_verification'
            ? 55
            : latestOrder?.status === 'pending_payment'
              ? 25
              : 10;
    const statusMap: Record<string, string> = {
      delivered: 'Yetkazildi',
      delivering: 'Fragment orqali yuborilmoqda',
      awaiting_verification: 'Admin chekni tekshirmoqda',
      pending_payment: "To'lov kutilmoqda",
      paid: "To'langan",
      failed: 'Rad etilgan / Xatolik',
      refunded: 'Qaytarilgan',
    };

    const profileBlock =
      `Username: <b>${user.username}</b>\n` +
      `Jami buyurtmalar: <b>${user.totalOrders} ta</b>\n` +
      `Xarid qilingan Stars: <b>${user.totalStarsBought} ${te('star', cfg)}</b>\n` +
      `Taklif daromadi: <b>${formatUzs(user.referralEarningsUzs)}</b>`;

    return [
      {
        widget: latestOrder
          ? {
              type: 'order_progress',
              title: `Buyurtma holati: ${latestOrder.id}`,
              subtitle: `${formatOrderItemText(latestOrder)} -> ${latestOrder.recipientUsername}`,
              orderId: latestOrder.id,
              stars: latestOrder.stars,
              premiumMonths: latestOrder.premiumMonths,
              amountUzs: latestOrder.amountUzs,
              statusLabel: statusMap[latestOrder.status] || latestOrder.status,
              progressPercent: progressPct,
            }
          : undefined,
        text:
          `👤 <b>Sizning profilingiz</b>\n\n` +
          `${bq(profileBlock, cfg)}\n\n` +
          `<b>So'nggi buyurtmalar:</b>\n${bq(recentLines, cfg, true)}`,
        inlineKeyboard: [
          [
            { text: '⭐ Yangi Stars', callback_data: 'menu_buy', style: 'primary' },
            { text: '👑 Premium', callback_data: 'menu_premium' },
          ],
          [{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }],
        ],
      },
    ];
  }

  if (text === '/referral' || cb === 'menu_referral') {
    const refLink = `https://t.me/${cfg.telegramBotUsername}?start=${user.referralCode}`;
    return [
      {
        text:
          `🎁 <b>Taklif dasturi (${rates.referralPercent}% keshbek)</b>\n\n` +
          `Do'stlaringizni taklif qiling va har bir muvaffaqiyatli xariddan <b>${rates.referralPercent}%</b> bonus oling.\n\n` +
          `Sizning havolangiz:\n<code>${refLink}</code>`,
        inlineKeyboard: [[{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]],
      },
    ];
  }

  if (text === '/support' || cb === 'menu_support') {
    return [
      {
        text:
          `💬 <b>Qo'llab-quvvatlash xizmati</b>\n\n` +
          `Savollar yoki to'lov bo'yicha muammo bo'lsa adminga murojaat qiling: ${cfg.supportUsername}`,
        inlineKeyboard: [[{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]],
      },
    ];
  }

  if (cb.startsWith('prem:')) {
    const months = Number(cb.slice('prem:'.length));
    if (!validatePremiumMonths(months)) {
      return [{ text: '⚠️ Noto‘g‘ri Telegram Premium muddati.' }];
    }
    const plan = store.getPremiumPlans().find((p) => p.months === months && p.active);
    if (!plan) {
      return [
        {
          text: `⚠️ ${months} oylik tarif hozirda faol emas.`,
          inlineKeyboard: [[{ text: '⬅️ Orqaga', callback_data: 'menu_premium' }]],
        },
      ];
    }
    const price = calculatePremiumPrice(months, plan.wholesaleUsd, rates);
    store.setSession(input.telegramUserId, {
      step: 'awaiting_recipient_username',
      productType: 'premium',
      premiumMonths: months,
      selectedStars: 0,
      packageDiscountPercent: 0,
    });
    return [
      {
        text:
          `👑 Tanlangan tarif: <b>${months} oylik Telegram Premium</b> (${formatUzs(price.finalUzs)})\n\n` +
          `Endi Premium sovg'a qilinadigan Telegram <b>@username</b> ni yuboring (masalan: <code>@akmal_dev</code>) yoki o'zingizga ulash tugmasini bosing:`,
        inlineKeyboard: [
          [{ text: `🙋‍♂️ O'zimga (${user.username})`, callback_data: `recipient:${user.username}` }],
          [{ text: '⬅️ Tarifni o‘zgartirish', callback_data: 'menu_premium' }],
        ],
      },
    ];
  }

  if (cb === 'pkg_custom') {
    store.setSession(input.telegramUserId, { step: 'awaiting_custom_stars', productType: 'stars' });
    return [
      {
        text: '✏️ Kerakli Stars miqdorini kiriting (50 dan 100 000 gacha butun son, masalan: <code>350</code>):',
        inlineKeyboard: [[{ text: '❌ Bekor qilish', callback_data: 'menu_home' }]],
      },
    ];
  }

  if (cb.startsWith('pkg:')) {
    const [, starsStr, discStr] = cb.split(':');
    const stars = Number(starsStr);
    const discountPercent = Number(discStr) || 0;
    const valid = validateStarsQuantity(stars);
    if (!valid.valid) {
      return [{ text: `⚠️ ${valid.error}` }];
    }
    store.setSession(input.telegramUserId, {
      step: 'awaiting_recipient_username',
      productType: 'stars',
      selectedStars: stars,
      packageDiscountPercent: discountPercent,
    });
    return [
      {
        text:
          `⭐ Tanlangan miqdor: <b>${stars} Stars</b>\n\n` +
          `Endi Stars yuboriladigan Telegram <b>@username</b> ni yuboring (masalan: <code>@akmal_dev</code>) yoki o'zingizga yuborish tugmasini bosing:`,
        inlineKeyboard: [
          [{ text: `🙋‍♂️ O'zimga (${user.username})`, callback_data: `recipient:${user.username}` }],
          [{ text: '⬅️ Paketni o‘zgartirish', callback_data: 'menu_buy' }],
        ],
      },
    ];
  }

  if (session.step === 'awaiting_custom_stars' && text) {
    const qty = Number(text);
    const check = validateStarsQuantity(qty);
    if (!check.valid) {
      return [
        {
          text: `⚠️ ${check.error}`,
          inlineKeyboard: [[{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]],
        },
      ];
    }
    store.setSession(input.telegramUserId, {
      step: 'awaiting_recipient_username',
      productType: 'stars',
      selectedStars: qty,
      packageDiscountPercent: 0,
    });
    return [
      {
        text:
          `⭐ Tanlangan miqdor: <b>${qty} Stars</b>\n\n` +
          `Stars qabul qiluvchi <b>@username</b> ni kiriting:`,
        inlineKeyboard: [
          [{ text: `🙋‍♂️ O'zimga (${user.username})`, callback_data: `recipient:${user.username}` }],
          [{ text: '⬅️ Bekor qilish', callback_data: 'menu_home' }],
        ],
      },
    ];
  }

  if (cb.startsWith('recipient:') || (session.step === 'awaiting_recipient_username' && text)) {
    const rawHandle = cb.startsWith('recipient:') ? cb.slice('recipient:'.length) : text;
    const validated = validateTelegramUsername(rawHandle);
    if (!validated.valid || !validated.normalized) {
      return [
        {
          text: `⚠️ ${validated.error}`,
          inlineKeyboard: [[{ text: '❌ Bekor qilish', callback_data: 'menu_home' }]],
        },
      ];
    }

    const isPremium = session.productType === 'premium' && Boolean(session.premiumMonths);
    const plan = isPremium
      ? store.getPremiumPlans().find((p) => p.months === session.premiumMonths)
      : undefined;
    const stars = isPremium ? 0 : session.selectedStars || 100;
    const price =
      isPremium && plan
        ? calculatePremiumPrice(plan.months, plan.wholesaleUsd, rates)
        : calculateStarsPrice(stars, rates, session.packageDiscountPercent || 0);

    store.setSession(input.telegramUserId, {
      ...session,
      step: 'awaiting_promo_code',
      recipientUsername: validated.normalized,
    });

    return [
      {
        text:
          `✅ Qabul qiluvchi: <b>${validated.normalized}</b>\n` +
          `${isPremium ? `👑 Obuna: <b>${session.premiumMonths} oylik Telegram Premium</b>` : `⭐ Miqdor: <b>${stars} Stars</b>`}\n` +
          `💵 Summa: <b>${formatUzs(price.finalUzs)}</b> (${formatUsd(price.finalUsd)})\n\n` +
          `Promokodingiz bo'lsa yozib yuboring (masalan: <code>START10</code>), aks holda to'lov usulini tanlashga o'ting:`,
        inlineKeyboard: [
          [{ text: '➡️ To‘lov usulini tanlash', callback_data: 'skip_promo' }],
          [{ text: '⬅️ Orqaga', callback_data: isPremium ? 'menu_premium' : 'menu_buy' }],
        ],
      },
    ];
  }

  if (cb === 'skip_promo' || (session.step === 'awaiting_promo_code' && text)) {
    let promoCode: string | undefined;
    let promoDiscountPercent = 0;
    let promoNotice = '';

    if (cb !== 'skip_promo' && text) {
      const found = store.findActivePromo(text);
      if (!found) {
        return [
          {
            text: `⚠️ <code>${text.toUpperCase()}</code> promokodi topilmadi yoki muddati tugagan. Boshqa kod kiriting yoki davom eting:`,
            inlineKeyboard: [[{ text: '➡️ Promokodsiz davom etish', callback_data: 'skip_promo' }]],
          },
        ];
      }
      promoCode = found.code;
      promoDiscountPercent = found.discountPercent;
      promoNotice = `🎟 Promokod qo'llandi: <b>${found.code} (-${found.discountPercent}%)</b>\n`;
    }

    const isPremium = session.productType === 'premium' && Boolean(session.premiumMonths);
    const plan = isPremium
      ? store.getPremiumPlans().find((p) => p.months === session.premiumMonths)
      : undefined;
    const stars = isPremium ? 0 : session.selectedStars || 100;
    const price =
      isPremium && plan
        ? calculatePremiumPrice(plan.months, plan.wholesaleUsd, rates, promoDiscountPercent)
        : calculateStarsPrice(stars, rates, session.packageDiscountPercent || 0, promoDiscountPercent);

    store.setSession(input.telegramUserId, {
      ...session,
      step: 'awaiting_payment_method',
      promoCode,
      promoDiscountPercent,
    });

    const paymentKeyboard = buildPaymentKeyboard(cfg);
    const hasAuto = getAvailablePaymentProviders(cfg).some((p) => p !== 'card');

    return [
      {
        text:
          `🧾 <b>Buyurtma tafsilotlari</b>\n\n` +
          `👤 Qabul qiluvchi: <b>${session.recipientUsername}</b>\n` +
          `${isPremium ? `👑 Obuna: <b>${session.premiumMonths} oylik Telegram Premium</b>` : `⭐ Miqdor: <b>${stars} Stars</b>`}\n` +
          `${promoNotice}` +
          `💰 To'lov summasi: <b>${formatUzs(price.finalUzs)}</b> (${formatUsd(price.finalUsd)} / ${price.finalTon} TON)\n\n` +
          `${
            !hasAuto
              ? "Hozirda karta orqali to'lov (qo'lda tasdiqlash) faol. Quyidagi tugmani bosing:"
              : "To'lov usulini tanlang:"
          }`,
        inlineKeyboard: paymentKeyboard,
      },
    ];
  }

  if (cb.startsWith('pay:')) {
    const provider = cb.slice('pay:'.length) as PaymentProvider;
    if (!isPaymentProviderEnabled(provider, cfg)) {
      return [
        {
          text: `⚠️ Bu to'lov usuli hozirda admin paneldan o'chirilgan. Iltimos, mavjud usullardan foydalaning:`,
          inlineKeyboard: buildPaymentKeyboard(cfg),
        },
      ];
    }
    const isPremium = session.productType === 'premium' && Boolean(session.premiumMonths);
    const plan = isPremium
      ? store.getPremiumPlans().find((p) => p.months === session.premiumMonths)
      : undefined;
    const stars = isPremium ? 0 : session.selectedStars || 100;
    const recipient = session.recipientUsername || user.username;
    const price =
      isPremium && plan
        ? calculatePremiumPrice(plan.months, plan.wholesaleUsd, rates, session.promoDiscountPercent || 0)
        : calculateStarsPrice(
            stars,
            rates,
            session.packageDiscountPercent || 0,
            session.promoDiscountPercent || 0,
          );

    const orderId = `ORD-${crypto.randomInt(10000, 99999)}`;
    const now = new Date().toISOString();
    const order: StarsOrder = {
      id: orderId,
      telegramUserId: user.telegramUserId,
      buyerUsername: user.username,
      recipientUsername: recipient,
      productType: isPremium ? 'premium' : 'stars',
      premiumMonths: isPremium ? session.premiumMonths : undefined,
      stars,
      amountUzs: price.finalUzs,
      amountUsd: price.finalUsd,
      wholesaleUsd: price.wholesaleUsd,
      profitUzs: price.netProfitUzs,
      paymentProvider: provider,
      promoCode: session.promoCode,
      status: 'pending_payment',
      createdAt: now,
      updatedAt: now,
    };
    store.addOrder(order);
    store.setSession(input.telegramUserId, { step: 'idle', pendingOrderId: orderId });

    const itemSummaryText = formatOrderItemText(order, cfg);
    const itemSubtitle = isPremium ? `${order.premiumMonths} oy Premium` : `${stars} Stars`;

    if (provider === 'card') {
      store.setSession(input.telegramUserId, {
        step: 'awaiting_payment_receipt',
        pendingOrderId: orderId,
      });

      const cardDetails =
        `🆔 Buyurtma: <code>${orderId}</code>\n` +
        `👤 Qabul qiluvchi: <b>${recipient}</b>\n` +
        `📦 Mahsulot: <b>${itemSummaryText}</b>\n` +
        `${te('card', cfg)} Summa: <b>${formatUzs(price.finalUzs)}</b>\n\n` +
        `📌 Karta raqami: <code>${cfg.manualCardNumber}</code>\n` +
        `👤 Karta egasi: <b>${cfg.manualCardHolder}</b>`;

      return [
        {
          widget: {
            type: 'order_progress',
            title: `To'lov kutilmoqda · ${orderId}`,
            subtitle: `${itemSubtitle} -> ${recipient}`,
            orderId,
            stars,
            premiumMonths: order.premiumMonths,
            amountUzs: price.finalUzs,
            statusLabel: "Kartaga o'tkazma kutilmoqda",
            progressPercent: 25,
          },
          text:
            `${te('card', cfg)} <b>Karta orqali to'lov (Qo'lda tasdiqlash)</b>\n\n` +
            `${bq(cardDetails, cfg)}\n\n` +
            `${cfg.manualPaymentNote}`,
          inlineKeyboard: [
            [{ text: '📋 Kartani nusxalash', copy_text: { text: cfg.manualCardNumber } }],
            [
              {
                text: "✅ To'lov qildim (Tasdiqlashga yuborish)",
                callback_data: `claim_paid:${orderId}`,
                style: 'success',
                icon_custom_emoji_id: iconId('check', cfg),
              },
            ],
            [{ text: '❌ Bekor qilish', callback_data: 'menu_home' }],
          ],
          invoiceSummary: {
            orderId,
            stars,
            premiumMonths: order.premiumMonths,
            recipientUsername: recipient,
            amountUzs: price.finalUzs,
            amountUsd: price.finalUsd,
            provider,
          },
        },
      ];
    }

    if (provider === 'telegram_xtr') {
      const xtrAmount = isPremium
        ? Math.max(50, Math.round(price.finalUsd / Math.max(0.005, rates.wholesaleUsdPerStar)))
        : stars;
      if (cfg.telegramBotToken && input.chatId && input.telegramUserId !== 999000111) {
        await telegramApi.sendInvoice(cfg.telegramBotToken, {
          chat_id: input.chatId,
          title: isPremium ? `${order.premiumMonths} oylik Telegram Premium` : `${stars} Telegram Stars`,
          description: `${recipient} hisobiga ${itemSubtitle} yetkazib berish`,
          payload: orderId,
          currency: 'XTR',
          prices: [{ label: itemSubtitle, amount: xtrAmount }],
        });
      }

      return [
        {
          text:
            `⭐ <b>Telegram Stars (XTR) hisob-faktura tayyor!</b>\n\n` +
            `🆔 Buyurtma: <code>${orderId}</code>\n` +
            `📦 Mahsulot: <b>${itemSubtitle}</b>\n` +
            `👤 Qabul qiluvchi: <b>${recipient}</b>\n` +
            `To'lovni tasdiqlash uchun quyidagi tugmani bosing:`,
          inlineKeyboard: [
            [{ text: `✅ To'lovni tasdiqlash (Simulyatsiya)`, callback_data: `sim_confirm:${orderId}` }],
            [{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }],
          ],
          invoiceSummary: {
            orderId,
            stars,
            premiumMonths: order.premiumMonths,
            recipientUsername: recipient,
            amountUzs: price.finalUzs,
            amountUsd: price.finalUsd,
            provider,
          },
        },
      ];
    }

    const checkout = await createPaymentCheckout({
      orderId,
      provider,
      amountUzs: price.finalUzs,
      amountUsd: price.finalUsd,
      stars,
      recipientUsername: recipient,
      appBaseUrl: input.appBaseUrl,
    });

    return [
      {
        text:
          `💳 <b>To'lov sahifasi tayyorlandi</b>\n\n` +
          `🆔 Buyurtma: <code>${orderId}</code>\n` +
          `👤 Qabul qiluvchi: <b>${recipient}</b>\n` +
          `📦 Mahsulot: <b>${itemSubtitle}</b>\n` +
          `💰 Summa: <b>${formatUzs(price.finalUzs)}</b>\n\n` +
          `To'lov yakunlangach Fragment API orqali avtomatik yetkaziladi.`,
        inlineKeyboard: [
          [{ text: `🌐 ${provider.toUpperCase()} orqali to'lash`, url: checkout.checkoutUrl }],
          [{ text: `✅ To'lovni sinov tasdiqlash`, callback_data: `sim_confirm:${orderId}` }],
          [{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }],
        ],
        invoiceSummary: {
          orderId,
          stars,
          premiumMonths: order.premiumMonths,
          recipientUsername: recipient,
          amountUzs: price.finalUzs,
          amountUsd: price.finalUsd,
          provider,
          checkoutUrl: checkout.checkoutUrl,
        },
      },
    ];
  }

  if (cb.startsWith('claim_paid:') || (session.step === 'awaiting_payment_receipt' && session.pendingOrderId && text)) {
    const orderId = cb.startsWith('claim_paid:')
      ? cb.slice('claim_paid:'.length)
      : session.pendingOrderId!;
    const proofNote = cb.startsWith('claim_paid:')
      ? "Foydalanuvchi 'To'lov qildim' tugmasini bosdi"
      : `Chek: ${text.slice(0, 120)}`;

    const res = await submitManualPaymentProof(orderId, proofNote);
    store.setSession(input.telegramUserId, { step: 'idle' });
    if (!res.ok || !res.order) {
      return [
        {
          text: `⚠️ ${res.message}`,
          inlineKeyboard: [[{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]],
        },
      ];
    }

    const itemDesc = formatOrderItemText(res.order, cfg);
    const subtitleItem = res.order.productType === 'premium' ? `${res.order.premiumMonths} oy Premium` : `${res.order.stars} Stars`;
    const receiptDetails =
      `🆔 Buyurtma: <code>${res.order.id}</code>\n` +
      `📦 Mahsulot: <b>${itemDesc}</b> (${res.order.recipientUsername})\n` +
      `${te('card', cfg)} Summa: <b>${formatUzs(res.order.amountUzs)}</b>`;

    return [
      {
        widget: {
          type: 'order_progress',
          title: `Chek tekshirilmoqda · ${res.order.id}`,
          subtitle: `${subtitleItem} -> ${res.order.recipientUsername}`,
          orderId: res.order.id,
          stars: res.order.stars,
          premiumMonths: res.order.premiumMonths,
          amountUzs: res.order.amountUzs,
          statusLabel: 'Admin tasdig‘i kutilmoqda',
          progressPercent: 60,
        },
        text:
          `⏳ <b>To'lov chekingiz qabul qilindi!</b>\n\n` +
          `${bq(receiptDetails, cfg)}\n\n` +
          `Admin to'lovni tekshirib tasdiqlashi bilan buyurtma darhol yuboriladi (Buyurtmalar jurnalidan ham tasdiqlashingiz mumkin).`,
        inlineKeyboard: [[{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]],
      },
    ];
  }

  if (cb.startsWith('admin_approve:')) {
    if (!adminAllowed) {
      return [{ text: "⛔ Bu amal faqat admin uchun ruxsat etilgan." }];
    }
    const orderId = cb.slice('admin_approve:'.length);
    const result = await fulfillPaidOrder(orderId);
    const approvedLabel = result.order ? formatOrderItemText(result.order, cfg) : '';
    return [
      {
        text: result.ok
          ? `${te('check', cfg)} Admin tasdiqladi: <code>${orderId}</code> uchun <b>${approvedLabel}</b> yuborildi.`
          : `❌ Xatolik (${orderId}): ${result.message}`,
        inlineKeyboard: [[{ text: '⬅️ Admin panel', callback_data: 'admin_home' }]],
      },
    ];
  }

  if (cb.startsWith('admin_reject:')) {
    if (!adminAllowed) {
      return [{ text: "⛔ Bu amal faqat admin uchun ruxsat etilgan." }];
    }
    const orderId = cb.slice('admin_reject:'.length);
    const result = await rejectOrderPayment(orderId);
    return [
      {
        text: result.ok ? `❌ ${result.message}` : `⚠️ ${result.message}`,
        inlineKeyboard: [[{ text: '⬅️ Admin panel', callback_data: 'admin_home' }]],
      },
    ];
  }

  if (cb.startsWith('sim_confirm:')) {
    const orderId = cb.slice('sim_confirm:'.length);
    const result = await fulfillPaidOrder(orderId);
    if (result.ok && result.order) {
      const subtitleItem =
        result.order.productType === 'premium'
          ? `${result.order.premiumMonths} oy Premium`
          : `${result.order.stars} Stars`;
      const deliveryBlock =
        `🆔 Buyurtma: <code>${result.order.id}</code>\n` +
        `📦 Mahsulot: <b>${formatOrderItemText(result.order, cfg)}</b>\n` +
        `👤 Qabul qiluvchi: <b>${result.order.recipientUsername}</b>\n` +
        `🔗 Fragment TX: <code>${result.order.fragmentTxHash}</code>`;
      return [
        {
          widget: {
            type: 'order_progress',
            title: `Yetkazib berildi · ${result.order.id}`,
            subtitle: `${subtitleItem} -> ${result.order.recipientUsername}`,
            orderId: result.order.id,
            stars: result.order.stars,
            premiumMonths: result.order.premiumMonths,
            amountUzs: result.order.amountUzs,
            statusLabel: 'Muvaffaqiyatli yakunlandi',
            progressPercent: 100,
          },
          text: `${te('check', cfg)} <b>To'lov tasdiqlandi va yetkazib berildi!</b>\n\n${bq(deliveryBlock, cfg)}`,
          inlineKeyboard: [[{ text: '⭐ Yana xarid qilish', callback_data: 'menu_buy', style: 'primary' }]],
        },
      ];
    }
    return [
      {
        text: `❌ Buyurtmani bajarishda xatolik: ${result.message}`,
        inlineKeyboard: [[{ text: '⬅️ Bosh menyu', callback_data: 'menu_home' }]],
      },
    ];
  }

  return [
    {
      text: "Buyruq tushunilmadi. Quyidagi menyudan kerakli bo'limni tanlang:",
      inlineKeyboard: buildMainMenuKeyboard(adminAllowed, cfg),
    },
  ];
}
