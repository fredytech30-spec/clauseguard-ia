import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildV2ContractText,
  computeContractRedlineComparison,
  computeWordDiff,
  tokenizeWords,
} from '../lib/domain/diff-engine.ts';

function reconstructOriginal(tokens) {
  return tokens
    .filter((t) => t.op !== 'insert')
    .map((t) => t.text)
    .join('');
}

function reconstructProposed(tokens) {
  return tokens
    .filter((t) => t.op !== 'delete')
    .map((t) => t.text)
    .join('');
}

test('tokenizeWords preserves accents, punctuation, and whitespace losslessly', () => {
  const sample = 'Article 7 — Cession intégrale de propriété intellectuelle (100 %).';
  const tokens = tokenizeWords(sample);
  assert.equal(tokens.join(''), sample);
  assert.ok(tokens.includes('intégrale'));
  assert.ok(tokens.includes('100'));
});

test('computeWordDiff handles identical texts with zero added/removed words', () => {
  const text = 'Le paiement intervient à 30 jours nets.';
  const result = computeWordDiff(text, text);

  assert.equal(result.tokens.length, 1);
  assert.equal(result.tokens[0].op, 'equal');
  assert.equal(result.stats.addedWords, 0);
  assert.equal(result.stats.removedWords, 0);
  assert.equal(result.stats.unchangedWords, 7);
  assert.equal(result.stats.changeRatio, 0);
});

test('computeWordDiff computes minimal LCS diff and reconstructs both sides losslessly', () => {
  const v1 = 'Le règlement des factures intervient sous 90 jours fin de mois sans pénalités.';
  const v2 = 'Le règlement des factures intervient sous 30 jours nets avec pénalités légales.';

  const result = computeWordDiff(v1, v2);

  assert.equal(reconstructOriginal(result.tokens), v1);
  assert.equal(reconstructProposed(result.tokens), v2);
  assert.ok(result.tokens.some((t) => t.op === 'delete' && t.text.includes('90')));
  assert.ok(result.tokens.some((t) => t.op === 'insert' && t.text.includes('30')));
  assert.ok(result.stats.unchangedWords >= 6);
  assert.ok(result.stats.addedWords > 0);
  assert.ok(result.stats.removedWords > 0);
  assert.ok(result.stats.changeRatio > 0 && result.stats.changeRatio < 1);
});

test('computeWordDiff handles missing clause (empty originalText) cleanly', () => {
  const proposed = 'La responsabilité totale est plafonnée aux montants encaissés.';
  const result = computeWordDiff('', proposed);

  assert.equal(reconstructOriginal(result.tokens), '');
  assert.equal(reconstructProposed(result.tokens), proposed);
  assert.equal(result.stats.removedWords, 0);
  assert.equal(result.stats.unchangedWords, 0);
  assert.equal(result.stats.addedWords, 8);
  assert.equal(result.stats.changeRatio, 1);
});

test('computeContractRedlineComparison calculates projected V2 score delta and word telemetry', () => {
  const report = {
    id: 'rep-1',
    fileName: 'msa_freelance.pdf',
    contractType: 'freelance',
    userRole: 'freelancer',
    riskScore: 76,
    summaryPoints: ['Responsabilité illimitée détectée.'],
    financialHeadline: 'Exposition non plafonnée',
    paragraphs: [
      {
        page: 1,
        paragraph: 1,
        text: 'Article 5 — Le Prestataire assume une responsabilité illimitée.',
      },
      {
        page: 1,
        paragraph: 2,
        text: 'Article 6 — Paiement à 90 jours fin de mois.',
      },
    ],
    findings: [
      {
        id: 'f-crit',
        severity: 'CRITICAL',
        title: 'Responsabilité illimitée',
        articleRef: 'Article 5',
        page: 1,
        paragraph: 1,
        exactQuote: 'Le Prestataire assume une responsabilité illimitée.',
        verifiedQuote: true,
        plainImpact: 'Risque patrimonial majeur.',
        financialExposure: 'Illimitée',
        suggestedRedline: 'La responsabilité du Prestataire est plafonnée aux sommes encaissées.',
      },
      {
        id: 'f-med',
        severity: 'MEDIUM',
        title: 'Délai de paiement 90 jours',
        articleRef: 'Article 6',
        page: 1,
        paragraph: 2,
        exactQuote: 'Paiement à 90 jours fin de mois.',
        verifiedQuote: true,
        plainImpact: 'Tension de trésorerie.',
        financialExposure: 'Trésorerie 3 mois',
        suggestedRedline: 'Paiement à 30 jours nets date de facture.',
      },
      {
        id: 'f-info',
        severity: 'INFO',
        title: 'Confidentialité standard',
        articleRef: 'Article 8',
        page: 2,
        paragraph: 1,
        exactQuote: 'Obligation de confidentialité réciproque de 3 ans.',
        verifiedQuote: true,
        plainImpact: 'Conforme au marché.',
        financialExposure: 'Faible',
        suggestedRedline: 'Obligation de confidentialité réciproque de 3 ans.',
      },
    ],
    zeroRetention: true,
    piiRedactedCount: 2,
    analyzedAt: '2026-12-23T09:00:00.000Z',
    mode: 'deterministic',
  };

  const noneApplied = computeContractRedlineComparison(report, []);
  assert.equal(noneApplied.beforeScore, 76);
  assert.equal(noneApplied.afterScore, 76);
  assert.equal(noneApplied.scoreDelta, 0);
  assert.equal(noneApplied.appliedCount, 0);

  const critApplied = computeContractRedlineComparison(report, ['f-crit']);
  assert.equal(critApplied.appliedCount, 1);
  assert.ok(critApplied.scoreDelta < 0, 'Applying CRITICAL redline must reduce risk score');
  assert.equal(critApplied.afterScore, 76 + critApplied.scoreDelta);
  assert.ok(critApplied.totalAddedWords > 0);
  assert.ok(critApplied.totalRemovedWords > 0);

  const bothApplied = computeContractRedlineComparison(report, ['f-crit', 'f-med']);
  assert.ok(
    bothApplied.afterScore < critApplied.afterScore,
    'Applying both CRITICAL and MEDIUM redlines must further reduce risk score'
  );
  assert.equal(bothApplied.totalEligibleCount, 2);

  // V2 text synthesis replaces applied clauses cleanly
  const v2Text = buildV2ContractText(report, ['f-crit']);
  assert.ok(v2Text.includes('plafonnée aux sommes encaissées'));
  assert.ok(!v2Text.includes('responsabilité illimitée'));
  assert.ok(v2Text.includes('Paiement à 90 jours fin de mois.'));
});
