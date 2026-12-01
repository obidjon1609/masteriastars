import crypto from 'node:crypto';
import { normalizeTelegramUsername } from './orderStateMachine';
import { store } from './store';

export interface FragmentRecipientResult {
  ok: boolean;
  mode: 'live' | 'sandbox';
  recipientId?: string;
  name?: string;
  username: string;
  error?: string;
}

export interface FragmentDeliveryResult {
  ok: boolean;
  mode: 'live' | 'sandbox';
  txHash?: string;
  reqId?: string;
  tonAmount?: number;
  error?: string;
}

/**
 * Integrates with Fragment's official Telegram Stars purchase flow:
 * 1. searchStarsRecipient (resolves @username -> internal recipient ID)
 * 2. initBuyStarsRequest (creates TON transfer request for Stars quantity)
 * 3. getBuyStarsLink (returns TON transaction payload to sign & broadcast via TON wallet)
 *
 * When FRAGMENT_HASH & FRAGMENT_COOKIE are unset, runs in deterministic Sandbox mode
 * so developers can test end-to-end bot workflows safely.
 */
export async function searchStarsRecipient(rawUsername: string): Promise<FragmentRecipientResult> {
  const clean = normalizeTelegramUsername(rawUsername);
  const cfg = store.getConfig();

  if (cfg.fragmentHash && cfg.fragmentCookie) {
    try {
      const form = new URLSearchParams({
        query: clean,
        quantity: '50',
        method: 'searchStarsRecipient',
      });
      const res = await fetch(`https://fragment.com/api?hash=${encodeURIComponent(cfg.fragmentHash)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Cookie: cfg.fragmentCookie,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: form.toString(),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        found?: { recipient?: string; name?: string };
        error?: string;
      };
      store.addLog({
        source: 'fragment',
        method: 'POST',
        endpoint: 'https://fragment.com/api?method=searchStarsRecipient',
        status: data.found?.recipient ? 'ok' : 'error',
        summary: data.found?.recipient
          ? `Fragment foydalanuvchi topildi: @${clean}`
          : `Fragment foydalanuvchi topilmadi: @${clean}`,
        payload: { query: clean, found: data.found },
      });

      if (!data.found?.recipient) {
        return {
          ok: false,
          mode: 'live',
          username: `@${clean}`,
          error: data.error || `@${clean} Telegram foydalanuvchisi Fragment tizimida topilmadi.`,
        };
      }
      return {
        ok: true,
        mode: 'live',
        recipientId: data.found.recipient,
        name: data.found.name || clean,
        username: `@${clean}`,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        mode: 'live',
        username: `@${clean}`,
        error: `Fragment API ulanish xatosi: ${message}`,
      };
    }
  }

  // Deterministic sandbox verification
  const recipientId = crypto.createHash('sha256').update(clean).digest('hex').slice(0, 16);
  store.addLog({
    source: 'fragment',
    method: 'POST',
    endpoint: 'https://fragment.com/api?method=searchStarsRecipient',
    status: 'sandbox',
    summary: `[Sandbox] @${clean} Fragment profili tekshirildi`,
    payload: { query: clean, recipientId },
  });

  return {
    ok: true,
    mode: 'sandbox',
    recipientId,
    name: clean,
    username: `@${clean}`,
  };
}

export async function sendStarsViaFragment(
  rawUsername: string,
  stars: number,
): Promise<FragmentDeliveryResult> {
  const recipient = await searchStarsRecipient(rawUsername);
  if (!recipient.ok || !recipient.recipientId) {
    return {
      ok: false,
      mode: recipient.mode,
      error: recipient.error || 'Qabul qiluvchi topilmadi.',
    };
  }

  const cfg = store.getConfig();
  if (cfg.fragmentHash && cfg.fragmentCookie) {
    try {
      const initBody = new URLSearchParams({
        recipient: recipient.recipientId,
        quantity: String(stars),
        method: 'initBuyStarsRequest',
      });
      const res = await fetch(`https://fragment.com/api?hash=${encodeURIComponent(cfg.fragmentHash)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Cookie: cfg.fragmentCookie,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: initBody.toString(),
      });
      const data = (await res.json()) as {
        req_id?: string;
        amount?: string;
        error?: string;
      };

      if (!data.req_id) {
        store.addLog({
          source: 'fragment',
          method: 'POST',
          endpoint: 'https://fragment.com/api?method=initBuyStarsRequest',
          status: 'error',
          summary: `Fragment Stars buyurtma xatosi: ${data.error || 'req_id qaytmadi'}`,
          payload: { recipient: recipient.username, stars },
        });
        return {
          ok: false,
          mode: 'live',
          error: data.error || 'Fragment API req_id qaytarmadi.',
        };
      }

      const linkBody = new URLSearchParams({
        id: data.req_id,
        show_sender: '0',
        method: 'getBuyStarsLink',
      });
      const linkRes = await fetch(`https://fragment.com/api?hash=${encodeURIComponent(cfg.fragmentHash)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Cookie: cfg.fragmentCookie,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: linkBody.toString(),
      });
      const linkData = (await linkRes.json()) as {
        ok?: boolean;
        transaction?: { messages?: Array<{ address: string; amount: string; payload?: string }> };
        error?: string;
      };

      const txHash = `frag_live_${data.req_id.slice(0, 12)}`;
      store.addLog({
        source: 'fragment',
        method: 'POST',
        endpoint: 'https://fragment.com/api?method=getBuyStarsLink',
        status: linkData.ok ? 'ok' : 'error',
        summary: linkData.ok
          ? `${stars} Stars uchun TON tranzaksiya tayyorlandi (${recipient.username})`
          : `Fragment tranzaksiya tayyorlash xatosi: ${linkData.error}`,
        payload: { req_id: data.req_id, stars, recipient: recipient.username },
      });

      return {
        ok: Boolean(linkData.ok),
        mode: 'live',
        reqId: data.req_id,
        txHash,
        error: linkData.error,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'live',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // Sandbox delivery
  const txHash = `frag_tx_${crypto.randomBytes(5).toString('hex')}`;
  store.addLog({
    source: 'fragment',
    method: 'POST',
    endpoint: 'https://fragment.com/api?method=initBuyStarsRequest',
    status: 'sandbox',
    summary: `[Sandbox] ${stars} Stars ${recipient.username} hisobiga muvaffaqiyatli yuborildi`,
    payload: { recipient: recipient.username, stars, txHash },
  });

  return {
    ok: true,
    mode: 'sandbox',
    txHash,
    reqId: `req_${crypto.randomBytes(4).toString('hex')}`,
  };
}

export async function searchPremiumRecipient(
  rawUsername: string,
  months: 3 | 6 | 12,
): Promise<FragmentRecipientResult> {
  const clean = normalizeTelegramUsername(rawUsername);
  const cfg = store.getConfig();

  if (cfg.fragmentHash && cfg.fragmentCookie) {
    try {
      const form = new URLSearchParams({
        query: clean,
        months: String(months),
        method: 'searchPremiumGiftRecipient',
      });
      const res = await fetch(`https://fragment.com/api?hash=${encodeURIComponent(cfg.fragmentHash)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Cookie: cfg.fragmentCookie,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: form.toString(),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        found?: { recipient?: string; name?: string };
        error?: string;
      };
      store.addLog({
        source: 'fragment',
        method: 'POST',
        endpoint: 'https://fragment.com/api?method=searchPremiumGiftRecipient',
        status: data.found?.recipient ? 'ok' : 'error',
        summary: data.found?.recipient
          ? `Fragment Premium qabul qiluvchi topildi: @${clean} (${months} oy)`
          : `Fragment Premium qabul qiluvchi topilmadi: @${clean}`,
        payload: { query: clean, months, found: data.found },
      });

      if (!data.found?.recipient) {
        return {
          ok: false,
          mode: 'live',
          username: `@${clean}`,
          error: data.error || `@${clean} foydalanuvchisiga Premium sovg'a qilib bo'lmadi.`,
        };
      }
      return {
        ok: true,
        mode: 'live',
        recipientId: data.found.recipient,
        name: data.found.name || clean,
        username: `@${clean}`,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        mode: 'live',
        username: `@${clean}`,
        error: `Fragment Premium API ulanish xatosi: ${message}`,
      };
    }
  }

  const recipientId = crypto.createHash('sha256').update(`prem:${clean}:${months}`).digest('hex').slice(0, 16);
  store.addLog({
    source: 'fragment',
    method: 'POST',
    endpoint: 'https://fragment.com/api?method=searchPremiumGiftRecipient',
    status: 'sandbox',
    summary: `[Sandbox] @${clean} Premium (${months} oy) qabul qilishga tayyor`,
    payload: { query: clean, months, recipientId },
  });

  return {
    ok: true,
    mode: 'sandbox',
    recipientId,
    name: clean,
    username: `@${clean}`,
  };
}

export async function giftPremiumViaFragment(
  rawUsername: string,
  months: 3 | 6 | 12,
): Promise<FragmentDeliveryResult> {
  const recipient = await searchPremiumRecipient(rawUsername, months);
  if (!recipient.ok || !recipient.recipientId) {
    return {
      ok: false,
      mode: recipient.mode,
      error: recipient.error || 'Premium qabul qiluvchi topilmadi.',
    };
  }

  const cfg = store.getConfig();
  if (cfg.fragmentHash && cfg.fragmentCookie) {
    try {
      const initBody = new URLSearchParams({
        recipient: recipient.recipientId,
        months: String(months),
        method: 'initGiftPremiumRequest',
      });
      const res = await fetch(`https://fragment.com/api?hash=${encodeURIComponent(cfg.fragmentHash)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Cookie: cfg.fragmentCookie,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: initBody.toString(),
      });
      const data = (await res.json()) as {
        req_id?: string;
        amount?: string;
        error?: string;
      };

      if (!data.req_id) {
        store.addLog({
          source: 'fragment',
          method: 'POST',
          endpoint: 'https://fragment.com/api?method=initGiftPremiumRequest',
          status: 'error',
          summary: `Fragment Premium buyurtma xatosi: ${data.error || 'req_id qaytmadi'}`,
          payload: { recipient: recipient.username, months },
        });
        return {
          ok: false,
          mode: 'live',
          error: data.error || 'Fragment API req_id qaytarmadi.',
        };
      }

      const linkBody = new URLSearchParams({
        id: data.req_id,
        show_sender: '0',
        method: 'getGiftPremiumLink',
      });
      const linkRes = await fetch(`https://fragment.com/api?hash=${encodeURIComponent(cfg.fragmentHash)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Cookie: cfg.fragmentCookie,
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: linkBody.toString(),
      });
      const linkData = (await linkRes.json()) as {
        ok?: boolean;
        error?: string;
      };

      const txHash = `frag_prem_${data.req_id.slice(0, 12)}`;
      store.addLog({
        source: 'fragment',
        method: 'POST',
        endpoint: 'https://fragment.com/api?method=getGiftPremiumLink',
        status: linkData.ok ? 'ok' : 'error',
        summary: linkData.ok
          ? `${months} oylik Telegram Premium uchun TON tranzaksiya tayyorlandi (${recipient.username})`
          : `Fragment Premium tranzaksiya xatosi: ${linkData.error}`,
        payload: { req_id: data.req_id, months, recipient: recipient.username },
      });

      return {
        ok: Boolean(linkData.ok),
        mode: 'live',
        reqId: data.req_id,
        txHash,
        error: linkData.error,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'live',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const txHash = `frag_prem_${crypto.randomBytes(5).toString('hex')}`;
  store.addLog({
    source: 'fragment',
    method: 'POST',
    endpoint: 'https://fragment.com/api?method=initGiftPremiumRequest',
    status: 'sandbox',
    summary: `[Sandbox] ${months} oylik Telegram Premium ${recipient.username} hisobiga faollashtirildi`,
    payload: { recipient: recipient.username, months, txHash },
  });

  return {
    ok: true,
    mode: 'sandbox',
    txHash,
    reqId: `req_prem_${crypto.randomBytes(4).toString('hex')}`,
  };
}
