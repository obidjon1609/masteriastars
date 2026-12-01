import { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  MessageSquareCode,
  Tag,
  ReceiptText,
  KeyRound,
  Menu,
  X,
  Star,
  Lock,
  Unlock,
} from 'lucide-react';
import { AdminAuthModal } from './components/AdminAuthModal';
import { BotSimulatorView } from './components/BotSimulatorView';
import { IntegrationsView } from './components/IntegrationsView';
import { OrdersView } from './components/OrdersView';
import { OverviewView } from './components/OverviewView';
import { PackagesView } from './components/PackagesView';
import type {
  AuthStatus,
  BotReplyMessage,
  DashboardData,
  PremiumPlanWithPrice,
  PricingRates,
  StarsPackageWithPrice,
} from './types/dashboard';

type NavTab = 'overview' | 'simulator' | 'packages' | 'orders' | 'integrations';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Boshqaruv paneli', icon: LayoutDashboard },
  { id: 'simulator', label: 'Bot simulyatori', icon: MessageSquareCode },
  { id: 'packages', label: 'Narxlar va paketlar', icon: Tag },
  { id: 'orders', label: 'Buyurtmalar jurnali', icon: ReceiptText },
  { id: 'integrations', label: 'API sozlamalari', icon: KeyRound },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const params = new URLSearchParams(window.location.search);
    const view = params.get('tab') as NavTab | null;
    return view && NAV_ITEMS.some((i) => i.id === view) ? view : 'overview';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // In-memory Bearer token (never persisted in localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    claimed: false,
    envManaged: false,
    authenticated: false,
    canResetViaTelegram: false,
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard');
      if (!res.ok) throw new Error("Ma'lumotlarni yuklab bo'lmadi");
      const data = (await res.json()) as DashboardData;
      setDashboard(data);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Server bilan aloqa xatosi');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAuthStatus = useCallback(
    async (tokenOverride?: string | null) => {
      const tok = tokenOverride !== undefined ? tokenOverride : adminToken;
      const res = await fetch('/api/auth/status', {
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
      });
      if (res.ok) {
        const data = (await res.json()) as AuthStatus;
        setAuthStatus(data);
      }
    },
    [adminToken],
  );

  useEffect(() => {
    void fetchDashboard();
    void fetchAuthStatus();
  }, [fetchDashboard, fetchAuthStatus]);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (!tg) return;
    tg.ready();
    tg.expand();
    if (tg.initData && !adminToken) {
      void (async () => {
        try {
          const res = await fetch('/api/auth/telegram-webapp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ initData: tg.initData }),
          });
          if (res.ok) {
            const data = (await res.json()) as { ok?: boolean; token?: string };
            if (data.ok && data.token) {
              setAdminToken(data.token);
              await fetchAuthStatus(data.token);
            }
          }
        } catch {
          // Ignore silent WebApp auto-auth errors
        }
      })();
    }
  }, [adminToken, fetchAuthStatus]);

  const authHeaders = () => ({
    'Content-Type': 'application/json',
    ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
  });

  const handleSimulatorMessage = async (payload: {
    text?: string;
    callbackData?: string;
  }): Promise<BotReplyMessage[]> => {
    const res = await fetch('/api/simulator/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      replies: BotReplyMessage[];
      orders: DashboardData['orders'];
      metrics: DashboardData['metrics'];
      logs: DashboardData['logs'];
      config?: DashboardData['config'];
    };
    setDashboard((prev) =>
      prev
        ? {
            ...prev,
            orders: data.orders,
            metrics: data.metrics,
            logs: data.logs,
            config: data.config ?? prev.config,
          }
        : prev,
    );
    return data.replies;
  };

  const handleOrderAction = async (
    orderId: string,
    action: 'approve' | 'reject' | 'deliver' | 'refund',
  ) => {
    if (!authStatus.authenticated) {
      setAuthModalOpen(true);
      return;
    }
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/action`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ action }),
    });
    if (res.status === 401) {
      setAuthModalOpen(true);
      return;
    }
    await fetchDashboard();
  };

  const handleSavePricing = async (
    nextRates: PricingRates,
    nextPackages: StarsPackageWithPrice[],
    nextPremiumPlans?: PremiumPlanWithPrice[],
  ) => {
    const res = await fetch('/api/pricing', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify({
        rates: nextRates,
        packages: nextPackages,
        ...(nextPremiumPlans ? { premiumPlans: nextPremiumPlans } : {}),
      }),
    });
    if (res.status === 401) {
      setAuthModalOpen(true);
      return;
    }
    await fetchDashboard();
  };

  const handleAddPromo = async (code: string, discountPercent: number, maxUses: number) => {
    const res = await fetch('/api/promos', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ code, discountPercent, maxUses }),
    });
    if (res.status === 401) {
      setAuthModalOpen(true);
      return;
    }
    await fetchDashboard();
  };

  const handleTogglePromo = async (code: string) => {
    const res = await fetch(`/api/promos/${encodeURIComponent(code)}/toggle`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.status === 401) {
      setAuthModalOpen(true);
      return;
    }
    await fetchDashboard();
  };

  const handleSaveSettings = async (patch: Record<string, unknown>) => {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify(patch),
    });
    if (res.status === 401) {
      setAuthModalOpen(true);
      return;
    }
    await fetchDashboard();
  };

  const handleTestBotToken = async (token: string) => {
    const res = await fetch('/api/bot/test-connection', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ token }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      bot?: { username: string; first_name: string };
      error?: string;
    };
    if (res.ok && data.bot) {
      await fetchDashboard();
      return { ok: true, message: `Ulandi: @${data.bot.username} (${data.bot.first_name})` };
    }
    return { ok: false, message: data.error || 'Token tekshiruvdan o‘tmadi.' };
  };

  const handleTogglePolling = async (enabled: boolean) => {
    const res = await fetch('/api/bot/toggle-polling', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ enabled }),
    });
    if (res.status === 401) {
      setAuthModalOpen(true);
      return;
    }
    await fetchDashboard();
  };

  const handleSetWebhook = async (): Promise<string> => {
    const res = await fetch('/api/bot/set-webhook', {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = (await res.json()) as { ok?: boolean; webhookUrl?: string; error?: string };
    await fetchDashboard();
    return data.ok ? `Webhook o'rnatildi: ${data.webhookUrl}` : data.error || 'Webhook xatosi';
  };

  const handleConnectWebApp = async (webAppUrl: string): Promise<{ ok: boolean; message: string }> => {
    const res = await fetch('/api/bot/connect-webapp', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ webAppUrl }),
    });
    if (res.status === 401) {
      setAuthModalOpen(true);
      return { ok: false, message: 'Admin avtorizatsiyasi talab qilinadi.' };
    }
    const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
    await fetchDashboard();
    return res.ok && data.ok
      ? { ok: true, message: data.message || 'Web App bot admin paneliga ulandi.' }
      : { ok: false, message: data.error || 'Web App ulashda xatolik.' };
  };

  const handleSendRichTest = async (): Promise<{ ok: boolean; message: string }> => {
    const res = await fetch('/api/bot/send-rich-test', {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.status === 401) {
      setAuthModalOpen(true);
      return { ok: false, message: 'Admin avtorizatsiyasi talab qilinadi.' };
    }
    const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
    await fetchDashboard();
    return res.ok && data.ok
      ? { ok: true, message: data.message || 'Sinov rich xabar yuborildi.' }
      : { ok: false, message: data.error || 'Rich xabar yuborishda xatolik.' };
  };

  const handleCheckFragmentUsername = async (username: string) => {
    const res = await fetch('/api/fragment/check-username', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username }),
    });
    const data = (await res.json()) as { ok?: boolean; username?: string; mode?: string; error?: string };
    await fetchDashboard();
    return data.ok
      ? { ok: true, message: `${data.username} tayyor (${data.mode} rejimi).` }
      : { ok: false, message: data.error || 'Topilmadi.' };
  };

  const handleFetchExportCode = async () => {
    const res = await fetch('/api/bot/export-code');
    return (await res.json()) as { filename: string; code: string };
  };

  const currentNav = NAV_ITEMS.find((i) => i.id === activeTab)!;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-200">
          <Star className="w-5 h-5 text-amber-500 fill-amber-500 shrink-0" />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            StarsFlow
          </span>
        </div>

        <nav aria-label="Asosiy menyu" className="flex-1 p-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-50 text-sky-700'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              {authStatus.authenticated ? (
                <Unlock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              )}
              <span className="truncate">
                {authStatus.authenticated
                  ? 'Admin faol'
                  : authStatus.claimed
                    ? 'Admin kirish'
                    : 'Admin parol yaratish'}
              </span>
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white h-full border-r border-slate-200 flex flex-col z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold text-slate-900">StarsFlow</span>
              <button
                type="button"
                aria-label="Menyuni yopish"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-sky-50 text-sky-700' : 'text-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAuthModalOpen(true);
                }}
                className="w-full flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg"
              >
                {authStatus.authenticated ? (
                  <Unlock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                )}
                <span>
                  {authStatus.authenticated
                    ? 'Admin faol'
                    : authStatus.claimed
                      ? 'Admin kirish'
                      : 'Admin parol yaratish'}
                </span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb Left — Primary Action Right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Menyuni ochish"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 hidden sm:inline">StarsFlow</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{currentNav.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'simulator' ? 'integrations' : 'simulator')}
              className="px-4 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {activeTab === 'simulator' ? 'API sozlamalari' : 'Botni sinash'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1360px] w-full mx-auto">
          {loading && !dashboard ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : error ? (
            <div className="bg-white border border-rose-200 rounded-xl p-6 text-sm text-rose-700">
              {error}
            </div>
          ) : dashboard ? (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  data={dashboard}
                  onNavigate={(t) => setActiveTab(t)}
                  onOrderAction={(id, action) => handleOrderAction(id, action)}
                />
              )}
              {activeTab === 'simulator' && (
                <BotSimulatorView
                  botUsername={dashboard.config.telegramBotUsername}
                  logs={dashboard.logs}
                  config={dashboard.config}
                  isAuthenticated={authStatus.authenticated}
                  onRequireAuth={() => setAuthModalOpen(true)}
                  onSendMessage={handleSimulatorMessage}
                  onSaveSettings={handleSaveSettings}
                  onSendRichTest={handleSendRichTest}
                  onOpenWebApp={() => setActiveTab('overview')}
                />
              )}
              {activeTab === 'packages' && (
                <PackagesView
                  rates={dashboard.rates}
                  packages={dashboard.packages}
                  premiumPlans={dashboard.premiumPlans || []}
                  promoCodes={dashboard.promoCodes}
                  isAuthenticated={authStatus.authenticated}
                  onRequireAuth={() => setAuthModalOpen(true)}
                  onSavePricing={handleSavePricing}
                  onAddPromo={handleAddPromo}
                  onTogglePromo={handleTogglePromo}
                />
              )}
              {activeTab === 'orders' && (
                <OrdersView
                  orders={dashboard.orders}
                  onOrderAction={handleOrderAction}
                  onOpenSimulator={() => setActiveTab('simulator')}
                />
              )}
              {activeTab === 'integrations' && (
                <IntegrationsView
                  config={dashboard.config}
                  pollingRunning={dashboard.pollingRunning}
                  webhookUrls={dashboard.webhookUrls}
                  isAuthenticated={authStatus.authenticated}
                  onRequireAuth={() => setAuthModalOpen(true)}
                  onSaveSettings={handleSaveSettings}
                  onTestBotToken={handleTestBotToken}
                  onTogglePolling={handleTogglePolling}
                  onSetWebhook={handleSetWebhook}
                  onConnectWebApp={handleConnectWebApp}
                  onCheckFragmentUsername={handleCheckFragmentUsername}
                  onFetchExportCode={handleFetchExportCode}
                />
              )}
            </>
          ) : null}
        </main>
      </div>

      <AdminAuthModal
        open={authModalOpen}
        authStatus={authStatus}
        adminToken={adminToken}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={async (token) => {
          setAdminToken(token);
          setAuthModalOpen(false);
          await fetchAuthStatus(token);
        }}
        onLogout={async () => {
          await fetch('/api/auth/logout', {
            method: 'POST',
            headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
          });
          setAdminToken(null);
          setAuthModalOpen(false);
          await fetchAuthStatus(null);
        }}
      />
    </div>
  );
}
