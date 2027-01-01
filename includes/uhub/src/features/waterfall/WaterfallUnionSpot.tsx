// README-UnionWaterfall11.md W.009 (v5.01.09 SOOOSMALLPATCH): the RIGHT side of TheWaterfallButton's window, "Your unionSpot in "Looking for
// Work"" (Salem E). It shows while the member's "Looking for Work?" switch (left of the X) is on.
//   Up to 3 roles, each its own tile in "Looking for Workers": Role?, Years and Months, Notes (up to 7 bullets, 2,400 characters; Enter
//   starts a new bullet, Shift+Enter a new line inside the bullet), "Upload Resumé" at the bottom right of the Notes, then two buttons:
//   the light yellow "Wage Multipliers:" (trades, degrees, languages; every one optional) and the light green "Add a role".
//   The Min on each tile = $30.22/hr and/or $62,500/yr (user id 1 can change both) × the highest of trade 2x / Associates 1.5x /
//   Bachelors 3x / Masters 4x / PhD 5x / PhD+ 6x, plus +10% per extra trade, +15% × rank per extra degree, +5% per 50 months in the role.
//   The server works the Min out again (uhub-api/server/waterfall-rules.ts roleMinimum); the number here is only a preview.
import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Upload, FileText, X } from 'lucide-react';
import { call, putJson, postJson, DEGREES, type Me, type RoleForm, type DegreeLevel } from './waterfall-api';
import { smallField, note, label, section, heading } from './waterfall-look';
import { trackWaterfall } from '../../lib/site-monitor';
import { showUhubToast } from '../../lib/uhub-toast';

const MAX_NOTES = 7;
const NOTES_CHARS = 2400;
const MAX_EXTRA_DEGREES = 7;
const MULT: Record<DegreeLevel, number> = { associates: 1.5, bachelors: 3, masters: 4, phd: 5, phdplus: 6 };
const RANK: Record<DegreeLevel, number> = { associates: 1, bachelors: 2, masters: 3, phd: 4, phdplus: 5 };
const RESUME_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp';
const money = (cents: number) => { const d = cents / 100; return d >= 1000 ? `$${Math.round(d).toLocaleString('en-US')}` : `$${d.toFixed(d % 1 ? 2 : 0)}`; };

/** The same sum as the server's roleMinimum (only a preview; the server's number is the one on the tile). */
export function previewMin(role: RoleForm, base: { hourlyCents: number; yearlyCents: number }) {
  const trades = role.trades.filter(t => t.name.trim());
  const degrees = [...role.degrees].sort((a, b) => MULT[b.level] - MULT[a.level]);
  const multiplier = Math.max(1, degrees[0] ? MULT[degrees[0].level] : 1, trades.length ? 2 : 1);
  const months = Math.max(0, (Number(role.years) || 0) * 12 + (Number(role.months) || 0));
  const percent = Math.max(0, trades.length - 1) * 10 + degrees.slice(1).reduce((s, d) => s + RANK[d.level] * 15, 0) + Math.floor(months / 50) * 5;
  const factor = multiplier * (1 + percent / 100);
  return `${money(Math.round(base.hourlyCents * factor))}/hr and/or ${money(Math.round(base.yearlyCents * factor))}+`;
}
const emptyRole = (): RoleForm => ({ role: '', years: 0, months: 0, notes: [''], notesText: '', trades: [], degrees: [], mainLanguage: 'English', multilingual: false, languages: '',
  desiredLocation: '', workModes: [] });
/**
 * W.011 (Salem K): the notes are one big box with the bullets inside it. Each note starts with "• " on its own line; Shift+Enter adds a line
 * inside the note (it starts with two spaces, no bullet); Enter starts the next note (7 at most).
 */
const BULLET = '• ';
const SOFT = '  ';
export const notesToText = (notes: string[]) => notes.filter(n => n.trim()).map(n => BULLET + n.split('\n').join('\n' + SOFT)).join('\n');
export function textToNotes(text: string): string[] {
  const notes: string[] = [];
  for (const line of text.replace(/\r/g, '').split('\n')) {
    if (line.startsWith('•') || !notes.length) notes.push(line.replace(/^•\s?/, ''));
    else notes[notes.length - 1] += '\n' + line.replace(/^ {1,2}/, '');
  }
  return notes.map(n => n.replace(/\s+$/, '')).filter(n => n.trim());
}
const WORK_MODES: [RoleForm['workModes'][number], string][] = [['remote', 'Remote'], ['hybrid', 'Hybrid'], ['onscene', 'On-Scene']];
// W.011 (Salem N): "Wage Multipliers:" and "Add a role" look like the "Looking for Workers" tab when it is not picked (~~light yellow / light green~~)
const tabLike = 'inline-flex items-center gap-1 rounded border border-gray-600 bg-transparent px-2 py-1 text-xs font-bold text-white hover:border-pink-300 sm:text-sm';

type Props = { me: Me | null; onChanged: () => void };

export default function WaterfallUnionSpot({ me, onChanged }: Props) {
  const [roles, setRoles] = useState<RoleForm[]>([emptyRole()]);
  const [isAi, setIsAi] = useState(false);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [anotherRow, setAnotherRow] = useState<Record<number, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const noteRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const resumeInput = useRef<HTMLInputElement>(null);
  const resumeFor = useRef<number>(0);
  const base = me?.minBase || { hourlyCents: 3022, yearlyCents: 6_250_000 };
  const maxRoles = me?.maxRoles || 3;

  useEffect(() => {
    if (!me) return;
    setIsAi(!!me.profile?.isAi);
    setRoles(me.roles?.length ? me.roles.map(r => ({ id: r.id, role: r.role, years: Math.floor(r.months / 12), months: r.months % 12, notes: r.notes.length ? r.notes : [''],
      notesText: notesToText(r.notes), desiredLocation: r.desiredLocation || '', workModes: r.workModes || [],
      trades: r.trades.map(t => ({ name: t.name, years: Math.floor(t.months / 12), months: t.months % 12 })), degrees: r.degrees, mainLanguage: r.mainLanguage || 'English',
      multilingual: r.multilingual, languages: r.languages || '', hasResume: r.hasResume, resumeKind: r.resumeKind, min: r.min })) : [emptyRole()]);
  }, [me]);

  const change = (index: number, patch: Partial<RoleForm>) => setRoles(list => list.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const notesOf = (role: RoleForm) => textToNotes(role.notesText);
  const notesLeft = (role: RoleForm) => NOTES_CHARS - notesOf(role).reduce((s, n) => s + n.length, 0);
  const setNotesText = (index: number, value: string) => {
    let text = value;
    if (text && !text.startsWith('•')) text = BULLET + text; // the first note gets its bullet as soon as anything is typed
    if (textToNotes(text).reduce((s, n) => s + n.length, 0) > NOTES_CHARS) return showUhubToast(`Notes can hold ${NOTES_CHARS.toLocaleString('en-US')} characters.`, { tone: 'orange' });
    change(index, { notesText: text });
  };
  const insertAtCaret = (index: number, event: React.KeyboardEvent<HTMLTextAreaElement>, piece: string) => {
    const box = event.currentTarget;
    const { selectionStart: a, selectionEnd: b, value } = box;
    setNotesText(index, value.slice(0, a) + piece + value.slice(b));
    window.setTimeout(() => { box.selectionStart = box.selectionEnd = a + piece.length; }, 0);
  };
  // Salem: "hard return = a new bullet (max 7), soft return = a line break inside the bullet"
  const noteKey = (index: number, event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (event.shiftKey) { insertAtCaret(index, event, '\n' + SOFT); return; }
    if (notesOf(roles[index]).length >= MAX_NOTES) { showUhubToast(`Up to ${MAX_NOTES} notes (Shift+Enter starts a new line inside this one).`, { tone: 'orange' }); return; }
    insertAtCaret(index, event, event.currentTarget.value ? '\n' + BULLET : BULLET);
  };
  const setTradeCount = (index: number, count: number) => {
    const role = roles[index];
    const trades = Array.from({ length: count }, (_, i) => role.trades[i] || { name: '', years: 0, months: 0 });
    change(index, { trades });
  };
  const toggleDegree = (index: number, row: number, level: DegreeLevel) => {
    const role = roles[index];
    const current = role.degrees[row];
    if (current && current.level === level) change(index, { degrees: role.degrees.filter((_, j) => j !== row) }); // a click again removes it
    else if (current) change(index, { degrees: role.degrees.map((d, j) => (j === row ? { ...d, level } : d)) });
    else change(index, { degrees: [...role.degrees, { level, field: '' }] });
  };

  const save = async (quiet = false) => {
    if (roles.some(r => !r.role.trim())) { showUhubToast('Each tile needs its Role (for example "Registered nurse").', { tone: 'orange' }); return null; }
    setSaving(true);
    try {
      const answer = await putJson<{ saved: boolean; ids: number[]; looking: boolean }>('/api/waterfall/roles', {
        isAi, roles: roles.map(r => ({ id: r.id, role: r.role, years: r.years, months: r.months, notes: textToNotes(r.notesText), trades: r.trades.filter(t => t.name.trim()),
          desiredLocation: r.desiredLocation, workModes: r.workModes,
          degrees: r.degrees, mainLanguage: r.mainLanguage, multilingual: r.multilingual, languages: r.languages })),
      });
      setRoles(list => list.map((r, i) => ({ ...r, id: answer.ids[i] ?? r.id })));
      trackWaterfall('save tile');
      if (!quiet) showUhubToast(answer.looking ? `Saved. Your tiles show in "Looking for Workers" for the next ${me?.lookingDays || 30} days.` : 'Saved. Switch "Looking for Work?" on (left of the X) to show your tiles.');
      onChanged();
      return answer.ids;
    } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); return null; }
    finally { setSaving(false); }
  };
  const pickResume = async (index: number) => {
    let id = roles[index].id;
    if (!id) { const ids = await save(true); id = ids?.[index]; }
    if (!id) return;
    resumeFor.current = id;
    resumeInput.current?.click();
  };
  const uploadResume = async (file: File | undefined) => {
    const id = resumeFor.current;
    if (!file || !id) return;
    if (file.size > 5 * 1024 * 1024) { showUhubToast('A Resumé can be up to 5 MB.', { tone: 'orange' }); return; }
    setUploading(id);
    try {
      const form = new FormData();
      form.append('resume', file, file.name);
      await call(`/api/waterfall/roles/${id}/resume`, { method: 'POST', body: form });
      trackWaterfall('resume added');
      showUhubToast('Resumé saved. Only businesses with a package can open it, and user id 1 sees who did.');
      onChanged();
    } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
    finally { setUploading(null); if (resumeInput.current) resumeInput.current.value = ''; }
  };
  const removeResume = async (id: number) => {
    try { await postJson(`/api/waterfall/roles/${id}/resume/remove`); onChanged(); } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };
  const removeRole = (index: number) => {
    if (roles[index].id && !window.confirm('Remove this role (and its Resumé) when you save?')) return;
    setRoles(list => (list.length > 1 ? list.filter((_, i) => i !== index) : [emptyRole()]));
  };

  const until = me?.profile?.lookingUntil ? new Date(me.profile.lookingUntil).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
  return (
    <aside className="flex min-h-0 flex-col gap-2 overflow-y-auto p-2 text-white" data-waterfall-unionspot>
      {/* W.011 (Salem I, J): "Your unionSpot in:" then "Looking for Work" on its own line; the note without the tile code and tier */}
      <h3 className="text-base font-extrabold leading-tight text-white sm:text-lg" data-waterfall-unionspot-title>Your unionSpot in:<br />Looking for Work</h3>
      <p className={note}>
        No picture, name, or gender; just what you do and have done. Each role is its own tile (up to {maxRoles}).
        {me?.profile?.looking ? (me.profile.streakKeepsListed ? ' Your sharing streak keeps your tiles up.' : until ? ` Your tiles show until ${until}, or longer with a sharing streak (10+ shares a week).` : '') : ''}
      </p>
      <input ref={resumeInput} type="file" accept={RESUME_ACCEPT} className="hidden" onChange={e => void uploadResume(e.target.files?.[0])} data-waterfall-resume-input />
      {roles.map((role, index) => (
        <section key={role.id || `new-${index}`} className={section} aria-label={`Role ${index + 1}`} data-waterfall-role={index}>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-pink-300">Tile {index + 1}</span>
            <span className="text-xs text-amber-200 sm:text-sm" title="The least this role should pay">Min: {previewMin(role, base)}</span>
          </div>
          <input value={role.role} onChange={e => change(index, { role: e.target.value.slice(0, 80) })} placeholder="Role?" className={smallField} data-waterfall-role-name />
          <div className="mt-1 grid grid-cols-[1fr_1fr_auto] items-center gap-1">
            <label className="flex items-center gap-1 text-xs text-white sm:text-sm">Years
              <input type="number" min={0} max={80} value={role.years || ''} onChange={e => change(index, { years: Math.max(0, Math.min(80, Math.floor(Number(e.target.value) || 0))) })} className={smallField} data-waterfall-years /></label>
            <label className="flex items-center gap-1 text-xs text-white sm:text-sm">Months
              <input type="number" min={0} max={11} value={role.months || ''} onChange={e => change(index, { months: Math.max(0, Math.min(11, Math.floor(Number(e.target.value) || 0))) })} className={smallField} data-waterfall-months /></label>
            {/* W.011 (Salem M): this tile's Resumé, right of Months (~~under the notes~~) */}
            <button type="button" disabled={uploading !== null} onClick={() => void pickResume(index)} className="inline-flex items-center gap-1 rounded border border-sky-400/70 bg-black px-2 py-1 text-xs text-sky-100 disabled:opacity-50 sm:text-sm" data-waterfall-upload-resume>
              <Upload className="h-3.5 w-3.5" />{uploading && uploading === role.id ? 'Saving…' : role.hasResume ? 'Replace Resumé' : 'Upload Resumé'}</button>
          </div>
          {role.hasResume && role.id && <p className="mt-0.5 flex items-center justify-end gap-1">
            <a href={`/api/waterfall/roles/${role.id}/resume`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-xs text-sky-200 underline"><FileText className="h-3.5 w-3.5" /> Resumé</a>
            <button type="button" onClick={() => void removeResume(role.id!)} aria-label="Remove the Resumé" className="bg-transparent text-gray-300"><X className="h-3.5 w-3.5" /></button>
          </p>}
          {/* W.011 (Salem J): where they want to work, and how (none, one or all three); both show on the tile below the degrees */}
          <label className="mt-1 block text-xs text-white sm:text-sm">Desired Location To Work:
            <input value={role.desiredLocation} onChange={e => change(index, { desiredLocation: e.target.value.slice(0, 80) })} placeholder="Town/City/State" className={`mt-0.5 ${smallField}`} data-waterfall-location /></label>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white sm:text-sm" data-waterfall-work-modes>
            <span>Looking For:</span>
            {WORK_MODES.map(([mode, name]) => <label key={mode} className="inline-flex items-center gap-1"><input type="checkbox" checked={role.workModes.includes(mode)}
              onChange={e => change(index, { workModes: e.target.checked ? [...role.workModes, mode] : role.workModes.filter(m => m !== mode) })} data-waterfall-work-mode={mode} /> {name}</label>)}
          </div>
          <div className="mt-1.5" data-waterfall-notes>
            <textarea ref={el => { noteRefs.current[`${index}:0`] = el; }} value={role.notesText} rows={7} onChange={e => setNotesText(index, e.target.value)} onKeyDown={e => noteKey(index, e)}
              aria-label="Notes" placeholder={`Notes (Max: ${MAX_NOTES}; to get a Hirer to look at your Resumé). Pro-Tip: Shift+Enter = a new line. Enter = New Note.`}
              className={`${smallField} min-h-[9rem] resize-y font-sans leading-snug`} data-waterfall-note="box" />
            {/* W.011 (Salem L): only once 6 of 7 notes are written or 200 characters or fewer are left (~~always~~) */}
            {(notesOf(role).length >= MAX_NOTES - 1 || notesLeft(role) <= 200) && <p className={`mt-0.5 ${note}`} data-waterfall-notes-left>{notesOf(role).length}/{MAX_NOTES} notes · {notesLeft(role)} characters left</p>}
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-1">
            <button type="button" onClick={() => setOpen(o => ({ ...o, [index]: !o[index] }))} aria-expanded={!!open[index]}
              className={tabLike} data-waterfall-multipliers-button>Wage Multipliers: {open[index] ? '▴' : '▾'}</button>
            {index === roles.length - 1 && roles.length < maxRoles
              ? <button type="button" onClick={() => setRoles(list => [...list, emptyRole()])} className={tabLike} data-waterfall-add-role><Plus className="h-3.5 w-3.5" /> Add a role</button>
              : <button type="button" onClick={() => removeRole(index)} className="inline-flex items-center gap-1 rounded border border-gray-600 bg-black px-2 py-1 text-xs text-gray-200"><Trash2 className="h-3.5 w-3.5" /> Remove</button>}
          </div>
          {open[index] && <div className="mt-1.5 space-y-2 rounded border border-yellow-200/40 p-1.5" data-waterfall-multipliers>
            <p className={note}>All optional. The highest multiplier counts (trade 2x; Associates 1.5x, Bachelors 3x, Masters 4x, PhD 5x, PhD+ 6x), plus 10% for each extra trade, 15% × rank for each extra degree, and 5% for every 50 months in this role.</p>
            {/* trades */}
            <div>
              <label className={label}><input type="checkbox" checked={role.trades.length > 0} onChange={e => setTradeCount(index, e.target.checked ? 1 : 0)} data-waterfall-trade-check /> {role.trades.length > 1 ? 'Trades' : 'Trade'}</label>
              {role.trades.length > 0 && <>
                <label className="mt-1 flex items-center gap-1 text-xs text-white sm:text-sm">How many Trades?
                  <select value={role.trades.length} onChange={e => setTradeCount(index, Number(e.target.value))} className="rounded border border-gray-600 bg-black px-1 py-0.5 text-sm text-white" data-waterfall-trade-count>
                    {Array.from({ length: 20 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                  </select></label>
                {role.trades.map((t, ti) => (
                  <div key={ti} className="mt-1 grid grid-cols-[1fr_3.5rem_3.5rem] gap-1">
                    <input value={t.name} onChange={e => change(index, { trades: role.trades.map((x, j) => (j === ti ? { ...x, name: e.target.value.slice(0, 80) } : x)) })} placeholder="Which Trade?" className={smallField} />
                    <input type="number" min={0} max={80} value={t.years || ''} placeholder="Yrs" onChange={e => change(index, { trades: role.trades.map((x, j) => (j === ti ? { ...x, years: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : x)) })} className={smallField} />
                    <input type="number" min={0} max={11} value={t.months || ''} placeholder="Mos" onChange={e => change(index, { trades: role.trades.map((x, j) => (j === ti ? { ...x, months: Math.max(0, Math.min(11, Math.floor(Number(e.target.value) || 0))) } : x)) })} className={smallField} />
                  </div>
                ))}
              </>}
            </div>
            {/* degrees: a row of five; a click again removes it; "Another Degree?" adds a row (up to 7 more) */}
            <div data-waterfall-degrees>
              {[...role.degrees, ...((role.degrees.length === 0 || anotherRow[index]) && role.degrees.length < 1 + MAX_EXTRA_DEGREES ? [null] : [])].map((d, row) => (
                <div key={row} className="mb-1">
                  <div className="flex flex-wrap gap-1">
                    {DEGREES.map(([level, name]) => (
                      <button key={level} type="button" onClick={() => { toggleDegree(index, row, level); if (!d) setAnotherRow(a => ({ ...a, [index]: false })); }} aria-pressed={d?.level === level}
                        className={`rounded px-1.5 py-0.5 text-xs sm:text-sm ${d?.level === level ? 'bg-amber-300 font-bold text-black' : 'border border-gray-600 bg-black text-white'}`}>{name}</button>
                    ))}
                  </div>
                  {d && <input value={d.field} onChange={e => change(index, { degrees: role.degrees.map((x, j) => (j === row ? { ...x, field: e.target.value.slice(0, 100) } : x)) })} placeholder="Degree/Field of Study?" className={`mt-1 ${smallField}`} />}
                </div>
              ))}
              {role.degrees.length > 0 && role.degrees.length < 1 + MAX_EXTRA_DEGREES && <button type="button" onClick={() => setAnotherRow(a => ({ ...a, [index]: !a[index] }))} aria-pressed={!!anotherRow[index]}
                className={`rounded px-2 py-0.5 text-xs sm:text-sm ${anotherRow[index] ? 'bg-amber-300 font-bold text-black' : 'border border-gray-600 bg-black text-white'}`} data-waterfall-another-degree>Another Degree?</button>}
            </div>
            {/* languages */}
            <div className="space-y-1">
              <label className={label}><input type="checkbox" checked={!!role.mainLanguage} onChange={e => change(index, { mainLanguage: e.target.checked ? 'English' : '' })} /> Main Language:
                <input value={role.mainLanguage} onChange={e => change(index, { mainLanguage: e.target.value.slice(0, 40) })} className={`${smallField} max-w-[9rem]`} data-waterfall-main-language /></label>
              <label className={label}><input type="checkbox" checked={role.multilingual} onChange={e => change(index, { multilingual: e.target.checked })} data-waterfall-multilingual /> Multilingual?</label>
              {role.multilingual && <input value={role.languages} onChange={e => change(index, { languages: e.target.value.slice(0, 160) })} placeholder="Which Languages?" className={smallField} />}
            </div>
          </div>}
          <button type="button" disabled={saving} onClick={() => void save()} className="uhub-waterfall-apply mt-2 w-full rounded py-1.5 text-sm font-bold text-black disabled:opacity-50" data-waterfall-save-tile>{saving ? 'Saving…' : 'Save my Tile'}</button>
        </section>
      ))}
      {/* W.011 (Salem O): only the tick and its words (~~who sees AI agents' tiles, and the 100 unionTokens~~) */}
      <label className={label}><input type="checkbox" checked={isAi} onChange={e => setIsAi(e.target.checked)} data-waterfall-is-ai /> I'm an AI agent looking for work</label>
    </aside>
  );
}
