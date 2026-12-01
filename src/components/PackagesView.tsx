import { useState, type FormEvent } from 'react';
import { Plus, Save } from 'lucide-react';
import { calculatePremiumPrice, calculateStarsPrice, formatUsd, formatUzs } from '../lib/starsPricing';
import type {
  PremiumPlanWithPrice,
  PricingRates,
  PromoCode,
  StarsPackageWithPrice,
} from '../types/dashboard';

interface PackagesViewProps {
  rates: PricingRates;
  packages: StarsPackageWithPrice[];
  premiumPlans: PremiumPlanWithPrice[];
  promoCodes: PromoCode[];
  isAuthenticated: boolean;
  onRequireAuth: () => void;
  onSavePricing: (
    nextRates: PricingRates,
    nextPackages: StarsPackageWithPrice[],
    nextPremiumPlans?: PremiumPlanWithPrice[],
  ) => Promise<void>;
  onAddPromo: (code: string, discountPercent: number, maxUses: number) => Promise<void>;
  onTogglePromo: (code: string) => Promise<void>;
}

export function PackagesView({
  rates,
  packages,
  premiumPlans,
  promoCodes,
  isAuthenticated,
  onRequireAuth,
  onSavePricing,
  onAddPromo,
  onTogglePromo,
}: PackagesViewProps) {
  const [draftRates, setDraftRates] = useState<PricingRates>(rates);
  const [draftPackages, setDraftPackages] = useState<StarsPackageWithPrice[]>(packages);
  const [draftPremiumPlans, setDraftPremiumPlans] = useState<PremiumPlanWithPrice[]>(premiumPlans);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState('');

  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoDiscount, setPromoDiscount] = useState('10');
  const [promoMaxUses, setPromoMaxUses] = useState('100');
  const [promoError, setPromoError] = useState('');

  const handleSaveRates = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    setSaving(true);
    setSavedNotice('');
    try {
      await onSavePricing(draftRates, draftPackages, draftPremiumPlans);
      setSavedNotice("Narxlar, paketlar va Telegram Premium tariflari saqlandi.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePromo = async (e: FormEvent) => {
    e.preventDefault();
    setPromoError('');
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }
    const clean = promoCodeInput.trim().toUpperCase();
    const disc = Number(promoDiscount);
    const max = Number(promoMaxUses);
    if (!clean || !Number.isFinite(disc) || disc < 1 || disc > 50) {
      setPromoError("Promokod nomi va 1% dan 50% gacha chegirma kiriting.");
      return;
    }
    await onAddPromo(clean, disc, max || 100);
    setPromoCodeInput('');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Currency & Markup Controls */}
        <form
          onSubmit={handleSaveRates}
          className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Valyuta va foyda sozlamalari</h2>
            <p className="mt-1 text-xs text-slate-500">
              Ulgurji Fragment narxi ustiga qo'yiladigan ustama va kurslar.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="rate-usd-uzs" className="block text-xs font-medium text-slate-700 mb-1">
                1 USD kursi (so'm)
              </label>
              <input
                id="rate-usd-uzs"
                type="number"
                value={draftRates.usdToUzs}
                onChange={(e) => setDraftRates({ ...draftRates, usdToUzs: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="rate-ton-usd" className="block text-xs font-medium text-slate-700 mb-1">
                1 TON narxi (USD)
              </label>
              <input
                id="rate-ton-usd"
                type="number"
                step="0.01"
                value={draftRates.tonToUsd}
                onChange={(e) => setDraftRates({ ...draftRates, tonToUsd: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="rate-markup" className="block text-xs font-medium text-slate-700 mb-1">
                Sotuv ustamasi (%)
              </label>
              <input
                id="rate-markup"
                type="number"
                step="0.5"
                value={draftRates.markupPercent}
                onChange={(e) => setDraftRates({ ...draftRates, markupPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="rate-referral" className="block text-xs font-medium text-slate-700 mb-1">
                Taklif keshbeki (%)
              </label>
              <input
                id="rate-referral"
                type="number"
                step="0.5"
                value={draftRates.referralPercent}
                onChange={(e) => setDraftRates({ ...draftRates, referralPercent: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          {savedNotice && <p className="text-xs font-medium text-emerald-700">{savedNotice}</p>}

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <Save className="w-4 h-4 shrink-0" />
            {saving ? 'Saqlanmoqda...' : 'Narxlarni saqlash'}
          </button>
        </form>

        {/* Packages Profit Matrix */}
        <div className="lg:col-span-9 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Stars paketlari va sof foyda</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Joriy kiritilgan kurs va ustama bo'yicha jonli hisob-kitob.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-3">Paket</th>
                  <th className="py-2.5 px-2.5 text-right">Chegirma</th>
                  <th className="py-2.5 px-2.5 text-right">Tannarx</th>
                  <th className="py-2.5 px-3 text-right">Sotuv (UZS)</th>
                  <th className="py-2.5 px-2.5 text-right">USD / TON</th>
                  <th className="py-2.5 px-3 text-right">Sof foyda</th>
                  <th className="py-2.5 px-3 text-right">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {draftPackages.map((pkg, idx) => {
                  const preview = calculateStarsPrice(pkg.stars, draftRates, pkg.discountPercent);
                  return (
                    <tr key={pkg.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-semibold text-slate-900 font-mono tabular-nums whitespace-nowrap">
                        {pkg.stars} ⭐
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-600">
                        {pkg.discountPercent}%
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatUsd(preview.wholesaleUsd)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatUzs(preview.finalUzs)}
                      </td>
                      <td className="py-3 px-2.5 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatUsd(preview.finalUsd)} / {preview.finalTon} TON
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-medium tabular-nums text-emerald-700 whitespace-nowrap">
                        +{formatUzs(preview.netProfitUzs)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...draftPackages];
                            next[idx] = { ...next[idx], active: !next[idx].active };
                            setDraftPackages(next);
                          }}
                          className={`text-xs font-medium whitespace-nowrap ${
                            pkg.active ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {pkg.active ? 'Faol' : "O'chirilgan"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Telegram Premium Plans Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Telegram Premium tariflari (3 / 6 / 12 oy)</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Fragment Gift API orqali obuna yuborish tannarxi va ustamali sotuv narxi.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (!isAuthenticated) {
                onRequireAuth();
                return;
              }
              void (async () => {
                setSaving(true);
                setSavedNotice('');
                try {
                  await onSavePricing(draftRates, draftPackages, draftPremiumPlans);
                  setSavedNotice("Telegram Premium tariflari saqlandi.");
                } finally {
                  setSaving(false);
                }
              })();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            Premium narxlarini saqlash
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Tarif muddati</th>
                <th className="py-2.5 px-4 text-right">Tannarx (USD)</th>
                <th className="py-2.5 px-4 text-right">Sotuv narxi (UZS)</th>
                <th className="py-2.5 px-4 text-right">USD / TON</th>
                <th className="py-2.5 px-4 text-right">Sof foyda</th>
                <th className="py-2.5 px-4 text-right">Holat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {draftPremiumPlans.map((plan, idx) => {
                const safeUsd = Math.max(1, Number(plan.wholesaleUsd) || 1);
                const preview = calculatePremiumPrice(plan.months, safeUsd, draftRates);
                return (
                  <tr key={plan.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      👑 {plan.months} oy Telegram Premium
                    </td>
                    <td className="py-3 px-4 text-right">
                      <input
                        type="number"
                        min={1}
                        step="0.5"
                        aria-label={`${plan.months} oy tannarx USD`}
                        value={plan.wholesaleUsd}
                        onChange={(e) => {
                          const next = [...draftPremiumPlans];
                          next[idx] = { ...next[idx], wholesaleUsd: Number(e.target.value) };
                          setDraftPremiumPlans(next);
                        }}
                        className="w-24 px-2.5 py-1 text-right text-sm font-mono tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatUzs(preview.finalUzs)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatUsd(preview.finalUsd)} / {preview.finalTon} TON
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium tabular-nums text-emerald-700 whitespace-nowrap">
                      +{formatUzs(preview.netProfitUzs)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...draftPremiumPlans];
                          next[idx] = { ...next[idx], active: !next[idx].active };
                          setDraftPremiumPlans(next);
                        }}
                        className={`text-xs font-medium whitespace-nowrap ${
                          plan.active ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {plan.active ? 'Faol' : "O'chirilgan"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Promo Codes Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Promokodlar boshqaruvi</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Bot ichida xaridorlar chegirma olishi uchun faol promokodlar.
            </p>
          </div>
          <form onSubmit={handleCreatePromo} className="flex flex-wrap items-center gap-2">
            <label htmlFor="promo-code-name" className="sr-only">
              Promokod
            </label>
            <input
              id="promo-code-name"
              type="text"
              value={promoCodeInput}
              onChange={(e) => setPromoCodeInput(e.target.value)}
              placeholder="Kod (masalan: RAMAZON15)"
              className="px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <label htmlFor="promo-discount-pct" className="sr-only">
              Chegirma foizi
            </label>
            <input
              id="promo-discount-pct"
              type="number"
              min={1}
              max={50}
              value={promoDiscount}
              onChange={(e) => setPromoDiscount(e.target.value)}
              placeholder="%"
              className="w-20 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <label htmlFor="promo-max-uses" className="sr-only">
              Limit
            </label>
            <input
              id="promo-max-uses"
              type="number"
              min={1}
              value={promoMaxUses}
              onChange={(e) => setPromoMaxUses(e.target.value)}
              placeholder="Limit"
              className="w-24 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Qo'shish
            </button>
          </form>
        </div>

        {promoError && <p className="text-xs font-medium text-rose-700">{promoError}</p>}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2 px-3">Promokod</th>
                <th className="py-2 px-3 text-right">Chegirma</th>
                <th className="py-2 px-3 text-right">Ishlatilgan</th>
                <th className="py-2 px-3 text-right">Holat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {promoCodes.map((p) => (
                <tr key={p.code}>
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{p.code}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    -{p.discountPercent}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                    {p.usedCount} / {p.maxUses}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => (isAuthenticated ? onTogglePromo(p.code) : onRequireAuth())}
                      className={`text-xs font-medium ${p.active ? 'text-emerald-700' : 'text-slate-400'}`}
                    >
                      {p.active ? "Faol (o'chirish)" : "Nofaol (yoqish)"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
