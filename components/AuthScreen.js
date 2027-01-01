'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Instagram,
  Loader2,
  Mail,
  X,
} from 'lucide-react';
import { getBrowserSupabase } from '@/lib/supabaseBrowser';

/** Finds the inbox website for an email address (Gmail, Outlook, Yahoo...). */
export function inboxFor(email) {
  const domain = String(email || '').split('@')[1]?.toLowerCase() || '';
  if (['gmail.com', 'googlemail.com'].includes(domain)) {
    return { name: 'Gmail', url: 'https://mail.google.com/mail/u/0/#inbox' };
  }
  if (/^(outlook|hotmail|live|msn)\./.test(domain)) {
    return { name: 'Outlook', url: 'https://outlook.live.com/mail/0/inbox' };
  }
  if (/^yahoo\./.test(domain) || domain === 'ymail.com') {
    return { name: 'Yahoo Mail', url: 'https://mail.yahoo.com/' };
  }
  if (['icloud.com', 'me.com', 'mac.com'].includes(domain)) {
    return { name: 'iCloud Mail', url: 'https://www.icloud.com/mail' };
  }
  if (['proton.me', 'protonmail.com'].includes(domain)) {
    return { name: 'Proton Mail', url: 'https://mail.proton.me/' };
  }
  if (/^zoho/.test(domain)) return { name: 'Zoho Mail', url: 'https://mail.zoho.com/' };
  if (domain === 'rediffmail.com') return { name: 'Rediffmail', url: 'https://mail.rediff.com/' };
  return { name: 'Email', url: 'https://mail.google.com/' };
}

function friendlyAuthError(error) {
  const msg = String(error?.message || error || '');
  const code = String(error?.code || '');
  if (/invalid login credentials/i.test(msg)) return 'Email or password is wrong. Please check and try again.';
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) return 'EMAIL_NOT_CONFIRMED';
  if (/already registered|already exists/i.test(msg)) return 'This email is already registered. Please Sign In.';
  if (/rate limit|too many|only request this after/i.test(msg))
    return 'Too many emails were sent. Please wait a few minutes and try again.';
  if (/provider is not enabled|unsupported provider/i.test(msg))
    return 'Google login is not switched on yet. Please use email and password for now.';
  if (/password should be at least|weak password/i.test(msg)) return 'Password must be at least 6 characters.';
  if (/invalid email|unable to validate email/i.test(msg)) return 'Please enter a valid email address.';
  if (/failed to fetch|network/i.test(msg)) return 'Network error — please check your internet and try again.';
  return msg || 'Something went wrong. Please try again.';
}

/** Small notification that drops in from the top of the screen. */
export function Toast({ toast, onClose }) {
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(onClose, toast.type === 'error' ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [toast, onClose]);

  if (!toast) return null;
  const isError = toast.type === 'error';
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
      <div
        role="status"
        className={`pointer-events-auto flex w-full max-w-md animate-fade-in items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-xl ${
          isError
            ? 'border-red-200 bg-red-50 text-red-700'
            : 'border-emerald-200 bg-emerald-50 text-emerald-800'
        }`}
      >
        {isError ? (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        )}
        <span className="min-w-0 flex-1 break-words">{toast.text}</span>
        <button onClick={onClose} className="opacity-60 hover:opacity-100" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

const inputClass =
  'w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm outline-none focus:border-pink-500';

function PasswordInput({ value, onChange, placeholder, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className={`${inputClass} pr-10`}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-zinc-500 hover:text-zinc-300"
        aria-label={show ? 'Hide password' : 'Show password'}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

/** Popup: "Check your email" with Go to Email + Resend. kind = 'signup' | 'reset' */
function EmailSentModal({ info, onClose, onResend, resending, cooldown }) {
  if (!info) return null;
  const inbox = inboxFor(info.email);
  const isReset = info.kind === 'reset';
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center">
      <div className="w-full max-w-sm animate-fade-in rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-pink-500/10">
          <Mail className="h-7 w-7 text-pink-400" />
        </div>
        <h3 className="mt-4 text-lg font-bold">Check your email</h3>
        <p className="mt-1.5 text-sm text-zinc-400">
          {isReset ? 'We sent a password reset link to' : 'We sent a confirmation link to'}
        </p>
        <p className="mt-0.5 break-all text-sm font-semibold text-zinc-100">{info.email}</p>
        <p className="mt-3 text-xs text-zinc-500">
          {isReset
            ? 'Open the email and tap the reset link to set a new password.'
            : 'Open the email and tap “Confirm your mail”. You will come back here already logged in.'}{' '}
          Also check the Spam / Promotions folder.
        </p>

        <a
          href={inbox.url}
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/20 hover:opacity-95"
        >
          <Mail className="h-4 w-4" />
          Go to {inbox.name}
        </a>

        {!isReset && (
          <button
            type="button"
            onClick={onResend}
            disabled={resending || cooldown > 0}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-60"
          >
            {resending && <Loader2 className="h-4 w-4 animate-spin" />}
            {cooldown > 0 ? `Resend email in ${cooldown}s` : 'Email not received? Resend'}
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-3 text-xs font-medium text-zinc-500 hover:text-zinc-300"
        >
          {isReset ? 'Close' : 'I have confirmed — Sign In'}
        </button>
      </div>
    </div>
  );
}

const STEPS = [
  ['Create your account', 'Tap Sign Up, enter your email and a password (or use Continue with Google).'],
  ['Confirm your email', 'Tap Go to Email, open our mail and press “Confirm your mail”. Google login skips this step.'],
  ['Sign In', 'Come back and sign in with the same email and password.'],
  ['Connect Instagram', 'Tap Connect Instagram Account and allow access. Your account stays saved to your login.'],
  ['Upload Reels', 'Pick one or many videos, write captions, choose Publish now or Schedule.'],
  ['Get your Reel links', 'Every published Reel link with views & likes stays in your list for 7 days.'],
];

export default function AuthScreen({ initialMessage }) {
  const [tab, setTab] = useState('signin'); // signin | signup
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(''); // '', 'form', 'google', 'reset'
  const [toast, setToast] = useState(initialMessage || null);
  const [emailSent, setEmailSent] = useState(null); // { email, kind }
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (initialMessage) setToast(initialMessage);
  }, [initialMessage]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const redirectTo = () => `${window.location.origin}/`;

  function showError(error) {
    setToast({ type: 'error', text: typeof error === 'string' ? error : friendlyAuthError(error) });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      showError('Please enter your email and password.');
      return;
    }
    if (tab === 'signup') {
      if (password.length < 6) return showError('Password must be at least 6 characters.');
      if (password !== confirm) return showError('Both passwords must be the same.');
    }

    setBusy('form');
    try {
      const supabase = getBrowserSupabase();
      if (tab === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { emailRedirectTo: redirectTo() },
        });
        if (error) {
          const text = friendlyAuthError(error);
          showError(text);
          if (/already registered/i.test(text)) setTab('signin');
          return;
        }
        if (data?.session) {
          setToast({ type: 'success', text: 'Account created! Welcome to Reelmaster m4u.' });
          return; // page switches to the app automatically
        }
        if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          showError('This email is already registered. Please Sign In.');
          setTab('signin');
          return;
        }
        setToast({ type: 'success', text: `Confirmation email sent to ${cleanEmail}` });
        setEmailSent({ email: cleanEmail, kind: 'signup' });
        setCooldown(60);
        setConfirm('');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) {
          const text = friendlyAuthError(error);
          if (text === 'EMAIL_NOT_CONFIRMED') {
            setToast({ type: 'error', text: 'Please confirm your email first. Check your inbox.' });
            setEmailSent({ email: cleanEmail, kind: 'signup' });
          } else {
            showError(text);
          }
          return;
        }
        setToast({ type: 'success', text: 'Logged in successfully!' });
      }
    } catch (err) {
      showError(err);
    } finally {
      setBusy('');
    }
  }

  async function handleGoogle() {
    setBusy('google');
    try {
      const { error } = await getBrowserSupabase().auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: redirectTo(), queryParams: { prompt: 'select_account' } },
      });
      if (error) {
        showError(error);
        setBusy('');
      }
      // On success the browser goes to Google, so keep the spinner
    } catch (err) {
      showError(err);
      setBusy('');
    }
  }

  async function handleForgot() {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      showError('Enter your email above first, then tap Forgot password.');
      return;
    }
    setBusy('reset');
    try {
      const { error } = await getBrowserSupabase().auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectTo(),
      });
      if (error) return showError(error);
      setToast({ type: 'success', text: `Password reset link sent to ${cleanEmail}` });
      setEmailSent({ email: cleanEmail, kind: 'reset' });
    } catch (err) {
      showError(err);
    } finally {
      setBusy('');
    }
  }

  async function handleResend() {
    if (!emailSent?.email) return;
    setResending(true);
    try {
      const { error } = await getBrowserSupabase().auth.resend({
        type: 'signup',
        email: emailSent.email,
        options: { emailRedirectTo: redirectTo() },
      });
      if (error) return showError(error);
      setToast({ type: 'success', text: `Confirmation email sent again to ${emailSent.email}` });
      setCooldown(60);
    } catch (err) {
      showError(err);
    } finally {
      setResending(false);
    }
  }

  function closeEmailSent() {
    const wasSignup = emailSent?.kind === 'signup';
    setEmailSent(null);
    if (wasSignup) setTab('signin');
  }

  return (
    <div className="min-h-screen bg-zinc-950 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))] text-zinc-100">
      <Toast toast={toast} onClose={() => setToast(null)} />
      <EmailSentModal
        info={emailSent}
        onClose={closeEmailSent}
        onResend={handleResend}
        resending={resending}
        cooldown={cooldown}
      />

      <div className="mx-auto w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 via-rose-500 to-orange-400 shadow-xl shadow-pink-500/20">
            <Instagram className="h-7 w-7 text-white" />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">Reelmaster m4u</h1>
          <p className="mt-1 text-sm text-zinc-400">Bulk Instagram Reels Publisher</p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-card">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-950 p-1">
            {[
              ['signin', 'Sign In'],
              ['signup', 'Sign Up'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-lg py-2 text-sm font-semibold transition ${
                  tab === key ? 'bg-zinc-900 text-pink-400 shadow-sm' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              autoComplete="email"
              inputMode="email"
              className={inputClass}
            />
            <PasswordInput
              value={password}
              onChange={setPassword}
              placeholder={tab === 'signup' ? 'Create password (min 6 characters)' : 'Password'}
              autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
            />
            {tab === 'signup' && (
              <PasswordInput
                value={confirm}
                onChange={setConfirm}
                placeholder="Confirm password"
                autoComplete="new-password"
              />
            )}

            {tab === 'signin' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleForgot}
                  disabled={busy === 'reset'}
                  className="inline-flex items-center gap-1 text-xs font-medium text-pink-400 hover:underline disabled:opacity-60"
                >
                  {busy === 'reset' && <Loader2 className="h-3 w-3 animate-spin" />}
                  Forgot password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={Boolean(busy)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/20 hover:opacity-95 disabled:opacity-60"
            >
              {busy === 'form' && <Loader2 className="h-4 w-4 animate-spin" />}
              {tab === 'signup' ? 'Create Account' : 'Sign In'}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[11px] font-medium text-zinc-500">
            <span className="h-px flex-1 bg-zinc-800" />
            OR
            <span className="h-px flex-1 bg-zinc-800" />
          </div>

          <button
            type="button"
            onClick={handleGoogle}
            disabled={Boolean(busy)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-60"
          >
            {busy === 'google' ? <Loader2 className="h-4 w-4 animate-spin text-gray-500" /> : <GoogleIcon />}
            Continue with Google
          </button>

          <p className="mt-4 text-center text-xs text-zinc-500">
            {tab === 'signin' ? 'New here? ' : 'Already have an account? '}
            <button
              type="button"
              onClick={() => setTab(tab === 'signin' ? 'signup' : 'signin')}
              className="font-semibold text-pink-400 hover:underline"
            >
              {tab === 'signin' ? 'Create an account' : 'Sign In'}
            </button>
          </p>
        </div>

        <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-card">
          <h2 className="text-sm font-bold">How it works — step by step</h2>
          <ol className="mt-3 space-y-3">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-orange-400 text-[11px] font-bold text-white">
                  {i + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="text-xs text-zinc-500">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <p className="mt-6 text-center text-xs text-zinc-500">
          <a href="/privacy" className="hover:text-zinc-300">Privacy Policy</a>
          <span className="mx-2">·</span>
          <a href="/data-deletion" className="hover:text-zinc-300">Data Deletion</a>
        </p>
      </div>
    </div>
  );
}

/** Shown after the user opens a password reset link. */
export function NewPasswordModal({ open, onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  async function save(e) {
    e.preventDefault();
    setError('');
    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (password !== confirm) return setError('Both passwords must be the same.');
    setBusy(true);
    try {
      const { error: err } = await getBrowserSupabase().auth.updateUser({ password });
      if (err) return setError(friendlyAuthError(err));
      setPassword('');
      setConfirm('');
      onDone(true);
    } catch (err) {
      setError(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center">
      <form
        onSubmit={save}
        className="w-full max-w-sm animate-fade-in space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl"
      >
        <h3 className="text-lg font-bold">Set a new password</h3>
        <PasswordInput value={password} onChange={setPassword} placeholder="New password" autoComplete="new-password" />
        <PasswordInput value={confirm} onChange={setConfirm} placeholder="Confirm new password" autoComplete="new-password" />
        {error && <p className="text-xs text-red-400">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Save new password
        </button>
        <button type="button" onClick={() => onDone(false)} className="w-full text-xs text-zinc-500 hover:text-zinc-300">
          Cancel
        </button>
      </form>
    </div>
  );
}
