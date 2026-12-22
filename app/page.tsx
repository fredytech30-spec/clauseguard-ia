'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  EyeOff,
  FileSearch,
  Lock,
  Scale,
  ShieldCheck,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { HeroTryWidget } from '@/components/HeroTryWidget';
import { UploadContextPicker } from '@/components/UploadContextPicker';
import { AuditWorkspace } from '@/components/AuditWorkspace';
import { NegotiationComposer } from '@/components/NegotiationComposer';
import { VaultAndBilling } from '@/components/VaultAndBilling';
import { CommandPalette } from '@/components/CommandPalette';
import { useToast } from '@/components/ToastProvider';
import {
  buildCommandItems,
  type CommandItem,
} from '@/lib/domain/command-palette';
import type { AuditReport, ContractRole, Lang } from '@/lib/types';

type ActiveTab = 'landing' | 'upload' | 'audit' | 'negotiate' | 'vault';
type VaultSection = 'vault' | 'privacy' | 'billing';

const STORAGE_KEYS = {
  vault: 'clauseguard_vault_v1',
  credits: 'clauseguard_credits_v1',
  zeroRetention: 'clauseguard_zero_retention_v1',
} as const;

export default function ClauseGuardPage() {
  const [lang, setLang] = useState<Lang>('fr');
  const [activeTab, setActiveTab] = useState<ActiveTab>('landing');
  const [vaultInitialSection, setVaultInitialSection] = useState<VaultSection>('vault');

  // Persistent state
  const [credits, setCredits] = useState<number>(3);
  const [zeroRetentionDefault, setZeroRetentionDefault] = useState<boolean>(true);
  const [history, setHistory] = useState<AuditReport[]>([]);
  const [hydrated, setHydrated] = useState<boolean>(false);

  // Audit session state
  const [prefillText, setPrefillText] = useState<string | undefined>(undefined);
  const [prefillRole, setPrefillRole] = useState<ContractRole | undefined>(undefined);
  const [currentReport, setCurrentReport] = useState<AuditReport | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [loadingStepIndex, setLoadingStepIndex] = useState<number>(0);
  const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(false);
  const [focusedFindingRequest, setFocusedFindingRequest] = useState<{
    id: string;
    nonce: number;
  } | null>(null);
  const toast = useToast();

  // Hydrate from localStorage on mount
  useEffect(() => {
    try {
      const savedVault = window.localStorage.getItem(STORAGE_KEYS.vault);
      if (savedVault) {
        const parsed = JSON.parse(savedVault) as AuditReport[];
        if (Array.isArray(parsed)) {
          setHistory(parsed);
        }
      }

      const savedCredits = window.localStorage.getItem(STORAGE_KEYS.credits);
      if (savedCredits !== null) {
        const num = Number.parseInt(savedCredits, 10);
        if (!Number.isNaN(num) && num >= 0) {
          setCredits(num);
        }
      }

      const savedZero = window.localStorage.getItem(STORAGE_KEYS.zeroRetention);
      if (savedZero !== null) {
        setZeroRetentionDefault(savedZero === 'true');
      }
    } catch {
      // Ignore storage access errors in restricted environments
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist credits
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.credits, String(credits));
    } catch {
      // Ignore storage errors
    }
  }, [credits, hydrated]);

  // Persist zero-retention preference
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.zeroRetention,
        String(zeroRetentionDefault)
      );
    } catch {
      // Ignore storage errors
    }
  }, [zeroRetentionDefault, hydrated]);

  // Persist vault history
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.vault, JSON.stringify(history));
    } catch {
      // Ignore storage errors
    }
  }, [history, hydrated]);

  // Step feedback timer while analyzing
  useEffect(() => {
    if (!isAnalyzing) {
      setLoadingStepIndex(0);
      return;
    }

    const timer = window.setInterval(() => {
      setLoadingStepIndex((prev) => (prev < 3 ? prev + 1 : prev));
    }, 650);

    return () => window.clearInterval(timer);
  }, [isAnalyzing]);

  const loadingSteps =
    lang === 'fr'
      ? [
          'Anonymisation des données sensibles (PII, IBAN, emails)...',
          'Découpage des articles et contrôle des playbooks juridiques...',
          'Vérification mot-pour-mot des citations et calcul d’exposition...',
          'Rédaction des contre-propositions (redlines) prêtes à négocier...',
        ]
      : [
          'Redacting sensitive PII (IBANs, emails, identifiers)...',
          'Segmenting clauses and evaluating legal playbooks...',
          'Verifying exact quote anchors and financial exposure...',
          'Drafting ready-to-send redline counter-proposals...',
        ];

  const handleTabChange = (tab: 'landing' | 'upload' | 'vault') => {
    if (tab === 'vault') {
      setVaultInitialSection('vault');
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenBilling = () => {
    setVaultInitialSection('billing');
    setActiveTab('vault');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartFullAudit = (text?: string, role?: ContractRole) => {
    setPrefillText(text);
    setPrefillRole(role);
    setActiveTab('upload');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAnalyze = async (payload: {
    text: string;
    fileName: string;
    role: ContractRole;
    zeroRetention: boolean;
    redactPii: boolean;
  }) => {
    if (credits <= 0) {
      toast.error(
        lang === 'fr'
          ? 'Ajoutez un pack depuis la facturation pour lancer un nouvel audit.'
          : 'Top up a credit pack in Billing to run a new audit.',
        {
          id: 'out-of-credits',
          title:
            lang === 'fr'
              ? 'Crédits d’audit épuisés'
              : 'No audit credits remaining',
          action: {
            label: lang === 'fr' ? 'Recharger des crédits' : 'Add credits',
            onClick: handleOpenBilling,
          },
        }
      );
      return;
    }

    setIsAnalyzing(true);
    setLoadingStepIndex(0);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: payload.text,
          fileName: payload.fileName,
          role: payload.role,
          zeroRetention: payload.zeroRetention,
          redactPii: payload.redactPii,
          lang,
        }),
      });

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errData.error ??
            (lang === 'fr'
              ? 'Erreur lors de l’analyse du contrat.'
              : 'Failed to analyze contract.')
        );
      }

      const report = (await response.json()) as AuditReport;

      // Deduct 1 credit
      setCredits((prev) => Math.max(0, prev - 1));

      // Save to localStorage vault ONLY when Zero-Retention is OFF
      if (!payload.zeroRetention) {
        setHistory((prev) => [report, ...prev.filter((item) => item.id !== report.id)].slice(0, 20));
      }

      // Pre-select CRITICAL and MEDIUM findings for negotiation
      const defaultSelected = report.findings
        .filter((f) => f.severity === 'CRITICAL' || f.severity === 'MEDIUM')
        .map((f) => f.id);

      setCurrentReport(report);
      setSelectedIds(defaultSelected);
      setActiveTab('audit');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast.success(
        lang === 'fr'
          ? `${report.fileName} — ${report.findings.length} clause(s) analysée(s), score ${Math.round(report.riskScore)}/100.`
          : `${report.fileName} — ${report.findings.length} finding(s) analyzed, risk score ${Math.round(report.riskScore)}/100.`,
        {
          title:
            lang === 'fr' ? 'Audit contractuel terminé' : 'Contract audit complete',
        }
      );
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : lang === 'fr'
            ? 'Impossible de contacter le moteur d’audit.'
            : 'Unable to reach the audit engine.';
      toast.error(message, {
        title: lang === 'fr' ? 'Échec de l’analyse' : 'Audit failed',
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleOpenReportFromVault = (report: AuditReport) => {
    setCurrentReport(report);
    const defaultSelected = report.findings
      .filter((f) => f.severity === 'CRITICAL' || f.severity === 'MEDIUM')
      .map((f) => f.id);
    setSelectedIds(defaultSelected);
    setActiveTab('audit');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteReport = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const handlePurgeAll = () => {
    setHistory([]);
    try {
      window.localStorage.removeItem(STORAGE_KEYS.vault);
    } catch {
      // Ignore storage errors
    }
  };

  const handleAddCredits = (count: number) => {
    setCredits((prev) => prev + count);
  };

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const commandItems = useMemo(
    () =>
      buildCommandItems({
        lang,
        activeTab,
        currentReport,
        history,
        credits,
        zeroRetentionDefault,
      }),
    [lang, activeTab, currentReport, history, credits, zeroRetentionDefault]
  );

  const handleSelectCommand = useCallback(
    (item: CommandItem) => {
      switch (item.targetType) {
        case 'tab': {
          const target = item.payload as ActiveTab;
          if (target === 'vault') {
            setVaultInitialSection('vault');
          }
          if (target === 'audit' && !currentReport) {
            setActiveTab('upload');
          } else {
            setActiveTab(target);
          }
          window.scrollTo({ top: 0, behavior: 'smooth' });
          break;
        }
        case 'billing':
          setVaultInitialSection('billing');
          setActiveTab('vault');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          break;
        case 'privacy':
          setVaultInitialSection('privacy');
          setActiveTab('vault');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          break;
        case 'finding':
          if (currentReport && item.payload) {
            setActiveTab('audit');
            setFocusedFindingRequest({ id: item.payload, nonce: Date.now() });
          }
          break;
        case 'negotiate':
          if (currentReport) {
            setActiveTab('negotiate');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
          break;
        case 'print':
          if (currentReport) {
            setActiveTab('audit');
            window.requestAnimationFrame(() => {
              window.print();
            });
          }
          break;
        case 'toggle-lang': {
          const nextLang: Lang = lang === 'fr' ? 'en' : 'fr';
          setLang(nextLang);
          toast.info(
            nextLang === 'fr'
              ? 'Interface basculée en Français.'
              : 'Interface switched to English.'
          );
          break;
        }
        case 'toggle-zero-retention': {
          const next = !zeroRetentionDefault;
          setZeroRetentionDefault(next);
          toast.info(
            lang === 'fr'
              ? next
                ? 'Mode Zéro Rétention activé par défaut.'
                : 'Sauvegarde locale dans le coffre-fort activée.'
              : next
                ? 'Default Zero-Retention mode enabled.'
                : 'Local vault persistence enabled.'
          );
          break;
        }
        case 'select-risks':
          if (currentReport) {
            const riskyIds = currentReport.findings
              .filter((f) => f.severity === 'CRITICAL' || f.severity === 'MEDIUM')
              .map((f) => f.id);
            setSelectedIds(riskyIds);
            setActiveTab('audit');
            toast.success(
              lang === 'fr'
                ? `${riskyIds.length} clause(s) prioritaire(s) sélectionnée(s) pour la négociation.`
                : `${riskyIds.length} priority finding(s) staged for negotiation.`
            );
          }
          break;
        case 'open-vault-report': {
          const targetReport = history.find((r) => r.id === item.payload);
          if (targetReport) {
            setCurrentReport(targetReport);
            const defaultSelected = targetReport.findings
              .filter((f) => f.severity === 'CRITICAL' || f.severity === 'MEDIUM')
              .map((f) => f.id);
            setSelectedIds(defaultSelected);
            setActiveTab('audit');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
          break;
        }
      }
    },
    [currentReport, history, lang, toast, zeroRetentionDefault]
  );

  const landingCopy = {
    fr: {
      eyebrow: 'AUDIT CONTRACTUEL INSTANTANÉ • DROIT FR & EU',
      headline: 'Signez vos contrats en toute lucidité, jamais à l’aveugle.',
      subheadline:
        'Détectez les clauses abusives en 15 secondes, chiffrez votre exposition financière et générez vos contre-propositions juridiques prêtes à envoyer.',
      primaryCta: 'Auditer un contrat complet',
      secondaryCta: 'Voir le coffre-fort',
      trustItems: [
        {
          icon: ShieldCheck,
          title: 'Citations vérifiées mot-pour-mot',
          desc: 'Chaque risque est ancré sur le paragraphe exact du contrat. Zéro hallucination.',
        },
        {
          icon: Lock,
          title: 'Zéro rétention par défaut',
          desc: 'Traitement en mémoire vive (RAM) uniquement. Aucun stockage serveur, aucun entraînement IA.',
        },
        {
          icon: EyeOff,
          title: 'Anonymisation PII automatique',
          desc: 'IBAN, emails, téléphones et identifiants sont masqués avant toute analyse.',
        },
        {
          icon: Scale,
          title: 'Playbooks FR & Européens',
          desc: 'Calibré pour les MSA Freelance, baux Loi 1989, CDI Cadre et NDA B2B.',
        },
      ],
      workflowEyebrow: 'MÉTHODE EN 3 ÉTAPES',
      workflowTitle: 'Du PDF brut à l’email de négociation en moins d’une minute',
      steps: [
        {
          num: '01',
          title: 'Importez & choisissez votre camp',
          desc: 'Déposez un contrat .PDF/.TXT ou collez le texte. Indiquez si vous êtes Freelance, Locataire, Client ou Salarié.',
        },
        {
          num: '02',
          title: 'Audit Split-Screen & Score de risque',
          desc: 'Cliquez sur une alerte critique pour surligner instantanément l’article exact dans le document original.',
        },
        {
          num: '03',
          title: 'Redline & Email de négociation',
          desc: 'Sélectionnez les clauses à renégocier et exportez un email structuré (Diplomatique, Ferme ou Juridique).',
        },
      ],
      pricingEyebrow: 'TARIFICATION TRANSPARENTE',
      pricingTitle: 'Payez à l’audit ou en pack — sans engagement caché',
      plans: [
        {
          name: 'À l’acte',
          price: '9 €',
          unit: '1 crédit d’audit',
          desc: 'Idéal pour vérifier un bail ou une offre d’emploi avant signature.',
          features: [
            'Audit complet + score de risque',
            'Citations vérifiées mot-pour-mot',
            'Email de négociation & redlines',
          ],
          cta: 'Choisir 1 crédit',
          highlight: false,
        },
        {
          name: 'Pack Freelance',
          price: '29 €',
          unit: '5 crédits d’audit',
          desc: 'Pour les indépendants et consultants signant plusieurs contrats par trimestre.',
          features: [
            '5 audits complets (5,80 € / audit)',
            'Mode Zéro Rétention & PII inclus',
            'Export PDF & historique local',
          ],
          cta: 'Choisir le Pack',
          highlight: true,
        },
        {
          name: 'Cabinet / Pro',
          price: '49 €',
          unit: '20 crédits / mois',
          desc: 'Pour les studios, agences et directions opérationnelles.',
          features: [
            '20 audits mensuels multi-rôles',
            'Priorité d’analyse & playbooks avancés',
            'Purge cryptographique en 1 clic',
          ],
          cta: 'Passer Pro',
          highlight: false,
        },
      ],
      disclaimer:
        'ClauseGuard IA est un outil d’assistance à l’analyse contractuelle et ne constitue pas un conseil juridique personnalisé délivré par un avocat inscrit au barreau.',
    },
    en: {
      eyebrow: 'INSTANT CONTRACT AUDIT • FR & EU LAW',
      headline: 'Sign every contract with total clarity, never in the dark.',
      subheadline:
        'Detect abusive clauses in 15 seconds, quantify your financial exposure, and generate ready-to-send legal redlines and negotiation emails.',
      primaryCta: 'Audit a full contract',
      secondaryCta: 'Open Vault',
      trustItems: [
        {
          icon: ShieldCheck,
          title: 'Word-for-word verified quotes',
          desc: 'Every risk card is anchored to the exact contract paragraph. Zero hallucinations.',
        },
        {
          icon: Lock,
          title: 'Zero-retention by default',
          desc: 'Processed strictly in volatile RAM. No server storage, zero AI model training.',
        },
        {
          icon: EyeOff,
          title: 'Automatic PII redaction',
          desc: 'IBANs, emails, phone numbers, and IDs are masked before analysis begins.',
        },
        {
          icon: Scale,
          title: 'FR & EU Legal Playbooks',
          desc: 'Calibrated for Freelance MSAs, residential leases, tech employment, and NDAs.',
        },
      ],
      workflowEyebrow: '3-STEP WORKFLOW',
      workflowTitle: 'From raw PDF to negotiation email in under a minute',
      steps: [
        {
          num: '01',
          title: 'Upload & pick your side',
          desc: 'Drop a .PDF/.TXT or paste text. Tell the engine whether you are Freelancer, Tenant, Client, or Employee.',
        },
        {
          num: '02',
          title: 'Split-Screen Audit & Risk Score',
          desc: 'Click any critical finding to jump directly to the exact highlighted clause in the source document.',
        },
        {
          num: '03',
          title: 'Redline & Negotiation Email',
          desc: 'Check the clauses you want to push back on and generate a Diplomatic, Firm, or Legal email.',
        },
      ],
      pricingEyebrow: 'TRANSPARENT PRICING',
      pricingTitle: 'Pay per audit or by pack — zero hidden lock-in',
      plans: [
        {
          name: 'Pay-per-Audit',
          price: '€9',
          unit: '1 audit credit',
          desc: 'Ideal for reviewing a lease or employment offer before signing.',
          features: [
            'Full audit + risk score breakdown',
            'Word-for-word verified citations',
            'Negotiation email & redlines',
          ],
          cta: 'Get 1 credit',
          highlight: false,
        },
        {
          name: 'Freelance Pack',
          price: '€29',
          unit: '5 audit credits',
          desc: 'Built for independent consultants reviewing client MSAs every quarter.',
          features: [
            '5 full audits (€5.80 / audit)',
            'Zero-Retention & PII redaction',
            'Printable report & local vault',
          ],
          cta: 'Choose Pack',
          highlight: true,
        },
        {
          name: 'Studio / Pro',
          price: '€49',
          unit: '20 credits / month',
          desc: 'For agencies, founders, and operations teams handling recurring deals.',
          features: [
            '20 monthly multi-role audits',
            'Priority engine & full playbooks',
            'One-click vault purge controls',
          ],
          cta: 'Go Pro',
          highlight: false,
        },
      ],
      disclaimer:
        'ClauseGuard IA is a contract analysis assistance tool and does not constitute formal legal advice from a licensed attorney.',
    },
  }[lang];

  return (
    <div className="min-h-screen bg-alabaster text-obsidian">
      <Navbar
        lang={lang}
        onLangChange={setLang}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        credits={credits}
        onOpenBilling={handleOpenBilling}
        onOpenCommandPalette={() => setIsPaletteOpen(true)}
      />

      {/* Global Analysis Loading Overlay */}
      {isAnalyzing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-obsidian/35 px-4 backdrop-blur-[2px]"
          role="status"
          aria-live="polite"
        >
          <div className="w-full max-w-md rounded-xl border border-hairline bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-obsidian text-white">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
              <div>
                <p className="font-serif text-lg font-semibold text-obsidian">
                  {lang === 'fr' ? 'Audit juridique en cours' : 'Running legal audit'}
                </p>
                <p className="font-mono text-xs text-ink-muted">
                  {lang === 'fr' ? 'Traitement sécurisé en mémoire vive' : 'Secure volatile RAM processing'}
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5">
              {loadingSteps.map((step, index) => {
                const isDone = index < loadingStepIndex;
                const isCurrent = index === loadingStepIndex;
                return (
                  <div
                    key={step}
                    className={`flex items-start gap-2.5 rounded-md border px-3 py-2 text-xs transition-colors duration-150 ${
                      isCurrent
                        ? 'border-obsidian/30 bg-stonebg/70 font-medium text-obsidian'
                        : isDone
                          ? 'border-hairline bg-surface text-ink-secondary'
                          : 'border-transparent bg-transparent text-ink-muted'
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">
                      {isDone ? (
                        <Check className="h-3.5 w-3.5 text-safe" strokeWidth={2.25} />
                      ) : isCurrent ? (
                        <Sparkles className="h-3.5 w-3.5 text-obsidian" />
                      ) : (
                        <span className="inline-block h-3.5 w-3.5 rounded-full border border-hairline" />
                      )}
                    </span>
                    <span>{step}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MAIN CONTENT ROUTER */}
      <main id="main-content" tabIndex={-1} className="outline-none">
        {/* 1. LANDING PAGE */}
        {activeTab === 'landing' && (
          <div className="pb-24 md:pb-16">
            {/* Hero Section */}
            <section className="border-b border-hairline bg-alabaster">
              <div className="mx-auto max-w-5xl px-4 pb-14 pt-12 sm:px-6 md:pb-20 md:pt-16">
                <div className="mx-auto max-w-3xl text-center">
                  <div className="inline-flex items-center gap-2 rounded-full border border-hairline bg-white px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                    <span className="h-1.5 w-1.5 rounded-full bg-safe" />
                    <span>{landingCopy.eyebrow}</span>
                  </div>

                  <h1 className="mt-5 font-serif text-4xl font-semibold leading-[1.12] tracking-tight text-obsidian sm:text-5xl">
                    {landingCopy.headline}
                  </h1>

                  <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-ink-secondary sm:text-lg">
                    {landingCopy.subheadline}
                  </p>

                  <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleStartFullAudit()}
                      className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-obsidian/90"
                    >
                      <FileSearch className="h-4 w-4" strokeWidth={1.75} />
                      <span>{landingCopy.primaryCta}</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleTabChange('vault')}
                      className="inline-flex items-center gap-2 rounded-lg border border-hairline bg-white px-5 py-2.5 text-sm font-medium text-obsidian transition-colors hover:border-obsidian/30 hover:bg-stonebg/50"
                    >
                      <span>{landingCopy.secondaryCta}</span>
                    </button>
                  </div>
                </div>

                {/* Interactive Hero Try Widget */}
                <div className="mt-10 sm:mt-12">
                  <HeroTryWidget lang={lang} onStartFullAudit={handleStartFullAudit} />
                </div>
              </div>
            </section>

            {/* Trust Strip */}
            <section className="border-b border-hairline bg-white">
              <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                  {landingCopy.trustItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="flex flex-col rounded-lg border border-hairline bg-alabaster/50 p-4"
                      >
                        <Icon
                          className="h-4 w-4 text-obsidian"
                          strokeWidth={1.75}
                        />
                        <h3 className="mt-3 text-sm font-semibold text-obsidian">
                          {item.title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                          {item.desc}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 3-Step Workflow */}
            <section className="border-b border-hairline bg-alabaster">
              <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-16">
                <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-ink-muted">
                  {landingCopy.workflowEyebrow}
                </p>
                <h2 className="mt-2 font-serif text-2xl font-semibold tracking-tight text-obsidian sm:text-3xl">
                  {landingCopy.workflowTitle}
                </h2>

                <div className="mt-8 grid gap-5 md:grid-cols-3">
                  {landingCopy.steps.map((step) => (
                    <div
                      key={step.num}
                      className="rounded-xl border border-hairline bg-white p-5"
                    >
                      <span className="font-mono text-xs font-semibold tabular-nums text-ink-muted">
                        {step.num}
                      </span>
                      <h3 className="mt-2.5 text-base font-semibold text-obsidian">
                        {step.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                        {step.desc}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Pricing Preview */}
            <section className="border-b border-hairline bg-white">
              <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-16">
                <div className="max-w-2xl">
                  <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-ink-muted">
                    {landingCopy.pricingEyebrow}
                  </p>
                  <h2 className="mt-2 font-serif text-2xl font-semibold tracking-tight text-obsidian sm:text-3xl">
                    {landingCopy.pricingTitle}
                  </h2>
                </div>

                <div className="mt-8 grid gap-5 md:grid-cols-3">
                  {landingCopy.plans.map((plan) => (
                    <div
                      key={plan.name}
                      className={`flex flex-col justify-between rounded-xl border p-6 ${
                        plan.highlight
                          ? 'border-obsidian bg-alabaster ring-1 ring-obsidian'
                          : 'border-hairline bg-white'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-obsidian">
                            {plan.name}
                          </h3>
                          {plan.highlight && (
                            <span className="rounded bg-obsidian px-2 py-0.5 font-mono text-xs font-medium uppercase tracking-wider text-white">
                              {lang === 'fr' ? 'Populaire' : 'Popular'}
                            </span>
                          )}
                        </div>

                        <div className="mt-4 flex items-baseline gap-2">
                          <span className="font-serif text-3xl font-semibold tabular-nums text-obsidian">
                            {plan.price}
                          </span>
                          <span className="font-mono text-xs text-ink-muted">
                            / {plan.unit}
                          </span>
                        </div>

                        <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
                          {plan.desc}
                        </p>

                        <ul className="mt-5 space-y-2.5 border-t border-hairline pt-4">
                          {plan.features.map((feat) => (
                            <li
                              key={feat}
                              className="flex items-start gap-2 text-xs text-ink-body"
                            >
                              <Check
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-safe"
                                strokeWidth={2.25}
                              />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={handleOpenBilling}
                        className={`mt-6 w-full rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
                          plan.highlight
                            ? 'bg-obsidian text-white hover:bg-obsidian/90'
                            : 'border border-hairline bg-white text-obsidian hover:border-obsidian/40 hover:bg-stonebg/50'
                        }`}
                      >
                        {plan.cta}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Editorial Footer */}
            <footer className="bg-alabaster">
              <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
                <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-serif text-base font-semibold text-obsidian">
                      ClauseGuard
                    </span>
                    <span className="font-mono text-xs uppercase tracking-widest text-ink-muted">
                      IA
                    </span>
                  </div>
                  <p className="max-w-2xl text-xs leading-relaxed text-ink-muted">
                    {landingCopy.disclaimer}
                  </p>
                </div>
              </div>
            </footer>
          </div>
        )}

        {/* 2. UPLOAD & CONTEXT PICKER */}
        {activeTab === 'upload' && (
          <div>
            <UploadContextPicker
              lang={lang}
              initialText={prefillText}
              initialRole={prefillRole}
              isAnalyzing={isAnalyzing}
              onAnalyze={handleAnalyze}
            />
          </div>
        )}

        {/* 3. SPLIT-SCREEN AUDIT WORKSPACE */}
        {activeTab === 'audit' && currentReport && (
          <div className="pb-20 md:pb-8">
            <AuditWorkspace
              lang={lang}
              report={currentReport}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onBack={() => setActiveTab('upload')}
              onOpenNegotiate={() => {
                setActiveTab('negotiate');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              focusedFindingRequest={focusedFindingRequest}
            />
          </div>
        )}

        {/* 4. NEGOTIATION COMPOSER */}
        {activeTab === 'negotiate' && currentReport && (
          <div className="pb-20 md:pb-8">
            <NegotiationComposer
              lang={lang}
              report={currentReport}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onBack={() => {
                setActiveTab('audit');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        )}

        {/* 5. VAULT & BILLING */}
        {activeTab === 'vault' && (
          <div className="pb-20 md:pb-8">
            <VaultAndBilling
              lang={lang}
              history={history}
              credits={credits}
              zeroRetentionDefault={zeroRetentionDefault}
              onToggleZeroRetentionDefault={setZeroRetentionDefault}
              onOpenReport={handleOpenReportFromVault}
              onDeleteReport={handleDeleteReport}
              onPurgeAll={handlePurgeAll}
              onAddCredits={handleAddCredits}
              initialSection={vaultInitialSection}
            />
          </div>
        )}
      </main>

      <CommandPalette
        isOpen={isPaletteOpen}
        lang={lang}
        items={commandItems}
        onClose={() => setIsPaletteOpen(false)}
        onSelectItem={handleSelectCommand}
      />
    </div>
  );
}
