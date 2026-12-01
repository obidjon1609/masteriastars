import { fulfillPaidOrder, processBotInput } from './botEngine';
import { store } from './store';
import { telegramApi } from './telegramApi';

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number };
    from: { id: number; username?: string; first_name?: string };
    text?: string;
    caption?: string;
    photo?: Array<{ file_id: string }>;
    document?: { file_id: string; file_name?: string };
    successful_payment?: {
      currency: string;
      total_amount: number;
      invoice_payload: string;
      telegram_payment_charge_id: string;
    };
  };
  callback_query?: {
    id: string;
    from: { id: number; username?: string; first_name?: string };
    message?: { chat: { id: number }; message_id: number };
    data?: string;
  };
  pre_checkout_query?: {
    id: string;
    from: { id: number };
    currency: string;
    total_amount: number;
    invoice_payload: string;
  };
}

let pollingActive = false;
let pollingTimer: ReturnType<typeof setTimeout> | null = null;
let lastOffset = 0;

export async function handleTelegramUpdate(update: TelegramUpdate, appBaseUrl: string) {
  const cfg = store.getConfig();
  const token = cfg.telegramBotToken;
  if (!token) return;

  if (update.pre_checkout_query) {
    await telegramApi.answerPreCheckoutQuery(token, update.pre_checkout_query.id, true);
    return;
  }

  if (update.message?.successful_payment) {
    const orderId = update.message.successful_payment.invoice_payload;
    await fulfillPaidOrder(orderId);
    return;
  }

  if (update.callback_query) {
    const cb = update.callback_query;
    await telegramApi.answerCallbackQuery(token, cb.id);
    const chatId = cb.message?.chat.id ?? cb.from.id;
    const replies = await processBotInput({
      telegramUserId: cb.from.id,
      username: cb.from.username,
      firstName: cb.from.first_name,
      callbackData: cb.data,
      callbackQueryId: cb.id,
      chatId,
      appBaseUrl,
    });
    for (const r of replies) {
      if (r.replaceLastWidget && cb.message?.message_id) {
        const edited = await telegramApi.editMessageText(token, {
          chat_id: chatId,
          message_id: cb.message.message_id,
          text: r.text,
          parse_mode: 'HTML',
          reply_markup: r.inlineKeyboard ? { inline_keyboard: r.inlineKeyboard } : undefined,
        });
        if (edited.ok) continue;
      }
      await telegramApi.sendMessage(token, {
        chat_id: chatId,
        text: r.text,
        parse_mode: 'HTML',
        reply_markup: r.inlineKeyboard ? { inline_keyboard: r.inlineKeyboard } : undefined,
      });
    }
    return;
  }

  if (update.message) {
    const msg = update.message;
    const receiptMarker = msg.photo?.length
      ? `[Rasm chek: ${msg.photo[msg.photo.length - 1].file_id}] ${msg.caption || ''}`.trim()
      : msg.document
        ? `[Fayl chek: ${msg.document.file_name || msg.document.file_id}] ${msg.caption || ''}`.trim()
        : undefined;
    const incomingText = msg.text || receiptMarker;
    if (!incomingText) return;

    const replies = await processBotInput({
      telegramUserId: msg.from.id,
      username: msg.from.username,
      firstName: msg.from.first_name,
      text: incomingText,
      chatId: msg.chat.id,
      appBaseUrl,
    });
    for (const r of replies) {
      await telegramApi.sendMessage(token, {
        chat_id: msg.chat.id,
        text: r.text,
        parse_mode: 'HTML',
        reply_markup: r.inlineKeyboard ? { inline_keyboard: r.inlineKeyboard } : undefined,
      });
    }
  }
}

async function pollTick(resolveBaseUrl: string | (() => string)) {
  if (!pollingActive) return;
  const cfg = store.getConfig();
  if (!cfg.telegramBotToken || cfg.botMode !== 'polling') {
    pollingActive = false;
    return;
  }

  try {
    const res = await telegramApi.getUpdates(cfg.telegramBotToken, lastOffset, 10);
    if (res.ok && Array.isArray(res.result)) {
      const appBaseUrl = typeof resolveBaseUrl === 'function' ? resolveBaseUrl() : resolveBaseUrl;
      for (const raw of res.result) {
        const upd = raw as unknown as TelegramUpdate;
        if (typeof upd.update_id === 'number') {
          lastOffset = upd.update_id + 1;
        }
        await handleTelegramUpdate(upd, appBaseUrl);
      }
    }
  } catch {
    // Keep polling loop alive across transient network errors
  }

  if (pollingActive) {
    pollingTimer = setTimeout(() => {
      void pollTick(resolveBaseUrl);
    }, 1500);
  }
}

export function startPolling(resolveBaseUrl: string | (() => string)) {
  if (pollingActive) return;
  const cfg = store.getConfig();
  if (!cfg.telegramBotToken) return;
  pollingActive = true;
  void pollTick(resolveBaseUrl);
}

export function stopPolling() {
  pollingActive = false;
  if (pollingTimer) {
    clearTimeout(pollingTimer);
    pollingTimer = null;
  }
}

export function isPollingRunning(): boolean {
  return pollingActive;
}
