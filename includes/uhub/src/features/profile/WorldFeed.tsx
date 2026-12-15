// 13.044: a poster's name opens their buttons (View Profile · Add Friend · Direct Message · Block · Report this post);
// posts from people this member blocked are hidden.
// 13.055 (Salem, questions K + L): signed-in members only for now ("Log-in to: View & Use"; Optional Quest 115 may open it again).
// Every post has green 👍 / 👎 and replies; clicking a post opens its menu (Reply · 👍 · 👎 · Block · Report). 5 more 👎 than 👍
// hides a post until clicked, 10 sends an automatic report, 30 deletes it (server: community-votes.ts).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import { useAuth } from '../../hooks/useAuth';
import PersonActions, { menuGhost } from '../friends/PersonActions';
import { BLOCKS_CHANGED_EVENT } from '../friends/friends-api';
import MainUhubFeatureV001ForUserProfileModal from './MainUhubFeatureV001ForUserProfileModal';
import GreenThumbs, { HiddenByVotes, isHiddenByVotes } from '../../components/GreenThumbs';
import { Reply } from 'lucide-react';
import { useSiteSettings } from '../../lib/site-settings'; // 13.060 (Salem A)

interface WorldPost {
  id: number;
  userId: number;
  username: string;
  content: string;
  createdAt: string | null;
  upvotes?: number;
  downvotes?: number;
  myVote?: number;
  replies?: number;
}

interface WorldReply { id: number; user_id: number | null; username: string | null; content: string; created_at: string | null }

/** 13.055: one post's replies (opened on demand) and the box to write one. */
function PostReplies({ post, onCount }: { post: WorldPost; onCount: (n: number) => void }) {
  const [replies, setReplies] = useState<WorldReply[] | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => fetch(`/api/social-posts/${post.id}/comments`, { credentials: 'include' }).then(r => (r.ok ? r.json() : []))
    .then((list: WorldReply[]) => { setReplies(list); onCount(list.length); }).catch(() => setReplies([])), [post.id, onCount]);
  useEffect(() => { void load(); }, [load]);
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    setError('');
    const response = await fetch(`/api/social-posts/${post.id}/comments`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text.trim() }) });
    if (!response.ok) { setError((await response.json().catch(() => ({}))).error || 'Your reply could not be sent.'); return; }
    setText('');
    void load();
  };
  return <div className="mt-2 space-y-1 border-l-2 border-gray-700 pl-2" data-world-replies>
    {!replies ? <span className="uhub-skeleton block h-3 w-1/2 rounded" role="status" aria-label="Loading replies" />
      : replies.map(r => <p key={r.id} className="text-xs text-gray-200"><b className="text-cyan-300">{r.username || 'Anonymous'}</b>: {r.content}</p>)}
    <form className="flex gap-1" onSubmit={send}>
      <input value={text} onChange={e => setText(e.target.value)} maxLength={1000} placeholder={`Reply to ${post.username}…`}
        className="min-w-0 flex-1 rounded border border-gray-700 bg-gray-950 px-2 py-1 text-xs text-white" aria-label={`Reply to ${post.username}`} />
      <Button type="submit" size="sm" className="h-7 bg-cyan-700 px-2 text-xs text-white hover:bg-cyan-600" disabled={!text.trim()}>Reply</Button>
    </form>
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
  </div>;
}

interface WorldFeedProps {
  refreshKey: number;
}

const PAGE_SIZE = 50;

const WorldFeed: React.FC<WorldFeedProps> = ({ refreshKey }) => {
  const [posts, setPosts] = useState<WorldPost[]>([]);
  const [hasPrevious, setHasPrevious] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingPrevious, setIsLoadingPrevious] = useState(false);
  const [isAtTop, setIsAtTop] = useState(true);
  const [error, setError] = useState('');
  const feedRef = useRef<HTMLDivElement>(null);
  const visitorsCanRead = useSiteSettings().worldFeedVisitorsCanRead; // 13.060 (Salem A): user id 1's switch
  const requestId = useRef(0);
  const { user } = useAuth();
  const [viewed, setViewed] = useState<{ id: number; username: string } | null>(null);
  const [blockedIds, setBlockedIds] = useState<Set<number>>(new Set());
  const [openReplies, setOpenReplies] = useState<Set<number>>(new Set());
  const [shownHidden, setShownHidden] = useState<Set<number>>(new Set());
  const [voteNote, setVoteNote] = useState('');
  const vote = async (post: WorldPost, direction: 1 | -1) => {
    setVoteNote('');
    const response = await fetch(`/api/social-posts/${post.id}/${direction === 1 ? 'upvote' : 'downvote'}`, { method: 'POST', credentials: 'include' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { setVoteNote(data.error || 'Your vote did not count. Please try again.'); return; }
    if (data.deleted) { setPosts(current => current.filter(p => p.id !== post.id)); return; }
    setPosts(current => current.map(p => (p.id === post.id ? { ...p, upvotes: data.upvotes, downvotes: data.downvotes, myVote: data.myVote } : p)));
  };
  const toggleReplies = (id: number) => setOpenReplies(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const setReplyCount = useCallback((id: number, n: number) => setPosts(current => current.map(p => (p.id === id && p.replies !== n ? { ...p, replies: n } : p))), []);
  useEffect(() => {
    if (!user) { setBlockedIds(new Set()); return; }
    const load = () => fetch('/api/friends/blocked', { credentials: 'include' }).then(r => (r.ok ? r.json() : []))
      .then((list: { id: number }[]) => setBlockedIds(new Set(list.map(b => b.id)))).catch(() => {});
    void load();
    window.addEventListener(BLOCKS_CHANGED_EVENT, load);
    return () => window.removeEventListener(BLOCKS_CHANGED_EVENT, load);
  }, [user]);

  const fetchPage = useCallback(async (cursor?: WorldPost) => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (cursor?.createdAt) {
      params.set('beforeCreatedAt', cursor.createdAt);
      params.set('beforeId', String(cursor.id));
    }
    const response = await fetch(`/api/feed/world?${params.toString()}`, { credentials: 'include' });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || 'Could not load World Feed posts.');
    }
    return response.json() as Promise<{ items: WorldPost[]; hasMore: boolean }>;
  }, []);

  useEffect(() => {
    const currentRequestId = ++requestId.current;
    // ~~if (!user) { setPosts([]); … return; } // 13.055: "Log-in to: View & Use"~~ (out of date, 13.059 Quest 115: visitors read it too)
    if (!user && !visitorsCanRead) { setPosts([]); setHasPrevious(false); setIsLoading(false); setError(''); return; } // 13.060: switched off
    setIsLoading(true);
    setError('');
    setPosts([]);
    setHasPrevious(false);
    fetchPage()
      .then(page => {
        if (currentRequestId !== requestId.current) return;
        setPosts(page.items);
        setHasPrevious(page.hasMore);
        requestAnimationFrame(() => {
          if (!feedRef.current) return;
          feedRef.current.scrollTop = feedRef.current.scrollHeight;
          setIsAtTop(feedRef.current.scrollTop <= 2);
        });
      })
      .catch((fetchError: Error) => {
        if (currentRequestId === requestId.current) setError(fetchError.message);
      })
      .finally(() => {
        if (currentRequestId === requestId.current) setIsLoading(false);
      });
  }, [fetchPage, refreshKey, user, visitorsCanRead]);

  const loadPrevious = async () => {
    const oldestPost = posts[0];
    if (!oldestPost || isLoadingPrevious || !hasPrevious) return;
    const feed = feedRef.current;
    const oldHeight = feed?.scrollHeight ?? 0;
    const oldTop = feed?.scrollTop ?? 0;
    setIsLoadingPrevious(true);
    setError('');
    try {
      const page = await fetchPage(oldestPost);
      setPosts(currentPosts => [...page.items, ...currentPosts]);
      setHasPrevious(page.hasMore);
      requestAnimationFrame(() => {
        if (!feedRef.current) return;
        feedRef.current.scrollTop = oldTop + feedRef.current.scrollHeight - oldHeight;
        setIsAtTop(false);
      });
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Could not load earlier posts.');
    } finally {
      setIsLoadingPrevious(false);
    }
  };

  return (
    <section className="flex min-h-0 flex-col rounded-lg border p-4" aria-label="World Feed">
      <h3 className="mb-4 font-bold">World Feed</h3>
      <div
        ref={feedRef}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto"
        onScroll={event => setIsAtTop(event.currentTarget.scrollTop <= 2)}
      >
        {isAtTop && hasPrevious && (
          <div className="flex justify-center">
            <Button type="button" variant="outline" size="sm" onClick={loadPrevious} disabled={isLoadingPrevious}>
              {isLoadingPrevious ? 'Loading...' : 'See Previous 50?'}
            </Button>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {voteNote && <p role="alert" className="text-xs text-orange-300">{voteNote}</p>}
        {/* ~~!user ? <p data-world-feed-login>Log-in to: View &amp; Use</p>~~ (out of date, 13.059 Quest 115: visitors read the posts) */}
        {!user && visitorsCanRead && <p className="text-center text-xs text-muted-foreground" data-world-feed-guest>Log in to post, reply or vote.</p>}
        {/* 13.060 (Salem A): when user id 1 switches visitor reading off */}
        {!user && !visitorsCanRead ? <p className="text-center text-sm text-muted-foreground" data-world-feed-login>Log-in to: View &amp; Use</p> : isLoading ? (
          // Final lag batch (2026-12-12): loading skeletons instead of "Loading World Feed...".
          <div className="space-y-2">{[0, 1, 2, 3].map(i => <div key={i} role="status" aria-label="Loading post" className="rounded border border-gray-700 p-2 space-y-2"><span className="uhub-skeleton block h-3 w-1/3 rounded" /><span className="uhub-skeleton block h-3 w-full rounded" /><span className="uhub-skeleton block h-3 w-2/3 rounded" /></div>)}</div>
        ) : posts.length === 0 && !error ? (
          <p className="text-center text-sm text-muted-foreground">No posts yet.</p>
        ) : posts.filter(post => !blockedIds.has(post.userId)).map(post => (
          <article key={post.id} className="rounded border border-gray-700 bg-gray-900/50 p-2">
            <p className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2 text-xs">
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className="border-0 bg-transparent p-0 font-semibold text-cyan-400 hover:underline">{post.username}</button>
                </PopoverTrigger>
                <PopoverContent className="w-56">
                  <PersonActions userId={post.userId} username={post.username} onViewProfile={() => setViewed({ id: post.userId, username: post.username })}
                    report={{ context: 'worldfeed', postId: post.id, what: `${post.username}: ${post.content}` }} />
                </PopoverContent>
              </Popover>
              {post.createdAt && (
                <time className="text-gray-500" dateTime={post.createdAt}>
                  {new Date(post.createdAt).toLocaleString()}
                </time>
              )}
            </p>
            {isHiddenByVotes(post.upvotes, post.downvotes) && !shownHidden.has(post.id)
              ? <HiddenByVotes what="post" up={post.upvotes || 0} down={post.downvotes || 0} onShow={() => setShownHidden(prev => new Set(prev).add(post.id))} />
              : <Popover>
                <PopoverTrigger asChild>
                  <button type="button" data-world-post={post.id} className="block w-full cursor-pointer whitespace-pre-wrap break-words rounded border-0 bg-transparent p-0 text-left text-sm text-gray-100 hover:bg-white/5">{post.content}</button>
                </PopoverTrigger>
                <PopoverContent className="w-60" data-world-post-menu>
                  <div className="grid gap-1">
                    <Button variant="ghost" className={menuGhost} onClick={() => setOpenReplies(prev => new Set(prev).add(post.id))}><Reply className="mr-2 h-4 w-4" />Reply</Button>
                    <div className="px-2"><GreenThumbs up={post.upvotes || 0} down={post.downvotes || 0} myVote={post.myVote} signedIn onVote={v => void vote(post, v)} size={20} /></div>
                    <PersonActions userId={post.userId} username={post.username} onViewProfile={() => setViewed({ id: post.userId, username: post.username })} className="grid gap-1"
                      report={{ context: 'worldfeed', postId: post.id, what: `${post.username}: ${post.content}` }} />
                  </div>
                </PopoverContent>
              </Popover>}
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <GreenThumbs up={post.upvotes || 0} down={post.downvotes || 0} myVote={post.myVote} signedIn={!!user} onVote={v => void vote(post, v)} size={14} />
              <button type="button" className="inline-flex items-center gap-1 rounded border-0 bg-transparent px-1 text-xs text-gray-300 hover:bg-gray-800" onClick={() => toggleReplies(post.id)} aria-expanded={openReplies.has(post.id)}>
                <Reply className="h-3 w-3" />{post.replies ? `${post.replies} repl${post.replies === 1 ? 'y' : 'ies'}` : 'Reply'}
              </button>
            </div>
            {openReplies.has(post.id) && <PostReplies post={post} onCount={n => setReplyCount(post.id, n)} />}
          </article>
        ))}
      </div>
      {viewed && <MainUhubFeatureV001ForUserProfileModal isOpen onClose={() => setViewed(null)} user={viewed} currentUser={user} />}
    </section>
  );
};

export default WorldFeed;
