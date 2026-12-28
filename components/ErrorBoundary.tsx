'use client';

import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import type { Lang } from '@/lib/domain/types';

export interface ErrorFallbackViewProps {
  lang?: Lang;
  title?: string;
  description?: string;
  digest?: string;
  onReset?: () => void;
  onReturnHome?: () => void;
}

const FALLBACK_COPY: Record<
  Lang,
  {
    eyebrow: string;
    title: string;
    description: string;
    digestLabel: string;
    retry: string;
    home: string;
    privacyNote: string;
  }
> = {
  fr: {
    eyebrow: 'Protection d’exécution',
    title: 'Une erreur inattendue est survenue',
    description:
      'L’espace de travail a été isolé par sécurité afin de préserver la confidentialité de vos documents. Vous pouvez relancer l’affichage sans recharger toute la session.',
    digestLabel: 'Référence',
    retry: 'Réessayer',
    home: 'Retour à l’accueil',
    privacyNote: 'Zéro rétention : aucune donnée contractuelle n’a été transmise ni persistée.',
  },
  en: {
    eyebrow: 'Runtime Protection',
    title: 'Something went wrong',
    description:
      'This workspace view was safely isolated to protect your session and documents. You can retry rendering without losing your session context.',
    digestLabel: 'Reference',
    retry: 'Try again',
    home: 'Return home',
    privacyNote: 'Zero retention: no contract content was logged or persisted.',
  },
};

/**
 * Accessible, WCAG 2.1 AA error fallback card shared by ErrorBoundary, error.tsx, and global-error.tsx.
 */
export function ErrorFallbackView({
  lang = 'fr',
  title,
  description,
  digest,
  onReset,
  onReturnHome,
}: ErrorFallbackViewProps) {
  const copy = FALLBACK_COPY[lang];

  return (
    <section
      role="alert"
      aria-live="assertive"
      className="mx-auto w-full max-w-xl rounded-xl border border-hairline bg-surface p-6 shadow-sm sm:p-8"
    >
      <div className="flex items-start gap-4">
        <div
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-critical-border bg-critical-surface text-critical"
        >
          <AlertTriangle className="h-5 w-5" />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-critical">
            {copy.eyebrow}
          </p>
          <h2 className="font-serif text-xl font-semibold text-obsidian sm:text-2xl">
            {title ?? copy.title}
          </h2>
          <p className="text-sm leading-relaxed text-ink-body">
            {description ?? copy.description}
          </p>

          {digest && (
            <p className="inline-flex items-center gap-2 rounded-md border border-hairline bg-stonebg px-2.5 py-1 font-mono text-xs text-ink-muted tabular-nums">
              <span>{copy.digestLabel}:</span>
              <span className="font-semibold text-obsidian">{digest}</span>
            </p>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-hairline pt-5">
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-2 rounded-lg bg-obsidian px-4 py-2.5 text-sm font-medium text-surface transition-transform duration-150 hover:bg-obsidian-hover active:scale-[0.98] motion-reduce:transition-none"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{copy.retry}</span>
          </button>
        )}

        {onReturnHome && (
          <button
            type="button"
            onClick={onReturnHome}
            className="inline-flex items-center gap-2 rounded-lg border border-hairline-strong bg-surface px-4 py-2.5 text-sm font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg motion-reduce:transition-none"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>{copy.home}</span>
          </button>
        )}
      </div>

      <p className="mt-4 text-xs text-ink-muted">{copy.privacyNote}</p>
    </section>
  );
}

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  lang?: Lang;
  fallbackTitle?: string;
  fallbackDescription?: string;
  resetKeys?: ReadonlyArray<unknown>;
  onReset?: () => void;
  onReturnHome?: () => void;
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

function haveResetKeysChanged(
  prevKeys?: ReadonlyArray<unknown>,
  nextKeys?: ReadonlyArray<unknown>
): boolean {
  if (!prevKeys && !nextKeys) return false;
  if (!prevKeys || !nextKeys || prevKeys.length !== nextKeys.length) return true;
  return prevKeys.some((item, idx) => !Object.is(item, nextKeys[idx]));
}

/**
 * Reusable React Error Boundary isolating client workspace crashes without losing shell navigation.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    this.props.onError?.(error, errorInfo);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && haveResetKeysChanged(prevProps.resetKeys, this.props.resetKeys)) {
      this.setState({ hasError: false, error: null });
    }
  }

  handleReset = (): void => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="px-4 py-12 sm:px-6">
        <ErrorFallbackView
          lang={this.props.lang}
          title={this.props.fallbackTitle}
          description={this.props.fallbackDescription}
          onReset={this.handleReset}
          onReturnHome={this.props.onReturnHome}
        />
      </div>
    );
  }
}
