import assert from 'node:assert/strict';
import { test } from 'node:test';
import { derivePassword, safeReturnTo } from './auth.ts';

test('safeReturnTo accepts local paths and rejects external redirects', () => {
  assert.equal(safeReturnTo('/reflect?step=2#report'), '/reflect?step=2#report');
  assert.equal(safeReturnTo('//outside.example/path'), '/');
  assert.equal(safeReturnTo('https://outside.example/path'), '/');
  assert.equal(safeReturnTo('/\\outside.example/path'), '/');
  assert.equal(safeReturnTo('/path\r\nLocation: https://outside.example'), '/');
});

test('password derivation is deterministic per salt and differs across salts', async () => {
  const first = await derivePassword('correct horse battery staple', 'salt-one');
  const repeated = await derivePassword('correct horse battery staple', 'salt-one');
  const otherSalt = await derivePassword('correct horse battery staple', 'salt-two');

  assert.equal(first.length, 64);
  assert.deepEqual(first, repeated);
  assert.notDeepEqual(first, otherSalt);
});
