'use client';

import React from 'react';
import { FileSearch, ShieldCheck, Vault, Coins, Scale, Search } from 'lucide-react';
import type { Lang } from '@/lib/types';

export interface NavbarProps {
  lang: Lang;
  onLangChange: (l: Lang) => void;
  activeTab: 'landing' | 'upload' | 'audit' | 'negotiate' | 'vault';
  onTabChange: (t: 'landing' | 'upload' | 'vault') => void;
  credits: number;
  onOpenBilling: () => void;
  onOpenCommandPalette?: () => void;
}

export function Navbar({
  lang,
  onLangChange,
  activeTab,
  onTabChange,
  credits,
  onOpenBilling,
  onOpenCommandPalette,
}: NavbarProps) {
  const isAuditFlow =
    activeTab === 'upload' || activeTab === 'audit' || activeTab === 'negotiate';

  const copy = {
    fr: {
      audit: 'Audit',
      vault: 'Coffre-fort',
      home: 'Accueil',
      creditsLabel: credits > 1 ? 'crédits' : 'crédit',
      zeroRetention: 'Zéro rétention',
      searchPlaceholder: 'Rechercher…',
      searchAria: 'Ouvrir la palette de commandes (Cmd+K ou Ctrl+K)',
    },
    en: {
      audit: 'Audit',
      vault: 'Vault',
      home: 'Home',
      creditsLabel: credits > 1 ? 'credits' : 'credit',
      zeroRetention: 'Zero-retention',
      searchPlaceholder: 'Search…',
      searchAria: 'Open command palette (Cmd+K or Ctrl+K)',
    },
  }[lang];

  return (
    <>
      <header className="no-print sticky top-0 z-40 border-b border-hairline bg-alabaster/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          {/* Left: Minimalist typographic logo */}
          <div className="flex items-center gap-8">
            <button
              type="button"
              onClick={() => onTabChange('landing')}
              className="group flex items-baseline gap-1.5 rounded-sm text-left"
              aria-label="ClauseGuard IA"
            >
              <span className="font-serif text-xl font-semibold tracking-tight text-obsidian">
                ClauseGuard
              </span>
              <span className="font-mono text-[11px] font-medium uppercase tracking-widest text-ink-muted transition-colors duration-150 group-hover:text-obsidian">
                IA
              </span>
            </button>

            {/* Desktop Nav Links */}
            <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
              <button
                type="button"
                onClick={() => onTabChange('upload')}
                aria-current={isAuditFlow ? 'page' : undefined}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  isAuditFlow
                    ? 'bg-stonebg text-obsidian'
                    : 'text-ink-secondary hover:bg-stonebg/60 hover:text-obsidian'
                }`}
              >
                <FileSearch className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{copy.audit}</span>
              </button>

              <button
                type="button"
                onClick={() => onTabChange('vault')}
                aria-current={activeTab === 'vault' ? 'page' : undefined}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  activeTab === 'vault'
                    ? 'bg-stonebg text-obsidian'
                    : 'text-ink-secondary hover:bg-stonebg/60 hover:text-obsidian'
                }`}
              >
                <Vault className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{copy.vault}</span>
              </button>
            </nav>
          </div>

          {/* Right: Command Palette, Security pill, FR/EN toggle, Credit pill */}
          <div className="flex items-center gap-2 sm:gap-3">
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label={copy.searchAria}
                aria-keyshortcuts="Control+K Meta+K"
                className="inline-flex items-center gap-2 rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:border-obsidian/30 hover:bg-stonebg/60 hover:text-obsidian"
              >
                <Search className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden sm:inline">{copy.searchPlaceholder}</span>
                <kbd className="hidden rounded border border-hairline bg-alabaster px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted md:inline-block">
                  ⌘K
                </kbd>
              </button>
            )}

            <div className="hidden items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-1 text-xs font-medium text-ink-secondary lg:flex">
              <ShieldCheck className="h-3.5 w-3.5 text-safe" strokeWidth={2} aria-hidden="true" />
              <span>{copy.zeroRetention}</span>
            </div>

            {/* FR / EN Toggle */}
            <div
              className="inline-flex items-center rounded-md border border-hairline bg-surface p-0.5 text-xs font-medium"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                aria-pressed={lang === 'fr'}
                onClick={() => onLangChange('fr')}
                className={`rounded px-2 py-0.5 transition-colors duration-150 ${
                  lang === 'fr'
                    ? 'bg-obsidian text-surface'
                    : 'text-ink-secondary hover:text-obsidian'
                }`}
              >
                FR
              </button>
              <button
                type="button"
                aria-pressed={lang === 'en'}
                onClick={() => onLangChange('en')}
                className={`rounded px-2 py-0.5 transition-colors duration-150 ${
                  lang === 'en'
                    ? 'bg-obsidian text-surface'
                    : 'text-ink-secondary hover:text-obsidian'
                }`}
              >
                EN
              </button>
            </div>

            {/* Credit Pill */}
            <button
              type="button"
              onClick={onOpenBilling}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1 text-xs font-medium text-obsidian transition-colors duration-150 hover:border-obsidian/30 hover:bg-stonebg/50"
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  credits > 0 ? 'bg-safe' : 'bg-critical'
                }`}
              />
              <span className="tabular-nums font-semibold">{credits}</span>
              <span className="text-ink-secondary">{copy.creditsLabel}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Clean Mobile Bottom Bar */}
      <nav
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-surface/95 backdrop-blur-sm md:hidden"
        aria-label="Mobile navigation"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 px-2 py-1.5">
          <button
            type="button"
            onClick={() => onTabChange('landing')}
            aria-current={activeTab === 'landing' ? 'page' : undefined}
            className={`flex flex-col items-center gap-0.5 rounded-md py-1 text-xs font-medium transition-colors duration-150 ${
              activeTab === 'landing' ? 'text-obsidian' : 'text-ink-muted'
            }`}
          >
            <Scale className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{copy.home}</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('upload')}
            aria-current={isAuditFlow ? 'page' : undefined}
            className={`flex flex-col items-center gap-0.5 rounded-md py-1 text-xs font-medium transition-colors duration-150 ${
              isAuditFlow ? 'text-obsidian' : 'text-ink-muted'
            }`}
          >
            <FileSearch className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{copy.audit}</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('vault')}
            aria-current={activeTab === 'vault' ? 'page' : undefined}
            className={`flex flex-col items-center gap-0.5 rounded-md py-1 text-xs font-medium transition-colors duration-150 ${
              activeTab === 'vault' ? 'text-obsidian' : 'text-ink-muted'
            }`}
          >
            <Vault className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{copy.vault}</span>
          </button>

          <button
            type="button"
            onClick={onOpenBilling}
            className="flex flex-col items-center gap-0.5 rounded-md py-1 text-xs font-medium text-ink-secondary transition-colors duration-150 hover:text-obsidian"
          >
            <Coins className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span className="tabular-nums">
              {credits} {lang === 'fr' ? 'cr.' : 'cr.'}
            </span>
          </button>
        </div>
      </nav>
    </>
  );
}
