import test from 'node:test';
import assert from 'node:assert/strict';
import { redactPii, restorePii } from '../lib/pii-redactor.ts';

test('redactPii handles empty input cleanly', () => {
  const empty = redactPii('');
  assert.deepEqual(empty, {
    redactedText: '',
    count: 0,
    tokens: {},
  });
});

test('redactPii masks IBAN, EMAIL, NIR, SSN, and PHONE with deterministic token mapping', () => {
  const source = [
    'Client: jean.dupont@acme-legal.fr (tel: +33 6 12 34 56 78, backup: 01 42 68 55 00).',
    'US contact: (415) 555-0199, SSN 123-45-6789.',
    'Virement sur IBAN FR76 3000 6000 0112 3456 7890 189.',
    'Identifiant NIR: 1 85 07 75 114 222 45 et Corse 2 90 03 2A 012 345 12.',
    'Copie envoyée à jean.dupont@acme-legal.fr.',
  ].join('\n');

  const result = redactPii(source);

  assert.equal(result.count, 9);
  assert.doesNotMatch(result.redactedText, /jean\.dupont@acme-legal\.fr/);
  assert.doesNotMatch(result.redactedText, /FR76 3000 6000 0112 3456 7890 189/);
  assert.doesNotMatch(result.redactedText, /123-45-6789/);
  assert.doesNotMatch(result.redactedText, /\+33 6 12 34 56 78/);
  assert.doesNotMatch(result.redactedText, /01 42 68 55 00/);
  assert.doesNotMatch(result.redactedText, /\(415\) 555-0199/);
  assert.doesNotMatch(result.redactedText, /1 85 07 75 114 222 45/);
  assert.doesNotMatch(result.redactedText, /2 90 03 2A 012 345 12/);

  // Duplicate email reuses [REDACTED_EMAIL_1]
  const emailOccurrences = result.redactedText.match(/\[REDACTED_EMAIL_1\]/g) ?? [];
  assert.equal(emailOccurrences.length, 2);
  assert.equal(result.tokens['[REDACTED_EMAIL_1]'], 'jean.dupont@acme-legal.fr');
  assert.equal(result.tokens['[REDACTED_IBAN_1]'], 'FR76 3000 6000 0112 3456 7890 189');
  assert.equal(result.tokens['[REDACTED_SSN_1]'], '123-45-6789');
  assert.ok(result.tokens['[REDACTED_NIR_1]']);
  assert.ok(result.tokens['[REDACTED_NIR_2]']);
  assert.ok(result.tokens['[REDACTED_PHONE_1]']);

  // Lossless round-trip restoration
  const restored = restorePii(result.redactedText, result.tokens);
  assert.equal(restored, source);
});

test('redactPii preserves legal figures/articles and does not double-redact existing tokens', () => {
  const contractText =
    'Article 7 — Montant forfaitaire de 12 000 € HT payable à 30 jours. Contact [REDACTED_EMAIL_1].';
  const first = redactPii(contractText);

  assert.equal(first.count, 0);
  assert.equal(first.redactedText, contractText);
  assert.deepEqual(first.tokens, {});
});

test('restorePii safely handles empty text, empty token maps, and special replacement chars', () => {
  assert.equal(restorePii('', { '[REDACTED_EMAIL_1]': 'a@b.fr' }), '');
  assert.equal(restorePii('plain text', {}), 'plain text');

  const restored = restorePii('Contact [REDACTED_EMAIL_1] ($&)', {
    '[REDACTED_EMAIL_1]': 'ops+$$@example.com',
  });
  assert.equal(restored, 'Contact ops+$$@example.com ($&)');
});
