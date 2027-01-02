'use client';

import { useMemo } from 'react';
import { BarChart3, Clock, Eye, Heart, MessageCircle, Share2, Bookmark, TrendingUp } from 'lucide-react';
import { formatNum } from '@/lib/client';

function hourLabel(h) {
  const suffix = h < 12 ? 'AM' : 'PM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr} ${suffix}`;
}

export default function Analytics({ posts }) {
  const data = useMemo(() => {
    const published = posts.filter((p) => p.status === 'published');
    const sum = (k) => published.reduce((s, p) => s + Number(p[k] || 0), 0);
    const views = sum('views_count');
    const likes = sum('likes_count');
    const comments = sum('comments_count');
    const shares = sum('shares_count');
    const saves = sum('saves_count');
    const engagement = views > 0 ? ((likes + comments + shares + saves) / views) * 100 : 0;

    // Views per day (last 7 days)
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      days.push({ key: d.toDateString(), label: d.toLocaleDateString(undefined, { weekday: 'short' }), views: 0, reels: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    published.forEach((p) => {
      const d = new Date(p.published_at || p.created_at);
      d.setHours(0, 0, 0, 0);
      const bucket = dayMap.get(d.toDateString());
      if (bucket) {
        bucket.views += Number(p.views_count || 0);
        bucket.reels += 1;
      }
    });
    const maxDay = Math.max(1, ...days.map((d) => d.views));

    // Best posting hour: average views by hour of publishing
    const hours = new Map();
    published.forEach((p) => {
      const h = new Date(p.published_at || p.created_at).getHours();
      const entry = hours.get(h) || { total: 0, count: 0 };
      entry.total += Number(p.views_count || 0);
      entry.count += 1;
      hours.set(h, entry);
    });
    let bestHour = null;
    let bestAvg = -1;
    hours.forEach((v, h) => {
      const avg = v.total / v.count;
      if (avg > bestAvg) {
        bestAvg = avg;
        bestHour = h;
      }
    });

    const top = [...published]
      .sort((a, b) => Number(b.views_count || 0) - Number(a.views_count || 0))
      .slice(0, 5);
    const maxTop = Math.max(1, ...top.map((p) => Number(p.views_count || 0)));

    return {
      count: published.length,
      views,
      likes,
      comments,
      shares,
      saves,
      engagement,
      days,
      maxDay,
      bestHour,
      bestAvg,
      top,
      maxTop,
    };
  }, [posts]);

  if (data.count === 0) {
    return (
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <BarChart3 className="h-5 w-5 text-pink-400" /> Analytics
        </h2>
        <p className="mt-2 text-sm text-zinc-500">
          Reels publish होने के बाद यहाँ views, likes, best posting time और top reels दिखेंगे।
        </p>
      </section>
    );
  }

  const tiles = [
    { label: 'Views', value: data.views, icon: Eye, color: 'text-zinc-300' },
    { label: 'Likes', value: data.likes, icon: Heart, color: 'text-pink-400' },
    { label: 'Comments', value: data.comments, icon: MessageCircle, color: 'text-sky-400' },
    { label: 'Shares', value: data.shares, icon: Share2, color: 'text-emerald-400' },
    { label: 'Saves', value: data.saves, icon: Bookmark, color: 'text-amber-300' },
  ];

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <BarChart3 className="h-5 w-5 text-pink-400" /> Analytics
        </h2>
        <span className="text-xs text-zinc-500">{data.count} published reels · last 7 days</span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.label} className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <p className="flex items-center gap-1 text-[11px] text-zinc-500">
              <t.icon className={`h-3.5 w-3.5 ${t.color}`} /> {t.label}
            </p>
            <p className="mt-1 truncate text-lg font-bold">{formatNum(t.value)}</p>
          </div>
        ))}
        <div className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
          <p className="flex items-center gap-1 text-[11px] text-zinc-500">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" /> Engagement
          </p>
          <p className="mt-1 text-lg font-bold">{data.engagement.toFixed(1)}%</p>
        </div>
      </div>

      <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
          <p className="mb-3 text-xs font-semibold text-zinc-300">Views by publish day</p>
          <div className="flex h-36 items-end gap-1 sm:gap-2">
            {data.days.map((d) => (
              <div key={d.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span className="text-[10px] text-zinc-500">{d.views ? formatNum(d.views) : ''}</span>
                <div
                  className="w-full rounded-t-md bg-gradient-to-t from-pink-500 to-orange-400"
                  style={{ height: `${Math.max(3, (d.views / data.maxDay) * 100)}%`, opacity: d.views ? 1 : 0.2 }}
                  title={`${d.reels} reels · ${d.views} views`}
                />
                <span className="text-[10px] text-zinc-500">{d.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
          <p className="mb-3 text-xs font-semibold text-zinc-300">Top reels</p>
          <div className="space-y-2.5">
            {data.top.map((p) => (
              <a
                key={p.id}
                href={p.permalink || undefined}
                target="_blank"
                rel="noreferrer"
                className="block min-w-0"
              >
                <div className="flex min-w-0 items-start justify-between gap-2 text-[11px]">
                  <span className="line-clamp-2 min-w-0 flex-1 break-words text-zinc-300 [overflow-wrap:anywhere]">
                    {p.caption || '(No caption)'}
                  </span>
                  <span className="shrink-0 font-semibold">{formatNum(p.views_count)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-pink-500 to-orange-400"
                    style={{ width: `${Math.max(2, (Number(p.views_count || 0) / data.maxTop) * 100)}%` }}
                  />
                </div>
              </a>
            ))}
          </div>
          {data.bestHour !== null && (
            <div className="mt-4 flex items-start gap-2 rounded-lg bg-pink-500/10 px-3 py-2 text-xs text-pink-300">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 break-words">
                Best posting time so far: <strong>{hourLabel(data.bestHour)}</strong>{' '}
                <span className="text-zinc-500">(~{formatNum(Math.round(data.bestAvg))} views avg)</span>
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
