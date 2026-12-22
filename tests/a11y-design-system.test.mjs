import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function getComponentFiles() {
  const componentsDir = path.join(ROOT, 'components');
  return fs
    .readdirSync(componentsDir)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => path.join('components', f));
}

function parseThemeTokens(css) {
  const tokens = {};
  const re = /(--color-[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g;
  let match;
  while ((match = re.exec(css)) !== null) {
    tokens[match[1]] = match[2].toUpperCase();
  }
  return tokens;
}

function hexToLinearChannel(hexByte) {
  const srgb = parseInt(hexByte, 16) / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex) {
  const clean = hex.replace('#', '');
  const r = hexToLinearChannel(clean.slice(0, 2));
  const g = hexToLinearChannel(clean.slice(2, 4));
  const b = hexToLinearChannel(clean.slice(4, 6));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('WCAG 2.1 AA: all semantic foreground/background token pairs meet >= 4.5:1 contrast', () => {
  const css = read('app/globals.css');
  const tokens = parseThemeTokens(css);

  assert.equal(tokens['--color-caution'], '#B45309', 'Caution amber must be #B45309 (WCAG AA compliant)');
  assert.ok(!css.includes('#D97706'), 'Legacy non-compliant amber #D97706 must not exist in globals.css');

  const pairs = [
    ['--color-obsidian', '--color-alabaster'],
    ['--color-obsidian', '--color-surface'],
    ['--color-obsidian', '--color-stonebg'],
    ['--color-ink-body', '--color-surface'],
    ['--color-ink-secondary', '--color-alabaster'],
    ['--color-ink-secondary', '--color-stonebg'],
    ['--color-ink-muted', '--color-surface'],
    ['--color-ink-muted', '--color-alabaster'],
    ['--color-ink-muted', '--color-stonebg'],
    ['--color-critical', '--color-surface'],
    ['--color-critical', '--color-critical-soft'],
    ['--color-critical-ink', '--color-critical-soft'],
    ['--color-caution', '--color-surface'],
    ['--color-caution', '--color-caution-soft'],
    ['--color-caution-ink', '--color-caution-soft'],
    ['--color-safe', '--color-surface'],
    ['--color-safe', '--color-safe-soft'],
    ['--color-safe-ink', '--color-safe-soft'],
    ['--color-safe-muted', '--color-safe-soft'],
    ['--color-safe-on-dark', '--color-obsidian'],
    ['--color-surface', '--color-obsidian'],
    ['--color-surface', '--color-critical'],
  ];

  for (const [fg, bg] of pairs) {
    assert.ok(tokens[fg], `Missing token ${fg}`);
    assert.ok(tokens[bg], `Missing token ${bg}`);
    const ratio = contrastRatio(tokens[fg], tokens[bg]);
    assert.ok(
      ratio >= 4.5,
      `Contrast ${fg} (${tokens[fg]}) on ${bg} (${tokens[bg]}) is ${ratio.toFixed(2)}:1, expected >= 4.5:1`
    );
  }
});

test('Design System: zero hardcoded hex colors in app/page.tsx and components/*.tsx', () => {
  const files = ['app/page.tsx', ...getComponentFiles()];
  const hexRegex = /#[0-9a-fA-F]{3,8}\b/g;

  for (const file of files) {
    const content = read(file);
    const matches = content.match(hexRegex) ?? [];
    assert.deepEqual(
      matches,
      [],
      `Found hardcoded hex color(s) in ${file}: ${matches.join(', ')}`
    );
  }
});

test('Typography & Contrast: no sub-12px text-[10px] or low-opacity (<60%) ink utilities', () => {
  const files = ['app/page.tsx', ...getComponentFiles()];
  const forbiddenSub12 = /\btext-\[(?:[1-9]|10)px\]/g;
  const forbiddenLowOpacity = /\btext-obsidian\/(?:[1-5]?\d)\b/g;

  for (const file of files) {
    const content = read(file);
    const sub12Matches = content.match(forbiddenSub12) ?? [];
    assert.deepEqual(
      sub12Matches,
      [],
      `Found sub-12px font size in ${file}: ${sub12Matches.join(', ')}`
    );

    const lowOpacityMatches = content.match(forbiddenLowOpacity) ?? [];
    assert.deepEqual(
      lowOpacityMatches,
      [],
      `Found low-opacity (<60%) text color in ${file}: ${lowOpacityMatches.join(', ')}`
    );
  }
});

test('A11y Infrastructure: skip-link, main landmark, :focus-visible, prefers-reduced-motion, and print A4', () => {
  const layout = read('app/layout.tsx');
  const page = read('app/page.tsx');
  const css = read('app/globals.css');

  assert.match(layout, /href="#main-content"/, 'RootLayout must include a skip-link to #main-content');
  assert.match(layout, /className="[^"]*\bskip-link\b[^"]*"/, 'Skip-link must use .skip-link class');
  assert.match(page, /<main[^>]*id="main-content"/, 'Main page must define <main id="main-content">');

  // Ensure no nested <main> landmarks inside components
  for (const file of getComponentFiles()) {
    const content = read(file);
    assert.ok(!/<main[\s>]/.test(content), `Nested <main> landmark found in ${file}`);
  }

  assert.match(css, /:focus-visible/, 'globals.css must define systematic :focus-visible styles');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/, 'globals.css must respect prefers-reduced-motion');
  assert.match(css, /@page\s*\{\s*size:\s*A4;/, 'globals.css must define A4 @page print rules');
});
