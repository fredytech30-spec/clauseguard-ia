import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const targetBase = path.join(REPO_ROOT, specifier.slice(2));
      const tsPath = `${targetBase}.ts`;
      if (fs.existsSync(tsPath)) {
        return nextResolve(pathToFileURL(tsPath).href, context);
      }
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const tsUrl = new URL(`${specifier}.ts`, context.parentURL);
      if (fs.existsSync(fileURLToPath(tsUrl))) {
        return nextResolve(tsUrl.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  DEFAULT_PLAYBOOK_POLICY,
  PLAYBOOK_POLICY_PRESETS,
  PLAYBOOK_STORAGE_KEY,
  buildCustomizedIpRedline,
  buildCustomizedLiabilityRedline,
  buildCustomizedPaymentRedline,
  countCustomizedPolicyRules,
  detectMatchingPreset,
  normalizePlaybookPolicy,
  summarizePlaybookPolicy,
} = await import('../lib/domain/playbook-policy.ts');
const { validateAnalyzeRequest } = await import('../lib/validation/schemas.ts');
const { buildGroqAuditSystemPrompt } = await import('../lib/infrastructure/groq-client.ts');
const { analyzeContract } = await import('../lib/services/audit-orchestrator.ts');
const { buildCommandItems } = await import('../lib/domain/command-palette.ts');

function read(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('normalizePlaybookPolicy sanitizes untrusted input, detects presets, and builds customized redlines', () => {
  const fallback = normalizePlaybookPolicy('invalid-payload');
  assert.deepEqual(fallback, DEFAULT_PLAYBOOK_POLICY);
  assert.equal(countCustomizedPolicyRules(fallback), 0);

  const preset = PLAYBOOK_POLICY_PRESETS.find((p) => p.id === 'strict_enterprise');
  assert.ok(preset);
  assert.equal(detectMatchingPreset(preset.policy), 'strict_enterprise');

  const normalized = normalizePlaybookPolicy({
    presetId: 'wrong_preset',
    liability: {
      maxCapMonths: 6,
      requireIndirectDamagesExclusion: false,
      violationSeverity: 'MEDIUM',
    },
    payment: {
      maxPaymentDays: 45,
      requireDepositPct: 50,
      requireLatePenaltyClause: false,
    },
    ip: {
      assignmentTiming: 'milestone_payment',
      protectBackgroundIp: true,
      protectPersonalProjects: false,
    },
  });

  assert.equal(normalized.presetId, 'custom');
  assert.equal(normalized.liability.maxCapMonths, 6);
  assert.equal(normalized.liability.violationSeverity, 'MEDIUM');
  assert.equal(normalized.payment.maxPaymentDays, 45);
  assert.equal(normalized.payment.requireDepositPct, 50);
  assert.equal(normalized.ip.assignmentTiming, 'milestone_payment');
  assert.ok(countCustomizedPolicyRules(normalized) >= 5);

  const chipsEn = summarizePlaybookPolicy(normalized, 'en');
  assert.deepEqual(chipsEn, [
    'Cap ≤ 6 mo',
    'Net-45 max · 50% deposit',
    'IP: Per paid milestone',
  ]);

  const liabilityRedlineFr = buildCustomizedLiabilityRedline(normalized, 'fr');
  assert.match(liabilityRedlineFr, /6 derniers mois/);
  assert.doesNotMatch(liabilityRedlineFr, /dommages indirects/);

  const paymentRedlineEn = buildCustomizedPaymentRedline(normalized, 'en');
  assert.match(paymentRedlineEn, /50% deposit/);
  assert.match(paymentRedlineEn, /45 calendar days/);

  const ipRedlineFr = buildCustomizedIpRedline(normalized, 'fr');
  assert.match(ipRedlineFr, /jalon de paiement correspondant/);
  assert.match(ipRedlineFr, /préexistants/);
});

test('validateAnalyzeRequest validates playbookPolicy and buildGroqAuditSystemPrompt injects policy guidance', () => {
  const badRes = validateAnalyzeRequest({
    text: 'Contrat de prestation de services complet avec clauses détaillées.',
    playbookPolicy: ['not-an-object'],
  });
  assert.equal(badRes.ok, false);
  if (!badRes.ok) {
    assert.equal(badRes.status, 400);
  }

  const goodRes = validateAnalyzeRequest({
    text: 'Contrat de prestation de services complet avec clauses détaillées.',
    role: 'freelancer',
    lang: 'en',
    playbookPolicy: {
      liability: { maxCapMonths: 3, violationSeverity: 'CRITICAL' },
      payment: { maxPaymentDays: 15, requireDepositPct: 50 },
      ip: { assignmentTiming: 'upon_full_payment', protectBackgroundIp: true },
    },
  });
  assert.equal(goodRes.ok, true);
  if (goodRes.ok) {
    assert.equal(goodRes.data.playbookPolicy?.liability.maxCapMonths, 3);
    assert.equal(goodRes.data.playbookPolicy?.payment.maxPaymentDays, 15);
    assert.equal(goodRes.data.playbookPolicy?.payment.requireDepositPct, 50);

    const prompt = buildGroqAuditSystemPrompt({
      contractType: 'freelance',
      role: 'freelancer',
      lang: 'en',
      playbookPolicy: goodRes.data.playbookPolicy,
    });
    assert.match(prompt, /3 months of fees/);
    assert.match(prompt, /Net-15/);
    assert.match(prompt, /50% upfront deposit/);
    assert.match(prompt, /Upon full payment/);
  }
});

test('analyzeContract enforces Playbook Studio payment thresholds, liability caps, deposit checks, and IP rules', async () => {
  const baseContract = `CONTRAT DE PRESTATION DE SERVICES

Article 1 - Paiement
Les factures sont payables sous 30 jours calendaires.

Article 2 - Responsabilité
La responsabilité du Prestataire est plafonnée à 24 mois d'honoraires encaissés.

Article 3 - Propriété intellectuelle
La cession de propriété intellectuelle intervient dès leur création, et tous outils préexistants sont cédés au Client.
`;

  // Strict policy: 15-day payment max, 6-month liability cap, 50% deposit
  const strictPolicy = normalizePlaybookPolicy({
    liability: {
      maxCapMonths: 6,
      requireIndirectDamagesExclusion: true,
      violationSeverity: 'MEDIUM',
    },
    payment: {
      maxPaymentDays: 15,
      requireDepositPct: 50,
      requireLatePenaltyClause: true,
    },
    ip: {
      assignmentTiming: 'upon_full_payment',
      protectBackgroundIp: true,
      protectPersonalProjects: true,
    },
  });

  const strictReport = await analyzeContract(
    {
      text: baseContract,
      fileName: 'msa-custom.pdf',
      role: 'freelancer',
      zeroRetention: true,
      redactPii: false,
      lang: 'fr',
      playbookPolicy: strictPolicy,
    },
    {
      groqClient: async () => ({ status: 'skipped', reason: 'missing_api_key' }),
      idGenerator: () => 'audit-playbook-strict',
    }
  );

  assert.deepEqual(strictReport.appliedPolicy, strictPolicy);

  const paymentFinding = strictReport.findings.find((f) =>
    f.id.startsWith('freelance-net-60-90-payment')
  );
  assert.ok(paymentFinding, 'Net-30 must be flagged when maxPaymentDays is 15');
  assert.match(paymentFinding.title, /30 j > 15 j/);
  assert.match(paymentFinding.suggestedRedline, /50 %/);
  assert.match(paymentFinding.suggestedRedline, /15 jours/);

  const capFinding = strictReport.findings.find((f) =>
    f.id.startsWith('policy-liability-cap-exceeded')
  );
  assert.ok(capFinding, '24-month liability cap must be flagged when maxCapMonths is 6');
  assert.equal(capFinding.severity, 'MEDIUM');
  assert.match(capFinding.suggestedRedline, /6 derniers mois/);

  const depositFinding = strictReport.findings.find((f) =>
    f.id.startsWith('policy-missing-deposit')
  );
  assert.ok(depositFinding, 'Missing 50% deposit should be flagged on freelance contract');
  assert.equal(depositFinding.isMissingClause, true);

  const bgIpFinding = strictReport.findings.find((f) =>
    f.id.startsWith('policy-background-ip-capture')
  );
  assert.ok(bgIpFinding, 'Background IP capture should be flagged when protectBackgroundIp is true');

  // Permissive policy: 60-day payment max, 24-month liability cap, 0% deposit
  const permissivePolicy = normalizePlaybookPolicy({
    liability: {
      maxCapMonths: 24,
      requireIndirectDamagesExclusion: false,
      violationSeverity: 'MEDIUM',
    },
    payment: {
      maxPaymentDays: 60,
      requireDepositPct: 0,
      requireLatePenaltyClause: false,
    },
    ip: {
      assignmentTiming: 'upon_delivery',
      protectBackgroundIp: false,
      protectPersonalProjects: false,
    },
  });

  const permissiveReport = await analyzeContract(
    {
      text: baseContract,
      fileName: 'msa-permissive.pdf',
      role: 'freelancer',
      zeroRetention: true,
      redactPii: false,
      lang: 'fr',
      playbookPolicy: permissivePolicy,
    },
    {
      groqClient: async () => ({ status: 'skipped', reason: 'missing_api_key' }),
      idGenerator: () => 'audit-playbook-permissive',
    }
  );

  assert.equal(
    permissiveReport.findings.some((f) => f.id.startsWith('freelance-net-60-90-payment')),
    false,
    '30-day term must pass when maxPaymentDays is 60'
  );
  assert.equal(
    permissiveReport.findings.some((f) => f.id.startsWith('policy-liability-cap-exceeded')),
    false,
    '24-month cap must pass when maxCapMonths is 24'
  );
  assert.equal(
    permissiveReport.findings.some((f) => f.id.startsWith('policy-missing-deposit')),
    false,
    'No missing deposit finding when requireDepositPct is 0'
  );
  assert.equal(
    permissiveReport.findings.some((f) => f.id.startsWith('policy-background-ip-capture')),
    false,
    'Background IP check disabled when protectBackgroundIp is false'
  );

  const ipFinding = permissiveReport.findings.find((f) =>
    f.id.startsWith('freelance-ip-before-payment')
  );
  assert.ok(ipFinding);
  assert.equal(ipFinding.severity, 'MEDIUM');
  assert.match(ipFinding.suggestedRedline, /recette écrite/);
});

test('CommandPalette, VaultAndBilling, UploadContextPicker, and page.tsx wire Playbook Studio & localStorage', () => {
  const commands = buildCommandItems({
    lang: 'en',
    activeTab: 'upload',
    currentReport: null,
    history: [],
    credits: 3,
    zeroRetentionDefault: true,
  });
  const playbookCommand = commands.find((item) => item.id === 'nav-playbook');
  assert.ok(playbookCommand);
  assert.equal(playbookCommand.targetType, 'playbook');

  const pageSrc = read('app/page.tsx');
  assert.match(pageSrc, /PLAYBOOK_STORAGE_KEY/);
  assert.match(pageSrc, /normalizePlaybookPolicy/);
  assert.match(pageSrc, /case 'playbook':/);

  const vaultSrc = read('components/VaultAndBilling.tsx');
  assert.match(vaultSrc, /PlaybookEditor/);
  assert.match(vaultSrc, /activeSection === 'playbook'/);

  const editorSrc = read('components/PlaybookEditor.tsx');
  assert.match(editorSrc, /PLAYBOOK_POLICY_PRESETS/);
  assert.match(editorSrc, /role="switch"/);
  assert.match(editorSrc, /aria-pressed/);

  const uploadSrc = read('components/UploadContextPicker.tsx');
  assert.match(uploadSrc, /summarizePlaybookPolicy/);
  assert.match(uploadSrc, /onOpenPlaybook/);

  const hookSrc = read('hooks/useStreamingAudit.ts');
  assert.match(hookSrc, /playbookPolicy/);
  assert.equal(PLAYBOOK_STORAGE_KEY, 'clauseguard_playbook_policy_v1');
});
