import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check, ChevronDown, ChevronRight, Copy, MapPinOff, Pencil, Share2, X } from 'lucide-react';
import { SHIFTS, SHIFT_LABEL, trLower, type Neighborhood, type Shift } from '@tms/shared';
import type { Model } from '../api/hooks';
import { useDistrictTraffic } from '../api/traffic';
import { statusOf } from '../lib/traffic';
import { fmt, fmt1 } from '../lib/format';
import { useMahalle3D } from '../api/mahalle3d';
import { nearestRoad } from '../lib/mahalle3d';
import { findPhotos } from '../lib/streetPhotos';
import { PLACES, type PlaceKind } from '../lib/mapStyle';
import { isUzak } from '../lib/uzakBolgeler';
import ozetUrl from '../data/yer_ozet.json?url';
import { StreetLinks } from './StreetLinks';
import { Avatar, Dot, ShiftIcon } from './ui';

export function PlaceIcon({ kind, size = 44 }: { kind: PlaceKind; size?: number }) {
  const p = PLACES[kind];
  return (
    <span className="grid place-items-center rounded-full" style={{ background: p.color, width: size, height: size }}>
      <svg viewBox="0 0 24 24" width={size * 0.5} height={size * 0.5} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={p.icon} /></svg>
    </span>
  );
}

const Section = ({ title, children, extra }: { title: string; children: ReactNode; extra?: ReactNode }) => (
  <section className="border-t border-line px-5 py-4"><div className="mb-3 flex items-baseline"><h3 className="mr-auto text-base font-semibold">{title}</h3>{extra}</div>{children}</section>
);

/** İlçe ekibi: adı ilçeyi içeren bölgelerdekiler + ilçede mahallesi olanlar */
function teamOf(m: Model, d: { id: number; name: string }) {
  const lc = trLower(d.name);
  return m.shiftAssignments.map((a) => ({ a, here: a.neighborhoodIds.filter((id) => m.nbById.get(id)?.districtId === d.id).length, region: m.regionById.get(a.regionId) }))
    .filter((x) => x.here > 0 || (x.region && trLower(x.region.name).includes(lc))).sort((x, y) => y.here - x.here);
}

/** Seçilen mahallenin bilgi paneli */
export function NeighborhoodPanel({ nb, models, neighbors, place, onPlace, onGo, onHover, onDistrict, onEdit, onPhoto, onClose }: {
  nb: Neighborhood; models: Record<Shift, Model>; neighbors: Neighborhood[]; place: PlaceKind | null; onPlace: (k: PlaceKind | null) => void;
  onGo: (id: number) => void; onHover: (id: number | null) => void; onDistrict: () => void; onEdit: () => void; onPhoto: () => void; onClose: () => void;
}) {
  const [copied, setCopied] = useState('');
  const copy = async (k: string, v: string) => { try { await navigator.clipboard.writeText(v); setCopied(k); setTimeout(() => setCopied(''), 1600); } catch { /* pano izni yok */ } };
  const photo = useQuery({ queryKey: ['mahalle-foto', nb.id], queryFn: () => findPhotos(nb.lat, nb.lon), staleTime: Infinity, retry: 0 });
  const thumb = photo.data?.photos[0];
  const roads = useMahalle3D(nb);
  const street = useMemo(() => (roads.data ? nearestRoad(roads.data, nb.lon, nb.lat) : nb), [roads.data, nb]);
  const counts = useQuery({ queryKey: ['yer-ozet'], queryFn: async () => (await fetch(ozetUrl)).json() as Promise<Record<string, Partial<Record<PlaceKind, number>>>>, staleTime: Infinity });
  const c = counts.data?.[`${nb.districtName}|${nb.name}`];
  const coord = `${nb.lat.toFixed(6)}, ${nb.lon.toFixed(6)}`;
  return (
    <>
      <header className="px-5 pb-4 pt-3">
        <div className="flex items-start gap-2">
          <div className="mr-auto min-w-0"><h2 className="text-2xl font-semibold leading-tight">{nb.name} Mahallesi</h2>
            <button onClick={onDistrict} className="mt-0.5 text-sm text-mute hover:text-plum hover:underline">{nb.districtName}, İstanbul</button>
            {isUzak(nb) && <p className="mt-1.5 flex w-fit items-center gap-1.5 rounded-md bg-[#eceaf0] px-2 py-1 text-xs font-medium"><MapPinOff size={13} />Uzak bölge: dağıtım yapılmıyor</p>}</div>
          <button className="btn-ghost -mr-2 size-9 shrink-0 justify-center p-0" onClick={onClose} aria-label="Seçimi kapat"><X size={18} /></button>
        </div>
        <button onClick={() => void copy('k', coord)} className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-canvas px-2 py-1 text-xs font-medium tabular-nums">{coord}{copied === 'k' ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} className="text-mute" />}</button>
        <div className="mt-3 flex gap-2">
          <button onClick={onEdit} className="btn-primary h-11 flex-1 justify-center rounded-xl"><Pencil size={17} />Sokaklar ve atama</button>
          <button onClick={() => void copy('l', location.href)} className="btn h-11 rounded-xl bg-canvas hover:bg-plum-50" aria-label="Bağlantıyı kopyala" title="Bağlantıyı kopyala">{copied === 'l' ? <Check size={17} className="text-emerald-600" /> : <Share2 size={17} />}</button>
        </div>
        <div className="mt-3">
          <button onClick={onPhoto} className="relative h-28 w-full overflow-hidden rounded-xl bg-plum-100 text-left">
            {thumb && <img src={thumb.thumb || thumb.url} alt="" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.hidden = true; }} />}
            <span className="absolute inset-0 bg-gradient-to-t from-black/65 to-transparent" />
            <span className="absolute bottom-2 left-2.5 text-sm font-semibold text-white">{thumb ? 'Sokak panoraması' : photo.isLoading ? 'Aranıyor…' : 'Sokak fotoğrafı'}</span>
          </button>
          <div className="mt-2"><StreetLinks lat={street.lat} lon={street.lon} /></div>
          <p className="mt-1.5 text-xs text-mute">Başka bir sokak için haritada o sokağa tıklayın.</p>
        </div>
      </header>

      <Section title="Bu mahalle kimde?">
        <div className="space-y-2">
          {SHIFTS.map((s) => {
            const a = models[s].owner.get(nb.id), k = a ? models[s].carrierById.get(a.carrierId) : undefined;
            const team = k ? [] : teamOf(models[s], { id: nb.districtId, name: nb.districtName }).map((t) => models[s].carrierById.get(t.a.carrierId)!.fullName);
            return <button key={s} onClick={onEdit} className="flex w-full items-center gap-3 rounded-xl border border-line px-3 py-2 text-left hover:border-brand">
              <ShiftIcon shift={s} /><span className="w-12 shrink-0 text-sm text-mute">{SHIFT_LABEL[s]}</span>
              {k ? <><Avatar name={k.fullName} color={k.color} size={26} /><span className="min-w-0"><span className="block truncate font-medium">{k.fullName}</span><span className="block text-xs text-mute">{k.plate ?? '—'}</span></span></> : <span className="min-w-0"><span className="block font-medium text-brand">Taşımacı ata</span>{team.length > 0 && <span className="block text-xs text-mute">İlçe ekibi: {team.join(', ')}</span>}</span>}
              <ChevronRight size={16} className="ml-auto text-mute" />
            </button>;
          })}
        </div>
        <p className="mt-3 text-sm text-mute">{fmt(nb.streetCount)} cadde ve sokak · {fmt1(nb.roadKm)} km yol · {fmt1(nb.areaKm2)} km²</p>
      </Section>

      <TrafficRow districtId={nb.districtId} name={nb.districtName} />

      <Section title="Mahallede ne var?" extra={place && <button className="text-sm text-plum underline" onClick={() => onPlace(null)}>Seçimi kaldır</button>}>
        <div className="grid grid-cols-4 gap-x-1 gap-y-3">
          {(Object.keys(PLACES) as PlaceKind[]).filter((k) => c?.[k]).slice(0, 12).map((k) => (
            <button key={k} aria-pressed={place === k} onClick={() => onPlace(place === k ? null : k)} className={clsx('flex flex-col items-center gap-1 rounded-xl py-1.5 text-center text-xs hover:bg-canvas', place === k && 'bg-plum-50 font-semibold', place && place !== k && 'opacity-55')}>
              <PlaceIcon kind={k} />{PLACES[k].label}<span className="text-mute">{c![k]}</span>
            </button>
          ))}
        </div>
      </Section>

      {neighbors.length > 0 && <Section title="Komşu mahalleler">
        <div className="flex flex-wrap gap-1.5">{neighbors.map((n) => (
          <button key={n.id} onClick={() => onGo(n.id)} onMouseEnter={() => onHover(n.id)} onMouseLeave={() => onHover(null)} className="rounded-full border border-line px-3 py-1.5 text-sm hover:border-[#e8392b] hover:bg-[#fdeceb]">{n.name}{n.districtId !== nb.districtId && <span className="text-mute"> · {n.districtName}</span>}</button>
        ))}</div>
      </Section>}
    </>
  );
}

function TrafficRow({ districtId, name }: { districtId: number; name: string }) {
  const tr = useDistrictTraffic();
  const t = tr.data?.byDistrict.get(districtId), st = t ? statusOf(t.pct) : null;
  return (
    <Link to={`/trafik?ilce=${districtId}`} className="flex items-center gap-3 border-t border-line px-5 py-4 hover:bg-canvas">
      <b className="grid size-11 shrink-0 place-items-center rounded-full text-sm text-white" style={{ background: st?.color ?? '#b7b0c2' }}>{t ? `%${t.pct}` : '—'}</b>
      <span className="mr-auto"><span className="block font-medium">{name} trafiği{st && `: ${trLower(st.label)}`}</span><span className="block text-xs text-mute">{t ? `ortalama ${t.speed} km/s` : tr.error ? 'İBB verisi alınamadı' : 'yükleniyor'}</span></span>
      <ChevronRight size={16} className="text-mute" />
    </Link>
  );
}

/** İlçe seçiliyken: ekip ve mahalle listesi */
export function DistrictPanel({ districtId, models, shift, focus, onFocus, onGo, onHover, onClose }: {
  districtId: number; models: Record<Shift, Model>; shift: Shift; focus: number | null; onFocus: (assignmentId: number) => void;
  onGo: (id: number) => void; onHover: (id: number | null) => void; onClose: () => void;
}) {
  const base = models.sabah, d = base.districts.find((x) => x.id === districtId)!;
  const list = useMemo(() => base.neighborhoods.filter((n) => n.districtId === districtId), [base, districtId]);
  const uzak = list.filter(isUzak), yakin = list.filter((n) => !isUzak(n));
  const [uzakOpen, setUzakOpen] = useState(false);
  const team = (s: Shift) => teamOf(models[s], d);
  return (
    <>
      <header className="flex items-start gap-2 px-5 pb-4 pt-3">
        <div className="mr-auto"><h2 className="flex items-center gap-2 text-2xl font-semibold"><Dot color={d.color} />{d.name}</h2><p className="text-sm text-mute">{d.neighborhoodCount} mahalle · {fmt(d.streetCount)} cadde ve sokak · {fmt(d.roadKm)} km</p></div>
        <button className="btn-ghost -mr-2 size-9 justify-center p-0" onClick={onClose} aria-label="Seçimi kapat"><X size={18} /></button>
      </header>
      {uzak.length > 0 && <div className="px-5 pb-4">
        <button aria-expanded={uzakOpen} aria-controls="uzak-liste" onClick={() => setUzakOpen(!uzakOpen)} className="flex w-full items-center gap-3 rounded-xl border border-line bg-[#eceaf0] px-3 py-2.5 text-left hover:border-plum/40">
          <MapPinOff size={18} className="shrink-0" />
          <span className="mr-auto"><span className="block font-medium">Uzak bölgeler ({uzak.length})</span><span className="block text-xs text-mute">Dağıtım yapılmıyor, haritada gri</span></span>
          <ChevronDown size={18} className={clsx('shrink-0 text-mute transition-transform', uzakOpen && 'rotate-180')} />
        </button>
        {uzakOpen && <div id="uzak-liste" className="px-2 pt-2"><NbList list={uzak} onGo={onGo} onHover={onHover} /></div>}
      </div>}
      <TrafficRow districtId={d.id} name={d.name} />
      <Section title="Ekip">
        <div className="grid grid-cols-2 gap-3">{SHIFTS.map((s) => { const t = team(s); return (
          <div key={s}><h4 className="mb-2 flex items-center gap-1.5 text-sm font-medium"><ShiftIcon shift={s} />{SHIFT_LABEL[s]} <span className="text-mute">({t.length})</span></h4>
            <ul className="space-y-1.5">{t.map(({ a, here }) => { const c = models[s].carrierById.get(a.carrierId)!; return (
              <li key={a.id}><button disabled={!here || s !== shift} onClick={() => onFocus(a.id)} className={clsx('flex w-full items-center gap-2 rounded-lg border p-1.5 text-left', focus === a.id ? 'border-brand bg-brand-50' : 'border-line enabled:hover:border-plum/40')}>
                <Avatar name={c.fullName} color={c.color} size={26} /><span className="min-w-0"><span className="block truncate text-[13px] font-medium">{c.fullName}</span><span className="block text-[11px] text-mute">{c.plate ?? '—'} · {here} mh</span></span></button></li>
            ); })}{!t.length && <li className="text-xs text-mute">Ekip yok</li>}</ul></div>
        ); })}</div>
      </Section>
      <Section title={uzak.length ? `Gidilen mahalleler (${yakin.length})` : 'Mahalleler'}><NbList list={yakin} onGo={onGo} onHover={onHover} /></Section>
    </>
  );
}
const NbList = ({ list, onGo, onHover }: { list: Neighborhood[]; onGo: (id: number) => void; onHover: (id: number | null) => void }) => (
  <ul className="-mx-2">{list.map((n) => <li key={n.id}><button onClick={() => onGo(n.id)} onMouseEnter={() => onHover(n.id)} onMouseLeave={() => onHover(null)} className="flex w-full items-center rounded-lg px-2 py-2 text-left hover:bg-[#fdeceb]"><span className="mr-auto">{n.name}</span><span className="text-xs text-mute">{fmt(n.streetCount)} sokak</span></button></li>)}</ul>
);

/** Hiçbir şey seçili değilken: ilçeler ya da vardiyadaki taşımacılar */
export function BrowsePanel({ m, carriers, focus, onDistrict, onFocus }: { m: Model; carriers: boolean; focus: number | null; onDistrict: (id: number) => void; onFocus: (id: number) => void }) {
  const cs = m.shiftAssignments.filter((a) => a.neighborhoodIds.length);
  return (
    <div className="px-3 pb-3">
      {carriers ? <>
        <ul>{cs.map((a) => { const c = m.carrierById.get(a.carrierId)!; return <li key={a.id}><button onClick={() => onFocus(a.id)} className={clsx('flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-canvas', focus === a.id && 'bg-brand-50')}><Avatar name={c.fullName} color={c.color} size={28} /><span className="mr-auto truncate">{c.fullName}</span><span className="text-xs text-mute">{a.neighborhoodIds.length} mahalle</span></button></li>; })}</ul>
        {!cs.length && <p className="px-2 py-3 text-sm text-mute">Bu vardiyada mahalle atanmış taşımacı yok. Bir mahalle seçip taşımacı atayabilirsiniz.</p>}
      </> : <ul className="grid grid-cols-2">{m.districts.map((d) => <li key={d.id}><button onClick={() => onDistrict(d.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-canvas"><Dot color={d.color} /><span className="mr-auto">{d.name}</span><span className="text-xs text-mute">{d.neighborhoodCount}</span></button></li>)}</ul>}
    </div>
  );
}
