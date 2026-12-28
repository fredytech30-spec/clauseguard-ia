'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { groupAuditShortcuts } from '@/lib/domain/audit-shortcuts';
import type { Lang } from '@/lib/types';

export interface ShortcutsModalProps {
  isOpen: boolean;
  lang: Lang;
  onClose: () => void;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'button:not([disabled])',
    'a[href]',
    'input:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0
  );
}

export function ShortcutsModal({ isOpen, lang, onClose }: ShortcutsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const groups = useMemo(() => groupAuditShortcuts(lang), [lang]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const frame = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }

    if (event.key === 'Tab' && dialogRef.current) {
      const focusable = getFocusableElements(dialogRef.current);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey) {
        if (
          document.activeElement === first ||
          !dialogRef.current.contains(document.activeElement)
        ) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        document.activeElement === last ||
        !dialogRef.current.contains(document.activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-obsidian/45 p-4 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        aria-describedby="shortcuts-modal-desc"
        className="animate-palette-enter flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-hairline bg-surface shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-hairline bg-alabaster px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Keyboard className="h-4 w-4 shrink-0 text-obsidian" aria-hidden="true" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {lang === 'fr' ? 'Productivité Cabinet' : 'Power-User Navigation'}
              </span>
            </div>
            <h2
              id="shortcuts-modal-title"
              className="mt-1 text-base font-semibold tracking-tight text-obsidian"
            >
              {lang === 'fr'
                ? 'Raccourcis clavier de l’espace d’audit'
                : 'Audit Workspace Keyboard Shortcuts'}
            </h2>
            <p id="shortcuts-modal-desc" className="mt-0.5 text-xs text-ink-subtle">
              {lang === 'fr'
                ? 'Naviguez, sélectionnez et négociez vos clauses sans quitter le clavier.'
                : 'Review, stage, and negotiate contract findings without leaving the keyboard.'}
            </p>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={lang === 'fr' ? 'Fermer les raccourcis' : 'Close keyboard shortcuts'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-hairline bg-surface text-obsidian transition-colors duration-150 hover:bg-stonebg"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {groups.map((group) => (
            <section
              key={group.group}
              aria-labelledby={`shortcuts-group-${group.group}`}
            >
              <h3
                id={`shortcuts-group-${group.group}`}
                className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
              >
                {group.title}
              </h3>

              <div className="mt-2 divide-y divide-hairline rounded-lg border border-hairline bg-surface">
                {group.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-obsidian">
                        {item.label}
                      </div>
                      <p className="mt-0.5 text-xs text-ink-subtle">
                        {item.description}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {item.keys.map((keyToken, index) => (
                        <React.Fragment key={`${item.id}-${keyToken}`}>
                          {index > 0 && (
                            <span className="text-xs text-ink-muted">+</span>
                          )}
                          <kbd className="inline-flex min-w-[1.75rem] items-center justify-center rounded border border-hairline-strong bg-alabaster px-2 py-0.5 font-mono text-xs font-semibold text-obsidian shadow-sm tabular-nums">
                            {keyToken}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-alabaster px-5 py-3 text-xs text-ink-subtle">
          <span>
            {lang === 'fr'
              ? 'Désactivés automatiquement lors de la saisie dans un champ texte.'
              : 'Automatically paused while typing inside text inputs.'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
          >
            <span>{lang === 'fr' ? 'Fermer' : 'Close'}</span>
            <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-xs text-ink-muted">
              Esc
            </kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
