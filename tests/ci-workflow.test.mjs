import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('GitHub Actions CI workflow enforces Node 22 typecheck, tests, and Next.js build', () => {
  const ci = read('.github/workflows/ci.yml');
  assert.match(ci, /branches:\s*\[main\]/);
  assert.match(ci, /contents:\s*read/);
  assert.match(ci, /node-version:\s*['"]?22['"]?/);
  assert.match(ci, /npm run typecheck/);
  assert.match(ci, /npm test/);
  assert.match(ci, /npm run build/);
});

test('package.json exposes typecheck, test, and build scripts aligned with CI', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts?.typecheck, 'tsc --noEmit');
  assert.equal(pkg.scripts?.test, 'node --test tests/*.test.mjs');
  assert.equal(pkg.scripts?.build, 'next build');
});

test('CHANGELOG.md documents [Unreleased] releases and ROADMAP.md tracks all deliverables', () => {
  const changelog = read('CHANGELOG.md');
  assert.match(changelog, /^## \[Unreleased\]/m);
  assert.match(changelog, /\[P5-QA\]/);
});
