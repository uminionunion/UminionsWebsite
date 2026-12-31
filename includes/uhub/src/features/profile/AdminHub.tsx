// README 13.038 (2026-12-12, Quest 25 — Admin Hub split): the Admin Hub window and the editors only it opens (the
// uHome-Hub "30BKG" editor and the L/C/R/Up/Down carousel editor), moved unchanged out of MainUhubFeatureV001ForMyProfileModal.tsx.
// It is loaded only when a high-high-high admin opens it, so other visitors never download it.
import React, { useState, useEffect, useRef, Suspense } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
// 13.044: Reports (chat rooms, World Feed, direct messages, profiles) and the reactionEmojisButton (moved here from UmiMatch → Reports).
const FriendReportsPanel = React.lazy(() => import('../friends/FriendReportsPanel'));
const ReactionEmojisPanel = React.lazy(() => import('../umimatch/ReactionEmojisPanel'));
const SiteSettingsPanel = React.lazy(() => import('./SiteSettingsPanel')); // 13.056 (Salem F/GG/BB/QQ/JJ), user id 1 only
const DraftUminionMail = React.lazy(() => import('./DraftUminionMail')); // 13.059 (Salem AA)
const StoreAdminPanel = React.lazy(() => import('../store/StoreAdminPanel')); // 21.011 (V3.06): SKU report, seller payouts, switches
const AlertSettingsPage = React.lazy(() => import('./AlertSettingsPage')); // 22.024 (v3.6.01, Salem): every alert switch, one button away (user id 1)
const AdminHelp = React.lazy(() => import('../admin-help/AdminHelp')); // 22.034 (Salem A): what every admin button does and collects
const RadioModerationPanel = React.lazy(() => import('../unionradio/RadioModerationPanel')); // 22.034 (Salem C): delete + ban (uA and top admins)
const WaterfallAdminPanel = React.lazy(() => import('../waterfall/WaterfallAdminPanel')); // README-UnionWaterfall11.md: UnionWaterfall#11 (user id 1)
const GardenBuxAdminPanel = React.lazy(() => import('../gardenbux/GardenBuxAdminPanel')); // 22.044 (Salem D): TheGardenBux admin tools (user id 1)
const ChatroomsAdminPanel = React.lazy(() => import('./ChatroomsAdminPanel')); // 22.082 (Salem I.6): chat titles + backgrounds (user id 1)
const MotionsAdminPanel = React.lazy(() => import('./MotionsAdminPanel')); // 22.082 (Salem H): chatroom 7 motions log (user id 1)
const ChatSafetyAdminPanel = React.lazy(() => import('./ChatSafetyAdminPanel')); // 22.083: raid locks, hold words, held messages (user id 1)
const PassedMotionsPanel = React.lazy(() => import('./PassedMotionsPanel')); // 22.083: the passed-motions wall (user id 1 for now)
const BanAppealsPanel = React.lazy(() => import('./BanAppealsPanel')); // 22.083: one appeal per ban (user id 1)
const UmiroAdminPanel = React.lazy(() => import('../umiro/UmiroAdminPanel')); // 22.071 (Salem, 2026-12-27): umiRO players, health and log (user id 1)
const UMIMATCH_ADMIN_ID = 1; // the reaction-emoji upload is UmiMatch's admin (user id 1) only, as before
import { Button } from '../../components/ui/button';
import {
  getManagedCarouselLimit, isAcceptedCaptionUrl, normalizeCaptionUrl, parseCaptionStyle, UHOME_HUB_TITLE_MAX, uHomeHubButtonsChangedEvent,
  type ManagedCarouselAdminTarget, type ManagedCarouselItem, type ManagedCarouselSlot, type UHomeHubButtonSetting,
} from './admin-hub-shared';

type UHomeHubButtonDraft = UHomeHubButtonSetting & { file?: File; preview?: string; removeImage?: boolean };

const UHomeHubButtonsAdminModal = ({ onClose }: { onClose: () => void }) => {
  const [drafts, setDrafts] = useState<UHomeHubButtonDraft[]>([]);
  const [original, setOriginal] = useState<UHomeHubButtonSetting[]>([]);
  const [loadError, setLoadError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const draftsRef = useRef<UHomeHubButtonDraft[]>([]);
  draftsRef.current = drafts;
  useEffect(() => {
    fetch('/api/uhome-hub-buttons', { credentials: 'include', cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error(`Unable to load the uHome-Hub buttons (${response.status}).`);
        const data: { buttons?: UHomeHubButtonSetting[] } = await response.json();
        if (!Array.isArray(data.buttons)) throw new Error('The uHome-Hub response was invalid.');
        setOriginal(data.buttons);
        setDrafts(data.buttons.map(button => ({ ...button })));
      })
      .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : 'Unable to load the uHome-Hub buttons.'));
    return () => draftsRef.current.forEach(draft => { if (draft.preview) URL.revokeObjectURL(draft.preview); });
  }, []);
  const update = (number: number, change: Partial<UHomeHubButtonDraft>) => setDrafts(current => current.map(draft => {
    if (draft.number !== number) return draft;
    if (draft.preview && ('file' in change || change.removeImage)) URL.revokeObjectURL(draft.preview);
    return { ...draft, ...change };
  }));
  const handleSave = async () => {
    const changed = drafts.filter(draft => {
      const saved = original.find(button => button.number === draft.number);
      return draft.file || draft.removeImage || draft.title.trim() !== (saved?.title || '');
    });
    if (!changed.length) return onClose();
    if (changed.some(draft => draft.title.trim().length > UHOME_HUB_TITLE_MAX)) return alert(`Titles can be up to ${UHOME_HUB_TITLE_MAX} characters.`);
    const formData = new FormData();
    const uploads: File[] = [];
    formData.append('buttons', JSON.stringify(changed.map(draft => ({
      number: draft.number,
      title: draft.title.trim(),
      uploadIndex: draft.file ? uploads.push(draft.file) - 1 : null,
      removeImage: !draft.file && !!draft.removeImage,
    }))));
    uploads.forEach(file => formData.append('images', file));
    setIsSaving(true);
    try {
      const response = await fetch('/api/uhome-hub-buttons', { method: 'POST', credentials: 'include', body: formData });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Unable to save (${response.status}).`);
      window.dispatchEvent(new Event(uHomeHubButtonsChangedEvent));
      onClose();
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Unable to save the uHome-Hub buttons.');
    } finally {
      setIsSaving(false);
    }
  };
  return <div className="uhub-admin-text14 fixed inset-0 z-[100300] flex items-center justify-center bg-black/75 p-4">
    <div role="dialog" aria-modal="true" aria-label="uHome-Hub button titles and backgrounds" className="uhub-uhome-hub-buttons-admin max-h-[86vh] w-[92vw] max-w-3xl overflow-y-auto rounded-md border bg-black p-4 text-white">
      <div className="mb-3 flex items-center justify-between"><h3 className="font-bold">uHome-Hub buttons #01–#30: titles &amp; background images</h3><Button type="button" variant="outline" size="sm" onClick={onClose}>Close</Button></div>
      <p className="my-2 text-xs text-muted-foreground">Leave a title blank to show the button number. Background images are optional; buttons without one stay transparent.</p>
      {loadError ? <p className="py-5 text-center text-red-400">{loadError}</p> : !drafts.length ? <p className="py-5 text-center">Loading buttons…</p> : <div className="space-y-2">
        {drafts.map(draft => {
          const label = `#${String(draft.number).padStart(2, '0')}`;
          const image = draft.preview || (draft.removeImage ? '' : draft.image_url);
          return <div key={draft.number} className="grid grid-cols-[120px_1fr] items-center gap-2 rounded border p-2 text-xs" data-uhome-hub-button={draft.number}>
            <div className="flex h-10 items-center justify-center overflow-hidden rounded border border-gray-700 bg-cover bg-center px-1 font-semibold text-white" style={{ backgroundImage: image ? `url("${image}")` : undefined, textShadow: image ? '0 1px 3px #000' : undefined }}>
              <span className="truncate">{draft.title.trim() || label}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-8 font-bold">{label}</span>
              <input value={draft.title} maxLength={UHOME_HUB_TITLE_MAX} onChange={event => update(draft.number, { title: event.target.value })} placeholder={`Title (blank = ${label})`} aria-label={`Title for button ${label}`} className="min-w-[140px] flex-1 rounded border bg-gray-900 p-1 text-white" style={{ color: '#ffffff', fontSize: '12px' }} />
              <Button type="button" size="sm" variant="outline" onClick={event => (event.currentTarget.nextElementSibling as HTMLInputElement | null)?.click()}>{image ? 'Change image' : 'Add image'}</Button>
              <input type="file" accept="image/*" className="hidden" aria-label={`Background image for button ${label}`} onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) update(draft.number, { file, preview: URL.createObjectURL(file), removeImage: false });
              }} />
              {image && <Button type="button" size="sm" variant="destructive" onClick={() => update(draft.number, { file: undefined, preview: undefined, removeImage: true })}>Remove image</Button>}
            </div>
          </div>;
        })}
      </div>}
      <Button type="button" className="mt-3" disabled={isSaving || !drafts.length} onClick={handleSave}>{isSaving ? 'Saving…' : 'Save'}</Button>
    </div>
  </div>;
};

// "30BKG" button: only a high-high-high admin sees it; it edits the uHome-Hub #01-#30 titles and background images.
const UHomeHubButtonsAdminButton = ({ small = false }: { small?: boolean }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        className={`uhub-30bkg-button font-bold hover:opacity-90 ${small ? 'text-xs h-8' : 'text-sm'}`}
        style={{ backgroundColor: '#FFDAB9', color: '#0B1F4D' }}
        title="uHome-Hub #01-#30 titles and background images"
        onClick={() => setOpen(true)}
      >30BKG</Button>
      {open && <UHomeHubButtonsAdminModal onClose={() => setOpen(false)} />}
    </>
  );
};

// Admin Hub: the one place for every high-high-high admin editor button. Each button opens the same editor it always has.
const AdminHubModal = ({ welcomeButton, onClose, onOpenUnionNews14Modal, onOpenManagedCarouselAdmin, onOpenTraffic, limited = false }: {
  limited?: boolean; // 22.034 (Salem C): a limited admin (user id 10 "uA") sees only adminHelp, UnionRadio#15 moderation and Traffic
  welcomeButton: React.ReactNode; // the "T" welcome-title button, made in the hub (it needs the hub's SitePageModal)
  onClose: () => void;
  onOpenUnionNews14Modal: () => void;
  onOpenManagedCarouselAdmin: (slot: ManagedCarouselAdminTarget) => void;
  onOpenTraffic?: () => void; // 13.056 (Salem J): phones have no top-left Traffic button, so it is here
}) => {
  const { user } = useAuth();
  const [panel, setPanel] = useState<'reports' | 'emojis' | 'settings' | 'mail' | 'store' | 'alerts' | 'help' | 'radiomod' | 'gardenbux' | 'chatrooms' | 'motions' | 'chatsafety' | 'passedmotions' | 'appeals' | 'umiro' | null>(null);
  // 22.034: the two buttons every admin of the Admin Hub gets (adminHelp; moderation only for UnionRadio moderators + top admins).
  const helpButton = <Button className="bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold" onClick={() => setPanel('help')} data-admin-help>adminHelp</Button>;
  const radioModButton = (limited ? user?.is_radio_moderator === 1 : true)
    ? <Button className="bg-purple-700 hover:bg-purple-800 text-white text-sm font-bold" onClick={() => setPanel('radiomod')} data-admin-radio-mod>UnionRadio#15 moderation</Button> : null;
  const [category, setCategory] = useState<'pictures' | 'people' | 'site'>('pictures'); // 13.059 (Salem B.2.9): category pages
  // README-UnionWaterfall11.md (v5.01.02): its own open state, so the shared panel list above stays word for word main's.
  const [waterfallOpen, setWaterfallOpen] = useState(false);
  // 22.036 (Salem C): uhub-admin-text14 = 14px text in the Admin Hub and every window it opens (index.css; display: contents).
  return <div className="uhub-admin-text14 contents">
  <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/75 p-4">
    <div role="dialog" aria-modal="true" aria-label="Admin Hub" className="uhub-admin-hub w-[92vw] max-w-xl rounded-md border bg-black p-4 text-white">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-bold">Admin Hub</h3>
        <Button type="button" variant="outline" size="icon" aria-label="Close Admin Hub" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
      {limited ? <div className="uhub-admin-button-row flex min-w-0 flex-wrap items-center gap-2" data-admin-limited>
        {helpButton}
        {radioModButton}
        {onOpenTraffic && user?.can_view_traffic === 1 && <Button className="uhub-orange-shine bg-orange-600 hover:bg-orange-700 text-black text-sm font-bold" onClick={onOpenTraffic} data-admin-traffic>Traffic</Button>}
        {!onOpenTraffic && user?.can_view_traffic === 1 && <p className="w-full text-xs text-gray-400">Traffic is the top-left button.</p>}
      </div> : <>
      <div className="mb-3 flex flex-wrap items-center gap-2">{helpButton}<span className="text-xs text-gray-400">What each button does, and the steps in order.</span></div>
      {/* 13.059 (Salem B.2.9): the buttons are split into category pages. ~~one row of every button~~ (out of date) */}
      <div className="mb-3 flex flex-wrap gap-1" role="tablist" aria-label="Admin Hub pages">
        {([['pictures', 'Pictures + carousels'], ['people', 'Members + reports'], ['site', 'Site + traffic']] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={category === key} onClick={() => setCategory(key)} data-admin-category={key}
            className={`rounded px-3 py-1 text-xs font-semibold ${category === key ? 'uhub-orange-shine bg-orange-600 text-black' : 'border border-gray-700 bg-transparent text-gray-200'}`}>{label}</button>
        ))}
      </div>
      {category === 'pictures' && <div className="uhub-admin-button-row flex min-w-0 flex-wrap items-center gap-2">
        <Button className="bg-green-700 hover:bg-green-800 text-white text-sm" onClick={onOpenUnionNews14Modal}>Add Images?</Button>
        <Button className="bg-yellow-400 hover:bg-yellow-500 text-black text-sm" onClick={() => onOpenManagedCarouselAdmin('left')}>L</Button>
        <Button className="bg-gray-300 hover:bg-gray-200 text-[#b87333] font-extrabold text-sm" title="CenterImageCarousel" onClick={() => onOpenManagedCarouselAdmin('center')}>C</Button>
        <Button className="bg-blue-600 hover:bg-blue-700 text-white text-sm" onClick={() => onOpenManagedCarouselAdmin('right')}>R</Button>
        <Button className="bg-pink-500 hover:bg-pink-600 text-white text-sm" onClick={() => onOpenManagedCarouselAdmin('cover')}>Up</Button>
        <Button className="bg-purple-600 hover:bg-purple-700 text-white text-sm" onClick={() => onOpenManagedCarouselAdmin('bottom')}>Down</Button>
        {welcomeButton}
        <UHomeHubButtonsAdminButton />
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-gradient-to-br from-cyan-500 to-indigo-700 hover:from-cyan-400 hover:to-indigo-600 text-white text-sm font-bold" onClick={() => setPanel('chatrooms')} data-admin-chatrooms>💬 Chatrooms</Button>}
      </div>}
      {category === 'people' && <div className="uhub-admin-button-row flex min-w-0 flex-wrap items-center gap-2">
        <Button className="bg-red-700 hover:bg-red-800 text-white text-sm" onClick={() => setPanel('reports')}>Reports</Button>
        <Button className="bg-amber-500 hover:bg-amber-600 text-black text-sm font-bold" onClick={() => setPanel('mail')} data-admin-draft-mail>Draft uminionMail</Button>
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-green-600 hover:bg-green-700 text-white text-sm" onClick={() => setPanel('emojis')}>reactionEmojisButton</Button>}
        {radioModButton}
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-gradient-to-b from-green-500 to-green-700 hover:from-green-400 hover:to-green-600 text-yellow-100 text-sm font-bold" onClick={() => setPanel('gardenbux')} data-admin-gardenbux>🐝 TheGardenBux</Button>}
        {/* README-UnionWaterfall11.md (V5.01.01): contested postings, businesses to verify, reports, bans, log (user id 1) */}
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="uhub-waterfall-apply text-black text-sm font-bold" onClick={() => { setPanel(null); setWaterfallOpen(true); }} data-admin-waterfall>U$ UnionWaterfall#11</Button>}
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-gradient-to-br from-yellow-300 to-amber-600 hover:from-yellow-200 hover:to-amber-500 text-black text-sm font-bold" onClick={() => setPanel('motions')} data-admin-motions>🗳 Motions</Button>}
        {/* 22.083 (Salem): chat safety tools, the passed-motions wall and ban appeals (user id 1 only) */}
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-gradient-to-br from-slate-500 to-slate-800 hover:from-slate-400 hover:to-slate-700 text-white text-sm font-bold" onClick={() => setPanel('chatsafety')} data-admin-chat-safety>🛡 Chat safety</Button>}
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-gradient-to-br from-stone-200 to-stone-500 hover:from-stone-100 hover:to-stone-400 text-black text-sm font-bold" onClick={() => setPanel('passedmotions')} data-admin-passed-motions>🏛 Passed motions</Button>}
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-gradient-to-br from-rose-500 to-rose-800 hover:from-rose-400 hover:to-rose-700 text-white text-sm font-bold" onClick={() => setPanel('appeals')} data-admin-ban-appeals>⚖ Ban appeals</Button>}
      </div>}
      {category === 'site' && <div className="uhub-admin-button-row flex min-w-0 flex-wrap items-center gap-2">
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-sky-600 hover:bg-sky-700 text-white text-sm" onClick={() => setPanel('settings')} data-admin-site-settings>Site settings</Button>}
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-red-600 hover:bg-red-700 text-white text-sm font-bold" onClick={() => setPanel('alerts')} data-admin-alerts>Alerts</Button>}
        <Button className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold" onClick={() => setPanel('store')} data-admin-store>Store</Button>
        {user?.id === UMIMATCH_ADMIN_ID && <Button className="bg-amber-500 hover:bg-amber-400 text-black text-sm font-bold" onClick={() => setPanel('umiro')} data-admin-umiro>⚔ umiRO</Button>}
        {onOpenTraffic && <Button className="uhub-orange-shine bg-orange-600 hover:bg-orange-700 text-black text-sm font-bold" onClick={onOpenTraffic} data-admin-traffic>Traffic</Button>}
        {user?.id !== UMIMATCH_ADMIN_ID && !onOpenTraffic && <p className="text-xs text-gray-400">Site settings are for user id 1; Traffic is the top-left button.</p>}
      </div>}
      </>}
    </div>
  </div>
  <Suspense fallback={null}>
    {panel === 'reports' && <FriendReportsPanel onClose={() => setPanel(null)} />}
    {panel === 'emojis' && <ReactionEmojisPanel onClose={() => setPanel(null)} />}
    {panel === 'settings' && <SiteSettingsPanel onClose={() => setPanel(null)} />}
    {panel === 'mail' && <DraftUminionMail onClose={() => setPanel(null)} />}
    {panel === 'store' && <StoreAdminPanel onClose={() => setPanel(null)} />}
    {panel === 'help' && <AdminHelp onClose={() => setPanel(null)} />}
    {panel === 'radiomod' && <RadioModerationPanel onClose={() => setPanel(null)} />}
    {waterfallOpen && <WaterfallAdminPanel onClose={() => setWaterfallOpen(false)} />}
    {panel === 'gardenbux' && <GardenBuxAdminPanel onClose={() => setPanel(null)} />}
    {panel === 'chatrooms' && <ChatroomsAdminPanel onClose={() => setPanel(null)} />}
    {panel === 'motions' && <MotionsAdminPanel onClose={() => setPanel(null)} />}
    {panel === 'chatsafety' && <ChatSafetyAdminPanel onClose={() => setPanel(null)} />}
    {panel === 'passedmotions' && <PassedMotionsPanel onClose={() => setPanel(null)} />}
    {panel === 'appeals' && <BanAppealsPanel onClose={() => setPanel(null)} />}
    {panel === 'umiro' && <UmiroAdminPanel onClose={() => setPanel(null)} />}
    {panel === 'alerts' && (
      <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-2">
        <div role="dialog" aria-modal="true" aria-label="Alerts" className="flex max-h-[92vh] w-[96vw] max-w-2xl flex-col rounded-md border bg-black p-3 text-white">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-bold">Alerts</h3>
            <Button type="button" variant="outline" size="icon" aria-label="Close Alerts" onClick={() => setPanel(null)}><X className="h-4 w-4" /></Button>
          </div>
          <p className="mb-2 text-xs text-gray-400">Turn each alert on or off, choose what it watches and who gets the email. Saved for the whole site.</p>
          <div className="min-h-0 flex-1 overflow-y-auto"><AlertSettingsPage /></div>
        </div>
      </div>
    )}
  </Suspense>
  </div>;
};

export const ManagedCarouselAdminModal = ({ slot, onClose }: { slot: ManagedCarouselAdminTarget | null; onClose: () => void }) => {
  const [activeLeftSlot, setActiveLeftSlot] = useState<'left-top' | 'left'>('left');
  const [items, setItems] = useState<Array<ManagedCarouselItem & { file?: File }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const activeSlot: ManagedCarouselSlot = slot === 'left' ? activeLeftSlot : slot === 'right' ? 'right' : slot === 'cover' ? 'cover' : slot === 'center' ? 'center' : 'bottom';
  const maxItems = getManagedCarouselLimit(activeSlot);
  const isBottom = activeSlot === 'bottom';
  const supportsButton = activeSlot === 'cover' || isBottom;
  const slotLabel = slot === 'left' ? (activeSlot === 'left-top' ? 'upper left' : 'lower left') : slot === 'cover' ? 'cover image' : slot === 'bottom' ? 'bottom promo' : slot === 'center' ? 'center image' : 'right';
  useEffect(() => {
    if (!slot) return;
    let cancelled = false;
    setItems([]);
    setLoadError('');
    setIsLoading(true);
    fetch(`/api/carousels/${activeSlot}/items`, { credentials: 'include', cache: 'no-store' }) // 13.041: the editor always sees the saved list
      .then(async response => {
        if (!response.ok) throw new Error(`Unable to load carousel (${response.status}).`);
        const data: { items?: ManagedCarouselItem[] } = await response.json();
        if (!Array.isArray(data.items)) throw new Error('The carousel response was invalid.');
        if (!cancelled) setItems(data.items.map(item => ({ ...item, isUrl: !!item.website, style: activeSlot === 'bottom' ? parseCaptionStyle(item.description) : undefined })));
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : 'Unable to load carousel.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => { cancelled = true; };
  }, [activeSlot, slot]);
  if (!slot) return null;
  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (items.length > maxItems) return alert(`This collection can contain up to ${maxItems} entries.`);
    if (supportsButton && items.some(item => item.button_number != null && (!Number.isInteger(item.button_number) || item.button_number < 1 || item.button_number > 10000))) return alert('Choose a whole button number from 1 to 10000.');
    if (isBottom) {
      if (items.some(item => !item.image_url && !item.file && !(item.title || '').trim())) return alert('Each entry needs an image or a caption.');
      if (items.some(item => item.isUrl && !isAcceptedCaptionUrl(item.website || ''))) return alert('Caption URLs must start with http://, https:// or www.');
    } else if (items.some(item => !item.image_url && !item.file)) return alert('Each carousel item needs an image.');
    setIsSubmitting(true);
    const formData = new FormData();
    const uploads: File[] = [];
    const serializedItems = items.map(item => {
      const uploadIndex = item.file ? uploads.push(item.file) - 1 : null;
      return {
        id: item.id ?? null,
        uploadIndex,
        title: item.title || '',
        description: isBottom ? JSON.stringify(item.style || {}) : item.description || '',
        price: item.price || '',
        website: isBottom && !item.isUrl ? '' : isBottom ? normalizeCaptionUrl(item.website || '') : (item.website || '').trim(),
        ...(supportsButton ? { button_number: item.button_number ?? null } : {}),
      };
    });
    uploads.forEach(file => formData.append('images', file));
    formData.append('items', JSON.stringify(serializedItems));
    try {
      const response = await fetch(`/api/carousels/${activeSlot}/items/replace`, { method: 'POST', credentials: 'include', body: formData });
      if (!response.ok) throw new Error((await response.json()).error || 'Upload failed');
      window.dispatchEvent(new CustomEvent('uhub-managed-carousel-updated', { detail: { slot: activeSlot } }));
      onClose();
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Upload failed');
    } finally {
      setIsSubmitting(false);
    }
  };
  return <div className="uhub-admin-text14 fixed inset-0 z-[100300] flex items-center justify-center bg-black/75 p-4">
    <form onSubmit={handleSubmit} className="max-h-[86vh] w-[92vw] max-w-3xl overflow-y-auto rounded-md border bg-black p-4 text-white">
      <div className="mb-3 flex items-center justify-between"><h3 className="font-bold">Edit {slotLabel} carousel ({items.length}/{maxItems})</h3><Button type="button" variant="outline" size="sm" onClick={onClose}>Close</Button></div>
      {slot === 'left' && <div className="mb-3 flex gap-2">
        <Button type="button" size="sm" variant={activeLeftSlot === 'left-top' ? 'default' : 'outline'} onClick={() => setActiveLeftSlot('left-top')}>Above uHome-Hub</Button>
        <Button type="button" size="sm" variant={activeLeftSlot === 'left' ? 'default' : 'outline'} onClick={() => setActiveLeftSlot('left')}>Below uHome-Hub</Button>
      </div>}
      {slot === 'cover' && <p className="my-2 text-xs text-muted-foreground">Manage up to 10 entries, including the editable default cover. While that default entry is present, members see their own cover in its place. Images use the shared queue with 5 seconds between visits.</p>}
      {slot === 'center' && <p className="my-2 text-xs text-muted-foreground">Manage up to 49 entries, including the editable or removable anchor image. Captions are optional. Images use the shared queue with 5 seconds between visits.</p>}
      {isBottom && <p className="my-2 text-xs text-muted-foreground">Manage up to 10 image and/or caption entries, including the membership caption and umiMatch banner. All entries can be edited, reordered or removed.</p>}
      <p className="my-2 text-xs text-muted-foreground">Manage images, captions, prices, and order. Existing images stay in place unless replaced or removed.</p>
      {isLoading ? <p className="py-5 text-center">Loading carousel…</p> : loadError ? <p className="py-5 text-center text-red-400">{loadError}</p> : <div className="space-y-2">
        {items.map((item, index) => <div key={item.id ?? `new-${index}`} className="grid grid-cols-[72px_1fr] gap-2 rounded border p-2 text-xs">
          <div className="space-y-1">
            {item.file ? <span className="block h-16 w-16 overflow-hidden rounded break-all">{item.file.name}</span> : item.image_url ? <img src={item.image_url} alt="" className="h-16 w-16 rounded object-cover" /> : <span className="block h-16 w-16 rounded bg-gray-800" />}
            <input type="file" accept="image/*" aria-label={`Replace image ${index + 1}`} onChange={event => {
              const file = event.target.files?.[0];
              if (file) setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, file } : entry));
            }} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={item.title || ''} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, title: event.target.value } : entry))} placeholder="Caption/title" className="rounded border bg-gray-900 p-1" />
            {supportsButton && (item.image_url || item.file) && <div className="col-span-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2"><input type="checkbox" checked={item.button_number != null} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, button_number: event.target.checked ? 3 : null } : entry))} />Would you like to associate this image with a button?</label>
              {item.button_number != null && <label>Button number (1-10,000)<input type="number" min={1} max={10000} step={1} required value={Number.isNaN(item.button_number) ? '' : item.button_number} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, button_number: event.target.value === '' ? Number.NaN : Number(event.target.value) } : entry))} className="ml-2 w-24 rounded border bg-gray-900 p-1" /></label>}
            </div>}
            {isBottom ? <>
              <label className="flex items-center gap-1"><input type="checkbox" checked={!!item.isUrl} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, isUrl: event.target.checked } : entry))} />Is this caption a URL?</label>
              <div className="col-span-2 flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1">Color<input type="color" value={item.style?.color || '#ffffff'} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, style: { ...entry.style, color: event.target.value } } : entry))} /></label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={!!item.style?.bold} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, style: { ...entry.style, bold: event.target.checked } } : entry))} /><b>Bold</b></label>
                <label className="flex items-center gap-1"><input type="checkbox" checked={!!item.style?.italic} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, style: { ...entry.style, italic: event.target.checked } } : entry))} /><i>Italic</i></label>
                <label className="flex items-center gap-1">Size<input type="number" min={8} max={32} value={item.style?.size || 14} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, style: { ...entry.style, size: Math.min(32, Math.max(8, Number(event.target.value) || 14)) } } : entry))} className="w-14 rounded border bg-gray-900 p-1" />px</label>
              </div>              {item.isUrl ? <input value={item.website || ''} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, website: event.target.value } : entry))} placeholder="https://..." className="rounded border bg-gray-900 p-1" /> : <span />}
            </> : <>
              <input value={item.description || ''} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, description: event.target.value } : entry))} placeholder="Description" className="rounded border bg-gray-900 p-1" />
              <input value={item.price || ''} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, price: event.target.value } : entry))} placeholder="Price/button text" className="rounded border bg-gray-900 p-1" />
              <input value={item.website || ''} onChange={event => setItems(current => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, website: event.target.value } : entry))} placeholder="Website" className="rounded border bg-gray-900 p-1" />
            </>}
            <div className="col-span-2 flex justify-end gap-1">
              <Button type="button" size="sm" variant="outline" disabled={index === 0} onClick={() => setItems(current => current.map((entry, itemIndex) => itemIndex === index - 1 ? current[index] : itemIndex === index ? current[index - 1] : entry))}>Move up</Button>
              <Button type="button" size="sm" variant="outline" disabled={index === items.length - 1} onClick={() => setItems(current => current.map((entry, itemIndex) => itemIndex === index + 1 ? current[index] : itemIndex === index ? current[index + 1] : entry))}>Move down</Button>
              <Button type="button" size="sm" variant="destructive" onClick={() => setItems(current => current.filter((_, itemIndex) => itemIndex !== index))}>Remove</Button>
            </div>
          </div>
        </div>)}
      </div>
      }
      <Button type="button" className="mt-3 mr-2" variant="outline" disabled={items.length >= maxItems || isLoading || !!loadError} onClick={() => setItems(current => [...current, { image_url: '', title: '', description: '', price: '', website: '' }])}>Add image</Button>
      <Button type="submit" className="mt-3" disabled={isSubmitting || isLoading || !!loadError}>{isSubmitting ? 'Saving...' : 'Save carousel'}</Button>
    </form>
  </div>;
};

export default AdminHubModal;
