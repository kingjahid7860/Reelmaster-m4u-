import { NextResponse } from 'next/server';
import { getAdminEmail } from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const email = getAdminEmail();
    if (!email) return NextResponse.json({ loggedIn: false }, { status: 401 });
    return NextResponse.json({ loggedIn: true, email });
  } catch (err) {
    return NextResponse.json({ loggedIn: false, error: err.message }, { status: 500 });
  }
}
