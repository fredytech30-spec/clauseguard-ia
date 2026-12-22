'use client';

import React, { useState } from 'react';
import {
  Check,
  CreditCard,
  ExternalLink,
  FileText,
  Lock,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import type { AuditReport, ContractRole, Lang } from '@/lib/types';

interface VaultAndBillingProps {
  lang: Lang;
  history: AuditReport[];
  credits: number;
  zeroRetentionDefault: boolean;
  onToggleZeroRetentionDefault: (v: boolean) => void;
  onOpenReport: (r: AuditReport) => void;
  onDeleteReport: (id: string) => void;
  onPurgeAll: () => void;
  onAddCredits: (n: number) => void;
  initialSection?: 'vault' | 'privacy' | 'billing';
}

type SectionKey = 'vault' | 'privacy' | 'billing';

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
    return 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]';
  }
  if (score >= 40) {
    return 'border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]';
  }
  return 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]';
}

export function VaultAndBilling({
  lang,
  history,
  credits,
  zeroRetentionDefault,
  onToggleZeroRetentionDefault,
  onOpenReport,
  onDeleteReport,
  onPurgeAll,
  onAddCredits,
  initialSection = 'vault',
}: VaultAndBillingProps) {
  const [activeSection, setActiveSection] = useState<SectionKey>(initialSection);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(null), 2800);
  };

  const handlePurge = () => {
    onPurgeAll();
    setConfirmPurge(false);
    showToast(
      lang === 'fr'
        ? 'Historique local entièrement purgé.'
        : 'Local vault completely purged.'
    );
  };

  const handleTopUp = (amount: number, label: string) => {
    onAddCredits(amount);
    showToast(
      lang === 'fr'
        ? `+${amount} crédits ajoutés (${label} · Démo).`
        : `+${amount} credits added (${label} · Demo).`
    );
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
      <div className="flex flex-col justify-between gap-4 border-b border-[#E7E5E4] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[#78716C]">
            {lang === 'fr' ? 'Espace de gouvernance' : 'Governance Workspace'}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#0F172A]">
            {lang === 'fr'
              ? 'Coffre-fort, Confidentialité & Crédits'
              : 'Vault, Privacy & Billing'}
          </h1>
        </div>

        {/* Crisp Segmented Navigation */}
        <nav
          aria-label="Workspace sections"
          className="inline-flex rounded-md border border-[#E7E5E4] bg-[#F4F3EF] p-0.5"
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
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                  isActive
                    ? 'bg-[#FFFFFF] text-[#0F172A] shadow-sm'
                    : 'text-[#57534E] hover:text-[#0F172A]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{lang === 'fr' ? item.labelFr : item.labelEn}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Inline Toast Feedback */}
      {toastMessage && (
        <div className="mt-4 flex items-center gap-2 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs font-medium text-[#15803D]">
          <Check className="h-4 w-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* SECTION 1: LINEAR-STYLE HISTORY TABLE */}
      {activeSection === 'vault' && (
        <section className="mt-6">
          <div className="overflow-hidden rounded-lg border border-[#E7E5E4] bg-[#FFFFFF]">
            <div className="flex items-center justify-between border-b border-[#E7E5E4] bg-[#FAFAF9] px-4 py-3">
              <div className="text-xs font-semibold text-[#0F172A]">
                {lang === 'fr' ? 'Audits récents (stockage local)' : 'Recent Audits (Local Vault)'}
              </div>
              <span className="font-mono text-[11px] text-[#78716C] tabular-nums">
                {history.length} {lang === 'fr' ? 'documents' : 'documents'}
              </span>
            </div>

            {history.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <FileText className="mx-auto h-7 w-7 text-[#A8A29E]" />
                <p className="mt-3 text-sm font-medium text-[#0F172A]">
                  {lang === 'fr' ? 'Aucun audit enregistré' : 'No saved audits yet'}
                </p>
                <p className="mt-1 text-xs text-[#57534E]">
                  {lang === 'fr'
                    ? 'Les audits effectués hors mode Zéro Rétention apparaissent ici.'
                    : 'Audits run outside Zero-Retention mode appear here.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E7E5E4] bg-[#FFFFFF] text-[11px] font-medium uppercase tracking-wider text-[#78716C]">
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Document' : 'Document'}</th>
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Rôle' : 'Role'}</th>
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Score' : 'Risk Score'}</th>
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Clauses' : 'Findings'}</th>
                      <th className="px-4 py-2.5">{lang === 'fr' ? 'Date' : 'Date'}</th>
                      <th className="px-4 py-2.5 text-right">{lang === 'fr' ? 'Actions' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5E4]">
                    {history.map((item) => {
                      const criticalCount = item.findings.filter(
                        (f) => f.severity === 'CRITICAL'
                      ).length;
                      return (
                        <tr
                          key={item.id}
                          className="transition-colors hover:bg-[#FAFAF9]"
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-[#78716C]" />
                              <span className="max-w-[240px] truncate font-medium text-[#0F172A]">
                                {item.fileName}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#57534E]">
                            {ROLE_SHORT[lang][item.userRole]}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${getRiskBadge(
                                item.riskScore
                              )}`}
                            >
                              {Math.round(item.riskScore)}/100
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#57534E] tabular-nums">
                            {item.findings.length}{' '}
                            {criticalCount > 0 && (
                              <span className="ml-1 font-medium text-[#DC2626]">
                                ({criticalCount}{' '}
                                {lang === 'fr' ? 'crit.' : 'crit.'})
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-[#78716C] tabular-nums">
                            {formatDate(item.analyzedAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenReport(item)}
                                className="inline-flex items-center gap-1 rounded border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#0F172A] transition-colors hover:bg-[#F4F3EF]"
                              >
                                <ExternalLink className="h-3 w-3" />
                                {lang === 'fr' ? 'Ouvrir' : 'Open'}
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteReport(item.id)}
                                aria-label={lang === 'fr' ? 'Supprimer' : 'Delete'}
                                className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#E7E5E4] bg-[#FFFFFF] text-[#78716C] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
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

      {/* SECTION 2: ZERO-RETENTION PRIVACY CENTER */}
      {activeSection === 'privacy' && (
        <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Zero-Retention Toggle Card */}
          <div className="rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]">
                  <Lock className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    {lang === 'fr'
                      ? 'Mode Zéro Rétention par défaut'
                      : 'Zero-Retention Mode by Default'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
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
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
                  zeroRetentionDefault
                    ? 'border-[#15803D] bg-[#15803D]'
                    : 'border-[#D6D3D1] bg-[#E7E5E4]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[#FFFFFF] shadow transition-transform ${
                    zeroRetentionDefault ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#E7E5E4] pt-4 text-[11px]">
              <div className="rounded border border-[#E7E5E4] bg-[#FAFAF9] p-2.5">
                <div className="font-semibold text-[#0F172A]">
                  {lang === 'fr' ? 'Masquage PII automatique' : 'Automatic PII Redaction'}
                </div>
                <p className="mt-0.5 text-[#57534E]">
                  {lang === 'fr'
                    ? 'IBAN, emails, téléphones et SIRET anonymisés avant analyse.'
                    : 'IBAN, emails, phone numbers, and tax IDs masked prior to analysis.'}
                </p>
              </div>
              <div className="rounded border border-[#E7E5E4] bg-[#FAFAF9] p-2.5">
                <div className="font-semibold text-[#0F172A]">
                  {lang === 'fr' ? 'Aucun entraînement IA' : 'Zero AI Training'}
                </div>
                <p className="mt-0.5 text-[#57534E]">
                  {lang === 'fr'
                    ? 'Vos documents ne servent jamais à entraîner un modèle.'
                    : 'Your contracts are never used to train foundation models.'}
                </p>
              </div>
            </div>
          </div>

          {/* 1-Click Local Purge Card */}
          <div className="flex flex-col justify-between rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5">
            <div>
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    {lang === 'fr' ? 'Purge cryptographique locale' : '1-Click Local Vault Purge'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#57534E]">
                    {lang === 'fr'
                      ? 'Effacez immédiatement l’ensemble des rapports d’audit stockés dans ce navigateur. Cette action est irréversible.'
                      : 'Immediately wipe all stored audit reports from this browser. This action cannot be undone.'}
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded border border-[#E7E5E4] bg-[#FAFAF9] px-3 py-2 text-xs text-[#57534E] tabular-nums">
                {lang === 'fr'
                  ? `Éléments actuellement stockés : ${history.length} rapport(s)`
                  : `Currently stored items: ${history.length} report(s)`}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-[#E7E5E4] pt-4">
              {confirmPurge ? (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmPurge(false)}
                    className="rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F4F3EF]"
                  >
                    {lang === 'fr' ? 'Annuler' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handlePurge}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#DC2626] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] hover:bg-[#B91C1C]"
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
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-1.5 text-xs font-medium text-[#DC2626] transition-colors hover:bg-[#FEE2E2] disabled:cursor-not-allowed disabled:opacity-50"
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
          <div className="flex flex-col justify-between gap-4 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5 sm:flex-row sm:items-center">
            <div>
              <span className="font-mono text-[11px] uppercase tracking-wider text-[#78716C]">
                {lang === 'fr' ? 'Solde d’audits disponible' : 'Available Audit Balance'}
              </span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-bold tracking-tight text-[#0F172A] tabular-nums">
                  {credits}
                </span>
                <span className="text-xs font-medium text-[#57534E]">
                  {lang === 'fr' ? 'crédits d’audit' : 'audit credits'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleTopUp(5, 'Demo Top-up')}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0F172A] px-3.5 py-2 text-xs font-medium text-[#FFFFFF] transition-colors hover:bg-[#1E293B]"
              >
                <Plus className="h-3.5 w-3.5" />
                {lang === 'fr' ? '+5 crédits (Démo)' : '+5 Demo Credits'}
              </button>
            </div>
          </div>

          {/* 3 Stripe-Ready Plans Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Pay-Per-Contract ($9) */}
            <div className="flex flex-col justify-between rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    {lang === 'fr' ? 'À l’acte' : 'Pay-Per-Contract'}
                  </h3>
                  <span className="rounded border border-[#E7E5E4] bg-[#FAFAF9] px-2 py-0.5 font-mono text-[10px] text-[#57534E]">
                    STRIPE
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-2xl font-bold text-[#0F172A] tabular-nums">$9</span>
                  <span className="text-xs text-[#78716C]">
                    / {lang === 'fr' ? 'contrat' : 'contract'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#57534E]">
                  {lang === 'fr'
                    ? 'Idéal pour un bail, un contrat de prestation ou une offre d’emploi ponctuelle.'
                    : 'Ideal for a one-off lease, freelance agreement, or job offer.'}
                </p>
                <ul className="mt-4 space-y-2 border-t border-[#E7E5E4] pt-4 text-xs text-[#334155]">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{lang === 'fr' ? '1 audit complet + citations vérifiées' : '1 full audit + verified quotes'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{lang === 'fr' ? 'Email de négociation & Redlines' : 'Negotiation email & Redlines'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{lang === 'fr' ? 'Export PDF & Zéro Rétention' : 'PDF export & Zero-Retention'}</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => handleTopUp(1, 'Pay-Per-Contract $9')}
                className="mt-5 w-full rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F4F3EF]"
              >
                {lang === 'fr' ? 'Acheter 1 crédit ($9)' : 'Buy 1 Credit ($9)'}
              </button>
            </div>

            {/* Pro ($19/mo) */}
            <div className="flex flex-col justify-between rounded-lg border-2 border-[#0F172A] bg-[#FFFFFF] p-5">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#0F172A]">Pro</h3>
                  <span className="inline-flex items-center gap-1 rounded bg-[#0F172A] px-2 py-0.5 text-[10px] font-semibold text-[#FFFFFF]">
                    <Zap className="h-3 w-3" />
                    {lang === 'fr' ? 'Populaire' : 'Popular'}
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-2xl font-bold text-[#0F172A] tabular-nums">$19</span>
                  <span className="text-xs text-[#78716C]">
                    / {lang === 'fr' ? 'mois' : 'mo'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#57534E]">
                  {lang === 'fr'
                    ? 'Pour freelances actifs, consultants et fondateurs qui signent chaque mois.'
                    : 'For active freelancers, consultants, and founders signing monthly.'}
                </p>
                <ul className="mt-4 space-y-2 border-t border-[#E7E5E4] pt-4 text-xs text-[#334155]">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{lang === 'fr' ? '15 audits / mois inclus' : '15 audits / month included'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{lang === 'fr' ? '3 tons de négociation + redlines' : '3 negotiation tones + redlines'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{lang === 'fr' ? 'Coffre-fort chiffré & masquage PII' : 'Encrypted vault & PII redaction'}</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => handleTopUp(15, 'Pro Plan $19/mo')}
                className="mt-5 w-full rounded-md bg-[#0F172A] px-3 py-2 text-xs font-medium text-[#FFFFFF] transition-colors hover:bg-[#1E293B]"
              >
                {lang === 'fr' ? 'Activer Pro (+15 crédits)' : 'Activate Pro (+15 credits)'}
              </button>
            </div>

            {/* Agency ($49/mo) */}
            <div className="flex flex-col justify-between rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] p-5">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    {lang === 'fr' ? 'Agence / Cabinet' : 'Agency'}
                  </h3>
                  <span className="rounded border border-[#E7E5E4] bg-[#FAFAF9] px-2 py-0.5 font-mono text-[10px] text-[#57534E]">
                    TEAM
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-1">
                  <span className="text-2xl font-bold text-[#0F172A] tabular-nums">$49</span>
                  <span className="text-xs text-[#78716C]">
                    / {lang === 'fr' ? 'mois' : 'mo'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#57534E]">
                  {lang === 'fr'
                    ? 'Pour studios, ESN et directions achats gérant de forts volumes.'
                    : 'For studios, agencies, and ops teams handling high contract volume.'}
                </p>
                <ul className="mt-4 space-y-2 border-t border-[#E7E5E4] pt-4 text-xs text-[#334155]">
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{lang === 'fr' ? '60 audits / mois + API prête' : '60 audits / month + API ready'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{lang === 'fr' ? 'Playbooks de clauses personnalisés' : 'Custom clause playbooks'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-3.5 w-3.5 text-[#15803D]" />
                    <span>{lang === 'fr' ? 'Politique Zéro Rétention forcée' : 'Enforced Zero-Retention policy'}</span>
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={() => handleTopUp(60, 'Agency Plan $49/mo')}
                className="mt-5 w-full rounded-md border border-[#E7E5E4] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F4F3EF]"
              >
                {lang === 'fr' ? 'Activer Agence (+60 crédits)' : 'Activate Agency (+60 credits)'}
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
