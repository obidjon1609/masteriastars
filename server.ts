import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { calculatePremiumPrice, calculateStarsPrice, type PremiumMonths } from './src/lib/starsPricing';
import { verifyTelegramWebAppInitData } from './server/services/adminAuth';
import { generateStandaloneBotCode } from './server/services/botCodeExporter';
import {
  buildAdminHomeReply,
  buildRichShowcaseMessage,
  fulfillPaidOrder,
  processBotInput,
  rejectOrderPayment,
  resolveAdminWebAppUrl,
} from './server/services/botEngine';
import { searchStarsRecipient } from './server/services/fragmentApi';
import {
  transitionOrderStatus,
  verifyClickSignature,
  verifyCryptoBotSignature,
} from './server/services/orderStateMachine';
import {
  handleTelegramUpdate,
  isPollingRunning,
  startPolling,
  stopPolling,
} from './server/services/pollingWorker';
import {
  claimAdminPasscode,
  createAdminResetOtp,
  isAdminClaimed,
  isEnvPasscodeConfigured,
  issueAdminToken,
  revokeAdminToken,
  setNewAdminPasscode,
  store,
  verifyAdminPasscode,
  verifyAdminResetOtpAndSetPassword,
  verifyAdminToken,
} from './server/services/store';
import { telegramApi } from './server/services/telegramApi';

const PORT = Number(process.env.PORT || 3000);
let latestHttpsOrigin = '';

function getAppBaseUrl(req?: Request): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  if (req) {
    const proto = ((req.headers['x-forwarded-proto'] as string) || req.protocol || 'http').split(',')[0].trim();
    const host = ((req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`).split(',')[0].trim();
    const origin = `${proto}://${host}`;
    if (proto === 'https') {
      latestHttpsOrigin = origin;
    }
    return origin;
  }
  return latestHttpsOrigin || `http://localhost:${PORT}`;
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: "Admin avtorizatsiyasi talab qilinadi." });
    return;
  }
  next();
}

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);

  // Capture raw body for CryptoBot HMAC signature verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    }),
  );
  app.use(express.urlencoded({ extended: true }));
  app.use((req, _res, next) => {
    getAppBaseUrl(req);
    next();
  });

  // --- Health & Auth Status ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: store.getConfig().botMode, polling: isPollingRunning() });
  });

  app.get('/api/auth/status', (req, res) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
    const cfg = store.getConfig();
    res.json({
      claimed: isAdminClaimed(),
      envManaged: isEnvPasscodeConfigured(),
      authenticated: verifyAdminToken(token),
      canResetViaTelegram: Boolean(cfg.telegramBotToken && cfg.adminTelegramId),
    });
  });

  app.post('/api/auth/claim', (req, res) => {
    try {
      const { password } = req.body as { password?: string };
      const token = claimAdminPasscode(password || '');
      res.json({ ok: true, token });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Xatolik yuz berdi.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { password } = req.body as { password?: string };
    if (!isAdminClaimed()) {
      res.status(400).json({ error: "Admin paroli hali o'rnatilmagan. Avval parol yarating." });
      return;
    }
    if (!verifyAdminPasscode(password || '')) {
      res.status(401).json({ error: "Parol noto'g'ri." });
      return;
    }
    const token = issueAdminToken();
    res.json({ ok: true, token });
  });

  app.post('/api/auth/request-reset', async (_req, res) => {
    const cfg = store.getConfig();
    if (!cfg.telegramBotToken || !cfg.adminTelegramId) {
      res.status(400).json({
        error: "Telegram orqali tiklash uchun Bot Token va Admin Telegram ID sozlangan bo'lishi kerak.",
      });
      return;
    }
    const otp = createAdminResetOtp();
    if (!otp.ok) {
      res.status(429).json({ error: otp.error });
      return;
    }
    const sent = await telegramApi.sendMessage(cfg.telegramBotToken, {
      chat_id: cfg.adminTelegramId.trim(),
      parse_mode: 'HTML',
      text:
        `🔐 <b>StarsFlow Admin parolni tiklash kodi</b>\n\n` +
        `Tasdiqlash kodi: <code>${otp.code}</code>\n` +
        `Kod 10 daqiqa davomida amal qiladi. Agar bu so'rovni siz yubormagan bo'lsangiz, e'tiborsiz qoldiring.`,
    });
    if (!sent.ok) {
      res.status(502).json({
        error: "Telegramga kod yuborib bo'lmadi. Botga /start bosganingizni va Admin Telegram ID to'g'riligini tekshiring.",
      });
      return;
    }
    res.json({
      ok: true,
      message: "6 xonali tasdiqlash kodi Telegramdagi admin hisobingizga yuborildi.",
    });
  });

  app.post('/api/auth/confirm-reset', (req, res) => {
    const { code, newPassword } = req.body as { code?: string; newPassword?: string };
    const result = verifyAdminResetOtpAndSetPassword(code || '', newPassword || '');
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, token: result.token });
  });

  app.post('/api/auth/change-password', requireAdmin, (req, res) => {
    try {
      const { newPassword } = req.body as { newPassword?: string };
      const token = setNewAdminPasscode(newPassword || '');
      res.json({ ok: true, token });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Xatolik yuz berdi.' });
    }
  });

  app.post('/api/auth/telegram-webapp', (req, res) => {
    const { initData } = req.body as { initData?: string };
    const cfg = store.getConfig();
    const result = verifyTelegramWebAppInitData({
      initData: initData || '',
      botToken: cfg.telegramBotToken,
      adminTelegramId: cfg.adminTelegramId,
    });
    if (!result.ok) {
      res.status(403).json({ error: result.error || "Telegram Web App avtorizatsiyasi rad etildi." });
      return;
    }
    const token = issueAdminToken();
    res.json({ ok: true, token, user: { id: result.userId, username: result.username } });
  });

  app.post('/api/auth/logout', (req, res) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
    revokeAdminToken(token);
    res.json({ ok: true });
  });

  // --- Dashboard Read API ---
  app.get('/api/dashboard', (req, res) => {
    const rates = store.getPricingRates();
    const packages = store.getPackages().map((pkg) => ({
      ...pkg,
      pricing: calculateStarsPrice(pkg.stars, rates, pkg.discountPercent),
    }));
    const premiumPlans = store.getPremiumPlans().map((plan) => ({
      ...plan,
      pricing: calculatePremiumPrice(plan.months, plan.wholesaleUsd, rates),
    }));

    res.json({
      metrics: store.getMetrics(),
      rates,
      packages,
      premiumPlans,
      promoCodes: store.getPromoCodes(),
      orders: store.getOrders(),
      logs: store.getLogs(),
      config: store.getMaskedConfig(),
      pollingRunning: isPollingRunning(),
      webhookUrls: {
        telegram: `${getAppBaseUrl(req)}/api/webhooks/telegram`,
        click: `${getAppBaseUrl(req)}/api/webhooks/click`,
        payme: `${getAppBaseUrl(req)}/api/webhooks/payme`,
        cryptobot: `${getAppBaseUrl(req)}/api/webhooks/cryptobot`,
      },
    });
  });

  app.get('/api/bot/export-code', (_req, res) => {
    const cfg = store.getConfig();
    res.json({
      filename: 'bot.mjs',
      code: generateStandaloneBotCode(cfg.telegramBotUsername),
    });
  });

  // --- Interactive Simulator Sandbox (Public for live testing) ---
  app.post('/api/simulator/message', async (req, res) => {
    const { text, callbackData, username, firstName } = req.body as {
      text?: string;
      callbackData?: string;
      username?: string;
      firstName?: string;
    };

    const replies = await processBotInput({
      telegramUserId: 999000111,
      username: username || '@demo_xaridor',
      firstName: firstName || 'Demo Xaridor',
      text,
      callbackData,
      appBaseUrl: getAppBaseUrl(req),
    });

    store.addLog({
      source: 'simulator',
      method: 'POST',
      endpoint: '/api/simulator/message',
      status: 'sandbox',
      summary: callbackData
        ? `Simulyator tugmasi bosildi: ${callbackData}`
        : `Simulyator xabari: ${text || ''}`,
      payload: { text, callbackData },
    });

    res.json({
      ok: true,
      replies,
      orders: store.getOrders(),
      metrics: store.getMetrics(),
      logs: store.getLogs(),
      config: store.getMaskedConfig(),
    });
  });

  app.post('/api/fragment/check-username', async (req, res) => {
    const { username } = req.body as { username?: string };
    if (!username || !username.trim()) {
      res.status(400).json({ error: 'Username kiriting.' });
      return;
    }
    const result = await searchStarsRecipient(username);
    res.json(result);
  });

  // --- Protected Admin Mutations ---
  app.put('/api/settings', requireAdmin, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const updated = store.updateConfig(body);
    if (updated.botMode === 'polling' && updated.hasTelegramBotToken) {
      startPolling(() => getAppBaseUrl());
    } else {
      stopPolling();
    }
    res.json({ ok: true, config: updated, pollingRunning: isPollingRunning() });
  });

  app.post('/api/bot/connect-webapp', requireAdmin, async (req, res) => {
    const { webAppUrl } = req.body as { webAppUrl?: string };
    const cfg = store.getConfig();
    const candidate = (webAppUrl?.trim() || cfg.webAppUrl || getAppBaseUrl(req)).replace(/\/$/, '');

    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      res.status(400).json({ error: "Noto'g'ri Web App URL manzili." });
      return;
    }

    if (parsed.protocol !== 'https:') {
      res.status(400).json({
        error: "Telegram Web App faqat HTTPS manzil bilan ishlaydi (https://...).",
      });
      return;
    }

    const cleanOrigin = `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`.replace(/\/$/, '');
    store.updateConfig({ webAppUrl: cleanOrigin });
    const nextCfg = store.getConfig();
    const targetUrl = resolveAdminWebAppUrl(cleanOrigin, nextCfg);

    let menuConnected = false;
    let messageSent = false;

    if (nextCfg.telegramBotToken && nextCfg.adminTelegramId) {
      const chatId = nextCfg.adminTelegramId.trim();
      const menuRes = await telegramApi.setChatMenuButton(nextCfg.telegramBotToken, {
        chat_id: chatId,
        menu_button: {
          type: 'web_app',
          text: 'Admin Panel',
          web_app: { url: targetUrl },
        },
      });
      menuConnected = Boolean(menuRes.ok);

      const adminReply = buildAdminHomeReply(cleanOrigin, true);
      const sendRes = await telegramApi.sendMessage(nextCfg.telegramBotToken, {
        chat_id: chatId,
        text: adminReply.text,
        parse_mode: 'HTML',
        reply_markup: adminReply.inlineKeyboard ? { inline_keyboard: adminReply.inlineKeyboard } : undefined,
      });
      messageSent = Boolean(sendRes.ok);

      if (!menuRes.ok && !sendRes.ok) {
        res.status(502).json({
          error:
            menuRes.description ||
            sendRes.description ||
            "Telegram botga Web App ulanmadi. Botga /start bosganingizni va Admin Telegram ID to'g'riligini tekshiring.",
        });
        return;
      }
    }

    res.json({
      ok: true,
      webAppUrl: cleanOrigin,
      targetUrl,
      menuConnected,
      messageSent,
      config: store.getMaskedConfig(),
      message:
        nextCfg.telegramBotToken && nextCfg.adminTelegramId
          ? `Web App bot admin paneliga ulandi (${targetUrl}). Telegramdagi bot chatidan ochishingiz mumkin.`
          : `Web App HTTPS manzili saqlandi (${targetUrl}). Bot Token va Admin Telegram ID kiritilgach Telegramga ulanadi.`,
    });
  });

  app.post('/api/bot/send-rich-test', requireAdmin, async (_req, res) => {
    const cfg = store.getConfig();
    if (!cfg.telegramBotToken || !cfg.adminTelegramId) {
      res.status(400).json({
        error: "Telegramga sinov xabar yuborish uchun Bot Token va Admin Telegram ID sozlangan bo'lishi kerak.",
      });
      return;
    }
    const showcase = buildRichShowcaseMessage(cfg, store.getPricingRates());
    const sent = await telegramApi.sendMessage(cfg.telegramBotToken, {
      chat_id: cfg.adminTelegramId.trim(),
      text: showcase.text,
      parse_mode: 'HTML',
      reply_markup: showcase.inlineKeyboard ? { inline_keyboard: showcase.inlineKeyboard } : undefined,
    });
    if (!sent.ok) {
      res.status(502).json({
        error: sent.description || 'Telegram API ga rich xabar yuborib bo‘lmadi.',
      });
      return;
    }
    res.json({
      ok: true,
      message: `Rich xabar va Custom Emoji namunasi Telegram admin chatingizga yuborildi.`,
      logs: store.getLogs(),
    });
  });

  app.post('/api/bot/test-connection', requireAdmin, async (req, res) => {
    const { token } = req.body as { token?: string };
    const effectiveToken = token?.trim() || store.getConfig().telegramBotToken;
    if (!effectiveToken) {
      res.status(400).json({ error: 'Telegram Bot Token kiritilmagan.' });
      return;
    }
    const me = await telegramApi.getMe(effectiveToken);
    if (!me.ok || !me.result) {
      res.status(400).json({ error: me.description || "Bot tokeni noto'g'ri yoki Telegram API javob bermadi." });
      return;
    }
    store.updateConfig({
      telegramBotToken: effectiveToken,
      telegramBotUsername: me.result.username,
    });
    res.json({ ok: true, bot: me.result, config: store.getMaskedConfig() });
  });

  app.post('/api/bot/set-webhook', requireAdmin, async (req, res) => {
    const cfg = store.getConfig();
    if (!cfg.telegramBotToken) {
      res.status(400).json({ error: 'Avval Telegram Bot Token saqlang.' });
      return;
    }
    const webhookUrl = `${getAppBaseUrl(req)}/api/webhooks/telegram`;
    const result = await telegramApi.setWebhook(cfg.telegramBotToken, webhookUrl, cfg.telegramWebhookSecret);
    if (!result.ok) {
      res.status(400).json({ error: result.description || "Webhook o'rnatishda xatolik." });
      return;
    }
    stopPolling();
    store.updateConfig({ botMode: 'webhook' });
    res.json({ ok: true, webhookUrl, config: store.getMaskedConfig() });
  });

  app.post('/api/bot/toggle-polling', requireAdmin, async (req, res) => {
    const { enabled } = req.body as { enabled: boolean };
    const cfg = store.getConfig();
    if (enabled) {
      if (!cfg.telegramBotToken) {
        res.status(400).json({ error: 'Polling uchun Telegram Bot Token kiriting.' });
        return;
      }
      await telegramApi.deleteWebhook(cfg.telegramBotToken);
      store.updateConfig({ botMode: 'polling' });
      startPolling(() => getAppBaseUrl());
    } else {
      stopPolling();
      store.updateConfig({ botMode: 'sandbox' });
    }
    res.json({ ok: true, pollingRunning: isPollingRunning(), config: store.getMaskedConfig() });
  });

  app.put('/api/pricing', requireAdmin, (req, res) => {
    const { rates, packages, premiumPlans } = req.body as {
      rates?: Record<string, number>;
      packages?: Array<{ id: string; stars: number; label: string; discountPercent: number; active: boolean; popular?: boolean }>;
      premiumPlans?: Array<{ id: string; months: PremiumMonths; label: string; wholesaleUsd: number; active: boolean }>;
    };
    if (rates) {
      store.updatePricingRates(rates);
    }
    if (Array.isArray(packages)) {
      store.setPackages(packages);
    }
    if (Array.isArray(premiumPlans)) {
      store.setPremiumPlans(premiumPlans);
    }
    const nextRates = store.getPricingRates();
    res.json({
      ok: true,
      rates: nextRates,
      packages: store.getPackages().map((pkg) => ({
        ...pkg,
        pricing: calculateStarsPrice(pkg.stars, nextRates, pkg.discountPercent),
      })),
      premiumPlans: store.getPremiumPlans().map((plan) => ({
        ...plan,
        pricing: calculatePremiumPrice(plan.months, plan.wholesaleUsd, nextRates),
      })),
    });
  });

  app.post('/api/promos', requireAdmin, (req, res) => {
    const { code, discountPercent, maxUses } = req.body as {
      code?: string;
      discountPercent?: number;
      maxUses?: number;
    };
    if (!code || !code.trim() || !discountPercent || discountPercent < 1 || discountPercent > 50) {
      res.status(400).json({ error: "Promokod va 1–50% chegirma kiriting." });
      return;
    }
    const updated = store.addPromoCode({
      code: code.trim().toUpperCase(),
      discountPercent: Number(discountPercent),
      maxUses: Number(maxUses) || 100,
      usedCount: 0,
      active: true,
    });
    res.json({ ok: true, promoCodes: updated });
  });

  app.post('/api/promos/:code/toggle', requireAdmin, (req, res) => {
    const updated = store.togglePromoCode(String(req.params.code));
    res.json({ ok: true, promoCodes: updated });
  });

  app.post('/api/orders/:id/action', requireAdmin, async (req, res) => {
    const orderId = String(req.params.id);
    const { action, reason } = req.body as {
      action?: 'approve' | 'reject' | 'deliver' | 'refund';
      reason?: string;
    };
    const order = store.getOrderById(orderId);
    if (!order) {
      res.status(404).json({ error: 'Buyurtma topilmadi.' });
      return;
    }

    if (action === 'approve' || action === 'deliver') {
      const result = await fulfillPaidOrder(orderId);
      res.json({
        ok: result.ok,
        message: result.message,
        orders: store.getOrders(),
        metrics: store.getMetrics(),
        logs: store.getLogs(),
      });
      return;
    }

    if (action === 'reject') {
      const result = await rejectOrderPayment(orderId, reason);
      res.json({
        ok: result.ok,
        message: result.message,
        orders: store.getOrders(),
        metrics: store.getMetrics(),
        logs: store.getLogs(),
      });
      return;
    }

    if (action === 'refund') {
      try {
        const refunded = transitionOrderStatus(order, 'refunded');
        store.updateOrder(refunded);
        res.json({
          ok: true,
          orders: store.getOrders(),
          metrics: store.getMetrics(),
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Qaytarib bo‘lmadi.' });
      }
      return;
    }

    res.status(400).json({ error: "Noto'g'ri amal." });
  });

  // --- Payment & Telegram Webhooks ---
  app.post('/api/webhooks/telegram', async (req, res) => {
    const cfg = store.getConfig();
    const headerSecret = req.headers['x-telegram-bot-api-secret-token'];
    if (
      typeof headerSecret !== 'string' ||
      headerSecret.length !== cfg.telegramWebhookSecret.length ||
      !crypto.timingSafeEqual(Buffer.from(headerSecret), Buffer.from(cfg.telegramWebhookSecret))
    ) {
      res.status(403).json({ error: 'Invalid Telegram secret token' });
      return;
    }
    await handleTelegramUpdate(req.body, getAppBaseUrl(req));
    res.json({ ok: true });
  });

  app.post('/api/webhooks/click', async (req, res) => {
    const cfg = store.getConfig();
    if (!cfg.clickEnabled || cfg.paymentMode !== 'auto') {
      res.json({ error: -8, error_note: 'Click payment is disabled in admin panel' });
      return;
    }
    const body = req.body as Record<string, string>;
    const orderId = body.merchant_trans_id;
    const order = orderId ? store.getOrderById(orderId) : undefined;

    if (cfg.clickSecretKey) {
      const valid = verifyClickSignature({
        clickTransId: String(body.click_trans_id || ''),
        serviceId: String(body.service_id || ''),
        secretKey: cfg.clickSecretKey,
        merchantTransId: String(body.merchant_trans_id || ''),
        merchantPrepareId: body.merchant_prepare_id ? String(body.merchant_prepare_id) : undefined,
        amount: String(body.amount || ''),
        action: String(body.action || ''),
        signTime: String(body.sign_time || ''),
        signString: String(body.sign_string || ''),
      });
      if (!valid) {
        res.json({ error: -1, error_note: 'SIGN CHECK FAILED!' });
        return;
      }
    }

    if (!order) {
      res.json({ error: -5, error_note: 'Order does not exist' });
      return;
    }

    const action = Number(body.action);
    if (action === 0) {
      res.json({
        click_trans_id: body.click_trans_id,
        merchant_trans_id: orderId,
        merchant_prepare_id: Date.now(),
        error: 0,
        error_note: 'Success',
      });
      return;
    }

    if (action === 1) {
      await fulfillPaidOrder(orderId);
      res.json({
        click_trans_id: body.click_trans_id,
        merchant_trans_id: orderId,
        merchant_confirm_id: Date.now(),
        error: 0,
        error_note: 'Success',
      });
      return;
    }

    res.json({ error: -3, error_note: 'Action not found' });
  });

  app.post('/api/webhooks/payme', async (req, res) => {
    const cfg = store.getConfig();
    if (!cfg.paymeEnabled || cfg.paymentMode !== 'auto') {
      res.json({ error: { code: -32400, message: 'Payme payment is disabled in admin panel' }, id: req.body?.id });
      return;
    }
    if (cfg.paymeSecretKey) {
      const expected = Buffer.from(`Paycom:${cfg.paymeSecretKey}`).toString('base64');
      const authHeader = req.headers.authorization || '';
      if (authHeader !== `Basic ${expected}`) {
        res.json({ error: { code: -32504, message: 'Unauthorized' }, id: req.body?.id });
        return;
      }
    }
    const { method, params, id } = req.body as {
      method?: string;
      params?: { account?: { order_id?: string }; amount?: number; id?: string };
      id?: number;
    };
    const orderId = params?.account?.order_id;
    const order = orderId ? store.getOrderById(orderId) : undefined;

    if (method === 'CheckPerformTransaction') {
      if (!order) {
        res.json({ error: { code: -31050, message: 'Order not found' }, id });
        return;
      }
      res.json({ result: { allow: true }, id });
      return;
    }

    if (method === 'PerformTransaction' && orderId) {
      await fulfillPaidOrder(orderId);
      res.json({
        result: { transaction: orderId, perform_time: Date.now(), state: 2 },
        id,
      });
      return;
    }

    res.json({ result: { ok: true }, id });
  });

  app.post('/api/webhooks/cryptobot', async (req, res) => {
    const cfg = store.getConfig();
    if (!cfg.cryptobotEnabled || cfg.paymentMode !== 'auto') {
      res.status(403).json({ error: 'CryptoBot payment is disabled in admin panel' });
      return;
    }
    const rawBody = (req as Request & { rawBody?: string }).rawBody || JSON.stringify(req.body);
    const sig = req.headers['crypto-pay-api-signature'] as string | undefined;

    if (cfg.cryptobotToken && !verifyCryptoBotSignature(rawBody, sig, cfg.cryptobotToken)) {
      res.status(401).json({ error: 'Invalid CryptoBot signature' });
      return;
    }

    const payload = req.body as { update_type?: string; payload?: { payload?: string } };
    if (payload.update_type === 'invoice_paid' && payload.payload?.payload) {
      await fulfillPaidOrder(payload.payload.payload);
    }
    res.json({ ok: true });
  });

  // --- Frontend Serving ---
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StarsFlow server running on http://localhost:${PORT}`);
    if (store.getConfig().telegramBotToken && store.getConfig().botMode === 'polling') {
      startPolling(() => getAppBaseUrl());
    }
  });
}

bootstrap();
