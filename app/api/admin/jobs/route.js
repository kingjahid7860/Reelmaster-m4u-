import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';
import { failedJobsEnabled, listFailedJobs, adminRetryJob, adminDeleteJobs } from '@/lib/failedJobs';
import { poolSummary, registerTokens, refreshTokenPool } from '@/lib/tokenPool';
import { processFailedJobs } from '@/lib/retryQueue';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Admin → Jobs & Tokens: failed jobs (separate Supabase project) + token rotation pool
export async function GET(request) {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  const { searchParams } = new URL(request.url);
  const [jobs, pool] = await Promise.all([
    listFailedJobs({ status: searchParams.get('status') || '', jobType: searchParams.get('type') || '' }),
    poolSummary(supabase),
  ]);
  return NextResponse.json({ failedJobsEnabled: failedJobsEnabled(), ...jobs, pool });
}

/**
 * Body:
 *  { action: 'retry', id } | { action: 'delete', id } | { action: 'clear', status }
 *  { action: 'run_now' }                          → run the Auto-Retry Queue now
 *  { action: 'add_token', igUserId, token, label } → extra token for an account
 *  { action: 'token_status', id, status }          → active | invalid
 *  { action: 'token_delete', id }
 *  { action: 'refresh_tokens' }                    → generate fresh Page tokens now
 */
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const body = await readBody(request);
    let result = { success: true };

    switch (body.action) {
      case 'retry':
        await adminRetryJob(body.id);
        break;
      case 'delete':
        await adminDeleteJobs({ id: body.id });
        break;
      case 'clear':
        if (!['failed_permanently', 'pending', 'retrying'].includes(body.status)) throw new Error('Choose a status to clear.');
        await adminDeleteJobs({ status: body.status });
        break;
      case 'run_now':
        result.summary = await processFailedJobs(supabase, { limit: 20 });
        break;
      case 'add_token': {
        const igUserId = String(body.igUserId || '').trim();
        const token = String(body.token || '').trim();
        if (!/^\d{5,}$/.test(igUserId)) throw new Error('Instagram account ID is not valid.');
        if (token.length < 30) throw new Error('Token looks too short.');
        const { data: acc } = await supabase.from('instagram_accounts').select('ig_user_id, page_id').eq('ig_user_id', igUserId).maybeSingle();
        if (!acc) throw new Error('This Instagram account is not connected to Reelmaster.');
        const saved = await registerTokens(supabase, igUserId, [
          { token, kind: body.kind === 'page' ? 'page' : 'extra', pageId: acc.page_id, label: body.label || 'Admin token', addedBy: admin },
        ]);
        if (!saved) throw new Error('Could not save the token. Run supabase/upgrade-v2.sql first.');
        break;
      }
      case 'token_status': {
        if (!['active', 'invalid'].includes(body.status)) throw new Error('Status is not valid.');
        const { error } = await supabase
          .from('token_pool')
          .update({ status: body.status, cooldown_until: null, updated_at: new Date().toISOString() })
          .eq('id', body.id);
        if (error) throw new Error(error.message);
        break;
      }
      case 'token_delete': {
        const { error } = await supabase.from('token_pool').delete().eq('id', body.id);
        if (error) throw new Error(error.message);
        break;
      }
      case 'refresh_tokens':
        result.summary = await refreshTokenPool(supabase, { force: true });
        break;
      default:
        throw new Error('Unknown action.');
    }

    await logAdmin(supabase, admin, `jobs_${body.action}`, body.id || body.igUserId || null, { status: body.status || null });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
