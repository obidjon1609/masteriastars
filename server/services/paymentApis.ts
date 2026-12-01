import { store } from './store';

export interface CheckoutLinkResult {
  provider: 'click' | 'payme' | 'cryptobot' | 'card';
  checkoutUrl: string;
  mode: 'live' | 'sandbox';
  invoiceId?: string;
}

export async function createPaymentCheckout(params: {
  orderId: string;
  provider: 'click' | 'payme' | 'cryptobot' | 'card';
  amountUzs: number;
  amountUsd: number;
  stars: number;
  recipientUsername: string;
  appBaseUrl: string;
}): Promise<CheckoutLinkResult> {
  const cfg = store.getConfig();

  if (params.provider === 'click') {
    const hasLive = Boolean(cfg.clickServiceId && cfg.clickMerchantId);
    const serviceId = cfg.clickServiceId || 'DEMO_SERVICE';
    const merchantId = cfg.clickMerchantId || 'DEMO_MERCHANT';
    const returnUrl = encodeURIComponent(`${params.appBaseUrl}/?order=${params.orderId}`);
    const checkoutUrl = `https://my.click.uz/services/pay?service_id=${encodeURIComponent(
      serviceId,
    )}&merchant_id=${encodeURIComponent(merchantId)}&amount=${params.amountUzs}&transaction_param=${encodeURIComponent(
      params.orderId,
    )}&return_url=${returnUrl}`;

    store.addLog({
      source: 'click',
      method: 'GET',
      endpoint: 'https://my.click.uz/services/pay',
      status: hasLive ? 'ok' : 'sandbox',
      summary: `Click.uz to'lov havolasi yaratildi (${params.orderId} · ${params.amountUzs} so'm)`,
      payload: { orderId: params.orderId, amountUzs: params.amountUzs },
    });

    return {
      provider: 'click',
      checkoutUrl,
      mode: hasLive ? 'live' : 'sandbox',
    };
  }

  if (params.provider === 'payme') {
    const hasLive = Boolean(cfg.paymeMerchantId);
    const merchantId = cfg.paymeMerchantId || '6500demo000payme000merchant';
    const amountTiyin = Math.round(params.amountUzs * 100);
    const encoded = Buffer.from(`m=${merchantId};ac.order_id=${params.orderId};a=${amountTiyin}`).toString(
      'base64',
    );
    const checkoutUrl = `https://checkout.paycom.uz/${encoded}`;

    store.addLog({
      source: 'payme',
      method: 'GET',
      endpoint: 'https://checkout.paycom.uz/',
      status: hasLive ? 'ok' : 'sandbox',
      summary: `Payme.uz to'lov havolasi yaratildi (${params.orderId} · ${params.amountUzs} so'm)`,
      payload: { orderId: params.orderId, amountTiyin },
    });

    return {
      provider: 'payme',
      checkoutUrl,
      mode: hasLive ? 'live' : 'sandbox',
    };
  }

  if (params.provider === 'cryptobot') {
    if (cfg.cryptobotToken) {
      try {
        const res = await fetch('https://pay.crypt.bot/api/createInvoice', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Crypto-Pay-API-Token': cfg.cryptobotToken,
          },
          body: JSON.stringify({
            currency_type: 'fiat',
            fiat: 'USD',
            amount: params.amountUsd.toFixed(2),
            accepted_assets: 'USDT,TON,BTC,ETH',
            description: `${params.stars} Telegram Stars (${params.recipientUsername})`,
            payload: params.orderId,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          result?: { invoice_id: number; bot_invoice_url: string };
          error?: { name: string };
        };

        if (data.ok && data.result) {
          store.addLog({
            source: 'cryptobot',
            method: 'POST',
            endpoint: 'https://pay.crypt.bot/api/createInvoice',
            status: 'ok',
            summary: `CryptoBot invoice yaratildi (#${data.result.invoice_id})`,
            payload: { orderId: params.orderId, amountUsd: params.amountUsd },
          });
          return {
            provider: 'cryptobot',
            checkoutUrl: data.result.bot_invoice_url,
            mode: 'live',
            invoiceId: String(data.result.invoice_id),
          };
        }
      } catch {
        // fallback logged below
      }
    }

    const demoUrl = `https://t.me/CryptoBot?start=IV_${params.orderId}`;
    store.addLog({
      source: 'cryptobot',
      method: 'POST',
      endpoint: 'https://pay.crypt.bot/api/createInvoice',
      status: 'sandbox',
      summary: `[Sandbox] CryptoBot invoice yaratildi ($${params.amountUsd.toFixed(2)} USDT/TON)`,
      payload: { orderId: params.orderId, amountUsd: params.amountUsd },
    });
    return {
      provider: 'cryptobot',
      checkoutUrl: demoUrl,
      mode: 'sandbox',
    };
  }

  return {
    provider: 'card',
    checkoutUrl: `${params.appBaseUrl}/?pay=${params.orderId}`,
    mode: 'sandbox',
  };
}
