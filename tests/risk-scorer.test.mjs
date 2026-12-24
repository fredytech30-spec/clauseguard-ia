import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_BASELINE_SCORE,
  CATEGORY_METADATA,
  CATEGORY_WEIGHTS,
  CLEAN_BASELINE_SCORE,
  MAX_RISK_SCORE,
  MIN_ACTIVE_SCORE,
  ORDERED_RISK_CATEGORIES,
  computeRiskScore,
  explainRiskBreakdown,
  getDiminishingFactor,
  inferFindingCategory,
  resolveFindingCategory,
  resolveRiskLevel,
  RISK_SCORING_METHODOLOGY_VERSION,
  scoreContractRisk,
} from '../lib/domain/risk-scorer.ts';
import { RISK_CATEGORIES, isRiskCategory } from '../lib/domain/types.ts';
import { PLAYBOOK_RULES } from '../lib/playbooks.ts';

function makeFinding(overrides = {}) {
  return {
    id: overrides.id ?? 'f-1',
    severity: overrides.severity ?? 'MEDIUM',
    category: overrides.category,
    title: overrides.title ?? 'Clause de test',
    articleRef: overrides.articleRef ?? 'Article 1',
    page: overrides.page ?? 1,
    paragraph: overrides.paragraph ?? 1,
    exactQuote: overrides.exactQuote ?? 'Extrait exact de clause.',
    verifiedQuote: overrides.verifiedQuote ?? true,
    plainImpact: overrides.plainImpact ?? 'Impact standard.',
    financialExposure: overrides.financialExposure ?? '1 000 €',
    suggestedRedline: overrides.suggestedRedline ?? 'Formulation équilibrée.',
    isMissingClause: overrides.isMissingClause ?? false,
  };
}

test('PLAYBOOK_RULES assign valid RiskCategory values covering all 6 legal categories', () => {
  const covered = new Set();
  assert.ok(PLAYBOOK_RULES.length >= 14);

  for (const rule of PLAYBOOK_RULES) {
    assert.equal(
      isRiskCategory(rule.category),
      true,
      `Playbook rule "${rule.id}" must have a valid RiskCategory`
    );
    covered.add(rule.category);
  }

  for (const category of RISK_CATEGORIES) {
    assert.ok(covered.has(category), `Category "${category}" must be covered by PLAYBOOK_RULES`);
    assert.ok(CATEGORY_WEIGHTS[category] > 0);
    assert.ok(CATEGORY_METADATA[category].label.fr.length > 0);
    assert.ok(CATEGORY_METADATA[category].label.en.length > 0);
  }
});

test('scoreContractRisk returns clean baseline (14) and zeroed category shares for empty findings', () => {
  const breakdown = scoreContractRisk([]);

  assert.equal(breakdown.overallScore, CLEAN_BASELINE_SCORE);
  assert.equal(breakdown.baselineScore, CLEAN_BASELINE_SCORE);
  assert.equal(breakdown.rawPenaltyPoints, 0);
  assert.equal(breakdown.clamped, false);
  assert.equal(breakdown.riskLevel, 'LOW');
  assert.equal(breakdown.categories.length, 6);
  assert.equal(breakdown.topDrivers.length, 0);

  const weightSum = breakdown.categories.reduce((acc, c) => acc + c.weightSharePct, 0);
  assert.equal(weightSum, 100);
  for (const cat of breakdown.categories) {
    assert.equal(cat.score, 0);
    assert.equal(cat.contributionPoints, 0);
    assert.equal(cat.contributionSharePct, 0);
    assert.equal(cat.findingCount, 0);
    assert.equal(cat.topDriverTitle, null);
  }
});

test('scoreContractRisk weights liability and IP higher than confidentiality at equal severity', () => {
  const liabilityScore = computeRiskScore([
    makeFinding({ id: 'liab', severity: 'CRITICAL', category: 'liability' }),
  ]);
  const ipScore = computeRiskScore([
    makeFinding({ id: 'ip', severity: 'CRITICAL', category: 'ip' }),
  ]);
  const confidentialityScore = computeRiskScore([
    makeFinding({ id: 'conf', severity: 'CRITICAL', category: 'confidentiality' }),
  ]);

  assert.ok(liabilityScore > ipScore, 'Liability should outweigh IP');
  assert.ok(ipScore > confidentialityScore, 'IP should outweigh confidentiality');
  assert.ok(liabilityScore >= 40, 'A single CRITICAL finding should reach at least MEDIUM risk');
});

test('scoreContractRisk applies diminishing returns within the same category and is order-invariant', () => {
  assert.equal(getDiminishingFactor(0), 1.0);
  assert.equal(getDiminishingFactor(1), 0.65);
  assert.equal(getDiminishingFactor(2), 0.4);
  assert.equal(getDiminishingFactor(5), 0.4);

  const f1 = makeFinding({
    id: 'pay-1',
    severity: 'MEDIUM',
    category: 'payment',
    title: 'Net-90',
    page: 1,
    paragraph: 2,
  });
  const f2 = makeFinding({
    id: 'pay-2',
    severity: 'MEDIUM',
    category: 'payment',
    title: 'Retenue forfaitaire',
    page: 2,
    paragraph: 1,
  });
  const f3 = makeFinding({
    id: 'liab-1',
    severity: 'CRITICAL',
    category: 'liability',
    title: 'Responsabilité illimitée',
    page: 1,
    paragraph: 4,
  });

  const forward = scoreContractRisk([f1, f2, f3]);
  const reversed = scoreContractRisk([f3, f2, f1]);

  assert.deepEqual(forward, reversed, 'Risk breakdown must be invariant to finding array order');
  assert.equal(forward.baselineScore, ACTIVE_BASELINE_SCORE);
  assert.equal(forward.riskLevel, resolveRiskLevel(forward.overallScore));

  const shareSum = forward.categories.reduce((acc, c) => acc + c.contributionSharePct, 0);
  assert.equal(shareSum, 100, 'Active category contribution shares must sum to 100%');

  const paymentCat = forward.categories.find((c) => c.category === 'payment');
  assert.ok(paymentCat);
  assert.equal(paymentCat.findingCount, 2);
  assert.equal(paymentCat.mediumCount, 2);
  // 12 * 1.1 * 1.0 (=13.2) + 12 * 1.1 * 0.65 (=8.6) = 21.8
  assert.equal(paymentCat.contributionPoints, 21.8);
});

test('scoreContractRisk clamps extreme multi-critical contracts cleanly at MAX_RISK_SCORE', () => {
  const manyFindings = ORDERED_RISK_CATEGORIES.map((category, idx) =>
    makeFinding({
      id: `crit-${idx}`,
      severity: 'CRITICAL',
      category,
      title: `Risque critique ${category}`,
    })
  );

  const breakdown = scoreContractRisk(manyFindings);
  assert.equal(breakdown.overallScore, MAX_RISK_SCORE);
  assert.equal(breakdown.clamped, true);
  assert.equal(breakdown.riskLevel, 'HIGH');
  assert.ok(breakdown.rawPenaltyPoints > MAX_RISK_SCORE);
});

test('inferFindingCategory and resolveFindingCategory classify uncategorized AI findings accurately', () => {
  assert.equal(
    resolveFindingCategory({
      category: 'termination',
      title: 'Cession de propriété intellectuelle',
    }),
    'termination'
  );
  assert.equal(
    resolveFindingCategory({
      category: 'invalid-category',
      title: 'Cession de propriété intellectuelle',
    }),
    'ip'
  );

  assert.equal(
    inferFindingCategory({
      title: 'Cession de propriété intellectuelle avant paiement',
      articleRef: 'Article 3',
    }),
    'ip'
  );
  assert.equal(
    inferFindingCategory({
      title: 'Unlimited liability and consequential damages',
      articleRef: 'Liability',
    }),
    'liability'
  );
  assert.equal(
    inferFindingCategory({
      title: 'Retenue forfaitaire sur dépôt de garantie',
      articleRef: 'Security Deposit',
    }),
    'payment'
  );
  assert.equal(
    inferFindingCategory({
      title: 'Résiliation sans préavis ni kill-fee',
      articleRef: 'Durée',
    }),
    'termination'
  );
  assert.equal(
    inferFindingCategory({
      title: 'Perpetual confidentiality covenant',
      articleRef: 'NDA',
    }),
    'confidentiality'
  );
  assert.equal(
    inferFindingCategory({
      title: 'Non-concurrence 24 mois sans contrepartie',
      articleRef: 'Clause restrictive',
    }),
    'compliance'
  );
  assert.equal(
    resolveFindingCategory({
      category: 'unknown-category',
      title: 'Indemnité de résiliation sans préavis',
    }),
    'termination'
  );
  assert.equal(
    inferFindingCategory({
      title: 'Clause diverse',
      articleRef: 'Divers',
      plainImpact: 'Aucun mot-clé spécifique.',
    }),
    'compliance'
  );
});

test('scoreContractRisk keeps single INFO finding in LOW band with bounded category score', () => {
  const breakdown = scoreContractRisk([
    makeFinding({
      id: 'info-1',
      severity: 'INFO',
      category: 'payment',
      title: 'Plafond de révisions recommandé',
    }),
  ]);

  assert.equal(breakdown.riskLevel, 'LOW');
  assert.ok(breakdown.overallScore < 40);
  const payment = breakdown.categories.find((c) => c.category === 'payment');
  assert.ok(payment);
  assert.equal(payment.infoCount, 1);
  assert.equal(payment.contributionSharePct, 100);
});

test('explainRiskBreakdown produces concise localized FR and EN driver summaries', () => {
  const emptyFr = explainRiskBreakdown(scoreContractRisk([]), 'fr');
  const emptyEn = explainRiskBreakdown(scoreContractRisk([]), 'en');
  assert.match(emptyFr[0], /14\/100/);
  assert.match(emptyEn[0], /14\/100/);

  const active = scoreContractRisk([
    makeFinding({ id: 'a', severity: 'CRITICAL', category: 'liability', title: 'Unlimited liability' }),
    makeFinding({ id: 'b', severity: 'MEDIUM', category: 'payment', title: 'Net-90' }),
  ]);

  const frLines = explainRiskBreakdown(active, 'fr');
  const enLines = explainRiskBreakdown(active, 'en');
  assert.equal(frLines.length, 2);
  assert.equal(enLines.length, 2);
  assert.match(frLines[0], /Responsabilité/);
  assert.match(enLines[0], /Liability/);
});

test('explainRiskBreakdown limits summary to top 3 active categories and handles fallback classification', () => {
  assert.equal(resolveFindingCategory({ title: 'Clause diverse sans mot-clé' }), 'compliance');
  assert.equal(resolveFindingCategory({}), 'compliance');

  const multiCategory = scoreContractRisk([
    makeFinding({ id: 'c1', severity: 'CRITICAL', category: 'liability' }),
    makeFinding({ id: 'c2', severity: 'CRITICAL', category: 'ip' }),
    makeFinding({ id: 'c3', severity: 'MEDIUM', category: 'payment' }),
    makeFinding({ id: 'c4', severity: 'INFO', category: 'confidentiality' }),
  ]);

  assert.equal(multiCategory.methodologyVersion, RISK_SCORING_METHODOLOGY_VERSION);
  assert.equal(explainRiskBreakdown(multiCategory, 'fr').length, 3);
  assert.equal(explainRiskBreakdown(multiCategory, 'en').length, 3);

  const infoOnly = scoreContractRisk([
    makeFinding({ id: 'i1', severity: 'INFO', category: 'confidentiality' }),
  ]);
  assert.ok(infoOnly.overallScore >= MIN_ACTIVE_SCORE);
  assert.equal(infoOnly.riskLevel, 'LOW');
});

test('audit-orchestrator delegates scoring to weighted risk-scorer and populates riskBreakdown', () => {
  const orchestratorPath = path.resolve(process.cwd(), 'lib/services/audit-orchestrator.ts');
  const enginePath = path.resolve(process.cwd(), 'lib/analyzer-engine.ts');
  const orchestratorSource = fs.readFileSync(orchestratorPath, 'utf8');
  const engineSource = fs.readFileSync(enginePath, 'utf8');

  assert.match(orchestratorSource, /from ['"]\.\.\/domain\/risk-scorer['"]/);
  assert.match(orchestratorSource, /scoreContractRisk\(/);
  assert.match(orchestratorSource, /resolveFindingCategory\(/);
  assert.match(orchestratorSource, /riskBreakdown/);
  assert.doesNotMatch(orchestratorSource, /function computeRiskScore\(/);
  assert.match(engineSource, /from ['"]\.\/services\/audit-orchestrator['"]/);
});
