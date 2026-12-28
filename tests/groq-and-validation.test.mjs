import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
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
  MAX_CONTRACT_TEXT_LENGTH,
  MAX_FILE_NAME_LENGTH,
  MAX_SELECTED_FINDING_IDS,
  normalizeRiskSeverity,
  parseGroqJsonContent,
  validateAnalyzeRequest,
  validateGroqAuditResponse,
  validateNegotiateRequest,
} = await import('../lib/validation/schemas.ts');
const {
  DEFAULT_GROQ_MODEL,
  buildGroqAuditSystemPrompt,
  formatNumberedContractPrompt,
  isRetryableGroqStatus,
  parseRetryAfterMs,
  requestGroqContractAudit,
} = await import('../lib/infrastructure/groq-client.ts');

function makeValidReport() {
  return {
    id: 'rep-100',
    fileName: 'contrat-freelance.pdf',
    contractType: 'freelance',
    userRole: 'freelancer',
    riskScore: 68,
    summaryPoints: ['Responsabilité illimitée détectée.'],
    financialHeadline: 'Exposition non plafonnée',
    paragraphs: [{ page: 1, paragraph: 1, text: 'Article 1 — Objet du contrat.' }],
    findings: [
      {
        id: 'f-1',
        severity: 'CRITICAL',
        category: 'liability',
        title: 'Responsabilité illimitée',
        articleRef: 'Article 5',
        page: 1,
        paragraph: 1,
        exactQuote: 'responsabilité illimitée',
        verifiedQuote: true,
        plainImpact: 'Exposition totale.',
        financialExposure: '50 000 €',
        suggestedRedline: 'Plafond aux sommes encaissées.',
      },
    ],
    zeroRetention: true,
    piiRedactedCount: 0,
    analyzedAt: '2026-12-24T09:00:00.000Z',
    mode: 'deterministic',
  };
}

test('validateAnalyzeRequest rejects non-objects, short text (400), oversized text (413), and invalid enums', () => {
  const nonObj = validateAnalyzeRequest(null);
  assert.equal(nonObj.ok, false);
  if (!nonObj.ok) assert.equal(nonObj.status, 400);

  const tooShort = validateAnalyzeRequest({ text: 'trop court' });
  assert.equal(tooShort.ok, false);
  if (!tooShort.ok) assert.equal(tooShort.status, 400);

  const tooLong = validateAnalyzeRequest({
    text: 'a'.repeat(MAX_CONTRACT_TEXT_LENGTH + 1),
  });
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) assert.equal(tooLong.status, 413);

  const badRole = validateAnalyzeRequest({
    text: 'Contrat de prestation de services entre les parties.',
    role: 'admin',
  });
  assert.equal(badRole.ok, false);
  if (!badRole.ok) assert.equal(badRole.status, 400);

  const badType = validateAnalyzeRequest({
    text: 'Contrat de prestation de services entre les parties.',
    contractType: 'crypto',
  });
  assert.equal(badType.ok, false);

  const badBool = validateAnalyzeRequest({
    text: 'Contrat de prestation de services entre les parties.',
    zeroRetention: 'yes',
  });
  assert.equal(badBool.ok, false);

  const badLang = validateAnalyzeRequest({
    text: 'Contrat de prestation de services entre les parties.',
    lang: 'de',
  });
  assert.equal(badLang.ok, false);
});

test('validateAnalyzeRequest normalizes defaults and clamps long fileName', () => {
  const longName = `${'x'.repeat(220)}.pdf`;
  const result = validateAnalyzeRequest({
    text: 'Le Prestataire exécute la mission selon les modalités convenues.',
    fileName: `  ${longName}  `,
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.role, 'freelancer');
    assert.equal(result.data.contractType, undefined);
    assert.equal(result.data.zeroRetention, true);
    assert.equal(result.data.redactPii, true);
    assert.equal(result.data.lang, 'fr');
    assert.equal(result.data.fileName.length, MAX_FILE_NAME_LENGTH);
  }
});

test('validateNegotiateRequest enforces strict AuditReport, selectedFindingIds, tone, and lang contracts', () => {
  const missingReport = validateNegotiateRequest({});
  assert.equal(missingReport.ok, false);
  if (!missingReport.ok) assert.equal(missingReport.status, 400);

  const badSeverity = makeValidReport();
  badSeverity.findings[0].severity = 'EXTREME';
  assert.equal(validateNegotiateRequest({ report: badSeverity }).ok, false);

  const badIdsType = validateNegotiateRequest({
    report: makeValidReport(),
    selectedFindingIds: 'f-1',
  });
  assert.equal(badIdsType.ok, false);

  const tooManyIds = validateNegotiateRequest({
    report: makeValidReport(),
    selectedFindingIds: Array.from({ length: MAX_SELECTED_FINDING_IDS + 1 }, (_, i) => `id-${i}`),
  });
  assert.equal(tooManyIds.ok, false);

  const badTone = validateNegotiateRequest({
    report: makeValidReport(),
    tone: 'aggressive',
  });
  assert.equal(badTone.ok, false);

  const valid = validateNegotiateRequest({
    report: makeValidReport(),
    selectedFindingIds: ['  f-1  ', 'f-1', ''],
    tone: 'legal',
    lang: 'en',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(valid.data.selectedFindingIds, ['f-1']);
    assert.equal(valid.data.tone, 'legal');
    assert.equal(valid.data.lang, 'en');
  }
});

test('parseGroqJsonContent and validateGroqAuditResponse unwrap fenced JSON and normalize fields', () => {
  assert.equal(normalizeRiskSeverity('critical'), 'CRITICAL');
  assert.equal(normalizeRiskSeverity('unknown'), 'MEDIUM');

  const fenced = [
    '```json',
    JSON.stringify({
      summaryPoints: ['P1', ' ', 'P2', 'P3', 'P4', 'P5'],
      financialHeadline: '  50 000 € exposés  ',
      findings: [
        { title: '   ' },
        {
          severity: 'CRITICAL',
          category: 'IP',
          title: ' Cession anticipée ',
          articleRef: ' Article 4 ',
          page: 2,
          paragraph: 3,
          exactQuote: ' droits cédés dès création ',
          plainImpact: ' Perte de levier ',
          financialExposure: ' 100 % ',
          suggestedRedline: ' Après paiement intégral ',
          isMissingClause: false,
        },
      ],
    }),
    '```',
  ].join('\n');

  const parsed = parseGroqJsonContent(fenced);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(parsed.data.summaryPoints, ['P1', 'P2', 'P3', 'P4']);
    assert.equal(parsed.data.financialHeadline, '50 000 € exposés');
    assert.equal(parsed.data.findings.length, 1);
    assert.equal(parsed.data.findings[0].category, 'ip');
    assert.equal(parsed.data.findings[0].title, 'Cession anticipée');
  }

  assert.equal(validateGroqAuditResponse({ findings: [] }).ok, false);
  assert.equal(parseGroqJsonContent('{not-json').ok, false);
});

test('requestGroqContractAudit skips cleanly when API key is missing', async () => {
  const previous = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  let called = false;

  try {
    const outcome = await requestGroqContractAudit(
      {
        paragraphs: [{ page: 1, paragraph: 1, text: 'Article 1 — Test.' }],
        contractType: 'freelance',
        role: 'freelancer',
        lang: 'fr',
      },
      {
        apiKey: '',
        parseResponse: parseGroqJsonContent,
        fetchFn: async () => {
          called = true;
          throw new Error('fetch should not run');
        },
      }
    );

    assert.deepEqual(outcome, { status: 'skipped', reason: 'missing_api_key' });
    assert.equal(called, false);
  } finally {
    if (previous !== undefined) process.env.GROQ_API_KEY = previous;
  }
});

test('requestGroqContractAudit retries transient 503 once and returns validated payload', async () => {
  let attempts = 0;
  const sleepDelays = [];

  const outcome = await requestGroqContractAudit(
    {
      paragraphs: [{ page: 1, paragraph: 1, text: 'Responsabilité illimitée du prestataire.' }],
      contractType: 'freelance',
      role: 'freelancer',
      lang: 'en',
    },
    {
      apiKey: 'gsk_test_key',
      maxRetries: 1,
      retryDelayMs: 50,
      parseResponse: parseGroqJsonContent,
      sleepFn: async (ms) => {
        sleepDelays.push(ms);
      },
      fetchFn: async (_url, init) => {
        attempts += 1;
        assert.equal(init?.method, 'POST');
        if (attempts === 1) {
          return new Response('Service Unavailable', { status: 503 });
        }
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    summaryPoints: ['Uncapped liability flagged.'],
                    financialHeadline: 'Uncapped exposure',
                    findings: [
                      {
                        severity: 'CRITICAL',
                        category: 'liability',
                        title: 'Unlimited liability',
                        articleRef: 'Article 1',
                        page: 1,
                        paragraph: 1,
                        exactQuote: 'Responsabilité illimitée du prestataire.',
                        plainImpact: 'Full balance-sheet exposure.',
                        financialExposure: '> €50,000',
                        suggestedRedline: 'Cap liability at 12 months fees.',
                        isMissingClause: false,
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    }
  );

  assert.equal(attempts, 2);
  assert.deepEqual(sleepDelays, [50]);
  assert.equal(outcome.status, 'ok');
  if (outcome.status === 'ok') {
    assert.equal(outcome.model, DEFAULT_GROQ_MODEL);
    assert.equal(outcome.attempts, 2);
    assert.equal(outcome.data.findings[0].category, 'liability');
  }
});

test('requestGroqContractAudit does not retry non-retryable 401 and handles timeouts safely', async () => {
  let authAttempts = 0;
  const authOutcome = await requestGroqContractAudit(
    {
      paragraphs: [{ page: 1, paragraph: 1, text: 'Article 1.' }],
      contractType: 'nda',
      role: 'freelancer',
      lang: 'fr',
    },
    {
      apiKey: 'gsk_bad_key',
      maxRetries: 2,
      retryDelayMs: 0,
      parseResponse: parseGroqJsonContent,
      fetchFn: async () => {
        authAttempts += 1;
        return new Response('Unauthorized', { status: 401 });
      },
    }
  );

  assert.equal(authAttempts, 1);
  assert.equal(authOutcome.status, 'error');
  if (authOutcome.status === 'error') {
    assert.equal(authOutcome.retryable, false);
    assert.equal(authOutcome.httpStatus, 401);
  }

  let abortAttempts = 0;
  const timeoutOutcome = await requestGroqContractAudit(
    {
      paragraphs: [{ page: 1, paragraph: 1, text: 'Article 1.' }],
      contractType: 'nda',
      role: 'freelancer',
      lang: 'fr',
    },
    {
      apiKey: 'gsk_test_key',
      maxRetries: 1,
      retryDelayMs: 0,
      timeoutMs: 100,
      parseResponse: parseGroqJsonContent,
      fetchFn: async () => {
        abortAttempts += 1;
        const err = new Error('The operation was aborted');
        err.name = 'AbortError';
        throw err;
      },
    }
  );

  assert.equal(abortAttempts, 2);
  assert.equal(timeoutOutcome.status, 'error');
  if (timeoutOutcome.status === 'error') {
    assert.equal(timeoutOutcome.retryable, true);
    assert.match(timeoutOutcome.error, /timed out/i);
  }
});

test('prompt and retry helpers format bounded prompts and classify retryable HTTP statuses', () => {
  const frPrompt = buildGroqAuditSystemPrompt({
    contractType: 'lease',
    role: 'tenant',
    lang: 'fr',
  });
  const enPrompt = buildGroqAuditSystemPrompt({
    contractType: 'employment',
    role: 'employee',
    lang: 'en',
  });

  assert.match(frPrompt, /juriste senior/);
  assert.match(enPrompt, /legal counsel/);

  const formatted = formatNumberedContractPrompt(
    [
      { page: 1, paragraph: 1, text: 'First clause.' },
      { page: 1, paragraph: 2, text: 'Second clause.' },
    ],
    28
  );
  assert.equal(formatted.length, 28);
  assert.match(formatted, /^\[P1:§1\] First clause\./);

  assert.equal(isRetryableGroqStatus(429), true);
  assert.equal(isRetryableGroqStatus(503), true);
  assert.equal(isRetryableGroqStatus(401), false);
  assert.equal(isRetryableGroqStatus(400), false);

  assert.equal(parseRetryAfterMs('2'), 2000);
  assert.equal(parseRetryAfterMs('30', 5000), 5000);
  assert.equal(parseRetryAfterMs(''), null);
});
