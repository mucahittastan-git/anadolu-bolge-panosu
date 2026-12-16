import { useMemo, useState } from 'react';
import { Search, UserPlus } from 'lucide-react';
import { SHIFTS, trLower, type Carrier } from '@tms/shared';
import { useModel } from '../api/hooks';
import { useCan } from '../api/auth';
import { DataTable, Toolbar, type Col } from '../components/DataTable';
import { CarrierDialog } from '../components/Dialogs';
import { Avatar, ClearFilters, Dot, Loading } from '../components/ui';

export function CarriersPage() {
  const m = useModel('sabah');
  const { edit } = useCan();
  const [q, setQ] = useState('');
  const [shiftF, setShiftF] = useState<'' | 'sabah' | 'aksam' | 'none'>('');
  const [dlg, setDlg] = useState<{ open: boolean; carrier?: Carrier | null }>({ open: false });

  const rows = useMemo(() => {
    if (!m) return [];
    return m.board.carriers.map((c) => {
      const places = m.carrierPlaces(c.id);
      const by = Object.fromEntries(SHIFTS.map((s) => [s, places.find((p) => p.assignment.shift === s)]));
      return { c, sabah: by.sabah, aksam: by.aksam };
    }).filter((r) => {
      if (q && !trLower(`${r.c.fullName} ${r.c.plate ?? ''} ${r.c.phone ?? ''}`).includes(trLower(q))) return false;
      if (shiftF === 'sabah' && !r.sabah) return false;
      if (shiftF === 'aksam' && !r.aksam) return false;
      if (shiftF === 'none' && (r.sabah || r.aksam)) return false;
      return true;
    });
  }, [m, q, shiftF]);
  if (!m) return <Loading />;

  type Row = (typeof rows)[number];
  const place = (p: Row['sabah']) => p ? (
    <span className="inline-flex items-center gap-1.5"><Dot color={p.region.color} />{p.region.name}<span className="text-xs text-mute">· {p.assignment.neighborhoodIds.length} mh</span></span>
  ) : <span className="text-mute">—</span>;
  const cols: Col<Row>[] = [
    { key: 'ad', header: 'Taşımacı', sort: (r) => r.c.fullName, cell: (r) => <span className="flex items-center gap-2"><Avatar name={r.c.fullName} color={r.c.color} size={28} /><b className="whitespace-nowrap font-medium">{r.c.fullName}</b></span> },
    { key: 'plaka', header: 'Plaka', sort: (r) => r.c.plate ?? '', cell: (r) => r.c.plate ? <span className="whitespace-nowrap rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-xs">{r.c.plate}</span> : <span className="text-mute">—</span> },
    { key: 'tel', header: 'Telefon', className: 'whitespace-nowrap', cell: (r) => r.c.phone ?? <span className="text-mute">—</span> },
    { key: 'sabah', header: 'Sabah bölgesi', className: 'whitespace-nowrap', sort: (r) => r.sabah?.region.name ?? 'ö', cell: (r) => place(r.sabah) },
    { key: 'aksam', header: 'Akşam bölgesi', className: 'whitespace-nowrap', sort: (r) => r.aksam?.region.name ?? 'ö', cell: (r) => place(r.aksam) },
  ];

  return (
    <div className="mx-auto max-w-7xl p-5">
      <Toolbar>
        <div className="relative"><Search size={15} className="absolute left-2.5 top-2.5 text-mute" /><input className="input w-64 pl-8" placeholder="Ad, plaka veya telefon" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input" value={shiftF} onChange={(e) => setShiftF(e.target.value as typeof shiftF)} aria-label="Vardiya filtresi">
          <option value="">Tüm vardiyalar</option><option value="sabah">Sabah ekibi</option><option value="aksam">Akşam ekibi</option><option value="none">Görevsiz</option>
        </select>
        <ClearFilters active={!!q || !!shiftF} onClear={() => { setQ(''); setShiftF(''); }} />
        <span className="flex-1" />
        {edit && <button className="btn-primary" onClick={() => setDlg({ open: true, carrier: null })}><UserPlus size={16} />Taşımacı ekle</button>}
      </Toolbar>
      <DataTable rows={rows} cols={cols} rowKey={(r) => r.c.id} onRowClick={(r) => setDlg({ open: true, carrier: r.c })} initialSort={{ key: 'ad', dir: 1 }} />
      <CarrierDialog open={dlg.open} carrier={dlg.carrier} onClose={() => setDlg({ open: false })} />
    </div>
  );
}
