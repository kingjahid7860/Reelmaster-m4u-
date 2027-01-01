import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase';

export const ADMIN_COOKIE = 'rm_admin';
const MAX_AGE = 60 * 60 * 12; // 12 hours

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('Missing SESSION_SECRET environment variable (minimum 16 characters).');
  return `admin:${s}`;
}

function sign(payload) {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function allowedAdminEmail() {
  return (process.env.ADMIN_EMAIL || 'kingjahid0786@gmail.com').trim().toLowerCase();
}

/** Checks Gmail + password, or a Google login token. Returns the admin email or throws. */
export async function verifyAdminLogin({ email, password, googleToken }) {
  const allowed = allowedAdminEmail();
  if (googleToken) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.auth.getUser(googleToken);
    const user = data?.user;
    if (error || !user) throw Object.assign(new Error('Google session expired. Please sign in again.'), { status: 401 });
    const userEmail = String(user.email || '').trim().toLowerCase();
    const usedGoogle =
      user.app_metadata?.provider === 'google' || (user.identities || []).some((i) => i.provider === 'google');
    if (!usedGoogle || !user.email_confirmed_at || userEmail !== allowed) {
      throw Object.assign(new Error('This Google account is not allowed to open the admin panel.'), { status: 403 });
    }
    return userEmail;
  }
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const e = String(email || '').trim().toLowerCase();
  if (!adminPassword || e !== allowed || !safeEqual(String(password || ''), adminPassword)) {
    throw Object.assign(new Error('Invalid admin email or password.'), { status: 401 });
  }
  return e;
}

export function setAdminCookie(response, email) {
  const payload = Buffer.from(JSON.stringify({ email, exp: Date.now() + MAX_AGE * 1000 })).toString('base64url');
  response.cookies.set(ADMIN_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
  return response;
}

export function clearAdminCookie(response) {
  response.cookies.delete(ADMIN_COOKIE);
  return response;
}

/** Returns the logged-in admin email, or null. */
export function getAdminEmail() {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  try {
    if (!safeEqual(sign(payload), signature)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || data.exp < Date.now()) return null;
    if (String(data.email).toLowerCase() !== allowedAdminEmail()) return null;
    return data.email;
  } catch {
    return null;
  }
}

/** Use at the top of every admin API route. */
export function requireAdmin() {
  let email = null;
  try {
    email = getAdminEmail();
  } catch (err) {
    return { errorResponse: NextResponse.json({ error: err.message }, { status: 500 }) };
  }
  if (!email) {
    return {
      errorResponse: NextResponse.json({ error: 'Admin login required.', adminLoginRequired: true }, { status: 401 }),
    };
  }
  let supabase;
  try {
    supabase = getSupabaseAdmin();
  } catch (err) {
    return { errorResponse: NextResponse.json({ error: err.message }, { status: 500 }) };
  }
  return { email, supabase };
}

/** Saves an entry in the admin activity log (never throws). */
export async function logAdmin(supabase, adminEmail, action, target, details) {
  try {
    await supabase.from('admin_logs').insert({
      admin_email: adminEmail,
      action,
      target: target ? String(target) : null,
      details: details || null,
    });
  } catch {
    // ignore
  }
}

/** All website users from Supabase Auth (up to 10,000). */
export async function listAllAuthUsers(supabase) {
  let users = [];
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) break;
    const batch = data?.users || [];
    users = users.concat(batch);
    if (batch.length < 1000) break;
  }
  return users;
}

export function providersOf(u) {
  const list = [...new Set([...(u.app_metadata?.providers || []), ...(u.identities || []).map((i) => i.provider)])];
  return list.length ? list : ['email'];
}

export async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
