// README 22.021–22.023 (v3.6.01 miniPatch, Salem 2026-12-16): Admin Hub → Store, for the logged-in user id 1.
//   SendRestBox: "Send the rest to WooCommerce" (new 2026_ SKUs, exact-name joins, then missing pictures), with a preview and progress.
//   PictureSyncBox (22.031): "Fix WooCommerce pictures" for every linked product (missing or broken pictures), with Check only first.
//     22.035: also unlinked WooCommerce products (careful name match), twins made by Send the rest (original kept), links, small copies.
//   WooItemsEditor: every WooCommerce product, searchable; edit name, pictures, SKU, URL slug, descriptions, prices and shipping.
//   What is saved here is saved in WooCommerce itself (the real products list), then copied onto the linked uHub product.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';

const call = async (path: string, init: RequestInit = {}) => {
  const isForm = init.body instanceof FormData;
  const response = await fetch(path, {
    credentials: 'include', cache: 'no-store', ...init,
    headers: { ...(init.body && !isForm ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || body?.message || `Error ${response.status}`);
  return body;
};

const PICTURE_WHY: Record<string, string> = {
  set: 'added', same: 'already there', outside: 'not copied: it is on another website', 'not-found': 'not copied: file not found',
  'not-a-picture': 'not copied: not a JPG, PNG, GIF or WebP picture', 'download-failed': 'not copied: WordPress could not fetch it',
  'save-failed': 'not copied: WordPress could not save it', 'too-big': 'not copied: bigger than 20 MB with no small copy',
};

export function SendRestBox({ onDone }: { onDone: () => void }) {
  const [info, setInfo] = useState<any>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const wasRunning = useRef(false);
  const load = useCallback(async () => {
    try {
      const answer = await call('/api/store/admin/send-rest');
      setInfo(answer);
      if (wasRunning.current && !answer.job?.running) onDone();
      wasRunning.current = !!answer.job?.running;
    } catch (error) { setNote((error as Error).message); }
  }, [onDone]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!info?.job?.running) return undefined;
    const timer = window.setTimeout(() => { void load(); }, 2000);
    return () => window.clearTimeout(timer);
  }, [info, load]);

  const start = async () => {
    setBusy(true); setNote('');
    try { await call('/api/store/admin/send-rest', { method: 'POST' }); wasRunning.current = true; await load(); }
    catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  };
  const pictures = async () => {
    setBusy(true); setNote('');
    try {
      const answer = await call('/api/store/admin/fill-pictures', { method: 'POST' });
      setNote(`Pictures added: ${answer.added}. Not copied: ${answer.skipped}.${answer.problems?.length ? ` ${answer.problems.map((p: any) => `#${p.productId} ${p.name}: ${p.problem}`).join(' · ')}` : ''}`);
      await load(); onDone();
    } catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  };

  const job = info?.job;
  const preview = info?.preview;
  const nothingToDo = preview && !preview.newSkus && !preview.joins && !preview.sendWithSku;
  return (
    <section className="mb-3 rounded border border-emerald-700 p-2" aria-label="Send the rest to WooCommerce">
      <h4 className="mb-1 font-semibold">Send the rest to WooCommerce</h4>
      <p className="mb-1 text-gray-400">
        Every uHub product that is not in WooCommerce yet goes there. Products with no SKU get a new one that starts with 2026_, so every
        SKU starting with 2026 is one to recheck (price, picture, name, URL slug) in the WooCommerce items tab. A uHub product and a
        WooCommerce product with exactly the same name are joined instead of making a twin. Then WooCommerce products with no picture get
        the uHub product&apos;s picture.
      </p>
      {preview && (
        <p className="mb-1">
          Ready now: {preview.newSkus} new with a 2026_ SKU, {preview.joins} joined by name, {preview.sendWithSku} sent with the SKU they
          already have, {preview.picturesMissing} pictures to copy.
        </p>
      )}
      {preview?.examples?.length > 0 && (
        <details className="mb-1"><summary className="cursor-pointer text-gray-300">First ones</summary>
          <ul className="list-disc pl-4">{preview.examples.map((e: any) => <li key={`${e.id}-${e.sku}`}>#{e.id} {e.name} → {e.sku} ({e.action})</li>)}</ul>
        </details>
      )}
      {job?.running && (
        <p role="status" className="mb-1 text-amber-300">{job.step}… {job.done} of {job.total}</p>
      )}
      {job && !job.running && job.finishedAt && (
        <p role="status" className="mb-1">
          Last run ({String(job.finishedAt).slice(0, 16).replace('T', ' ')}): {job.step}. Joined {job.joined}, new {job.created}, sent with their SKU {job.sentWithSku},
          pictures added {job.pictures}, problems {job.failed}.
        </p>
      )}
      {job?.problems?.length > 0 && (
        <details className="mb-1"><summary className="cursor-pointer text-red-300">Problems ({job.problems.length})</summary>
          <ul className="list-disc pl-4">{job.problems.map((p: any, i: number) => <li key={i}>{p.productId ? `#${p.productId} ` : ''}{p.name}: {p.problem}</li>)}</ul>
        </details>
      )}
      <div className="flex flex-wrap gap-1">
        <Button type="button" size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy || job?.running || nothingToDo} onClick={start} data-send-rest>
          Send the rest to WooCommerce
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || job?.running} onClick={pictures}>Copy missing pictures only</Button>
      </div>
      {note && <p role="status" className="mt-1 text-xs">{note}</p>}
    </section>
  );
}

// README 22.031 (Salem 2026-12-17): "Fix WooCommerce pictures". Every linked product: a missing or broken WooCommerce picture gets the
// uHub product's picture; a working one is never replaced; one removed on purpose stays removed. "Check only" changes nothing.
const SYNC_RESULT: Record<string, string> = {
  set: 'picture added', repaired: 'broken picture replaced', 'has-picture': 'picture is fine', 'removed-by-admin': 'removed on purpose (left alone)',
  'broken-cleared': 'broken picture taken off', missing: 'no picture', broken: 'broken picture', error: 'error',
  // 22.035
  'sizes-missing': 'the shop\'s small copies of the picture are gone', 'sizes-remade': 'small copies made again', 'sizes-failed': 'small copies could not be made',
  'can-merge': 'twin: keeps the original, the 2026_ copy goes to the Trash', merged: 'twin fixed: original kept and linked, 2026_ copy in the Trash',
  'twin-kept': 'twin left alone', 'possible-twin': 'maybe a twin (left alone)', 'can-join': 'will be linked to its uHub product', joined: 'linked to its uHub product',
  'join-failed': 'could not be linked',
};
const KIND_LABEL: Record<string, string> = { unlinked: 'not linked', twin: 'twin', join: 'link' };
export function PictureSyncBox({ onDone }: { onDone: () => void }) {
  const [info, setInfo] = useState<any>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const wasRunning = useRef(false);
  const load = useCallback(async () => {
    try {
      const answer = await call('/api/store/admin/picture-sync');
      setInfo(answer);
      if (wasRunning.current && !answer.job?.running) onDone();
      wasRunning.current = !!answer.job?.running;
    } catch (error) { setNote((error as Error).message); }
  }, [onDone]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!info?.job?.running) return undefined;
    const timer = window.setTimeout(() => { void load(); }, 2000);
    return () => window.clearTimeout(timer);
  }, [info, load]);
  const start = async (mode: 'check' | 'fix') => {
    setBusy(true); setNote('');
    try { await call('/api/store/admin/picture-sync', { method: 'POST', body: JSON.stringify({ mode }) }); wasRunning.current = true; await load(); }
    catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  };
  const job = info?.job;
  const preview = info?.preview;
  const c = job?.counts || {};
  const items: any[] = job?.items || [];
  const shown = showAll ? items : items.filter(i => i.result !== 'has-picture');
  return (
    <section className="mb-3 rounded border border-sky-700 p-2" aria-label="Fix WooCommerce pictures">
      <h4 className="mb-1 font-semibold">Fix WooCommerce pictures</h4>
      <p className="mb-1 text-gray-400">
        Goes through every uHub product that is linked to a WooCommerce product. A WooCommerce product with no picture, or with a broken
        picture (its file is gone), gets the uHub product&apos;s picture. A working WooCommerce picture is never replaced, and a picture you
        removed in the editor stays removed. Check only shows what would happen and changes nothing.
      </p>
      <p className="mb-1 text-gray-400">
        It also looks at WooCommerce products that are not linked to the uHub and finds their uHub product by name (Samira&apos;s Wares, dashes,
        &quot;Poster&quot; in front and words in another order count as the same). Only a clear match gets a picture; unclear ones are listed.
        Twins: when Send the rest made a 2026_ copy of a product WooCommerce already had, the original is kept and linked, and the copy goes to
        WooCommerce&apos;s Trash (you can restore it there). A copy with orders or reviews is never touched.
      </p>
      {preview && (
        <p className="mb-1">
          Linked now: {preview.linked} ({preview.withUhubPicture} have a uHub picture). WooCommerce shows no picture on {preview.wooShowsNoPicture}.
          Broken pictures are only found by a check.{' '}
          {preview.unlinked !== undefined && <>Not linked: {preview.unlinked} ({preview.unlinkedNoPicture} show no picture, {preview.unlinkedClear} have a clear
            uHub match). Twins to fix: {preview.twins}. To link: {preview.joins}.</>}
        </p>
      )}
      {job?.running && <p role="status" className="mb-1 text-amber-300">{job.step}… {job.done} of {job.total}</p>}
      {job && !job.running && job.finishedAt && (
        <p role="status" className="mb-1" data-picture-sync-summary>
          Last {job.mode === 'fix' ? 'fix' : 'check'} ({String(job.finishedAt).slice(0, 16).replace('T', ' ')}): {job.step}.{' '}
          {job.mode === 'fix'
            ? <>Added {c['result:set'] || 0}, broken ones replaced {c['result:repaired'] || 0}, broken ones taken off {c['result:broken-cleared'] || 0},
              fine {c.ok || 0}, removed on purpose {c['removed-by-admin'] || 0}, could not copy {c.cannot || 0}, errors {c.error || 0}.</>
            : <>Fine {c.ok || 0}, no picture {c.missing || 0}, broken {c.broken || 0}, removed on purpose {c['removed-by-admin'] || 0}.
              A fix would copy {c.canFix || 0}; {c.cannot || 0} can&apos;t be copied; errors {c.error || 0}.</>}
          {c.unlinked ? ` Not linked: ${c.unlinked} (clear match ${c['unlinked:clear'] || 0}, unclear ${c['unlinked:unclear'] || 0}, no match ${c['unlinked:none'] || 0}, match has no uHub picture ${c['unlinked:noUhubPicture'] || 0}); left without a picture because the match is not clear: ${c.notCopied || 0}.` : ''}
          {job.mode === 'fix'
            ? ` Twins fixed ${c['twin:merged'] || 0}, twins left alone ${c['twin:kept'] || 0}, maybe twins ${c['twin:possible'] || 0}, linked ${c['join:done'] || 0}${c['join:failed'] ? `, could not link ${c['join:failed']}` : ''}.`
            : ` Twins a fix would merge ${c['twin:can'] || 0}, twins left alone ${c['twin:kept'] || 0}, maybe twins ${c['twin:possible'] || 0}, to link ${c['join:can'] || 0}.`}
          {c['sizes-missing'] ? ` Pictures whose small copies are gone: ${c['sizes-missing']}.` : ''}
          {job.galleryCleared ? ` Broken gallery pictures taken out: ${job.galleryCleared}.` : ''}
          {c.brokenGallery ? ` Products with broken gallery pictures: ${c.brokenGallery}.` : ''}
          {job.placeholder ? ` WooCommerce's stand-in picture: ${job.placeholder}.` : ''}
        </p>
      )}
      {items.length > 0 && (
        <details className="mb-1"><summary className="cursor-pointer text-gray-300">Each product ({shown.length}{showAll ? '' : ' that need a look'})</summary>
          <label className="my-1 flex items-center gap-1"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show the fine ones too</label>
          <ul className="list-disc pl-4">{shown.map((i: any) => (
            <li key={`${i.kind || 'linked'}-${i.productId}-${i.wcId}`}>
              {i.kind && i.kind !== 'linked' ? `[${KIND_LABEL[i.kind] || i.kind}] ` : ''}{i.productId ? `#${i.productId} ` : ''}{i.name} (WooCommerce {i.wcId}{i.copyWcId ? `, copy ${i.copyWcId}` : ''}):{' '}
              {SYNC_RESULT[i.result] || i.result}{i.why ? ` – ${i.why}` : ''}{i.match ? ` · ${i.match}` : ''}
            </li>
          ))}</ul>
        </details>
      )}
      <div className="flex flex-wrap gap-1">
        <Button type="button" size="sm" variant="outline" disabled={busy || job?.running} onClick={() => start('check')} data-picture-check>Check only</Button>
        <Button type="button" size="sm" className="bg-sky-600 text-white hover:bg-sky-700" disabled={busy || job?.running} onClick={() => start('fix')} data-picture-fix>
          Fix WooCommerce pictures
        </Button>
      </div>
      {note && <p role="status" className="mt-1 text-xs">{note}</p>}
    </section>
  );
}

const FILTERS = [['', 'All'], ['2026', 'SKU starts with 2026'], ['nopicture', 'No picture'], ['nosku', 'No SKU'], ['unlinked', 'Not linked to the uHub']] as const;

export default function WooItemsEditor() {
  const [q, setQ] = useState('');
  const [only, setOnly] = useState('');
  const [page, setPage] = useState(1);
  const [list, setList] = useState<any>(null);
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const load = useCallback(async () => {
    setNote('');
    try { setList(await call(`/api/store/admin/woo-items?q=${encodeURIComponent(q)}&only=${only}&page=${page}`)); }
    catch (error) { setNote((error as Error).message); }
  }, [q, only, page]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 250); return () => window.clearTimeout(timer); }, [load]);

  if (editing) return <WooItemForm wcId={editing} onBack={() => { setEditing(null); void load(); }} />;
  const pages = list ? Math.max(1, Math.ceil(list.total / list.perPage)) : 1;
  return (
    <div>
      <SendRestBox onDone={() => { void load(); }} />
      <PictureSyncBox onDone={() => { void load(); }} />
      <div className="mb-2 flex flex-wrap items-end gap-2">
        <label className="flex flex-col">Search name or SKU
          <input value={q} onChange={e => { setQ(e.target.value); setPage(1); }} className="rounded border border-gray-600 bg-black px-2 py-1 text-white" />
        </label>
        <label className="flex flex-col">Show
          <select value={only} onChange={e => { setOnly(e.target.value); setPage(1); }} className="rounded border border-gray-600 bg-black px-2 py-1 text-white">
            {FILTERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {list && <span className="text-gray-400">{list.total} WooCommerce products</span>}
      </div>
      {note && <p role="status" className="mb-2 text-red-300">{note}</p>}
      <ul className="divide-y divide-gray-800">
        {(list?.items || []).map((item: any) => (
          <li key={item.wc_id} className="flex items-center gap-2 py-1">
            {item.image_url ? <img src={item.image_url} alt="" className="h-10 w-10 flex-none rounded object-cover" loading="lazy" />
              : <span className="flex h-10 w-10 flex-none items-center justify-center rounded border border-dashed border-red-500 text-[9px] text-red-300">no pic</span>}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{item.name}</span>
              <span className={`block truncate ${String(item.sku || '').startsWith('2026') ? 'text-amber-300' : 'text-gray-400'}`}>
                SKU {item.sku || '(none)'} · ${item.price || '—'} · {item.status}{item.type !== 'simple' ? ` · ${item.type}` : ''}{item.uhub_id ? ` · uHub #${item.uhub_id}` : ''}
              </span>
            </span>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(item.wc_id)} aria-label={`Edit ${item.name}`}>Edit</Button>
          </li>
        ))}
      </ul>
      {list && pages > 1 && (
        <div className="mt-2 flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Back</Button>
          <span>Page {page} of {pages}</span>
          <Button type="button" size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

const TEXT_FIELDS = ['name', 'slug', 'sku', 'regular_price', 'sale_price', 'weight', 'length', 'width', 'height', 'shipping_class', 'description', 'short_description'] as const;
type Field = typeof TEXT_FIELDS[number];

function WooItemForm({ wcId, onBack }: { wcId: number; onBack: () => void }) {
  const [detail, setDetail] = useState<any>(null);
  const [form, setForm] = useState<Record<Field, string>>({} as any);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [mainFile, setMainFile] = useState<File | null>(null);
  const [galleryFiles, setGalleryFiles] = useState<File[]>([]);
  const [remove, setRemove] = useState<number[]>([]);
  const [chooseMain, setChooseMain] = useState<number | null>(null);
  const [useUhubPicture, setUseUhubPicture] = useState(false);
  const fill = (product: any) => {
    const next = {} as Record<Field, string>;
    for (const field of TEXT_FIELDS) next[field] = String(product?.[field] ?? '');
    setForm(next);
  };
  const load = useCallback(async () => {
    setBusy(true); setNote('');
    try { const answer = await call(`/api/store/admin/woo-items/${wcId}`); setDetail(answer); fill(answer.product); }
    catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  }, [wcId]);
  useEffect(() => { void load(); }, [load]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detail) return;
    const data = new FormData();
    let changes = 0;
    for (const field of TEXT_FIELDS) {
      if (field === 'regular_price' || field === 'sale_price') { if (!detail.product.price_editable) continue; }
      if ((form[field] ?? '') !== String(detail.product[field] ?? '')) { data.append(field, form[field] ?? ''); changes += 1; }
    }
    if (mainFile) { data.append('main_picture', mainFile); changes += 1; }
    for (const file of galleryFiles) { data.append('gallery', file); changes += 1; }
    if (remove.length) { data.append('remove_image_ids', remove.join(',')); changes += 1; }
    if (chooseMain) { data.append('main_image_id', String(chooseMain)); changes += 1; }
    if (useUhubPicture) { data.append('use_uhub_picture', '1'); changes += 1; }
    if (!changes) { setNote('Nothing changed.'); return; }
    setBusy(true); setNote('');
    try {
      const answer = await call(`/api/store/admin/woo-items/${wcId}`, { method: 'POST', body: data });
      const pictureNotes = Object.values(answer.pictures || {}).filter(r => r !== 'set').map(r => PICTURE_WHY[String(r)] || String(r));
      setDetail({ product: answer.product, uhub: answer.uhub });
      fill(answer.product);
      setMainFile(null); setGalleryFiles([]); setRemove([]); setChooseMain(null); setUseUhubPicture(false);
      setNote(`Saved in WooCommerce${answer.uhub ? ` and on uHub product #${answer.uhub.id}` : ''}.${pictureNotes.length ? ` Picture ${pictureNotes.join(', ')}.` : ''}`);
    } catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  };

  const input = (field: Field, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col">{label}
      <input value={form[field] ?? ''} onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))} disabled={busy}
        className="rounded border border-gray-600 bg-black px-2 py-1 text-white" {...extra} />
    </label>
  );
  const p = detail?.product;
  return (
    <form onSubmit={save} className="space-y-2" aria-label="Edit WooCommerce product">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onBack}>Back to the list</Button>
        {p?.permalink && <a href={p.permalink} target="_blank" rel="noopener noreferrer" className="text-sky-300 underline">See it in the shop</a>}
        {p && <span className="text-gray-400">WooCommerce #{p.id} · {p.type} · {p.status}{p.managed ? ' · made by the uHub' : ' · made in WooCommerce'}</span>}
      </div>
      {note && <p role="status" className="rounded border border-gray-700 p-2">{note}</p>}
      {!p && busy && <p className="text-gray-400">Loading…</p>}
      {p && <>
        {input('name', 'Name', { required: true, maxLength: 300 })}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {input('sku', 'SKU', { maxLength: 64, pattern: '[A-Za-z0-9][A-Za-z0-9.,_\\-]{1,63}' })}
          {input('slug', 'URL slug (the end of the product address)', { maxLength: 200 })}
        </div>
        {p.price_editable ? (
          <div className="grid grid-cols-2 gap-2">
            {input('regular_price', 'Price ($)', { inputMode: 'decimal' })}
            {input('sale_price', 'Sale price ($, empty = no sale)', { inputMode: 'decimal' })}
          </div>
        ) : <p className="text-gray-400">This product has variations; their prices are changed in WooCommerce.</p>}
        <fieldset className="rounded border border-gray-700 p-2">
          <legend className="px-1">Shipping</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {input('weight', `Weight (${p.weight_unit})`, { inputMode: 'decimal' })}
            {input('length', `Length (${p.dimension_unit})`, { inputMode: 'decimal' })}
            {input('width', `Width (${p.dimension_unit})`, { inputMode: 'decimal' })}
            {input('height', `Height (${p.dimension_unit})`, { inputMode: 'decimal' })}
          </div>
          <label className="mt-2 flex flex-col">Shipping class
            <select value={form.shipping_class ?? ''} onChange={e => setForm(f => ({ ...f, shipping_class: e.target.value }))} disabled={busy}
              className="rounded border border-gray-600 bg-black px-2 py-1 text-white">
              <option value="">No shipping class</option>
              {(p.shipping_classes || []).map((c: any) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          </label>
          {p.virtual && <p className="mt-1 text-gray-400">This product is virtual (nothing is shipped).</p>}
        </fieldset>
        <label className="flex flex-col">Short description
          <textarea value={form.short_description ?? ''} onChange={e => setForm(f => ({ ...f, short_description: e.target.value }))} rows={2} disabled={busy}
            className="rounded border border-gray-600 bg-black px-2 py-1 text-white" />
        </label>
        <label className="flex flex-col">Description
          <textarea value={form.description ?? ''} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} rows={5} disabled={busy}
            className="rounded border border-gray-600 bg-black px-2 py-1 text-white" />
        </label>
        <fieldset className="rounded border border-gray-700 p-2">
          <legend className="px-1">Pictures</legend>
          {(p.images || []).length === 0 && <p className="text-red-300">No pictures in WooCommerce yet.</p>}
          <ul className="flex flex-wrap gap-2">
            {(p.images || []).map((image: any) => (
              <li key={image.id} className={`w-24 rounded border p-1 ${remove.includes(image.id) ? 'border-red-600 opacity-50' : image.main || chooseMain === image.id ? 'border-amber-400' : 'border-gray-700'}`}>
                {image.url && <img src={image.url} alt="" className="h-20 w-full rounded object-cover" />}
                <span className="block text-[10px]">{(chooseMain ? chooseMain === image.id : image.main) ? 'Main picture' : 'Gallery'}</span>
                {!image.main && <button type="button" className="block text-[10px] text-sky-300 underline" onClick={() => setChooseMain(image.id)}>Make main</button>}
                <button type="button" className="block text-[10px] text-red-300 underline"
                  onClick={() => setRemove(r => (r.includes(image.id) ? r.filter(x => x !== image.id) : [...r, image.id]))}>
                  {remove.includes(image.id) ? 'Keep' : 'Remove'}
                </button>
              </li>
            ))}
          </ul>
          <label className="mt-2 flex flex-col">New main picture (JPG, PNG, GIF or WebP, up to 15 MB)
            <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" disabled={busy} onChange={e => setMainFile(e.target.files?.[0] || null)} />
          </label>
          <label className="mt-2 flex flex-col">Add gallery pictures (up to 5)
            <input type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp" disabled={busy}
              onChange={e => setGalleryFiles(Array.from(e.target.files || []).slice(0, 5))} />
          </label>
          {detail.uhub?.image_url && (
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={useUhubPicture} onChange={e => setUseUhubPicture(e.target.checked)} disabled={busy} />
              <img src={detail.uhub.image_url} alt="" className="h-10 w-10 rounded object-cover" />
              Use the uHub product&apos;s picture as the main picture
            </label>
          )}
        </fieldset>
        <p className="text-gray-400">
          {detail.uhub ? `Linked to uHub product #${detail.uhub.id} (${detail.uhub.name}): its name, SKU, price, description and new main picture are updated too.`
            : 'Not linked to a uHub product: only WooCommerce changes.'}
        </p>
        <Button type="submit" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={busy} data-woo-save>Save in WooCommerce</Button>
      </>}
    </form>
  );
}
