import { NextResponse } from 'next/server';
import { analyzeContract } from '@/lib/analyzer-engine';
import type { ContractRole, ContractType, Lang } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_ROLES = new Set<ContractRole>(['freelancer', 'tenant', 'client', 'employee']);
const VALID_TYPES = new Set<ContractType>(['freelance', 'lease', 'employment', 'nda']);
const VALID_LANGS = new Set<Lang>(['fr', 'en']);

interface AnalyzeRequestBody {
  text?: unknown;
  fileName?: unknown;
  role?: unknown;
  contractType?: unknown;
  zeroRetention?: unknown;
  redactPii?: unknown;
  lang?: unknown;
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = (await request.json()) as AnalyzeRequestBody;

    if (typeof body.text !== 'string' || body.text.trim().length < 20) {
      return NextResponse.json(
        { error: 'Contract text must be a string of at least 20 characters.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (body.text.length > 250_000) {
      return NextResponse.json(
        { error: 'Contract text exceeds maximum supported length (250,000 characters).' },
        { status: 413, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const fileName =
      typeof body.fileName === 'string' && body.fileName.trim().length > 0
        ? body.fileName.trim().slice(0, 180)
        : 'contract.txt';

    const role: ContractRole =
      typeof body.role === 'string' && VALID_ROLES.has(body.role as ContractRole)
        ? (body.role as ContractRole)
        : 'freelancer';

    const contractType: ContractType | undefined =
      typeof body.contractType === 'string' && VALID_TYPES.has(body.contractType as ContractType)
        ? (body.contractType as ContractType)
        : undefined;

    const zeroRetention = typeof body.zeroRetention === 'boolean' ? body.zeroRetention : true;
    const redactPii = typeof body.redactPii === 'boolean' ? body.redactPii : true;
    const lang: Lang =
      typeof body.lang === 'string' && VALID_LANGS.has(body.lang as Lang)
        ? (body.lang as Lang)
        : 'fr';

    // Zero-retention enforcement: processed strictly in volatile memory, never written to disk or DB.
    const report = await analyzeContract({
      text: body.text,
      fileName,
      role,
      contractType,
      zeroRetention,
      redactPii,
      lang,
    });

    return NextResponse.json(report, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        'X-Zero-Retention': zeroRetention ? 'enforced' : 'standard',
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unable to analyze contract.';
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
