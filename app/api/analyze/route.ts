import { NextResponse } from 'next/server';
import { analyzeContract } from '@/lib/services/audit-orchestrator';
import { validateAnalyzeRequest } from '@/lib/validation/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const validation = validateAnalyzeRequest(rawBody);
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error },
      { status: validation.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    // Zero-retention enforcement: processed strictly in volatile memory, never written to disk or DB.
    const report = await analyzeContract(validation.data);

    return NextResponse.json(report, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        'X-Zero-Retention': validation.data.zeroRetention ? 'enforced' : 'standard',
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
