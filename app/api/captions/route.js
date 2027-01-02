import { NextResponse } from 'next/server';
import { requireAccount } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// Extra caption lines / hashtags added by the admin (used by the smart caption generator)
export async function GET() {
  try {
    const { supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;
    const { data, error } = await supabase.from('caption_library').select('category, lang, kind, text').limit(2000);
    return NextResponse.json({ items: error ? [] : data || [] });
  } catch {
    return NextResponse.json({ items: [] });
  }
}
