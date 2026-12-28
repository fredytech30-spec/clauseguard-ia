import { handleAnalyzeStreamPost } from '@/lib/services/audit-stream-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return handleAnalyzeStreamPost(request);
}
