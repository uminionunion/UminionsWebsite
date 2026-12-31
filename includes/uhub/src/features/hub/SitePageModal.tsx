// The About Us / Terms / Welcome window: shows the saved page, and lets admins edit it (13.041, moved out of
// MainUhubFeatureV001ForMyProfileModal.tsx; loaded only when opened, see site-pages.tsx and the hub file).
import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { SitePageData, SitePageKey, sanitizeSitePageHtml, sitePageConfig, useSitePage } from './site-pages';
import { X } from 'lucide-react';

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const SitePageModal = ({ pageKey, isAdmin, onClose, onChanged, defaultContent = '', introduction }: { pageKey: SitePageKey; isAdmin: boolean; onClose: () => void; onChanged: () => void; defaultContent?: string; introduction?: React.ReactNode }) => {
  const config = sitePageConfig[pageKey];
  const { page, setPage, loaded } = useSitePage(pageKey);
  const shownContent = page.content || (defaultContent ? escapeHtml(defaultContent) : '');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [textColor, setTextColor] = useState('#ffffff');

  useEffect(() => {
    if (isEditing && editorRef.current) editorRef.current.innerHTML = sanitizeSitePageHtml(loaded ? shownContent : page.content);
    // Only seed the editor when edit mode starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing]);

  const save = async (body: Partial<SitePageData>) => {
    const response = await fetch(`/api/site-pages/${pageKey}`, { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Could not save.');
    const data: SitePageData = await response.json();
    setPage(data);
    onChanged();
  };

  const handleUpdateOrSave = async () => {
    if (!isEditing) return setIsEditing(true);
    setIsSaving(true);
    try {
      const lastUpdated = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
      await save({ content: editorRef.current?.innerHTML || '', lastUpdated });
      setIsEditing(false);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not save.');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleEnabled = async () => {
    try { await save({ enabled: !page.enabled }); } catch (error) { alert(error instanceof Error ? error.message : 'Could not update.'); }
  };

  const format = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
  };

  const uploadImage = async (file: File) => {
    const formData = new FormData();
    formData.append('image', file);
    const response = await fetch(`/api/site-pages/${pageKey}/image`, { method: 'POST', credentials: 'include', body: formData });
    if (!response.ok) return alert((await response.json().catch(() => ({}))).error || 'Image upload failed.');
    const { url } = await response.json();
    format('insertImage', url);
  };

  const toolbarButton = 'rounded border border-white/20 bg-gray-800 px-2 py-1 text-xs text-white hover:bg-gray-700';

  return (
    <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/75 p-4">
      <div role="dialog" aria-modal="true" aria-label={config.title} className={`${introduction ? 'uhub-mobile-about-modal ' : ''}relative z-[2147483647] flex max-h-[90vh] w-full max-w-[640px] flex-col rounded-2xl border border-white/10 bg-[#0b0b0f] p-4 shadow-2xl shadow-orange-400/30`}>
        <button type="button" onClick={onClose} className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black text-xl font-bold text-white ring-1 ring-white/20 transition hover:bg-gray-800" aria-label={`Close ${config.title}`}>
          <X className="h-4 w-4" />
        </button>
        <div className="mb-4 flex items-center justify-between gap-3 pr-10">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-white">{config.button}</p>
            <h2 className="text-2xl font-black text-white">{config.title}</h2>
          </div>
          <div className="rounded-full border border-orange-400/40 bg-orange-400/10 px-3 py-1 text-sm font-semibold text-orange-400">
            Present: General-Union-Secretary: &quot;StorytellingSalem&quot;
          </div>
        </div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-gray-300">
            {config.line(page.lastUpdated) && <span className="inline-block h-2.5 w-2.5 rounded-full bg-orange-400" />}
            {config.line(page.lastUpdated)}
          </div>
          {isAdmin && (
            <div className="flex gap-2">
              <Button type="button" onClick={handleUpdateOrSave} disabled={isSaving} className="uhub-orange-shine bg-orange-400 text-black hover:bg-orange-500">{isSaving ? 'Saving...' : isEditing ? 'Save?' : 'Update?'}</Button>
              {pageKey !== 'welcome' && <Button type="button" onClick={toggleEnabled} disabled={isEditing} className={page.enabled ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-gray-600 text-white hover:bg-gray-500'}>{page.enabled ? 'Enabled' : 'Disabled'}</Button>}
            </div>
          )}
        </div>
        {isAdmin && isEditing && (
          <div className="mb-2 flex flex-wrap items-center gap-1">
            <button type="button" className={toolbarButton} onClick={() => format('formatBlock', 'h1')}>H1</button>
            <button type="button" className={toolbarButton} onClick={() => format('formatBlock', 'h2')}>H2</button>
            <button type="button" className={toolbarButton} onClick={() => format('formatBlock', 'h3')}>H3</button>
            <button type="button" className={toolbarButton} onClick={() => format('formatBlock', 'p')}>Text</button>
            <button type="button" className={`${toolbarButton} font-bold`} onClick={() => format('bold')}>B</button>
            <button type="button" className={`${toolbarButton} italic`} onClick={() => format('italic')}>I</button>
            <button type="button" className={`${toolbarButton} underline`} onClick={() => format('underline')}>U</button>
            <label className={`${toolbarButton} flex items-center gap-1`}>Color<input type="color" value={textColor} onChange={event => { setTextColor(event.target.value); format('foreColor', event.target.value); }} /></label>
            <button type="button" className={toolbarButton} onClick={() => imageInputRef.current?.click()}>Add image</button>
            <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={event => { const file = event.target.files?.[0]; if (file) void uploadImage(file); event.target.value = ''; }} />
          </div>
        )}
        {isAdmin && isEditing ? (
          <div ref={editorRef} contentEditable suppressContentEditableWarning className="min-h-[240px] flex-1 overflow-y-auto rounded-xl border border-orange-400/40 bg-[#111827] p-3 text-sm text-gray-100 outline-none [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:text-xl [&_h2]:font-bold [&_h3]:text-lg [&_h3]:font-bold [&_img]:max-w-full" />
        ) : (
          <div className="min-h-[240px] flex-1 overflow-y-auto rounded-xl border border-white/10 bg-[#111827] p-3 text-sm text-gray-100 [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:text-xl [&_h2]:font-bold [&_h3]:text-lg [&_h3]:font-bold [&_img]:max-w-full [&_a]:text-orange-400 [&_a]:underline">
            {introduction}
            {!loaded ? <p className="text-gray-400">Loading...</p> : shownContent ? <div dangerouslySetInnerHTML={{ __html: sanitizeSitePageHtml(shownContent) }} /> : <p className="text-gray-400">Nothing has been written here yet.</p>}
          </div>
        )}
      </div>
    </div>
  );
};

export default SitePageModal;
