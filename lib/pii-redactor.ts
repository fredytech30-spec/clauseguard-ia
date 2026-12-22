export interface RedactionResult {
  redactedText: string;
  count: number;
  tokens: Record<string, string>;
}

interface PiiPattern {
  label: string;
  regex: RegExp;
}

const PII_PATTERNS: PiiPattern[] = [
  {
    // IBAN: 2 country letters + 2 check digits + 11 to 30 alphanumeric characters (with optional spaces/hyphens)
    label: 'IBAN',
    regex: /\b[A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]{4}){2,7}(?:[\s-]?[A-Z0-9]{1,4})?\b/g,
  },
  {
    // Email addresses
    label: 'EMAIL',
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  {
    // French NIR / Sécurité Sociale (13 digits + optional 2-digit key, starting with 1 or 2)
    label: 'NIR',
    regex: /\b[12][\s.-]?\d{2}[\s.-]?(?:0[1-9]|1[0-2]|20)[\s.-]?(?:\d{2}|2[AB])[\s.-]?\d{3}[\s.-]?\d{3}(?:[\s.-]?\d{2})?\b/g,
  },
  {
    // US SSN (XXX-XX-XXXX or XXX XX XXXX)
    label: 'SSN',
    regex: /\b\d{3}[-\s]\d{2}[-\s]\d{4}\b/g,
  },
  {
    // International & French / US phone numbers
    label: 'PHONE',
    regex: /(?:\+\d{1,3}[\s.-]?(?:\(0\)[\s.-]?)?(?:\d[\s.-]?){8,12}\d|\b0[1-9](?:[\s.-]?\d{2}){4}\b|\b\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b)/g,
  },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function redactPii(text: string): RedactionResult {
  if (!text) {
    return { redactedText: '', count: 0, tokens: {} };
  }

  let redactedText = text;
  let count = 0;
  const tokens: Record<string, string> = {};
  const valueToToken = new Map<string, string>();
  const labelCounters: Record<string, number> = {};

  for (const { label, regex } of PII_PATTERNS) {
    redactedText = redactedText.replace(regex, (match) => {
      // Avoid redacting inside already-generated tokens
      if (match.startsWith('[REDACTED_')) {
        return match;
      }

      count += 1;
      const normalizedKey = `${label}::${match}`;
      const existingToken = valueToToken.get(normalizedKey);
      if (existingToken) {
        return existingToken;
      }

      const nextIndex = (labelCounters[label] ?? 0) + 1;
      labelCounters[label] = nextIndex;
      const token = `[REDACTED_${label}_${nextIndex}]`;

      tokens[token] = match;
      valueToToken.set(normalizedKey, token);
      return token;
    });
  }

  return {
    redactedText,
    count,
    tokens,
  };
}

export function restorePii(text: string, tokens: Record<string, string>): string {
  if (!text || !tokens || Object.keys(tokens).length === 0) {
    return text;
  }

  let restored = text;
  for (const [token, originalValue] of Object.entries(tokens)) {
    const pattern = new RegExp(escapeRegExp(token), 'g');
    restored = restored.replace(pattern, () => originalValue);
  }

  return restored;
}
