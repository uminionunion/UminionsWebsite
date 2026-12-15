// UnionPolitic candidate cards (13.041, moved out of MainUhubFeatureV001ForMyProfileModal.tsx; README section 4).
// The cards come from the Pantry API (/pantry-api/api/candidates, pantry-api); a card's owner can edit or delete it.
import React, { useEffect, useState } from 'react';
import QueuedImage from '../../components/QueuedImage';
import { Button } from '../../components/ui/button';
import { Pencil, Trash2 } from 'lucide-react';
import { pantryApiUrl } from '@/lib/api';
import { useAuth } from '../../hooks/useAuth';

interface PoliticalCandidate {
  id: number;
  name: string;
  country?: string | null;
  state: string;
  office: string;
  website?: string | null;
  image_url?: string | null;
  username?: string | null;
  user_id?: number | null;
  lat: number;
  lng: number;
  show_on_map?: number;
}

export const UnionPoliticCandidates = ({ filtersOpen }: { filtersOpen: boolean }) => {
  const { user } = useAuth();
  const [candidates, setCandidates] = useState<PoliticalCandidate[]>([]);
  const [filters, setFilters] = useState({ country: '', state: '', office: '' });
  const [editing, setEditing] = useState<PoliticalCandidate | null>(null);

  const loadCandidates = () => fetch(pantryApiUrl('/api/candidates')).then(response => response.ok ? response.json() : []).then((data: PoliticalCandidate[]) => setCandidates([...data].sort(() => Math.random() - 0.5))).catch(console.error);
  useEffect(() => { loadCandidates(); }, []);
  const removeCandidate = async (id: number) => {
    if (!window.confirm('Delete this candidate card?')) return;
    const response = await fetch(pantryApiUrl(`/api/candidates/${id}`), { method: 'DELETE', credentials: 'include' });
    if (!response.ok) return alert((await response.json()).message || 'Unable to delete candidate.');
    loadCandidates();
  };

  const saveCandidate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) return;
    const response = await fetch(pantryApiUrl(`/api/candidates/${editing.id}`), { method: 'PUT', credentials: 'include', body: new FormData(event.currentTarget) });
    if (!response.ok) return alert((await response.json()).message || 'Unable to update candidate.');
    setEditing(null);
    loadCandidates();
  };
  const visibleCandidates = candidates.filter(candidate =>
    (!filters.country || candidate.country === filters.country) &&
    (!filters.state || candidate.state === filters.state) &&
    (!filters.office || candidate.office === filters.office));
  const options = (field: 'country' | 'state' | 'office') => [...new Set(candidates.map(candidate => candidate[field]).filter(Boolean))] as string[];

  // 13.058 (Salem K): with no cards there is no empty box (it showed an empty bordered box + "No candidate cards match these filters.").
  if (!visibleCandidates.length && !editing) return null;
  return <div className="border rounded-md p-3 space-y-3">
    {/* OUT OF DATE, COMMENTED OUT (README 13.058, Salem J/K): the three filter boxes (country / state / office). Brought back in the
        "UnionPolitic#19 Quests" (Quests file), after "Running for Office" moves out of the Food Pantry into its own button + map.
    {filtersOpen && <div className="grid grid-cols-3 gap-2">
      {(['country', 'state', 'office'] as const).map(field => <select key={field} value={filters[field]} onChange={event => setFilters({ ...filters, [field]: event.target.value })} className="bg-black border rounded p-1 text-xs"><option value="">All {field}s</option>{options(field).map(value => <option key={value} value={value}>{value}</option>)}</select>)}
    </div>} */}
    <div className="grid grid-cols-1 gap-2 max-h-80 overflow-y-auto">
      {visibleCandidates.map(candidate => <article key={candidate.id} className="border rounded-md p-2 relative min-h-24">
        <div className="flex gap-2"><div className="h-16 w-16 shrink-0 bg-gray-800">{candidate.image_url && <QueuedImage src={candidate.image_url} alt={candidate.name} className="h-full w-full object-cover" />}</div><div className="min-w-0"><h4 className="font-semibold truncate">{candidate.name}</h4><p className="text-xs text-muted-foreground">{[candidate.country, candidate.state, candidate.office].filter(Boolean).join(' | ')}</p>{candidate.website && <a href={candidate.website} target="_blank" rel="noreferrer" className="text-xs text-orange-400 hover:underline break-all">Website</a>}</div></div>
        {user?.id === candidate.user_id && <div className="absolute right-1 bottom-1 flex gap-1"><Button size="icon" variant="ghost" className="h-6 w-6" title="Edit candidate" onClick={() => setEditing(candidate)}><Pencil className="h-3 w-3" /></Button><Button size="icon" variant="ghost" className="h-6 w-6 text-red-400" title="Delete candidate" onClick={() => removeCandidate(candidate.id)}><Trash2 className="h-3 w-3" /></Button></div>}
        <span className="absolute bottom-1 right-1 text-xs text-muted-foreground pr-1">{candidate.username || 'Community'}</span>
      </article>)}
      {/* OUT OF DATE, COMMENTED OUT (README 13.058, Salem K; back with the UnionPolitic#19 Quests):
      {!visibleCandidates.length && <p className="text-sm text-muted-foreground text-center py-6">No candidate cards match these filters.</p>} */}
    </div>
    {editing && <form onSubmit={saveCandidate} className="border-t pt-3 grid gap-2"><input name="name" defaultValue={editing.name} required className="bg-black border rounded p-2" /><input name="country" defaultValue={editing.country || ''} required className="bg-black border rounded p-2" /><input name="state" defaultValue={editing.state} className="bg-black border rounded p-2" /><input name="office" defaultValue={editing.office} required className="bg-black border rounded p-2" /><input name="website" defaultValue={editing.website || ''} placeholder="Website" className="bg-black border rounded p-2" /><div className="grid grid-cols-2 gap-2"><input name="lat" type="number" step="any" defaultValue={editing.lat} className="bg-black border rounded p-2" aria-label="Optional latitude" /><input name="lng" type="number" step="any" defaultValue={editing.lng} className="bg-black border rounded p-2" aria-label="Optional longitude" /></div><input name="image" type="file" accept="image/jpeg,image/png" className="text-xs" /><div className="flex gap-2"><Button type="submit" size="sm">Save</Button><Button type="button" size="sm" variant="outline" onClick={() => setEditing(null)}>Cancel</Button></div></form>}
  </div>;
};
