import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';
import { getSettings, saveSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const settings = await getSettings(supabase, { fresh: true });
    const { error } = await supabase.from('app_settings').select('key').limit(1);
    return NextResponse.json({ settings, tableReady: !error, tableError: error?.message || null });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const body = await readBody(request);
    delete body.worker_last_run;
    const saved = await saveSettings(supabase, body);
    await logAdmin(supabase, admin, 'settings_update', null, saved);
    return NextResponse.json({ success: true, settings: await getSettings(supabase, { fresh: true }) });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
