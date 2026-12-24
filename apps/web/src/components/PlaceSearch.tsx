import { useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { MapPin, Search } from 'lucide-react';
import type { District, Neighborhood } from '@tms/shared';

const fold = (s: string) => s.toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' })[c]!).normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export interface Place { kind: 'mahalle' | 'ilce'; id: number; name: string; district: string; districtId: number }

/** Yazdıkça sonuç veren arama; Türkçe karakter kullanmadan da bulur */
export function matchPlaces(all: Place[], q: string, max = 8) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const score = (p: Place) => {
    const n = fold(p.name), t = `${n} ${fold(p.district)}`;
    if (!words.every((w) => t.includes(w))) return -1;
    const w = words.join(' ');
    return (n === w ? 100 : n.startsWith(w) ? 60 : n.split(' ').some((x) => x.startsWith(words[0]!)) ? 30 : 0) + (p.kind === 'ilce' ? 5 : 0);
  };
  return all.map((p) => ({ p, s: score(p) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s || a.p.name.localeCompare(b.p.name, 'tr')).slice(0, max).map((x) => x.p);
}

export function PlaceSearch({ neighborhoods, districts, value, onChange, onPick, onPreview, className }: {
  neighborhoods: Neighborhood[]; districts?: District[]; value: string; onChange: (v: string) => void;
  onPick: (p: Place) => void; onPreview?: (p: Place | null) => void; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  const all = useMemo<Place[]>(() => [
    ...(districts ?? []).map((d) => ({ kind: 'ilce' as const, id: d.id, name: d.name, district: d.name, districtId: d.id })),
    ...neighborhoods.map((n) => ({ kind: 'mahalle' as const, id: n.id, name: n.name, district: n.districtName, districtId: n.districtId })),
  ], [neighborhoods, districts]);
  const hits = matchPlaces(all, value);
  const pick = (p: Place) => { onChange(p.kind === 'ilce' ? p.name : `${p.name}, ${p.district}`); setOpen(false); onPick(p); ref.current?.blur(); };
  const move = (n: number) => { setI(n); onPreview?.(hits[n] ?? null); };
  return (
    <div className={clsx('relative', className)}>
      <Search size={15} className="absolute left-2.5 top-2.5 text-mute" />
      <input ref={ref} className="input w-full pl-8" role="combobox" aria-expanded={open && hits.length > 0} aria-controls="yer-listesi" aria-autocomplete="list"
        placeholder="Mahalle ya da ilçe yazın" value={value}
        onFocus={(e) => { setOpen(true); e.target.select(); }} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setI(0); onPreview?.(matchPlaces(all, e.target.value)[0] ?? null); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); move(Math.min(hits.length - 1, i + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); move(Math.max(0, i - 1)); }
          else if (e.key === 'Enter' && hits[i]) pick(hits[i]);
          else if (e.key === 'Escape') setOpen(false);
        }} />
      {open && value && (
        <ul id="yer-listesi" role="listbox" className="absolute left-0 top-10 z-30 max-h-80 w-72 max-w-[85vw] overflow-auto rounded-xl border border-line bg-white py-1 shadow-xl">
          {hits.map((p, k) => (
            <li key={p.kind + p.id} role="option" aria-selected={k === i}>
              <button className={clsx('flex w-full items-center gap-2 px-3 py-2 text-left', k === i && 'bg-brand-50')} onMouseEnter={() => move(k)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
                <MapPin size={15} className={p.kind === 'ilce' ? 'text-brand' : 'text-brand'} />
                <span className="font-medium">{p.name}</span><span className="ml-auto text-xs text-mute">{p.kind === 'ilce' ? 'ilçe' : p.district}</span>
              </button>
            </li>
          ))}
          {!hits.length && <li className="px-3 py-2 text-mute">Eşleşen mahalle yok</li>}
        </ul>
      )}
    </div>
  );
}
