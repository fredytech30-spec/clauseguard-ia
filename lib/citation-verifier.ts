import type { ClauseParagraph } from './types';

export interface CitationVerificationResult {
  verified: boolean;
  page: number;
  paragraph: number;
  exactQuote: string;
}

const PARAGRAPHS_PER_PAGE = 6;
const MAX_ERROR_TOLERANCE = 0.05;

function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokenize(normalized: string): string[] {
  return normalized
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  // Quick bound check for performance
  const maxAllowed = Math.ceil(Math.max(m, n) * MAX_ERROR_TOLERANCE) + 2;
  if (Math.abs(m - n) > maxAllowed) {
    return Math.abs(m - n);
  }

  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    const aChar = a.charCodeAt(i - 1);

    for (let j = 1; j <= n; j += 1) {
      const cost = aChar === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      curr[j] = val;
      if (val < rowMin) {
        rowMin = val;
      }
    }

    if (rowMin > maxAllowed) {
      return rowMin;
    }

    const temp = prev;
    prev = curr;
    curr = temp;
  }

  return prev[n];
}

function extractVerbatimSlice(paragraphText: string, normalizedQuote: string): string | null {
  const normalizedParagraph = normalizeText(paragraphText);
  const idx = normalizedParagraph.indexOf(normalizedQuote);
  if (idx === -1) {
    return null;
  }

  // Map normalized index back to approximate verbatim slice by splitting on whitespace
  const normWords = normalizedQuote.split(' ').filter(Boolean);
  if (normWords.length === 0) {
    return null;
  }

  const rawWords = paragraphText.trim().split(/\s+/);
  for (let start = 0; start <= rawWords.length - normWords.length; start += 1) {
    const candidate = rawWords.slice(start, start + normWords.length).join(' ');
    if (normalizeText(candidate) === normalizedQuote) {
      return candidate;
    }
  }

  // Fallback: locate via first & last word anchors
  const firstWord = normWords[0];
  const lastWord = normWords[normWords.length - 1];
  for (let start = 0; start < rawWords.length; start += 1) {
    if (normalizeText(rawWords[start]).includes(firstWord)) {
      const endLimit = Math.min(rawWords.length, start + normWords.length + 3);
      for (let end = Math.min(rawWords.length, start + normWords.length - 1); end <= endLimit; end += 1) {
        const candidate = rawWords.slice(start, end).join(' ');
        if (normalizeText(candidate).includes(normalizedQuote)) {
          return candidate;
        }
        if (end > start && normalizeText(rawWords[end - 1]).includes(lastWord)) {
          const dist = levenshteinDistance(normalizeText(candidate), normalizedQuote);
          if (dist / Math.max(normalizedQuote.length, 1) < MAX_ERROR_TOLERANCE) {
            return candidate;
          }
        }
      }
    }
  }

  return paragraphText.trim();
}

function extractParagraphBlocks(chunk: string): string[] {
  const trimmed = chunk.trim();
  if (!trimmed) {
    return [];
  }

  // Split by blank lines first; if the chunk has only single newlines, fall back to line splitting
  let rawBlocks = trimmed
    .split(/\n{2,}/)
    .map((block) => block.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((block) => block.length > 0);

  if (rawBlocks.length <= 2) {
    const lineBlocks = trimmed
      .split(/\n+/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line.length > 0);
    if (lineBlocks.length > rawBlocks.length) {
      rawBlocks = lineBlocks;
    }
  }

  return rawBlocks;
}

export function splitIntoParagraphs(text: string): ClauseParagraph[] {
  if (!text || !text.trim()) {
    return [];
  }

  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  if (normalized.includes('\f')) {
    const pageChunks = normalized.split('\f');
    const pagedParagraphs: ClauseParagraph[] = [];

    for (let pageIdx = 0; pageIdx < pageChunks.length; pageIdx += 1) {
      const blocks = extractParagraphBlocks(pageChunks[pageIdx]);
      for (let paraIdx = 0; paraIdx < blocks.length; paraIdx += 1) {
        pagedParagraphs.push({
          page: pageIdx + 1,
          paragraph: paraIdx + 1,
          text: blocks[paraIdx],
        });
      }
    }

    if (pagedParagraphs.length > 0) {
      return pagedParagraphs;
    }
  }

  const rawBlocks = extractParagraphBlocks(normalized);
  return rawBlocks.map((blockText, index) => ({
    page: Math.floor(index / PARAGRAPHS_PER_PAGE) + 1,
    paragraph: (index % PARAGRAPHS_PER_PAGE) + 1,
    text: blockText,
  }));
}

export function verifyCitation(
  exactQuote: string,
  paragraphs: ClauseParagraph[],
  hintPage?: number,
  hintParagraph?: number
): CitationVerificationResult {
  const fallbackPage = hintPage ?? paragraphs[0]?.page ?? 1;
  const fallbackParagraph = hintParagraph ?? paragraphs[0]?.paragraph ?? 1;

  if (!exactQuote || !exactQuote.trim() || paragraphs.length === 0) {
    return {
      verified: false,
      page: fallbackPage,
      paragraph: fallbackParagraph,
      exactQuote: exactQuote?.trim() ?? '',
    };
  }

  const trimmedQuote = exactQuote.trim();
  const normalizedQuote = normalizeText(trimmedQuote);

  if (normalizedQuote.length < 8) {
    return {
      verified: false,
      page: fallbackPage,
      paragraph: fallbackParagraph,
      exactQuote: trimmedQuote,
    };
  }

  // Order paragraphs so the hinted paragraph is checked first
  const orderedParagraphs = [...paragraphs].sort((a, b) => {
    const aIsHint = a.page === hintPage && a.paragraph === hintParagraph ? 0 : 1;
    const bIsHint = b.page === hintPage && b.paragraph === hintParagraph ? 0 : 1;
    if (aIsHint !== bIsHint) return aIsHint - bIsHint;
    if (hintPage !== undefined) {
      const aPageDiff = Math.abs(a.page - hintPage);
      const bPageDiff = Math.abs(b.page - hintPage);
      if (aPageDiff !== bPageDiff) return aPageDiff - bPageDiff;
    }
    return 0;
  });

  // Pass 1: exact normalized substring match
  for (const para of orderedParagraphs) {
    const verbatim = extractVerbatimSlice(para.text, normalizedQuote);
    if (verbatim) {
      return {
        verified: true,
        page: para.page,
        paragraph: para.paragraph,
        exactQuote: verbatim,
      };
    }
  }

  // Pass 2: sliding-window Levenshtein similarity (< 5% error tolerance)
  const quoteTokens = tokenize(normalizedQuote);
  const quoteWordCount = normalizedQuote.split(' ').filter(Boolean).length;

  let bestMatch: {
    errorRate: number;
    page: number;
    paragraph: number;
    verbatim: string;
  } | null = null;

  for (const para of orderedParagraphs) {
    const normPara = normalizeText(para.text);

    // Quick token overlap filter to skip unrelated paragraphs
    if (quoteTokens.length > 0) {
      const paraTokenSet = new Set(tokenize(normPara));
      let overlap = 0;
      for (const t of quoteTokens) {
        if (paraTokenSet.has(t)) overlap += 1;
      }
      if (overlap / quoteTokens.length < 0.6) {
        continue;
      }
    }

    // Check full paragraph if lengths are comparable
    const fullDist = levenshteinDistance(normalizedQuote, normPara);
    const fullRate = fullDist / Math.max(normalizedQuote.length, normPara.length, 1);
    if (fullRate < MAX_ERROR_TOLERANCE && (!bestMatch || fullRate < bestMatch.errorRate)) {
      bestMatch = {
        errorRate: fullRate,
        page: para.page,
        paragraph: para.paragraph,
        verbatim: para.text.trim(),
      };
    }

    // Sliding word window over raw paragraph words
    const rawWords = para.text.trim().split(/\s+/);
    if (rawWords.length >= Math.max(2, quoteWordCount - 2)) {
      const minWin = Math.max(1, quoteWordCount - 2);
      const maxWin = Math.min(rawWords.length, quoteWordCount + 2);

      for (let winSize = minWin; winSize <= maxWin; winSize += 1) {
        for (let start = 0; start <= rawWords.length - winSize; start += 1) {
          const candidateRaw = rawWords.slice(start, start + winSize).join(' ');
          const candidateNorm = normalizeText(candidateRaw);
          const dist = levenshteinDistance(normalizedQuote, candidateNorm);
          const rate = dist / Math.max(normalizedQuote.length, candidateNorm.length, 1);

          if (rate < MAX_ERROR_TOLERANCE && (!bestMatch || rate < bestMatch.errorRate)) {
            bestMatch = {
              errorRate: rate,
              page: para.page,
              paragraph: para.paragraph,
              verbatim: candidateRaw,
            };
          }
        }
      }
    }
  }

  if (bestMatch) {
    return {
      verified: true,
      page: bestMatch.page,
      paragraph: bestMatch.paragraph,
      exactQuote: bestMatch.verbatim,
    };
  }

  return {
    verified: false,
    page: fallbackPage,
    paragraph: fallbackParagraph,
    exactQuote: trimmedQuote,
  };
}
