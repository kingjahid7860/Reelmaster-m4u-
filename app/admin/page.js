'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Users, Video, Eye, Heart, MessageCircle, Crown, Ban, RefreshCw, AlertTriangle, HardDrive } from 'lucide-react';
import { adminApi, PageTitle, Card, Stat, Btn, Notice, Loading, BarChart, inr } from '@/components/admin/ui';

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { ok, data: d } = await adminApi('/api/admin/overview');
    setLoading(false);
    if (ok) setData(d);
    else setMsg({ type: 'error', text: d.error });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) return msg ? <Notice msg={msg} /> : <Loading />;
  const s = data.stats;
  const label = (day) => day.slice(8, 10) + '/' + day.slice(5, 7);
  const storagePct = Math.min(100, Math.round((data.storage.usedMB / Math.max(1, data.storage.limitMB)) * 100));

  return (
    <>
      <PageTitle title="Dashboard" subtitle="Your whole platform at a glance">
        <Btn onClick={load} loading={loading}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Btn>
      </PageTitle>
      <Notice msg={msg} onClose={() => setMsg(null)} />

      {(s.failedPosts > 0 || s.tokensExpiringSoon > 0 || storagePct >= 85) && (
        <div className="space-y-2">
          {s.failedPosts > 0 && (
            <Link href="/admin/reels?status=failed" className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-500">
              <AlertTriangle className="h-4 w-4" /> {s.failedPosts} reel(s) failed — open Reels to retry
            </Link>
          )}
          {s.tokensExpiringSoon > 0 && (
            <Link href="/admin/system" className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-600">
              <AlertTriangle className="h-4 w-4" /> {s.tokensExpiringSoon} Instagram login(s) expire within 7 days
            </Link>
          )}
          {storagePct >= 85 && (
            <Link href="/admin/system" className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-600">
              <HardDrive className="h-4 w-4" /> Storage {storagePct}% full
            </Link>
          )}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total users" value={s.totalUsers} icon={Users} />
        <Stat label="New today" value={s.newUsersToday} tone="text-sky-500" />
        <Stat label="Active today" value={s.activeToday} tone="text-emerald-500" />
        <Stat label="Blocked" value={s.blockedUsers} tone="text-red-500" icon={Ban} />
        <Stat label="Premium accounts" value={s.premiumAccounts} tone="text-amber-500" icon={Crown} />
        <Stat label="Instagram accounts" value={s.totalAccounts} />
        <Stat label="Revenue today" value={inr(s.revenueToday)} tone="text-emerald-500" />
        <Stat label="Revenue this month" value={inr(s.revenueThisMonth)} tone="text-emerald-500" />
      </section>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Published" value={s.publishedPosts} tone="text-emerald-500" icon={Video} />
        <Stat label="In queue" value={s.queuedPosts} tone="text-sky-500" />
        <Stat label="Failed" value={s.failedPosts} tone="text-red-500" />
        <Stat label="Total revenue" value={inr(s.revenueInr)} tone="text-emerald-500" />
        <Stat label="Views" value={Number(s.totalViews).toLocaleString('en-IN')} icon={Eye} />
        <Stat label="Likes" value={Number(s.totalLikes).toLocaleString('en-IN')} icon={Heart} />
        <Stat label="Comments" value={Number(s.totalComments).toLocaleString('en-IN')} icon={MessageCircle} />
        <Stat label="Storage used" value={`${data.storage.usedMB} / ${data.storage.limitMB} MB`} icon={HardDrive} />
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="New signups (14 days)">
          <BarChart data={data.series.map((d) => ({ label: label(d.day), value: d.signups }))} color="from-sky-500 to-sky-300" />
        </Card>
        <Card title="Reels uploaded (14 days)">
          <BarChart data={data.series.map((d) => ({ label: label(d.day), value: d.reels }))} />
        </Card>
        <Card title="Revenue (14 days)">
          <BarChart
            data={data.series.map((d) => ({ label: label(d.day), value: d.revenue }))}
            color="from-emerald-500 to-emerald-300"
            format={inr}
          />
        </Card>
      </div>
    </>
  );
}
