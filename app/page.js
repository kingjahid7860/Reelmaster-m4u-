'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Instagram,
  Plus,
  Trash2,
  Upload,
  RefreshCw,
  Copy,
  Check,
  ExternalLink,
  Eye,
  Heart,
  MessageCircle,
  LogOut,
  AlertCircle,
  Loader2,
  Film,
} from 'lucide-react';
import { getSupabasePublic } from '@/lib/supabase';

function createEmptyUrlItem() {
  return {
    id: crypto.randomUUID(),
    file: null,
    fileName: '',
    videoUrl: '',
    caption: '',
    status: 'idle',
    error: '',
    permalink: '',
  };
}

export default function HomePage() {
  const [loadingMe, setLoadingMe] = useState(true);
  const [account, setAccount] = useState(null);
  const [banner, setBanner] = useState(null);

  const [queue, setQueue] = useState([]);
  const [publishing, setPublishing] = useState(false);

  const [posts, setPosts] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  async function loadAccount() {
    setLoadingMe(true);
    try {
      const res = await fetch('/api/me');
      const data = await res.json();
      if (data.connected && data.account) {
        setAccount(data.account);
        await loadPosts(false);
      } else {
        setAccount(null);
        setPosts([]);
      }
    } catch {
      setAccount(null);
    } finally {
      setLoadingMe(false);
    }
  }

  async function loadPosts(sync = false) {
    if (sync) setSyncing(true);
    try {
      const res = await fetch(sync ? '/api/reels?sync=1' : '/api/reels');
      const data = await res.json();
      if (Array.isArray(data.posts)) {
        setPosts(data.posts);
      }
    } catch {
      // Ignore transient error
    } finally {
      if (sync) setSyncing(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('error');
    const connected = params.get('connected');

    if (err) {
      setBanner({ type: 'error', text: err });
      window.history.replaceState({}, '', '/');
    } else if (connected) {
      setBanner({ type: 'success', text: 'Instagram account connected successfully!' });
      window.history.replaceState({}, '', '/');
    }

    loadAccount();
  }, []);

  function handleGallerySelect(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const newItems = files.map((file) => ({
      id: crypto.randomUUID(),
      file,
      fileName: file.name,
      videoUrl: '',
      caption: '',
      status: 'idle',
      error: '',
      permalink: '',
    }));

    setQueue((prev) => [...prev, ...newItems]);
    e.target.value = '';
  }

  function addUrlRow() {
    setQueue((prev) => [...prev, createEmptyUrlItem()]);
  }

  function removeRow(id) {
    setQueue((prev) => prev.filter((i) => i.id !== id));
  }

  function updateRow(id, field, value) {
    setQueue((prev) => prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
  }

  async function uploadFileToSupabase(file) {
    const supabase = getSupabasePublic();
    const ext = (file.name.split('.').pop() || 'mp4').replace(/[^a-zA-Z0-9]/g, '');
    const filePath = `${account?.ig_user_id || 'user'}/${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('reels')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type || 'video/mp4',
      });

    if (uploadError) {
      throw new Error(
        uploadError.message || 'Video upload failed. Check Supabase "reels" bucket.'
      );
    }

    const { data } = supabase.storage.from('reels').getPublicUrl(filePath);
    if (!data?.publicUrl) {
      throw new Error('Could not generate public video URL.');
    }

    return data.publicUrl;
  }

  async function handlePublishAll() {
    const validItems = queue.filter((i) => i.file || i.videoUrl.trim());
    if (!validItems.length) {
      setBanner({
        type: 'error',
        text: 'Select videos from your gallery or add a video URL first.',
      });
      return;
    }

    setPublishing(true);
    setBanner(null);

    for (const item of validItems) {
      try {
        let finalVideoUrl = item.videoUrl.trim();

        if (item.file && !finalVideoUrl) {
          setQueue((prev) =>
            prev.map((q) => (q.id === item.id ? { ...q, status: 'uploading', error: '' } : q))
          );
          finalVideoUrl = await uploadFileToSupabase(item.file);
          updateRow(item.id, 'videoUrl', finalVideoUrl);
        }

        setQueue((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, status: 'publishing', error: '' } : q))
        );

        const res = await fetch('/api/reels/publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoUrl: finalVideoUrl,
            caption: item.caption.trim(),
          }),
        });
        const data = await res.json();

        if (!res.ok || data.error) {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: 'failed', error: data.error || 'Publish failed.' }
                : q
            )
          );
          continue;
        }

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: data.status || 'published',
                  permalink: data.post?.permalink || '',
                }
              : q
          )
        );
      } catch (err) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: 'failed', error: err.message } : q
          )
        );
      }
    }

    await loadPosts(false);
    setPublishing(false);
  }

  async function handleDisconnect() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setAccount(null);
    setPosts([]);
    setBanner({ type: 'success', text: 'Instagram account disconnected.' });
  }

  async function copyText(key, text) {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  }

  const allLinks = posts
    .filter((p) => p.permalink)
    .map((p) => p.permalink)
    .join('\n');

  const totalViews = posts.reduce((sum, p) => sum + Number(p.views_count || 0), 0);
  const totalLikes = posts.reduce((sum, p) => sum + Number(p.likes_count || 0), 0);
  const totalComments = posts.reduce((sum, p) => sum + Number(p.comments_count || 0), 0);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500 via-rose-500 to-orange-400">
              <Instagram className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight">Reelmaster m4u</h1>
              <p className="text-xs text-zinc-400">Bulk Instagram Reels Publisher</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {account ? (
              <button
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-red-500/40 hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                Disconnect
              </button>
            ) : (
              <a
                href="/api/auth/instagram"
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-pink-500 to-orange-400 px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95"
              >
                <Instagram className="h-3.5 w-3.5" />
                Connect Instagram
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        {banner && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
              banner.type === 'error'
                ? 'border-red-500/30 bg-red-500/10 text-red-200'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
        )}

        {loadingMe ? (
          <div className="flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900/60 py-16">
            <Loader2 className="h-6 w-6 animate-spin text-pink-400" />
          </div>
        ) : !account ? (
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 px-6 py-14 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 via-rose-500 to-orange-400">
              <Instagram className="h-7 w-7 text-white" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight">
              Connect Instagram in One Click
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
              Upload multiple Reels directly from your gallery with custom captions, get
              every published Reel link automatically, and track views, likes & comments
              only for Reels uploaded through Reelmaster m4u.
            </p>
            <a
              href="/api/auth/instagram"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-500/20 hover:opacity-95"
            >
              <Instagram className="h-4 w-4" />
              Connect Instagram Account
            </a>
          </section>
        ) : (
          <>
            <section className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="text-xs text-zinc-400">Connected Account</p>
                <p className="mt-1 truncate text-base font-semibold text-pink-400">
                  @{account.ig_username}
                </p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="text-xs text-zinc-400">App Views</p>
                <p className="mt-1 text-xl font-bold">{totalViews.toLocaleString()}</p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="text-xs text-zinc-400">App Likes</p>
                <p className="mt-1 text-xl font-bold">{totalLikes.toLocaleString()}</p>
              </div>
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                <p className="text-xs text-zinc-400">App Comments</p>
                <p className="mt-1 text-xl font-bold">{totalComments.toLocaleString()}</p>
              </div>
            </section>

            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Bulk Reels Uploader</h2>
                  <p className="text-xs text-zinc-400">
                    Select multiple videos from your phone gallery or paste public MP4 URLs.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-pink-500/20 px-3 py-1.5 text-xs font-medium text-pink-300 ring-1 ring-pink-500/40 hover:bg-pink-500/30">
                    <Film className="h-3.5 w-3.5" />
                    Select From Gallery
                    <input
                      type="file"
                      accept="video/mp4,video/quicktime,video/*"
                      multiple
                      disabled={publishing}
                      onChange={handleGallerySelect}
                      className="hidden"
                    />
                  </label>
                  <button
                    onClick={addUrlRow}
                    disabled={publishing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add URL
                  </button>
                </div>
              </div>

              {queue.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 py-10 text-center text-xs text-zinc-500">
                  Tap <strong>Select From Gallery</strong> to choose multiple Reel videos at once.
                </div>
              ) : (
                <div className="space-y-3">
                  {queue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="truncate text-xs font-medium text-zinc-300">
                          Reel #{idx + 1} {item.fileName ? `— ${item.fileName}` : ''}
                        </span>
                        <div className="flex items-center gap-2">
                          {item.status !== 'idle' && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                item.status === 'published'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : item.status === 'failed'
                                  ? 'bg-red-500/15 text-red-300'
                                  : 'bg-amber-500/15 text-amber-300'
                              }`}
                            >
                              {item.status}
                            </span>
                          )}
                          <button
                            onClick={() => removeRow(item.id)}
                            disabled={publishing}
                            className="text-zinc-500 hover:text-red-400 disabled:opacity-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        {item.file ? (
                          <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-300">
                            <Film className="h-4 w-4 shrink-0 text-pink-400" />
                            <span className="truncate">{item.fileName}</span>
                          </div>
                        ) : (
                          <input
                            type="url"
                            value={item.videoUrl}
                            onChange={(e) => updateRow(item.id, 'videoUrl', e.target.value)}
                            placeholder="https://example.com/reel-video.mp4"
                            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-pink-500"
                          />
                        )}
                        <input
                          type="text"
                          value={item.caption}
                          onChange={(e) => updateRow(item.id, 'caption', e.target.value)}
                          placeholder="Write your caption & #hashtags..."
                          className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-pink-500"
                        />
                      </div>

                      {item.error && (
                        <p className="mt-2 text-xs text-red-400">{item.error}</p>
                      )}

                      {item.permalink && (
                        <div className="mt-2 flex items-center gap-2 text-xs text-emerald-400">
                          <a
                            href={item.permalink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 underline"
                          >
                            {item.permalink}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <button
                            onClick={() => copyText(item.id, item.permalink)}
                            className="rounded border border-zinc-700 px-1.5 py-0.5 text-zinc-200 hover:bg-zinc-800"
                          >
                            {copiedKey === item.id ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {queue.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    onClick={handlePublishAll}
                    disabled={publishing}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-400 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {publishing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    {publishing ? 'Uploading & Publishing...' : 'Publish All Reels'}
                  </button>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">
                    App-Uploaded Reels & Analytics
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Only Reels uploaded through Reelmaster m4u are tracked here.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {allLinks && (
                    <button
                      onClick={() => copyText('all', allLinks)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700"
                    >
                      {copiedKey === 'all' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy All Links
                    </button>
                  )}
                  <button
                    onClick={() => loadPosts(true)}
                    disabled={syncing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium hover:bg-zinc-700 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    Refresh Stats
                  </button>
                </div>
              </div>

              {posts.length === 0 ? (
                <p className="rounded-xl border border-dashed border-zinc-800 py-10 text-center text-sm text-zinc-500">
                  No Reels published from Reelmaster m4u yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {posts.map((post) => (
                    <div
                      key={post.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/80 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              post.status === 'published'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : post.status === 'failed'
                                ? 'bg-red-500/15 text-red-300'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {post.status}
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {new Date(post.created_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="truncate text-sm text-zinc-200">
                          {post.caption || '(No caption)'}
                        </p>
                        {post.permalink && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <a
                              href={post.permalink}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 truncate text-xs text-pink-400 hover:underline"
                            >
                              {post.permalink}
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                            <button
                              onClick={() => copyText(`p-${post.id}`, post.permalink)}
                              className="rounded border border-zinc-700 px-1.5 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
                            >
                              {copiedKey === `p-${post.id}` ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-4 text-xs text-zinc-300">
                        <span className="inline-flex items-center gap-1">
                          <Eye className="h-3.5 w-3.5 text-zinc-400" />
                          {Number(post.views_count || 0).toLocaleString()}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Heart className="h-3.5 w-3.5 text-pink-400" />
                          {Number(post.likes_count || 0).toLocaleString()}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MessageCircle className="h-3.5 w-3.5 text-sky-400" />
                          {Number(post.comments_count || 0).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-zinc-900 py-6 text-center text-xs text-zinc-500">
        <div className="flex items-center justify-center gap-4">
          <Link href="/privacy" className="hover:text-zinc-300">
            Privacy Policy
          </Link>
          <Link href="/data-deletion" className="hover:text-zinc-300">
            Data Deletion
          </Link>
        </div>
      </footer>
    </div>
  );
}
