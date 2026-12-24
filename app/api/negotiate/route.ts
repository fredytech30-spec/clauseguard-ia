import { NextResponse } from 'next/server';
import { generateNegotiationEmail } from '@/lib/services/negotiation-service';
import { validateNegotiateRequest } from '@/lib/validation/schemas';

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

  const validation = validateNegotiateRequest(rawBody);
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.error },
      { status: validation.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const email = generateNegotiationEmail(validation.data);

    return NextResponse.json(email, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Unable to generate negotiation email.';
    return NextResponse.json(
      { error: message },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
