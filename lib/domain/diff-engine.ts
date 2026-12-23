/**
 * Pure word-level LCS diff engine and V1 vs V2 contract redline comparison.
 * Zero React, DOM, or HTTP framework coupling.
 */

import type { AuditReport, RiskFinding, RiskSeverity } from './types';

export type DiffOp = 'equal' | 'insert' | 'delete';

export interface DiffToken {
  op: DiffOp;
  text: string;
}

export interface WordDiffStats {
  addedWords: number;
  removedWords: number;
  unchangedWords: number;
  changeRatio: number;
}

export interface WordDiffResult {
  tokens: DiffToken[];
  stats: WordDiffStats;
}

export interface ClauseRedlineDiff {
  findingId: string;
  articleRef: string;
  title: string;
  severity: RiskSeverity;
  page: number;
  paragraph: number;
  isMissingClause: boolean;
  originalText: string;
  proposedText: string;
  diff: WordDiffResult;
  estimatedPointsSaved: number;
}

export interface ContractRedlineComparison {
  beforeScore: number;
  afterScore: number;
  scoreDelta: number;
  appliedCount: number;
  totalEligibleCount: number;
  totalAddedWords: number;
  totalRemovedWords: number;
  clauses: ClauseRedlineDiff[];
}

const MAX_LCS_CELLS = 120_000;

const SEVERITY_POINT_WEIGHT: Record<RiskSeverity, number> = {
  CRITICAL: 18,
  MEDIUM: 8,
  INFO: 0,
};

/**
 * Splits text into lossless tokens (words, punctuation, and whitespace runs)
 * so concatenating non-insert tokens reproduces `originalText` exactly and
 * concatenating non-delete tokens reproduces `proposedText` exactly.
 */
export function tokenizeWords(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/(\s+|[\p{L}\p{N}'’_-]+|[^\s\p{L}\p{N}'’_-]+)/gu);
  return matches ?? [text];
}

function isWordToken(token: string): boolean {
  return /[\p{L}\p{N}]/u.test(token);
}

function coalesceTokens(tokens: DiffToken[]): DiffToken[] {
  const merged: DiffToken[] = [];
  for (const token of tokens) {
    if (!token.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.op === token.op) {
      prev.text += token.text;
    } else {
      merged.push({ op: token.op, text: token.text });
    }
  }
  return merged;
}

function computeStats(rawTokens: DiffToken[]): WordDiffStats {
  let addedWords = 0;
  let removedWords = 0;
  let unchangedWords = 0;

  for (const token of rawTokens) {
    if (!isWordToken(token.text)) continue;
    if (token.op === 'insert') addedWords += 1;
    else if (token.op === 'delete') removedWords += 1;
    else unchangedWords += 1;
  }

  const total = unchangedWords + addedWords + removedWords;
  const changeRatio =
    total === 0 ? 0 : Math.round(((addedWords + removedWords) / total) * 1000) / 1000;

  return {
    addedWords,
    removedWords,
    unchangedWords,
    changeRatio,
  };
}

/**
 * Computes a deterministic word-level diff using Longest Common Subsequence (LCS)
 * with common prefix/suffix trimming and bounded memory fallback for extreme inputs.
 */
export function computeWordDiff(originalText: string, proposedText: string): WordDiffResult {
  if (originalText === proposedText) {
    const tokens = originalText ? [{ op: 'equal' as const, text: originalText }] : [];
    const wordTokens = tokenizeWords(originalText).map((text) => ({
      op: 'equal' as const,
      text,
    }));
    return {
      tokens,
      stats: computeStats(wordTokens),
    };
  }

  const a = tokenizeWords(originalText);
  const b = tokenizeWords(proposedText);

  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start += 1;
  }

  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }

  const prefix: DiffToken[] = a.slice(0, start).map((text) => ({ op: 'equal', text }));
  const suffix: DiffToken[] = a.slice(endA + 1).map((text) => ({ op: 'equal', text }));

  const midA = a.slice(start, endA + 1);
  const midB = b.slice(start, endB + 1);

  const midDiff: DiffToken[] = [];
  const m = midA.length;
  const n = midB.length;

  if (m === 0) {
    for (const text of midB) midDiff.push({ op: 'insert', text });
  } else if (n === 0) {
    for (const text of midA) midDiff.push({ op: 'delete', text });
  } else if (m * n <= MAX_LCS_CELLS) {
    // Bottom-up LCS DP table using flat Int32Array for cache-friendly performance
    const cols = n + 1;
    const dp = new Int32Array((m + 1) * cols);

    for (let i = m - 1; i >= 0; i -= 1) {
      const rowOffset = i * cols;
      const nextRowOffset = (i + 1) * cols;
      const tokA = midA[i];
      for (let j = n - 1; j >= 0; j -= 1) {
        if (tokA === midB[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    // Backtrack to emit minimal diff operations
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        midDiff.push({ op: 'equal', text: midA[i] });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        midDiff.push({ op: 'delete', text: midA[i] });
        i += 1;
      } else {
        midDiff.push({ op: 'insert', text: midB[j] });
        j += 1;
      }
    }
    while (i < m) {
      midDiff.push({ op: 'delete', text: midA[i] });
      i += 1;
    }
    while (j < n) {
      midDiff.push({ op: 'insert', text: midB[j] });
      j += 1;
    }
  } else {
    // Bounded-memory fallback for extremely long unanchored paragraphs
    for (const text of midA) midDiff.push({ op: 'delete', text });
    for (const text of midB) midDiff.push({ op: 'insert', text });
  }

  const rawTokens = [...prefix, ...midDiff, ...suffix];
  return {
    tokens: coalesceTokens(rawTokens),
    stats: computeStats(rawTokens),
  };
}

/**
 * Estimates per-clause risk reduction points so the total reduction scales
 * consistently with the report's initial riskScore.
 */
function estimateClausePointSavings(
  findings: readonly RiskFinding[],
  beforeScore: number
): Map<string, number> {
  const result = new Map<string, number>();
  const clampedBefore = Math.max(0, Math.min(100, Math.round(beforeScore)));
  if (clampedBefore === 0) {
    for (const f of findings) result.set(f.id, 0);
    return result;
  }

  const rawWeights = findings.map((f) => ({
    id: f.id,
    weight: SEVERITY_POINT_WEIGHT[f.severity] ?? 0,
  }));

  const totalWeight = rawWeights.reduce((acc, item) => acc + item.weight, 0);
  if (totalWeight === 0) {
    for (const f of findings) result.set(f.id, 0);
    return result;
  }

  // Maximum reducible score leaves a realistic residual floor (8 pts) when risk > 15
  const maxReducible = clampedBefore > 15 ? clampedBefore - 8 : clampedBefore;
  const scale = totalWeight > maxReducible ? maxReducible / totalWeight : 1;

  for (const item of rawWeights) {
    if (item.weight === 0) {
      result.set(item.id, 0);
    } else {
      result.set(item.id, Math.max(1, Math.round(item.weight * scale)));
    }
  }

  return result;
}

/**
 * Computes a full V1 vs V2 redline comparison with word-level diffs
 * and projected risk score delta for the selected/applied findings.
 */
export function computeContractRedlineComparison(
  report: AuditReport,
  appliedFindingIds: readonly string[]
): ContractRedlineComparison {
  const appliedSet = new Set(appliedFindingIds);
  const beforeScore = Math.max(0, Math.min(100, Math.round(report.riskScore)));
  const eligibleFindings = report.findings.filter(
    (f) => f.severity === 'CRITICAL' || f.severity === 'MEDIUM'
  );
  const pointMap = estimateClausePointSavings(report.findings, beforeScore);

  const clauses: ClauseRedlineDiff[] = report.findings.map((finding) => {
    const originalText = finding.isMissingClause ? '' : (finding.exactQuote ?? '').trim();
    const proposedText = (finding.suggestedRedline ?? '').trim();
    const diff = computeWordDiff(originalText, proposedText);

    return {
      findingId: finding.id,
      articleRef: finding.articleRef,
      title: finding.title,
      severity: finding.severity,
      page: finding.page,
      paragraph: finding.paragraph,
      isMissingClause: Boolean(finding.isMissingClause || !originalText),
      originalText,
      proposedText,
      diff,
      estimatedPointsSaved: pointMap.get(finding.id) ?? 0,
    };
  });

  let totalPointsSaved = 0;
  let totalAddedWords = 0;
  let totalRemovedWords = 0;
  let appliedCount = 0;

  for (const clause of clauses) {
    if (!appliedSet.has(clause.findingId)) continue;
    appliedCount += 1;
    totalPointsSaved += clause.estimatedPointsSaved;
    totalAddedWords += clause.diff.stats.addedWords;
    totalRemovedWords += clause.diff.stats.removedWords;
  }

  const minResidual = beforeScore > 15 && appliedCount < eligibleFindings.length ? 5 : 0;
  const afterScore = Math.max(minResidual, Math.min(beforeScore, beforeScore - totalPointsSaved));
  const scoreDelta = afterScore - beforeScore;

  return {
    beforeScore,
    afterScore,
    scoreDelta,
    appliedCount,
    totalEligibleCount: eligibleFindings.length,
    totalAddedWords,
    totalRemovedWords,
    clauses,
  };
}

/**
 * Produces a clean V2 contract text by applying the selected redline
 * substitutions onto the indexed paragraphs and appending missing clauses.
 */
export function buildV2ContractText(
  report: AuditReport,
  appliedFindingIds: readonly string[]
): string {
  const appliedSet = new Set(appliedFindingIds);
  const appliedFindings = report.findings.filter((f) => appliedSet.has(f.id));

  const findingsByKey = new Map<string, RiskFinding[]>();
  const missingClauses: RiskFinding[] = [];

  for (const finding of appliedFindings) {
    if (finding.isMissingClause || !finding.exactQuote?.trim()) {
      missingClauses.push(finding);
      continue;
    }
    const key = `${finding.page}-${finding.paragraph}`;
    const list = findingsByKey.get(key) ?? [];
    list.push(finding);
    findingsByKey.set(key, list);
  }

  const updatedParagraphs = report.paragraphs.map((p) => {
    const key = `${p.page}-${p.paragraph}`;
    const paraFindings = findingsByKey.get(key);
    if (!paraFindings || paraFindings.length === 0) {
      return p.text;
    }

    let text = p.text;
    for (const f of paraFindings) {
      const quote = f.exactQuote.trim();
      const redline = f.suggestedRedline.trim();
      if (!quote || !redline) continue;
      const idx = text.toLowerCase().indexOf(quote.toLowerCase());
      if (idx !== -1) {
        text = `${text.slice(0, idx)}${redline}${text.slice(idx + quote.length)}`;
      } else {
        text = redline;
      }
    }
    return text;
  });

  if (missingClauses.length > 0) {
    updatedParagraphs.push(
      ...missingClauses
        .filter((f) => f.suggestedRedline.trim().length > 0)
        .map((f) => `${f.articleRef} — ${f.suggestedRedline.trim()}`)
    );
  }

  return updatedParagraphs.join('\n\n');
}
