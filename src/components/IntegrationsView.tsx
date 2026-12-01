import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Download, Play, Square, Globe, ShieldCheck, AppWindow } from 'lucide-react';
import type { MaskedConfig } from '../types/dashboard';

interface IntegrationsViewProps {
  config: MaskedConfig;
  pollingRunning: boolean;
  webhookUrls: {
    telegram: string;
    click: string;
    payme: string;
    cryptobot: string;
  };
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onSaveSettings: (patch: Record<string, string | boolean>) => Promise<void>;
  onTestBotToken: (token: string) => Promise<{ ok: boolean; message: string }>;
  onTogglePolling: (enabled: boolean) => Promise<void>;
  onSetWebhook: () => Promise<string>;
  onConnectWebApp: (webAppUrl: string) => Promise<{ ok: boolean; message: string }>;
  onCheckFragmentUsername: (username: string) => Promise<{ ok: boolean; message: string }>;
  onFetchExportCode: () => Promise<{ filename: string; code: string }>;
}

export function IntegrationsView({
  config,
  pollingRunning,
  webhookUrls,
  isAuthenticated,
  onRequireAuth,
  onSaveSettings,
  onTestBotToken,
  onTogglePolling,
  onSetWebhook,
  onConnectWebApp,
  onCheckFragmentUsername,
  onFetchExportCode,
}: IntegrationsViewProps) {
  const [botToken, setBotToken] = useState('');
  const [botUsername, setBotUsername] = useState(config.telegramBotUsername);
  const [adminTelegramId, setAdminTelegramId] = useState(config.adminTelegramId);
  const [webAppUrl, setWebAppUrl] = useState(
    config.webAppUrl || (typeof window !== 'undefined' ? window.location.origin : ''),
  );

  const [manualCardNumber, setManualCardNumber] = useState(config.manualCardNumber);
  const [manualCardHolder, setManualCardHolder] = useState(config.manualCardHolder);
  const [manualPaymentNote, setManualPaymentNote] = useState(config.manualPaymentNote);

  const [fragmentHash, setFragmentHash] = useState('');
  const [fragmentCookie, setFragmentCookie] = useState('');
  const [tonWallet, setTonWallet] = useState(config.tonWalletAddress);
  const [supportUsername, setSupportUsername] = useState(config.supportUsername);

  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [connectingWebApp, setConnectingWebApp] = useState(false);

  const [lookupHandle, setLookupHandle] = useState('@durov');
  const [lookupResult, setLookupResult] = useState<string>('');
  const [exportedCode, setExportedCode] = useState<string>('');

  useEffect(() => {
    setBotUsername(config.telegramBotUsername);
    setAdminTelegramId(config.adminTelegramId);
    if (config.webAppUrl) {
      setWebAppUrl(config.webAppUrl);
    }
    setManualCardNumber(config.manualCardNumber);
    setManualCardHolder(config.manualCardHolder);
    setManualPaymentNote(config.manualPaymentNote);
    setTonWallet(config.tonWalletAddress);
    setSupportUsername(config.supportUsername);
  }, [config]);

  const handleCopy = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedUrl(label);
    setTimeout(() => setCopiedUrl(null), 1800);
  };

  const handleSaveAll = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setStatusMessage(null);
    await onSaveSettings({
      telegramBotToken: botToken,
      telegramBotUsername: botUsername,
      adminTelegramId,
      webAppUrl,
      paymentMode: 'manual',
      manualCardNumber,
      manualCardHolder,
      manualPaymentNote,
      fragmentHash,
      fragmentCookie,
      tonWalletAddress: tonWallet,
      supportUsername,
    });
    setBotToken('');
    setFragmentHash('');
    setFragmentCookie('');
    setStatusMessage({
      type: 'ok',
      text: "Sozlamalar saqlandi (Qo'lda to'lov tasdiqlash rejimi faol).",
    });
  };

  const handleTestBot = async () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setStatusMessage(null);
    const res = await onTestBotToken(botToken);
    setStatusMessage({ type: res.ok ? 'ok' : 'err', text: res.message });
  };

  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    const res = await onCheckFragmentUsername(lookupHandle);
    setLookupResult(res.message);
  };

  const handleShowCode = async () => {
    const res = await onFetchExportCode();
    setExportedCode(res.code);
  };

  const handleDownloadCode = async () => {
    const res = await onFetchExportCode();
    const blob = new Blob([res.code], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {statusMessage && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm font-medium ${
            statusMessage.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      <form onSubmit={handleSaveAll} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Telegram Bot & Fragment API */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">1. Telegram Bot API (@BotFather)</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Joriy holat: {config.hasTelegramBotToken ? config.telegramBotTokenMasked : 'Token kiritilmagan'}
                </p>
              </div>
              <ShieldCheck className="w-5 h-5 text-sky-600 shrink-0" />
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="tg-bot-token" className="block text-xs font-medium text-slate-700 mb-1">
                  Bot Token
                </label>
                <input
                  id="tg-bot-token"
                  type="password"
                  value={botToken}
                  onChange={(e) => setBotToken(e.target.value)}
                  placeholder={config.hasTelegramBotToken ? 'Saqlangan tokenni yangilash...' : '123456789:AAH...'}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tg-bot-username" className="block text-xs font-medium text-slate-700 mb-1">
                    Bot Username (@ siz)
                  </label>
                  <input
                    id="tg-bot-username"
                    type="text"
                    value={botUsername}
                    onChange={(e) => setBotUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
                <div>
                  <label htmlFor="tg-support-username" className="block text-xs font-medium text-slate-700 mb-1">
                    Qo'llab-quvvatlash @username
                  </label>
                  <input
                    id="tg-support-username"
                    type="text"
                    value={supportUsername}
                    onChange={(e) => setSupportUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="tg-admin-id" className="block text-xs font-medium text-slate-700 mb-1">
                  Admin Telegram ID (chek xabarnomalari va tasdiqlash uchun)
                </label>
                <input
                  id="tg-admin-id"
                  type="text"
                  value={adminTelegramId}
                  onChange={(e) => setAdminTelegramId(e.target.value)}
                  placeholder="Masalan: 591023441 (@userinfobot dan olinadi)"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label htmlFor="tg-webapp-url" className="block text-xs font-medium text-slate-700 mb-1">
                  Admin Web App (Telegram Mini App) HTTPS manzili
                </label>
                <input
                  id="tg-webapp-url"
                  type="url"
                  value={webAppUrl}
                  onChange={(e) => setWebAppUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={handleTestBot}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                getMe() bilan tekshirish
              </button>
              <button
                type="button"
                onClick={() => (isAuthenticated ? onTogglePolling(!pollingRunning) : onRequireAuth())}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  pollingRunning
                    ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                }`}
              >
                {pollingRunning ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {pollingRunning ? "Pollingni to'xtatish" : 'Pollingni yoqish'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!isAuthenticated) return onRequireAuth();
                  const msg = await onSetWebhook();
                  setStatusMessage({ type: 'ok', text: msg });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5" />
                Webhook o'rnatish
              </button>
              <button
                type="button"
                disabled={connectingWebApp}
                onClick={async () => {
                  if (!isAuthenticated) return onRequireAuth();
                  setConnectingWebApp(true);
                  setStatusMessage(null);
                  try {
                    const res = await onConnectWebApp(webAppUrl);
                    setStatusMessage({ type: res.ok ? 'ok' : 'err', text: res.message });
                  } finally {
                    setConnectingWebApp(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <AppWindow className="w-3.5 h-3.5" />
                {connectingWebApp ? 'Ulanmoqda...' : 'Telegram Admin Panelga Web App ulash'}
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">2. Fragment.com & TON Stars API</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                To'lov tasdiqlangach Stars ni yuborish uchun Fragment API parametrlari ({config.hasFragmentCredentials ? 'Ulangan' : 'Sandbox'}).
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="frag-hash" className="block text-xs font-medium text-slate-700 mb-1">
                  Fragment API Hash
                </label>
                <input
                  id="frag-hash"
                  type="password"
                  value={fragmentHash}
                  onChange={(e) => setFragmentHash(e.target.value)}
                  placeholder={config.fragmentHashMasked || 'fragment.com/api?hash=...'}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label htmlFor="frag-cookie" className="block text-xs font-medium text-slate-700 mb-1">
                  Fragment Session Cookie
                </label>
                <input
                  id="frag-cookie"
                  type="password"
                  value={fragmentCookie}
                  onChange={(e) => setFragmentCookie(e.target.value)}
                  placeholder="stel_ssid=...; stel_token=..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label htmlFor="ton-wallet" className="block text-xs font-medium text-slate-700 mb-1">
                  TON Hamyon manzili (v4r2 / W5)
                </label>
                <input
                  id="ton-wallet"
                  type="text"
                  value={tonWallet}
                  onChange={(e) => setTonWallet(e.target.value)}
                  placeholder="UQ..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Manual Payment Setup */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">3. Karta orqali to'lov sozlamalari</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Hozir to'lovlar karta orqali qo'lda tasdiqlanadi. Avto to'lovlar (Click/Payme) kerak bo'lganda keyinchalik Telegram admin panelga qo'shiladi.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label htmlFor="manual-card-number" className="block text-xs font-medium text-slate-700 mb-1">
                  Karta raqami (Humo / Uzcard)
                </label>
                <input
                  id="manual-card-number"
                  type="text"
                  value={manualCardNumber}
                  onChange={(e) => setManualCardNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label htmlFor="manual-card-holder" className="block text-xs font-medium text-slate-700 mb-1">
                  Karta egasi
                </label>
                <input
                  id="manual-card-holder"
                  type="text"
                  value={manualCardHolder}
                  onChange={(e) => setManualCardHolder(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="manual-payment-note" className="block text-xs font-medium text-slate-700 mb-1">
                Xaridorga ko'rsatiladigan to'lov yo'riqnomasi
              </label>
              <input
                id="manual-payment-note"
                type="text"
                value={manualPaymentNote}
                onChange={(e) => setManualPaymentNote(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <button
              type="submit"
              className="w-full px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
            >
              Barcha sozlamalarni saqlash
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Telegram Webhook manzili</h3>
            <div className="py-1 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="font-medium text-slate-700">Telegram Bot Webhook</p>
                <p className="font-mono text-slate-500 truncate">{webhookUrls.telegram}</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('Telegram Webhook', webhookUrls.telegram)}
                aria-label="Telegram Webhook nusxalash"
                className="p-2 text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg shrink-0"
              >
                {copiedUrl === 'Telegram Webhook' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Fragment Username Tester & Standalone Bot Export */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleLookup} className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Fragment Username tekshiruvi</h3>
          <p className="text-xs text-slate-500">
            Foydalanuvchi Stars qabul qila olishini Fragment API orqali tekshiring.
          </p>
          <div className="flex items-center gap-2">
            <label htmlFor="fragment-lookup-input" className="sr-only">
              Telegram username
            </label>
            <input
              id="fragment-lookup-input"
              type="text"
              value={lookupHandle}
              onChange={(e) => setLookupHandle(e.target.value)}
              placeholder="@username"
              className="flex-1 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              Tekshirish
            </button>
          </div>
          {lookupResult && <p className="text-xs font-medium text-slate-700">{lookupResult}</p>}
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Mustaqil Node.js bot kodi (bot.mjs)</h3>
              <p className="text-xs text-slate-500">
                Qo'lda tasdiqlash (PAYMENT_MODE=manual) va avto to'lov rejimi bilan tayyor kod.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleShowCode}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
              >
                Kodni ko'rish
              </button>
              <button
                type="button"
                onClick={handleDownloadCode}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                bot.mjs yuklash
              </button>
            </div>
          </div>

          {exportedCode && (
            <pre className="max-h-72 overflow-auto p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono leading-relaxed">
              {exportedCode}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
