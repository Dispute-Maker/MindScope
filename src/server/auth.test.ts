import assert from 'node:assert/strict';
import { test } from 'node:test';
import { derivePassword, normalizeGoogleAvatarUrl, safeReturnTo } from './auth.ts';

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

test('normalizeGoogleAvatarUrl permits trusted Google HTTPS avatars and rejects unsafe URLs', () => {
  assert.equal(
    normalizeGoogleAvatarUrl('https://lh3.googleusercontent.com/a/example-avatar=s96-c'),
    'https://lh3.googleusercontent.com/a/example-avatar=s96-c'
  );
  assert.equal(
    normalizeGoogleAvatarUrl('https://yt3.ggpht.com/example-photo'),
    'https://yt3.ggpht.com/example-photo'
  );
  assert.equal(normalizeGoogleAvatarUrl('http://lh3.googleusercontent.com/a/insecure'), null);
  assert.equal(normalizeGoogleAvatarUrl('https://evil.example/avatar.png'), null);
  assert.equal(normalizeGoogleAvatarUrl('https://googleusercontent.com.evil.example/a'), null);
  assert.equal(normalizeGoogleAvatarUrl('javascript:alert(1)'), null);
  assert.equal(normalizeGoogleAvatarUrl('data:image/png;base64,abc'), null);
  assert.equal(normalizeGoogleAvatarUrl('https://user:pass@lh3.googleusercontent.com/a/x'), null);
  assert.equal(normalizeGoogleAvatarUrl(`https://lh3.googleusercontent.com/${'a'.repeat(1000)}`), null);
  assert.equal(normalizeGoogleAvatarUrl(''), null);
  assert.equal(normalizeGoogleAvatarUrl(null), null);
});
