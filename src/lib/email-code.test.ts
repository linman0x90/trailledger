import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cleanCode, friendlyAuthError, isCompleteCode, looksLikeEmail } from './email-code.ts';

test('looksLikeEmail accepts ordinary addresses and trims', () => {
  assert.equal(looksLikeEmail('pat@example.com'), true);
  assert.equal(looksLikeEmail('  pat.smith+trails@mail.example.org '), true);
});

test('looksLikeEmail rejects incomplete input', () => {
  for (const bad of ['', 'pat', 'pat@', 'pat@example', '@example.com', 'pat smith@example.com']) {
    assert.equal(looksLikeEmail(bad), false, bad);
  }
});

test('cleanCode keeps only digits', () => {
  assert.equal(cleanCode(' 123 456 '), '123456');
  assert.equal(cleanCode('123-456'), '123456');
});

test('isCompleteCode wants 6 to 10 digits', () => {
  assert.equal(isCompleteCode('12345'), false);
  assert.equal(isCompleteCode('123 456'), true);
  assert.equal(isCompleteCode('12345678901'), false);
});

test('friendlyAuthError rewrites known codes and passes others through', () => {
  assert.match(friendlyAuthError('otp_expired', 'Token has expired or is invalid'), /send a new code/);
  assert.match(friendlyAuthError('over_email_send_rate_limit', 'x'), /Wait a minute/);
  assert.equal(friendlyAuthError(undefined, 'Network request failed'), 'Network request failed');
});
