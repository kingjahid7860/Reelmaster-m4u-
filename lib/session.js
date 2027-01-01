import crypto from 'crypto';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'rm_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function getSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('Missing SESSION_SECRET environment variable (minimum 16 characters).');
  }
  return secret;
}

function sign(payload) {
  return crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
}

export function encodeSession(data) {
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function decodeSession(token) {
  if (!token || typeof token !== 'string') return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;

  let expected;
  try {
    expected = sign(payload);
  } catch {
    return null;
  }

  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!Array.isArray(data.accounts) || data.accounts.length === 0) return null;
    const accounts = [...new Set(data.accounts.map(String))];
    const active = accounts.includes(String(data.active)) ? String(data.active) : accounts[0];
    return { accounts, active };
  } catch {
    return null;
  }
}

export function getSession() {
  const token = cookies().get(SESSION_COOKIE)?.value;
  return decodeSession(token);
}

export function setSessionCookie(response, session) {
  response.cookies.set(SESSION_COOKIE, encodeSession(session), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
  // Remove the old insecure cookie from previous versions
  response.cookies.delete('rm_ig_user_id');
  return response;
}

export function clearSessionCookie(response) {
  response.cookies.delete(SESSION_COOKIE);
  response.cookies.delete('rm_ig_user_id');
  return response;
}
