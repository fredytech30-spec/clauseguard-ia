import { NextResponse } from 'next/server';
import { generateNegotiationEmail } from '@/lib/analyzer-engine';
import type { AuditReport, Lang, NegotiationTone } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_TONES = new Set<NegotiationTone>(['diplomatic', 'firm', 'legal']);
const VALID_LANGS = new Set<Lang>(['fr', 'en']);

interface NegotiateRequestBody {
  report?: unknown;
  selectedFindingIds?: unknown;
  tone?: unknown;
  lang?: unknown;
}

function isValidReport(value: unknown): value is AuditReport {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AuditReport>;
  return (
    typeof candidate.fileName === 'string' &&
    typeof candidate.contractType === 'string' &&
    typeof candidate.userRole === 'string' &&
    Array.isArray(candidate.findings)
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as NegotiateRequestBody;

    if (!isValidReport(body.report)) {
      return NextResponse.json(
        { error: 'A valid AuditReport payload is required.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const selectedFindingIds = Array.isArray(body.selectedFindingIds)
      ? body.selectedFindingIds.filter((id): id is string => typeof id === 'string')
      : [];

    const tone: NegotiationTone =
      typeof body.tone === 'string' && VALID_TONES.has(body.tone as NegotiationTone)
        ? (body.tone as NegotiationTone)
        : 'diplomatic';

    const lang: Lang =
      typeof body.lang === 'string' && VALID_LANGS.has(body.lang as Lang)
        ? (body.lang as Lang)
        : 'fr';

    const email = generateNegotiationEmail({
      report: body.report,
      selectedFindingIds,
      tone,
      lang,
    });

    return NextResponse.json(email, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to generate negotiation email.';
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
