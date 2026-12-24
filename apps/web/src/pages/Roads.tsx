import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import clsx from 'clsx';
import { Search } from 'lucide-react';
import { ROAD_TYPE_LABEL, type Road } from '@tms/shared';
import { useDistricts, useNeighborhoods, useRoads } from '../api/hooks';
import { fmt } from '../lib/format';
import { Pager, TableShell, Toolbar, type Col } from '../components/DataTable';
import { ClearFilters, Dot } from '../components/ui';

function useDebounced<T>(v: T, ms = 250) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

const KINDS = [['sokak', 'Sokaklar'], ['cadde', 'Caddeler']] as const;

export function RoadsPage() {
  const [params, setParams] = useSearchParams();
  const kind = params.get('tur') === 'cadde' ? 'cadde' : 'sokak';
  const ds = useDistricts();
  const nbs = useNeighborhoods();
  const [q, setQ] = useState('');
  const [districtId, setDistrictId] = useState<number | ''>('');
  const [neighborhoodId, setNeighborhoodId] = useState<number | ''>('');
  const [sort, setSort] = useState<'name' | 'length' | 'district'>('name');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, districtId, neighborhoodId, sort, kind]);
  const roads = useRoads({ kind, q: dq, districtId, neighborhoodId, sort, page, pageSize: 100 });
  const color = new Map(ds.data?.map((d) => [d.id, d.color]));
  const cols: Col<Road>[] = [
    { key: 'name', header: kind === 'cadde' ? 'Cadde / bulvar' : 'Sokak / yol', sort: () => 0, cell: (r) => <b className="font-medium">{r.name}</b> },
    { key: 'type', header: 'Tür', cell: (r) => ROAD_TYPE_LABEL[r.type] },
    { key: 'district', header: 'İlçe', sort: () => 0, cell: (r) => <span className="flex items-center gap-1.5"><Dot color={color.get(r.districtId) ?? '#999'} />{r.districtName}</span> },
    { key: 'nb', header: 'Mahalle(ler)', cell: (r) => <span className="text-mute">{r.neighborhoods.map((n) => n.name).join(', ')}</span> },
    { key: 'length', header: 'Uzunluk', align: 'right', sort: () => 0, cell: (r) => `${fmt(r.lengthM)} m` },
  ];
  const data = roads.data;
  return (
    <div className="mx-auto max-w-[1600px] p-5">
      <Toolbar>
        <div className="inline-flex rounded-lg bg-brand-50 p-0.5" role="group" aria-label="Tür">
          {KINDS.map(([k, label]) => (
            <button key={k} aria-pressed={kind === k} onClick={() => setParams(k === 'cadde' ? { tur: k } : {}, { replace: true })}
              className={clsx('h-8 rounded-md px-3 text-sm max-lg:h-9', kind === k ? 'bg-ink font-medium text-white' : 'hover:bg-brand-100')}>{label}</button>
          ))}
        </div>
        <div className="relative"><Search size={15} className="absolute left-2.5 top-2.5 text-mute" /><input className="input w-64 pl-8" placeholder={kind === 'cadde' ? 'Cadde ara' : 'Sokak ara'} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input" value={districtId} onChange={(e) => { setDistrictId(e.target.value ? Number(e.target.value) : ''); setNeighborhoodId(''); }} aria-label="İlçe">
          <option value="">Tüm ilçeler</option>{ds.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="input" value={neighborhoodId} onChange={(e) => setNeighborhoodId(e.target.value ? Number(e.target.value) : '')} aria-label="Mahalle" disabled={!districtId}>
          <option value="">{districtId ? 'Tüm mahalleler' : 'Önce ilçe seçin'}</option>
          {nbs.data?.filter((n) => n.districtId === districtId).map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
        </select>
        <ClearFilters active={!!q || districtId !== '' || neighborhoodId !== ''} onClear={() => { setQ(''); setDistrictId(''); setNeighborhoodId(''); }} />
        {roads.isFetching && <span className="text-xs text-mute">yükleniyor…</span>}
      </Toolbar>
      <div className="card overflow-hidden">
        <TableShell cols={cols} sort={{ key: sort, dir: sort === 'length' ? -1 : 1 }} onSort={(k) => setSort(k as typeof sort)}>
          {data?.items.map((r) => (
            <tr key={r.id} className="border-t border-line">
              {cols.map((c) => <td key={c.key} className={c.align === 'right' ? 'px-3 py-2 text-right tabular-nums' : 'px-3 py-2'}>{c.cell(r)}</td>)}
            </tr>
          ))}
          {data?.items.length === 0 && <tr><td colSpan={cols.length} className="px-3 py-10 text-center text-mute">Sonuç yok</td></tr>}
        </TableShell>
        {data && <Pager page={data.page} pages={Math.max(1, Math.ceil(data.total / data.pageSize))} total={data.total} onPage={setPage} />}
      </div>
    </div>
  );
}
