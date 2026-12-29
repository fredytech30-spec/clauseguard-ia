import test from 'node:test';
import assert from 'node:assert/strict';
import { splitIntoParagraphs, verifyCitation } from '../lib/citation-verifier.ts';

test('splitIntoParagraphs handles empty input, CRLF blank-line pagination, and single-newline fallback', () => {
  assert.deepEqual(splitIntoParagraphs(''), []);
  assert.deepEqual(splitIntoParagraphs('   \n\t  '), []);

  // 7 blank-line separated paragraphs => Page 1 (§1..§6) + Page 2 (§1)
  const sevenParas = Array.from(
    { length: 7 },
    (_, i) => `Article ${i + 1} — Clause numéro ${i + 1} du contrat.`
  ).join('\r\n\r\n');
  const paginated = splitIntoParagraphs(sevenParas);

  assert.equal(paginated.length, 7);
  assert.equal(paginated[0].page, 1);
  assert.equal(paginated[0].paragraph, 1);
  assert.equal(paginated[5].page, 1);
  assert.equal(paginated[5].paragraph, 6);
  assert.equal(paginated[6].page, 2);
  assert.equal(paginated[6].paragraph, 1);

  // Single-newline document fallback when <= 2 blank-line blocks exist
  const singleLines = [
    'Article 1 — Objet du contrat',
    'Article 2 — Durée de 12 mois',
    'Article 3 — Confidentialité stricte',
    'Article 4 — Loi applicable française',
  ].join('\n');
  const lineSplit = splitIntoParagraphs(singleLines);
  assert.equal(lineSplit.length, 4);
  assert.equal(lineSplit[3].text, 'Article 4 — Loi applicable française');
});

test('splitIntoParagraphs preserves real PDF form-feed page numbers including skipped blank pages', () => {
  const pagedDoc = [
    'Page 1 — Préambule du contrat.\n\nArticle 1 — Définitions.',
    '   ', // blank/image-only page 2
    'Article 5 — Responsabilité limitée.',
  ].join('\f');

  const paragraphs = splitIntoParagraphs(pagedDoc);
  assert.equal(paragraphs.length, 3);
  assert.deepEqual(
    paragraphs.map((p) => ({ page: p.page, paragraph: p.paragraph })),
    [
      { page: 1, paragraph: 1 },
      { page: 1, paragraph: 2 },
      { page: 3, paragraph: 1 },
    ]
  );
});

test('verifyCitation performs exact normalized verbatim extraction and respects page/paragraph hints', () => {
  const paragraphs = [
    {
      page: 1,
      paragraph: 1,
      text: 'Préambule : Les parties conviennent des modalités suivantes.',
    },
    {
      page: 1,
      paragraph: 2,
      text: 'Article 4 — La responsabilité du Prestataire est illimitée pour tous dommages directs et indirects.',
    },
    {
      page: 3,
      paragraph: 1,
      text: 'Article 9 — En cas de litige, les parties conviennent des modalités suivantes devant Paris.',
    },
  ];

  // Unaccented / curly-quoted query recovers verbatim slice with accents
  const exact = verifyCitation(
    "la responsabilite du prestataire est illimitee pour tous dommages directs et indirects.",
    paragraphs,
    1,
    2
  );
  assert.equal(exact.verified, true);
  assert.equal(exact.page, 1);
  assert.equal(exact.paragraph, 2);
  assert.equal(
    exact.exactQuote,
    'La responsabilité du Prestataire est illimitée pour tous dommages directs et indirects.'
  );

  // Repeated phrase respects hintPage=3
  const hinted = verifyCitation('les parties conviennent des modalites suivantes', paragraphs, 3, 1);
  assert.equal(hinted.verified, true);
  assert.equal(hinted.page, 3);
  assert.equal(hinted.paragraph, 1);
});

test('verifyCitation accepts minor typos (<5% Levenshtein) and rejects fabricated or short quotes', () => {
  const paragraphs = [
    {
      page: 2,
      paragraph: 1,
      text: 'Les factures émises sont payables par virement bancaire sous soixante jours fin de mois.',
    },
  ];

  // 1-char typo in 68-char slice (< 5% error)
  const fuzzy = verifyCitation(
    'Les factures émises sont payables par virement bancaire sous soixante jurs fin de mois',
    paragraphs,
    2,
    1
  );
  assert.equal(fuzzy.verified, true);
  assert.equal(fuzzy.page, 2);
  assert.equal(fuzzy.paragraph, 1);
  assert.match(fuzzy.exactQuote, /soixante jours fin de mois/);

  // Hallucinated quote rejected
  const hallucinated = verifyCitation(
    'Le client verse automatiquement une prime de réussite de vingt mille euros.',
    paragraphs,
    2,
    1
  );
  assert.equal(hallucinated.verified, false);
  assert.equal(hallucinated.page, 2);
  assert.equal(hallucinated.paragraph, 1);

  // Short (< 8 normalized chars) and empty quotes rejected
  assert.equal(verifyCitation('courte', paragraphs, 2, 1).verified, false);
  assert.equal(verifyCitation('', paragraphs, 2, 1).verified, false);
});
