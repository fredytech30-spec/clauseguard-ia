'use client';

import { useEffect, useRef } from 'react';
import {
  isEditableShortcutTarget,
  resolveAuditShortcutAction,
} from '@/lib/domain/audit-shortcuts';

export interface UseAuditShortcutsOptions {
  enabled?: boolean;
  isShortcutsModalOpen: boolean;
  onNextFinding: () => void;
  onPrevFinding: () => void;
  onToggleSelectActive: () => void;
  onLocateActive: () => void;
  onOpenNegotiate: () => void;
  onToggleDiffView: () => void;
  onToggleHelp: () => void;
  onCloseHelp: () => void;
}

function hasForeignOpenDialog(): boolean {
  if (typeof document === 'undefined') {
    return false;
  }
  return document.querySelector('[role="dialog"][aria-modal="true"]') !== null;
}

/**
 * Registers power-user keyboard shortcuts (`J`/`K`, `X`, `L`, `N`, `D`, `?`)
 * in `AuditWorkspace` while yielding to text inputs, modifier combos, and active dialogs.
 */
export function useAuditShortcuts(options: UseAuditShortcutsOptions): void {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const { enabled = true } = options;

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      const current = optionsRef.current;

      if (isEditableShortcutTarget(event.target as HTMLElement | null)) {
        return;
      }

      const blockedByOtherDialog =
        !current.isShortcutsModalOpen && hasForeignOpenDialog();

      const action = resolveAuditShortcutAction({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        repeat: event.repeat,
        isShortcutsModalOpen: current.isShortcutsModalOpen,
        isBlockedByOtherModal: blockedByOtherDialog,
      });

      if (!action) {
        return;
      }

      event.preventDefault();

      switch (action) {
        case 'next_finding':
          current.onNextFinding();
          break;
        case 'prev_finding':
          current.onPrevFinding();
          break;
        case 'toggle_select':
          current.onToggleSelectActive();
          break;
        case 'locate_finding':
          current.onLocateActive();
          break;
        case 'open_negotiate':
          current.onOpenNegotiate();
          break;
        case 'toggle_diff_view':
          current.onToggleDiffView();
          break;
        case 'toggle_help':
          current.onToggleHelp();
          break;
        case 'close_help':
          current.onCloseHelp();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}
