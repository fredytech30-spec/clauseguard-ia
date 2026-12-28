import type { ActiveTab, AuditReport, Lang, RiskSeverity } from '../types';

export type CommandCategory = 'actions' | 'clauses' | 'navigation' | 'vault';

export interface CommandItem {
  id: string;
  category: CommandCategory;
  title: string;
  subtitle?: string;
  keywords?: string;
  shortcut?: string;
  badge?: string;
  severity?: RiskSeverity;
  targetType:
    | 'tab'
    | 'billing'
    | 'privacy'
    | 'playbook'
    | 'finding'
    | 'negotiate'
    | 'print'
    | 'toggle-lang'
    | 'toggle-zero-retention'
    | 'select-risks'
    | 'open-vault-report';
  payload?: string;
}

export interface CommandGroup {
  category: CommandCategory;
  items: CommandItem[];
}

export interface BuildCommandItemsInput {
  lang: Lang;
  activeTab: ActiveTab;
  currentReport: AuditReport | null;
  history: readonly AuditReport[];
  credits: number;
  zeroRetentionDefault: boolean;
}

const CATEGORY_ORDER: readonly CommandCategory[] = [
  'actions',
  'clauses',
  'navigation',
  'vault',
];

export function normalizeQuery(query: string): string {
  return query
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function scoreCommandMatch(item: CommandItem, normalizedQuery: string): number {
  if (!normalizedQuery) {
    return 1;
  }

  const title = normalizeQuery(item.title);
  const subtitle = normalizeQuery(item.subtitle ?? '');
  const badge = normalizeQuery(item.badge ?? '');
  const keywords = normalizeQuery(item.keywords ?? '');
  const combined = `${title} ${subtitle} ${badge} ${keywords}`.trim();

  if (title.startsWith(normalizedQuery)) {
    return 100;
  }

  const words = title.split(/\s+/);
  if (words.some((w) => w.startsWith(normalizedQuery))) {
    return 80;
  }

  if (title.includes(normalizedQuery)) {
    return 60;
  }

  if (subtitle.includes(normalizedQuery) || badge.includes(normalizedQuery)) {
    return 45;
  }

  if (keywords.includes(normalizedQuery)) {
    return 35;
  }

  const tokens = normalizedQuery.split(' ').filter(Boolean);
  if (tokens.length > 1 && tokens.every((token) => combined.includes(token))) {
    return 25;
  }

  return 0;
}

export function filterAndRankCommands(
  items: readonly CommandItem[],
  query: string
): CommandItem[] {
  const normalized = normalizeQuery(query);
  if (!normalized) {
    return [...items];
  }

  const scored: Array<{ item: CommandItem; score: number; index: number }> = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const score = scoreCommandMatch(item, normalized);
    if (score > 0) {
      scored.push({ item, score, index: i });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.index - b.index;
  });

  return scored.map((entry) => entry.item);
}

export function groupCommandsByCategory(
  items: readonly CommandItem[]
): CommandGroup[] {
  const buckets = new Map<CommandCategory, CommandItem[]>();
  for (const cat of CATEGORY_ORDER) {
    buckets.set(cat, []);
  }

  for (const item of items) {
    const bucket = buckets.get(item.category);
    if (bucket) {
      bucket.push(item);
    }
  }

  const groups: CommandGroup[] = [];
  for (const cat of CATEGORY_ORDER) {
    const list = buckets.get(cat);
    if (list && list.length > 0) {
      groups.push({ category: cat, items: list });
    }
  }
  return groups;
}

export function getNextActiveIndex(
  currentIndex: number,
  delta: 1 | -1,
  total: number
): number {
  if (total <= 0) {
    return -1;
  }
  if (currentIndex < 0 || currentIndex >= total) {
    return delta === 1 ? 0 : total - 1;
  }
  return (currentIndex + delta + total) % total;
}

export function buildCommandItems(input: BuildCommandItemsInput): CommandItem[] {
  const { lang, activeTab, currentReport, history, credits, zeroRetentionDefault } = input;
  const isFr = lang === 'fr';
  const items: CommandItem[] = [];

  // 1. Quick Actions
  items.push({
    id: 'action-new-audit',
    category: 'actions',
    title: isFr ? 'Nouvel audit contractuel' : 'Start new contract audit',
    subtitle: isFr
      ? 'Importer un PDF/TXT ou coller les clauses'
      : 'Upload a PDF/TXT or paste contract text',
    keywords: 'upload import pdf new audit analyser contrat',
    shortcut: 'N',
    targetType: 'tab',
    payload: 'upload',
  });

  if (currentReport) {
    items.push({
      id: 'action-negotiate',
      category: 'actions',
      title: isFr ? 'Ouvrir le compositeur de négociation' : 'Open negotiation composer',
      subtitle: isFr
        ? `Générer l'email et les redlines pour ${currentReport.fileName}`
        : `Draft email & redlines for ${currentReport.fileName}`,
      keywords: 'negotiate negocier email redline counter proposal',
      targetType: 'negotiate',
    });

    items.push({
      id: 'action-select-risks',
      category: 'actions',
      title: isFr
        ? 'Sélectionner toutes les clauses Critiques & Vigilance'
        : 'Select all Critical & Caution findings',
      subtitle: isFr
        ? 'Préparer les points prioritaires pour la négociation'
        : 'Stage priority clauses for negotiation',
      keywords: 'select critical medium vigilance priority all',
      targetType: 'select-risks',
    });

    items.push({
      id: 'action-print-pdf',
      category: 'actions',
      title: isFr ? 'Exporter le rapport en PDF (A4)' : 'Export audit report to PDF (A4)',
      subtitle: isFr
        ? 'Mise en page cabinet prête pour impression'
        : 'Print-ready A4 legal brief layout',
      keywords: 'print pdf export imprimer rapport',
      targetType: 'print',
    });
  }

  items.push({
    id: 'action-toggle-lang',
    category: 'actions',
    title: isFr ? 'Switch interface to English (EN)' : 'Passer l’interface en Français (FR)',
    subtitle: isFr ? 'Actuellement : Français' : 'Current language: English',
    keywords: 'language langue english french fr en switch translate',
    targetType: 'toggle-lang',
  });

  items.push({
    id: 'action-toggle-zero-retention',
    category: 'actions',
    title: isFr
      ? zeroRetentionDefault
        ? 'Désactiver le mode Zéro Rétention par défaut'
        : 'Activer le mode Zéro Rétention par défaut'
      : zeroRetentionDefault
        ? 'Disable default Zero-Retention mode'
        : 'Enable default Zero-Retention mode',
    subtitle: isFr
      ? zeroRetentionDefault
        ? 'Actif : aucun historique sauvegardé'
        : 'Inactif : sauvegarde locale dans le coffre-fort'
      : zeroRetentionDefault
        ? 'Active: no local vault persistence'
        : 'Inactive: reports saved to local vault',
    keywords: 'zero retention privacy rgpd gdpr confidentialite ram',
    badge: zeroRetentionDefault ? (isFr ? 'Actif' : 'On') : isFr ? 'Inactif' : 'Off',
    targetType: 'toggle-zero-retention',
  });

  // 2. Active Report Clauses
  if (currentReport) {
    for (const finding of currentReport.findings) {
      const severityText =
        finding.severity === 'CRITICAL'
          ? isFr
            ? 'Critique'
            : 'Critical'
          : finding.severity === 'MEDIUM'
            ? isFr
              ? 'Vigilance'
              : 'Caution'
            : isFr
              ? 'Conforme'
              : 'Compliant';

      items.push({
        id: `finding-${finding.id}`,
        category: 'clauses',
        title: `${finding.articleRef} — ${finding.title}`,
        subtitle: finding.plainImpact,
        keywords: `${finding.exactQuote} ${finding.financialExposure} P.${finding.page} §${finding.paragraph} ${severityText}`,
        badge: severityText,
        severity: finding.severity,
        targetType: 'finding',
        payload: finding.id,
      });
    }
  }

  // 3. Navigation
  if (activeTab !== 'landing') {
    items.push({
      id: 'nav-landing',
      category: 'navigation',
      title: isFr ? 'Aller à l’accueil' : 'Go to Home',
      subtitle: isFr ? 'Présentation et widget d’essai' : 'Overview and instant try widget',
      keywords: 'home accueil landing start',
      targetType: 'tab',
      payload: 'landing',
    });
  }

  if (currentReport && activeTab !== 'audit') {
    items.push({
      id: 'nav-active-audit',
      category: 'navigation',
      title: isFr ? 'Revenir à l’espace d’audit actif' : 'Return to active audit workspace',
      subtitle: currentReport.fileName,
      keywords: 'workspace audit split screen document',
      targetType: 'tab',
      payload: 'audit',
    });
  }

  items.push({
    id: 'nav-vault',
    category: 'navigation',
    title: isFr ? 'Ouvrir le Coffre-fort local' : 'Open Local Vault',
    subtitle: isFr
      ? `${history.length} rapport(s) archivé(s)`
      : `${history.length} archived report(s)`,
    keywords: 'vault coffre fort history archive reports',
    targetType: 'tab',
    payload: 'vault',
  });

  items.push({
    id: 'nav-playbook',
    category: 'navigation',
    title: isFr ? 'Ouvrir le Playbook Studio' : 'Open Playbook Studio',
    subtitle: isFr
      ? 'Personnaliser plafond de responsabilité, paiement et PI'
      : 'Customize liability cap, payment terms, and IP triggers',
    keywords: 'playbook studio policy rules liability payment ip regles',
    targetType: 'playbook',
  });

  items.push({
    id: 'nav-privacy',
    category: 'navigation',
    title: isFr ? 'Paramètres Confidentialité & Purge' : 'Privacy & Purge Controls',
    subtitle: isFr
      ? 'Gestion PII, Zéro Rétention et effacement'
      : 'PII redaction, Zero-Retention & wipe controls',
    keywords: 'privacy rgpd purge delete effacer coffre',
    targetType: 'privacy',
  });

  items.push({
    id: 'nav-billing',
    category: 'navigation',
    title: isFr ? 'Facturation & Crédits d’audit' : 'Billing & Audit Credits',
    subtitle: isFr
      ? `Solde actuel : ${credits} crédit(s)`
      : `Current balance: ${credits} credit(s)`,
    keywords: 'billing credits pack euro facturation recharger',
    badge: `${credits} cr.`,
    targetType: 'billing',
  });

  // 4. Vault History
  for (const report of history.slice(0, 8)) {
    items.push({
      id: `vault-${report.id}`,
      category: 'vault',
      title: report.fileName,
      subtitle: isFr
        ? `Score ${Math.round(report.riskScore)}/100 · ${report.findings.length} clauses`
        : `Risk ${Math.round(report.riskScore)}/100 · ${report.findings.length} findings`,
      keywords: `${report.contractType} ${report.userRole} ${report.financialHeadline}`,
      badge: `${Math.round(report.riskScore)}/100`,
      severity:
        report.riskScore >= 70
          ? 'CRITICAL'
          : report.riskScore >= 40
            ? 'MEDIUM'
            : 'INFO',
      targetType: 'open-vault-report',
      payload: report.id,
    });
  }

  return items;
}
