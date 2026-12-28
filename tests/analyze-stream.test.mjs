import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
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
  formatSseComment,
  formatSseFrame,
  handleAnalyzeStreamPost,
} = await import('../lib/services/audit-stream-response.ts');
const { createSlidingWindowRateLimiter } = await import('../lib/security/rate-limiter.ts');
const { POST: analyzeStreamPost } = await import('../app/api/analyze/stream/route.ts');

const SAMPLE_CONTRACT = `CONTRAT DE PRESTATION DE SERVICES

Article 1 - Parties et paiement
Contact : legal@acme-corp.fr, IBAN FR76 3000 6000 0112 3456 7890 189.
Les factures sont payables à 60 jours fin de mois.

Article 2 - Propriété intellectuelle
Cession totale des droits dès création, indépendamment du paiement.

Article 3 - Responsabilité
La responsabilité du Prestataire est illimitée pour tous dommages directs et indirects.
`;

function parseSsePayload(rawText) {
  const frames = [];
  const blocks = rawText.split(/\r?\n\r?\n/);

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    const lines = trimmed.split(/\r?\n/);
    if (lines.every((line) => line.startsWith(':'))) {
      continue;
    }

    let id;
    let event = 'message';
    const dataLines = [];

    for (const line of lines) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('id:')) {
        id = line.slice(3).trim();
      } else if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length > 0) {
      frames.push({
        id,
        event,
        data: JSON.parse(dataLines.join('\n')),
      });
    }
  }

  return frames;
}

function makeJsonRequest(body, headers = {}, signal) {
  return new Request('http://localhost/api/analyze/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    signal,
  });
}

test('formatSseFrame and formatSseComment emit compliant SSE syntax without header injection', () => {
  const frame = formatSseFrame('finding_detected\r\ninjected', { ok: true }, 3);
  assert.equal(frame, 'id: 3\nevent: finding_detectedinjected\ndata: {"ok":true}\n\n');

  const comment = formatSseComment('keep\r\nalive');
  assert.equal(comment, ': keep alive\n\n');
});

test('handleAnalyzeStreamPost streams ordered SSE lifecycle events and security headers', async () => {
  const limiter = createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 5 });

  const response = await handleAnalyzeStreamPost(
    makeJsonRequest(
      {
        text: SAMPLE_CONTRACT,
        fileName: 'contrat-acme.pdf',
        role: 'freelancer',
        zeroRetention: true,
        redactPii: true,
        lang: 'fr',
      },
      { 'x-forwarded-for': '198.51.100.24' }
    ),
    {
      rateLimiter: limiter,
      heartbeatMs: 0,
      orchestratorOptions: {
        groqClient: async () => ({ status: 'skipped', reason: 'missing_api_key' }),
        idGenerator: () => 'stream-audit-1',
        now: () => new Date('2026-12-28T08:30:00.000Z'),
      },
    }
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  assert.equal(response.headers.get('x-zero-retention'), 'enforced');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-accel-buffering'), 'no');
  assert.equal(response.headers.get('x-ratelimit-remaining'), '4');

  const rawStream = await response.text();
  assert.ok(rawStream.startsWith(': connected\n\n'));

  const frames = parseSsePayload(rawStream);
  assert.ok(frames.length >= 5);

  const eventTypes = frames.map((f) => f.event);
  assert.equal(eventTypes[0], 'pii_redacted');
  assert.equal(eventTypes[1], 'segmented');
  assert.ok(eventTypes.includes('finding_detected'));
  assert.ok(eventTypes.includes('citations_verified'));
  assert.equal(eventTypes[eventTypes.length - 1], 'report_ready');

  for (let i = 0; i < frames.length; i += 1) {
    assert.equal(frames[i].id, String(i + 1));
    assert.equal(frames[i].data.type, frames[i].event);
  }

  assert.equal(frames[0].data.redactedCount, 2);
  assert.equal(frames[1].data.contractType, 'freelance');

  const reportFrame = frames[frames.length - 1];
  assert.equal(reportFrame.data.report.id, 'stream-audit-1');
  assert.equal(reportFrame.data.report.mode, 'deterministic');
  assert.ok(reportFrame.data.report.findings.length >= 3);
});

test('handleAnalyzeStreamPost enforces 415, 400, and 429 + Retry-After before opening SSE stream', async () => {
  const limiter = createSlidingWindowRateLimiter({ windowMs: 30_000, maxRequests: 1 });

  const nonJsonRes = await handleAnalyzeStreamPost(
    new Request('http://localhost/api/analyze/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'x-real-ip': '203.0.113.9' },
      body: SAMPLE_CONTRACT,
    }),
    { rateLimiter: limiter, heartbeatMs: 0 }
  );
  assert.equal(nonJsonRes.status, 415);
  assert.match(nonJsonRes.headers.get('content-type') ?? '', /application\/json/);

  const limitedRes = await handleAnalyzeStreamPost(
    makeJsonRequest(
      { text: SAMPLE_CONTRACT, role: 'freelancer' },
      { 'x-real-ip': '203.0.113.9' }
    ),
    { rateLimiter: limiter, heartbeatMs: 0 }
  );
  assert.equal(limitedRes.status, 429);
  const retryAfter = Number.parseInt(limitedRes.headers.get('retry-after') ?? '0', 10);
  assert.ok(retryAfter >= 1);
  const limitedJson = await limitedRes.json();
  assert.equal(limitedJson.code, 'RATE_LIMIT_EXCEEDED');

  const badBodyLimiter = createSlidingWindowRateLimiter({ windowMs: 30_000, maxRequests: 5 });
  const badRes = await handleAnalyzeStreamPost(
    makeJsonRequest({ text: 'short' }, { 'x-real-ip': '203.0.113.10' }),
    { rateLimiter: badBodyLimiter, heartbeatMs: 0 }
  );
  assert.equal(badRes.status, 400);
});

test('handleAnalyzeStreamPost sanitizes mid-stream runtime failures into an error SSE frame', async () => {
  const limiter = createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 5 });

  const response = await handleAnalyzeStreamPost(
    makeJsonRequest({
      text: SAMPLE_CONTRACT,
      role: 'freelancer',
      zeroRetention: false,
    }),
    {
      rateLimiter: limiter,
      heartbeatMs: 0,
      streamAudit: async function* () {
        yield {
          type: 'pii_redacted',
          redactedCount: 0,
          redactPii: true,
          zeroRetention: false,
          timestamp: '2026-12-28T08:30:00.000Z',
        };
        throw new Error('Upstream failure with secret gsk_supersecretkey123456789');
      },
    }
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-zero-retention'), 'standard');

  const frames = parseSsePayload(await response.text());
  assert.equal(frames.length, 2);
  assert.equal(frames[0].event, 'pii_redacted');
  assert.equal(frames[1].event, 'error');
  assert.equal(frames[1].data.code, 'INTERNAL_ERROR');
  assert.doesNotMatch(frames[1].data.error, /gsk_/);
});

test('handleAnalyzeStreamPost aborts generator cleanly when stream reader cancels', async () => {
  const limiter = createSlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 5 });
  let abortedObserved = false;

  const response = await handleAnalyzeStreamPost(
    makeJsonRequest({ text: SAMPLE_CONTRACT, role: 'freelancer' }),
    {
      rateLimiter: limiter,
      heartbeatMs: 0,
      streamAudit: async function* (_params, options) {
        options?.signal?.addEventListener('abort', () => {
          abortedObserved = true;
        });
        yield {
          type: 'pii_redacted',
          redactedCount: 1,
          redactPii: true,
          zeroRetention: true,
          timestamp: '2026-12-28T08:30:00.000Z',
        };
        await new Promise((resolve) => setTimeout(resolve, 200));
      },
    }
  );

  const reader = response.body.getReader();
  const firstChunk = await reader.read();
  assert.equal(firstChunk.done, false);
  await reader.cancel();

  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(abortedObserved, true);
});

test('app/api/analyze/stream/route.ts POST returns live SSE stream end-to-end', async () => {
  const prevKey = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;

  try {
    const response = await analyzeStreamPost(
      makeJsonRequest(
        {
          text: SAMPLE_CONTRACT,
          fileName: 'nda-check.txt',
          role: 'freelancer',
          zeroRetention: true,
          redactPii: true,
          lang: 'en',
        },
        { 'x-forwarded-for': '192.0.2.77' }
      )
    );

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/event-stream; charset=utf-8');
    assert.equal(response.headers.get('x-zero-retention'), 'enforced');

    const frames = parseSsePayload(await response.text());
    assert.equal(frames[0].event, 'pii_redacted');
    assert.equal(frames[frames.length - 1].event, 'report_ready');
  } finally {
    if (prevKey !== undefined) {
      process.env.GROQ_API_KEY = prevKey;
    }
  }
});
