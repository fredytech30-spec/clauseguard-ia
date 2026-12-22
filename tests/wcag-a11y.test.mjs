import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
  };
}

function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function parseThemeTokens(css) {
  const tokens = {};
  for (const match of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    tokens[match[1]] = match[2].toUpperCase();
  }
  return tokens;
}

const globalsCss = fs.readFileSync(path.join(ROOT, 'app/globals.css'), 'utf8');
const layoutTsx = fs.readFileSync(path.join(ROOT, 'app/layout.tsx'), 'utf8');
const pageTsx = fs.readFileSync(path.join(ROOT, 'app/page.tsx'), 'utf8');
const componentFiles = fs
  .readdirSync(path.join(ROOT, 'components'))
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => path.join('components', f));
const uiFiles = ['app/page.tsx', ...componentFiles];

test('WCAG 2.1 AA contrast ratios (>= 4.5:1) for all semantic text tokens on light surfaces', () => {
  const tokens = parseThemeTokens(globalsCss);

  assert.ok(tokens.alabaster, 'alabaster token must be defined');
  assert.ok(tokens.surface, 'surface token must be defined');
  assert.ok(tokens.stonebg, 'stonebg token must be defined');

  // Ensure legacy low-contrast amber #D97706 is eliminated
  assert.notEqual(tokens.caution, '#D97706', 'caution must not use low-contrast #D97706');

  const pairs = [
    ['obsidian', 'alabaster'],
    ['obsidian', 'stonebg'],
    ['ink-secondary', 'alabaster'],
    ['ink-secondary', 'stonebg'],
    ['ink-muted', 'alabaster'],
    ['ink-muted', 'stonebg'],
    ['ink-subtle', 'alabaster'],
    ['critical', 'alabaster'],
    ['critical', 'critical-surface'],
    ['critical-strong', 'critical-surface'],
    ['caution', 'alabaster'],
    ['caution', 'caution-surface'],
    ['caution-strong', 'caution-surface'],
    ['safe', 'alabaster'],
    ['safe', 'safe-surface'],
    ['safe-strong', 'safe-surface'],
    ['info', 'surface'],
  ];

  for (const [fg, bg] of pairs) {
    assert.ok(tokens[fg], `Missing foreground token --color-${fg}`);
    assert.ok(tokens[bg], `Missing background token --color-${bg}`);
    const ratio = contrastRatio(tokens[fg], tokens[bg]);
    assert.ok(
      ratio >= 4.5,
      `Contrast ratio for ${fg} (${tokens[fg]}) on ${bg} (${tokens[bg]}) is ${ratio.toFixed(2)}:1 (< 4.5:1 WCAG AA)`
    );
  }
});

test('globals.css enforces :focus-visible, .skip-link, prefers-reduced-motion, and A4 print rules', () => {
  assert.match(globalsCss, /:focus-visible\s*\{/, 'Missing global :focus-visible rule');
  assert.match(globalsCss, /\.skip-link\s*\{/, 'Missing .skip-link rule');
  assert.match(
    globalsCss,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)/,
    'Missing prefers-reduced-motion media query'
  );
  assert.match(globalsCss, /@page\s*\{[^}]*size:\s*A4/, 'Missing A4 @page print rule');
});

test('layout.tsx provides skip-link targeting #main-content and page.tsx exposes main landmark', () => {
  assert.match(
    layoutTsx,
    /href="#main-content"[^>]*className="[^"]*skip-link/,
    'app/layout.tsx must render skip-link targeting #main-content'
  );
  assert.match(
    pageTsx,
    /<main[^>]*id="main-content"/,
    'app/page.tsx must expose <main id="main-content">'
  );
});

test('UI components contain zero hardcoded hex colors, zero <60% text opacity, and zero <11px text', () => {
  for (const rel of uiFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');

    const hexMatches = [...content.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0]);
    assert.deepEqual(
      hexMatches,
      [],
      `${rel} must not contain hardcoded hex colors (found: ${hexMatches.join(', ')})`
    );

    const lowOpacityMatches = [
      ...content.matchAll(/\btext-[a-z-]+\/(?:5|10|15|20|25|30|35|40|45|50|55)\b/g),
    ].map((m) => m[0]);
    assert.deepEqual(
      lowOpacityMatches,
      [],
      `${rel} must not use text opacity < 60% (found: ${lowOpacityMatches.join(', ')})`
    );

    const tinyTextMatches = [...content.matchAll(/\btext-\[(?:[0-9]|10)px\]/g)].map((m) => m[0]);
    assert.deepEqual(
      tinyTextMatches,
      [],
      `${rel} must not use font sizes < 11px (found: ${tinyTextMatches.join(', ')})`
    );
  }
});
