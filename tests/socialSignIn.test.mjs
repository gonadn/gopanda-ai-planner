// node --test (Node 24 runs the TypeScript module directly by stripping its types).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSocialReturn, registrationUrl, signInButtons, socialErrorKey } from '../src/auth/socialSignInRules.ts';

const ios = { appleNativeAvailable: true, isAndroid: false };
const android = { appleNativeAvailable: false, isAndroid: true };

test('without settings the screen keeps today\'s buttons', () => {
  assert.deepEqual(signInButtons(undefined, ios), { password: true, google: true, apple: 'native', vipps: false });
  assert.deepEqual(signInButtons(undefined, android), { password: true, google: true, apple: null, vipps: false });
});

test('admin switches decide the buttons; Apple uses the browser on Android', () => {
  const all = { 'signin.password': true, 'signin.google': true, 'signin.apple': true, 'signin.vipps': true };
  assert.deepEqual(signInButtons(all, android), { password: true, google: true, apple: 'browser', vipps: true });
  assert.deepEqual(signInButtons(all, ios).apple, 'native');
  const vippsOnly = { 'signin.password': false, 'signin.google': false, 'signin.apple': false, 'signin.vipps': true };
  assert.deepEqual(signInButtons(vippsOnly, ios), { password: false, google: false, apple: null, vipps: true });
});

test('the browser return URL gives a one-time code or an error code, nothing else', () => {
  const prefix = 'gopanda-test://auth/social';
  const code = 'A'.repeat(43);
  assert.deepEqual(parseSocialReturn(`${prefix}?code=${code}`, prefix), { code });
  assert.deepEqual(parseSocialReturn(`${prefix}?error=not_registered`, prefix), { error: 'not_registered' });
  assert.deepEqual(parseSocialReturn(`${prefix}?error=%3Cscript%3E`, prefix), { error: 'customer_request_failed' });
  assert.equal(parseSocialReturn(`gopanda://auth/social?code=${code}`, prefix), null);
  assert.equal(parseSocialReturn(`${prefix}?code=short`, prefix), null);
  assert.equal(parseSocialReturn(prefix, prefix), null);
});

test('server refusals map to explained texts; others pass through', () => {
  assert.equal(socialErrorKey('not_registered'), 'social_not_registered');
  assert.equal(socialErrorKey('method_disabled'), 'social_method_disabled');
  assert.equal(socialErrorKey('customer_request_failed'), 'customer_request_failed');
});

test('registration opens the website for the build\'s environment', () => {
  assert.equal(registrationUrl('preview'), 'https://testweb.gopanda.no/auth/register');
  assert.equal(registrationUrl('production'), 'https://gopanda.no/auth/register');
  assert.equal(registrationUrl('preview', 'https://example.no/'), 'https://example.no/auth/register');
});
