import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getAuditShortcutCatalog,
  getNextSteppedFindingIndex,
  groupAuditShortcuts,
  isEditableShortcutTarget,
  resolveActiveFinding,
  resolveAuditShortcutAction,
} from '../lib/domain/audit-shortcuts.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('resolveAuditShortcutAction maps J/K/X/L/N/D/? and ignores modifier or editable combos', () => {
  assert.equal(resolveAuditShortcutAction({ key: 'j' }), 'next_finding');
  assert.equal(resolveAuditShortcutAction({ key: 'J' }), 'next_finding');
  assert.equal(resolveAuditShortcutAction({ key: 'k' }), 'prev_finding');
  assert.equal(resolveAuditShortcutAction({ key: 'x' }), 'toggle_select');
  assert.equal(resolveAuditShortcutAction({ key: 'l' }), 'locate_finding');
  assert.equal(resolveAuditShortcutAction({ key: 'n' }), 'open_negotiate');
  assert.equal(resolveAuditShortcutAction({ key: 'd' }), 'toggle_diff_view');
  assert.equal(resolveAuditShortcutAction({ key: '?', shiftKey: true }), 'toggle_help');
  assert.equal(resolveAuditShortcutAction({ key: '/', shiftKey: true }), 'toggle_help');

  // Modifier keys must pass through to browser / CommandPalette
  assert.equal(resolveAuditShortcutAction({ key: 'k', metaKey: true }), null);
  assert.equal(resolveAuditShortcutAction({ key: 'k', ctrlKey: true }), null);
  assert.equal(resolveAuditShortcutAction({ key: 'x', altKey: true }), null);
  assert.equal(resolveAuditShortcutAction({ key: 'j', shiftKey: true }), null);

  // J/K allow key-repeat stepping while toggles ignore key-repeat flicker
  assert.equal(resolveAuditShortcutAction({ key: 'j', repeat: true }), 'next_finding');
  assert.equal(resolveAuditShortcutAction({ key: 'k', repeat: true }), 'prev_finding');
  assert.equal(resolveAuditShortcutAction({ key: 'x', repeat: true }), null);
  assert.equal(resolveAuditShortcutAction({ key: 'd', repeat: true }), null);
  assert.equal(resolveAuditShortcutAction({ key: '?', repeat: true }), null);
});

test('isEditableShortcutTarget detects native inputs, contentEditable, and ARIA text roles', () => {
  assert.equal(isEditableShortcutTarget({ tagName: 'input' }), true);
  assert.equal(isEditableShortcutTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableShortcutTarget({ tagName: 'SELECT' }), true);
  assert.equal(isEditableShortcutTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableShortcutTarget({ tagName: 'DIV', role: 'textbox' }), true);
  assert.equal(
    isEditableShortcutTarget({ tagName: 'SPAN', getAttribute: () => 'combobox' }),
    true
  );

  assert.equal(isEditableShortcutTarget({ tagName: 'DIV', isContentEditable: false }), false);
  assert.equal(isEditableShortcutTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isEditableShortcutTarget({ tagName: 'BUTTON' }), false);
  assert.equal(isEditableShortcutTarget(null), false);
});

test('getNextSteppedFindingIndex and resolveActiveFinding wrap cleanly and handle filtered lists', () => {
  const findings = [{ id: 'f-1' }, { id: 'f-2' }, { id: 'f-3' }];

  assert.equal(getNextSteppedFindingIndex([], null, 1), -1);
  assert.equal(getNextSteppedFindingIndex(findings, null, 1), 0);
  assert.equal(getNextSteppedFindingIndex(findings, null, -1), 2);
  assert.equal(getNextSteppedFindingIndex(findings, 'f-1', 1), 1);
  assert.equal(getNextSteppedFindingIndex(findings, 'f-3', 1), 0);
  assert.equal(getNextSteppedFindingIndex(findings, 'f-1', -1), 2);

  assert.equal(resolveActiveFinding(findings, findings, 'f-2')?.id, 'f-2');
  // Falls back to first visible finding when activeFindingId is excluded by active filters
  assert.equal(resolveActiveFinding([{ id: 'f-3' }], findings, 'f-1')?.id, 'f-3');
  assert.equal(resolveActiveFinding([], [], null), null);
});

test('getAuditShortcutCatalog and groupAuditShortcuts document all required FR/EN shortcuts', () => {
  const frCatalog = getAuditShortcutCatalog('fr');
  const enCatalog = getAuditShortcutCatalog('en');
  assert.equal(frCatalog.length, enCatalog.length);

  for (const requiredKey of ['J', 'K', 'X', 'L', 'N', 'D', '?']) {
    assert.ok(
      frCatalog.some((item) => item.keys.includes(requiredKey)),
      `Missing FR shortcut documentation for ${requiredKey}`
    );
    assert.ok(
      enCatalog.some((item) => item.keys.includes(requiredKey)),
      `Missing EN shortcut documentation for ${requiredKey}`
    );
  }

  const frGroups = groupAuditShortcuts('fr');
  const enGroups = groupAuditShortcuts('en');
  assert.equal(frGroups.length, 2);
  assert.equal(enGroups.length, 2);
  assert.notEqual(frGroups[0].title, enGroups[0].title);
});

test('ShortcutsModal, useAuditShortcuts, and AuditWorkspace enforce WCAG 2.1 AA and safe wiring', () => {
  const hookSource = read('hooks/useAuditShortcuts.ts');
  const modalSource = read('components/ShortcutsModal.tsx');
  const workspaceSource = read('components/AuditWorkspace.tsx');

  assert.match(hookSource, /export function useAuditShortcuts\(/);
  assert.match(hookSource, /isEditableShortcutTarget/);
  assert.match(hookSource, /resolveAuditShortcutAction/);
  assert.match(hookSource, /\[role="dialog"\]\[aria-modal="true"\]/);

  assert.match(modalSource, /export function ShortcutsModal\(/);
  assert.match(modalSource, /role="dialog"/);
  assert.match(modalSource, /aria-modal="true"/);
  assert.match(modalSource, /event\.key === 'Escape'/);
  assert.match(modalSource, /event\.key === 'Tab'/);
  assert.match(modalSource, /document\.body\.style\.overflow = 'hidden'/);
  assert.match(modalSource, /animate-palette-enter/);
  assert.match(modalSource, /tabular-nums/);

  assert.match(workspaceSource, /useAuditShortcuts\(/);
  assert.match(workspaceSource, /<ShortcutsModal/);
  assert.match(workspaceSource, /aria-live="polite"/);
  assert.match(workspaceSource, /prefers-reduced-motion: reduce/);
  assert.match(workspaceSource, /data-finding-id=\{finding\.id\}/);
});
