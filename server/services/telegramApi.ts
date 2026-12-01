import { stripTelegramCustomEmojis } from '../../src/lib/telegramRichText';
import { store } from './store';

export interface InlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
  copy_text?: { text: string };
  icon_custom_emoji_id?: string;
  style?: 'primary' | 'success' | 'danger';
}

export interface TelegramSendMessageParams {
  chat_id: number | string;
  text: string;
  parse_mode?: 'HTML' | 'MarkdownV2';
  link_preview_options?: {
    is_disabled?: boolean;
    url?: string;
    show_above_text?: boolean;
  };
  reply_markup?: {
    inline_keyboard: InlineKeyboardButton[][];
  };
}

export interface TelegramSendInvoiceParams {
  chat_id: number | string;
  title: string;
  description: string;
  payload: string;
  currency: 'XTR' | string;
  prices: Array<{ label: string; amount: number }>;
  provider_token?: string;
}

async function callTelegramMethod<T = unknown>(
  token: string,
  method: string,
  body?: Record<string, unknown>,
): Promise<{ ok: boolean; result?: T; description?: string }> {
  const endpoint = `https://api.telegram.org/bot${token}/${method}`;
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
    store.addLog({
      source: 'telegram',
      method: 'POST',
      endpoint: `https://api.telegram.org/bot***/${method}`,
      status: data.ok ? 'ok' : 'error',
      summary: data.ok
        ? `Telegram ${method} muvaffaqiyatli bajarildi`
        : `Telegram ${method} xatosi: ${data.description || 'Nomaʼlum xato'}`,
      payload: body,
    });
    return data;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    store.addLog({
      source: 'telegram',
      method: 'POST',
      endpoint: `https://api.telegram.org/bot***/${method}`,
      status: 'error',
      summary: `Telegram tarmoq xatosi (${method}): ${message}`,
    });
    return { ok: false, description: message };
  }
}

function sanitizeFallbackMessagePayload<
  T extends {
    text: string;
    reply_markup?: { inline_keyboard: InlineKeyboardButton[][] };
  },
>(params: T, stripWebApp = false): T {
  return {
    ...params,
    text: stripTelegramCustomEmojis(params.text),
    reply_markup: params.reply_markup
      ? {
          inline_keyboard: params.reply_markup.inline_keyboard
            .map((row) =>
              row
                .filter((btn) =>
                  Boolean(btn.callback_data || btn.url || (!stripWebApp && btn.web_app)),
                )
                .map(({ icon_custom_emoji_id: _icon, style: _style, copy_text: _copy, ...rest }) => {
                  if (stripWebApp) {
                    const { web_app: _webApp, ...withoutWebApp } = rest;
                    return withoutWebApp;
                  }
                  return rest;
                }),
            )
            .filter((row) => row.length > 0),
        }
      : undefined,
  };
}

const FALLBACK_ERROR_REGEX =
  /document_invalid|custom_emoji|emoji|button|copy_text|style|icon|can't parse entities|webpage_url_invalid|web_app/i;

export const telegramApi = {
  getMe(token: string) {
    return callTelegramMethod<{ id: number; is_bot: boolean; first_name: string; username: string }>(
      token,
      'getMe',
    );
  },
  async sendMessage(token: string, params: TelegramSendMessageParams) {
    const res = await callTelegramMethod(
      token,
      'sendMessage',
      params as unknown as Record<string, unknown>,
    );
    if (!res.ok && res.description && FALLBACK_ERROR_REGEX.test(res.description)) {
      const stripWebApp = /webpage_url_invalid|web_app/i.test(res.description);
      const retry = await callTelegramMethod(
        token,
        'sendMessage',
        sanitizeFallbackMessagePayload(params, stripWebApp) as unknown as Record<string, unknown>,
      );
      if (!retry.ok && !stripWebApp && retry.description && /webpage_url_invalid|web_app/i.test(retry.description)) {
        return callTelegramMethod(
          token,
          'sendMessage',
          sanitizeFallbackMessagePayload(params, true) as unknown as Record<string, unknown>,
        );
      }
      return retry;
    }
    return res;
  },
  async editMessageText(
    token: string,
    params: {
      chat_id: number | string;
      message_id: number;
      text: string;
      parse_mode?: 'HTML';
      reply_markup?: { inline_keyboard: InlineKeyboardButton[][] };
    },
  ) {
    const res = await callTelegramMethod(
      token,
      'editMessageText',
      params as unknown as Record<string, unknown>,
    );
    if (!res.ok && res.description && FALLBACK_ERROR_REGEX.test(res.description)) {
      const stripWebApp = /webpage_url_invalid|web_app/i.test(res.description);
      return callTelegramMethod(
        token,
        'editMessageText',
        sanitizeFallbackMessagePayload(params, stripWebApp) as unknown as Record<string, unknown>,
      );
    }
    return res;
  },
  answerCallbackQuery(token: string, callback_query_id: string, text?: string) {
    return callTelegramMethod(token, 'answerCallbackQuery', {
      callback_query_id,
      text,
    });
  },
  sendInvoice(token: string, params: TelegramSendInvoiceParams) {
    return callTelegramMethod(token, 'sendInvoice', {
      ...params,
      provider_token: params.currency === 'XTR' ? '' : (params.provider_token ?? ''),
    });
  },
  answerPreCheckoutQuery(token: string, pre_checkout_query_id: string, ok: boolean, error_message?: string) {
    return callTelegramMethod(token, 'answerPreCheckoutQuery', {
      pre_checkout_query_id,
      ok,
      error_message,
    });
  },
  getStarTransactions(token: string, offset = 0, limit = 20) {
    return callTelegramMethod(token, 'getStarTransactions', { offset, limit });
  },
  refundStarPayment(token: string, user_id: number, telegram_payment_charge_id: string) {
    return callTelegramMethod(token, 'refundStarPayment', {
      user_id,
      telegram_payment_charge_id,
    });
  },
  setWebhook(token: string, url: string, secret_token: string) {
    return callTelegramMethod(token, 'setWebhook', {
      url,
      secret_token,
      allowed_updates: ['message', 'callback_query', 'pre_checkout_query'],
    });
  },
  deleteWebhook(token: string) {
    return callTelegramMethod(token, 'deleteWebhook', { drop_pending_updates: false });
  },
  setChatMenuButton(
    token: string,
    params: {
      chat_id?: number | string;
      menu_button:
        | { type: 'web_app'; text: string; web_app: { url: string } }
        | { type: 'default' };
    },
  ) {
    return callTelegramMethod(token, 'setChatMenuButton', params as unknown as Record<string, unknown>);
  },
  getUpdates(token: string, offset: number, timeout = 15) {
    return callTelegramMethod<Array<Record<string, unknown>>>(token, 'getUpdates', {
      offset,
      timeout,
      allowed_updates: ['message', 'callback_query', 'pre_checkout_query'],
    });
  },
};
