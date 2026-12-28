import type { Lang } from '@/lib/types';

export type AuditShortcutAction =
  | 'next_finding'
  | 'prev_finding'
  | 'toggle_select'
  | 'locate_finding'
  | 'open_negotiate'
  | 'toggle_diff_view'
  | 'toggle_help'
  | 'close_help';

export type AuditShortcutGroup = 'navigation' | 'actions';

export interface AuditShortcutCatalogItem {
  id: string;
  keys: readonly string[];
  group: AuditShortcutGroup;
  label: string;
  description: string;
}

export interface AuditShortcutGroupDisplay {
  group: AuditShortcutGroup;
  title: string;
  items: AuditShortcutCatalogItem[];
}

interface ShortcutDefinition {
  id: AuditShortcutAction;
  keys: readonly string[];
  group: AuditShortcutGroup;
  label: Record<Lang, string>;
  description: Record<Lang, string>;
}

const AUDIT_SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  {
    id: 'next_finding',
    keys: ['J'],
    group: 'navigation',
    label: {
      fr: 'Clause suivante',
      en: 'Next clause',
    },
    description: {
      fr: 'Sélectionne et centre la clause suivante de la liste active.',
      en: 'Selects and scrolls to the next finding in the active list.',
    },
  },
  {
    id: 'prev_finding',
    keys: ['K'],
    group: 'navigation',
    label: {
      fr: 'Clause précédente',
      en: 'Previous clause',
    },
    description: {
      fr: 'Sélectionne et centre la clause précédente de la liste active.',
      en: 'Selects and scrolls to the previous finding in the active list.',
    },
  },
  {
    id: 'locate_finding',
    keys: ['L'],
    group: 'navigation',
    label: {
      fr: 'Localiser dans le contrat',
      en: 'Locate in contract',
    },
    description: {
      fr: 'Fait défiler le texte source jusqu’au paragraphe exact.',
      en: 'Scrolls the source document to the exact referenced paragraph.',
    },
  },
  {
    id: 'toggle_select',
    keys: ['X'],
    group: 'actions',
    label: {
      fr: 'Inclure / exclure la clause',
      en: 'Toggle clause selection',
    },
    description: {
      fr: 'Ajoute ou retire la clause active du dossier de négociation.',
      en: 'Stages or removes the active finding from negotiation.',
    },
  },
  {
    id: 'open_negotiate',
    keys: ['N'],
    group: 'actions',
    label: {
      fr: 'Ouvrir la négociation',
      en: 'Open negotiation composer',
    },
    description: {
      fr: 'Ouvre le compositeur d’email et de redlines pour les clauses retenues.',
      en: 'Opens the email and redline composer for staged clauses.',
    },
  },
  {
    id: 'toggle_diff_view',
    keys: ['D'],
    group: 'actions',
    label: {
      fr: 'Basculer Audit / Redline V1-V2',
      en: 'Toggle Audit / V1-V2 Diff',
    },
    description: {
      fr: 'Alterne entre l’audit split-screen et le comparateur Redline.',
      en: 'Switches between the split-screen audit and V1/V2 Redline view.',
    },
  },
  {
    id: 'toggle_help',
    keys: ['?'],
    group: 'actions',
    label: {
      fr: 'Afficher les raccourcis clavier',
      en: 'Show keyboard shortcuts',
    },
    description: {
      fr: 'Ouvre ou ferme cette fenêtre d’aide clavier.',
      en: 'Opens or closes this keyboard shortcut reference modal.',
    },
  },
] as const;

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
]);

const EDITABLE_ARIA_ROLES = new Set(['textbox', 'searchbox', 'combobox']);

export interface EditableShortcutTargetLike {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  role?: string | null;
  getAttribute?: (name: string) => string | null;
}

/**
 * Returns true when keyboard events originate inside a text-input control or ARIA
 * text widget so single-key shortcuts never hijack typing.
 */
export function isEditableShortcutTarget(
  target: EditableShortcutTargetLike | null | undefined
): boolean {
  if (!target) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  const tag = (target.tagName ?? '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }

  if (tag === 'INPUT') {
    const inputType = (target.type ?? 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }

  const role = (
    target.role ??
    (typeof target.getAttribute === 'function' ? target.getAttribute('role') : null) ??
    ''
  ).toLowerCase();

  return EDITABLE_ARIA_ROLES.has(role);
}

export interface ResolveAuditShortcutInput {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  isShortcutsModalOpen?: boolean;
  isBlockedByOtherModal?: boolean;
}

/**
 * Maps a keyboard event descriptor to a workspace shortcut action, ignoring
 * browser/OS modifier combinations, repeated toggle presses, and blocked overlays.
 */
export function resolveAuditShortcutAction(
  input: ResolveAuditShortcutInput
): AuditShortcutAction | null {
  if (input.ctrlKey || input.metaKey || input.altKey) {
    return null;
  }

  if (input.isBlockedByOtherModal) {
    return null;
  }

  const key = input.key;
  const isRepeat = Boolean(input.repeat);
  const isHelpTrigger = key === '?' || (key === '/' && Boolean(input.shiftKey));

  if (input.isShortcutsModalOpen) {
    if (key === 'Escape') {
      return 'close_help';
    }
    if (isHelpTrigger && !isRepeat) {
      return 'toggle_help';
    }
    return null;
  }

  if (isHelpTrigger) {
    return isRepeat ? null : 'toggle_help';
  }

  if (input.shiftKey) {
    return null;
  }

  switch (key.toLowerCase()) {
    case 'j':
      return 'next_finding';
    case 'k':
      return 'prev_finding';
    case 'x':
      return isRepeat ? null : 'toggle_select';
    case 'l':
      return isRepeat ? null : 'locate_finding';
    case 'n':
      return isRepeat ? null : 'open_negotiate';
    case 'd':
      return isRepeat ? null : 'toggle_diff_view';
    default:
      return null;
  }
}

/**
 * Computes the next or previous finding index in `findings`, wrapping cleanly
 * across list boundaries. Returns `-1` when the list is empty.
 */
export function getNextSteppedFindingIndex<T extends { id: string }>(
  findings: readonly T[],
  currentId: string | null,
  direction: 1 | -1
): number {
  const total = findings.length;
  if (total === 0) {
    return -1;
  }

  const currentIndex =
    currentId === null ? -1 : findings.findIndex((item) => item.id === currentId);
  if (currentIndex === -1) {
    return direction === 1 ? 0 : total - 1;
  }

  return (currentIndex + direction + total) % total;
}

/**
 * Resolves the currently active finding, preferring the visible filtered list and
 * falling back to its first entry when filters hide the previous selection.
 */
export function resolveActiveFinding<T extends { id: string }>(
  filteredFindings: readonly T[],
  allFindings: readonly T[],
  activeFindingId: string | null
): T | null {
  if (filteredFindings.length > 0) {
    return (
      filteredFindings.find((item) => item.id === activeFindingId) ??
      filteredFindings[0]
    );
  }
  if (allFindings.length > 0) {
    return (
      allFindings.find((item) => item.id === activeFindingId) ?? allFindings[0]
    );
  }
  return null;
}

/**
 * Returns the localized catalog of power-user keyboard shortcuts.
 */
export function getAuditShortcutCatalog(lang: Lang): AuditShortcutCatalogItem[] {
  const items: AuditShortcutCatalogItem[] = AUDIT_SHORTCUT_DEFINITIONS.map(
    (def) => ({
      id: def.id,
      keys: def.keys,
      group: def.group,
      label: def.label[lang],
      description: def.description[lang],
    })
  );

  items.push({
    id: 'command_palette_ref',
    keys: ['⌘ / Ctrl', 'K'],
    group: 'actions',
    label: lang === 'fr' ? 'Palette de commandes' : 'Command palette',
    description:
      lang === 'fr'
        ? 'Recherche rapide parmi les clauses, actions et coffre-fort.'
        : 'Search across clauses, actions, and vault history.',
  });

  items.push({
    id: 'escape_ref',
    keys: ['Esc'],
    group: 'actions',
    label: lang === 'fr' ? 'Fermer la fenêtre active' : 'Close active dialog',
    description:
      lang === 'fr'
        ? 'Ferme l’aide clavier, la méthodologie ou la palette.'
        : 'Dismisses the shortcuts modal, methodology drawer, or palette.',
  });

  return items;
}

const GROUP_TITLES: Record<Lang, Record<AuditShortcutGroup, string>> = {
  fr: {
    navigation: 'Navigation dans les clauses',
    actions: 'Actions & Vues de l’audit',
  },
  en: {
    navigation: 'Navigation & Inspection',
    actions: 'Audit Actions & Views',
  },
};

const GROUP_ORDER: readonly AuditShortcutGroup[] = ['navigation', 'actions'];

/**
 * Groups localized shortcuts for rendering inside `ShortcutsModal`.
 */
export function groupAuditShortcuts(lang: Lang): AuditShortcutGroupDisplay[] {
  const catalog = getAuditShortcutCatalog(lang);
  return GROUP_ORDER.map((group) => ({
    group,
    title: GROUP_TITLES[lang][group],
    items: catalog.filter((item) => item.group === group),
  }));
}
