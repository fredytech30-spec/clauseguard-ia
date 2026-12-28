import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCategoryTelemetryRows,
  buildMethodologySummary,
  filterFindings,
  resolveReportRiskBreakdown,
  scoreContractRisk,
} from '../lib/domain/risk-scorer.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeSampleFindings() {
  return [
    {
      id: 'f-liab',
      severity: 'CRITICAL',
      category: 'liability',
      title: 'Responsabilité illimitée',
      articleRef: 'Art. 8',
      page: 2,
      paragraph: 1,
      exactQuote: 'La responsabilité est illimitée.',
      verifiedQuote: true,
      plainImpact: 'Exposition totale.',
      financialExposure: 'Illimitée',
      suggestedRedline: 'Plafonner aux honoraires perçus.',
    },
    {
      id: 'f-pay',
      severity: 'MEDIUM',
      category: 'payment',
      title: 'Paiement à 60 jours fin de mois',
      articleRef: 'Art. 5',
      page: 1,
      paragraph: 3,
      exactQuote: 'Paiement sous 60 jours fin de mois.',
      verifiedQuote: true,
      plainImpact: 'Tension de trésorerie.',
      financialExposure: '6 000 €',
      suggestedRedline: 'Paiement à 30 jours nets.',
    },
    {
      id: 'f-conf',
      severity: 'INFO',
      title: 'Clause de confidentialité standard',
      articleRef: 'Art. 11',
      page: 3,
      paragraph: 2,
      exactQuote: 'Confidentialité mutuelle pendant 2 ans.',
      verifiedQuote: true,
      plainImpact: 'Clause équilibrée.',
      financialExposure: '0 €',
      suggestedRedline: 'Aucune modification.',
    },
  ];
}

test('resolveReportRiskBreakdown preserves valid breakdown and computes fallback for legacy reports', () => {
  const findings = makeSampleFindings();
  const computed = scoreContractRisk(findings);

  assert.equal(
    resolveReportRiskBreakdown({ findings, riskBreakdown: computed }),
    computed,
    'Should reuse existing 6-category breakdown without recomputation'
  );

  const fallback = resolveReportRiskBreakdown({ findings });
  assert.equal(fallback.categories.length, 6);
  assert.equal(fallback.overallScore, computed.overallScore);
  assert.equal(fallback.topDrivers.length, 3);
  assert.equal(fallback.topDrivers[0].findingId, 'f-liab');
});

test('filterFindings combines severity tab and inferred/explicit category filters', () => {
  const findings = makeSampleFindings();

  assert.equal(filterFindings(findings, 'ALL', 'ALL').length, 3);
  assert.deepEqual(
    filterFindings(findings, 'ALL', 'liability').map((f) => f.id),
    ['f-liab']
  );
  // 'f-conf' has no explicit category field and must be inferred as 'confidentiality'
  assert.deepEqual(
    filterFindings(findings, 'INFO', 'confidentiality').map((f) => f.id),
    ['f-conf']
  );
  assert.deepEqual(
    filterFindings(findings, 'CRITICAL', 'payment'),
    [],
    'Combined mismatch returns empty list'
  );
});

test('RiskTelemetryPanel and ScoreMethodologyDrawer enforce WCAG 2.1 AA, focus trap, and wiring', () => {
  const panelSource = read('components/RiskTelemetryPanel.tsx');
  const workspaceSource = read('components/AuditWorkspace.tsx');
  const cssSource = read('app/globals.css');

  // Interactive category filter buttons & aria-pressed state
  assert.match(panelSource, /export function RiskTelemetryPanel\(/);
  assert.match(panelSource, /export function ScoreMethodologyDrawer\(/);
  assert.match(panelSource, /aria-pressed=\{isSelected\}/);
  assert.match(panelSource, /aria-haspopup="dialog"/);

  // Accessible slide-over drawer with Escape, Tab focus trap, and body scroll-lock
  assert.match(panelSource, /role="dialog"/);
  assert.match(panelSource, /aria-modal="true"/);
  assert.match(panelSource, /event\.key === 'Escape'/);
  assert.match(panelSource, /event\.key === 'Tab'/);
  assert.match(panelSource, /document\.body\.style\.overflow = 'hidden'/);
  assert.match(panelSource, /tabular-nums/);

  // Integration in AuditWorkspace
  assert.match(workspaceSource, /<RiskTelemetryPanel/);
  assert.match(workspaceSource, /<ScoreMethodologyDrawer/);
  assert.match(workspaceSource, /resolveReportRiskBreakdown\(report\)/);
  assert.match(workspaceSource, /filterFindings\(report\.findings,\s*activeFilter,\s*activeCategory\)/);

  // Reduced-motion support for drawer entrance
  assert.match(cssSource, /\.animate-drawer-enter/);
  assert.match(cssSource, /180ms/);
  assert.match(cssSource, /\.animate-drawer-enter\s*\{\s*animation:\s*none;/);
});

test('buildCategoryTelemetryRows orders 6 legal categories with tones and localized labels', () => {
  const breakdown = scoreContractRisk(makeSampleFindings());
  const frRows = buildCategoryTelemetryRows(breakdown, 'fr');
  const enRows = buildCategoryTelemetryRows(breakdown, 'en');

  assert.equal(frRows.length, 6);
  assert.equal(enRows.length, 6);

  const liabilityRow = frRows.find((r) => r.category === 'liability');
  const paymentRow = frRows.find((r) => r.category === 'payment');
  const confRow = frRows.find((r) => r.category === 'confidentiality');
  const ipRow = frRows.find((r) => r.category === 'ip');

  assert.ok(liabilityRow && paymentRow && confRow && ipRow);
  assert.equal(liabilityRow.tone, 'critical');
  assert.equal(liabilityRow.isActive, true);
  assert.equal(paymentRow.tone, 'caution');
  assert.equal(confRow.tone, 'safe');
  assert.equal(ipRow.tone, 'neutral');
  assert.equal(ipRow.isActive, false);

  assert.equal(
    frRows.reduce((sum, r) => sum + r.contributionSharePct, 0),
    100
  );
  assert.notEqual(liabilityRow.label, enRows.find((r) => r.category === 'liability')?.label);
});

test('buildMethodologySummary computes live formula parameters and empty-contract baseline', () => {
  const activeBreakdown = scoreContractRisk(makeSampleFindings());
  const activeSummary = buildMethodologySummary(activeBreakdown, 'fr');

  assert.equal(activeSummary.hasFindings, true);
  assert.equal(activeSummary.baselineScore, 12);
  assert.equal(activeSummary.categoryWeights.length, 6);
  assert.equal(activeSummary.diminishingSchedule.length, 3);
  assert.equal(activeSummary.diminishingSchedule[0].multiplier, 1);
  assert.equal(activeSummary.diminishingSchedule[1].multiplier, 0.65);
  assert.equal(activeSummary.diminishingSchedule[2].multiplier, 0.4);
  assert.equal(
    activeSummary.unclampedScore,
    Math.round(activeSummary.baselineScore + activeSummary.rawPenaltyPoints)
  );

  const cleanBreakdown = scoreContractRisk([]);
  const cleanSummary = buildMethodologySummary(cleanBreakdown, 'en');
  assert.equal(cleanSummary.hasFindings, false);
  assert.equal(cleanSummary.overallScore, 14);
  assert.equal(cleanSummary.rawPenaltyPoints, 0);
});
