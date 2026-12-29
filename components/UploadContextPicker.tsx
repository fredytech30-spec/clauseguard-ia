'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  ClipboardPaste,
  EyeOff,
  FileText,
  FileWarning,
  Home,
  Loader2,
  Lock,
  ScanLine,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useToast } from '@/components/ToastProvider';
import {
  DEFAULT_PLAYBOOK_POLICY,
  countCustomizedPolicyRules,
  summarizePlaybookPolicy,
} from '@/lib/domain/playbook-policy';
import {
  extractPdfDocument,
  type PdfExtractionResult,
} from '@/lib/services/pdf-extractor';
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

type FileErrorKind = 'scanned' | 'encrypted' | 'invalid' | 'too_large' | 'unsupported';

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
  const [isExtractingPdf, setIsExtractingPdf] = useState<boolean>(false);
  const [fileErrorKind, setFileErrorKind] = useState<FileErrorKind | null>(null);
  const [pdfResult, setPdfResult] = useState<PdfExtractionResult | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);

  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const customizedRuleCount = countCustomizedPolicyRules(playbookPolicy);
  const policyChips = summarizePlaybookPolicy(playbookPolicy, lang);

  useEffect(() => {
    if (initialText && initialText.trim().length > 0) {
      setText(initialText);
      setFileName('extrait_clause.txt');
      setPdfResult(null);
      setFileErrorKind(null);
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
      extractingPdf: 'Inspection du PDF et extraction des pages en mémoire vive...',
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
      scannedTitle: 'PDF scanné détecté (document image sans couche OCR)',
      scannedDesc:
        'Aucun flux texte exploitable n’a été trouvé. L’analyse juridique nécessite du texte natif ou issu d’un OCR : collez le texte ci-dessous ou chargez un contrat type.',
      encryptedTitle: 'PDF chiffré ou protégé par mot de passe',
      encryptedDesc:
        'Ce PDF est protégé par chiffrement et ne peut pas être déchiffré localement en mode Zéro Rétention. Exportez-le sans mot de passe ou collez le texte.',
      tooLargeTitle: 'Fichier PDF trop volumineux (> 20 Mo)',
      tooLargeDesc:
        'Le traitement en mémoire vive est limité à 20 Mo. Compressez le PDF ou collez le texte brut ci-dessous.',
      invalidPdfError:
        'Fichier PDF invalide ou corrompu (en-tête %PDF introuvable).',
      unsupportedFileError:
        'Format non pris en charge. Veuillez importer un fichier .txt, .md ou .pdf.',
      lowDensityWarning:
        'Certaines pages contiennent peu de texte extractible (annexes ou pages potentiellement scannées). Vérifiez le contenu ci-dessous avant de lancer l’audit.',
      extractedBadge: 'Texte PDF extrait',
      pasteTextCta: 'Coller le texte OCR',
      chooseAnotherFile: 'Choisir un autre fichier',
      pageSingular: 'page',
      pages: 'pages',
      words: 'mots',
      images: 'image(s)',
      charsShort: 'car.',
    },
    en: {
      eyebrow: 'STEP 1 / 2 — IMPORT & LEGAL CONTEXT',
      title: 'Upload your contract for an instant audit',
      subtitle:
        'Drop a .PDF or .TXT file, paste raw contract text, or load a sample contract to test the engine.',
      samplesTitle: 'Load a sample contract',
      dropTitle: 'Drag & drop a .PDF or .TXT file here',
      dropSubtitle: 'or click to browse your device (processed in volatile memory)',
      extractingPdf: 'Inspecting PDF page tree and extracting text in memory...',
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
      scannedTitle: 'Scanned PDF detected (image-only, no OCR text layer)',
      scannedDesc:
        'No selectable text layer was found. Legal auditing requires native or OCR text: paste the contract text below or load a sample contract.',
      encryptedTitle: 'Encrypted or password-protected PDF',
      encryptedDesc:
        'This PDF is encrypted and cannot be decrypted client-side in Zero-Retention mode. Export an unlocked copy or paste the text below.',
      tooLargeTitle: 'PDF file exceeds 20 MB client limit',
      tooLargeDesc:
        'Client-side memory extraction is capped at 20 MB. Compress the PDF or paste the raw text below.',
      invalidPdfError:
        'Invalid or corrupted PDF file (%PDF header missing).',
      unsupportedFileError: 'Unsupported format. Please upload a .txt, .md, or .pdf file.',
      lowDensityWarning:
        'Some pages contain very little selectable text and may include scanned annexes. Review the extracted text below before running the audit.',
      extractedBadge: 'PDF text extracted',
      pasteTextCta: 'Paste OCR text',
      chooseAnotherFile: 'Choose another file',
      pageSingular: 'page',
      pages: 'pages',
      words: 'words',
      images: 'image(s)',
      charsShort: 'chars',
    },
  }[lang];

  const handleFile = async (file: File) => {
    setFileErrorKind(null);
    setPdfResult(null);
    setActiveSampleId(null);

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.txt') || lowerName.endsWith('.md')) {
      const content = await file.text();
      setText(content);
      setFileName(file.name);
      return;
    }

    if (lowerName.endsWith('.pdf')) {
      setIsExtractingPdf(true);
      try {
        const buffer = await file.arrayBuffer();
        const result = await extractPdfDocument(buffer);

        if (result.status === 'success') {
          setText(result.text);
          setFileName(file.name);
          setPdfResult(result);
          const pageLabel = result.pageCount === 1 ? copy.pageSingular : copy.pages;
          const formattedWords = result.wordCount.toLocaleString(
            lang === 'fr' ? 'fr-FR' : 'en-US'
          );
          toast.success(
            `${file.name} (${result.pageCount} ${pageLabel}, ${formattedWords} ${copy.words}).`,
            {
              title: copy.extractedBadge,
            }
          );
          if (
            result.warnings.includes('partial_scanned_pages') ||
            (result.pageCount >= 2 &&
              result.imageObjectCount > 0 &&
              result.charsPerPage < 80)
          ) {
            toast.warning(copy.lowDensityWarning, {
              id: 'pdf-low-density-warning',
              title: file.name,
            });
          }
        } else if (result.status === 'scanned') {
          setText('');
          setFileName(file.name);
          setPdfResult(result);
          setFileErrorKind('scanned');
          const pageLabel = result.pageCount === 1 ? copy.pageSingular : copy.pages;
          toast.warning(copy.scannedTitle, {
            id: 'scanned-pdf-alert',
            title: `${file.name} • ${result.pageCount} ${pageLabel}`,
          });
        } else if (result.status === 'encrypted') {
          setText('');
          setFileName(file.name);
          setPdfResult(result);
          setFileErrorKind('encrypted');
          toast.error(copy.encryptedTitle, {
            id: 'encrypted-pdf-alert',
            title: file.name,
          });
        } else if (result.status === 'too_large') {
          setText('');
          setFileName('');
          setPdfResult(result);
          setFileErrorKind('too_large');
          toast.error(copy.tooLargeTitle, {
            id: 'too-large-pdf-alert',
            title: file.name,
          });
        } else {
          setText('');
          setFileName('');
          setPdfResult(result);
          setFileErrorKind('invalid');
          toast.error(copy.invalidPdfError, {
            id: 'invalid-pdf-alert',
            title: file.name,
          });
        }
      } catch {
        setText('');
        setFileName('');
        setFileErrorKind('invalid');
        toast.error(copy.invalidPdfError, {
          id: 'invalid-pdf-alert',
          title: file.name,
        });
      } finally {
        setIsExtractingPdf(false);
      }
      return;
    }

    setFileErrorKind('unsupported');
    toast.error(copy.unsupportedFileError, {
      id: 'unsupported-file-alert',
      title: file.name,
    });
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
    setFileErrorKind(null);
    setPdfResult(null);
    setActiveSampleId(sample.id);
    setText(sample.text);
    setFileName(sample.fileName);
    setRole(sample.defaultRole);
  };

  const handleClear = () => {
    setText('');
    setFileName('');
    setActiveSampleId(null);
    setFileErrorKind(null);
    setPdfResult(null);
  };

  const handleFocusPasteArea = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    textAreaRef.current?.focus();
  };

  const handlePickAnotherFile = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    fileInputRef.current?.click();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 20 || isAnalyzing || isExtractingPdf) return;
    onAnalyze({
      text: text.trim(),
      fileName: fileName.trim() || 'contrat_analyse.txt',
      role,
      zeroRetention,
      redactPii,
    });
  };

  const canSubmit = text.trim().length >= 20 && !isAnalyzing && !isExtractingPdf;

  const renderDropzoneBody = () => {
    if (isExtractingPdf) {
      return (
        <div className="flex flex-col items-center py-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-hairline bg-surface text-obsidian">
            <Loader2 className="h-4 w-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-medium text-obsidian">{copy.extractingPdf}</p>
        </div>
      );
    }

    if (fileErrorKind === 'scanned' && pdfResult) {
      const pageLabel = pdfResult.pageCount === 1 ? copy.pageSingular : copy.pages;
      return (
        <div role="alert" className="mx-auto flex max-w-xl flex-col items-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-caution-border bg-caution-soft text-caution-ink">
            <ScanLine className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-caution-ink">{copy.scannedTitle}</p>
          <p className="mt-1.5 font-mono text-xs tabular-nums text-ink-secondary">
            {pdfResult.pageCount} {pageLabel} · {pdfResult.imageObjectCount} {copy.images} ·{' '}
            {pdfResult.alnumCharCount} {copy.charsShort}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
            {copy.scannedDesc}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleFocusPasteArea}
              className="inline-flex items-center gap-1.5 rounded-md border border-obsidian bg-obsidian px-3 py-1.5 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
            >
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copy.pasteTextCta}</span>
            </button>
            <button
              type="button"
              onClick={handlePickAnotherFile}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copy.chooseAnotherFile}</span>
            </button>
          </div>
        </div>
      );
    }

    if (fileErrorKind !== null) {
      const title =
        fileErrorKind === 'encrypted'
          ? copy.encryptedTitle
          : fileErrorKind === 'too_large'
            ? copy.tooLargeTitle
            : fileErrorKind === 'unsupported'
              ? copy.unsupportedFileError
              : copy.invalidPdfError;
      const desc =
        fileErrorKind === 'encrypted'
          ? copy.encryptedDesc
          : fileErrorKind === 'too_large'
            ? copy.tooLargeDesc
            : copy.dropSubtitle;

      return (
        <div role="alert" className="mx-auto flex max-w-xl flex-col items-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-critical-border bg-critical-soft text-critical-ink">
            <FileWarning className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-critical-ink">{title}</p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">{desc}</p>
          <div className="mt-3">
            <button
              type="button"
              onClick={handlePickAnotherFile}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{copy.chooseAnotherFile}</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <>
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-secondary">
          <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <p className="mt-3 text-sm font-medium text-obsidian">{copy.dropTitle}</p>
        <p className="mt-1 text-xs text-ink-muted">{copy.dropSubtitle}</p>
      </>
    );
  };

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
            onClick={() => {
              if (!isExtractingPdf && fileErrorKind === null) {
                fileInputRef.current?.click();
              }
            }}
            role={fileErrorKind === null && !isExtractingPdf ? 'button' : undefined}
            tabIndex={fileErrorKind === null && !isExtractingPdf ? 0 : undefined}
            aria-label={fileErrorKind === null ? copy.dropTitle : undefined}
            onKeyDown={(e) => {
              if (
                (e.key === 'Enter' || e.key === ' ') &&
                !isExtractingPdf &&
                fileErrorKind === null
              ) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex flex-col items-center justify-center border-b border-hairline px-6 py-7 text-center transition-colors duration-150 motion-reduce:transition-none ${
              fileErrorKind === null && !isExtractingPdf ? 'cursor-pointer' : ''
            } ${
              isDragging
                ? 'border-obsidian/40 bg-stonebg'
                : fileErrorKind === 'scanned'
                  ? 'bg-caution-soft/50'
                  : fileErrorKind !== null
                    ? 'bg-critical-soft/50'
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
            {renderDropzoneBody()}
          </div>

          {/* Paste Area */}
          <div className="p-4 sm:p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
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
                {pdfResult && pdfResult.status === 'success' && (
                  <span className="inline-flex items-center gap-1 rounded border border-safe-border bg-safe-soft px-2 py-0.5 font-mono text-xs font-medium tabular-nums text-safe-ink">
                    {pdfResult.pageCount}{' '}
                    {pdfResult.pageCount === 1 ? copy.pageSingular : copy.pages} ·{' '}
                    {pdfResult.wordCount.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US')}{' '}
                    {copy.words}
                  </span>
                )}
              </div>

              {(text.length > 0 || fileErrorKind !== null || fileName.length > 0) && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-ink-muted transition-colors duration-150 hover:text-obsidian"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{copy.clear}</span>
                </button>
              )}
            </div>

            <textarea
              ref={textAreaRef}
              id="contract-text-input"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (!fileName) setFileName('contrat_colle.txt');
                setActiveSampleId(null);
                if (fileErrorKind !== null) setFileErrorKind(null);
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
