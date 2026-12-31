// The Profile "Home" window (13.041, moved out of MainUhubFeatureV001ForMyProfileModal.tsx; loaded only when opened).
import { useCallback, useState } from 'react';
import FeedEntryCard from '../profile/FeedEntryCard';
import WorldFeed from '../profile/WorldFeed';
import { Button } from '../../components/ui/button';
import { Home, X } from 'lucide-react';
import { pictureAsset } from '../../lib/picture-assets';
import { usePaginatedFeed } from '../../hooks/usePaginatedFeed';
import { RadioFavorites } from '../unionradio/radio-ui';
import React from 'react';
const SalesSection = React.lazy(() => import('../store/SalesSection')); // 21.026 (Salem C): the seller's Sales Section
import InventoryPanel from '../inventory/InventoryPanel'; // 22.038 (Salem): My Inventory, the same one Million-Pixel#23 uses

// HOME MODAL
const HomeModal = ({ isOpen, onClose, userProducts = [], user = null, onUseInventoryItem }: { isOpen: boolean; onClose: () => void; userProducts?: any[]; user?: any;
  onUseInventoryItem?: (button: { page: number; number: number }) => void }) => {
  const [newPostContent, setNewPostContent] = useState('');
  const [isSubmittingPost, setIsSubmittingPost] = useState(false);
  const [worldFeedRefreshKey, setWorldFeedRefreshKey] = useState(0);
  const [showSales, setShowSales] = useState(false);

  const fetchFriendsFeedPage = useCallback(async (offset: number, limit: number) => {
    if (!user) return { items: [], total: 0 };
    const res = await fetch(`/api/feed/friends?offset=${offset}&limit=${limit}`, { credentials: 'include' });
    if (!res.ok) return { items: [], total: 0 };
    return res.json();
  }, [user]);

  const fetchUnionAnnouncementsPage = useCallback(async (offset: number, limit: number) => {
    if (!user) return { items: [], total: 0 };
    const res = await fetch(`/api/feed/union-announcements?offset=${offset}&limit=${limit}`, { credentials: 'include' });
    if (!res.ok) return { items: [], total: 0 };
    return res.json();
  }, [user]);

  const friendsFeed = usePaginatedFeed(fetchFriendsFeedPage, [user?.id], isOpen && !!user);
  const unionFeed = usePaginatedFeed(fetchUnionAnnouncementsPage, [user?.id], isOpen && !!user);

  const handleCreatePost = async () => {
    if (!newPostContent.trim()) return;
    setIsSubmittingPost(true);
    try {
      const response = await fetch('/api/social-posts', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: newPostContent.trim() }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'Could not create your post.');
      }
      setNewPostContent('');
      setWorldFeedRefreshKey(key => key + 1);
    } catch (error) {
      console.error('[HOME MODAL] Error creating post:', error);
      window.alert(error instanceof Error ? error.message : 'Could not create your post.');
    } finally {
      setIsSubmittingPost(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-[9999]">
      <div className="bg-background border rounded-lg p-6 max-w-4xl w-[90%] max-h-[90vh] overflow-auto">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold">Home</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close" style={{ backgroundColor: 'transparent', color: '#ffffff' }}>
            <X className="h-6 w-6" />
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 h-auto md:h-[70vh]">
          <WorldFeed refreshKey={worldFeedRefreshKey} />

         <div className="border rounded-lg p-4 overflow-auto flex flex-col">
            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="font-bold">My Store</h3>
              {user && <Button type="button" size="sm" variant="outline" aria-expanded={showSales} onClick={() => setShowSales(open => !open)}>Sales Section</Button>}
            </div>
            {userProducts && userProducts.length > 0 ? (
              <div className="space-y-2 overflow-y-auto flex-1">
                {userProducts.map((p) => (
                  <div 
                    key={p.id}
                    className="border rounded p-2 text-xs flex items-center gap-2 hover:bg-gray-800 transition cursor-pointer"
                  >
                    {p.image_url && (
                      <img 
                        src={pictureAsset(p.image_url)} data-original={p.image_url} 
                        alt={p.name}
                        className="w-8 h-8 rounded object-cover flex-shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold truncate">{p.name}</p>
                      {p.price && <p className="text-orange-400">${p.price.toFixed(2)}</p>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center text-muted-foreground py-8 flex-1 flex items-center justify-center">
                Your store preview appears here when you add products
              </div>
            )}
          </div>

          <div className="border rounded-lg p-4 overflow-auto flex flex-col">
            <h3 className="font-bold mb-4">My Posts</h3>
            <textarea 
              className="w-full p-3 border rounded mb-2 bg-gray-800 text-white placeholder-gray-500 flex-1 resize-none" 
              style={{ color: '#ffffff' }}
              placeholder="Write a post..." 
              rows={3}
              maxLength={1000}
              value={newPostContent}
              onChange={(e) => setNewPostContent(e.target.value)}
              disabled={!user}
            ></textarea>
            <div className="mb-2 self-start text-xs text-gray-400" aria-live="polite">
              {1000 - newPostContent.length}/1000
            </div>
            <Button
              className="uhub-orange-shine w-full bg-orange-400 hover:bg-orange-500"
              onClick={handleCreatePost}
              disabled={!user || isSubmittingPost || !newPostContent.trim()}
            >
              {isSubmittingPost ? 'Posting...' : 'Create Post'}
            </Button>
          </div>

          <div className="border rounded-lg p-4 overflow-auto flex flex-col">
            <h3 className="font-bold mb-4">My Feed</h3>
            {!user ? (
              <div className="text-center text-muted-foreground py-8 flex-1 flex items-center justify-center">
                Log in to see posts from your friends
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-4">
                <div>
                  <h4 className="text-sm font-semibold text-cyan-400 mb-2">Friends</h4>
                  {friendsFeed.isLoading ? (
                    <div className="text-center text-muted-foreground text-sm">Loading feed...</div>
                  ) : friendsFeed.items.length > 0 ? (
                    <div className="space-y-2">
                      {friendsFeed.items.map((entry: any) => (
                        <FeedEntryCard key={`${entry.type}-${entry.id}`} entry={entry} onChanged={friendsFeed.reload} />
                      ))}
                    </div>
                  ) : (
                    <div className="text-center text-muted-foreground text-sm">Posts from friends appear here</div>
                  )}
                  {friendsFeed.hasMore && (
                    <Button variant="outline" size="sm" className="w-full mt-2" onClick={friendsFeed.viewMore}>
                      View More
                    </Button>
                  )}
                </div>

                <div>
                  <h4 className="text-sm font-semibold text-orange-400 mb-2">Union Announcements</h4>
                  {unionFeed.isLoading ? (
                    <div className="text-center text-muted-foreground text-sm">Loading announcements...</div>
                  ) : unionFeed.items.length > 0 ? (
                    <div className="space-y-2">
                      {unionFeed.items.map((entry: any) => (
                        <FeedEntryCard key={`${entry.type}-${entry.id}`} entry={entry} onChanged={unionFeed.reload} />
                      ))}
                    </div>
                  ) : (
                    <div className="text-center text-muted-foreground text-sm">No announcements yet</div>
                  )}
                  {unionFeed.hasMore && (
                    <Button variant="outline" size="sm" className="w-full mt-2" onClick={unionFeed.viewMore}>
                      View More
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        

        {user && showSales && <div className="mt-4"><React.Suspense fallback={<div className="h-32 animate-pulse rounded border border-gray-800" aria-busy="true" />}><SalesSection /></React.Suspense></div>}

        {/* README 13.053 (Salem): UnionRadio favorites in Home: followed broadcasters' newest episodes, favorite broadcasts + episodes. */}
        <div className="border rounded-lg p-4 mt-4 max-h-[60vh] overflow-auto" data-home-radio-favorites>
          <h3 className="font-bold mb-3">My UnionRadio Favorites</h3>
          <RadioFavorites compact />
        </div>

        {/* README 22.038 (Salem): ~~"Custom features you've purchased appear here"~~ (a placeholder until 22.038). Now the member's real
            inventory: PixelTickets (bought in the store, used on Million-Pixel#23) and, later, anything another button adds. */}
        <div className="border rounded-lg p-4 mt-4 max-h-[50vh] overflow-auto" data-home-my-inventory>
          <h3 className="font-bold mb-3">My Inventory</h3>
          {user ? <InventoryPanel active={isOpen} onUse={onUseInventoryItem ? (_item, button) => { onClose(); onUseInventoryItem(button); } : undefined} />
            : <div className="text-center text-muted-foreground">Log in to see your inventory.</div>}
        </div>
      </div>
    </div>
  );
};

export default HomeModal;
