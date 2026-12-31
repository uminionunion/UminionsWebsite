// Quest 25 (2026-12-12): the stores window ("HikingToAllStores" / mountain browser), moved unchanged out of
// MainUhubFeatureV001ForMyProfileModal.tsx as the first step of splitting the giant hub file.
import React, { useState, useEffect, useMemo, startTransition } from 'react';
import { Button } from '../../components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
import { ShoppingCart, Eye, ChevronLeft, ChevronRight, Plus, X, Trash2, Pencil, Loader2 } from 'lucide-react';
import EverythingProductsList from './EverythingProductsList';
import QueuedImage from '../../components/QueuedImage';
import ProductQueuedImage from '../../components/ProductQueuedImage';
import ProductSkeletons from '../../components/ProductSkeletons';
import { preloadQueuedImage } from '../../lib/image-load-queue';
import { addToMainCart, sellsThroughUnion } from '../../lib/internal-cart'; // 22.061: + sellsThroughUnion
import ProductSearchDropdown from './ProductSearchDropdown';
import { pictureAsset } from '../../lib/picture-assets';
import { ALL_STORES, type Product } from './stores-data';
import { fetchUnionTokenPacks, packLabel, UNIONTOKEN_STORE, type UnionTokenPack } from '../../lib/union-tokens'; // 22.082: unionTokens in UnionArena#25
import { openQuickBuy } from '../../lib/woo-cart';
import { LOGIN_REQUEST_EVENT } from '../../lib/internal-cart';

// QUADRANTS MODAL - PAGE 1 REDESIGNED
interface QuadrantsModalProps {
  isOpen: boolean;
  onClose: () => void;
  stores: typeof ALL_STORES;
  userStoresData?: any[];
  friendsStoresData?: any[];
  setFriendsStoresData?: (data: any[]) => void;
  isLoadingFriendsStores?: boolean;
  setIsLoadingFriendsStores?: (loading: boolean) => void;
  onSelectStore: (store: any) => void;
  user: any;
  mainStoreProducts: Product[];
  userStoreProducts: Product[];
  isLoadingProducts: boolean;
  onAddProductClick: () => void;
  storeProducts: { [key: number]: Product[] };
  onProductView: (product: Product) => void;
  onProductDelete: (productId: number) => void;
  setSelectedProduct: (product: Product | null) => void;
  setProductDetailModalOpen: (open: boolean) => void;
  setAddProductModalOpen?: (open: boolean) => void;
  allProductsForAdmin?: Product[];
  everythingProducts?: Product[];
  loadStoreProducts: (storeId: number) => void;
  prefetchAllStoreProducts?: () => void;
  loadingStoreIds: Set<number>;
  storeProductErrors: Record<number, string>;
  loadEverythingProducts: () => void;
  isLoadingEverythingProducts: boolean;
  everythingProductsError: string;
  setEditingProduct: (product: any) => void;
  setEditProductModalOpen: (open: boolean) => void;
  setSelectedFriendForModal?: (friend: any) => void;
  setIsFriendProfileModalOpen?: (open: boolean) => void;
  onBadgeZoomOpen?: (badge: { url: string; name: string }) => void;
}

const QuadrantsModal: React.FC<QuadrantsModalProps> = ({ 
  isOpen, 
  onClose, 
  stores, 
  userStoresData = [],
  friendsStoresData = [],
  setFriendsStoresData,
  isLoadingFriendsStores = false,
  setIsLoadingFriendsStores,
  onSelectStore, 
  user, 
  mainStoreProducts = [], 
  userStoreProducts = [], 
  isLoadingProducts,
  onAddProductClick,
  storeProducts = {},
  onProductView,
  onProductDelete,
  allProductsForAdmin = [],
  setSelectedProduct,
  setAddProductModalOpen,
  everythingProducts = [],
  loadStoreProducts,
  prefetchAllStoreProducts,
  loadingStoreIds,
  storeProductErrors,
  loadEverythingProducts,
  isLoadingEverythingProducts,
  everythingProductsError,
  setEditingProduct,
  setEditProductModalOpen,
  setSelectedFriendForModal,
  setIsFriendProfileModalOpen,
  onBadgeZoomOpen
}) => {
  const [currentPage, setCurrentPage] = useState(1);
  const [myStoreView, setMyStoreView] = useState<'list' | 'add'>('list');

  
  // Calculate total pages needed
const userStoresCount = userStoresData.length;
const userStoresPerPage = 4;
const userStorePages = userStoresCount > 0 ? Math.ceil(userStoresCount / userStoresPerPage) : 0; // 0 if no stores
const totalPages = 10 + userStorePages; // Pages 1-10 for union stores, then user store pages

// Build dynamic pages array
const buildStorePages = () => {
  const pages = [
    [], // Page 0 (not used - dummy entry for alignment)
    [stores[1], stores[2], stores[3], stores[4]],   // Page 1
    [stores[5], stores[6], stores[7], stores[8]],   // Page 2
    [stores[9], stores[10], stores[11], stores[12]], // Page 3
    [stores[13], stores[14], stores[15], stores[16]], // Page 4
    [stores[17], stores[18], stores[19], stores[20]], // Page 5
    [stores[21], stores[22], stores[23], stores[24]], // Page 6
    [stores[25], stores[26], stores[27], stores[28]], // Page 7
    [stores[29], stores[30], null, null],            // Page 8
    [null, null, null, null],                        // Page 9 - coming soon
  ];

  // Add user store pages starting from page 10
  if (userStoresCount > 0) {
    for (let i = 0; i < userStorePages; i++) {
      const start = i * userStoresPerPage;
      const end = start + userStoresPerPage;
      pages.push(userStoresData.slice(start, end));
    }
  }

  return pages;
};

const storePages = useMemo(() => buildStorePages(), [stores, userStoresData, userStoresCount, userStorePages]);

  useEffect(() => {
    if (!isOpen) return;
    if (currentPage === 1) {
      loadStoreProducts(0);
      loadEverythingProducts();
      return;
    }
    if (currentPage >= 2 && currentPage <= 9) {
      storePages[currentPage - 1].forEach(store => {
        if (store) loadStoreProducts(store.id);
      });
    }
  }, [currentPage, isOpen, loadStoreProducts, loadEverythingProducts, storePages]);

  // Final lag batch (2026-12-12, Salem: "stores must take priority ... they must all load"):
  // the page on screen loads first (above); right after, every store's product list (small JSON) loads in the
  // background, and the next and previous pages' pictures are fetched too, so paging shows products at once.
  // 22.082 (Salem 2026-12-30, MiiiiniPatch): the WooCommerce unionToken packs ("1 -UnionToken" … "100 -UnionToken") are UnionArena#25's
  // products, shown first in its grid; buying one opens the right-side checkout panel. Members only (the tokens go into their uHub account).
  const [tokenPacks, setTokenPacks] = useState<UnionTokenPack[]>([]);
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    void fetchUnionTokenPacks().then(packs => { if (alive) setTokenPacks(packs); }).catch(() => undefined);
    return () => { alive = false; };
  }, [isOpen]);
  const buyTokenPack = (pack: UnionTokenPack) => {
    if (!user) { window.dispatchEvent(new CustomEvent(LOGIN_REQUEST_EVENT)); return; }
    openQuickBuy({ wcId: pack.wc_id, name: packLabel(pack), quantity: 1, permalink: pack.permalink });
  };

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      // Lag session 5 (13.026): one batched background load instead of 31 separate ones (each redrew the hub 3–4 times).
      if (prefetchAllStoreProducts) prefetchAllStoreProducts();
      else for (let storeNumber = 0; storeNumber <= 30; storeNumber++) loadStoreProducts(storeNumber);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [isOpen, loadStoreProducts, prefetchAllStoreProducts]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      [currentPage, currentPage - 2].forEach(pageIndex => {
        (storePages[pageIndex] || []).forEach(store => {
          if (!store) return;
          (storeProducts[store.number] || []).forEach(product => {
            if (product.image_url) void preloadQueuedImage(pictureAsset(product.image_url)).catch(() => undefined);
          });
        });
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [isOpen, currentPage, storePages, storeProducts]);

  // Check if user is logged in (to be able see the 'add product' button; yes?' -12:18am on 2/3/26
  const canAddProducts = !!user;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-[100000]">
      <div className="uhub-store-browser bg-background border rounded-lg p-6 max-w-6xl w-[95%] max-h-[90vh] overflow-auto">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold">Store Quadrants (All 30 Stores)</h2>


<div className="uhub-store-browser-navigation flex justify-between items-center mt-6">
          <Button
  variant="outline"
  onClick={() => startTransition(() => setCurrentPage(prev => prev === 1 ? totalPages : prev - 1))}
  disabled={false}
>
  <ChevronLeft className="h-4 w-4 mr-2" /> Previous
</Button>
          <span className="text-sm font-semibold">Page {currentPage} of {totalPages}</span>
          <Button
  variant="outline"
  onClick={() => startTransition(() => setCurrentPage(prev => prev === totalPages ? 1 : prev + 1))}
  disabled={false}
>
  Next <ChevronRight className="h-4 w-4 ml-2" />
</Button>

{/* Search Bar - Only on Page 1 */}
  {currentPage === 1 && (
    <div className="w-64">
      <ProductSearchDropdown
        allProducts={everythingProducts}
        onProductSelect={(product) => {
          onProductView(product);
        }}
      />
    </div>
  )}
    
        </div>


          
          <Button variant="ghost" size="icon" className="uhub-store-browser-close" onClick={onClose} aria-label="Close stores" title="Close">
            <X className="h-6 w-6" />
          </Button>          
        </div>

        {/* PAGE 1 - REDESIGNED LAYOUT */}
        {currentPage === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 h-auto md:h-[70vh]">
            
            {/* TOP LEFT: Union Store - WITH HEIGHT CONSTRAINT FOR 10 ITEMS */}
<div className="border rounded-lg p-4 flex flex-col h-full">
  <div className="flex justify-between items-center mb-3 sticky top-0 bg-background z-10">
    <h3 className="font-bold">Union Store</h3>
  </div>
  <div className="union-store-scrollable" style={{ maxHeight: '380px', overflow: 'hidden', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
    {mainStoreProducts.length > 0 ? (
      mainStoreProducts.map((p) => (
        <div 
          key={p.id}
          className="border rounded p-2 text-xs flex items-center gap-2 hover:bg-gray-800 transition cursor-pointer flex-shrink-0"
          onClick={() => {
            onProductView(p);
          }}
        >
          {p.image_url && (
            <ProductQueuedImage
              src={p.image_url}
              queue="union"
              alt={p.name}
              className="w-8 h-8 rounded object-cover flex-shrink-0"
            />
          )}
          <div className="flex-1 min-w-0">
            <p className="font-semibold truncate">{p.name}</p>
            {p.price && <p className="text-orange-400">${p.price.toFixed(2)}</p>}
          </div>
        <Button
  variant="ghost"
  size="icon"
  className="uhub-store-action h-7 w-7 flex-shrink-0"
  onClick={(e) => {
    e.stopPropagation();
    onProductView(p);
  }}
  title="View details"
>
  <Eye className="h-4 w-4" />
</Button>
        </div>
      ))
    ) : (
      <div className="flex items-center justify-center gap-2 py-4 text-muted-foreground" role="status" aria-label="Loading Union Store"><Loader2 className="h-4 w-4 animate-spin" />Loading Union Store</div>
    )}
  </div>
</div>

         {/* TOP RIGHT: Friends Stores */}
<div className="border rounded-lg p-4 flex flex-col h-full">
  <h3 className="font-bold mb-3 sticky top-0 bg-background">Friends' Stores</h3>
  <div 
    className="flex-1 overflow-y-auto"
    style={{
      maxHeight: '380px',
      scrollbarColor: '#a855f7 #1f2937',
      scrollbarWidth: 'thin'
    }}
  >
    <style>{`
      div[style*="scrollbarColor: #a855f7"]::-webkit-scrollbar {
        width: 8px;
      }
      div[style*="scrollbarColor: #a855f7"]::-webkit-scrollbar-track {
        background: #1f2937;
      }
      div[style*="scrollbarColor: #a855f7"]::-webkit-scrollbar-thumb {
        background: #a855f7;
        border-radius: 4px;
      }
      div[style*="scrollbarColor: #a855f7"]::-webkit-scrollbar-thumb:hover {
        background: #9333ea;
      }
      
      /* NEW: Light turquoise scrollbar for uStore products (when 5+ items) */
      .ustore-products-scrollable::-webkit-scrollbar {
        width: 8px;
      }
      .ustore-products-scrollable::-webkit-scrollbar-track {
        background: #1f2937;
      }
      .ustore-products-scrollable::-webkit-scrollbar-thumb {
        background: #14b8a6;
        border-radius: 4px;
      }
      .ustore-products-scrollable::-webkit-scrollbar-thumb:hover {
        background: #0d9488;
      }
    `}</style>
                {isLoadingFriendsStores ? (
                  <div className="text-center text-muted-foreground py-4">Loading friends' products...</div>
                ) : friendsStoresData.length > 0 ? (
                  <div className="space-y-3">
                    {friendsStoresData.map((friendData) => (
                      <div key={friendData.friend_id} className="border rounded-lg p-3 bg-gray-900/50">
                      {/* Friend Header (First Level) */}
<div 
  className="flex items-center gap-2 mb-2 pb-2 border-b border-gray-700 cursor-pointer hover:bg-gray-800 transition rounded px-2 py-1"
  onClick={() => {
    setSelectedFriendForModal({
      id: friendData.friend_id,
      username: friendData.friend_username,
      profile_image_url: friendData.friend_profile_image_url,
      cover_photo_url: friendData.friend_cover_photo_url || null,
    });
    setIsFriendProfileModalOpen(true);
  }}
>
  <Avatar className="h-8 w-8 flex-shrink-0">
  <AvatarImage 
    src={friendData.friend_profile_image_url} 
    alt={friendData.friend_username} 
    onError={(e) => {
      // If image fails to load, show fallback
      (e.currentTarget as HTMLImageElement).style.display = 'none';
    }}
  />
  <AvatarFallback className="bg-purple-600 text-white text-xs font-bold">
    {friendData.friend_username.charAt(0).toUpperCase()}
  </AvatarFallback>
</Avatar>
  <span className="font-semibold text-sm">{friendData.friend_username}</span>
</div>

                        {/* uStores (First Indent) */}
                        <div className="ml-2 space-y-2">
                          {friendData.uStores && friendData.uStores.length > 0 ? (
                            friendData.uStores.map((uStore) => (
                              <div key={uStore.id} className="space-y-1">
                                {/* uStore Header with Badge and Banner */}
<div className="flex items-center gap-2 py-1 px-2 rounded border border-gray-700 bg-gray-900/50">
  {/* uBadge (left) - Fixed size icon */}
  <div className="w-6 h-6 rounded flex-shrink-0 bg-gray-700 overflow-hidden flex items-center justify-center">
    {uStore.badge_url ? (
      <QueuedImage
        src={pictureAsset(uStore.badge_url)} data-original={uStore.badge_url}
        alt={`${uStore.name} badge`}
        className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition"
        onClick={(e) => {
          e.stopPropagation();
          onBadgeZoomOpen?.({ url: uStore.badge_url, name: uStore.name });
        }}
        title="Click to zoom"
        onError={(e) => {
          console.log(`[FRIENDS STORES] Badge failed to load: ${uStore.badge_url}`);
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
    ) : (
      <div className="w-full h-full bg-gray-700" />
    )}
  </div>

  {/* uStore Name */}
  <span className="font-semibold text-xs text-cyan-400 flex-shrink-0 whitespace-nowrap">
    {uStore.name}
  </span>

  {/* uBanner (right) - Takes remaining space */}
  <div className="h-6 rounded flex-grow ml-auto overflow-hidden flex items-center justify-center bg-gray-700" style={{ minWidth: '80px', maxWidth: '150px' }}>
    <QueuedImage
      src={pictureAsset(uStore.banner_url) || "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg"} data-original={uStore.banner_url || undefined}
      alt={`${uStore.name} banner`}
      className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition"
      fallbackSrc="/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg"
      onClick={(e) => {
        e.stopPropagation();
        onBadgeZoomOpen?.({ 
          url: uStore.banner_url || "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg", 
          name: uStore.name 
        });
      }}
      title="Click to zoom"
      onError={(e) => {
        console.log(`[FRIENDS STORES] Banner failed to load: ${uStore.banner_url}`);
        // Load default if custom fails
        (e.currentTarget as HTMLImageElement).src = "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg";
      }}
    />
  </div>
</div>

                                {/* Products within uStore (Second Indent) */}
                                <div 
                                  className={`ml-2 space-y-1 ${
                                    uStore.products.length >= 5 
                                      ? 'max-h-48 overflow-y-auto ustore-products-scrollable' 
                                      : ''
                                  }`}
                                >
                                  {uStore.products.length > 0 ? (
                                    uStore.products.map((product) => (
                                      <div
                                        key={product.id}
                                        className="border rounded p-2 text-xs flex items-center gap-2 hover:bg-gray-800 transition cursor-pointer bg-gray-800/30"
                                        onClick={() => onProductView(product)}
                                      >
                                        {product.image_url && (
                                          <img
                                            src={pictureAsset(product.image_url)} data-original={product.image_url}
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
                                            onProductView(product);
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
                            ))
                          ) : (
                            <p className="text-xs text-gray-500 italic">No stores yet</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center text-muted-foreground py-4 text-sm">
                    {user ? "No friends or friend products yet" : "Log in to see friends' products"}
                  </div>
                )}
              </div>
            </div>

       {/* BOTTOM LEFT: My Store - WITH ADD BUTTON AND SCROLLBAR */}
            <div className="border rounded-lg p-4 flex flex-col h-full">
              <div className="flex justify-between items-center mb-3 sticky top-0 bg-background z-10">
                <h3 className="font-bold">My Store</h3>
                {canAddProducts && (
                  <Button 
                    size="sm" 
                    onClick={onAddProductClick}
                    className="uhub-orange-shine bg-orange-400 hover:bg-orange-500 text-white"
                  >
                    <Plus className="h-4 w-4 mr-1" /> Add Product
                  </Button>
                )}
              </div>
              <div 
                className="flex-1 overflow-y-auto space-y-2"
                style={{
                  maxHeight: '480px',
                  scrollbarColor: '#22c55e #1f2937',
                  scrollbarWidth: 'thin'
                }}
              >
                <style>{`
                  div[style*="maxHeight: 480px"]::-webkit-scrollbar {
                    width: 8px;
                  }
                  div[style*="maxHeight: 480px"]::-webkit-scrollbar-track {
                    background: #1f2937;
                  }
                  div[style*="maxHeight: 480px"]::-webkit-scrollbar-thumb {
                    background: #22c55e;
                    border-radius: 4px;
                  }
                  div[style*="maxHeight: 480px"]::-webkit-scrollbar-thumb:hover {
                    background: #16a34a;
                  }
                `}</style>
                {!user ? (
                  <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
                    Log in to manage your store
                  </div>
                ) : user.is_high_high_high_admin === 1 ? (
                  // HIGH-HIGH-HIGH admin: show all products with full details
                  allProductsForAdmin.length > 0 ? (
                    allProductsForAdmin.map((p) => (
                      <div 
                        key={p.id}
                        className="border rounded-lg p-3 flex items-center gap-3 hover:border-orange-400 transition"
                      >
                        {/* Product Image */}
                        <div className="w-12 h-12 flex-shrink-0 rounded border border-gray-700 overflow-hidden">
                          {p.image_url ? (
                            <img 
                              src={pictureAsset(p.image_url)} data-original={p.image_url} 
                              alt={p.name} 
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-gray-800 flex items-center justify-center text-xs text-gray-500">
                              No img
                            </div>
                          )}
                        </div>

                      {/* Product Info */}
<div className="flex-grow min-w-0">
  <p className="font-semibold text-sm truncate">{p.name}</p>
  <div className="flex items-center gap-2 text-xs text-muted-foreground">
    <span>${p.price ? p.price.toFixed(2) : '0.00'}</span>
    {p.user_store_id && <span>Store #{p.user_store_id}</span>}
    {p.user_store_name && <span className="truncate">{p.user_store_name}</span>}
    {p.creator_username && <span>by {p.creator_username}</span>}
  </div>
</div>

                        {/* Action Buttons */}
                        <div className="flex gap-1 flex-shrink-0">
                         <Button
  size="icon"
  variant="ghost"
  className="h-8 w-8 text-blue-400 hover:text-blue-300"
  onClick={() => onProductView(p)}
  title="View product details"
>
  <Eye className="h-4 w-4" />
</Button>
                         <Button
  size="icon"
  variant="ghost"
  className="h-8 w-8 text-green-400 hover:text-green-300"
  onClick={(e) => {
  e.stopPropagation();
  setEditingProduct(p);
  setEditProductModalOpen(true);
}}
  title="Edit product"
>
  <Pencil className="h-4 w-4" />
</Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-red-400 hover:text-red-300"
                            onClick={async () => {
                              if (confirm('Delete this product?')) {
                                try {
                                  const response = await fetch(`/api/products/${p.id}/trash`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                  });
                                  if (response.ok) {
                                    const adminRes = await fetch('/api/products/admin/all');
                                    const adminData = await adminRes.json();
                                    setAllProductsForAdmin(Array.isArray(adminData) ? adminData : []);
                                  }
                                } catch (error) {
                                  console.error('Error deleting product:', error);
                                  alert('Failed to delete product');
                                }
                              }
                            }}
                            title="Delete product"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-muted-foreground py-4 text-sm">
                      No products available
                    </div>
                  )
                ) : (
                  // Regular user: show only their own products with full details
                  userStoreProducts.length > 0 ? (
                    userStoreProducts.map((p) => (
                      <div 
                        key={p.id}
                        className="border rounded-lg p-3 flex items-center gap-3 hover:border-orange-400 transition"
                      >
                        {/* Product Image */}
                        <div className="w-12 h-12 flex-shrink-0 rounded border border-gray-700 overflow-hidden">
                          {p.image_url ? (
                            <img 
                              src={pictureAsset(p.image_url)} data-original={p.image_url} 
                              alt={p.name} 
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-gray-800 flex items-center justify-center text-xs text-gray-500">
                              No img
                            </div>
                          )}
                        </div>

                        {/* Product Info */}
<div className="flex-grow min-w-0">
  <p className="font-semibold text-sm truncate">{p.name}</p>
  <div className="flex items-center gap-2 text-xs text-muted-foreground">
    <span>${p.price ? p.price.toFixed(2) : '0.00'}</span>
    {p.user_store_id && <span>Store #{p.user_store_id}</span>}
    {p.user_store_name && <span className="truncate">{p.user_store_name}</span>}
  </div>
</div>

                        {/* Action Buttons */}
                        <div className="flex gap-1 flex-shrink-0">
                         <Button
  size="icon"
  variant="ghost"
  className="h-8 w-8 text-blue-400 hover:text-blue-300"
  onClick={() => onProductView(p)}
  title="View product details"
>
  <Eye className="h-4 w-4" />
</Button>
<Button
  size="icon"
  variant="ghost"
  className="h-8 w-8 text-green-400 hover:text-green-300"
  onClick={(e) => {
  e.stopPropagation();
  setEditingProduct(p);
  setEditProductModalOpen(true);
}}
  title="Edit product"
>
  <Pencil className="h-4 w-4" />
</Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-red-400 hover:text-red-300"
                            onClick={async () => {
                              if (confirm('Delete this product?')) {
                                try {
                                  const response = await fetch(`/api/products/${p.id}/trash`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                  });
                                  if (response.ok) {
                                    const userRes = await fetch(`/api/products/user/${user.id}`);
                                    const userData = await userRes.json();
                                    setUserStoreProducts(Array.isArray(userData) ? userData : []);
                                  }
                                } catch (error) {
                                  console.error('Error deleting product:', error);
                                  alert('Failed to delete product');
                                }
                              }
                            }}
                            title="Delete product"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-muted-foreground py-4 text-sm">
                      {canAddProducts ? "No products yet. Click 'Add Product' to get started!" : "No products yet"}
                    </div>
                  )
                )}
              </div>
            </div>
        
{/* BOTTOM RIGHT: Everything - All Products from All Sources */}
<div className="border rounded-lg p-4 flex flex-col h-full">
  <h3 className="font-bold mb-3">Everything</h3>
  <div className="flex-1 overflow-hidden">
    <EverythingProductsList
      products={everythingProducts}
  isLoading={isLoadingEverythingProducts}
  onProductView={onProductView}
      onAddToCart={(product) => addToMainCart(product, Boolean(user))}
      error={everythingProductsError}
      onRetry={loadEverythingProducts}
    />
  </div>
</div>



            
          </div>
        )}

        {/* PAGES 2-10 REMAIN THE SAME IN REPRESENTING UNION STORES 1-30 */}
       {currentPage > 1 && currentPage <= 9 && (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 h-auto md:h-[70vh]">
    <style>{`
      .store-products-scrollable::-webkit-scrollbar {
        width: 10px;
      }
      .store-products-scrollable::-webkit-scrollbar-track {
        background: #1f2937;
      }
      .store-products-scrollable::-webkit-scrollbar-thumb {
        background: #10b981;
        border-radius: 5px;
      }
      .store-products-scrollable::-webkit-scrollbar-thumb:hover {
        background: #059669;
      }
    `}</style>
    {storePages[currentPage - 1].map((store) => (
  <div key={store?.id || Math.random()} className="border rounded-lg p-4 flex flex-col h-full">
    {store ? (
      <>
        {/* uStore Header with Badge and Banner - NEWLY ADDED FOR PAGES 2-9 */}
        <div className="flex items-center gap-2 py-1 px-2 rounded border border-gray-700 bg-gray-900/50 mb-3">
          {/* uBadge (left) - Fixed size icon */}
          <div className="w-6 h-6 rounded flex-shrink-0 bg-gray-700 overflow-hidden flex items-center justify-center">
            {store.badge_url ? (
              <QueuedImage
                src={pictureAsset(store.badge_url)} data-original={store.badge_url}
                alt={`${store.name} badge`}
                className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition"
                onClick={(e) => {
                  e.stopPropagation();
                  onBadgeZoomOpen?.({ url: store.badge_url, name: store.name });
                }}
                title="Click to zoom"
                onError={(e) => {
                  console.log(`[PAGES 2-9] Badge failed to load: ${store.badge_url}`);
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : (
              <div className="w-full h-full bg-gray-700" />
            )}
          </div>

          {/* uStore Name */}
          <span className="font-semibold text-xs text-cyan-400 flex-shrink-0 whitespace-nowrap">
            {store.displayName || store.name}
          </span>

          {/* uBanner (right) - Takes remaining space */}
          <div className="h-6 rounded flex-grow ml-auto overflow-hidden flex items-center justify-center bg-gray-700" style={{ minWidth: '80px', maxWidth: '150px' }}>
            <QueuedImage
              src={pictureAsset(store.banner_url) || "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg"} data-original={store.banner_url || undefined}
              alt={`${store.name} banner`}
              className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition"
              fallbackSrc="/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg"
              onClick={(e) => {
                e.stopPropagation();
                onBadgeZoomOpen?.({ 
                  url: store.banner_url || "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg", 
                  name: store.name 
                });
              }}
              title="Click to zoom"
              onError={(e) => {
                console.log(`[PAGES 2-9] Banner failed to load: ${store.banner_url}`);
                (e.currentTarget as HTMLImageElement).src = "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg";
              }}
            />
          </div>
        </div>

        {/* Store Products Grid */}
        <div className="store-products-scrollable flex-1 overflow-y-auto mb-3" style={{ maxHeight: '380px' }}>
          <div className="grid grid-cols-2 gap-2">
            {/* 22.082: UnionArena#25's unionToken packs come first, from WooCommerce (shown even while the store's other products load). */}
              {store.number === UNIONTOKEN_STORE && tokenPacks.map(pack => (
                <div
                  key={`uniontokens-${pack.wc_id}`}
                  data-union-token-pack={pack.tokens}
                  className="border rounded-md p-2 relative h-24 group hover:border-orange-400 transition cursor-pointer"
                  style={{ background: 'linear-gradient(to bottom, #3a2a05, #1a1a1a)' }}
                  onClick={() => buyTokenPack(pack)}
                  title={`${packLabel(pack)}: spend them in umiRO on all three servers`}
                >
                  {pack.image_url && <img src={pack.image_url} alt="" className="absolute inset-0 h-full w-full object-cover rounded-md opacity-60" />}
                  <div className="relative z-10 text-xs font-semibold text-white truncate pointer-events-none">{pack.name}</div>
                  <div className="relative z-10 text-[10px] text-amber-300 pointer-events-none">For umiRO</div>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); buyTokenPack(pack); }}
                    className="uhub-store-action uhub-tile-cart absolute bottom-1 right-1 z-20 h-7 w-7 inline-flex items-center justify-center rounded transition"
                    aria-label={`Buy ${pack.name}`}
                    title="Buy"
                  >
                    <ShoppingCart className="h-3 w-3 text-white" />
                  </button>
                  {pack.price && <div className="absolute bottom-1 left-1 z-10 text-xs font-semibold bg-black bg-opacity-60 text-orange-400 px-1 rounded pointer-events-none">${pack.price}</div>}
                </div>
              ))}
            {loadingStoreIds.has(store.number) || storeProducts[store.number] === undefined ? (
              <ProductSkeletons layout="tiles" count={6} />
            ) : storeProductErrors[store.number] ? (
              <div className="col-span-2 text-center text-red-400 py-4 text-sm">
                <p>Products could not be loaded.</p>
                <Button size="sm" variant="outline" onClick={() => loadStoreProducts(store.number)}>Retry</Button>
              </div>
            ) : storeProducts[store.number] && storeProducts[store.number].length > 0 ? (
              <>
              {(storeProducts[store.number] || []).map((product) => (
                <div
                  key={product.id}
                  className="border rounded-md p-2 relative h-24 group hover:border-orange-400 transition cursor-pointer"
                  style={{
                    background: 'linear-gradient(to bottom, #2a2a2a, #1a1a1a)',
                  }}
                >
                  {product.image_url && <ProductQueuedImage src={product.image_url} queue="users" alt="" className="absolute inset-0 h-full w-full object-cover" />}
                  {/* Clickable Overlay - Catches All Clicks Except Eye Button */}
                  <div 
                    className="absolute inset-0 bg-black bg-opacity-40 rounded-md cursor-pointer"
                    onClick={() => {
                      onProductView(product);
                    }}
                  ></div>

                  {/* Product Name */}
                  <div className="relative z-10 text-xs font-semibold text-white truncate pointer-events-none">
                    {product.name}
                  </div>

                  {/* Eye Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onProductView(product);
                    }}
                    className="uhub-store-action absolute bottom-1 right-1 z-20 h-7 w-7 inline-flex items-center justify-center rounded transition"
                    title="View product details"
                  >
                    <Eye className="h-3 w-3 text-white" />
                  </button>

                  {/* Add to cart, left of the Eye (22.061: Through-the-Union items only) */}
                  {sellsThroughUnion(product) && <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void addToMainCart(product, Boolean(user));
                    }}
                    className="uhub-store-action uhub-tile-cart absolute bottom-1 right-9 z-20 h-7 w-7 inline-flex items-center justify-center rounded transition"
                    aria-label={`Add ${product.name} to cart`}
                    title="Add to cart"
                  >
                    <ShoppingCart className="h-3 w-3 text-white" />
                  </button>}

                  {/* Price */}
                  {product.price && (
                    <div className="absolute bottom-1 left-1 z-10 text-xs font-semibold bg-black bg-opacity-60 text-orange-400 px-1 rounded pointer-events-none">
                      ${product.price.toFixed(2)}
                    </div>
                  )}
                </div>
              ))}
              </>
            ) : store.number === UNIONTOKEN_STORE && tokenPacks.length > 0 ? null : (
              <div className="col-span-2 text-center text-muted-foreground py-4 text-sm">
                No products yet
              </div>
            )}
          </div>
        </div>

        {/* Page Navigation */}
        <div className="border-t pt-2 mt-auto">
          <div className="flex justify-between items-center mb-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => startTransition(() => setCurrentPage(prev => Math.max(1, prev - 1)))}
              disabled={currentPage === 1}
              className="text-xs"
            >
              ← Previous
            </Button>
            <span className="text-xs font-semibold">Page {currentPage} of 10</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => startTransition(() => setCurrentPage(prev => Math.min(10, prev + 1)))}
              disabled={currentPage === 10}
              className="text-xs"
            >
              Next →
            </Button>
          </div>
        </div>
      </>
    ) : (
      <div className="bg-muted rounded-md flex items-center justify-center text-muted-foreground flex-1">
        Coming Soon
      </div>
    )}
  </div>
))}
  </div>
)}

   {currentPage > 9 && (
  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 h-auto md:h-[70vh]">
    <style>{`
      .user-store-scrollable::-webkit-scrollbar {
        width: 10px;
      }
      .user-store-scrollable::-webkit-scrollbar-track {
        background: #1f2937;
      }
      .user-store-scrollable::-webkit-scrollbar-thumb {
        background: #06b6d4;
        border-radius: 5px;
      }
      .user-store-scrollable::-webkit-scrollbar-thumb:hover {
        background: #0891b2;
      }
    `}</style>
    {storePages && storePages[currentPage - 1] && storePages[currentPage - 1].length > 0 ? (
      storePages[currentPage - 1].map((userStore, idx) => (
        userStore ? (
          <div key={userStore.id} className="border rounded-lg p-4 flex flex-col h-full">
            {/* uStore Header with Badge and Banner */}
            <div className="flex items-center gap-2 py-1 px-2 rounded border border-gray-700 bg-gray-900/50 mb-3">
              {/* uBadge (left) - Fixed size icon */}
              <div className="w-6 h-6 rounded flex-shrink-0 bg-gray-700 overflow-hidden flex items-center justify-center">
                {userStore.badge_url ? (
                  <QueuedImage
                    src={pictureAsset(userStore.badge_url)} data-original={userStore.badge_url}
                    alt={`${userStore.name} badge`}
                    className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition"
                    onClick={(e) => {
                      e.stopPropagation();
                      onBadgeZoomOpen?.({ url: userStore.badge_url, name: userStore.name });
                    }}
                    title="Click to zoom"
                    onError={(e) => {
                      console.log(`[PAGE 10+] Badge failed to load: ${userStore.badge_url}`);
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="w-full h-full bg-gray-700" />
                )}
              </div>

              {/* uStore Name */}
              <span className="font-semibold text-xs text-cyan-400 flex-shrink-0 whitespace-nowrap">
                {userStore.name}
              </span>

              {/* uBanner (right) - Takes remaining space */}
              <div className="h-6 rounded flex-grow ml-auto overflow-hidden flex items-center justify-center bg-gray-700" style={{ minWidth: '80px', maxWidth: '150px' }}>
                <QueuedImage
                  src={pictureAsset(userStore.banner_url) || "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg"} data-original={userStore.banner_url || undefined}
                  alt={`${userStore.name} banner`}
                  className="w-full h-full object-cover cursor-pointer hover:opacity-80 transition"
                  fallbackSrc="/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg"
                  onClick={(e) => {
                    e.stopPropagation();
                    onBadgeZoomOpen?.({ 
                      url: userStore.banner_url || "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg", 
                      name: userStore.name 
                    });
                  }}
                  title="Click to zoom"
                  onError={(e) => {
                    console.log(`[PAGE 10+] Banner failed to load: ${userStore.banner_url}`);
                    // Load default if custom fails
                    (e.currentTarget as HTMLImageElement).src = "/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg";
                  }}
                />
              </div>
            </div>

            {/* Subtitle and Description */}
            <div className="mb-3">
              {userStore.subtitle && (
                <p className="text-xs text-gray-400">{userStore.subtitle}</p>
              )}
              {userStore.store_owner_username && (
                <p className="text-xs text-gray-500">by {userStore.store_owner_username}</p>
              )}
            </div>

            {userStore.description && (
              <p className="text-xs text-gray-500 mb-3 line-clamp-2">{userStore.description}</p>
            )}

            <div 
              className="user-store-scrollable flex-1 overflow-y-auto"
              style={{
                maxHeight: '380px'
              }}
            >
              {userStore.products && userStore.products.length > 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  {userStore.products.map((product) => (
  <div
    key={product.id}
    className="border rounded-md p-2 relative h-24 group hover:border-orange-400 transition cursor-pointer"
    style={{
      backgroundImage: product.image_url ? `url('${pictureAsset(product.image_url)}')` : 'linear-gradient(to bottom, #2a2a2a, #1a1a1a)',
      backgroundSize: 'cover',
      backgroundPosition: 'center'
    }}
  >
    {/* Clickable Overlay - Catches All Clicks Except Eye Button */}
    <div 
      className="absolute inset-0 bg-black bg-opacity-40 rounded-md cursor-pointer"
      onClick={() => {
        onProductView(product);
      }}
    ></div>

    {/* Product Name */}
    <div className="relative z-10 text-xs font-semibold text-white truncate pointer-events-none">
      {product.name}
    </div>

    {/* Price Badge */}
    {product.price && (
      <div className="absolute bottom-1 left-1 z-10 text-xs font-semibold bg-black bg-opacity-60 text-orange-400 px-1 rounded pointer-events-none">
        ${product.price.toFixed(2)}
      </div>
    )}

    {/* Eye Button */}
    <button
      onClick={(e) => {
        e.stopPropagation();
        onProductView(product);
      }}
      className="uhub-store-action absolute bottom-1 right-1 z-20 h-7 w-7 inline-flex items-center justify-center rounded transition"
      title="View product details"
    >
      <Eye className="h-3 w-3 text-white" />
    </button>

    {/* Add to cart, left of the Eye (22.061: Through-the-Union items only) */}
    {sellsThroughUnion(product) && <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void addToMainCart(product, Boolean(user));
      }}
      className="uhub-store-action uhub-tile-cart absolute bottom-1 right-9 z-20 h-7 w-7 inline-flex items-center justify-center rounded transition"
      aria-label={`Add ${product.name} to cart`}
      title="Add to cart"
    >
      <ShoppingCart className="h-3 w-3 text-white" />
    </button>}
  </div>
))}
                </div>
              ) : (
                <div className="text-center text-muted-foreground text-sm py-8">
                  No products in this store yet
                </div>
              )}
            </div>
          </div>
        ) : (
          <div key={`empty-${idx}`} className="border rounded-lg p-4 flex items-center justify-center text-muted-foreground h-full">
            Coming Soon
          </div>
        )
      ))
    ) : (
      <>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="border rounded-lg p-4 flex items-center justify-center text-muted-foreground h-full">
            Coming Soon
          </div>
        ))}
      </>
    )}
  </div>
)}
      
      </div>
    </div>
  );
};

export default QuadrantsModal;
