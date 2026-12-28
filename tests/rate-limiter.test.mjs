import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const targetBase = path.join(REPO_ROOT, specifier.slice(2));
      const tsPath = `${targetBase}.ts`;
      if (fs.existsSync(tsPath)) {
        return nextResolve(pathToFileURL(tsPath).href, context);
      }
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const tsUrl = new URL(`${specifier}.ts`, context.parentURL);
      if (fs.existsSync(fileURLToPath(tsUrl))) {
        return nextResolve(tsUrl.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  ANALYZE_RATE_LIMIT_CONFIG,
  NEGOTIATE_RATE_LIMIT_CONFIG,
  SlidingWindowRateLimiter,
  analyzeRateLimiter,
  buildRateLimitHeaders,
  buildRateLimitKey,
  createSlidingWindowRateLimiter,
  extractClientIdentifier,
  negotiateRateLimiter,
  resetAllRateLimiters,
  sanitizeClientKey,
} = await import('../lib/security/rate-limiter.ts');

const {
  BASE_API_SECURITY_HEADERS,
  MAX_JSON_NESTING_DEPTH,
  guardJsonPostRequest,
  handleAnalyzePost,
  handleNegotiatePost,
  isJsonContentType,
  readBoundedJsonBody,
  sanitizeApiError,
} = await import('../lib/security/api-guard.ts');

const {
  validateAnalyzeRequest,
  validateNegotiateRequest,
} = await import('../lib/validation/schemas.ts');

const { POST: analyzePost } = await import('../app/api/analyze/route.ts');
const { POST: negotiatePost } = await import('../app/api/negotiate/route.ts');

const SAMPLE_CONTRACT = `CONTRAT DE PRESTATION DE SERVICES
Article 1 - Responsabilité
La responsabilité du Prestataire est illimitée pour tous dommages directs et indirects.
Article 2 - Paiement
Les factures sont payables à 60 jours fin de mois.`;

function makeJsonRequest(url, body, headers = {}) {
  const serialized = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: serialized,
  });
}

test('SlidingWindowRateLimiter enforces exact sliding window, Retry-After, and non-polluting rejections', () => {
  let clock = 1_700_000_000_000;
  const limiter = createSlidingWindowRateLimiter({
    windowMs: 10_000,
    maxRequests: 3,
    now: () => clock,
  });

  const d1 = limiter.consume('analyze:198.51.100.7');
  assert.equal(d1.allowed, true);
  assert.equal(d1.remaining, 2);
  assert.equal(d1.retryAfterSeconds, 0);

  clock += 2_000; // +2s
  const d2 = limiter.consume('analyze:198.51.100.7');
  assert.equal(d2.allowed, true);
  assert.equal(d2.remaining, 1);

  clock += 2_000; // +4s
  const d3 = limiter.consume('analyze:198.51.100.7');
  assert.equal(d3.allowed, true);
  assert.equal(d3.remaining, 0);

  // Blocked at +4.5s; oldest slot (+0s) expires at +10s => 5.5s => Retry-After: 6
  clock += 500;
  const blocked = limiter.consume('analyze:198.51.100.7');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfterMs, 5_500);
  assert.equal(blocked.retryAfterSeconds, 6);

  const blockedHeaders = buildRateLimitHeaders(blocked);
  assert.equal(blockedHeaders['X-RateLimit-Limit'], '3');
  assert.equal(blockedHeaders['X-RateLimit-Remaining'], '0');
  assert.equal(blockedHeaders['Retry-After'], '6');

  // Peek does not mutate state; separate client stays isolated
  assert.equal(limiter.peek('analyze:198.51.100.7').allowed, false);
  assert.equal(limiter.consume('analyze:198.51.100.8').remaining, 2);

  // Advance past +10s: oldest slot (+0s) slides out, opening 1 slot
  clock += 5_501; // +10.001s
  const peeked = limiter.peek('analyze:198.51.100.7');
  assert.equal(peeked.allowed, true);
  assert.equal(peeked.remaining, 1);

  const recovered = limiter.consume('analyze:198.51.100.7');
  assert.equal(recovered.allowed, true);
  assert.equal(recovered.remaining, 0);
  assert.equal(buildRateLimitHeaders(recovered)['Retry-After'], undefined);
});

test('SlidingWindowRateLimiter bounds memory via maxKeys LRU eviction and pruneExpired', () => {
  let clock = 100_000;
  const limiter = new SlidingWindowRateLimiter({
    windowMs: 5_000,
    maxRequests: 2,
    maxKeys: 3,
    now: () => clock,
  });

  limiter.consume('client-a');
  clock += 100;
  limiter.consume('client-b');
  clock += 100;
  limiter.consume('client-c');
  assert.equal(limiter.size(), 3);

  // Touch client-a so client-b becomes LRU
  limiter.consume('client-a');
  limiter.consume('client-d');
  assert.equal(limiter.size(), 3);
  assert.equal(limiter.peek('client-b').remaining, 2);

  clock += 6_000;
  const removed = limiter.pruneExpired();
  assert.equal(removed, 3);
  assert.equal(limiter.size(), 0);
});

test('extractClientIdentifier, unwrapIpToken, and buildRateLimitKey sanitize proxy headers safely', () => {
  const cfReq = new Request('https://clauseguard.example/api/analyze', {
    headers: {
      'cf-connecting-ip': '203.0.113.9',
      'x-forwarded-for': '198.51.100.1, 10.0.0.1',
    },
  });
  assert.equal(extractClientIdentifier(cfReq), '203.0.113.9');
  assert.equal(buildRateLimitKey('analyze', cfReq), 'analyze:203.0.113.9');

  const bracketedIpv6 = new Request('https://clauseguard.example/api/analyze', {
    headers: { 'x-forwarded-for': '[2001:db8::1]:443, 10.0.0.1' },
  });
  assert.equal(extractClientIdentifier(bracketedIpv6), '2001:db8::1');

  const injected = {
    headers: new Headers({ 'x-real-ip': '192.0.2.5:51423; X-Evil=1' }),
  };
  assert.equal(extractClientIdentifier(injected), '192.0.2.5');
  assert.equal(sanitizeClientKey('192.0.2.5\r\nX-Evil: 1'), '192.0.2.5X-Evil:1');
  assert.equal(sanitizeClientKey('   '), 'anonymous');
  assert.equal(extractClientIdentifier(new Request('https://clauseguard.example/api/analyze')), 'anonymous');
});

test('readBoundedJsonBody & guardJsonPostRequest enforce 415, 413, 400 JSON safety, and 429 Retry-After', async () => {
  assert.equal(isJsonContentType('application/json; charset=utf-8'), true);
  assert.equal(isJsonContentType('application/problem+json'), true);
  assert.equal(isJsonContentType('text/plain'), false);

  const limiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 10,
    now: () => 1_700_000_000_000,
  });

  const wrongType = await guardJsonPostRequest({
    request: new Request('https://clauseguard.example/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'text=hello',
    }),
    scope: 'analyze',
    limiter,
    validate: validateAnalyzeRequest,
  });
  assert.equal(wrongType.ok, false);
  if (!wrongType.ok) assert.equal(wrongType.status, 415);

  const declaredHuge = await readBoundedJsonBody(
    new Request('https://clauseguard.example/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': '50000' },
      body: JSON.stringify({ text: 'short' }),
    }),
    1024
  );
  assert.equal(declaredHuge.ok, false);
  if (!declaredHuge.ok) assert.equal(declaredHuge.status, 413);

  const streamOversized = await readBoundedJsonBody(
    makeJsonRequest('https://clauseguard.example/api/analyze', { text: 'a'.repeat(512) }),
    128
  );
  assert.equal(streamOversized.ok, false);
  if (!streamOversized.ok) assert.equal(streamOversized.status, 413);

  const emptyReq = await readBoundedJsonBody(
    makeJsonRequest('https://clauseguard.example/api/analyze', '   '),
    1024
  );
  assert.equal(emptyReq.ok, false);
  if (!emptyReq.ok) assert.equal(emptyReq.status, 400);

  const malformed = await readBoundedJsonBody(
    makeJsonRequest('https://clauseguard.example/api/analyze', '{bad-json'),
    1024
  );
  assert.equal(malformed.ok, false);
  if (!malformed.ok) assert.equal(malformed.status, 400);

  const protoPollution = await readBoundedJsonBody(
    makeJsonRequest(
      'https://clauseguard.example/api/analyze',
      '{"__proto__":{"isAdmin":true},"text":"Contrat valide de prestation."}'
    ),
    1024
  );
  assert.equal(protoPollution.ok, false);
  if (!protoPollution.ok) assert.equal(protoPollution.status, 400);

  let deep = { text: 'leaf' };
  for (let i = 0; i <= MAX_JSON_NESTING_DEPTH + 1; i += 1) {
    deep = { child: deep };
  }
  const deepRes = await readBoundedJsonBody(
    makeJsonRequest('https://clauseguard.example/api/analyze', deep),
    64_000
  );
  assert.equal(deepRes.ok, false);
  if (!deepRes.ok) assert.equal(deepRes.status, 400);
});

test('validateAnalyzeRequest & validateNegotiateRequest reject unknown keys, null bytes, invalid scores, and malformed findings', () => {
  const unexpectedAnalyze = validateAnalyzeRequest({
    text: SAMPLE_CONTRACT,
    adminOverride: true,
  });
  assert.equal(unexpectedAnalyze.ok, false);
  if (!unexpectedAnalyze.ok) assert.equal(unexpectedAnalyze.status, 400);

  const nullByteAnalyze = validateAnalyzeRequest({
    text: `${SAMPLE_CONTRACT}\0`,
  });
  assert.equal(nullByteAnalyze.ok, false);

  const sanitized = validateAnalyzeRequest({
    text: SAMPLE_CONTRACT,
    fileName: '../../secret\u0007/contract.pdf',
  });
  assert.equal(sanitized.ok, true);
  if (sanitized.ok) {
    assert.equal(sanitized.data.fileName, '.._.._secret_contract.pdf');
  }

  const badScore = validateNegotiateRequest({
    report: {
      id: 'rep-1',
      fileName: 'contract.pdf',
      contractType: 'freelance',
      userRole: 'freelancer',
      riskScore: 150,
      findings: [
        {
          id: 'f-1',
          severity: 'CRITICAL',
          title: 'Unlimited liability',
        },
      ],
    },
  });
  assert.equal(badScore.ok, false);

  const badFindingField = validateNegotiateRequest({
    report: {
      id: 'rep-1',
      fileName: 'contract.pdf',
      contractType: 'freelance',
      userRole: 'freelancer',
      findings: [
        {
          id: 'f-1',
          severity: 'CRITICAL',
          title: 'Unlimited liability',
          suggestedRedline: { nested: 'invalid' },
        },
      ],
    },
  });
  assert.equal(badFindingField.ok, false);
});

test('handleAnalyzePost, handleNegotiatePost, and sanitizeApiError enforce 429, headers, zero-retention, and redaction', async () => {
  const secretErr = sanitizeApiError(new Error('Groq failed: gsk_secret_token_12345'), 'Fallback error');
  assert.equal(secretErr.status, 500);
  assert.equal(secretErr.message, 'Fallback error');

  const abortErr = new Error('The operation was aborted');
  abortErr.name = 'AbortError';
  assert.equal(sanitizeApiError(abortErr, 'Fallback').status, 504);

  const limiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 2,
    now: () => 2_000_000,
  });

  const makeReq = (body, ip = '192.0.2.77') =>
    makeJsonRequest('https://clauseguard.example/api/analyze', body, {
      'x-forwarded-for': ip,
    });

  const r1 = await handleAnalyzePost(
    makeReq({ text: SAMPLE_CONTRACT, fileName: 'boom.pdf', role: 'freelancer', lang: 'fr' }),
    {
      rateLimiter: limiter,
      analyze: async () => {
        throw new Error('Upstream failed with Bearer secret_token_xyz');
      },
    }
  );
  assert.equal(r1.status, 500);
  const r1Body = await r1.json();
  assert.equal(r1Body.error, 'Unable to analyze contract.');

  const r2 = await handleAnalyzePost(
    makeReq({ text: SAMPLE_CONTRACT, role: 'freelancer', zeroRetention: false, lang: 'fr' }),
    {
      rateLimiter: limiter,
      analyze: async (input) => ({
        id: 'rep-1',
        fileName: input.fileName,
        contractType: 'freelance',
        userRole: input.role,
        riskScore: 40,
        summaryPoints: ['Summary'],
        financialHeadline: '0 €',
        paragraphs: [],
        findings: [],
        zeroRetention: input.zeroRetention,
        piiRedactedCount: 0,
        analyzedAt: '2026-12-28T08:00:00.000Z',
        mode: 'deterministic',
      }),
    }
  );
  assert.equal(r2.status, 200);
  assert.equal(r2.headers.get('X-Zero-Retention'), 'standard');

  const r3 = await handleAnalyzePost(
    makeReq({ text: SAMPLE_CONTRACT, role: 'freelancer', lang: 'fr' }),
    { rateLimiter: limiter }
  );
  assert.equal(r3.status, 429);
  assert.equal(r3.headers.get('Retry-After'), '60');
  assert.equal(r3.headers.get('X-RateLimit-Remaining'), '0');
  assert.equal(r3.headers.get('X-Content-Type-Options'), BASE_API_SECURITY_HEADERS['X-Content-Type-Options']);
  assert.equal(r3.headers.get('X-Frame-Options'), BASE_API_SECURITY_HEADERS['X-Frame-Options']);
  const r3Body = await r3.json();
  assert.equal(r3Body.code, 'RATE_LIMIT_EXCEEDED');
  assert.equal(r3Body.retryAfterSeconds, 60);

  const negLimiter = createSlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 1,
    now: () => 2_000_000,
  });
  const negRes = await handleNegotiatePost(
    makeJsonRequest(
      'https://clauseguard.example/api/negotiate',
      {
        report: {
          id: 'rep-1',
          fileName: 'contrat-prestation.pdf',
          contractType: 'freelance',
          userRole: 'freelancer',
          findings: [
            {
              id: 'f-1',
              severity: 'CRITICAL',
              title: 'Responsabilité illimitée',
              articleRef: 'Art. 1',
              page: 1,
              paragraph: 1,
              plainImpact: 'Risque total',
              suggestedRedline: 'Plafonner la responsabilité.',
            },
          ],
        },
        tone: 'firm',
        lang: 'fr',
      },
      { 'x-forwarded-for': '192.0.2.78' }
    ),
    { rateLimiter: negLimiter }
  );
  assert.equal(negRes.status, 200);
  const negEmail = await negRes.json();
  assert.match(negEmail.subject, /contrat-prestation/);
});

test('POST /api/analyze and POST /api/negotiate enforce validation, security headers, and rate limits end-to-end', async () => {
  const testIp = '198.51.100.200';
  resetAllRateLimiters();

  try {
    const analyzeRes = await analyzePost(
      makeJsonRequest(
        'https://clauseguard.example/api/analyze',
        {
          text: SAMPLE_CONTRACT,
          fileName: 'contrat-test.pdf',
          role: 'freelancer',
          zeroRetention: true,
          redactPii: true,
          lang: 'fr',
        },
        { 'x-forwarded-for': testIp }
      )
    );

    assert.equal(analyzeRes.status, 200);
    assert.equal(analyzeRes.headers.get('X-Zero-Retention'), 'enforced');
    assert.equal(analyzeRes.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(analyzeRes.headers.get('X-Frame-Options'), 'DENY');
    assert.equal(
      analyzeRes.headers.get('X-RateLimit-Remaining'),
      String(ANALYZE_RATE_LIMIT_CONFIG.maxRequests - 1)
    );

    const report = await analyzeRes.json();
    assert.equal(report.fileName, 'contrat-test.pdf');
    assert.ok(Array.isArray(report.findings) && report.findings.length >= 1);

    const negotiateRes = await negotiatePost(
      makeJsonRequest(
        'https://clauseguard.example/api/negotiate',
        {
          report,
          selectedFindingIds: [report.findings[0].id],
          tone: 'firm',
          lang: 'fr',
        },
        { 'x-forwarded-for': testIp }
      )
    );

    assert.equal(negotiateRes.status, 200);
    assert.equal(
      negotiateRes.headers.get('X-RateLimit-Remaining'),
      String(NEGOTIATE_RATE_LIMIT_CONFIG.maxRequests - 1)
    );
    const email = await negotiateRes.json();
    assert.equal(email.tone, 'firm');
    assert.match(email.subject, /contrat-test/);

    const badNegotiate = await negotiatePost(
      makeJsonRequest(
        'https://clauseguard.example/api/negotiate',
        { report, tone: 'hostile' },
        { 'x-forwarded-for': testIp }
      )
    );
    assert.equal(badNegotiate.status, 400);
    assert.equal(badNegotiate.headers.get('X-Frame-Options'), 'DENY');
  } finally {
    analyzeRateLimiter.reset(`analyze:${testIp}`);
    negotiateRateLimiter.reset(`negotiate:${testIp}`);
    resetAllRateLimiters();
  }
});
