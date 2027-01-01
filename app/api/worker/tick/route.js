import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase';
import { processQueue } from '@/lib/jobs';
import { getAppUser, getLinkedIds } from '@/lib/appUser';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Called by the open app every few seconds to move the user's queue forward
export async function POST() {
  try {
    const supabase = getSupabaseAdmin();
    const user = await getAppUser(supabase);
    if (!user) {
      return NextResponse.json({ error: 'Please login first.', loginRequired: true }, { status: 401 });
    }
    const ids = await getLinkedIds(supabase, user.id);
    if (!ids.length) return NextResponse.json({ error: 'Not connected' }, { status: 401 });

    const summary = await processQueue(supabase, { igUserIds: ids, limit: 3 });
    return NextResponse.json({ success: true, ...summary });
  } catch (err) {
    return NextResponse.json({ error: err.message || 'Server error' }, { status: 500 });
  }
}
