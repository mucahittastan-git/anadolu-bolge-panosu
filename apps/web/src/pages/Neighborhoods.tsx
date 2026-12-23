import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { trLower, type Neighborhood } from '@tms/shared';
import { useModel } from '../api/hooks';
import { useUi } from '../store/ui';
import { fmt, fmt1 } from '../lib/format';
import { DataTable, Toolbar, type Col } from '../components/DataTable';
import { NeighborhoodDrawer } from '../components/NeighborhoodDrawer';
import { Avatar, ClearFilters, Dot, Loading } from '../components/ui';

export function NeighborhoodsPage() {
  const { shift, districtFilter, setDistrictFilter } = useUi();
  const m = useModel(shift);
  const [q, setQ] = useState('');
  const [state, setState] = useState<'' | 'yes' | 'no'>('');
  const [open, setOpen] = useState<number | null>(null);
  const rows = useMemo(() => (m?.neighborhoods ?? []).filter((n) =>
    (!districtFilter || n.districtId === districtFilter) && (!q || trLower(n.name).includes(trLower(q)))
    && (!state || (state === 'yes') === m!.owner.has(n.id))), [m, districtFilter, q, state]);
  if (!m) return <Loading />;
  const color = new Map(m.districts.map((d) => [d.id, d.color]));
  const who = (n: Neighborhood) => { const a = m.owner.get(n.id); return a ? m.carrierById.get(a.carrierId) : undefined; };
  const cols: Col<Neighborhood>[] = [
    { key: 'ad', header: 'Mahalle', sort: (n) => n.name, cell: (n) => <b className="font-medium">{n.name}</b> },
    { key: 'il', header: 'İlçe', sort: (n) => n.districtName, cell: (n) => <span className="flex items-center gap-1.5"><Dot color={color.get(n.districtId)!} />{n.districtName}</span> },
    { key: 'cd', header: 'Cadde', align: 'right', sort: (n) => n.avenueCount, cell: (n) => n.avenueCount },
    { key: 'sk', header: 'Sokak', align: 'right', sort: (n) => n.streetCount - n.avenueCount, cell: (n) => n.streetCount - n.avenueCount },
    { key: 'km', header: 'Yol km', align: 'right', sort: (n) => n.roadKm, cell: (n) => fmt1(n.roadKm) },
    { key: 'a', header: 'Alan km²', align: 'right', sort: (n) => n.areaKm2, cell: (n) => fmt1(n.areaKm2) },
    { key: 'w', header: 'Taşımacı', sort: (n) => who(n)?.fullName ?? 'ö', cell: (n) => { const c = who(n); return c ? <span className="flex items-center gap-1.5"><Avatar name={c.fullName} color={c.color} size={22} />{c.fullName}</span> : <span className="text-mute">atanmamış</span>; } },
  ];
  return (
    <div className="mx-auto max-w-[1600px] p-5">
      <Toolbar>
        <div className="relative"><Search size={15} className="absolute left-2.5 top-2.5 text-mute" /><input className="input w-56 pl-8" placeholder="Mahalle ara" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input" value={districtFilter ?? ''} onChange={(e) => setDistrictFilter(e.target.value ? Number(e.target.value) : null)} aria-label="İlçe">
          <option value="">Tüm ilçeler</option>{m.districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="input" value={state} onChange={(e) => setState(e.target.value as typeof state)} aria-label="Atama durumu">
          <option value="">Tümü</option><option value="yes">Atanmış</option><option value="no">Atanmamış</option>
        </select>
        <ClearFilters active={!!q || districtFilter != null || !!state} onClear={() => { setQ(''); setDistrictFilter(null); setState(''); }} />
        <span className="text-sm text-mute">{fmt(rows.length)} mahalle</span>
      </Toolbar>
      <DataTable rows={rows} cols={cols} rowKey={(n) => n.id} onRowClick={(n) => setOpen(n.id)} initialSort={{ key: 'il', dir: 1 }} />
      <NeighborhoodDrawer id={open} onClose={() => setOpen(null)} onSelect={setOpen} />
    </div>
  );
}
