/**
 * Pure negotiation email synthesis service.
 * Generates tone-calibrated FR/EN counter-proposal emails from selected audit findings.
 */

import type {
  AuditReport,
  Lang,
  NegotiationEmail,
  NegotiationRequestInput,
  NegotiationTone,
  RiskFinding,
} from '../domain/types';

interface ToneLocaleTemplate {
  subject: (docName: string) => string;
  opening: (fileName: string, count: number) => string;
  bulletPrefix: string;
  includeImpact: boolean;
  impactLabel?: string;
  closing: string;
}

const NEGOTIATION_TEMPLATES: Record<Lang, Record<NegotiationTone, ToneLocaleTemplate>> = {
  fr: {
    diplomatic: {
      subject: (docName) => `Retours et ajustements proposés — ${docName}`,
      opening: (fileName, count) =>
        `Bonjour,\n\nJe vous remercie pour la transmission du projet de contrat (${fileName}). Nous sommes enthousiastes à l’idée de finaliser notre collaboration dans les meilleures conditions.\n\nAprès relecture attentive, voici ${count} ajustement(s) mineur(s) permettant d’équilibrer nos engagements respectifs avant signature :`,
      bulletPrefix: 'Proposition de formulation',
      includeImpact: false,
      closing:
        'Je reste naturellement à votre disposition pour en échanger brièvement par téléphone si utile. Dès intégration de ces points, nous pourrons procéder à la signature dans la foulée.\n\nBien cordialement,',
    },
    firm: {
      subject: (docName) => `Points de révision requis avant signature — ${docName}`,
      opening: (fileName, count) =>
        `Bonjour,\n\nNous avons procédé à l’examen détaillé du document « ${fileName} ». En l’état, ${count} point(s) présentent un déséquilibre contractuel important que nous ne pouvons pas valider sans amendement préalable.\n\nNous vous demandons d’intégrer les modifications suivantes avant signature :`,
      bulletPrefix: 'Modification demandée',
      includeImpact: false,
      closing:
        'Merci de bien vouloir nous transmettre une version amendée intégrant ces ajustements afin que nous puissions finaliser la signature rapidement.\n\nCordialement,',
    },
    legal: {
      subject: (docName) => `Observations juridiques et propositions de rédaction — ${docName}`,
      opening: (fileName, count) =>
        `Madame, Monsieur,\n\nDans le cadre de l’audit juridique du projet « ${fileName} », nous attirons votre attention sur ${count} stipulation(s) nécessitant une mise en conformité rédactionnelle et un rééquilibrage des obligations réciproques :\n`,
      bulletPrefix: 'Rédaction proposée',
      includeImpact: true,
      impactLabel: 'Observation',
      closing:
        'Nous vous remercions de bien vouloir nous retourner le projet amendé en suivi des modifications afin de permettre une validation définitive.\n\nVeuillez agréer, Madame, Monsieur, l’expression de nos salutations distinguées.',
    },
  },
  en: {
    diplomatic: {
      subject: (docName) => `Feedback & proposed markups — ${docName}`,
      opening: (fileName, count) =>
        `Hello,\n\nThank you for sending over the draft agreement (${fileName}). We look forward to moving ahead together smoothly.\n\nAfter a careful review, we have ${count} targeted markup(s) to ensure balanced terms for both sides prior to signature:`,
      bulletPrefix: 'Suggested wording',
      includeImpact: false,
      closing:
        'Happy to jump on a quick call if helpful to align on any of these items. Once updated, we are ready to sign promptly.\n\nBest regards,',
    },
    firm: {
      subject: (docName) => `Required revisions prior to signature — ${docName}`,
      opening: (fileName, count) =>
        `Hello,\n\nWe have completed our review of "${fileName}". As currently drafted, ${count} clause(s) create disproportionate risk that we cannot accept without revision.\n\nPlease incorporate the following changes before we execute the agreement:`,
      bulletPrefix: 'Required revision',
      includeImpact: false,
      closing:
        'Please send over a revised copy reflecting these updates so we can proceed to signature without delay.\n\nBest regards,',
    },
    legal: {
      subject: (docName) => `Legal review observations & proposed redlines — ${docName}`,
      opening: (fileName, count) =>
        `Dear Sir or Madam,\n\nFollowing legal review of "${fileName}", we submit ${count} required amendment(s) to align the draft with applicable law and balanced market standards:`,
      bulletPrefix: 'Proposed redline',
      includeImpact: true,
      impactLabel: 'Rationale',
      closing:
        'Kindly circulate a clean and redlined version incorporating the above clauses for final sign-off.\n\nYours faithfully,',
    },
  },
};

function selectTargetFindings(
  report: AuditReport,
  selectedFindingIds: readonly string[]
): RiskFinding[] {
  const selectedSet = new Set(selectedFindingIds);
  const explicit = report.findings.filter((f) => selectedSet.has(f.id));
  if (explicit.length > 0) {
    return explicit;
  }

  const criticals = report.findings.filter((f) => f.severity === 'CRITICAL');
  return criticals.length > 0 ? criticals : report.findings.slice(0, 3);
}

function formatFindingBullet(
  finding: RiskFinding,
  index: number,
  lang: Lang,
  template: ToneLocaleTemplate
): string {
  const missingSuffix = lang === 'fr' ? 'clause à insérer' : 'clause to insert';
  const ref = finding.isMissingClause
    ? `${finding.articleRef} (${missingSuffix})`
    : `${finding.articleRef} [P${finding.page}:§${finding.paragraph}]`;

  const quoteOpen = lang === 'fr' ? '« ' : '"';
  const quoteClose = lang === 'fr' ? ' »' : '"';

  const lines = [`${index + 1}. ${ref} — ${finding.title}`];
  const sep = lang === 'fr' ? ' : ' : ': ';
  if (template.includeImpact && template.impactLabel) {
    lines.push(`   • ${template.impactLabel}${sep}${finding.plainImpact}`);
  }
  lines.push(`   • ${template.bulletPrefix}${sep}${quoteOpen}${finding.suggestedRedline}${quoteClose}`);

  return lines.join('\n');
}

/**
 * Synthesizes a structured counter-proposal email calibrated to tone and language.
 */
export function generateNegotiationEmail(params: NegotiationRequestInput): NegotiationEmail {
  const { report, selectedFindingIds, tone, lang } = params;
  const selectedFindings = selectTargetFindings(report, selectedFindingIds);
  const cleanDocName = report.fileName.replace(/\.[^.]+$/, '');
  const template = NEGOTIATION_TEMPLATES[lang][tone];

  const bulletLines = selectedFindings.map((finding, idx) =>
    formatFindingBullet(finding, idx, lang, template)
  );

  return {
    subject: template.subject(cleanDocName),
    body: `${template.opening(report.fileName, selectedFindings.length)}\n\n${bulletLines.join('\n\n')}\n\n${template.closing}`,
    tone,
  };
}
