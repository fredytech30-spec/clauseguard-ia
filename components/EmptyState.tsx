'use client';

import React from 'react';

export type EmptyStateVariant = 'vault' | 'filtered-findings' | 'clean-audit';

export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
}

export interface EmptyStateProps {
  variant: EmptyStateVariant;
  title: string;
  description: string;
  action?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  className?: string;
}

function EmptyStateIllustration({ variant }: { variant: EmptyStateVariant }) {
  if (variant === 'vault') {
    return (
      <svg
        viewBox="0 0 96 76"
        className="mx-auto h-16 w-20 text-obsidian"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="14"
          y="10"
          width="48"
          height="56"
          rx="6"
          className="fill-stonebg stroke-hairline-strong"
          strokeWidth="1.5"
        />
        <rect
          x="22"
          y="16"
          width="48"
          height="52"
          rx="6"
          className="fill-surface stroke-obsidian"
          strokeWidth="1.5"
        />
        <line
          x1="31"
          y1="28"
          x2="58"
          y2="28"
          className="stroke-hairline-strong"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          x1="31"
          y1="36"
          x2="52"
          y2="36"
          className="stroke-hairline-strong"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line
          x1="31"
          y1="44"
          x2="45"
          y2="44"
          className="stroke-hairline-strong"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <circle
          cx="68"
          cy="52"
          r="13"
          className="fill-safe-surface stroke-safe"
          strokeWidth="1.5"
        />
        <path
          d="M63.5 52v-2.2a4.5 4.5 0 0 1 9 0V52"
          className="stroke-safe"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <rect
          x="62"
          y="52"
          width="12"
          height="8"
          rx="2"
          className="fill-surface stroke-safe"
          strokeWidth="1.5"
        />
      </svg>
    );
  }

  if (variant === 'clean-audit') {
    return (
      <svg
        viewBox="0 0 96 76"
        className="mx-auto h-16 w-20 text-safe"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="18"
          y="12"
          width="60"
          height="52"
          rx="8"
          className="fill-safe-surface stroke-safe-border-strong"
          strokeWidth="1.5"
        />
        <path
          d="M48 22l14 5.5v10.2c0 8.5-5.9 16.3-14 18.8-8.1-2.5-14-10.3-14-18.8V27.5L48 22z"
          className="fill-surface stroke-safe"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path
          d="M42.5 39.5l3.6 3.6 7.4-7.6"
          className="stroke-safe"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 96 76"
      className="mx-auto h-16 w-20 text-obsidian"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="16"
        y="12"
        width="52"
        height="52"
        rx="7"
        className="fill-surface stroke-hairline-strong"
        strokeWidth="1.5"
      />
      <line
        x1="26"
        y1="25"
        x2="56"
        y2="25"
        className="stroke-hairline-strong"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="26"
        y1="35"
        x2="48"
        y2="35"
        className="stroke-hairline-strong"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="26"
        y1="45"
        x2="42"
        y2="45"
        className="stroke-hairline-strong"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle
        cx="64"
        cy="48"
        r="13"
        className="fill-caution-surface stroke-caution"
        strokeWidth="1.5"
      />
      <path
        d="M59 44h10l-3.8 4.8v4.7l-2.4-1.4v-3.3L59 44z"
        className="fill-surface stroke-caution"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EmptyState({
  variant,
  title,
  description,
  action,
  secondaryAction,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`rounded-lg border border-hairline bg-surface px-6 py-10 text-center ${className}`}
    >
      <EmptyStateIllustration variant={variant} />

      <h3 className="mt-4 text-sm font-semibold tracking-tight text-obsidian">
        {title}
      </h3>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-ink-subtle">
        {description}
      </p>

      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className="inline-flex items-center gap-1.5 rounded-md bg-obsidian px-3.5 py-2 text-xs font-medium text-surface transition-colors duration-150 hover:bg-obsidian-hover"
            >
              {action.icon}
              <span>{action.label}</span>
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-obsidian transition-colors duration-150 hover:bg-stonebg"
            >
              {secondaryAction.icon}
              <span>{secondaryAction.label}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
