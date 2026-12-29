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
  buildRenewalIcsContent,
  buildRenewalIcsFilename,
  extractRenewalSchedule,
} = await import('../lib/domain/renewal-extractor.ts');
const { analyzeContract } = await import('../lib/services/audit-orchestrator.ts');
const { PLAYBOOK_RULES } = await import('../lib/playbooks.ts');

function read(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('extractRenewalSchedule parses FR tacit renewal with explicit contract date and months notice', () => {
  const contractText = `
    CONTRAT SAAS ENTREPRISE
    Date d'effet : 15/03/2026.
    Article 4 - Durée et Reconduction : Le contrat est conclu pour une durée initiale de 12 mois, renouvelable par reconduction tacite par périodes successives de 12 mois, sauf dénonciation par préavis écrit de 3 mois avant l'échéance.
  `;

  const schedule = extractRenewalSchedule(contractText, {
    analyzedAt: '2026-04-01T10:00:00.000Z',
  });

  assert.equal(schedule.hasRenewalSignals, true);
  assert.equal(schedule.hasTacitRenewal, true);
  assert.equal(schedule.renewalType, 'tacit_renewal');
  assert.equal(schedule.initialTermMonths, 12);
  assert.equal(schedule.renewalPeriodMonths, 12);
  assert.equal(schedule.noticeDays, 90);
  assert.equal(schedule.effectiveDateIso, '2026-03-15');
  assert.equal(schedule.anchorDateIso, '2026-03-15');
  assert.equal(schedule.dateSource, 'contract_date');
  assert.equal(schedule.renewalDateIso, '2027-03-15');
  assert.equal(schedule.noticeDeadlineIso, '2026-12-15');
  assert.match(schedule.matchedExcerpt, /reconduction tacite/i);
});

test('extractRenewalSchedule parses EN auto-renewal and falls back to audit date when undated', () => {
  const contractText = `
    MASTER SAAS SUBSCRIPTION AGREEMENT
    Section 6 - Term: Initial term of 2 years. This Agreement will automatically renew for successive 12 months terms unless Customer gives 60 days' prior written notice.
  `;

  const schedule = extractRenewalSchedule(contractText, {
    analyzedAt: '2026-06-01T08:00:00.000Z',
  });

  assert.equal(schedule.hasRenewalSignals, true);
  assert.equal(schedule.hasTacitRenewal, true);
  assert.equal(schedule.initialTermMonths, 24);
  assert.equal(schedule.renewalPeriodMonths, 12);
  assert.equal(schedule.noticeDays, 60);
  assert.equal(schedule.dateSource, 'audit_date_estimate');
  assert.equal(schedule.anchorDateIso, '2026-06-01');
  assert.equal(schedule.renewalDateIso, '2028-06-01');
  assert.equal(schedule.noticeDeadlineIso, '2028-04-02');
});

test('extractRenewalSchedule returns non-signal result for contracts without renewal clauses', () => {
  const schedule = extractRenewalSchedule(
    'One-time fixed-scope design project deliverable due within 10 business days.',
    { analyzedAt: '2026-05-01T00:00:00.000Z' }
  );

  assert.equal(schedule.hasRenewalSignals, false);
  assert.equal(schedule.hasTacitRenewal, false);
  assert.equal(schedule.renewalType, 'none');
  assert.equal(schedule.matchedExcerpt, '');
});

test('buildRenewalIcsContent produces valid RFC 5545 VCALENDAR with alarms and safe filenames', () => {
  const schedule = extractRenewalSchedule(
    'Effective Date: 2026-01-01. Initial term of 12 months, auto-renew unless 30 days prior written notice.',
    { analyzedAt: '2026-02-01T09:00:00.000Z' }
  );

  const ics = buildRenewalIcsContent(schedule, {
    fileName: 'Contrat SaaS Acme, Inc; v2.pdf',
    lang: 'en',
    dtStampIso: '2026-02-01T09:00:00.000Z',
  });

  assert.ok(ics.includes('\r\n'));
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /\r\nVERSION:2\.0\r\n/);
  assert.match(ics, /\r\nBEGIN:VEVENT\r\n/);
  assert.match(ics, /\r\nDTSTART;VALUE=DATE:20261202\r\n/);
  assert.match(ics, /\r\nDTEND;VALUE=DATE:20261203\r\n/);
  assert.match(ics, /\r\nDTSTAMP:20260201T090000Z\r\n/);
  assert.match(ics, /\r\nTRIGGER:-P14D\r\n/);
  assert.match(ics, /\r\nTRIGGER:-P3D\r\n/);
  assert.match(ics, /\\,/);
  assert.match(ics, /\\;/);
  assert.match(ics, /\r\nEND:VCALENDAR\r\n$/);

  const lines = ics.split('\r\n').filter(Boolean);
  for (const line of lines) {
    assert.ok(line.length <= 75, `ICS line exceeds 75 chars: ${line}`);
  }

  assert.equal(
    buildRenewalIcsFilename('Contrat SaaS Édition 2026.pdf'),
    'contrat-saas-edition-2026-renewal-deadline.ics'
  );
});

test('B2B NDA FR/EN playbook detects one-way asymmetry, residuals trap, liquidated damages, and missing carve-outs', async () => {
  const ndaText = `
    ACCORD DE CONFIDENTIALITÉ (NDA B2B)
    Article 1 - Réciprocité : Le présent accord prévoit un engagement unilatéral de confidentialité ; seule la partie réceptrice est tenue au secret.
    Article 2 - Résidus : Les informations résiduelles retenues en mémoire peuvent être librement exploitées sans restriction.
    Article 3 - Sanction : Une clause pénale de 50 000 € est due par manquement constaté sans avoir à prouver un quelconque préjudice.
    Article 4 - Durée : Obligation de confidentialité perpétuelle sans limitation de durée.
  `;

  const report = await analyzeContract(
    {
      text: ndaText,
      fileName: 'nda-client.pdf',
      role: 'freelancer',
      zeroRetention: true,
      redactPii: false,
      lang: 'fr',
    },
    { groqClient: async () => ({ status: 'skipped', reason: 'missing_api_key' }) }
  );

  assert.equal(report.contractType, 'nda');
  const ids = report.findings.map((f) => f.id);
  assert.ok(ids.some((id) => id.startsWith('nda-unilateral-asymmetric')));
  assert.ok(ids.some((id) => id.startsWith('nda-residuals-or-non-compete')));
  assert.ok(ids.some((id) => id.startsWith('nda-liquidated-damages-penalty')));
  assert.ok(ids.some((id) => id.startsWith('nda-missing-carveouts')));
  assert.ok(ids.some((id) => id.startsWith('nda-perpetual-confidentiality')));
});

test('SaaS Vendor FR/EN playbook detects auto-renewal, price uplift, liability asymmetry, and missing reversibility/SLA/DPA', async () => {
  const saasText = `
    SOFTWARE SUBSCRIPTION AGREEMENT (SAAS PLATFORM)
    1. Term & Auto-Renewal: Initial term of 12 months. This SaaS agreement will automatically renew for 12 months unless Customer sends 90 days prior written notice.
    2. Pricing: Vendor may increase the pricing at any time without cap at its sole discretion.
    3. Liability: Provider aggregate liability shall not exceed $500 and the service is provided "as-is" without warranty of any kind.
  `;

  const report = await analyzeContract(
    {
      text: saasText,
      fileName: 'vendor-saas.pdf',
      role: 'client',
      zeroRetention: true,
      redactPii: false,
      lang: 'en',
    },
    { groqClient: async () => ({ status: 'skipped', reason: 'missing_api_key' }) }
  );

  const ids = report.findings.map((f) => f.id);
  assert.ok(ids.some((id) => id.startsWith('saas-tacit-auto-renewal')));
  assert.ok(ids.some((id) => id.startsWith('saas-unilateral-price-hike')));
  assert.ok(ids.some((id) => id.startsWith('saas-vendor-asymmetric-liability-cap')));
  assert.ok(ids.some((id) => id.startsWith('saas-missing-reversibility')));
  assert.ok(ids.some((id) => id.startsWith('saas-missing-sla-credits')));
  assert.ok(ids.some((id) => id.startsWith('saas-missing-dpa-gdpr')));

  // Non-SaaS client engagement must NOT false-positive on SaaS missing reversibility
  const nonSaasReport = await analyzeContract(
    {
      text: 'Consulting Agreement for architecture workshop deliverables over 5 days at €1,000/day.',
      fileName: 'workshop.pdf',
      role: 'client',
      zeroRetention: true,
      redactPii: false,
      lang: 'en',
    },
    { groqClient: async () => ({ status: 'skipped', reason: 'missing_api_key' }) }
  );
  assert.ok(
    !nonSaasReport.findings.some((f) => f.id.startsWith('saas-missing-reversibility'))
  );
  assert.ok(PLAYBOOK_RULES.length >= 24);
});

test('AuditWorkspace integrates renewalSchedule and .ics export without hardcoded hex colors', () => {
  const src = read('components/AuditWorkspace.tsx');
  assert.match(src, /from '@\/lib\/domain\/renewal-extractor'/);
  assert.match(src, /extractRenewalSchedule/);
  assert.match(src, /buildRenewalIcsContent/);
  assert.match(src, /handleExportRenewalIcs/);
  assert.match(src, /text\/calendar;charset=utf-8/);
  assert.equal(src.match(/#[0-9a-fA-F]{3,8}\b/g), null);
});
