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
  AuditStreamHttpError,
  applyAuditStreamEvent,
  buildRateLimitMessage,
  buildStreamTimelineSteps,
  consumeAuditSseStream,
  createInitialAuditStreamState,
  parseSseChunk,
  toInboundAuditSseEvent,
} = await import('../lib/domain/audit-stream.ts');
const { handleAnalyzeStreamPost } = await import('../lib/services/audit-stream-response.ts');
const { createSlidingWindowRateLimiter } = await import('../lib/security/rate-limiter.ts');

const SAMPLE_CONTRACT = `CONTRAT DE PRESTATION DE SERVICES
Article 1 - Paiement
Contact : legal@acme-corp.fr, IBAN FR76 3000 6000 0112 3456 7890 189.
Les factures sont payables à 60 jours fin de mois.
Article 2 - Responsabilité
La responsabilité du Prestataire est illimitée pour tous dommages directs et indirects.`;

test('parseSseChunk handles fragmented frames, CRLF, comments, and multi-line data', () => {
  const part1 = ': connected\r\n\r\nid: 1\r\nevent: pii_redacted\r\ndata: {"type":"pii_redacted",';
  const r1 = parseSseChunk(part1);
  assert.equal(r1.frames.length, 0);
  assert.ok(r1.remainder.includes('pii_redacted'));

  const part2 = `${r1.remainder}"redactedCount":2,"redactPii":true,"zeroRetention":true,"timestamp":"2026-12-28T08:00:00Z"}\r\n\r\n: keepalive\n\n`;
  const r2 = parseSseChunk(part2);
  assert.equal(r2.frames.length, 1);
  assert.equal(r2.frames[0].id, '1');
  assert.equal(r2.frames[0].event, 'pii_redacted');
  assert.equal(r2.remainder, '');

  const inbound = toInboundAuditSseEvent(r2.frames[0]);
  assert.ok(inbound);
  assert.equal(inbound.type, 'pii_redacted');
  if (inbound.type === 'pii_redacted') {
    assert.equal(inbound.redactedCount, 2);
  }
});

test('applyAuditStreamEvent and buildStreamTimelineSteps track live SSE progression', () => {
  let state = {
    ...createInitialAuditStreamState('contrat-acme.pdf'),
    phase: 'connecting',
    isStreaming: true,
  };

  let steps = buildStreamTimelineSteps(state, 'fr');
  assert.equal(steps[0].status, 'active');
  assert.equal(steps[1].status, 'pending');

  state = applyAuditStreamEvent(state, {
    type: 'pii_redacted',
    redactedCount: 2,
    redactPii: true,
    zeroRetention: true,
    timestamp: '2026-12-28T08:00:01Z',
  });
  assert.equal(state.phase, 'pii_redacted');
  assert.equal(state.redactedCount, 2);

  state = applyAuditStreamEvent(state, {
    type: 'segmented',
    contractType: 'freelance',
    paragraphCount: 8,
    pageCount: 2,
    timestamp: '2026-12-28T08:00:02Z',
  });

  const finding = {
    id: 'f-1',
    severity: 'CRITICAL',
    category: 'liability',
    title: 'Responsabilité illimitée',
    articleRef: 'Article 2',
    page: 1,
    paragraph: 4,
    exactQuote: 'responsabilité du Prestataire est illimitée',
    verifiedQuote: true,
    plainImpact: 'Exposition non plafonnée.',
    financialExposure: '100 %',
    suggestedRedline: 'Plafonner aux honoraires.',
  };
  state = applyAuditStreamEvent(state, {
    type: 'finding_detected',
    finding,
    index: 0,
    source: 'deterministic',
    timestamp: '2026-12-28T08:00:03Z',
  });
  // Deduplicate repeated finding id
  state = applyAuditStreamEvent(state, {
    type: 'finding_detected',
    finding,
    index: 0,
    source: 'deterministic',
    timestamp: '2026-12-28T08:00:03Z',
  });
  assert.equal(state.streamedFindings.length, 1);

  state = applyAuditStreamEvent(state, {
    type: 'citations_verified',
    totalFindings: 1,
    verifiedCount: 1,
    missingClauseCount: 0,
    mode: 'deterministic',
    riskScore: 74,
    timestamp: '2026-12-28T08:00:04Z',
  });

  steps = buildStreamTimelineSteps(state, 'en');
  assert.equal(steps[0].status, 'done');
  assert.equal(steps[1].status, 'done');
  assert.equal(steps[2].status, 'done');
  assert.equal(steps[3].status, 'active');
  assert.match(steps[3].detail ?? '', /Score 74\/100/);

  state = applyAuditStreamEvent(state, {
    type: 'report_ready',
    report: {
      id: 'rep-stream-1',
      fileName: 'contrat-acme.pdf',
      contractType: 'freelance',
      userRole: 'freelancer',
      riskScore: 74,
      summaryPoints: [],
      financialHeadline: '',
      paragraphs: [],
      findings: [finding],
      zeroRetention: true,
      piiRedactedCount: 2,
      analyzedAt: '2026-12-28T08:00:05Z',
      mode: 'deterministic',
    },
    timestamp: '2026-12-28T08:00:05Z',
  });

  assert.equal(state.isStreaming, false);
  assert.equal(state.phase, 'report_ready');
  assert.ok(state.report);
  assert.equal(buildStreamTimelineSteps(state, 'fr').every((s) => s.status === 'done'), true);
});

test('consumeAuditSseStream consumes live SSE output from handleAnalyzeStreamPost end-to-end', async () => {
  const limiter = createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 10 });
  const request = new Request('http://localhost/api/analyze/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': '203.0.113.55',
    },
    body: JSON.stringify({
      text: SAMPLE_CONTRACT,
      fileName: 'contrat-sse.pdf',
      role: 'freelancer',
      zeroRetention: true,
      redactPii: true,
      lang: 'fr',
    }),
  });

  const response = await handleAnalyzeStreamPost(request, {
    rateLimiter: limiter,
    heartbeatMs: 0,
    orchestratorOptions: {
      groqClient: async () => ({ status: 'skipped', reason: 'missing_api_key' }),
    },
  });

  const observedTypes = [];
  const report = await consumeAuditSseStream(response, {
    lang: 'fr',
    onEvent: (evt) => observedTypes.push(evt.type),
  });

  assert.equal(report.fileName, 'contrat-sse.pdf');
  assert.equal(observedTypes[0], 'pii_redacted');
  assert.equal(observedTypes[1], 'segmented');
  assert.ok(observedTypes.includes('finding_detected'));
  assert.ok(observedTypes.includes('citations_verified'));
  assert.equal(observedTypes[observedTypes.length - 1], 'report_ready');
});

test('consumeAuditSseStream handles 429 Retry-After, error SSE frames, and AbortSignal cancellation', async () => {
  const rateLimitedResponse = new Response(
    JSON.stringify({ error: 'Too many requests.', retryAfterSeconds: 42 }),
    { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '42' } }
  );

  await assert.rejects(
    () => consumeAuditSseStream(rateLimitedResponse, { lang: 'fr' }),
    (err) => {
      assert.ok(err instanceof AuditStreamHttpError);
      assert.equal(err.status, 429);
      assert.equal(err.retryAfterSeconds, 42);
      assert.equal(err.message, buildRateLimitMessage('fr', 42));
      return true;
    }
  );

  const encoder = new TextEncoder();
  const errorStream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode('event: error\ndata: {"type":"error","error":"Quota exceeded."}\n\n')
      );
      controller.close();
    },
  });
  await assert.rejects(
    () =>
      consumeAuditSseStream(new Response(errorStream, { status: 200 }), {
        lang: 'en',
      }),
    /Quota exceeded\./
  );

  const controller = new AbortController();
  controller.abort();
  const idleStream = new ReadableStream({ start() {} });
  await assert.rejects(
    () =>
      consumeAuditSseStream(new Response(idleStream, { status: 200 }), {
        lang: 'en',
        signal: controller.signal,
      }),
    (err) => err instanceof Error && err.name === 'AbortError'
  );
});

test('client wiring removes fake interval timer and connects useStreamingAudit + AuditWorkspaceSkeleton', () => {
  const pageSrc = fs.readFileSync(path.join(REPO_ROOT, 'app/page.tsx'), 'utf8');
  const hookSrc = fs.readFileSync(path.join(REPO_ROOT, 'hooks/useStreamingAudit.ts'), 'utf8');
  const skeletonSrc = fs.readFileSync(
    path.join(REPO_ROOT, 'components/AuditWorkspaceSkeleton.tsx'),
    'utf8'
  );

  assert.equal(pageSrc.includes('window.setInterval'), false, 'Fake loading timer must be removed');
  assert.match(pageSrc, /useStreamingAudit/);
  assert.match(pageSrc, /AuditWorkspaceSkeleton/);
  assert.match(hookSrc, /\/api\/analyze\/stream/);
  assert.match(hookSrc, /new AbortController\(\)/);
  assert.match(skeletonSrc, /aria-live="polite"/);
  assert.match(skeletonSrc, /tabular-nums/);
});
