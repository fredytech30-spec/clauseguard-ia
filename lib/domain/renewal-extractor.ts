/**
 * Pure domain module for extracting tacit/automatic renewal terms,
 * calculating non-renewal notice deadlines, and generating RFC 5545 (.ics)
 * calendar reminders. Zero React, DOM, or HTTP framework coupling.
 */

import type { Lang } from './types';

export type RenewalType = 'tacit_renewal' | 'fixed_term' | 'none';
export type RenewalDateSource = 'contract_date' | 'audit_date_estimate';
export type RenewalDateConfidence = 'explicit_in_contract' | 'estimated_from_audit';

export interface RenewalSchedule {
  detected: boolean;
  hasRenewalSignals: boolean;
  isTacitRenewal: boolean;
  hasTacitRenewal: boolean;
  renewalType: RenewalType;
  initialTermMonths: number | null;
  renewalPeriodMonths: number | null;
  termLabel: Record<Lang, string>;
  noticeDays: number | null;
  noticeLabel: Record<Lang, string>;
  effectiveDateIso: string | null;
  anchorDateIso: string | null;
  dateSource: RenewalDateSource | null;
  dateConfidence: RenewalDateConfidence | null;
  renewalDateIso: string | null;
  noticeDeadlineIso: string | null;
  earlyAlertDateIso: string | null;
  matchedExcerpt: string;
  matchedClause: string;
}

export interface ExtractRenewalScheduleOptions {
  analyzedAt?: string | Date;
  referenceDate?: string | Date;
  fileName?: string;
}

export interface BuildRenewalIcsOptions {
  fileName: string;
  lang: Lang;
  dtStampIso?: string | Date;
}

const TACIT_RENEWAL_RE =
  /reconduction\s+tacite|tacite\s+reconduction|tacitement\s+reconduit|renouvellement\s+automatique|renouvelable\s+automatiquement|auto[\s-]*renew(?:al|s|ing)?|automatically\s+renew(?:s|ed)?|tacit\s+renewal/i;

const FIXED_TERM_RENEWAL_SIGNAL_RE =
  /(?:dur[ée]e\s+initiale|initial\s+term|date\s+d['’][ée]ch[ée]ance|expiration\s+date)[\s\S]{0,160}(?:pr[ée]avis|non-renouvellement|non[\s-]*renewal|notice)/i;

const FRENCH_MONTHS: Record<string, number> = {
  janvier: 1,
  fevrier: 2,
  février: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  août: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
  décembre: 12,
};

const ENGLISH_MONTHS: Record<string, number> = {
  january: 1,
  february: 2,
  march: 3,
  april: 4,
  may: 5,
  june: 6,
  july: 7,
  august: 8,
  september: 9,
  october: 10,
  november: 11,
  december: 12,
};

const WRITTEN_NUMBERS: Record<string, number> = {
  un: 1,
  une: 1,
  one: 1,
  deux: 2,
  two: 2,
  trois: 3,
  three: 3,
  quatre: 4,
  four: 4,
  cinq: 5,
  five: 5,
  six: 6,
  sept: 7,
  seven: 7,
  huit: 8,
  eight: 8,
  neuf: 9,
  nine: 9,
  dix: 10,
  ten: 10,
  douze: 12,
  twelve: 12,
  quinze: 15,
  fifteen: 15,
  vingt: 20,
  twenty: 20,
  trente: 30,
  thirty: 30,
  'quarante-cinq': 45,
  'forty-five': 45,
  soixante: 60,
  sixty: 60,
  'quatre-vingt-dix': 90,
  ninety: 90,
};

function parseQty(raw: string): number | null {
  const digits = raw.match(/\d+/);
  if (digits) {
    const num = Number.parseInt(digits[0], 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  const cleaned = raw.trim().toLowerCase().replace(/[()]/g, '');
  return WRITTEN_NUMBERS[cleaned] ?? null;
}

function toUtcDate(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return d;
}

function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeRefUtc(input?: string | Date): Date {
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return new Date(
      Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate())
    );
  }
  if (typeof input === 'string' && input.trim().length > 0) {
    const parsed = new Date(input);
    if (!Number.isNaN(parsed.getTime())) {
      return new Date(
        Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate())
      );
    }
  }
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function addMonthsUtc(date: Date, deltaMonths: number): Date {
  const base = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + deltaMonths, 1)
  );
  const maxDay = new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)
  ).getUTCDate();
  return new Date(
    Date.UTC(
      base.getUTCFullYear(),
      base.getUTCMonth(),
      Math.min(date.getUTCDate(), maxDay)
    )
  );
}

function addDaysUtc(date: Date, deltaDays: number): Date {
  return new Date(date.getTime() + deltaDays * 86_400_000);
}

function parseExplicitDates(
  text: string
): Array<{ date: Date; index: number; context: string }> {
  const results: Array<{ date: Date; index: number; context: string }> = [];
  const seen = new Set<string>();

  const record = (date: Date | null, index: number) => {
    if (!date) return;
    const key = `${formatIsoDate(date)}@${index}`;
    if (seen.has(key)) return;
    seen.add(key);
    const context = text
      .slice(Math.max(0, index - 85), Math.min(text.length, index + 85))
      .toLowerCase();
    results.push({ date, index, context });
  };

  for (const m of text.matchAll(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g)) {
    record(
      toUtcDate(
        Number.parseInt(m[1], 10),
        Number.parseInt(m[2], 10),
        Number.parseInt(m[3], 10)
      ),
      m.index ?? 0
    );
  }

  for (const m of text.matchAll(
    /\b(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2})\b/g
  )) {
    record(
      toUtcDate(
        Number.parseInt(m[3], 10),
        Number.parseInt(m[2], 10),
        Number.parseInt(m[1], 10)
      ),
      m.index ?? 0
    );
  }

  for (const m of text.matchAll(
    /\b(1er|0?[1-9]|[12]\d|3[01])\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)\s+(20\d{2})\b/gi
  )) {
    const day = m[1].toLowerCase() === '1er' ? 1 : Number.parseInt(m[1], 10);
    const month = FRENCH_MONTHS[m[2].toLowerCase()];
    const year = Number.parseInt(m[3], 10);
    if (month) record(toUtcDate(year, month, day), m.index ?? 0);
  }

  for (const m of text.matchAll(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(0?[1-9]|[12]\d|3[01])(?:st|nd|rd|th)?,?\s+(20\d{2})\b/gi
  )) {
    const month = ENGLISH_MONTHS[m[1].toLowerCase()];
    const day = Number.parseInt(m[2], 10);
    const year = Number.parseInt(m[3], 10);
    if (month) record(toUtcDate(year, month, day), m.index ?? 0);
  }

  return results.sort((a, b) => a.index - b.index);
}

const QTY_TOKEN =
  '(?:\\d{1,3}|un\\s*\\(\\s*1\\s*\\)|une\\s*\\(\\s*1\\s*\\)|one\\s*\\(\\s*1\\s*\\)|deux\\s*\\(\\s*2\\s*\\)|two\\s*\\(\\s*2\\s*\\)|trois\\s*\\(\\s*3\\s*\\)|three\\s*\\(\\s*3\\s*\\)|quatre-vingt-dix|quarante-cinq|soixante|trente|quinze|douze|six|ninety|sixty|thirty|fifteen|twelve|un|une|one|deux|two|trois|three)';

function parseDurationExpression(expr: string, unit: string): number | null {
  const qty = parseQty(expr);
  if (!qty) return null;
  return /^(?:an|ans|ann[ée]e|ann[ée]es|year|years)$/i.test(unit) ? qty * 12 : qty;
}

function extractTermPeriods(clauseWindow: string): {
  initialTermMonths: number;
  renewalPeriodMonths: number;
} {
  const initialMatch = clauseWindow.match(
    new RegExp(
      `(?:dur[ée]e\\s+initiale|initial\\s+term|conclu\\s+pour\\s+une\\s+dur[ée]e)[\\s\\S]{0,35}?(${QTY_TOKEN})\\s*(ans?|ann[ée]es?|years?|mois|months?)`,
      'i'
    )
  );
  const renewalMatch = clauseWindow.match(
    new RegExp(
      `(?:p[ée]riodes?\\s+successives?|successive|reconduit[\\s\\S]{0,20}?pour|renew(?:ed|s)?\\s+for)[\\s\\S]{0,25}?(${QTY_TOKEN})\\s*(ans?|ann[ée]es?|years?|mois|months?)`,
      'i'
    )
  );
  const genericMatch = clauseWindow.match(
    new RegExp(`\\b(${QTY_TOKEN})\\s*(ans?|ann[ée]es?|years?|mois|months?)\\b`, 'i')
  );

  const initialFromRegex = initialMatch
    ? parseDurationExpression(initialMatch[1], initialMatch[2])
    : null;
  const renewalFromRegex = renewalMatch
    ? parseDurationExpression(renewalMatch[1], renewalMatch[2])
    : null;
  const genericFromRegex = genericMatch
    ? parseDurationExpression(genericMatch[1], genericMatch[2])
    : null;

  const initialTermMonths =
    initialFromRegex ?? genericFromRegex ?? renewalFromRegex ?? 12;
  const renewalPeriodMonths =
    renewalFromRegex ?? initialFromRegex ?? genericFromRegex ?? 12;

  return { initialTermMonths, renewalPeriodMonths };
}

function extractNoticeDays(clauseWindow: string): number | null {
  // Prefer tight, single-phrase notice patterns so term durations ("12 months, auto-renew unless 30 days prior")
  // are never confused with notice periods.
  const tightDaysBeforeKeyword = new RegExp(
    `(${QTY_TOKEN})\\s*(?:jours?|days?)(?:['’]?\\s*(?:calendaires|ouvr[ée]s|calendar|business))?\\s*(?:de\\s+pr[ée]avis|pr[ée]avis|avant\\s+l['’]?[ée]ch[ée]ance|avant|prior(?:\\s+written)?\\s+notice|written\\s+notice|notice)`,
    'i'
  );
  const tightDaysAfterKeyword = new RegExp(
    `(?:pr[ée]avis(?:\\s+[ée]crit)?\\s*(?:de|d['’])?|notice\\s+(?:period\\s+)?(?:of)?|unless\\s+(?:Customer|Client|either\\s+party)\\s+(?:gives|sends|provides)\\s+(?:at\\s+least\\s+)?)\\s*(${QTY_TOKEN})\\s*(?:jours?|days?)`,
    'i'
  );

  const tightMonthsBeforeKeyword = new RegExp(
    `(${QTY_TOKEN})\\s*(?:mois|months?)\\s*(?:de\\s+pr[ée]avis|pr[ée]avis|avant\\s+l['’]?[ée]ch[ée]ance|avant|prior(?:\\s+written)?\\s+notice|written\\s+notice|notice)`,
    'i'
  );
  const tightMonthsAfterKeyword = new RegExp(
    `(?:pr[ée]avis(?:\\s+[ée]crit)?\\s*(?:de|d['’])?|notice\\s+(?:period\\s+)?(?:of)?|unless\\s+(?:Customer|Client|either\\s+party)\\s+(?:gives|sends|provides)\\s+(?:at\\s+least\\s+)?)\\s*(${QTY_TOKEN})\\s*(?:mois|months?)`,
    'i'
  );

  const tightDayMatch =
    clauseWindow.match(tightDaysBeforeKeyword) ?? clauseWindow.match(tightDaysAfterKeyword);
  if (tightDayMatch) {
    const days = parseQty(tightDayMatch[1]);
    if (days && days >= 1 && days <= 365) {
      return days;
    }
  }

  const tightMonthMatch =
    clauseWindow.match(tightMonthsBeforeKeyword) ??
    clauseWindow.match(tightMonthsAfterKeyword);
  if (tightMonthMatch) {
    const months = parseQty(tightMonthMatch[1]);
    if (months && months >= 1 && months <= 12) {
      return months * 30;
    }
  }

  // Wider fallback bounded by sentence punctuation and avoiding unrelated duration clauses
  const monthsRe = new RegExp(
    `(?:pr[ée]avis|d[ée]lai|au\\s+moins|notifi[ée]|notice|prior\\s+to|before)[^.;\\n]{0,25}?(${QTY_TOKEN})\\s*(?:mois|months?)`,
    'i'
  );
  const mMonth = clauseWindow.match(monthsRe);
  if (mMonth) {
    const months = parseQty(mMonth[1]);
    if (months && months >= 1 && months <= 12) {
      return months * 30;
    }
  }

  const daysRe = new RegExp(
    `(?:pr[ée]avis|d[ée]lai|au\\s+moins|notifi[ée]|notice|prior|before)[^.;\\n]{0,25}?(${QTY_TOKEN})\\s*(?:jours?|days?)`,
    'i'
  );
  const mDay = clauseWindow.match(daysRe);
  if (mDay) {
    const days = parseQty(mDay[1]);
    if (days && days >= 1 && days <= 365) {
      return days;
    }
  }

  return null;
}

function formatTermLabel(months: number): Record<Lang, string> {
  if (months % 12 === 0) {
    const years = months / 12;
    return {
      fr: years === 1 ? '1 an' : `${years} ans`,
      en: years === 1 ? '1 year' : `${years} years`,
    };
  }
  return {
    fr: `${months} mois`,
    en: `${months} months`,
  };
}

function formatNoticeLabel(days: number): Record<Lang, string> {
  return {
    fr: `${days} j`,
    en: `${days}d`,
  };
}

function extractMatchedExcerpt(text: string, matchIndex: number): string {
  const lineStart = Math.max(0, text.lastIndexOf('\n', matchIndex) + 1);
  const nlAfter = text.indexOf('\n', matchIndex);
  const lineEnd = nlAfter === -1 ? text.length : nlAfter;
  const line = text.slice(lineStart, lineEnd).replace(/\s+/g, ' ').trim();
  if (line.length >= 24 && line.length <= 340) {
    return line;
  }
  const start = Math.max(0, matchIndex - 90);
  const end = Math.min(text.length, matchIndex + 220);
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
}

/**
 * Extracts tacit/automatic renewal terms, notice window, and projected deadlines
 * from raw or indexed contract text.
 */
export function extractRenewalSchedule(
  text: string,
  options: ExtractRenewalScheduleOptions = {}
): RenewalSchedule {
  const empty: RenewalSchedule = {
    detected: false,
    hasRenewalSignals: false,
    isTacitRenewal: false,
    hasTacitRenewal: false,
    renewalType: 'none',
    initialTermMonths: null,
    renewalPeriodMonths: null,
    termLabel: formatTermLabel(12),
    noticeDays: null,
    noticeLabel: { fr: '30 j', en: '30d' },
    effectiveDateIso: null,
    anchorDateIso: null,
    dateSource: null,
    dateConfidence: null,
    renewalDateIso: null,
    noticeDeadlineIso: null,
    earlyAlertDateIso: null,
    matchedExcerpt: '',
    matchedClause: '',
  };

  if (!text || !text.trim()) {
    return empty;
  }

  const tacitMatch = text.match(TACIT_RENEWAL_RE);
  const fixedMatch = tacitMatch ? null : text.match(FIXED_TERM_RENEWAL_SIGNAL_RE);
  const primaryMatch = tacitMatch ?? fixedMatch;
  if (!primaryMatch || primaryMatch.index === undefined) {
    return empty;
  }

  const hasTacitRenewal = Boolean(tacitMatch);
  const renewalType: RenewalType = hasTacitRenewal ? 'tacit_renewal' : 'fixed_term';
  const matchIdx = primaryMatch.index;
  const clauseWindow = text.slice(
    Math.max(0, matchIdx - 220),
    Math.min(text.length, matchIdx + 420)
  );

  const { initialTermMonths, renewalPeriodMonths } = extractTermPeriods(clauseWindow);
  const parsedNoticeDays = extractNoticeDays(clauseWindow);
  const noticeDays = parsedNoticeDays ?? 30;
  const matchedExcerpt = extractMatchedExcerpt(text, matchIdx);

  const referenceUtc = normalizeRefUtc(options.analyzedAt ?? options.referenceDate);
  const parsedDates = parseExplicitDates(text);

  const expiryContextRe =
    /échéance|echeance|anniversaire|expir|fin\s+du\s+contrat|end\s+date|renewal\s+date|terme/i;
  const startContextRe =
    /date\s+d['’]effet|prise\s+d['’]effet|effective\s+date|commence|sign[ée]\s+le|à\s+compter\s+du|starting\s+on/i;

  let effectiveUtc: Date | null = null;
  let renewalUtc: Date | null = null;
  let anchorUtc: Date = referenceUtc;
  let dateSource: RenewalDateSource = 'audit_date_estimate';

  for (const item of parsedDates) {
    if (!renewalUtc && expiryContextRe.test(item.context)) {
      renewalUtc = item.date;
      anchorUtc = item.date;
      dateSource = 'contract_date';
    } else if (!effectiveUtc && startContextRe.test(item.context)) {
      effectiveUtc = item.date;
    }
  }

  if (!renewalUtc && effectiveUtc) {
    anchorUtc = effectiveUtc;
    dateSource = 'contract_date';
    renewalUtc = addMonthsUtc(effectiveUtc, initialTermMonths);
    while (renewalUtc.getTime() <= referenceUtc.getTime()) {
      renewalUtc = addMonthsUtc(renewalUtc, renewalPeriodMonths);
    }
  } else if (!renewalUtc && parsedDates.length > 0) {
    const firstFuture = parsedDates.find((d) => d.date.getTime() > referenceUtc.getTime());
    if (firstFuture) {
      renewalUtc = firstFuture.date;
      anchorUtc = firstFuture.date;
      dateSource = 'contract_date';
    } else {
      effectiveUtc = parsedDates[0].date;
      anchorUtc = effectiveUtc;
      dateSource = 'contract_date';
      renewalUtc = addMonthsUtc(effectiveUtc, initialTermMonths);
      while (renewalUtc.getTime() <= referenceUtc.getTime()) {
        renewalUtc = addMonthsUtc(renewalUtc, renewalPeriodMonths);
      }
    }
  } else if (!renewalUtc) {
    anchorUtc = referenceUtc;
    dateSource = 'audit_date_estimate';
    renewalUtc = addMonthsUtc(referenceUtc, initialTermMonths);
  }

  const noticeDeadlineUtc = addDaysUtc(renewalUtc, -noticeDays);
  const earlyAlertUtc = addDaysUtc(noticeDeadlineUtc, -14);

  return {
    detected: true,
    hasRenewalSignals: true,
    isTacitRenewal: hasTacitRenewal,
    hasTacitRenewal,
    renewalType,
    initialTermMonths,
    renewalPeriodMonths,
    termLabel: formatTermLabel(renewalPeriodMonths),
    noticeDays,
    noticeLabel: formatNoticeLabel(noticeDays),
    effectiveDateIso: effectiveUtc ? formatIsoDate(effectiveUtc) : null,
    anchorDateIso: formatIsoDate(anchorUtc),
    dateSource,
    dateConfidence:
      dateSource === 'contract_date' ? 'explicit_in_contract' : 'estimated_from_audit',
    renewalDateIso: formatIsoDate(renewalUtc),
    noticeDeadlineIso: formatIsoDate(noticeDeadlineUtc),
    earlyAlertDateIso: formatIsoDate(earlyAlertUtc),
    matchedExcerpt,
    matchedClause: matchedExcerpt,
  };
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const parts: string[] = [line.slice(0, 75)];
  let pos = 75;
  while (pos < line.length) {
    parts.push(` ${line.slice(pos, pos + 74)}`);
    pos += 74;
  }
  return parts.join('\r\n');
}

function compactIcsDate(isoDate: string): string {
  return isoDate.replace(/-/g, '');
}

function nextIsoDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  const dt = toUtcDate(y, m, d);
  if (!dt) return compactIcsDate(isoDate);
  return compactIcsDate(formatIsoDate(addDaysUtc(dt, 1)));
}

function formatUtcDtStamp(input?: string | Date): string {
  const date =
    input instanceof Date
      ? input
      : typeof input === 'string' && !Number.isNaN(new Date(input).getTime())
        ? new Date(input)
        : new Date();
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function sanitizeSlug(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '');
  const slug = withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'contract';
}

export function buildRenewalIcsFilename(fileName: string): string {
  return `${sanitizeSlug(fileName)}-renewal-deadline.ics`;
}

/**
 * Generates an RFC 5545 VCALENDAR reminder for the tacit-renewal notice deadline,
 * complete with J-14 and J-3 VALARM alerts and <= 75-character folded lines.
 */
export function buildRenewalIcsContent(
  schedule: RenewalSchedule,
  options: BuildRenewalIcsOptions
): string {
  if (!schedule.hasRenewalSignals || !schedule.noticeDeadlineIso || !schedule.renewalDateIso) {
    return '';
  }

  const { fileName, lang, dtStampIso } = options;
  const dtStamp = formatUtcDtStamp(dtStampIso);
  const startDate = compactIcsDate(schedule.noticeDeadlineIso);
  const endDate = nextIsoDate(schedule.noticeDeadlineIso);
  const uidSlug = sanitizeSlug(fileName).slice(0, 40);

  const summary =
    lang === 'fr'
      ? `[ClauseGuard] DATE LIMITE préavis reconduction — ${fileName}`
      : `[ClauseGuard] Renewal Notice Deadline — ${fileName}`;

  const description =
    lang === 'fr'
      ? [
          `Document : ${fileName}`,
          `Échéance de reconduction : ${schedule.renewalDateIso}`,
          `Préavis contractuel : ${schedule.noticeDays ?? 30} jours`,
          `Date limite d'envoi : ${schedule.noticeDeadlineIso}`,
          `Clause : ${schedule.matchedExcerpt}`,
        ].join('\n')
      : [
          `Document: ${fileName}`,
          `Renewal date: ${schedule.renewalDateIso}`,
          `Required notice: ${schedule.noticeDays ?? 30} days`,
          `Final notice deadline: ${schedule.noticeDeadlineIso}`,
          `Clause: ${schedule.matchedExcerpt}`,
        ].join('\n');

  const rawLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ClauseGuard IA//Renewal Watchdog//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:clauseguard-${uidSlug}-${startDate}@clauseguard.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;VALUE=DATE:${startDate}`,
    `DTEND;VALUE=DATE:${endDate}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'STATUS:CONFIRMED',
    'TRANSP:OPAQUE',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
    'TRIGGER:-P14D',
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(summary)}`,
    'TRIGGER:-P3D',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${rawLines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function buildRenewalIcsCalendar(params: {
  renewal: RenewalSchedule;
  fileName: string;
  lang: Lang;
  createdAt?: string | Date;
}): string {
  return buildRenewalIcsContent(params.renewal, {
    fileName: params.fileName,
    lang: params.lang,
    dtStampIso: params.createdAt,
  });
}
