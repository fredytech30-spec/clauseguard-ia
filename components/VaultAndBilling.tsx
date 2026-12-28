'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  ExternalLink,
  FileSearch,
  FileText,
  Lock,
  Plus,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  AuditReport,
  ContractRole,
  CustomPlaybookPolicy,
  Lang,
  VaultSection,
} from '@/lib/types';
import {
  DEFAULT_PLAYBOOK_POLICY,
  countCustomizedPolicyRules,
} from '@/lib/domain/playbook-policy';
import {
  DEMO_TOP_UP_CREDITS,
  getLocalizedPricingPlans,
  type LocalizedPlanView,
} from '@/lib/domain/plans';
import { EmptyState } from '@/components/EmptyState';
import { PlaybookEditor } from '@/components/PlaybookEditor';
import { useToast } from '@/components/ToastProvider';

interface VaultAndBillingProps {
  lang: Lang;
  history: AuditReport[];
  credits: number;
  zeroRetentionDefault: boolean;
  onToggleZeroRetentionDefault: (v: boolean) => void;
  playbookPolicy?: CustomPlaybookPolicy;
  onChangePlaybookPolicy?: (nextPolicy: CustomPlaybookPolicy) => void;
  onOpenReport: (r: AuditReport) => void;
  onDeleteReport: (id: string) => void;
  onPurgeAll: () => void;
  onAddCredits: (n: number) => void;
  onStartNewAudit?: () => void;
  initialSection?: VaultSection;
}

const ROLE_SHORT: Record<Lang, Record<ContractRole, string>> = {
  fr: {
    freelancer: 'Freelance',
    tenant: 'Locataire',
    client: 'Client',
    employee: 'Salarié',
  },
  en: {
    freelancer: 'Freelancer',
    tenant: 'Tenant',
    client: 'Client',
    employee: 'Employee',
  },
};

function getRiskBadge(score: number) {
  if (score >= 70) {
    return 'border-critical/30 bg-critical/5 text-critical';
  }
  if (score >= 40) {
    return 'border-caution/30 bg-caution/5 text-caution';
  }
  return 'border-safe/30 bg-safe/5 text-safe';
}

export function VaultAndBilling({
  lang,
  history,
  credits,
  zeroRetentionDefault,
  onToggleZeroRetentionDefault,
  playbookPolicy = DEFAULT_PLAYBOOK_POLICY,
  onChangePlaybookPolicy,
  onOpenReport,
  onDeleteReport,
  onPurgeAll,
  onAddCredits,
  onStartNewAudit,
  initialSection = 'vault',
}: VaultAndBillingProps) {
  const [activeSection, setActiveSection] = useState<VaultSection>(initialSection);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const toast = useToast();
  const plans = getLocalizedPricingPlans(lang);
  const customizedRuleCount = countCustomizedPolicyRules(playbookPolicy);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const handlePurge = () => {
    onPurgeAll();
    setConfirmPurge(false);
    toast.success(
      lang === 'fr'
        ? 'Historique local entièrement purgé.'
        : 'Local vault completely purged.'
    );
  };

  const handleDelete = (item: AuditReport) => {
    onDeleteReport(item.id);
    toast.info(
      lang === 'fr'
        ? `Rapport « ${item.fileName} » supprimé.`
        : `Report "${item.fileName}" deleted.`
    );
  };

  const handleTopUp = (amount: number, label: string) => {
    onAddCredits(amount);
    toast.success(
      lang === 'fr'
        ? `+${amount} crédits ajoutés (${label} · Démo).`
        : `+${amount} credits added (${label} · Demo).`
    );
  };

  const handleSelectPlan = (plan: LocalizedPlanView) => {
    handleTopUp(plan.credits, `${plan.name} · ${plan.priceFormatted}`);
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      {/* Page Header & Section Navigation */}
      <div className="flex flex-col justify-between gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            {lang === 'fr' ? 'Espace de gouvernance' : 'Governance Workspace'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-obsidian">
            {lang === 'fr'
              ? 'Coffre-fort, Confidentialité & Crédits'
              : 'Vault, Privacy & Billing'}
          </h1>
        </div>

        {/* Crisp Segmented Navigation */}
        <nav
          aria-label="Workspace sections"
          className="inline-flex rounded-md border border-hairline bg-stonebg p-0.5"
        >
          {(
            [
              {
                id: 'vault',
                icon: FileText,
                labelFr: `Historique (${history.length})`,
                labelEn: `Vault (${history.length})`,
              },
              {
                id: 'playbook',
                icon: SlidersHorizontal,
                labelFr:
                  customizedRuleCount > 0
                    ? `Playbook (${customizedRuleCount})`
                    : 'Playbook Studio',
                labelEn:
                  customizedRuleCount > 0
                    ? `Playbook (${customizedRuleCount})`
                    : 'Playbook Studio',
              },
              {
                id: 'privacy',
                icon: Shield,
                labelFr: 'Confidentialité',
                labelEn: 'Privacy',
              },
              {
                id: 'billing',
                icon: CreditCard,
                labelFr: `Crédits (${credits})`,
                labelEn: `Billing (${credits})`,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors duration-150 tabular-nums ${
                  isActive
                    ? 'bg-surface text-obsidian shadow-sm'
                    : 'text-ink-subtle hover:text-obsidian'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{lang === 'fr' ? item.labelFr : item.labelEn}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* SECTION 1: LINEAR-STYLE HISTORY TABLE */}
      {activeSection === 'vault' && (
        <section className="mt-6">
          <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
            <div className="flex items-center justify-between border-b border-hairline bg-alabaster px-4 py-3">
              <div className="text-xs font-semibold text-obsidian">
                {lang === 'fr' ? 'Audits récents (stockage local)' : 'Recent Audits (Local Vault)'}
              </div>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {history.length} {lang === 'fr' ? 'documents' : 'documents'}
              </span>
            </div>

            {history.length === 0 ? (
              <EmptyState
                variant="vault"
                className="border-0 rounded-none py-12"
                title={
                  lang === 'fr'
                    ? 'Votre coffre-fort local est prêt'
                    : 'Your local vault is ready'
                }
                description={
                  lang === 'fr'
                    ? 'Désactivez le mode Zéro Rétention lors d’un audit pour conserver une trace locale chiffrable et exporter vos rapports à tout moment.'
                    : 'Disable Zero-Retention mode during an audit to keep a local history of reports and reopen or export them anytime.'
                }
                action={
                  onStartNewAudit
                    ? {
                        label:
                          lang === 'fr'
                            ? 'Auditer un contrat'
                            : 'Audit a contract',
                        onClick: onStartNewAudit,
                        icon: <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />,
                      }
                    : undefined
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-hairline bg-surface text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Document' : 'Document'}</th>
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Rôle' : 'Role'}</th>
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Score' : 'Risk Score'}</th>
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Clauses' : 'Findings'}</th>
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Date' : 'Date'}</th>
                      <th className="px-4 py-2.5 text-right">{lang === 'fr' ? 'Actions' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {history.map((item) => {
                      const criticalCount = item.findings.filter(
                        (f) => f.severity === 'CRITICAL'
                      ).length;
                      return (
                        <tr
                          key={item.id}
                          className="transition-colors duration-150 hover:bg-alabaster"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                              <span className="max-w-[240px] truncate font-medium text-obsidian">
                                {item.fileName}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-ink-subtle">
                            {ROLE_SHORT[lang][item.userRole]}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${getRiskBadge(
                                item.riskScore
                              )}`}
                            >
                              {Math.round(item.riskScore)}/100
                            </span>
                          </td>
                          <td className="px-4 py-3 text-ink-subtle tabular-nums">
                            {item.findings.length}{' '}
                            {criticalCount > 0 && (
                              <span className="ml-1 font-medium text-critical">
                                ({criticalCount}{' '}
                                {lang === 'fr' ? 'crit.' : 'crit.'})
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-ink-muted tabular-nums">
                            {formatDate(item.analyzedAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenReport(item)}
                                className="inline-flex items-center gap-1 rounded border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
                              >
                                <ExternalLink className="h-3 w-3" />
                                {lang === 'fr' ? 'Ouvrir' : 'Open'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item)}
                                aria-label={lang === 'fr' ? 'Supprimer' : 'Delete'}
                                className="inline-flex h-6 w-6 items-center justify-center rounded border border-hairline bg-surface text-ink-muted transition-colors duration-150 hover:border-critical-border hover:bg-critical-surface hover:text-critical"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 2: PLAYBOOK STUDIO */}
      {activeSection === 'playbook' && (
        <PlaybookEditor
          lang={lang}
          policy={playbookPolicy}
          onChangePolicy={(nextPolicy) => {
            onChangePlaybookPolicy?.(nextPolicy);
          }}
          onStartNewAudit={onStartNewAudit}
        />
      )}

      {/* SECTION 3: ZERO-RETENTION PRIVACY CENTER */}
      {activeSection === 'privacy' && (
        <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Zero-Retention Toggle Card */}
          <div className="rounded-lg border border-hairline bg-surface p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-safe-border bg-safe-surface text-safe">
                  <Lock className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-obsidian">
                    {lang === 'fr'
                      ? 'Mode Zéro Rétention par défaut'
                      : 'Zero-Retention Mode by Default'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
                    {lang === 'fr'
                      ? 'Lorsque ce mode est actif, vos contrats ne sont jamais sauvegardés dans l’historique local ni persistés côté serveur. Seule la session active en mémoire vive existe.'
                      : 'When enabled, contracts are never saved to local history or persisted server-side. Only the active in-memory session exists.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={zeroRetentionDefault}
                onClick={() => onToggleZeroRetentionDefault(!zeroRetentionDefault)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-150 ${
                  zeroRetentionDefault
                    ? 'border-safe bg-safe'
                    : 'border-hairline-strong bg-hairline'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-surface shadow transition-transform duration-150 ${
                    zeroRetentionDefault ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-hairline pt-4 text-xs">
              <div className="rounded border border-hairline bg-alabaster p-2.5">
                <div className="font-semibold text-obsidian">
                  {lang === 'fr' ? 'Masquage PII automatique' : 'Automatic PII Redaction'}
                </div>
                <p className="mt-0.5 text-ink-subtle">
                  {lang === 'fr'
                    ? 'IBAN, emails, téléphones et SIRET anonymisés avant analyse.'
                    : 'IBAN, emails, phone numbers, and tax IDs masked prior to analysis.'}
                </p>
              </div>
              <div className="rounded border border-hairline bg-alabaster p-2.5">
                <div className="font-semibold text-obsidian">
                  {lang === 'fr' ? 'Aucun entraînement IA' : 'Zero AI Training'}
                </div>
                <p className="mt-0.5 text-ink-subtle">
                  {lang === 'fr'
                    ? 'Vos documents ne servent jamais à entraîner un modèle.'
                    : 'Your contracts are never used to train foundation models.'}
                </p>
              </div>
            </div>
          </div>

          {/* 1-Click Local Purge Card */}
          <div className="flex flex-col justify-between rounded-lg border border-hairline bg-surface p-5">
            <div>
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-critical-border bg-critical-surface text-critical">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-obsidian">
                    {lang === 'fr' ? 'Purge cryptographique locale' : '1-Click Local Vault Purge'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
                    {lang === 'fr'
                      ? 'Effacez immédiatement l’ensemble des rapports d’audit stockés dans ce navigateur. Cette action est irréversible.'
                      : 'Immediately wipe all stored audit reports from this browser. This action cannot be undone.'}
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded border border-hairline bg-alabaster px-3 py-2 text-xs text-ink-subtle tabular-nums">
                {lang === 'fr'
                  ? `Éléments actuellement stockés : ${history.length} rapport(s)`
                  : `Currently stored items: ${history.length} report(s)`}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-hairline pt-4">
              {confirmPurge ? (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmPurge(false)}
                    className="rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-obsidian hover:bg-stonebg"
                  >
                    {lang === 'fr' ? 'Annuler' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handlePurge}
                    className="inline-flex items-center gap-1.5 rounded-md bg-critical px-3 py-1.5 text-xs font-medium text-surface hover:bg-critical"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {lang === 'fr' ? 'Confirmer la purge' : 'Confirm Purge'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={history.length === 0}
                  onClick={() => setConfirmPurge(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-critical-border bg-critical-surface px-3.5 py-1.5 text-xs font-medium text-critical transition-colors duration-150 hover:bg-critical-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {lang === 'fr' ? 'Tout purger en 1 clic' : 'Purge All in 1 Click'}
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 3: STRIPE-READY CREDITS & PLANS */}
      {activeSection === 'billing' && (
        <section className="mt-6 space-y-5">
          {/* Current Balance Banner */}
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-hairline bg-surface p-5 sm:flex-row sm:items-center">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                {lang === 'fr' ? 'Solde d’audits disponible' : 'Available Audit Balance'}
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-bold tracking-tight text-obsidian tabular-nums">
                  {credits}
                </span>
                <span className="text-xs font-medium text-ink-subtle">
                  {lang === 'fr' ? 'crédits d’audit' : 'audit credits'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleTopUp(
                    DEMO_TOP_UP_CREDITS,
                    lang === 'fr' ? 'Recharge démo' : 'Demo Top-up'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md bg-obsidian px-3.5 py-2 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                {lang === 'fr'
                  ? `+${DEMO_TOP_UP_CREDITS} crédits (Démo)`
                  : `+${DEMO_TOP_UP_CREDITS} Demo Credits`}
              </button>
            </div>
          </div>

          {/* 3 Stripe-Ready EUR Plans Grid (Single Source of Truth) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {plans.map((plan) => (
              <div
                key={plan.id}
                className={`flex flex-col justify-between rounded-lg bg-surface p-5 ${
                  plan.highlight
                    ? 'border-2 border-obsidian'
                    : 'border border-hairline'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-obsidian">
                      {plan.name}
                    </h3>
                    {plan.badgeLabel ? (
                      <span className="inline-flex items-center gap-1 rounded bg-obsidian px-2 py-0.5 text-xs font-semibold text-surface">
                        <Zap className="h-3 w-3" />
                        {plan.badgeLabel}
                      </span>
                    ) : (
                      <span className="rounded border border-hairline bg-alabaster px-2 py-0.5 font-mono text-xs text-ink-subtle">
                        {plan.badgeTag}
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-baseline gap-x-1.5 gap-y-1">
                    <span className="text-2xl font-bold text-obsidian tabular-nums">
                      {plan.priceFormatted}
                    </span>
                    <span className="text-xs text-ink-muted">
                      / {plan.cadenceLabel}
                    </span>
                    {plan.savingsPercent > 0 && (
                      <span className="ml-auto rounded border border-safe-border bg-safe-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-safe-strong tabular-nums">
                        -{plan.savingsPercent}%
                      </span>
                    )}
                  </div>

                  <p className="mt-1 font-mono text-xs text-ink-subtle tabular-nums">
                    {plan.unitLabel} · {plan.unitPriceFormatted} / audit
                  </p>

                  <p className="mt-2 text-xs text-ink-subtle">
                    {plan.description}
                  </p>

                  <ul className="mt-4 space-y-2 border-t border-hairline pt-4 text-xs text-ink-secondary">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-center gap-2">
                        <Check className="h-3.5 w-3.5 shrink-0 text-safe" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectPlan(plan)}
                  className={`mt-5 w-full rounded-md px-3 py-2 text-xs font-medium transition-colors duration-150 ${
                    plan.highlight
                      ? 'bg-obsidian text-surface hover:bg-obsidian-hover'
                      : 'border border-hairline bg-surface text-obsidian hover:bg-stonebg'
                  }`}
                >
                  {plan.billingCtaLabel}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
