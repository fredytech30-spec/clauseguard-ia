'use client';

import React from 'react';
import { FileSearch, ShieldCheck, Vault, Coins, Scale } from 'lucide-react';
import type { Lang } from '@/lib/types';

export interface NavbarProps {
  lang: Lang;
  onLangChange: (l: Lang) => void;
  activeTab: 'landing' | 'upload' | 'audit' | 'negotiate' | 'vault';
  onTabChange: (t: 'landing' | 'upload' | 'vault') => void;
  credits: number;
  onOpenBilling: () => void;
}

export function Navbar({
  lang,
  onLangChange,
  activeTab,
  onTabChange,
  credits,
  onOpenBilling,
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
    },
    en: {
      audit: 'Audit',
      vault: 'Vault',
      home: 'Home',
      creditsLabel: credits > 1 ? 'credits' : 'credit',
      zeroRetention: 'Zero-retention',
    },
  }[lang];

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-hairline bg-alabaster/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          {/* Left: Minimalist typographic logo */}
          <div className="flex items-center gap-8">
            <button
              type="button"
              onClick={() => onTabChange('landing')}
              className="group flex items-baseline gap-1.5 text-left focus:outline-none"
              aria-label="ClauseGuard IA"
            >
              <span className="font-serif text-xl font-semibold tracking-tight text-obsidian">
                ClauseGuard
              </span>
              <span className="font-mono text-[10px] font-medium uppercase tracking-widest text-obsidian/50 transition-colors group-hover:text-obsidian">
                IA
              </span>
            </button>

            {/* Desktop Nav Links */}
            <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
              <button
                type="button"
                onClick={() => onTabChange('upload')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  isAuditFlow
                    ? 'bg-stonebg text-obsidian'
                    : 'text-obsidian/60 hover:bg-stonebg/60 hover:text-obsidian'
                }`}
              >
                <FileSearch className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{copy.audit}</span>
              </button>

              <button
                type="button"
                onClick={() => onTabChange('vault')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  activeTab === 'vault'
                    ? 'bg-stonebg text-obsidian'
                    : 'text-obsidian/60 hover:bg-stonebg/60 hover:text-obsidian'
                }`}
              >
                <Vault className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>{copy.vault}</span>
              </button>
            </nav>
          </div>

          {/* Right: Security pill, FR/EN toggle, Credit pill */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-1.5 rounded-full border border-hairline bg-white px-2.5 py-1 text-[11px] font-medium text-obsidian/70 lg:flex">
              <ShieldCheck className="h-3 w-3 text-safe" strokeWidth={2} />
              <span>{copy.zeroRetention}</span>
            </div>

            {/* FR / EN Toggle */}
            <div
              className="inline-flex items-center rounded-md border border-hairline bg-white p-0.5 text-xs font-medium"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => onLangChange('fr')}
                className={`rounded px-2 py-0.5 transition-colors ${
                  lang === 'fr'
                    ? 'bg-obsidian text-white'
                    : 'text-obsidian/60 hover:text-obsidian'
                }`}
              >
                FR
              </button>
              <button
                type="button"
                onClick={() => onLangChange('en')}
                className={`rounded px-2 py-0.5 transition-colors ${
                  lang === 'en'
                    ? 'bg-obsidian text-white'
                    : 'text-obsidian/60 hover:text-obsidian'
                }`}
              >
                EN
              </button>
            </div>

            {/* Credit Pill */}
            <button
              type="button"
              onClick={onOpenBilling}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-white px-3 py-1 text-xs font-medium text-obsidian transition-colors hover:border-obsidian/30 hover:bg-stonebg/50"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  credits > 0 ? 'bg-safe' : 'bg-critical'
                }`}
              />
              <span className="tabular-nums font-semibold">{credits}</span>
              <span className="text-obsidian/70">{copy.creditsLabel}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Clean Mobile Bottom Bar */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-white/95 backdrop-blur-sm md:hidden"
        aria-label="Mobile navigation"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 px-2 py-1.5">
          <button
            type="button"
            onClick={() => onTabChange('landing')}
            className={`flex flex-col items-center gap-0.5 rounded-md py-1 text-[11px] font-medium transition-colors ${
              activeTab === 'landing' ? 'text-obsidian' : 'text-obsidian/50'
            }`}
          >
            <Scale className="h-4 w-4" strokeWidth={1.75} />
            <span>{copy.home}</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('upload')}
            className={`flex flex-col items-center gap-0.5 rounded-md py-1 text-[11px] font-medium transition-colors ${
              isAuditFlow ? 'text-obsidian' : 'text-obsidian/50'
            }`}
          >
            <FileSearch className="h-4 w-4" strokeWidth={1.75} />
            <span>{copy.audit}</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('vault')}
            className={`flex flex-col items-center gap-0.5 rounded-md py-1 text-[11px] font-medium transition-colors ${
              activeTab === 'vault' ? 'text-obsidian' : 'text-obsidian/50'
            }`}
          >
            <Vault className="h-4 w-4" strokeWidth={1.75} />
            <span>{copy.vault}</span>
          </button>

          <button
            type="button"
            onClick={onOpenBilling}
            className="flex flex-col items-center gap-0.5 rounded-md py-1 text-[11px] font-medium text-obsidian/70 transition-colors hover:text-obsidian"
          >
            <Coins className="h-4 w-4" strokeWidth={1.75} />
            <span className="tabular-nums">
              {credits} {lang === 'fr' ? 'cr.' : 'cr.'}
            </span>
          </button>
        </div>
      </nav>
    </>
  );
}
