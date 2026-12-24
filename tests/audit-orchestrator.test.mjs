import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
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
  analyzeContract,
  detectContractType,
  generateNegotiationEmail,
  streamContractAudit,
} = await import('../lib/analyzer-engine.ts');
const { streamContractAudit: directStreamContractAudit } = await import(
  '../lib/services/audit-orchestrator.ts'
);
const { generateNegotiationEmail: directGenerateNegotiationEmail } = await import(
  '../lib/services/negotiation-service.ts'
);

const SAMPLE_FREELANCE_CONTRACT = `CONTRAT DE PRESTATION DE SERVICES

Article 1 - Parties et facturation
Contact client : legal@acme-corp.fr, IBAN FR76 3000 6000 0112 3456 7890 189.
Les factures sont payables à 60 jours fin de mois.

Article 2 - Propriété intellectuelle
La cession de propriété intellectuelle sur tous les livrables intervient dès leur création, indépendamment du paiement.

Article 3 - Responsabilité
La responsabilité du Prestataire est illimitée pour tous dommages directs et indirects.
`;

test('streamContractAudit emits ordered SSE lifecycle events and builds a complete deterministic AuditReport', async () => {
  const events = [];
  const generator = directStreamContractAudit(
    {
      text: SAMPLE_FREELANCE_CONTRACT,
      fileName: 'contrat-acme.pdf',
      role: 'freelancer',
      zeroRetention: true,
      redactPii: true,
      lang: 'fr',
    },
    {
      groqClient: async () => ({ status: 'skipped', reason: 'missing_api_key' }),
      idGenerator: () => 'audit-fixed-1',
      now: () => new Date('2026-12-24T10:00:00.000Z'),
    }
  );

  let finalReport;
  while (true) {
    const next = await generator.next();
    if (next.done) {
      finalReport = next.value;
      break;
    }
    events.push(next.value);
  }

  assert.equal(events[0].type, 'pii_redacted');
  assert.equal(events[0].redactedCount, 2);
  assert.equal(events[0].zeroRetention, true);

  assert.equal(events[1].type, 'segmented');
  assert.equal(events[1].contractType, 'freelance');
  assert.ok(events[1].paragraphCount >= 4);
  assert.ok(events[1].pageCount >= 1);

  const findingEvents = events.filter((e) => e.type === 'finding_detected');
  assert.ok(findingEvents.length >= 3);
  for (let i = 0; i < findingEvents.length; i += 1) {
    assert.equal(findingEvents[i].index, i);
    assert.equal(findingEvents[i].source, 'deterministic');
  }

  const citationsIdx = events.findIndex((e) => e.type === 'citations_verified');
  const reportIdx = events.findIndex((e) => e.type === 'report_ready');
  assert.ok(citationsIdx > 1);
  assert.equal(reportIdx, events.length - 1);

  const citationsEvent = events[citationsIdx];
  assert.equal(citationsEvent.mode, 'deterministic');
  assert.equal(citationsEvent.totalFindings, findingEvents.length);
  assert.ok(citationsEvent.verifiedCount >= 2);
  assert.equal(citationsEvent.riskScore, finalReport.riskScore);

  const reportReadyEvent = events[reportIdx];
  assert.deepEqual(reportReadyEvent.report, finalReport);
  assert.equal(finalReport.id, 'audit-fixed-1');
  assert.equal(finalReport.mode, 'deterministic');
  assert.equal(finalReport.piiRedactedCount, 2);
  assert.ok(finalReport.riskBreakdown);
  assert.equal(finalReport.riskBreakdown.overallScore, finalReport.riskScore);
});

test('streamContractAudit streams AI-mode findings and verifies verbatim quotes when Groq succeeds', async () => {
  const events = [];
  const generator = streamContractAudit(
    {
      text: SAMPLE_FREELANCE_CONTRACT,
      fileName: 'msa.pdf',
      role: 'freelancer',
      contractType: 'freelance',
      zeroRetention: true,
      redactPii: false,
      lang: 'en',
    },
    {
      idGenerator: () => 'audit-ai-1',
      groqClient: async () => ({
        status: 'ok',
        model: 'llama-3.3-70b-versatile',
        attempts: 1,
        data: {
          summaryPoints: ['Uncapped liability detected.'],
          financialHeadline: 'High balance-sheet exposure',
          findings: [
            {
              severity: 'CRITICAL',
              title: 'Unlimited liability clause',
              articleRef: 'Article 3',
              page: 1,
              paragraph: 6,
              exactQuote: 'responsabilité du Prestataire est illimitée',
              plainImpact: 'No liability ceiling.',
              financialExposure: '> €50,000',
              suggestedRedline: 'Cap liability to 12 months of fees.',
              isMissingClause: false,
            },
          ],
        },
      }),
    }
  );

  for await (const event of generator) {
    events.push(event);
  }

  const findingEvent = events.find((e) => e.type === 'finding_detected');
  assert.ok(findingEvent);
  assert.equal(findingEvent.source, 'ai');
  assert.equal(findingEvent.finding.verifiedQuote, true);
  assert.equal(findingEvent.finding.category, 'liability');

  const reportEvent = events.find((e) => e.type === 'report_ready');
  assert.ok(reportEvent);
  assert.equal(reportEvent.report.mode, 'ai');
  assert.equal(reportEvent.report.piiRedactedCount, 0);
});

test('streamContractAudit aborts cleanly on AbortSignal without falling back', async () => {
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    async () => {
      for await (const _event of streamContractAudit(
        {
          text: SAMPLE_FREELANCE_CONTRACT,
          fileName: 'aborted.pdf',
          role: 'freelancer',
          zeroRetention: true,
          redactPii: true,
          lang: 'fr',
        },
        { signal: controller.signal }
      )) {
        // Should abort before yielding
      }
    },
    (err) => err instanceof Error && err.name === 'AbortError'
  );
});

test('analyzeContract and facade exports produce consistent reports and contract detection', async () => {
  assert.equal(
    detectContractType('Bail d’habitation soumis à la loi du 6 juillet 1989. Loyer mensuel.', 'tenant'),
    'lease'
  );

  const report = await analyzeContract(
    {
      text: SAMPLE_FREELANCE_CONTRACT,
      fileName: 'contrat-acme.pdf',
      role: 'freelancer',
      zeroRetention: true,
      redactPii: true,
      lang: 'fr',
    },
    {
      groqClient: async () => ({ status: 'skipped', reason: 'missing_api_key' }),
      idGenerator: () => 'audit-sync-1',
    }
  );

  assert.equal(report.id, 'audit-sync-1');
  assert.equal(report.mode, 'deterministic');
  assert.ok(report.findings.length >= 3);

  const legalEmailFr = generateNegotiationEmail({
    report,
    selectedFindingIds: [],
    tone: 'legal',
    lang: 'fr',
  });
  const directEmailEn = directGenerateNegotiationEmail({
    report,
    selectedFindingIds: [report.findings[0].id],
    tone: 'firm',
    lang: 'en',
  });

  assert.equal(legalEmailFr.tone, 'legal');
  assert.match(legalEmailFr.subject, /contrat-acme/);
  assert.match(legalEmailFr.body, /Observation :/);
  assert.equal(directEmailEn.tone, 'firm');
  assert.match(directEmailEn.body, /Required revision:/);
});
