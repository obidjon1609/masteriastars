import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  validateTelegramUsername,
  validateStarsQuantity,
  transitionOrderStatus,
  verifyClickSignature,
  verifyCryptoBotSignature,
  maskSecret,
  getAvailablePaymentProviders,
  isPaymentProviderEnabled,
  parseClickAdminCredentials,
  parsePaymeAdminCredentials,
  type StarsOrder,
} from './orderStateMachine';

test('validateTelegramUsername accepts valid handles and rejects invalid ones', () => {
  assert.deepEqual(validateTelegramUsername('@akmal_dev'), {
    valid: true,
    normalized: '@akmal_dev',
  });
  assert.deepEqual(validateTelegramUsername('sardor99'), {
    valid: true,
    normalized: '@sardor99',
  });
  assert.equal(validateTelegramUsername('abc').valid, false);
  assert.equal(validateTelegramUsername('123user').valid, false);
  assert.equal(validateTelegramUsername('bad user!').valid, false);
});

test('validateStarsQuantity enforces 50..100000 integer bounds', () => {
  assert.equal(validateStarsQuantity(50).valid, true);
  assert.equal(validateStarsQuantity(2500).valid, true);
  assert.equal(validateStarsQuantity(49).valid, false);
  assert.equal(validateStarsQuantity(100001).valid, false);
  assert.equal(validateStarsQuantity(50.5).valid, false);
});

test('transitionOrderStatus enforces allowed transitions', () => {
  const order: StarsOrder = {
    id: 'ORD-1001',
    telegramUserId: 123456,
    buyerUsername: '@buyer',
    recipientUsername: '@target',
    stars: 100,
    amountUzs: 22700,
    amountUsd: 1.77,
    wholesaleUsd: 1.5,
    profitUzs: 3425,
    paymentProvider: 'click',
    status: 'pending_payment',
    createdAt: '2026-11-30T10:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
  };

  const paid = transitionOrderStatus(order, 'paid');
  assert.equal(paid.status, 'paid');

  const delivered = transitionOrderStatus(paid, 'delivered', {
    fragmentTxHash: 'ton_tx_abc123',
  });
  assert.equal(delivered.status, 'delivered');
  assert.equal(delivered.fragmentTxHash, 'ton_tx_abc123');

  assert.throws(() => transitionOrderStatus(delivered, 'pending_payment'));

  const awaiting = transitionOrderStatus(order, 'awaiting_verification', {
    paymentProofNote: 'Chek yuborildi (#9921)',
  });
  assert.equal(awaiting.status, 'awaiting_verification');
  assert.equal(awaiting.paymentProofNote, 'Chek yuborildi (#9921)');

  const rejected = transitionOrderStatus(awaiting, 'failed', {
    errorMessage: "To'lov topilmadi",
  });
  assert.equal(rejected.status, 'failed');
  assert.equal(rejected.errorMessage, "To'lov topilmadi");
});

test('verifyClickSignature validates Click MD5 hash accurately', () => {
  const secretKey = 'secret_click_key';
  const raw = '991' + '32001' + secretKey + 'ORD-1001' + '' + '22700' + '0' + '2026-11-30 12:00:00';
  const signString = crypto.createHash('md5').update(raw).digest('hex');

  assert.equal(
    verifyClickSignature({
      clickTransId: '991',
      serviceId: '32001',
      secretKey,
      merchantTransId: 'ORD-1001',
      amount: '22700',
      action: '0',
      signTime: '2026-11-30 12:00:00',
      signString,
    }),
    true,
  );
  assert.equal(
    verifyClickSignature({
      clickTransId: '991',
      serviceId: '32001',
      secretKey,
      merchantTransId: 'ORD-1001',
      amount: '22700',
      action: '0',
      signTime: '2026-11-30 12:00:00',
      signString: 'invalid_hash',
    }),
    false,
  );
});

test('verifyCryptoBotSignature validates HMAC-SHA256 payload', () => {
  const token = 'crypto_pay_token_123';
  const body = JSON.stringify({ update_type: 'invoice_paid', payload: { invoice_id: 42 } });
  const secret = crypto.createHash('sha256').update(token).digest();
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');

  assert.equal(verifyCryptoBotSignature(body, sig, token), true);
  assert.equal(verifyCryptoBotSignature(body, 'bad_sig', token), false);
});

test('maskSecret hides middle characters safely', () => {
  assert.equal(maskSecret('1234567890:ABCDEFGH'), '1234••••EFGH');
  assert.equal(maskSecret('short'), '••••••••');
  assert.equal(maskSecret(''), '');
});

test('getAvailablePaymentProviders disables Click and Payme when turned off or manual', () => {
  assert.deepEqual(
    getAvailablePaymentProviders({
      paymentMode: 'manual',
      clickEnabled: false,
      paymeEnabled: false,
      cryptobotEnabled: false,
      telegramXtrEnabled: false,
    }),
    ['card'],
  );

  assert.deepEqual(
    getAvailablePaymentProviders({
      paymentMode: 'auto',
      clickEnabled: false,
      paymeEnabled: false,
      cryptobotEnabled: true,
      telegramXtrEnabled: false,
    }),
    ['cryptobot', 'card'],
  );

  assert.equal(
    isPaymentProviderEnabled('click', {
      paymentMode: 'auto',
      clickEnabled: false,
      paymeEnabled: true,
      cryptobotEnabled: false,
      telegramXtrEnabled: false,
    }),
    false,
  );

  assert.deepEqual(
    getAvailablePaymentProviders({
      paymentMode: 'auto',
      clickEnabled: true,
      paymeEnabled: true,
      cryptobotEnabled: false,
      telegramXtrEnabled: false,
    }),
    ['click', 'payme', 'card'],
  );
});

test('parseClickAdminCredentials and parsePaymeAdminCredentials validate inputs', () => {
  assert.deepEqual(parseClickAdminCredentials('32001 18400 click_sec_99'), {
    ok: true,
    serviceId: '32001',
    merchantId: '18400',
    secretKey: 'click_sec_99',
  });
  assert.equal(parseClickAdminCredentials('32001').ok, false);

  assert.deepEqual(parsePaymeAdminCredentials('6500merchant payme_key_123'), {
    ok: true,
    merchantId: '6500merchant',
    secretKey: 'payme_key_123',
  });
  assert.equal(parsePaymeAdminCredentials('only_one').ok, false);
});

