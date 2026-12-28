import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { default: nextConfig } = await import('../next.config.mjs');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function toHeaderMap(headersArray) {
  return Object.fromEntries(headersArray.map((entry) => [entry.key, entry.value]));
}

test('next.config.mjs disables X-Powered-By and emits comprehensive HTTP security headers', async () => {
  assert.equal(nextConfig.reactStrictMode, true);
  assert.equal(nextConfig.poweredByHeader, false);
  assert.equal(typeof nextConfig.headers, 'function');

  const rules = await nextConfig.headers();
  const globalRule = rules.find((rule) => rule.source === '/(.*)');
  const apiRule = rules.find((rule) => rule.source === '/api/(.*)');

  assert.ok(globalRule, 'Global /(.*) security header rule must exist');
  assert.ok(apiRule, 'API /api/(.*) cache/security header rule must exist');

  const globalHeaders = toHeaderMap(globalRule.headers);
  assert.equal(globalHeaders['X-Frame-Options'], 'DENY');
  assert.equal(globalHeaders['X-Content-Type-Options'], 'nosniff');
  assert.equal(globalHeaders['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal(globalHeaders['X-DNS-Prefetch-Control'], 'off');
  assert.equal(globalHeaders['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.equal(globalHeaders['Cross-Origin-Resource-Policy'], 'same-origin');
  assert.match(globalHeaders['Permissions-Policy'], /camera=\(\)/);
  assert.match(globalHeaders['Permissions-Policy'], /microphone=\(\)/);
  assert.match(globalHeaders['Permissions-Policy'], /geolocation=\(\)/);
  assert.match(globalHeaders['Strict-Transport-Security'], /max-age=\d+/);
  assert.match(globalHeaders['Content-Security-Policy'], /default-src 'self'/);
  assert.match(globalHeaders['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.match(globalHeaders['Content-Security-Policy'], /object-src 'none'/);

  const apiHeaders = toHeaderMap(apiRule.headers);
  assert.match(apiHeaders['Cache-Control'], /no-store/);
  assert.equal(apiHeaders['Pragma'], 'no-cache');
  assert.equal(apiHeaders['X-Content-Type-Options'], 'nosniff');
});

test('ErrorBoundary.tsx implements React error boundary lifecycle, accessible alert UI, and design system compliance', () => {
  const src = read('components/ErrorBoundary.tsx');

  assert.match(src, /^'use client';/);
  assert.match(src, /static getDerivedStateFromError/);
  assert.match(src, /componentDidCatch/);
  assert.match(src, /haveResetKeysChanged/);
  assert.match(src, /role="alert"/);
  assert.match(src, /aria-live="assertive"/);
  assert.match(src, /tabular-nums/);
  assert.match(src, /motion-reduce:transition-none/);
  assert.equal(src.match(/#[0-9a-fA-F]{3,8}\b/g), null, 'No hardcoded hex colors in ErrorBoundary.tsx');
});

test('app/error.tsx and app/global-error.tsx reuse ErrorFallbackView and preserve WCAG landmarks', () => {
  const routeError = read('app/error.tsx');
  const globalError = read('app/global-error.tsx');
  const page = read('app/page.tsx');

  assert.match(routeError, /^'use client';/);
  assert.match(routeError, /ErrorFallbackView/);
  assert.match(routeError, /<main[^>]*id="main-content"/);
  assert.match(routeError, /onReset=\{reset\}/);
  assert.equal(routeError.match(/#[0-9a-fA-F]{3,8}\b/g), null);

  assert.match(globalError, /^'use client';/);
  assert.match(globalError, /import '\.\/globals\.css';/);
  assert.match(globalError, /<html\b/);
  assert.match(globalError, /<body\b/);
  assert.match(globalError, /<main[^>]*id="main-content"/);
  assert.match(globalError, /ErrorFallbackView/);
  assert.match(globalError, /onReset=\{reset\}/);
  assert.equal(globalError.match(/#[0-9a-fA-F]{3,8}\b/g), null);

  assert.match(page, /import \{ ErrorBoundary \} from '@\/components\/ErrorBoundary';/);
  assert.match(page, /<ErrorBoundary\b/);
});
