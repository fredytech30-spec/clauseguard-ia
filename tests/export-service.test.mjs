import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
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
  buildExportFilename,
  downloadExportedFile,
  formatAuditJson,
  formatAuditMarkdown,
} = await import('../lib/services/export-service.ts');

const ROOT = path.resolve(import.meta.dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeSampleReport(overrides = {}) {
  return {
    id: 'rep-export-1',
    fileName: 'Contrat_Prestation_Été_2026.pdf',
    contractType: 'freelance',
    userRole: 'freelancer',
    riskScore: 74,
    summaryPoints: [
      'Plafond de responsabilité absent à l’article 4.',
      'Délai de paiement fixé à 60 jours fin de mois.',
    ],
    financialHeadline: '32 000 € d’exposition estimée',
    paragraphs: [
      {
        page: 1,
        paragraph: 1,
        text: 'Article 4 : Le Prestataire assume une responsabilité illimitée.',
      },
      {
        page: 2,
        paragraph: 2,
        text: 'Article 6 : Paiement à 60 jours fin de mois | net.',
      },
    ],
    findings: [
      {
        id: 'f-1',
        severity: 'CRITICAL',
        category: 'liability',
        title: 'Responsabilité financière illimitée',
        articleRef: 'Art. 4',
        page: 1,
        paragraph: 1,
        exactQuote: 'Le Prestataire assume une responsabilité illimitée.',
        verifiedQuote: true,
        plainImpact: 'Expose tout votre patrimoine en cas de litige.',
        financialExposure: 'Illimitée (32 000 €+)',
        suggestedRedline: 'Plafonner la responsabilité aux honoraires des 12 derniers mois.',
      },
      {
        id: 'f-2',
        severity: 'MEDIUM',
        category: 'payment',
        title: 'Délai de paiement excessif',
        articleRef: 'Art. 6',
        page: 2,
        paragraph: 2,
        exactQuote: 'Paiement à 60 jours fin de mois | net.',
        verifiedQuote: false,
        plainImpact: 'Tension de trésorerie contraire aux usages LME.',
        financialExposure: '8 500 €',
        suggestedRedline: 'Paiement à 30 jours date de facture.',
        isMissingClause: true,
      },
    ],
    zeroRetention: true,
    piiRedactedCount: 3,
    analyzedAt: '2026-12-28T18:30:00.000Z',
    mode: 'deterministic',
    ...overrides,
  };
}

test('buildExportFilename normalizes accents, strips original extension, and appends ISO date', () => {
  assert.equal(
    buildExportFilename('Contrat_Prestation_Été_2026.pdf', 'md', '2026-12-28T18:30:00.000Z'),
    'contrat-prestation-ete-2026-audit-2026-12-28.md'
  );
  assert.equal(
    buildExportFilename('MSA Acme Corp.txt', 'json'),
    'msa-acme-corp-audit.json'
  );
  assert.equal(
    buildExportFilename('!!!.pdf', 'md', 'invalid-date'),
    'contract-audit-audit.md'
  );
});

test('formatAuditMarkdown renders FR and EN cabinet reports with telemetry, findings, redline projection, and disclaimer', () => {
  const report = makeSampleReport();

  const mdFr = formatAuditMarkdown(report, {
    lang: 'fr',
    selectedIds: ['f-1'],
    includeSourceText: true,
  });

  assert.match(mdFr, /^# ClauseGuard IA — Rapport d'Audit Contractuel/m);
  assert.match(mdFr, /\*\*Document\*\* \| Contrat_Prestation_Été_2026\.pdf/);
  assert.match(mdFr, /\*\*Indice de risque\*\* \| \*\*74\/100\*\*/);
  assert.match(mdFr, /\*\*Score V2 projeté\*\* \| 56\/100 \(-18 pts, 1 redline\(s\)\)/);
  assert.match(mdFr, /## 2\. Télémétrie des risques par catégorie/);
  assert.match(mdFr, /### 1\. \[CRITIQUE\] Responsabilité financière illimitée/);
  assert.match(mdFr, /Sélectionnée pour négociation/);
  assert.match(mdFr, /Clause absente/);
  assert.match(mdFr, /## 4\. Texte source indexé/);
  assert.match(mdFr, /Article 4 : Le Prestataire assume une responsabilité illimitée\./);
  assert.match(mdFr, /loi du 31 décembre 1971/);

  const mdEnClean = formatAuditMarkdown(
    makeSampleReport({ findings: [], riskScore: 14 }),
    { lang: 'en', includeSourceText: false }
  );
  assert.match(mdEnClean, /^# ClauseGuard IA — Contract Audit Report/m);
  assert.match(mdEnClean, /_No risky clauses detected in this document\._/);
  assert.doesNotMatch(mdEnClean, /## 4\. Indexed Source Text/);
});

test('formatAuditJson produces valid schema-versioned JSON with resolved categories and negotiation flags', () => {
  const report = makeSampleReport({
    findings: [
      {
        id: 'f-infer',
        severity: 'CRITICAL',
        title: 'Cession exclusive de propriété intellectuelle',
        articleRef: 'Art. 8',
        page: 1,
        paragraph: 2,
        exactQuote: 'Cession mondiale et perpétuelle des droits d’auteur.',
        verifiedQuote: true,
        plainImpact: 'Perte totale de réutilisation de vos briques logicielles.',
        financialExposure: '15 000 €',
        suggestedRedline: 'Limiter la cession aux livrables spécifiques après paiement intégral.',
      },
    ],
  });

  const jsonStr = formatAuditJson(report, {
    lang: 'en',
    selectedIds: ['f-infer'],
    exportedAt: '2026-12-28T19:00:00.000Z',
  });

  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.schemaVersion, '1.0');
  assert.equal(parsed.generator, 'ClauseGuard IA');
  assert.equal(parsed.exportedAt, '2026-12-28T19:00:00.000Z');
  assert.equal(parsed.lang, 'en');
  assert.equal(parsed.summary.selectedForNegotiationCount, 1);
  assert.equal(parsed.summary.totalFindings, 1);
  assert.equal(parsed.findings[0].category, 'ip');
  assert.equal(parsed.findings[0].selectedForNegotiation, true);
  assert.equal(parsed.riskBreakdown.categories.length, 6);
});

test('downloadExportedFile degrades safely outside browser environments', () => {
  assert.equal(
    downloadExportedFile('hello', 'test.md', 'text/markdown;charset=utf-8'),
    false
  );
});

test('A4 print stylesheet, EmptyState component, and multi-format export UI wiring satisfy ARCHITECTURE.md', () => {
  const css = read('app/globals.css');
  const emptyState = read('components/EmptyState.tsx');
  const workspace = read('components/AuditWorkspace.tsx');
  const vault = read('components/VaultAndBilling.tsx');

  assert.match(css, /@page\s*\{\s*size:\s*A4;\s*margin:\s*14mm 16mm;/);
  assert.match(css, /print-color-adjust:\s*exact/);
  assert.match(css, /\.print-flow\s*\{/);
  assert.match(css, /\.print-split-stack\s*\{/);
  assert.match(css, /\.print-only\s*\{/);
  assert.match(css, /\.print-break-before\s*\{/);
  assert.match(css, /\.no-print\s*\{/);

  assert.match(emptyState, /export function EmptyState\(/);
  assert.match(emptyState, /aria-hidden="true"/);
  assert.match(emptyState, /'vault'/);
  assert.match(emptyState, /'filtered-findings'/);
  assert.match(emptyState, /'clean-audit'/);

  assert.match(workspace, /aria-haspopup="menu"/);
  assert.match(workspace, /role="menu"/);
  assert.match(workspace, /role="menuitem"/);
  assert.match(workspace, /formatAuditMarkdown/);
  assert.match(workspace, /formatAuditJson/);
  assert.match(workspace, /downloadExportedFile/);
  assert.match(workspace, /print-split-stack/);
  assert.match(workspace, /print-flow/);
  assert.match(workspace, /<EmptyState/);

  assert.match(vault, /<EmptyState/);
  assert.match(vault, /variant="vault"/);
  assert.match(vault, /onStartNewAudit/);
});
