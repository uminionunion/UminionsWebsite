import { pictureAsset } from '../../lib/picture-assets';
import React, { useState, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import PersonActions from '../friends/PersonActions';
import ShareProfileButton from './ShareProfileButton';
import EditableUStoreBadgeBanner from './EditableUStoreBadgeBanner';
import { usePaginatedFeed } from '../../hooks/usePaginatedFeed';
import UserPhotoLibrary, { PhotoZoom, type PhotoSelection } from './UserPhotoLibrary';
import { useSiteSettings } from '../../lib/site-settings';
import { EpisodeQuickActions, FollowHeart, RadioFavorites, RadioShowcase, ShowcaseSettings, radioApi } from '../unionradio/radio-ui';
import UDollarLogo from '../waterfall/UDollarLogo';
// V5.01.01 (Salem, Dec 30): the U$ button at the bottom left opens this member's UnionWaterfall#11 job shares (last 14 days); loaded only when pressed.
const WaterfallProfileSharesGrid = React.lazy(() => import('../waterfall/WaterfallProfileShares'));

interface MainUhubFeatureV001ForUserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: any;
  currentUser?: any;
  onProductView?: (product: any) => void;
  onBadgeZoom?: (badge: { url: string; name: string }) => void;
  onBadgeZoomOpen?: (badge: { url: string; name: string }) => void;
}

const MainUhubFeatureV001ForUserProfileModal: React.FC<MainUhubFeatureV001ForUserProfileModalProps> = ({ 
  isOpen, 
  onClose, 
  user, 
  currentUser, 
  onProductView,
  onBadgeZoom,
  onBadgeZoomOpen 
}) => {
   const [userStoresData, setUserStoresData] = useState<any[]>([]);
  const [isLoadingStores, setIsLoadingStores] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [waterfallSharesOpen, setWaterfallSharesOpen] = useState(false);
  useEffect(() => { setWaterfallSharesOpen(false); }, [user?.id, isOpen]);
  // W.002 (Salem, Dec 30): a member can hide their job shares from their profile; then the U$ button is not shown at all.
  const [waterfallSharesVisible, setWaterfallSharesVisible] = useState(false);
  useEffect(() => {
    setWaterfallSharesVisible(false);
    if (!isOpen || !user?.id || !currentUser || currentUser.id === user.id) return undefined;
    let live = true;
    fetch(`/api/waterfall/people/${user.id}/visible`, { credentials: 'include' }).then(r => (r.ok ? r.json() : { visible: false }))
      .then(answer => { if (live) setWaterfallSharesVisible(!!answer?.visible); }).catch(() => undefined);
    return () => { live = false; };
  }, [isOpen, user?.id, currentUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [isLoadingUpdate, setIsLoadingUpdate] = useState(false);
  const [zoomedBadge, setZoomedBadge] = useState<{ url: string; name: string } | null>(null);
  const [editingEntry, setEditingEntry] = useState<{ type: 'meme' | 'social' | 'episode'; id: number; title: string; description: string } | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [hostedBroadcasts, setHostedBroadcasts] = useState<any[]>([]);
  const [isFriendsListOpen, setIsFriendsListOpen] = useState(false);
  const [friendsList, setFriendsList] = useState<any[]>([]);
  const [friendsListError, setFriendsListError] = useState('');
  const [isLoadingFriendsList, setIsLoadingFriendsList] = useState(false);
  const [photoSelection, setPhotoSelection] = useState<(PhotoSelection & { userId: number }) | null>(null);
  const showPhotos = photoSelection?.userId === user?.id ? photoSelection : null;
  const profileUrl = showPhotos ? showPhotos.profile_image_url : user?.profile_image_url;
  const coverUrl = showPhotos ? showPhotos.cover_photo_url : user?.cover_photo_url;
  useEffect(() => {
    if (!isOpen) {
      setPhotoSelection(null);
      setZoomedBadge(null);
      setIsEditMode(false);
    }
  }, [isOpen]);

  const isOwnProfile = currentUser && user.id === currentUser.id;
  const siteSettings = useSiteSettings(); // 13.056 (QQ)

  const toggleFriendsList = async () => {
    if (isFriendsListOpen) {
      setIsFriendsListOpen(false);
      return;
    }
    setIsFriendsListOpen(true);
    setIsLoadingFriendsList(true);
    setFriendsListError('');
    try {
      const response = await fetch(`/api/friends/user/${user.id}`, { credentials: 'include' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not load this friends list.');
      setFriendsList(Array.isArray(data) ? data : []);
    } catch (error) {
      setFriendsListError(error instanceof Error ? error.message : 'Could not load this friends list.');
    } finally {
      setIsLoadingFriendsList(false);
    }
  };

  const fetchMemePostsPage = useCallback(async (offset: number, limit: number) => {
    const res = await fetch(`/api/memes/posts/by-user/${user.id}?offset=${offset}&limit=${limit}`);
    if (!res.ok) return { items: [], total: 0 };
    const data = await res.json();
    return { items: data.posts || [], total: data.total || 0 };
  }, [user?.id]);

  const fetchSocialPostsPage = useCallback(async (offset: number, limit: number) => {
    const res = await fetch(`/api/social-posts/by-user/${user.id}?offset=${offset}&limit=${limit}`);
    if (!res.ok) return { items: [], total: 0 };
    const data = await res.json();
    return { items: data.posts || [], total: data.total || 0 };
  }, [user?.id]);

  const memeFeed = usePaginatedFeed(fetchMemePostsPage, [user?.id], isOpen && !!user?.id);
  const socialFeed = usePaginatedFeed(fetchSocialPostsPage, [user?.id], isOpen && !!user?.id);

  const fetchEpisodesPage = useCallback(async (offset: number, limit: number) => {
    try {
      const broadcasts = await fetch(`/api/broadcasts/by-user/${user.id}`, { credentials: 'include' }).then(r => r.json());
      if (!broadcasts?.length) return { items: [], total: 0 };
      
      const allEpisodes: any[] = [];
      for (const broadcast of broadcasts) {
        const res = await fetch(`/api/broadcasts/${broadcast.id}/episodes?offset=0&limit=100`, { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          allEpisodes.push(...(data.episodes || []));
        }
      }
      
      const sorted = allEpisodes.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
      return { items: sorted.slice(offset, offset + limit), total: sorted.length };
    } catch (error) {
      console.error('[EPISODES] Error fetching episodes:', error);
      return { items: [], total: 0 };
    }
  }, [user?.id]);

  const episodeFeed = usePaginatedFeed(fetchEpisodesPage, [user?.id], isOpen && !!user?.id);

  // README 13.053: UnionRadio on profiles: Follow broadcaster (♥), favorite counts + hearts on hosted broadcasts,
  // and "Favorited Broadcasts" opens your own favorites (13.054: other people's when they switch "show on profile" on).
  const [radioHost, setRadioHost] = useState<{ following: boolean; followers: number; broadcasts: { id: number; favoriteCount: number; isFavorited: boolean; cover_image_url: string | null }[] } | null>(null);
  const [isFavoritesOpen, setIsFavoritesOpen] = useState(false);
  const loadRadioHost = useCallback(() => {
    if (!user?.id) return;
    radioApi(`/api/unionradio/hosts/${user.id}`).then(setRadioHost).catch(() => setRadioHost(null));
  }, [user?.id]);
  useEffect(() => { if (isOpen) loadRadioHost(); }, [isOpen, loadRadioHost]);
  const favoriteHostedBroadcast = async (broadcastId: number) => {
    if (!currentUser) return;
    await radioApi(`/api/unionradio/broadcasts/${broadcastId}/favorite`, { method: 'POST' }).catch(() => undefined);
    loadRadioHost();
  };

  useEffect(() => {
    if (!isOpen || !user?.id) return;
    fetch(`/api/broadcasts/by-user/${user.id}`, { credentials: 'include' })
      .then((response) => response.ok ? response.json() : [])
      .then((broadcasts) => setHostedBroadcasts(Array.isArray(broadcasts) ? broadcasts : []))
      .catch(() => setHostedBroadcasts([]));
  }, [isOpen, user?.id]);

  const handleDeleteMemePost = async (postId: number) => {
    try {
      await fetch(`/api/memes/posts/${postId}`, { method: 'DELETE', credentials: 'include' });
      memeFeed.reload();
    } catch (error) {
      console.error('[USER PROFILE] Error deleting MemeBox post:', error);
    }
  };

  const handleDeleteSocialPost = async (postId: number) => {
    try {
      await fetch(`/api/social-posts/${postId}`, { method: 'DELETE', credentials: 'include' });
      socialFeed.reload();
    } catch (error) {
      console.error('[USER PROFILE] Error deleting social post:', error);
    }
  };

  const handleSubmitEdit = async () => {
    if (!editingEntry) return;
    setIsSavingEdit(true);
    try {
      if (editingEntry.type === 'meme') {
        await fetch(`/api/memes/posts/${editingEntry.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ title: editingEntry.title, description: editingEntry.description }),
        });
        memeFeed.reload();
      } else if (editingEntry.type === 'social') {
        await fetch(`/api/social-posts/${editingEntry.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ content: editingEntry.description }),
        });
        socialFeed.reload();
      } else if (editingEntry.type === 'episode') {
        await fetch(`/api/episodes/${editingEntry.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ name: editingEntry.title, description: editingEntry.description }),
        });
        episodeFeed.reload();
        window.dispatchEvent(new Event('uhub:episodes-changed'));
      }
      setEditingEntry(null);
    } catch (error) {
      console.error('[USER PROFILE] Error saving edit:', error);
    } finally {
      setIsSavingEdit(false);
    }
  };



// Handler for badge/banner updates
  const handleBadgeBannerUpdate = async (uStoreId: number, imageUrl: string, type: 'badge' | 'banner') => {
    // Update local state to reflect new image immediately
    setUserStoresData(prevStores =>
      prevStores.map(store =>
        store.id === uStoreId
          ? { ...store, [type + '_url']: imageUrl }
          : store
      )
    );
    console.log(`[EDIT MODE] ✅ ${type} updated for uStore ${uStoreId}`);
  };



  // Fetch user's stores and products when modal opens
  useEffect(() => {
    if (isOpen && user && user.id) {
      setIsLoadingStores(true);
      console.log(`[FRIEND PROFILE] Fetching stores for user ${user.id} (${user.username})`);
      
      fetch(`/api/products/user/${user.id}/stores`)
        .then(res => {
          if (!res.ok) {
            console.log(`[FRIEND PROFILE] Stores fetch failed with status ${res.status}`);
            setUserStoresData([]);
            return Promise.resolve([]);
          }
          return res.json();
        })
        .then(data => {
          if (Array.isArray(data)) {
            console.log(`[FRIEND PROFILE] ✅ Loaded ${data.length} stores for ${user.username}`, data);
            setUserStoresData(data);
          } else {
            console.log('[FRIEND PROFILE] Response was not an array:', data);
            setUserStoresData([]);
          }
        })
        .catch(error => {
          console.error('[FRIEND PROFILE] Error fetching stores:', error);
          setUserStoresData([]);
        })
        .finally(() => setIsLoadingStores(false));
    }
  }, [isOpen, user]);

  if (!user) return null;

  return (
    
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="uhub-mobile-profile-dialog max-w-7xl h-[90vh] flex flex-col p-0">
       <DialogHeader className="flex items-center justify-between pr-4">
  <div className="flex items-center gap-2">
    <DialogTitle>{user.username}'s Profile</DialogTitle>
    {/* 13.056 (Salem QQ): members do not see account numbers unless user id 1 switches them on (Admin Hub → Site settings);
        the top admins always do. */}
    {(siteSettings.showAccountNumbers || currentUser?.is_high_high_high_admin === 1 || currentUser?.id === 1) && <span className="text-xs text-gray-500 ml-2" data-account-number>#{user.id}</span>}
  </div>
  <ShareProfileButton userId={user.id} username={user.username} />
</DialogHeader>
        <div className="flex-grow flex flex-col overflow-hidden">
          <div className="uhub-profile-summary flex p-4 border-b">
            {/* AFTER - Add Edit button only for own profile */}
<div className="w-1/5 pr-4 space-y-2">
              <Button variant="outline" className="w-full justify-start" onClick={toggleFriendsList} aria-expanded={isFriendsListOpen}>
                {isFriendsListOpen ? 'Hide Friends' : 'List of Friends'}
              </Button>
              {isFriendsListOpen && (
                <div className="max-h-48 space-y-2 overflow-y-auto rounded border border-gray-700 p-2">
                  {isLoadingFriendsList ? (
                    <p className="text-sm text-muted-foreground">Loading friends...</p>
                  ) : friendsListError ? (
                    <p role="alert" className="text-sm text-red-400">{friendsListError}</p>
                  ) : friendsList.length ? (
                    friendsList.map((friend) => (
                      <div key={friend.id} className="flex items-center gap-2 text-sm">
                        <Avatar className="h-7 w-7">
                          <AvatarImage src={friend.profile_image_url || undefined} alt={friend.username} />
                          <AvatarFallback>{friend.username?.charAt(0)?.toUpperCase() || '?'}</AvatarFallback>
                        </Avatar>
                        <span>{friend.username}</span>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground">No friends to show.</p>
                  )}
                </div>
              )}
              {/* 13.053: ~~a Favorited Broadcasts button that did nothing~~ (out of date). */}
              <Button variant="outline" className="w-full justify-start" aria-expanded={isFavoritesOpen} onClick={() => setIsFavoritesOpen(open => !open)}>Favorited Broadcasts</Button>
              {isFavoritesOpen && (
                <div className="max-h-[45vh] overflow-y-auto rounded border border-gray-700 p-2" data-profile-radio-favorites>
                  {/* 13.054: ~~others' favorites were always private~~ (out of date): shown when the member switches it on. */}
                  {isOwnProfile ? <RadioFavorites compact /> : <RadioShowcase memberId={user.id} username={user.username} />}
                </div>
              )}
              {!isOwnProfile && <FollowHeart hostId={user.id} following={!!radioHost?.following} onChange={loadRadioHost} />}
              {!!radioHost?.followers && <p className="text-xs text-muted-foreground">{radioHost.followers} following on UnionRadio</p>}
              <Button variant="outline" className="w-full justify-start">Created Chatrooms</Button>
              {/* 13.044: ~~a Direct Message button that did nothing~~ (out of date). Add Friend / Direct Message / Block / Report for this person. */}
              {!isOwnProfile && <PersonActions userId={user.id} username={user.username} onOpenedMessages={onClose} className="grid gap-1 rounded border border-gray-700 p-1" />}
              
              {/* NEW: Edit button (only for own profile) */}
              {isOwnProfile && !isEditMode && (
                <Button 
                  variant="outline" 
                  className="w-full justify-start bg-cyan-600 hover:bg-cyan-700 text-white"
                  onClick={() => setIsEditMode(true)}
                >
                  Edit?
                </Button>
              )}
              
              {/* Exit edit mode button */}
              {isOwnProfile && isEditMode && (
                <Button 
                  variant="outline" 
                  className="w-full justify-start bg-red-600 hover:bg-red-700 text-white"
                  onClick={() => setIsEditMode(false)}
                >
                  Done Editing
                </Button>
              )}
            </div>
            <div className="w-3/5 h-40 rounded-md overflow-hidden">
              <img src={coverUrl || '/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg'} alt={`${user.username} cover`} className="w-full h-full object-contain cursor-pointer" onClick={event => { event.stopPropagation(); setZoomedBadge({ url: coverUrl || '/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg', name: `${user.username} cover` }); }} />
            </div>
            <div className="w-1/5 flex justify-end items-start pl-4">
  <div 
    onClick={event => {
      event.stopPropagation();
      if (profileUrl) {
        setZoomedBadge({ url: profileUrl, name: user.username });
      }
    }}
    className="cursor-pointer relative group"
  >
    <Avatar className="h-32 w-32 group-hover:opacity-80 transition">
      <AvatarImage src={profileUrl || '/defaultUminionUassets/defaultUminionUbadge.webp'} alt={user.username} className="object-contain" bypassQueue />
      <AvatarFallback>{user.username.charAt(0).toUpperCase()}</AvatarFallback>
    </Avatar>
  </div>
</div>
          </div>

          <div className="uhub-profile-columns flex-grow min-h-0 flex overflow-hidden">
            <div className="w-[33%] p-4 border-r overflow-y-auto">
              <h3 className="font-bold mb-4">Products for Sale</h3>
              {isLoadingStores ? (
                <div className="text-center text-muted-foreground">Loading stores...</div>
              ) : userStoresData && userStoresData.length > 0 ? (
                <div className="space-y-3">
                  {userStoresData.map((uStore) => (
  <div key={uStore.id} className="space-y-1">
    {/* uStore Header with Badge and Banner */}
    <div className="flex items-center gap-2 py-1 px-2 rounded border border-gray-700 bg-gray-900/50">
      {/* uBadge (left) - Fixed size icon, clickable for zoom */}
                        {isEditMode && isOwnProfile ? (
                          <EditableUStoreBadgeBanner
                            type="badge"
                            uStoreId={uStore.id}
                            currentImageUrl={uStore.badge_url}
                            storeName={uStore.name}
                            onImageUpdate={handleBadgeBannerUpdate}
                            isLoading={isLoadingUpdate}
                          />
                        ) : (
                          uStore.badge_url ? (
                            <img
                              src={pictureAsset(uStore.badge_url)} data-original={uStore.badge_url}
                              alt={`${uStore.name} badge`}
                              className="w-6 h-6 rounded object-cover flex-shrink-0 cursor-pointer hover:opacity-80 transition"
                              onClick={() => {
                                 onBadgeZoomOpen?.({ url: uStore.badge_url, name: uStore.name });
                               }}
                              title="Click to zoom"
                            />
                          ) : (
                            <div className="w-6 h-6 bg-gray-700 rounded flex-shrink-0" />
                          )
                        )}
      
      {/* uStore Name */}
      <span className="font-semibold text-xs text-cyan-400 flex-shrink-0 whitespace-nowrap">
        {uStore.name}
      </span>
      
       
{isEditMode && isOwnProfile ? ( // uBanner (right) - Takes remaining space
  <EditableUStoreBadgeBanner
    type="banner"
    uStoreId={uStore.id}
    currentImageUrl={uStore.banner_url}
    storeName={uStore.name}
    onImageUpdate={handleBadgeBannerUpdate}
    isLoading={isLoadingUpdate}
  />
) : (
  uStore.banner_url ? (
    <img
      src={pictureAsset(uStore.banner_url)} data-original={uStore.banner_url || undefined}
      alt={`${uStore.name} banner`}
      className="h-6 rounded object-cover flex-grow ml-auto cursor-pointer hover:opacity-80 transition"
      style={{ minWidth: '80px', maxWidth: '150px' }}
      onClick={() => {
        onBadgeZoomOpen?.({ url: uStore.banner_url, name: uStore.name });
      }}
      title="Click to zoom"
    />
  ) : (
    <img
      src="/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg"
      alt="default banner"
      className="h-6 rounded object-cover flex-grow ml-auto cursor-pointer hover:opacity-80 transition"
      style={{ minWidth: '80px', maxWidth: '150px' }}
      onClick={() => {
        onBadgeZoomOpen?.({ url: "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg", name: uStore.name });
      }}
      title="Click to zoom"
    />
  )
)}
    </div>

    {/* Products within uStore */}
    <div className={`ml-2 space-y-1 ${
      uStore.products && uStore.products.length >= 5 
        ? 'max-h-48 overflow-y-auto' 
        : ''
    }`}>
                        {uStore.products && uStore.products.length > 0 ? (
                          uStore.products.map((product: any) => (
                            <div
                              key={product.id}
                              className="border rounded p-2 text-xs flex items-center gap-2 hover:bg-gray-800 transition cursor-pointer bg-gray-800/30"
                              onClick={() => onProductView && onProductView(product)}
                            >
                              {product.image_url && (
                                <img
                                  src={product.image_url}
                                  alt={product.name}
                                  className="w-5 h-5 rounded object-cover flex-shrink-0"
                                />
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="font-semibold truncate text-xs">{product.name}</p>
                                {product.price && (
                                  <p className="text-orange-400 text-xs">${product.price.toFixed(2)}</p>
                                )}
                              </div>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-5 w-5 text-white hover:text-orange-400 flex-shrink-0"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onProductView && onProductView(product);
                                }}
                                title="View product details"
                              >
                                <Eye className="h-3 w-3" />
                              </Button>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-gray-500 italic ml-2">No products in this store</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center text-muted-foreground">No stores yet.</div>
              )}
            </div>
            <div className="w-[34%] min-h-0 flex flex-col">
            <section className="h-1/2 min-h-0 p-4 overflow-y-auto border-b">
              {/* README 13.054 (Salem): UnionRadio favorites + Top 3 (others see it only when this member switches it on;
                  the switch and the Top 3 picker are in Edit? and in UnionRadio → Favorites). */}
              <div className="mb-4" data-profile-radio-showcase>
                <h3 className="font-bold mb-2">UnionRadio Favorites</h3>
                {isOwnProfile && isEditMode && <div className="mb-2"><ShowcaseSettings /></div>}
                <RadioShowcase key={`${user.id}-${isEditMode}`} memberId={user.id} username={user.username} />
              </div>
              <h3 className="font-bold mb-4">Hosted Broadcasts</h3>
              {hostedBroadcasts.length ? (
                <div className="space-y-3">
                  {hostedBroadcasts.map((broadcast) => {
                    const episodes = episodeFeed.items.filter((episode: any) => episode.broadcast_id === broadcast.id);
                    return (
                      <div key={broadcast.id} className="border rounded p-2 bg-gray-900/50">
                        {(() => {
                          const radio = radioHost?.broadcasts.find(b => b.id === broadcast.id);
                          return <div className="flex items-center gap-2">
                            {radio?.cover_image_url && <img src={radio.cover_image_url} alt="" className="h-7 w-7 rounded object-cover" />}
                            <p className="min-w-0 flex-1 font-semibold text-sm truncate">{broadcast.name}</p>
                            <button type="button" className="rounded border border-gray-700 bg-transparent px-2 py-0.5 text-xs text-gray-200 hover:bg-gray-800 disabled:opacity-60" disabled={!currentUser} onClick={() => void favoriteHostedBroadcast(broadcast.id)}
                              aria-pressed={!!radio?.isFavorited} title={currentUser ? 'Favorite this broadcast' : 'Log in to favorite'}>
                              <span className={radio?.isFavorited ? 'text-red-500' : ''}>{radio?.isFavorited ? '♥' : '♡'}</span> {radio?.favoriteCount || 0}
                            </button>
                          </div>;
                        })()}
                        <div className="mt-2 space-y-1">
                          {episodes.length ? episodes.map((episode: any) => (
                            <div key={episode.id} className="flex items-center gap-1 text-xs">
                              <span className="min-w-0 flex-1 truncate">{episode.name}{episode.is_edited ? ' -edited' : ''}</span>
                              {/* 13.055 (Salem, N): someone else's episodes: like, dislike or report (never delete). */}
                              {!isOwnProfile && <EpisodeQuickActions episodeId={episode.id} broadcastId={broadcast.id} upvotes={episode.upvotes} downvotes={episode.downvotes} ownerId={user.id} />}
                              {isOwnProfile && <>
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-green-400 hover:text-green-300" title="Edit episode" onClick={() => setEditingEntry({ type: 'episode', id: episode.id, title: episode.name, description: episode.description || '' })}><Pencil className="h-3 w-3" /></Button>
                                <Button variant="ghost" size="icon" className="h-6 w-6 text-red-400 hover:text-red-300" title="Delete episode" onClick={async () => { if (confirm('Delete this episode?')) { await fetch(`/api/episodes/${episode.id}`, { method: 'DELETE', credentials: 'include' }); window.dispatchEvent(new Event('uhub:episodes-changed')); episodeFeed.reload(); } }}><Trash2 className="h-3 w-3" /></Button>
                              </>}
                            </div>
                          )) : <p className="text-xs text-muted-foreground">No episodes yet.</p>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : <div className="text-center text-muted-foreground">No broadcasts yet.</div>}
            </section>
            <section className="h-1/2 min-h-0 p-4 overflow-y-auto">
              <h3 className="font-bold mb-4">Recent Posts &amp; Episodes</h3>

              <h4 className="text-sm font-semibold text-cyan-400 mb-2">Recent MemeBox Posts</h4>
              {memeFeed.isLoading ? (
                <div className="text-center text-muted-foreground text-sm mb-4">Loading posts...</div>
              ) : memeFeed.items.length > 0 ? (
                <div className="space-y-2 mb-2">
                  {memeFeed.items.map((post: any) => (
                    <div key={post.id} className="flex items-center gap-2 border rounded p-2 bg-gray-900/50">
                      {post.images && post.images[0] && (
                        <img src={post.images[0]} alt={post.title} className="w-8 h-8 rounded object-cover flex-shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold truncate text-xs">{post.title}</p>
                        {post.description && (
                          <p className="text-xs text-gray-500 truncate">
                            {post.description}
                            {post.is_edited ? ' -edited' : ''}
                          </p>
                        )}
                      </div>
                      {isOwnProfile && (
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-green-400 hover:text-green-300"
                            title="Edit post"
                            onClick={() => setEditingEntry({ type: 'meme', id: post.id, title: post.title, description: post.description || '' })}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-red-400 hover:text-red-300"
                            title="Delete post"
                            onClick={() => handleDeleteMemePost(post.id)}
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center text-muted-foreground text-sm mb-4">No MemeBox posts yet.</div>
              )}
              {memeFeed.hasMore && (
                <Button variant="outline" size="sm" className="w-full mb-4" onClick={memeFeed.viewMore}>
                  View More
                </Button>
              )}

              <h4 className="text-sm font-semibold text-cyan-400 mb-2 mt-4">Recent Social Media Posts</h4>
              {socialFeed.isLoading ? (
                <div className="text-center text-muted-foreground text-sm mb-4">Loading posts...</div>
              ) : socialFeed.items.length > 0 ? (
                <div className="space-y-2 mb-2">
                  {socialFeed.items.map((post: any) => (
                    <div key={post.id} className="border rounded p-2 bg-gray-900/50">
                      <div className="flex items-start gap-2">
                        <p className="flex-1 text-xs text-gray-200 whitespace-pre-wrap">{post.content}</p>
                        {isOwnProfile && (
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-green-400 hover:text-green-300"
                              title="Edit post"
                              onClick={() => setEditingEntry({ type: 'social', id: post.id, title: '', description: post.content })}
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-red-400 hover:text-red-300"
                              title="Delete post"
                              onClick={() => handleDeleteSocialPost(post.id)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                      </div>
                      {post.is_edited ? (
                        <p className="text-right text-[10px] text-gray-500 mt-1">edited</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center text-muted-foreground text-sm mb-4">No social media posts yet.</div>
              )}
              {socialFeed.hasMore && (
                <Button variant="outline" size="sm" className="w-full mb-4" onClick={socialFeed.viewMore}>
                  View More
                </Button>
              )}

              <h4 className="text-sm font-semibold text-cyan-400 mb-2 mt-4">Recent Episodes</h4>
              {episodeFeed.isLoading ? (
                <div className="text-center text-muted-foreground">Loading...</div>
              ) : episodeFeed.items.length > 0 ? (
                <>
                  {episodeFeed.items.map((episode: any) => (
                    <div key={episode.id} className="mb-2 p-2 border rounded bg-gray-900/30 flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-xs truncate">{episode.name}{episode.is_edited ? ' -edited' : ''}</p>
                        {episode.description && (
                          <p className="text-xs text-gray-500 truncate">{episode.description}</p>
                        )}
                        {!isOwnProfile && <EpisodeQuickActions episodeId={episode.id} broadcastId={episode.broadcast_id} upvotes={episode.upvotes} downvotes={episode.downvotes} ownerId={user.id} />}
                      </div>
                      {isOwnProfile && (
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={() => setEditingEntry({ type: 'episode' as any, id: episode.id, title: episode.name, description: episode.description })}
                          >
                            <Pencil className="h-3 w-3 text-green-400" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={async () => {
                              if (confirm('Delete this episode?')) {
                                try {
                                  await fetch(`/api/episodes/${episode.id}`, { method: 'DELETE', credentials: 'include' });
                                  window.dispatchEvent(new Event('uhub:episodes-changed'));
                                  episodeFeed.reload();
                                } catch (error) {
                                  console.error('[EPISODES] Error deleting:', error);
                                }
                              }
                            }}
                          >
                            <Trash2 className="h-3 w-3 text-red-400" />
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                  {episodeFeed.hasMore && (
                    <Button variant="outline" size="sm" className="w-full mb-4" onClick={episodeFeed.viewMore}>
                      View More
                    </Button>
                  )}
                </>
              ) : (
                <div className="text-center text-muted-foreground">No episodes yet.</div>
              )}
            </section>
            </div>
            <div className="w-[33%] p-4 border-l overflow-y-auto">
              {isOpen && <UserPhotoLibrary key={user.id} userId={user.id} ownProfile={!!isOwnProfile} editMode={isEditMode} onSelection={selection => setPhotoSelection({ userId: user.id, profile_image_url: selection.profile_image_url, cover_photo_url: selection.cover_photo_url })} />}
            </div>
          </div>

          <div className="flex border-t p-4 justify-center">
            <p className="text-sm text-muted-foreground">Social links would appear here.</p>
          </div>
        </div>

        {isOpen && zoomedBadge && <PhotoZoom key={zoomedBadge.url} url={zoomedBadge.url} onClose={() => setZoomedBadge(null)} />}
        {editingEntry && (
          <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-[100010]">
            <div className="bg-background border rounded-lg p-6 max-w-md w-[90%]">
              <h3 className="font-bold mb-4">
                {editingEntry.type === 'meme' ? 'Edit MemeBox Post' : editingEntry.type === 'social' ? 'Edit Social Media Post' : 'Edit Episode'}
              </h3>
              {editingEntry.type === 'meme' && (
                <input
                  className="w-full p-2 border rounded mb-2 bg-gray-800 text-white"
                  style={{ color: '#ffffff' }}
                  value={editingEntry.title}
                  onChange={(e) => setEditingEntry({ ...editingEntry, title: e.target.value })}
                  placeholder="Title"
                />
              )}
              {editingEntry.type === 'episode' && (
                <input
                  className="w-full p-2 border rounded mb-2 bg-gray-800 text-white"
                  style={{ color: '#ffffff' }}
                  value={editingEntry.title}
                  onChange={(e) => setEditingEntry({ ...editingEntry, title: e.target.value })}
                  placeholder="Episode Name"
                />
              )}
              <textarea
                className="w-full p-2 border rounded mb-4 bg-gray-800 text-white resize-none"
                style={{ color: '#ffffff' }}
                rows={4}
                value={editingEntry.description}
                onChange={(e) => setEditingEntry({ ...editingEntry, description: e.target.value })}
                placeholder={editingEntry.type === 'meme' ? 'Description' : editingEntry.type === 'social' ? 'What\'s on your mind?' : 'Episode Description'}
              />
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setEditingEntry(null)} disabled={isSavingEdit}>
                  Cancel
                </Button>
                <Button className="uhub-orange-shine flex-1 bg-orange-400 hover:bg-orange-500" onClick={handleSubmitEdit} disabled={isSavingEdit}>
                  {isSavingEdit ? 'Saving...' : 'Submit'}
                </Button>
              </div>
            </div>
          </div>
        )}
        {/* V5.01.01 (Salem, Dec 30): bottom left, the same U$ as TheWaterfallButton. Someone else looking at this logged-in member's profile
            presses it to see that member's job shares and job pictures from UnionWaterfall#11, 3x3 endless, only the last 14 days. */}
        {currentUser && !isOwnProfile && waterfallSharesVisible && !waterfallSharesOpen && (
          <button type="button" onClick={() => setWaterfallSharesOpen(true)} title={`${user.username}'s job shares on UnionWaterfall#11 (last 14 days)`}
            aria-label={`${user.username}'s job shares on UnionWaterfall#11`} className="absolute bottom-3 left-3 z-40 rounded-full bg-black p-1 ring-1 ring-pink-300/50 shadow-lg shadow-pink-500/30 hover:scale-105"
            data-profile-waterfall-button>
            <UDollarLogo size={44} />
          </button>
        )}
        {waterfallSharesOpen && (
          <React.Suspense fallback={<div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0b0b0f]/90 text-sm text-gray-300">Loading job shares...</div>}>
            <WaterfallProfileSharesGrid memberId={user.id} username={user.username} onClose={() => setWaterfallSharesOpen(false)} />
          </React.Suspense>
        )}
      </DialogContent>
    </Dialog>






    
  );
};

export default MainUhubFeatureV001ForUserProfileModal;
