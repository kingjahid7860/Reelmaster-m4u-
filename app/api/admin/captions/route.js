import { NextResponse } from 'next/server';
import { requireAdmin, readBody, logAdmin } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  const { data, error } = await supabase.from('caption_library').select('*').order('created_at', { ascending: false }).limit(2000);
  if (error) return NextResponse.json({ items: [], tableError: `${error.message} — run supabase/pro.sql` });
  return NextResponse.json({ items: data || [] });
}

// Body: { action: 'add', category, lang, kind, lines: "one per line" } or { action: 'delete', id }
export async function POST(request) {
  const { email: admin, supabase, errorResponse } = requireAdmin();
  if (errorResponse) return errorResponse;
  try {
    const body = await readBody(request);
    if (body.action === 'delete') {
      const { error } = await supabase.from('caption_library').delete().eq('id', body.id);
      if (error) throw new Error(error.message);
      return NextResponse.json({ success: true });
    }
    const category = String(body.category || '').trim().slice(0, 30);
    const lang = ['hindi', 'english', 'hinglish', 'all'].includes(body.lang) ? body.lang : 'hinglish';
    const kind = body.kind === 'hashtag' ? 'hashtag' : 'line';
    const lines = String(body.lines || '')
      .split(/\r?\n/)
      .flatMap((l) => (kind === 'hashtag' ? l.split(/[\s,]+/) : [l]))
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => (kind === 'hashtag' ? `#${l.replace(/^#+/, '')}` : l).slice(0, 300))
      .slice(0, 500);
    if (!category || !lines.length) throw new Error('Category and at least one line are required.');
    const { error } = await supabase.from('caption_library').insert(lines.map((text) => ({ category, lang, kind, text })));
    if (error) throw new Error(error.message);
    await logAdmin(supabase, admin, 'captions_add', category, { kind, lang, count: lines.length });
    return NextResponse.json({ success: true, added: lines.length });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
