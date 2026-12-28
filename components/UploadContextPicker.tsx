'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  EyeOff,
  FileText,
  Home,
  Loader2,
  Lock,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  UserCheck,
  X,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_PLAYBOOK_POLICY,
  countCustomizedPolicyRules,
  summarizePlaybookPolicy,
} from '@/lib/domain/playbook-policy';
import { SAMPLE_CONTRACTS } from '@/lib/sample-contracts';
import type { ContractRole, CustomPlaybookPolicy, Lang } from '@/lib/types';

export interface UploadContextPickerProps {
  lang: Lang;
  initialText?: string;
  initialRole?: ContractRole;
  isAnalyzing: boolean;
  playbookPolicy?: CustomPlaybookPolicy;
  onOpenPlaybook?: () => void;
  onAnalyze: (payload: {
    text: string;
    fileName: string;
    role: ContractRole;
    zeroRetention: boolean;
    redactPii: boolean;
  }) => void;
}

interface RoleOption {
  id: ContractRole;
  label: Record<Lang, string>;
  description: Record<Lang, string>;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    id: 'freelancer',
    label: { fr: 'Freelance', en: 'Freelancer' },
    description: {
      fr: 'Prestations, MSA, cession PI, délais de paiement',
      en: 'Services, MSA, IP assignment, payment terms',
    },
    icon: Briefcase,
  },
  {
    id: 'tenant',
    label: { fr: 'Locataire', en: 'Tenant' },
    description: {
      fr: 'Bail habitation, dépôt de garantie, préavis',
      en: 'Residential lease, security deposit, notice',
    },
    icon: Home,
  },
  {
    id: 'client',
    label: { fr: 'Client', en: 'Client' },
    description: {
      fr: 'Achats SaaS, SLA, réversibilité, garanties',
      en: 'Vendor SaaS, SLA, reversibility, warranties',
    },
    icon: Building2,
  },
  {
    id: 'employee',
    label: { fr: 'Salarié', en: 'Employee' },
    description: {
      fr: 'CDI, non-concurrence, forfait-jours, PI',
      en: 'Employment, non-compete, overtime, IP',
    },
    icon: UserCheck,
  },
];

function extractReadableTextFromPdfBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('latin1');
  const raw = decoder.decode(bytes);

  // Extract parenthesized PDF text tokens and printable ASCII/Latin-1 paragraphs
  const matches = raw.match(/\(([^()\\]{4,})\)/g);
  if (matches && matches.length > 5) {
    const cleaned = matches
      .map((m) => m.slice(1, -1))
      .filter((s) => /[a-zA-ZÀ-ÿ]{3,}/.test(s))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 60) {
      return cleaned;
    }
  }

  // Fallback: collect readable text lines
  const printable = raw
    .replace(/[^\x20-\x7E\xC0-\xFF\n]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return printable.length >= 60 ? printable.slice(0, 60000) : '';
}

export function UploadContextPicker({
  lang,
  initialText,
  initialRole,
  isAnalyzing,
  playbookPolicy = DEFAULT_PLAYBOOK_POLICY,
  onOpenPlaybook,
  onAnalyze,
}: UploadContextPickerProps) {
  const [text, setText] = useState<string>(initialText ?? '');
  const [fileName, setFileName] = useState<string>(
    initialText ? 'extrait_contrat.txt' : ''
  );
  const [role, setRole] = useState<ContractRole>(initialRole ?? 'freelancer');
  const [zeroRetention, setZeroRetention] = useState<boolean>(true);
  const [redactPii, setRedactPii] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const customizedRuleCount = countCustomizedPolicyRules(playbookPolicy);
  const policyChips = summarizePlaybookPolicy(playbookPolicy, lang);

  useEffect(() => {
    if (initialText && initialText.trim().length > 0) {
      setText(initialText);
      setFileName('extrait_clause.txt');
    }
  }, [initialText]);

  useEffect(() => {
    if (initialRole) {
      setRole(initialRole);
    }
  }, [initialRole]);

  const copy = {
    fr: {
      eyebrow: 'ÉTAPE 1 / 2 — IMPORT & CONTEXTE JURIDIQUE',
      title: 'Déposez votre contrat pour un audit instantané',
      subtitle:
        'Importez un fichier .PDF ou .TXT, collez le texte brut ou chargez un contrat type pour tester le moteur.',
      samplesTitle: 'Charger un contrat de démonstration',
      dropTitle: 'Glissez-déposez un fichier .PDF ou .TXT ici',
      dropSubtitle: 'ou cliquez pour parcourir votre appareil (traitement en mémoire vive)',
      pasteLabel: 'Texte du contrat',
      pastePlaceholder:
        'Collez ici l’intégralité de votre contrat (Article 1, conditions financières, propriété intellectuelle, résiliation...) — minimum 20 caractères.',
      clear: 'Effacer',
      roleTitle: 'Quelle partie représentez-vous ?',
      roleSubtitle:
        'Le moteur calibre la sévérité des clauses et les contre-propositions selon votre position.',
      privacyTitle: 'Confidentialité & Sécurité',
      zeroRetentionTitle: 'Mode Zéro Rétention (RAM uniquement)',
      zeroRetentionDesc:
        'Le document n’est jamais enregistré sur disque ni dans le coffre-fort local. Supprimé dès la fermeture.',
      piiTitle: 'Anonymisation PII automatique avant analyse',
      piiDesc:
        'Masque automatiquement les IBAN, emails, téléphones, SIREN et numéros de sécurité sociale.',
      cta: 'Analyser le contrat',
      analyzing: 'Audit juridique en cours...',
      minCharsHint: 'Minimum 20 caractères requis pour lancer l’audit.',
      pdfFallbackError:
        'Ce PDF semble scanné (image). Copiez-collez le texte du contrat ci-dessous ou chargez un contrat type.',
      unsupportedFileError:
        'Format non pris en charge. Veuillez importer un fichier .txt ou .pdf.',
      pages: 'pages',
    },
    en: {
      eyebrow: 'STEP 1 / 2 — IMPORT & LEGAL CONTEXT',
      title: 'Upload your contract for an instant audit',
      subtitle:
        'Drop a .PDF or .TXT file, paste raw contract text, or load a sample contract to test the engine.',
      samplesTitle: 'Load a sample contract',
      dropTitle: 'Drag & drop a .PDF or .TXT file here',
      dropSubtitle: 'or click to browse your device (processed in volatile memory)',
      pasteLabel: 'Contract text',
      pastePlaceholder:
        'Paste your full contract text here (Scope, payment terms, IP, liability, termination...) — minimum 20 characters.',
      clear: 'Clear',
      roleTitle: 'Which side are you representing?',
      roleSubtitle:
        'The engine calibrates risk severity and redline counter-proposals for your exact position.',
      privacyTitle: 'Privacy & Security Controls',
      zeroRetentionTitle: 'Zero-Retention Mode (RAM only)',
      zeroRetentionDesc:
        'Document is never written to disk or saved in your local vault. Purged upon session close.',
      piiTitle: 'Automatic PII Redaction before analysis',
      piiDesc:
        'Automatically masks IBANs, emails, phone numbers, tax IDs, and personal identifiers.',
      cta: 'Analyze contract',
      analyzing: 'Running legal audit...',
      minCharsHint: 'At least 20 characters required to start the audit.',
      pdfFallbackError:
        'This PDF appears to be scanned/image-only. Please paste the contract text below or try a sample.',
      unsupportedFileError: 'Unsupported format. Please upload a .txt or .pdf file.',
      pages: 'pages',
    },
  }[lang];

  const handleFile = async (file: File) => {
    setFileError(null);
    setActiveSampleId(null);

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.txt') || lowerName.endsWith('.md')) {
      const content = await file.text();
      setText(content);
      setFileName(file.name);
      return;
    }

    if (lowerName.endsWith('.pdf')) {
      const buffer = await file.arrayBuffer();
      const extracted = extractReadableTextFromPdfBuffer(buffer);
      if (extracted.length >= 60) {
        setText(extracted);
        setFileName(file.name);
      } else {
        setFileError(copy.pdfFallbackError);
      }
      return;
    }

    setFileError(copy.unsupportedFileError);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await handleFile(file);
    }
  };

  const handleSampleLoad = (sampleId: string) => {
    const sample = SAMPLE_CONTRACTS.find((s) => s.id === sampleId);
    if (!sample) return;
    setFileError(null);
    setActiveSampleId(sample.id);
    setText(sample.text);
    setFileName(sample.fileName);
    setRole(sample.defaultRole);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 20 || isAnalyzing) return;
    onAnalyze({
      text: text.trim(),
      fileName: fileName.trim() || 'contrat_analyse.txt',
      role,
      zeroRetention,
      redactPii,
    });
  };

  const canSubmit = text.trim().length >= 20 && !isAnalyzing;

  return (
    <section className="mx-auto max-w-5xl px-4 py-8 pb-24 sm:px-6 md:py-12 md:pb-16">
      {/* Header */}
      <div className="mb-8">
        <p className="font-mono text-[11px] font-medium uppercase tracking-widest text-ink-muted">
          {copy.eyebrow}
        </p>
        <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-obsidian sm:text-4xl">
          {copy.title}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-secondary">
          {copy.subtitle}
        </p>
      </div>

      {/* 3 Sample Contract Quick-Loaders */}
      <div className="mb-6">
        <div className="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
          <Sparkles className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
          <span>{copy.samplesTitle}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {SAMPLE_CONTRACTS.map((sample) => {
            const isSelected = activeSampleId === sample.id;
            return (
              <button
                key={sample.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSampleLoad(sample.id)}
                className={`group flex flex-col justify-between rounded-lg border p-3.5 text-left transition-colors duration-150 ${
                  isSelected
                    ? 'border-obsidian bg-surface ring-1 ring-obsidian'
                    : 'border-hairline bg-surface hover:border-obsidian/35 hover:bg-stonebg/30'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-semibold text-obsidian">
                      {sample.title[lang]}
                    </span>
                    <FileText
                      className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted group-hover:text-obsidian"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1 text-xs text-ink-secondary">
                    {sample.subtitle[lang]}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-hairline pt-2 font-mono text-xs tabular-nums text-ink-muted">
                  <span>{sample.estimatedValue}</span>
                  <span>
                    {sample.pageCount} {copy.pages}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Dropzone + Paste Area Card */}
        <div className="overflow-hidden rounded-xl border border-hairline bg-surface">
          {/* Drag & Drop Bar */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            aria-label={copy.dropTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex cursor-pointer flex-col items-center justify-center border-b border-hairline px-6 py-7 text-center transition-colors duration-150 ${
              isDragging
                ? 'border-obsidian/40 bg-stonebg'
                : 'bg-alabaster/70 hover:bg-stonebg/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.pdf,.md"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleFile(file);
                }
                e.target.value = '';
              }}
            />
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-secondary">
              <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-obsidian">{copy.dropTitle}</p>
            <p className="mt-1 text-xs text-ink-muted">{copy.dropSubtitle}</p>
          </div>

          {fileError && (
            <div
              role="alert"
              className="border-b border-critical-border bg-critical-soft px-4 py-2.5 text-xs font-medium text-critical"
            >
              {fileError}
            </div>
          )}

          {/* Paste Area */}
          <div className="p-4 sm:p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="contract-text-input"
                  className="text-xs font-semibold uppercase tracking-wider text-ink-secondary"
                >
                  {copy.pasteLabel}
                </label>
                {fileName && (
                  <span className="inline-flex items-center gap-1 rounded border border-hairline bg-stonebg px-2 py-0.5 font-mono text-xs text-ink-body">
                    <FileText className="h-3 w-3" aria-hidden="true" />
                    {fileName}
                  </span>
                )}
              </div>

              {text.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setText('');
                    setFileName('');
                    setActiveSampleId(null);
                    setFileError(null);
                  }}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-ink-muted transition-colors duration-150 hover:text-obsidian"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copy.clear}</span>
                </button>
              )}
            </div>

            <textarea
              id="contract-text-input"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (!fileName) setFileName('contrat_colle.txt');
                setActiveSampleId(null);
              }}
              rows={9}
              placeholder={copy.pastePlaceholder}
              className="w-full resize-y rounded-lg border border-hairline bg-alabaster px-4 py-3 font-mono text-[13px] leading-relaxed text-obsidian placeholder:font-sans placeholder:text-ink-muted focus:border-obsidian focus:bg-surface"
            />

            <div className="mt-2 flex items-center justify-between text-xs text-ink-muted">
              <span>{text.trim().length < 20 ? copy.minCharsHint : ''}</span>
              <span className="font-mono tabular-nums">
                {text.length.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US')}{' '}
                {lang === 'fr' ? 'caractères' : 'chars'}
              </span>
            </div>
          </div>
        </div>

        {/* Role Context Picker (4 Clickable Cards) */}
        <div className="rounded-xl border border-hairline bg-surface p-5">
          <h2 className="text-sm font-semibold text-obsidian">{copy.roleTitle}</h2>
          <p className="mt-0.5 text-xs text-ink-secondary">{copy.roleSubtitle}</p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {ROLE_OPTIONS.map((option) => {
              const Icon = option.icon;
              const isSelected = role === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setRole(option.id)}
                  className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors duration-150 ${
                    isSelected
                      ? 'border-obsidian bg-stonebg/60 ring-1 ring-obsidian'
                      : 'border-hairline bg-surface hover:border-obsidian/35'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-md border ${
                        isSelected
                          ? 'border-obsidian bg-obsidian text-surface'
                          : 'border-hairline bg-alabaster text-ink-secondary'
                      }`}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </div>
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 rounded-full border ${
                        isSelected
                          ? 'border-obsidian bg-obsidian'
                          : 'border-hairline bg-surface'
                      }`}
                    />
                  </div>
                  <span className="mt-3 text-sm font-semibold text-obsidian">
                    {option.label[lang]}
                  </span>
                  <span className="mt-1 text-xs leading-snug text-ink-secondary">
                    {option.description[lang]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Privacy Toggles: Zero-Retention & PII Redaction */}
        <div className="rounded-xl border border-hairline bg-surface p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-safe" strokeWidth={2} aria-hidden="true" />
            <h2 className="text-sm font-semibold text-obsidian">{copy.privacyTitle}</h2>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {/* Zero-Retention Toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={zeroRetention}
              onClick={() => setZeroRetention((prev) => !prev)}
              className="flex items-start justify-between gap-3 rounded-lg border border-hairline bg-alabaster/60 p-3.5 text-left transition-colors duration-150 hover:border-obsidian/30"
            >
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-obsidian">
                    {copy.zeroRetentionTitle}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                    {copy.zeroRetentionDesc}
                  </p>
                </div>
              </div>
              <span
                aria-hidden="true"
                className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
                  zeroRetention ? 'bg-obsidian' : 'bg-hairline-strong'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-surface transition-transform duration-150 ${
                    zeroRetention ? 'translate-x-4' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>

            {/* PII Redaction Toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={redactPii}
              onClick={() => setRedactPii((prev) => !prev)}
              className="flex items-start justify-between gap-3 rounded-lg border border-hairline bg-alabaster/60 p-3.5 text-left transition-colors duration-150 hover:border-obsidian/30"
            >
              <div className="flex items-start gap-2.5">
                <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-ink-secondary" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-obsidian">{copy.piiTitle}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                    {copy.piiDesc}
                  </p>
                </div>
              </div>
              <span
                aria-hidden="true"
                className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-150 ${
                  redactPii ? 'bg-obsidian' : 'bg-hairline-strong'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-surface transition-transform duration-150 ${
                    redactPii ? 'translate-x-4' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>
          </div>
        </div>

        {/* Active Playbook Policy Strip */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-hairline bg-surface p-4 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
              <span className="text-xs font-semibold text-obsidian">
                {lang === 'fr' ? 'Playbook actif' : 'Active Playbook'}
              </span>
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                  customizedRuleCount > 0
                    ? 'border-caution-border bg-caution-soft text-caution-ink'
                    : 'border-hairline bg-alabaster text-ink-secondary'
                }`}
              >
                {customizedRuleCount > 0
                  ? lang === 'fr'
                    ? `${customizedRuleCount} règle(s) perso`
                    : `${customizedRuleCount} custom`
                  : lang === 'fr'
                    ? 'Standard'
                    : 'Standard'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {policyChips.map((chip) => (
                <span
                  key={chip}
                  className="rounded border border-hairline bg-alabaster px-2 py-0.5 font-mono text-xs text-ink-secondary tabular-nums"
                >
                  {chip}
                </span>
              ))}
            </div>
          </div>

          {onOpenPlaybook && (
            <button
              type="button"
              onClick={onOpenPlaybook}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {lang === 'fr' ? 'Configurer le Playbook' : 'Configure Playbook'}
              </span>
            </button>
          )}
        </div>

        {/* Submit Bar */}
        <div className="flex flex-col items-stretch justify-between gap-3 border-t border-hairline pt-5 sm:flex-row sm:items-center">
          <p className="font-mono text-xs text-ink-muted">
            {lang === 'fr'
              ? '1 crédit par audit complet • Redlines & email inclus'
              : '1 credit per full audit • Redlines & email included'}
          </p>
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-obsidian px-6 py-3 text-sm font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>{copy.analyzing}</span>
              </>
            ) : (
              <>
                <span>{copy.cta}</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
