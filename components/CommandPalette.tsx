'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  Compass,
  FileSearch,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  filterAndRankCommands,
  getNextActiveIndex,
  groupCommandsByCategory,
  type CommandCategory,
  type CommandItem,
} from '@/lib/domain/command-palette';
import type { Lang, RiskSeverity } from '@/lib/types';

export interface CommandPaletteProps {
  isOpen: boolean;
  lang: Lang;
  items: readonly CommandItem[];
  onClose: () => void;
  onSelectItem: (item: CommandItem) => void;
}

const CATEGORY_LABELS: Record<Lang, Record<CommandCategory, string>> = {
  fr: {
    actions: 'Actions rapides',
    clauses: 'Clauses de l’audit actif',
    navigation: 'Navigation',
    vault: 'Coffre-fort récent',
  },
  en: {
    actions: 'Quick Actions',
    clauses: 'Active Audit Findings',
    navigation: 'Navigation',
    vault: 'Recent Vault Reports',
  },
};

function getSeverityBadgeClass(severity?: RiskSeverity): string {
  switch (severity) {
    case 'CRITICAL':
      return 'border-critical-border bg-critical-surface text-critical';
    case 'MEDIUM':
      return 'border-caution-border bg-caution-surface text-caution';
    case 'INFO':
      return 'border-safe-border bg-safe-surface text-safe';
    default:
      return 'border-hairline bg-stonebg text-ink-secondary';
  }
}

function CategoryIcon({ item }: { item: CommandItem }) {
  if (item.category === 'clauses') {
    if (item.severity === 'CRITICAL') {
      return <AlertOctagon className="h-4 w-4 shrink-0 text-critical" aria-hidden="true" />;
    }
    if (item.severity === 'MEDIUM') {
      return <AlertTriangle className="h-4 w-4 shrink-0 text-caution" aria-hidden="true" />;
    }
    return <CheckCircle2 className="h-4 w-4 shrink-0 text-safe" aria-hidden="true" />;
  }
  if (item.category === 'vault') {
    return <Archive className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />;
  }
  if (item.category === 'navigation') {
    return <Compass className="h-4 w-4 shrink-0 text-ink-secondary" aria-hidden="true" />;
  }
  return <Sparkles className="h-4 w-4 shrink-0 text-obsidian" aria-hidden="true" />;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'button:not([disabled])',
    'input:not([disabled])',
    'a[href]',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0
  );
}

export function CommandPalette({
  isOpen,
  lang,
  items,
  onClose,
  onSelectItem,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const filteredItems = useMemo(
    () => filterAndRankCommands(items, query),
    [items, query]
  );

  const groups = useMemo(
    () => groupCommandsByCategory(filteredItems),
    [filteredItems]
  );

  // Flatten groups in visual display order for consistent ArrowUp/ArrowDown navigation
  const orderedItems = useMemo(
    () => groups.flatMap((group) => group.items),
    [groups]
  );

  // Reset query & active index whenever palette opens, and manage focus + scroll lock
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    setQuery('');
    setActiveIndex(0);

    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  // Clamp activeIndex when filtered list shrinks
  useEffect(() => {
    if (orderedItems.length === 0) {
      setActiveIndex(-1);
    } else if (activeIndex < 0 || activeIndex >= orderedItems.length) {
      setActiveIndex(0);
    }
  }, [orderedItems.length, activeIndex]);

  // Scroll active option into view smoothly when navigating by keyboard
  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    const current = orderedItems[activeIndex];
    if (!current) return;
    const el = optionRefs.current[current.id];
    el?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex, orderedItems]);

  if (!isOpen) {
    return null;
  }

  const activeItem = activeIndex >= 0 ? orderedItems[activeIndex] : undefined;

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
        if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => getNextActiveIndex(prev, 1, orderedItems.length));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => getNextActiveIndex(prev, -1, orderedItems.length));
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      if (orderedItems.length > 0) setActiveIndex(0);
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      if (orderedItems.length > 0) setActiveIndex(orderedItems.length - 1);
      return;
    }

    if (event.key === 'Enter' && activeItem) {
      // Allow activating clear/close buttons directly when focused on them
      const target = event.target;
      if (
        target instanceof HTMLButtonElement &&
        target.dataset.paletteAction === 'utility'
      ) {
        return;
      }
      event.preventDefault();
      onSelectItem(activeItem);
      onClose();
    }
  };

  const copy = {
    fr: {
      title: 'Palette de commandes et recherche de clauses',
      placeholder: 'Rechercher une clause, une action, un contrat…',
      closeLabel: 'Fermer la palette',
      clearLabel: 'Effacer la recherche',
      emptyTitle: 'Aucun résultat trouvé',
      emptyDesc: 'Essayez un mot-clé juridique (ex. indemnité, préavis, PI) ou effacez le filtre.',
      emptyCta: 'Réinitialiser la recherche',
      navHint: 'Naviguer',
      selectHint: 'Exécuter',
      escHint: 'Fermer',
      resultsCount: `${orderedItems.length} résultat${orderedItems.length > 1 ? 's' : ''}`,
    },
    en: {
      title: 'Command palette & clause search',
      placeholder: 'Search clauses, quick actions, vault reports…',
      closeLabel: 'Close command palette',
      clearLabel: 'Clear search query',
      emptyTitle: 'No matching commands or clauses',
      emptyDesc: 'Try a legal term (e.g. liability, notice, IP) or reset your search filter.',
      emptyCta: 'Clear search',
      navHint: 'Navigate',
      selectHint: 'Execute',
      escHint: 'Close',
      resultsCount: `${orderedItems.length} result${orderedItems.length === 1 ? '' : 's'}`,
    },
  }[lang];

  let flatIndexCounter = -1;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-obsidian/45 px-4 pt-[10vh] backdrop-blur-[2px] sm:pt-[14vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="command-palette-title"
        onKeyDown={handleKeyDown}
        className="animate-palette-enter w-full max-w-2xl overflow-hidden rounded-xl border border-hairline bg-surface shadow-2xl transition-[opacity,transform] duration-150 motion-reduce:transition-none"
      >
        <h2 id="command-palette-title" className="sr-only">
          {copy.title}
        </h2>

        {/* Search Input Header */}
        <div className="flex items-center gap-3 border-b border-hairline bg-surface px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder={copy.placeholder}
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="command-palette-listbox"
            aria-activedescendant={activeItem ? `cmd-opt-${activeItem.id}` : undefined}
            aria-label={copy.title}
            className="min-w-0 flex-1 bg-transparent text-sm text-obsidian placeholder:text-ink-muted focus:outline-none"
          />

          {query.length > 0 && (
            <button
              type="button"
              data-palette-action="utility"
              onClick={() => {
                setQuery('');
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              aria-label={copy.clearLabel}
              className="inline-flex items-center rounded border border-hairline bg-alabaster px-2 py-0.5 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:bg-stonebg hover:text-obsidian"
            >
              {lang === 'fr' ? 'Effacer' : 'Clear'}
            </button>
          )}

          <button
            type="button"
            data-palette-action="utility"
            onClick={onClose}
            aria-label={copy.closeLabel}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-hairline bg-alabaster text-ink-secondary transition-colors duration-150 hover:bg-stonebg hover:text-obsidian"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Results List */}
        <div
          id="command-palette-listbox"
          role="listbox"
          aria-label={copy.title}
          className="max-h-[56vh] overflow-y-auto bg-alabaster/60 p-2"
        >
          {orderedItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-hairline bg-surface px-6 py-10 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline bg-stonebg text-ink-secondary">
                <FileSearch className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-3 text-sm font-semibold text-obsidian">
                {copy.emptyTitle}
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-ink-muted">
                {copy.emptyDesc}
              </p>
              <button
                type="button"
                data-palette-action="utility"
                onClick={() => {
                  setQuery('');
                  setActiveIndex(0);
                  inputRef.current?.focus();
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-obsidian px-3 py-1.5 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
              >
                {copy.emptyCta}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {groups.map((group) => (
                <div key={group.category} role="group" aria-labelledby={`cmd-group-${group.category}`}>
                  <div
                    id={`cmd-group-${group.category}`}
                    className="px-2.5 pb-1 pt-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
                  >
                    {CATEGORY_LABELS[lang][group.category]}
                  </div>

                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      flatIndexCounter += 1;
                      const itemIndex = flatIndexCounter;
                      const isActive = itemIndex === activeIndex;

                      return (
                        <button
                          key={item.id}
                          ref={(el) => {
                            optionRefs.current[item.id] = el;
                          }}
                          id={`cmd-opt-${item.id}`}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseEnter={() => setActiveIndex(itemIndex)}
                          onClick={() => {
                            onSelectItem(item);
                            onClose();
                          }}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-150 ${
                            isActive
                              ? 'bg-stonebg text-obsidian ring-1 ring-obsidian/30'
                              : 'bg-transparent text-obsidian hover:bg-stonebg/70'
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span className="mt-0.5">
                              <CategoryIcon item={item} />
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-obsidian">
                                {item.title}
                              </div>
                              {item.subtitle && (
                                <div className="mt-0.5 truncate text-xs text-ink-muted">
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {item.badge && (
                              <span
                                className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tabular-nums ${getSeverityBadgeClass(
                                  item.severity
                                )}`}
                              >
                                {item.badge}
                              </span>
                            )}
                            {item.shortcut && (
                              <kbd className="hidden rounded border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted sm:inline-block">
                                {item.shortcut}
                              </kbd>
                            )}
                            {isActive && (
                              <ArrowRight
                                className="h-3.5 w-3.5 text-obsidian"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Keyboard Hints */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline bg-surface px-4 py-2 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-[11px] text-obsidian">
                ↑↓
              </kbd>
              <span>{copy.navHint}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-[11px] text-obsidian">
                ↵
              </kbd>
              <span>{copy.selectHint}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-[11px] text-obsidian">
                Esc
              </kbd>
              <span>{copy.escHint}</span>
            </span>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-ink-muted">
            {copy.resultsCount}
          </span>
        </div>
      </div>
    </div>
  );
}
