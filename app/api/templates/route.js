import { NextResponse } from 'next/server';
import { requireAccount, readJson } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const { data, error } = await supabase
      .from('caption_templates')
      .select('id, name, text, kind, created_at')
      .eq('ig_user_id', account.ig_user_id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) return NextResponse.json({ error: error.message, templates: [] }, { status: 500 });
    return NextResponse.json({ templates: data || [] });
  } catch (err) {
    return NextResponse.json({ error: err.message, templates: [] }, { status: 500 });
  }
}

// Body: { name, text, kind: 'caption' | 'hashtags' }
export async function POST(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const body = await readJson(request);
    const name = String(body.name || '').trim().slice(0, 60);
    const text = String(body.text || '').trim().slice(0, 2200);
    const kind = body.kind === 'hashtags' ? 'hashtags' : 'caption';

    if (!name || !text) {
      return NextResponse.json({ error: 'Name and text are required.' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('caption_templates')
      .insert({ ig_user_id: account.ig_user_id, name, text, kind })
      .select('id, name, text, kind, created_at')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ template: data });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { account, supabase, errorResponse } = await requireAccount();
    if (errorResponse) return errorResponse;

    const id = new URL(request.url).searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const { error } = await supabase
      .from('caption_templates')
      .delete()
      .eq('id', id)
      .eq('ig_user_id', account.ig_user_id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
