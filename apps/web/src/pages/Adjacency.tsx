import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { Search } from 'lucide-react';
import { trLower, type Adjacency } from '@tms/shared';
import { useAdjacency, useModel } from '../api/hooks';
import { useUi } from '../store/ui';
import { fmt } from '../lib/format';
import { DataTable, Toolbar, type Col } from '../components/DataTable';
import { DistrictPills } from '../components/DistrictPills';
import { NeighborhoodDrawer } from '../components/NeighborhoodDrawer';
import { ClearFilters, Dot, Loading } from '../components/ui';

export function AdjacencyPage() {
  const { shift } = useUi();
  const m = useModel(shift);
  const adj = useAdjacency();
  const [d1, setD1] = useState<number | null>(null);
  const [d2, setD2] = useState<string>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const rows = useMemo(() => {
    if (!adj.data || !m) return [];
    const name = (id: number | null) => m.districts.find((d) => d.id === id)?.name;
    const n1 = name(d1);
    return adj.data
      .map((a) => (n1 && a.b.districtName === n1 ? { ...a, a: a.b, b: a.a } : a))
      .filter((a) => (!n1 || a.a.districtName === n1) && (!d2 || a.b.districtName === d2)
        && (!q || trLower(`${a.a.name} ${a.b.name}`).includes(trLower(q))));
  }, [adj.data, m, d1, d2, q]);
  if (!m || !adj.data) return <Loading />;

  const counts = new Map<number, number>();
  for (const a of adj.data) for (const n of [a.a, a.b]) { const d = m.districts.find((x) => x.name === n.districtName); if (d) counts.set(d.id, (counts.get(d.id) ?? 0) + 1); }
  const color = new Map(m.districts.map((d) => [d.name, d.color]));
  const partners = d1 ? [...new Set(adj.data.flatMap((a) => {
    const n1 = m.districts.find((d) => d.id === d1)!.name;
    return a.a.districtName === n1 ? [a.b.districtName] : a.b.districtName === n1 ? [a.a.districtName] : [];
  }))] : [];
  const ownerName = (id: number) => { const o = m.owner.get(id); return o ? m.carrierById.get(o.carrierId)?.fullName : undefined; };
  const nb = (n: Adjacency['a']) => (
    <button className="text-left hover:underline" onClick={() => setOpen(n.id)}>
      <b className="font-medium">{n.name}</b>
      <span className="ml-1.5 inline-flex items-center gap-1 text-xs text-mute"><Dot color={color.get(n.districtName) ?? '#999'} className="size-2" />{n.districtName}</span>
      <div className="text-xs text-mute">{ownerName(n.id) ?? 'atanmamış'}</div>
    </button>
  );
  const cols: Col<Adjacency>[] = [
    { key: 'a', header: 'Mahalle', sort: (r) => r.a.name, cell: (r) => nb(r.a) },
    { key: 'b', header: 'Komşu mahalle (diğer ilçe)', sort: (r) => r.b.name, cell: (r) => nb(r.b) },
    { key: 's', header: 'Ortak sınır', align: 'right', sort: (r) => r.sharedM, cell: (r) => `${fmt(r.sharedM)} m` },
    { key: 'x', header: 'Durum', cell: (r) => {
      const oa = m.owner.get(r.a.id)?.carrierId, ob = m.owner.get(r.b.id)?.carrierId;
      const same = oa && oa === ob;
      return <span className={clsx('chip', same ? 'bg-emerald-50 text-emerald-700' : 'bg-canvas text-mute')}>{same ? 'Aynı taşımacı' : 'Farklı / boş'}</span>;
    } },
  ];
  return (
    <div className="mx-auto max-w-[1600px] p-5">
      <p className="mb-3 text-sm text-mute">İlçe sınırını paylaşan mahalle çiftleri (en az 80 m ortak sınır). Sınır komşularını aynı taşımacıya vermek rotayı kısaltabilir.</p>
      <div className="mb-3"><DistrictPills districts={m.districts} value={d1} onChange={(v) => { setD1(v); setD2(''); }} counts={counts} /></div>
      <Toolbar>
        <div className="relative"><Search size={15} className="absolute left-2.5 top-2.5 text-mute" /><input className="input w-56 pl-8" placeholder="Mahalle ara" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {d1 && (
          <select className="input" value={d2} onChange={(e) => setD2(e.target.value)} aria-label="Komşu ilçe">
            <option value="">Tüm komşu ilçeler</option>{partners.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
        <ClearFilters active={!!q || d1 != null || !!d2} onClear={() => { setQ(''); setD1(null); setD2(''); }} />
        <span className="text-sm text-mute">{rows.length} çift</span>
      </Toolbar>
      <DataTable rows={rows} cols={cols} rowKey={(r) => `${r.a.id}-${r.b.id}`} initialSort={{ key: 's', dir: -1 }} />
      <NeighborhoodDrawer id={open} onClose={() => setOpen(null)} onSelect={setOpen} />
    </div>
  );
}
