import { useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Lock, LogOut, Send, X } from 'lucide-react';
import type { AuthStatus } from '../types/dashboard';

interface AdminAuthModalProps {
  open: boolean;
  authStatus: AuthStatus;
  adminToken: string | null;
  onClose: () => void;
  onSuccess: (token: string) => void;
  onLogout: () => Promise<void>;
}

type ModalMode = 'claim' | 'login' | 'reset' | 'change';

export function AdminAuthModal({
  open,
  authStatus,
  adminToken,
  onClose,
  onSuccess,
  onLogout,
}: AdminAuthModalProps) {
  const [mode, setMode] = useState<ModalMode>('login');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [infoMessage, setInfoMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPassword('');
    setConfirmPassword('');
    setOtpCode('');
    setOtpSent(false);
    setInfoMessage('');
    setError('');
    if (authStatus.authenticated) {
      setMode('change');
    } else if (!authStatus.claimed) {
      setMode('claim');
    } else {
      setMode('login');
    }
  }, [open, authStatus.authenticated, authStatus.claimed]);

  if (!open) return null;

  const handleRequestOtp = async () => {
    setError('');
    setInfoMessage('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/request-reset', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setError(data.error || 'Kod yuborishda xatolik yuz berdi.');
        return;
      }
      setOtpSent(true);
      setInfoMessage(data.message || "6 xonali kod Telegramdagi admin hisobingizga yuborildi.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    if (password.trim().length < 6) {
      setError("Parol kamida 6 ta belgidan iborat bo'lishi kerak.");
      return;
    }

    if (mode !== 'login' && password !== confirmPassword) {
      setError('Parollar bir-biriga mos kelmadi.');
      return;
    }

    if (mode === 'reset' && !/^\d{6}$/.test(otpCode.trim())) {
      setError('Telegramga kelgan 6 xonali kodni kiriting.');
      return;
    }

    setSubmitting(true);
    try {
      let res: Response;
      if (mode === 'claim') {
        res = await fetch('/api/auth/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
      } else if (mode === 'login') {
        res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        });
      } else if (mode === 'reset') {
        res = await fetch('/api/auth/confirm-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: otpCode.trim(), newPassword: password }),
        });
      } else {
        res = await fetch('/api/auth/change-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
          },
          body: JSON.stringify({ newPassword: password }),
        });
      }

      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error || 'Amalni bajarishda xatolik yuz berdi.');
        return;
      }

      setPassword('');
      setConfirmPassword('');
      setOtpCode('');
      onSuccess(data.token);
    } finally {
      setSubmitting(false);
    }
  };

  const title =
    mode === 'claim'
      ? "Admin parolini o'rnatish"
      : mode === 'reset'
        ? 'Admin parolini tiklash'
        : mode === 'change'
          ? "Parolni o'zgartirish"
          : 'Admin panelga kirish';

  const subtitle =
    mode === 'claim'
      ? 'API kalitlar va narxlarni tahrirlash uchun bir martalik admin parolini yarating.'
      : mode === 'reset'
        ? "Telegramdagi admin hisobingizga kelgan 6 xonali kod orqali yangi parol o'rnating."
        : mode === 'change'
          ? "Yangi admin parolini kiriting yoki joriy sessiyadan chiqing."
          : 'Sozlamalarni saqlash uchun admin parolini kiriting.';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-lg">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-sky-50 text-sky-700 rounded-lg">
              {mode === 'reset' || mode === 'change' ? (
                <KeyRound className="w-4 h-4" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
            </div>
            <div>
              <h2 id="admin-auth-title" className="text-base font-semibold text-slate-900">
                {title}
              </h2>
              <p className="text-xs text-slate-500">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Oynani yopish"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {mode === 'reset' && !authStatus.canResetViaTelegram ? (
          <div className="space-y-4">
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
              Telegram orqali kod yuborish uchun Bot Token va Admin Telegram ID sozlanmagan.
              Agar parol Secrets bo'limida o'rnatilgan bo'lsa, <code>ADMIN_PASSCODE</code> qiymatini yangilang.
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setMode('login');
                }}
                className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                Orqaga
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'reset' && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  {otpSent ? 'Kodni qayta yuborish' : 'Telegramga 6 xonali kod yuborish'}
                </button>

                <div>
                  <label htmlFor="admin-reset-otp" className="block text-xs font-medium text-slate-700 mb-1">
                    Telegramga kelgan kod
                  </label>
                  <input
                    id="admin-reset-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="6 xonali kod (masalan: 482910)"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="admin-passcode-input" className="block text-xs font-medium text-slate-700 mb-1">
                {mode === 'reset' || mode === 'change' ? 'Yangi admin parol' : 'Admin parol'}
              </label>
              <input
                id="admin-passcode-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kamida 6 ta belgi"
                autoFocus={mode !== 'reset'}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {mode !== 'login' && (
              <div>
                <label htmlFor="admin-passcode-confirm" className="block text-xs font-medium text-slate-700 mb-1">
                  Parolni tasdiqlang
                </label>
                <input
                  id="admin-passcode-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Parolni qayta kiriting"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            )}

            {infoMessage && (
              <p className="text-xs font-medium text-emerald-700">{infoMessage}</p>
            )}
            {error && <p className="text-xs font-medium text-rose-700">{error}</p>}

            {mode === 'login' && (
              <div className="flex items-center justify-between pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfoMessage('');
                    setPassword('');
                    setMode('reset');
                  }}
                  className="text-xs font-medium text-sky-700 hover:text-sky-800 hover:underline"
                >
                  Parolni unutdingizmi? Qayta tiklash
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <div>
                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setInfoMessage('');
                      setMode('login');
                    }}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Kirishga qaytish
                  </button>
                )}
                {mode === 'change' && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 hover:text-rose-800"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Chiqish
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 rounded-lg"
                >
                  {submitting
                    ? 'Tekshirilmoqda...'
                    : mode === 'claim'
                      ? 'Saqlash va kirish'
                      : mode === 'reset' || mode === 'change'
                        ? 'Yangi parolni saqlash'
                        : 'Kirish'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
