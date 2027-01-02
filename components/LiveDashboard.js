'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  Grid3x3,
  Eye,
  Radio,
  Heart,
  MessageCircle,
  Sparkles,
  Lock,
  RefreshCw,
  Crown,
  Loader2,
} from 'lucide-react';
import { api, formatNum } from '@/lib/client';

function Tile({ icon: Icon, label, value, tone = 'text-zinc-300', sub }) {
  return (
    <div className="min-w-0 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
      <p className="flex items-center gap-1 text-xs text-zinc-400">
        <Icon className={`h-3.5 w-3.5 ${tone}`} /> {label}
      </p>
      <p className="mt-1 truncate text-xl font-bold">{value}</p>
      {sub && <p className="truncate text-[11px] text-zinc-500">{sub}</p>}
    </div>
  );
}

/**
 * Live Instagram dashboard: followers + total posts for everyone,
 * 28-day reach / views / interactions for premium accounts.
 * The post count goes +1 the moment a reel is published.
 */
export default function LiveDashboard({ account, posts, plan }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [extraPosts, setExtraPosts] = useState(0);
  const lastPublished = useRef(null);

  const published = posts.filter((p) => p.status === 'published');
  const publishedCount = published.length;
  const appViews = published.reduce((s, p) => s + Number(p.views_count || 0), 0);
  const appReach = published.reduce((s, p) => s + Number(p.reach_count || 0), 0);
  const appLikes = published.reduce((s, p) => s + Number(p.likes_count || 0), 0);
  const appComments = published.reduce((s, p) => s + Number(p.comments_count || 0), 0);

  const load = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    const { ok, data: d } = await api(`/api/insights${force ? '?force=1' : ''}`);
    if (ok) {
      setData(d);
      setExtraPosts(0);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    setLoading(true);
    lastPublished.current = null;
    load(false);
  }, [account.ig_user_id, load]);

  // New reel published → +1 right away, then confirm with the server
  useEffect(() => {
    if (lastPublished.current === null) {
      lastPublished.current = publishedCount;
      return undefined;
    }
    const diff = publishedCount - lastPublished.current;
    lastPublished.current = publishedCount;
    if (diff <= 0) return undefined;
    setExtraPosts((x) => x + diff);
    const t = setTimeout(() => load(false), 4000);
    return () => clearTimeout(t);
  }, [publishedCount, load]);

  const premium = Boolean(plan?.features?.liveInsights);
  const profile = data?.profile;
  const insights = data?.insights || {};
  const followers = profile ? formatNum(profile.followers) : '—';
  const mediaCount = profile ? formatNum(Number(profile.mediaCount || 0) + extraPosts) : '—';

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {profile?.picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.picture} alt="" className="h-8 w-8 shrink-0 rounded-full border border-zinc-700 object-cover" />
          ) : null}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-pink-400">@{profile?.username || account.ig_username}</p>
            <p className="flex items-center gap-1 text-[11px] text-zinc-500">
              <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Live Instagram stats
              {data?.syncedAt ? ` · ${new Date(data.syncedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => load(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-60"
        >
          {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Refresh
        </button>
      </div>

      {data?.error && !profile?.followers && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Live stats abhi load nahi hue: {data.error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile icon={Users} label="Followers" value={loading ? '…' : followers} tone="text-pink-400" />
        <Tile icon={Grid3x3} label="Total posts" value={loading ? '…' : mediaCount} tone="text-orange-300" />
        <Tile icon={Eye} label="App reel views" value={formatNum(appViews)} sub={`${publishedCount} reels · reach ${formatNum(appReach)}`} />
        <Tile
          icon={MessageCircle}
          label="App likes · comments"
          value={`${formatNum(appLikes)} · ${formatNum(appComments)}`}
          tone="text-sky-400"
        />
      </div>

      {/* 28-day account insights (premium) */}
      <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="h-4 w-4 text-amber-300" /> Account insights · last 28 days
          </p>
          {premium && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
              <Crown className="h-3 w-3" /> PRO
            </span>
          )}
        </div>
        <div className={`grid grid-cols-2 gap-2 sm:grid-cols-4 ${premium ? '' : 'pointer-events-none select-none blur-[3px]'}`}>
          {[
            [Radio, 'Reach', insights.reach],
            [Eye, 'Views', insights.views],
            [Users, 'Accounts engaged', insights.accounts_engaged],
            [Heart, 'Interactions', insights.total_interactions],
          ].map(([Icon, label, value]) => (
            <div key={label} className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
              <p className="flex items-center gap-1 text-[11px] text-zinc-500">
                <Icon className="h-3.5 w-3.5" /> {label}
              </p>
              <p className="mt-1 truncate text-lg font-bold">
                {premium ? (loading ? '…' : value === undefined || value === null ? '—' : formatNum(value)) : '12.4K'}
              </p>
            </div>
          ))}
        </div>
        {!premium && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-zinc-950/60 p-4 text-center">
            <Lock className="h-5 w-5 text-amber-300" />
            <p className="text-xs text-zinc-300">Reach, views aur interactions Premium mein unlock hote hain.</p>
            <Link
              href="/premium"
              className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-3 py-1.5 text-xs font-bold text-white"
            >
              <Crown className="h-3.5 w-3.5" /> Go Premium
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
