import { useNavigate } from 'react-router';
import type { District } from '@tms/shared';
import { useModel } from '../api/hooks';
import { useUi } from '../store/ui';
import { fmt, fmt1 } from '../lib/format';
import { DataTable, type Col } from '../components/DataTable';
import { Dot, Loading } from '../components/ui';

export function DistrictsPage() {
  const { shift, setDistrictFilter } = useUi();
  const m = useModel(shift);
  const nav = useNavigate();
  if (!m) return <Loading />;
  const assigned = (d: District) => m.neighborhoods.filter((n) => n.districtId === d.id && m.owner.has(n.id)).length;
  const team = (d: District) => new Set(m.neighborhoods.filter((n) => n.districtId === d.id).map((n) => m.owner.get(n.id)?.carrierId).filter(Boolean)).size;
  const cols: Col<District>[] = [
    { key: 'ad', header: 'İlçe', sort: (d) => d.name, cell: (d) => <span className="flex items-center gap-2 font-medium"><Dot color={d.color} />{d.name}</span> },
    { key: 'mh', header: 'Mahalle', align: 'right', sort: (d) => d.neighborhoodCount, cell: (d) => d.neighborhoodCount },
    { key: 'cd', header: 'Cadde', align: 'right', sort: (d) => d.avenueCount, cell: (d) => fmt(d.avenueCount) },
    { key: 'sk', header: 'Sokak', align: 'right', sort: (d) => d.streetCount - d.avenueCount, cell: (d) => fmt(d.streetCount - d.avenueCount) },
    { key: 'km', header: 'Yol km', align: 'right', sort: (d) => d.roadKm, cell: (d) => fmt(d.roadKm) },
    { key: 'a', header: 'Alan km²', align: 'right', sort: (d) => d.areaKm2, cell: (d) => fmt1(d.areaKm2) },
    { key: 'as', header: 'Atanan', align: 'right', sort: assigned, cell: (d) => `${assigned(d)} / ${d.neighborhoodCount}` },
    { key: 't', header: 'Taşımacı', align: 'right', sort: team, cell: team },
  ];
  const tot = m.districts.reduce((s, d) => ({ mh: s.mh + d.neighborhoodCount, sk: s.sk + d.streetCount }), { mh: 0, sk: 0 });
  return (
    <div className="mx-auto max-w-[1600px] p-5">
      <p className="mb-3 text-sm text-mute">{m.districts.length} ilçe · {tot.mh} mahalle · {fmt(tot.sk)} cadde ve sokak. Bir ilçeye tıklayınca dağıtım panosu o ilçeye göre açılır.</p>
      <DataTable rows={m.districts} cols={cols} rowKey={(d) => d.id} onRowClick={(d) => { setDistrictFilter(d.id); void nav('/pano'); }} />
    </div>
  );
}
