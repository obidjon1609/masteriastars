import crypto from 'node:crypto';

export interface ResetOtpRecord {
  otpHash: string;
  otpSalt: string;
  expiresAt: number;
  attemptsLeft: number;
  createdAt: number;
}

export interface AdminAuthStoreState {
  claimedHash?: string;
  claimedSalt?: string;
  envOverridden?: boolean;
  pendingResetOtp?: ResetOtpRecord;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

function hashOtp(code: string, salt: string, signingKey: string): string {
  return crypto.createHmac('sha256', signingKey).update(`${salt}:${code}`).digest('hex');
}

export function createAdminAuthService(options?: {
  getEnvPasscode?: () => string | undefined;
  signingKey?: string;
}) {
  const getEnvPasscode = options?.getEnvPasscode ?? (() => process.env.ADMIN_PASSCODE);
  const signingKey =
    options?.signingKey ?? process.env.SESSION_SECRET ?? crypto.randomBytes(32).toString('hex');

  const state: AdminAuthStoreState = {};
  const activeTokens = new Map<string, number>();

  function isEnvPasscodeConfigured(): boolean {
    const val = getEnvPasscode();
    return Boolean(val && val.trim().length > 0);
  }

  function isAdminClaimed(): boolean {
    return isEnvPasscodeConfigured() || Boolean(state.claimedHash);
  }

  function issueAdminToken(now = Date.now()): string {
    const raw = crypto.randomBytes(24).toString('hex');
    const sig = crypto.createHmac('sha256', signingKey).update(raw).digest('hex');
    const token = `${raw}.${sig}`;
    activeTokens.set(token, now + 1000 * 60 * 60 * 12);
    return token;
  }

  function verifyAdminToken(token: string | undefined, now = Date.now()): boolean {
    if (!token) return false;
    const exp = activeTokens.get(token);
    if (!exp) return false;
    if (now > exp) {
      activeTokens.delete(token);
      return false;
    }
    return true;
  }

  function revokeToken(token: string | undefined): void {
    if (token) {
      activeTokens.delete(token);
    }
  }

  function claimAdminPasscode(password: string): string {
    if (isAdminClaimed()) {
      throw new Error("Admin paroli allaqachon o'rnatilgan.");
    }
    if (!password || password.trim().length < 6) {
      throw new Error("Parol kamida 6 ta belgidan iborat bo'lishi kerak.");
    }
    const { hash, salt } = hashPassword(password.trim());
    state.claimedHash = hash;
    state.claimedSalt = salt;
    state.envOverridden = false;
    return issueAdminToken();
  }

  function verifyAdminPasscode(password: string): boolean {
    if (!password) return false;
    if (isEnvPasscodeConfigured() && !state.envOverridden) {
      const envPass = getEnvPasscode()!.trim();
      const a = Buffer.from(password);
      const b = Buffer.from(envPass);
      if (a.length !== b.length) return false;
      return crypto.timingSafeEqual(a, b);
    }
    if (!state.claimedHash || !state.claimedSalt) return false;
    const { hash } = hashPassword(password, state.claimedSalt);
    return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(state.claimedHash));
  }

  function setNewAdminPasscode(password: string): string {
    if (!password || password.trim().length < 6) {
      throw new Error("Yangi parol kamida 6 ta belgidan iborat bo'lishi kerak.");
    }
    const { hash, salt } = hashPassword(password.trim());
    state.claimedHash = hash;
    state.claimedSalt = salt;
    state.envOverridden = true;
    state.pendingResetOtp = undefined;
    activeTokens.clear();
    return issueAdminToken();
  }

  function createResetOtp(now = Date.now()): { ok: true; code: string } | { ok: false; error: string } {
    if (state.pendingResetOtp && now - state.pendingResetOtp.createdAt < 30_000) {
      const waitSec = Math.ceil((30_000 - (now - state.pendingResetOtp.createdAt)) / 1000);
      return {
        ok: false,
        error: `Yangi kod so'rash uchun ${waitSec} soniya kuting.`,
      };
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const otpSalt = crypto.randomBytes(16).toString('hex');
    state.pendingResetOtp = {
      otpHash: hashOtp(code, otpSalt, signingKey),
      otpSalt,
      expiresAt: now + 10 * 60 * 1000,
      attemptsLeft: 5,
      createdAt: now,
    };
    return { ok: true, code };
  }

  function verifyResetOtpAndSetPassword(
    code: string,
    newPassword: string,
    now = Date.now(),
  ): { ok: true; token: string } | { ok: false; error: string } {
    const rec = state.pendingResetOtp;
    if (!rec) {
      return { ok: false, error: "Avval Telegramga tasdiqlash kodi yuboring." };
    }
    if (now > rec.expiresAt) {
      state.pendingResetOtp = undefined;
      return { ok: false, error: "Tasdiqlash kodining muddati tugagan. Yangi kod so'rang." };
    }
    if (rec.attemptsLeft <= 0) {
      state.pendingResetOtp = undefined;
      return { ok: false, error: "Urinishlar soni tugadi. Yangi kod so'rang." };
    }

    const cleanCode = (code || '').trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      rec.attemptsLeft -= 1;
      if (rec.attemptsLeft <= 0) state.pendingResetOtp = undefined;
      return { ok: false, error: "6 xonali tasdiqlash kodini kiriting." };
    }

    const candidate = hashOtp(cleanCode, rec.otpSalt, signingKey);
    const match = crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(rec.otpHash));
    if (!match) {
      rec.attemptsLeft -= 1;
      if (rec.attemptsLeft <= 0) {
        state.pendingResetOtp = undefined;
        return { ok: false, error: "Kod noto'g'ri. Urinishlar tugadi, yangi kod so'rang." };
      }
      return { ok: false, error: `Tasdiqlash kodi noto'g'ri (${rec.attemptsLeft} ta urinish qoldi).` };
    }

    if (!newPassword || newPassword.trim().length < 6) {
      return { ok: false, error: "Yangi parol kamida 6 ta belgidan iborat bo'lishi kerak." };
    }

    const token = setNewAdminPasscode(newPassword);
    return { ok: true, token };
  }

  return {
    isEnvPasscodeConfigured,
    isAdminClaimed,
    issueAdminToken,
    verifyAdminToken,
    revokeToken,
    claimAdminPasscode,
    verifyAdminPasscode,
    setNewAdminPasscode,
    createResetOtp,
    verifyResetOtpAndSetPassword,
  };
}

export function verifyTelegramWebAppInitData(params: {
  initData: string;
  botToken: string;
  adminTelegramId: string;
  nowSeconds?: number;
}): { ok: true; userId: number; username?: string } | { ok: false; error: string } {
  const { initData, botToken, adminTelegramId } = params;
  const nowSeconds = params.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (!initData || !botToken) {
    return { ok: false, error: 'Telegram WebApp initData yoki Bot Token mavjud emas.' };
  }
  if (!adminTelegramId || !adminTelegramId.trim()) {
    return { ok: false, error: 'Admin Telegram ID sozlanmagan.' };
  }

  const search = new URLSearchParams(initData);
  const hash = search.get('hash');
  if (!hash) {
    return { ok: false, error: 'WebApp imzosi (hash) topilmadi.' };
  }

  const entries: string[] = [];
  for (const [k, v] of search.entries()) {
    if (k !== 'hash') {
      entries.push(`${k}=${v}`);
    }
  }
  entries.sort((a, b) => a.localeCompare(b));
  const dataCheckString = entries.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  try {
    const valid = crypto.timingSafeEqual(
      Buffer.from(expectedHash.toLowerCase()),
      Buffer.from(hash.toLowerCase()),
    );
    if (!valid) {
      return { ok: false, error: 'Telegram WebApp imzosi noto‘g‘ri.' };
    }
  } catch {
    return { ok: false, error: 'Telegram WebApp imzosini tekshirib bo‘lmadi.' };
  }

  const authDate = Number(search.get('auth_date') || 0);
  if (!Number.isFinite(authDate) || nowSeconds - authDate > 86400 || authDate - nowSeconds > 300) {
    return { ok: false, error: 'Telegram WebApp sessiyasi eskirgan. Botdan qayta oching.' };
  }

  const rawUser = search.get('user');
  if (!rawUser) {
    return { ok: false, error: 'Telegram foydalanuvchi maʼlumotlari topilmadi.' };
  }

  try {
    const user = JSON.parse(rawUser) as { id?: number; username?: string };
    if (!user.id || String(user.id) !== adminTelegramId.trim()) {
      return { ok: false, error: 'Siz admin sifatida ro‘yxatdan o‘tmagansiz.' };
    }
    return { ok: true, userId: user.id, username: user.username };
  } catch {
    return { ok: false, error: 'Foydalanuvchi maʼlumotlari noto‘g‘ri formatda.' };
  }
}

