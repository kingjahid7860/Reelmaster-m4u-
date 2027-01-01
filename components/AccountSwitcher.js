'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, LogOut, Plus } from 'lucide-react';

function Avatar({ account, size = 'h-7 w-7' }) {
  if (account?.profile_picture_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={account.profile_picture_url}
        alt=""
        className={`${size} shrink-0 rounded-full object-cover ring-2 ring-pink-500/50`}
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <div
      className={`${size} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-orange-400 text-[11px] font-bold text-white`}
    >
      {(account?.ig_username || '?').slice(0, 1).toUpperCase()}
    </div>
  );
}

export default function AccountSwitcher({ account, accounts, onSwitch, onDisconnect }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function close(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 pl-1 pr-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
      >
        <Avatar account={account} size="h-6 w-6" />
        <span className="hidden max-w-[110px] truncate sm:inline">@{account.ig_username}</span>
        <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-2 w-64 animate-fade-in overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 shadow-2xl">
          <p className="px-3 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-zinc-500">
            Instagram accounts
          </p>
          <div className="max-h-64 overflow-y-auto py-1">
            {accounts.map((a) => (
              <button
                key={a.ig_user_id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  if (a.ig_user_id !== account.ig_user_id) onSwitch(a.ig_user_id);
                }}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-zinc-800"
              >
                <Avatar account={a} />
                <span className="min-w-0 flex-1 truncate">@{a.ig_username}</span>
                {a.ig_user_id === account.ig_user_id && <Check className="h-4 w-4 text-pink-400" />}
              </button>
            ))}
          </div>
          <div className="border-t border-zinc-800 p-1">
            <a
              href="/api/auth/instagram"
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800"
            >
              <Plus className="h-4 w-4" /> Add another account
            </a>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onDisconnect(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-300 hover:bg-red-500/10"
            >
              <LogOut className="h-4 w-4" /> Disconnect @{account.ig_username}
            </button>
            {accounts.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onDisconnect(true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-zinc-500 hover:bg-zinc-800"
              >
                Disconnect all accounts
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export { Avatar };
