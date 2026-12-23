import { Link } from 'react-router';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { SHIFT_LABEL } from '@tms/shared';
import { useActivity, useModel } from '../api/hooks';
import { useUi } from '../store/ui';
import { fmt, relTime } from '../lib/format';
import { Avatar, Bar, Hero, Loading, Yol } from '../components/ui';
import { Sayac } from '../components/Tambur';

export function OverviewPage() {
  const { shift, setDistrictFilter } = useUi();
  const m = useModel(shift);
  const activity = useActivity();
  if (!m) return <Loading />;

  const total = m.neighborhoods.length;
  const assigned = m.owner.size;
  const carriers = m.shiftAssignments.length;
  const perDistrict = m.districts.map((d) => {
    const nbs = m.neighborhoods.filter((n) => n.districtId === d.id);
    const done = nbs.filter((n) => m.owner.has(n.id)).length;
    return { d, total: nbs.length, done };
  });
  const loads = m.shiftAssignments.map((a) => ({ a, c: m.carrierById.get(a.carrierId)!, r: m.regionById.get(a.regionId)!, l: m.load(a.neighborhoodIds) }))
    .sort((x, y) => y.l.streets - x.l.streets);
  const maxStreets = Math.max(1, ...loads.map((x) => x.l.streets));
  const avg = loads.length ? loads.reduce((s, x) => s + x.l.streets, 0) / loads.length : 0;
  const idle = loads.filter((x) => x.l.neighborhoods === 0);
  const heavy = loads.filter((x) => avg > 0 && x.l.streets > avg * 1.6);
  const emptyRegions = m.columns.filter((c) => c.cards.length === 0);

  return (
    <>
      <Hero label={`${SHIFT_LABEL[shift]} vardiyasında taşımacısı olan mahalleler`}
        sayac={<Sayac km={assigned} unit={`/ ${total}`} digits={3} className="text-[72px] max-md:text-[min(60px,15.5vw)]" />}
        stats={[
          { label: `${SHIFT_LABEL[shift]} taşımacısı`, sub: `${m.board.carriers.length} kayıtlı`, value: carriers },
          { label: 'Bölge', sub: `${emptyRegions.length} tanesi ekipsiz`, value: m.board.regions.length },
          { label: 'Ortalama sokak', sub: 'taşımacı başına', value: fmt(avg) },
        ]}>
        <div className="mt-4 flex items-center gap-3"><div className="flex-1"><Yol value={assigned} max={total} onDark /></div><span className="text-sm">%{Math.round((assigned / total) * 100)}</span></div>
      </Hero>
      <div className="mx-auto grid max-w-[1600px] items-start gap-5 p-5 max-md:gap-3 max-md:p-3 lg:grid-cols-[1.35fr_1fr]">
        <section className="card p-5 max-md:p-4">
          <h2 className="mb-3 text-xl font-semibold">İlçe kapsaması</h2>
          <ul>
            {perDistrict.map(({ d, total: t, done }) => (
              <li key={d.id}>
                <Link to="/pano" onClick={() => setDistrictFilter(d.id)} className="-mx-2 grid min-h-9 grid-cols-[112px_1fr_52px] items-center gap-3 rounded-lg px-2 hover:bg-brand-50">
                  <span className="truncate font-medium">{d.name}</span>
                  <Yol value={done} max={t} />
                  <span className="text-right text-sm tabular-nums text-mute">{done}/{t}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="card p-5 max-md:p-4">
          <h2 className="mb-3 text-xl font-semibold">Uyarılar</h2>
          <ul className="space-y-0.5">
            {total - assigned > 0 && <Warn to="/pano">{total - assigned} mahalle {SHIFT_LABEL[shift].toLocaleLowerCase('tr')} vardiyasında atanmamış</Warn>}
            {idle.length > 0 && <Warn to="/pano">{idle.length} taşımacının hiç mahallesi yok: {idle.slice(0, 4).map((x) => x.c.fullName).join(', ')}{idle.length > 4 ? '…' : ''}</Warn>}
            {heavy.map((x) => <Warn key={x.a.id} to="/pano">{x.c.fullName} ortalamanın çok üstünde yük taşıyor ({fmt(x.l.streets)} sokak)</Warn>)}
            {emptyRegions.length > 0 && <Warn to="/pano">Ekipsiz bölgeler: {emptyRegions.map((c) => c.region.name).join(', ')}</Warn>}
            {total === assigned && idle.length === 0 && <li className="text-mute">Her şey yolunda görünüyor.</li>}
          </ul>
          <h3 className="mb-2 mt-6 text-xl font-semibold">Son hareketler</h3>
          <ul className="space-y-1 text-sm">
            {activity.data?.slice(0, 6).map((a) => (
              <li key={a.id} className="flex gap-2"><span className="mr-auto truncate">{a.summary}</span><span className="shrink-0 text-xs text-mute">{relTime(a.at)}</span></li>
            ))}
            {activity.data?.length === 0 && <li className="text-mute">Henüz hareket yok.</li>}
          </ul>
        </section>
      <section className="card p-5 max-md:p-4 lg:col-span-2">
        <h2 className="mb-3 text-xl font-semibold">Taşımacı yükleri <span className="text-sm font-normal text-mute">({SHIFT_LABEL[shift]}, sokak sayısına göre)</span></h2>
        <ul className="grid gap-x-8 gap-y-2.5 md:grid-cols-2">
          {loads.map(({ a, c, r, l }) => (
            <li key={a.id} className="grid grid-cols-[28px_minmax(0,1fr)_minmax(0,1.2fr)_86px] items-center gap-2.5 text-sm">
              <Avatar name={c.fullName} color={c.color} size={28} />
              <span className="min-w-0"><span className="block truncate font-medium">{c.fullName}</span><span className="block truncate text-xs text-mute">{r.name}</span></span>
              <Bar value={l.streets} max={maxStreets} color="var(--color-brand)" />
              <span className="text-right text-xs tabular-nums text-mute">{l.neighborhoods} mh · {fmt(l.streets)} sk</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
    </>
  );
}

function Warn({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <li>
      <Link to={to} className="flex items-start gap-2 -mx-2 rounded-lg px-2 py-2 hover:bg-brand-50">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-700" />
        <span className="mr-auto">{children}</span>
        <ArrowRight size={15} className="mt-0.5 shrink-0 text-mute" />
      </Link>
    </li>
  );
}
