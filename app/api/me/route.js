import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const cookieStore = cookies();
    const igUserId = cookieStore.get('rm_ig_user_id')?.value;

    if (!igUserId) {
      return NextResponse.json({ connected: false, account: null });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('instagram_accounts')
      .select('id, ig_user_id, ig_username, token_expires_at, updated_at')
      .eq('ig_user_id', igUserId)
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json({ connected: false, account: null });
    }

    return NextResponse.json({ connected: true, account: data });
  } catch (err) {
    return NextResponse.json(
      { connected: false, account: null, error: err.message },
      { status: 500 }
    );
  }
}
