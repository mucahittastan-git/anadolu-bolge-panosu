import { Link } from 'react-router';
import clsx from 'clsx';
import { SHIFT_LABEL, trLower } from '@tms/shared';
import { useModel } from '../api/hooks';
import { useUi } from '../store/ui';
import { fmt, fmt1 } from '../lib/format';
import { bolgesiBelirsizler, dagitimdakiUzaklar, hedefMahalleler, ilceYukleri } from '../lib/dagitim';
import { Loading, Yol } from '../components/ui';
import { Sayac } from '../components/Tambur';

export function OverviewPage() {
  const { shift, setDistrictFilter } = useUi();
  const m = useModel(shift);
  if (!m) return <Loading />;

  const targets = hedefMahalleler(m);
  const assigned = targets.filter((n) => m.owner.has(n.id)).length;
  const { rows, average } = ilceYukleri(m);
  const top = rows[0];
  const max = Math.max(1, average, ...rows.map((r) => r.share ?? 0));
  const name = (carrierId: number) => m.carrierById.get(carrierId)?.fullName ?? '';
  const vardiya = trLower(SHIFT_LABEL[shift]);

  const loads = m.shiftAssignments.map((a) => ({ a, l: m.load(a.neighborhoodIds) }));
  const busy = loads.filter((x) => x.l.neighborhoods > 0);
  const avgBusy = busy.length ? busy.reduce((s, x) => s + x.l.streets, 0) / busy.length : 0;
  const heavy = busy.filter((x) => x.l.streets > avgBusy * 1.6);
  const uzak = dagitimdakiUzaklar(m);
  const lost = bolgesiBelirsizler(m);
  const emptyRegions = m.columns.filter((c) => c.cards.length === 0);
  const notes: { n: number; text: string }[] = [
    { n: targets.length - assigned, text: `mahallenin ${vardiya} taşımacısı yok` },
    { n: loads.length - busy.length, text: 'taşımacıya henüz mahalle verilmedi' },
    { n: heavy.length, text: `taşımacının yükü ortalamanın çok üstünde: ${heavy.map((x) => `${name(x.a.carrierId)} (${fmt(x.l.streets)} sokak)`).join(', ')}` },
    { n: uzak.length, text: `uzak mahalle dağıtımda görünüyor: ${uzak.map((x) => x.name).join(', ')}` },
    { n: lost.length, text: `taşımacının bölgesi belirsiz: ${lost.map((a) => name(a.carrierId)).join(', ')}` },
    { n: emptyRegions.length, text: `bölgede ${vardiya} ekibi yok: ${emptyRegions.map((c) => c.region.name).join(', ')}` },
  ].filter((x) => x.n > 0);

  return (
    <>
      <section className="bg-brand text-white">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-end gap-x-16 gap-y-6 px-5 pb-7 pt-3 max-md:px-3 max-md:pb-5">
          {top && (
            <div className="min-w-0 flex-[1_1_380px]">
              <p className="text-white/90">{top.share == null ? `${SHIFT_LABEL[shift]} vardiyasında taşımacısı olmayan ilçe` : `${SHIFT_LABEL[shift]} vardiyasında kişi başına en çok sokak düşen ilçe`}</p>
              <h2 className="mt-1.5 text-[80px] font-semibold leading-none max-md:text-[60px]">{top.district.name}</h2>
              <p className="mt-2 max-w-[44ch] text-lg">
                {top.share == null ? `${top.total} mahalle ve ${fmt(top.streets)} sokak sahipsiz.`
                  : `${top.team.length} taşımacıya ${top.total} mahalle ve ${fmt(top.streets)} sokak düşüyor. Ortalamanın ${fmt1(top.share / average)} katı.`}
              </p>
              <Link to="/pano" onClick={() => setDistrictFilter(top.district.id)} className="btn-primary mt-4 h-11 px-5 text-base">Dağıtım panosunu aç</Link>
            </div>
          )}
          <div className="max-md:w-full">
            <p className="mb-2 text-white/90">Taşımacısı olan mahalleler</p>
            <Sayac km={assigned} unit={`/ ${targets.length}`} digits={3} className="text-[72px] max-md:text-[min(60px,15.5vw)]" />
            <div className="mt-4"><Yol value={assigned} max={targets.length} onDark /></div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1600px] px-5 py-6 max-md:px-3">
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-[26px] font-semibold leading-tight">Taşımacı başına düşen sokak</h2>
          <span className="text-sm text-mute">Dik çizgi ortalama: {fmt(average)}. Beykoz’un uzak mahalleleri sayılmaz.</span>
        </div>
        <ul>
          {rows.map((r) => (
            <li key={r.district.id} className="border-t border-line">
              <Link to="/pano" onClick={() => setDistrictFilter(r.district.id)}
                className="-mx-2 grid min-h-[52px] grid-cols-[130px_minmax(0,1fr)_120px_180px_104px] items-center gap-x-5 rounded-lg px-2 hover:bg-brand-50 max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:gap-y-1.5 max-lg:py-2.5">
                <span className="font-display text-xl font-semibold">{r.district.name}</span>
                <span className="relative block h-5 rounded bg-[#e0e9e7] max-lg:order-3 max-lg:col-span-2" aria-hidden>
                  <span className={clsx('absolute inset-y-0 left-0 rounded', (r.share ?? 0) > average * 1.3 ? 'bg-ink' : 'bg-brand')} style={{ width: `${((r.share ?? 0) / max) * 100}%` }} />
                  <span className="absolute -inset-y-1 border-l-2 border-ink" style={{ left: `${(average / max) * 100}%` }} />
                  <span className="absolute inset-y-0 border-l border-white/70" style={{ left: `calc(${(average / max) * 100}% + 2px)` }} />
                </span>
                {r.share == null ? <span className="font-medium text-red-700">ekip yok</span>
                  : <span className="tabular-nums max-lg:text-right"><b className="font-display text-[22px] font-semibold">{fmt(r.share)}</b> sokak</span>}
                <span className="truncate text-sm text-mute max-lg:order-4">{r.team.length === 1 ? name(r.team[0]!.carrierId) : r.team.length ? `${r.team.length} taşımacı` : ''}</span>
                <span className="text-right text-sm tabular-nums text-mute max-lg:order-5">{r.done}/{r.total} mahalle</span>
              </Link>
            </li>
          ))}
        </ul>

        <h2 className="mb-2 mt-8 text-[26px] font-semibold leading-tight">Bakılması gerekenler</h2>
        {notes.length === 0 ? <p className="text-mute">Her şey yolunda görünüyor.</p> : (
          <ul className="grid gap-x-10 md:grid-cols-2">
            {notes.map((x) => (
              <li key={x.text} className="grid grid-cols-[52px_1fr] items-baseline gap-3 border-t border-line py-3">
                <b className="text-right font-display text-[28px] font-semibold leading-none tabular-nums">{x.n}</b><span>{x.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
