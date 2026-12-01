import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AppWindow,
  Check,
  Copy,
  ExternalLink,
  RotateCcw,
  Send,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { formatUsd, formatUzs } from '../lib/starsPricing';
import type { CustomEmojiKey, CustomEmojiMap } from '../lib/telegramRichText';
import type {
  ApiLogEntry,
  BotReplyMessage,
  BotWidgetCard,
  MaskedConfig,
} from '../types/dashboard';
import { TelegramRichMessage } from './TelegramRichMessage';

interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  inlineKeyboard?: BotReplyMessage['inlineKeyboard'];
  widget?: BotWidgetCard;
  invoiceSummary?: BotReplyMessage['invoiceSummary'];
  time: string;
}

interface BotSimulatorViewProps {
  botUsername: string;
  logs: ApiLogEntry[];
  config: MaskedConfig;
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onSendMessage: (payload: { text?: string; callbackData?: string }) => Promise<BotReplyMessage[]>;
  onSaveSettings: (patch: Record<string, unknown>) => Promise<void>;
  onSendRichTest: () => Promise<{ ok: boolean; message: string }>;
  onOpenWebApp?: () => void;
}

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'welcome-1',
    sender: 'bot',
    text: "Bot simulyatori tayyor. Pastdagi <b>/start</b> yoki <b>/calc</b> tugmalarini bosing — Telegram rich xabarlar, widgetlar va Premium Custom Emojilarni jonli ko'ring.",
    inlineKeyboard: [
      [
        { text: '🚀 /start ni ishga tushirish', callback_data: 'menu_home', style: 'primary' },
        { text: '🧮 Kalkulyator widget', callback_data: 'menu_calc' },
      ],
    ],
    time: new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' }),
  },
];

function WidgetCardPreview({ widget }: { widget: BotWidgetCard }) {
  return (
    <div className="mt-2.5 rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-900 truncate">{widget.title}</p>
        {widget.premiumMonths ? (
          <span className="text-xs font-mono font-semibold text-amber-700 tabular-nums shrink-0">
            👑 {widget.premiumMonths} oy
          </span>
        ) : (
          widget.stars !== undefined && (
            <span className="text-xs font-mono font-semibold text-sky-700 tabular-nums shrink-0">
              {new Intl.NumberFormat('uz-UZ').format(widget.stars)} ⭐
            </span>
          )
        )}
      </div>
      {widget.subtitle && <p className="text-[11px] text-slate-500">{widget.subtitle}</p>}

      {(widget.type === 'calculator' || widget.type === 'rate_ticker') &&
        widget.amountUzs !== undefined && (
          <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/70 text-xs">
            <div>
              <span className="block text-[10px] text-slate-400">So&apos;mda</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatUzs(widget.amountUzs)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-400">USD</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {widget.amountUsd !== undefined ? formatUsd(widget.amountUsd) : '—'}
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-slate-400">TON</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {widget.finalTon !== undefined ? `${widget.finalTon}` : '—'}
              </span>
            </div>
          </div>
        )}

      {widget.type === 'order_progress' && widget.progressPercent !== undefined && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-600 font-medium">{widget.statusLabel}</span>
            <span className="font-mono text-slate-500 tabular-nums">{widget.progressPercent}%</span>
          </div>
          <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                widget.progressPercent >= 100 ? 'bg-emerald-600' : 'bg-sky-600'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, widget.progressPercent))}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function BotSimulatorView({
  botUsername,
  logs,
  config,
  isAuthenticated,
  onRequireAuth,
  onSendMessage,
  onSaveSettings,
  onSendRichTest,
  onOpenWebApp,
}: BotSimulatorViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedBtnKey, setCopiedBtnKey] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'logs' | 'studio'>('logs');

  const [customEmojisEnabled, setCustomEmojisEnabled] = useState(config.customEmojisEnabled);
  const [richMessagesEnabled, setRichMessagesEnabled] = useState(config.richMessagesEnabled);
  const [emojiDraft, setEmojiDraft] = useState<CustomEmojiMap>(config.customEmojis);
  const [studioStatus, setStudioStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingStudio, setSavingStudio] = useState(false);
  const [sendingRichTest, setSendingRichTest] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCustomEmojisEnabled(config.customEmojisEnabled);
    setRichMessagesEnabled(config.richMessagesEnabled);
    setEmojiDraft(config.customEmojis);
  }, [config]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, sending]);

  const nowStr = () => new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' });

  const dispatchInput = async (payload: {
    text?: string;
    callbackData?: string;
    label?: string;
    silentUserEcho?: boolean;
  }) => {
    if (sending) return;
    setSending(true);

    const userLabel = payload.label || payload.text || payload.callbackData || '';
    if (userLabel && !payload.silentUserEcho) {
      setMessages((prev) => [
        ...prev,
        {
          id: `u-${Date.now()}-${Math.random()}`,
          sender: 'user',
          text: userLabel,
          time: nowStr(),
        },
      ]);
    }

    try {
      const replies = await onSendMessage({
        text: payload.text,
        callbackData: payload.callbackData,
      });

      setMessages((prev) => {
        const next = [...prev];
        for (let i = 0; i < replies.length; i++) {
          const r = replies[i];
          const formatted: ChatMessage = {
            id: `b-${Date.now()}-${i}`,
            sender: 'bot',
            text: r.text,
            inlineKeyboard: r.inlineKeyboard,
            widget: r.widget,
            invoiceSummary: r.invoiceSummary,
            time: nowStr(),
          };
          if (r.replaceLastWidget) {
            const lastBotIdx = next.map((m) => m.sender).lastIndexOf('bot');
            if (lastBotIdx !== -1 && next[lastBotIdx].widget?.type === r.widget?.type) {
              next[lastBotIdx] = { ...formatted, id: next[lastBotIdx].id };
              continue;
            }
          }
          next.push(formatted);
        }
        return next;
      });
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
    setInputText('');
    await dispatchInput({ text: trimmed });
  };

  const handleSaveStudio = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSavingStudio(true);
    setStudioStatus(null);
    try {
      await onSaveSettings({
        customEmojisEnabled,
        richMessagesEnabled,
        customEmojis: emojiDraft,
      });
      setStudioStatus({
        type: 'ok',
        text: 'Widget va Telegram Custom Emoji sozlamalari saqlandi.',
      });
    } finally {
      setSavingStudio(false);
    }
  };

  const handleSendTest = async () => {
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSendingRichTest(true);
    setStudioStatus(null);
    try {
      const res = await onSendRichTest();
      setStudioStatus({ type: res.ok ? 'ok' : 'err', text: res.message });
    } finally {
      setSendingRichTest(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Interactive Telegram Chat Frame */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col h-[680px]">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 truncate">
              {botUsername.startsWith('@') ? botUsername : `@${botUsername}`}
            </h2>
            <p className="text-xs text-slate-500">Telegram Rich Bot Simulyatori</p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => dispatchInput({ text: '/start' })}
              className="px-2.5 py-1.5 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors whitespace-nowrap"
            >
              /start
            </button>
            <button
              type="button"
              onClick={() => dispatchInput({ text: '/calc' })}
              className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
            >
              /calc
            </button>
            <button
              type="button"
              onClick={() => dispatchInput({ text: '/rich' })}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              /rich
            </button>
            <button
              type="button"
              onClick={() => dispatchInput({ text: '/buy' })}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              /buy
            </button>
            <button
              type="button"
              onClick={() => dispatchInput({ text: '/premium' })}
              className="px-2.5 py-1.5 text-xs font-medium text-sky-800 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors whitespace-nowrap"
            >
              /premium
            </button>
            <button
              type="button"
              onClick={() => dispatchInput({ text: '/admin' })}
              className="px-2.5 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap"
            >
              /admin
            </button>
            <button
              type="button"
              onClick={() => setMessages(INITIAL_MESSAGES)}
              aria-label="Suhbatni tozalash"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Message List */}
        <div
          ref={chatScrollRef}
          data-testid="simulator-chat-messages"
          className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50"
        >
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-sky-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-800'
                }`}
              >
                {msg.sender === 'bot' ? (
                  <TelegramRichMessage html={msg.text} />
                ) : (
                  <span>{msg.text}</span>
                )}

                {msg.sender === 'bot' && msg.widget && <WidgetCardPreview widget={msg.widget} />}

                <div
                  className={`mt-1.5 text-[11px] tabular-nums ${
                    msg.sender === 'user' ? 'text-sky-100 text-right' : 'text-slate-400'
                  }`}
                >
                  {msg.time}
                </div>
              </div>

              {msg.inlineKeyboard && msg.inlineKeyboard.length > 0 && (
                <div className="mt-1.5 w-full max-w-[88%] space-y-1.5">
                  {msg.inlineKeyboard.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="grid gap-1.5"
                      style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}
                    >
                      {row.map((btn, bIdx) => {
                        const btnKey = `${msg.id}-${rIdx}-${bIdx}`;
                        if (btn.web_app) {
                          return (
                            <button
                              key={bIdx}
                              type="button"
                              onClick={() => onOpenWebApp?.()}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors truncate"
                            >
                              <AppWindow className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{btn.text}</span>
                            </button>
                          );
                        }
                        if (btn.copy_text) {
                          const isCopied = copiedBtnKey === btnKey;
                          return (
                            <button
                              key={bIdx}
                              type="button"
                              onClick={async () => {
                                await navigator.clipboard.writeText(btn.copy_text!.text);
                                setCopiedBtnKey(btnKey);
                                setTimeout(() => setCopiedBtnKey(null), 1600);
                              }}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:border-sky-300 hover:bg-sky-50 rounded-lg transition-colors truncate"
                            >
                              {isCopied ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              ) : (
                                <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              )}
                              <span className="truncate">
                                {isCopied ? 'Nusxalandi' : btn.text}
                              </span>
                            </button>
                          );
                        }
                        if (btn.url) {
                          return (
                            <a
                              key={bIdx}
                              href={btn.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors truncate"
                            >
                              <span className="truncate">{btn.text}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          );
                        }

                        const styleClass =
                          btn.style === 'primary'
                            ? 'text-white bg-sky-600 border-sky-600 hover:bg-sky-700'
                            : btn.style === 'success'
                              ? 'text-white bg-emerald-600 border-emerald-600 hover:bg-emerald-700'
                              : btn.style === 'danger'
                                ? 'text-white bg-rose-600 border-rose-600 hover:bg-rose-700'
                                : 'text-slate-800 bg-white border-slate-200 hover:border-sky-300 hover:bg-sky-50';

                        const isCalcStep = Boolean(btn.callback_data?.startsWith('calc:'));

                        return (
                          <button
                            key={bIdx}
                            type="button"
                            disabled={sending}
                            title={
                              btn.icon_custom_emoji_id
                                ? `Custom Emoji ID: ${btn.icon_custom_emoji_id}`
                                : undefined
                            }
                            onClick={() =>
                              dispatchInput({
                                callbackData: btn.callback_data,
                                label: btn.text,
                                silentUserEcho: isCalcStep,
                              })
                            }
                            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg transition-colors truncate ${styleClass}`}
                          >
                            {btn.icon_custom_emoji_id && (
                              <Sparkles className="w-3 h-3 opacity-80 shrink-0" />
                            )}
                            <span className="truncate">{btn.text}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Input Bar */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t border-slate-200 bg-white flex items-center gap-2.5"
        >
          <label htmlFor="sim-chat-input" className="sr-only">
            Botga xabar yozish
          </label>
          <input
            id="sim-chat-input"
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Buyruq (/start, /calc, /rich, /buy) yoki @username yozing..."
            className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white"
          />
          <button
            type="submit"
            disabled={sending || !inputText.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Send className="w-4 h-4 shrink-0" />
            Yuborish
          </button>
        </form>
      </div>

      {/* Right: Segmented API Logs & Widgets/Custom Emoji Studio */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col h-[680px]">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setRightTab('logs')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                rightTab === 'logs'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 shrink-0" />
              API jurnali ({logs.length})
            </button>
            <button
              type="button"
              onClick={() => setRightTab('studio')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                rightTab === 'studio'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              Widgets &amp; Emoji
            </button>
          </div>
        </div>

        {rightTab === 'logs' ? (
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {logs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Hali API so&apos;rovlari qayd etilmagan. Simulyatorda buyruq yuboring.
              </div>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-slate-700">
                      {log.method} · {log.source.toUpperCase()}
                    </span>
                    <span
                      className={`font-medium ${
                        log.status === 'ok'
                          ? 'text-emerald-700'
                          : log.status === 'error'
                            ? 'text-rose-700'
                            : 'text-sky-700'
                      }`}
                    >
                      {log.status === 'ok' ? '200 OK' : log.status === 'error' ? 'Xatolik' : 'Sandbox'}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-500 truncate">{log.endpoint}</p>
                  <p className="text-sm text-slate-800">{log.summary}</p>
                  {log.payload !== undefined && (
                    <pre className="mt-1.5 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono text-slate-700 overflow-x-auto">
                      {JSON.stringify(log.payload, null, 2)}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>
        ) : (
          <form onSubmit={handleSaveStudio} className="flex-1 overflow-y-auto p-4 space-y-4">
            {studioStatus && (
              <div
                className={`px-3 py-2.5 rounded-lg border text-xs font-medium ${
                  studioStatus.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {studioStatus.text}
              </div>
            )}

            <div className="space-y-2.5 pb-3 border-b border-slate-200">
              <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
                <div>
                  <span className="font-medium text-slate-900 block">
                    Telegram Premium Custom Emojis
                  </span>
                  <span className="text-xs text-slate-500">
                    Xabar va tugmalarda &lt;tg-emoji&gt; teglarini qo&apos;llash
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={customEmojisEnabled}
                  onChange={(e) => setCustomEmojisEnabled(e.target.checked)}
                  className="w-4 h-4 accent-sky-600"
                />
              </label>

              <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
                <div>
                  <span className="font-medium text-slate-900 block">
                    Rich Messages (Blockquote &amp; Spoiler)
                  </span>
                  <span className="text-xs text-slate-500">
                    Iqtibos bloklari, yashirin promokod va progress widgetlar
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={richMessagesEnabled}
                  onChange={(e) => setRichMessagesEnabled(e.target.checked)}
                  className="w-4 h-4 accent-sky-600"
                />
              </label>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-700">
                Custom Emoji ID xaritasi (&lt;tg-emoji emoji-id=&quot;...&quot;&gt;)
              </h3>
              {(Object.keys(emojiDraft) as CustomEmojiKey[]).map((key) => {
                const entry = emojiDraft[key];
                return (
                  <div key={key} className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-5 text-xs text-slate-700 truncate" title={entry.label}>
                      {entry.fallback} {entry.label}
                    </div>
                    <input
                      type="text"
                      aria-label={`${entry.label} emoji-id`}
                      value={entry.emojiId}
                      onChange={(e) =>
                        setEmojiDraft((prev) => ({
                          ...prev,
                          [key]: { ...prev[key], emojiId: e.target.value },
                        }))
                      }
                      className="col-span-5 px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <input
                      type="text"
                      aria-label={`${entry.label} fallback`}
                      value={entry.fallback}
                      onChange={(e) =>
                        setEmojiDraft((prev) => ({
                          ...prev,
                          [key]: { ...prev[key], fallback: e.target.value },
                        }))
                      }
                      className="col-span-2 px-2 py-1.5 text-xs text-center border border-slate-200 rounded-lg"
                    />
                  </div>
                );
              })}
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <button
                type="submit"
                disabled={savingStudio}
                className="w-full px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-lg transition-colors"
              >
                {savingStudio ? 'Saqlanmoqda...' : 'Emoji va Widget sozlamalarini saqlash'}
              </button>
              <button
                type="button"
                disabled={sendingRichTest}
                onClick={handleSendTest}
                className="w-full px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors"
              >
                {sendingRichTest
                  ? 'Yuborilmoqda...'
                  : 'Telegramga rich sinov xabar yuborish'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
