import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCommandItems,
  filterAndRankCommands,
  getNextActiveIndex,
  groupCommandsByCategory,
  normalizeQuery,
} from '../lib/domain/command-palette.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

function makeSampleReport(overrides = {}) {
  return {
    id: 'rep-1',
    fileName: 'MSA_Acme_2026.pdf',
    contractType: 'freelance',
    userRole: 'freelancer',
    riskScore: 76,
    summaryPoints: ['Unlimited liability exposure'],
    financialHeadline: '25 000 €',
    paragraphs: [
      { page: 1, paragraph: 1, text: 'Article 4 - Responsabilité illimitée.' },
    ],
    findings: [
      {
        id: 'f-1',
        severity: 'CRITICAL',
        title: 'Responsabilité financière illimitée',
        articleRef: 'Art. 4.2',
        page: 1,
        paragraph: 1,
        exactQuote: 'Le Prestataire assume toute responsabilité sans plafond.',
        verifiedQuote: true,
        plainImpact: 'Expose tout votre patrimoine professionnel et personnel.',
        financialExposure: 'Illimitée',
        suggestedRedline: 'Plafonner au montant des honoraires perçus sur 12 mois.',
      },
      {
        id: 'f-2',
        severity: 'MEDIUM',
        title: 'Délai de paiement à 60 jours fin de mois',
        articleRef: 'Art. 6.1',
        page: 2,
        paragraph: 3,
        exactQuote: 'Paiement à 60 jours fin de mois.',
        verifiedQuote: true,
        plainImpact: 'Tension de trésorerie importante.',
        financialExposure: '8 400 €',
        suggestedRedline: 'Paiement à 30 jours date de facture.',
      },
      {
        id: 'f-3',
        severity: 'INFO',
        title: 'Confidentialité mutuelle équilibrée',
        articleRef: 'Art. 9',
        page: 3,
        paragraph: 1,
        exactQuote: 'Obligation réciproque de 24 mois.',
        verifiedQuote: true,
        plainImpact: 'Clause standard conforme aux pratiques du marché.',
        financialExposure: '0 €',
        suggestedRedline: 'Aucune modification requise.',
      },
    ],
    zeroRetention: false,
    piiRedactedCount: 2,
    analyzedAt: '2026-12-22T18:00:00.000Z',
    mode: 'deterministic',
    ...overrides,
  };
}

test('normalizeQuery strips diacritics, lowercases, and collapses whitespace', () => {
  assert.equal(normalizeQuery('  Négociation   Illimitée  '), 'negociation illimitee');
  assert.equal(normalizeQuery('Confidentialité'), 'confidentialite');
});

test('filterAndRankCommands ranks title prefix matches ahead of keyword matches and handles multi-token queries', () => {
  const report = makeSampleReport();
  const items = buildCommandItems({
    lang: 'fr',
    activeTab: 'audit',
    currentReport: report,
    history: [report],
    credits: 3,
    zeroRetentionDefault: true,
  });

  const liabilityResults = filterAndRankCommands(items, 'responsabilite');
  assert.ok(liabilityResults.length >= 1);
  assert.equal(liabilityResults[0].id, 'finding-f-1');

  const multiToken = filterAndRankCommands(items, 'art. 6.1 tresorerie');
  assert.equal(multiToken.length, 1);
  assert.equal(multiToken[0].id, 'finding-f-2');

  const none = filterAndRankCommands(items, 'clause_inexistante_xyz');
  assert.deepEqual(none, []);
});

test('groupCommandsByCategory preserves stable category order and omits empty groups', () => {
  const items = buildCommandItems({
    lang: 'en',
    activeTab: 'landing',
    currentReport: null,
    history: [],
    credits: 2,
    zeroRetentionDefault: false,
  });

  const groups = groupCommandsByCategory(items);
  assert.deepEqual(
    groups.map((g) => g.category),
    ['actions', 'navigation']
  );
  assert.ok(!items.some((i) => i.category === 'clauses'));
  assert.ok(!items.some((i) => i.targetType === 'print'));
});

test('getNextActiveIndex wraps cleanly forward and backward and returns -1 when empty', () => {
  assert.equal(getNextActiveIndex(0, 1, 5), 1);
  assert.equal(getNextActiveIndex(4, 1, 5), 0);
  assert.equal(getNextActiveIndex(0, -1, 5), 4);
  assert.equal(getNextActiveIndex(-1, 1, 5), 0);
  assert.equal(getNextActiveIndex(-1, -1, 5), 4);
  assert.equal(getNextActiveIndex(0, 1, 0), -1);
});

test('CommandPalette.tsx enforces accessible dialog, combobox/listbox semantics, focus trap, and Escape close', () => {
  const src = fs.readFileSync(path.join(ROOT, 'components/CommandPalette.tsx'), 'utf8');
  assert.match(src, /role="dialog"/);
  assert.match(src, /aria-modal="true"/);
  assert.match(src, /role="combobox"/);
  assert.match(src, /role="listbox"/);
  assert.match(src, /role="option"/);
  assert.match(src, /aria-activedescendant=/);
  assert.match(src, /event\.key === 'Tab'/);
  assert.match(src, /event\.key === 'Escape'/);
});
