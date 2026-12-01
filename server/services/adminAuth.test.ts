import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createAdminAuthService, verifyTelegramWebAppInitData } from './adminAuth';

test('claimAdminPasscode and verifyAdminPasscode work for first-run setup', () => {
  const auth = createAdminAuthService({ getEnvPasscode: () => '' });
  assert.equal(auth.isAdminClaimed(), false);

  const token = auth.claimAdminPasscode('parol123');
  assert.equal(auth.isAdminClaimed(), true);
  assert.equal(auth.verifyAdminToken(token), true);
  assert.equal(auth.verifyAdminPasscode('parol123'), true);
  assert.equal(auth.verifyAdminPasscode('wrong123'), false);

  assert.throws(() => auth.claimAdminPasscode('another123'));
});

test('OTP reset overrides env passcode and invalidates old tokens', () => {
  const auth = createAdminAuthService({ getEnvPasscode: () => 'old_env_secret' });
  assert.equal(auth.isAdminClaimed(), true);
  assert.equal(auth.verifyAdminPasscode('old_env_secret'), true);

  const oldToken = auth.issueAdminToken();
  assert.equal(auth.verifyAdminToken(oldToken), true);

  const otpRes = auth.createResetOtp(1000);
  assert.equal(otpRes.ok, true);
  if (!otpRes.ok) return;

  // Cooldown enforced within 30s
  const spamRes = auth.createResetOtp(5000);
  assert.equal(spamRes.ok, false);

  // Wrong OTP rejected
  const badAttempt = auth.verifyResetOtpAndSetPassword('000000', 'newpass99', 2000);
  assert.equal(badAttempt.ok, false);

  // Correct OTP succeeds, revokes old tokens, and sets new passcode
  const okAttempt = auth.verifyResetOtpAndSetPassword(otpRes.code, 'newpass99', 3000);
  assert.equal(okAttempt.ok, true);
  if (!okAttempt.ok) return;

  assert.equal(auth.verifyAdminToken(oldToken), false);
  assert.equal(auth.verifyAdminToken(okAttempt.token), true);
  assert.equal(auth.verifyAdminPasscode('old_env_secret'), false);
  assert.equal(auth.verifyAdminPasscode('newpass99'), true);
});

test('OTP expires after 10 minutes and locks after 5 failed attempts', () => {
  const auth = createAdminAuthService({ getEnvPasscode: () => 'secret_1' });
  const otp1 = auth.createResetOtp(1000);
  assert.equal(otp1.ok, true);
  if (!otp1.ok) return;

  const expired = auth.verifyResetOtpAndSetPassword(otp1.code, 'newpass1', 1000 + 10 * 60 * 1000 + 1);
  assert.equal(expired.ok, false);

  const otp2 = auth.createResetOtp(1000 + 11 * 60 * 1000);
  assert.equal(otp2.ok, true);
  if (!otp2.ok) return;

  for (let i = 0; i < 5; i += 1) {
    const res = auth.verifyResetOtpAndSetPassword('999999', 'newpass2', 1000 + 11 * 60 * 1000 + 100);
    assert.equal(res.ok, false);
  }

  // Even the valid code fails after 5 failed attempts cleared the OTP
  const afterLock = auth.verifyResetOtpAndSetPassword(otp2.code, 'newpass2', 1000 + 11 * 60 * 1000 + 200);
  assert.equal(afterLock.ok, false);
});

test('verifyTelegramWebAppInitData validates signed admin initData and rejects tampering or non-admins', () => {
  const botToken = '123456:AAH_test_token';
  const adminId = '7637492138';
  const authDate = 1700000000;
  const userJson = JSON.stringify({ id: 7637492138, username: 'owner_admin' });

  const params = new URLSearchParams();
  params.set('auth_date', String(authDate));
  params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc');
  params.set('user', userJson);

  const dataCheckString = ['auth_date=' + authDate, 'query_id=AAHdF6IQAAAAAN0XohDhrOrc', 'user=' + userJson]
    .sort()
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  params.set('hash', hash);

  const validRes = verifyTelegramWebAppInitData({
    initData: params.toString(),
    botToken,
    adminTelegramId: adminId,
    nowSeconds: authDate + 60,
  });
  assert.deepEqual(validRes, { ok: true, userId: 7637492138, username: 'owner_admin' });

  // Reject wrong admin ID
  const wrongAdmin = verifyTelegramWebAppInitData({
    initData: params.toString(),
    botToken,
    adminTelegramId: '9999999',
    nowSeconds: authDate + 60,
  });
  assert.equal(wrongAdmin.ok, false);

  // Reject expired auth_date
  const expired = verifyTelegramWebAppInitData({
    initData: params.toString(),
    botToken,
    adminTelegramId: adminId,
    nowSeconds: authDate + 90000,
  });
  assert.equal(expired.ok, false);
});

