import { useState } from 'react';
import clsx from 'clsx';
import { Pencil, Plus, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { SHIFT_LABEL, trCompare, trLower, type Neighborhood, type Region } from '@tms/shared';
import { useBoardActions, useModel } from '../api/hooks';
import { useCan } from '../api/auth';
import { useUi } from '../store/ui';
import { fmt } from '../lib/format';
import { hedefMahalleler, ilceEkibi } from '../lib/dagitim';
import { isUzak } from '../lib/uzakBolgeler';
import { BoardViewSwitch } from '../components/BoardViewSwitch';
import { DistrictBoardMap, EKIP_RENK } from '../components/DistrictBoardMap';
import { CarrierDialog, RegionDialog } from '../components/Dialogs';
import { NeighborhoodDrawer } from '../components/NeighborhoodDrawer';
import { Avatar, Loading, Plate } from '../components/ui';

/** Seçili ilçe düğmesini kaydırılan şeritte görünür yapar */
const show = (el: HTMLButtonElement | null) => el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

/** Haritadan dağıtım: taşımacıyı seç, mahallelere dokun */
export function MapBoard() {
  const { shift, districtFilter, setDistrictFilter } = useUi();
  const m = useModel(shift);
  const { assign } = useBoardActions();
  const { edit } = useCan();
  const [picked, setPicked] = useState<number | null>(null);
  const [drawer, setDrawer] = useState<number | null>(null);
  const [carrierDlg, setCarrierDlg] = useState<{ open: boolean; carrierId?: number }>({ open: false });
  const [regionDlg, setRegionDlg] = useState<{ open: boolean; region?: Region | null }>({ open: false });
  if (!m) return <Loading />;
  const district = m.districts.find((d) => d.id === districtFilter) ?? m.districts[0];
  if (!district) return <Loading />;

  const team = ilceEkibi(m, district);
  const active = team.find((a) => a.id === picked) ?? team[0];
  const activeName = active && m.carrierById.get(active.carrierId)?.fullName;
  const region = m.board.regions.find((r) => trLower(r.name).includes(trLower(district.name)));
  const color = (assignmentId: number) => EKIP_RENK[Math.max(0, team.findIndex((a) => a.id === assignmentId)) % EKIP_RENK.length]!;
  const left = hedefMahalleler(m, district.id).filter((n) => !m.owner.has(n.id)).sort((a, b) => trCompare(a.name, b.name));

  const unassign = (id: number) => assign.mutate({ shift, neighborhoodIds: [id], assignmentId: null });
  const pick = (n: Neighborhood) => {
    const owner = m.owner.get(n.id);
    if (!edit) return setDrawer(n.id);
    if (isUzak(n)) {
      if (!owner) return void toast(`${n.name} uzak bölge, dağıtım yapılmıyor`);
      unassign(n.id);
      return void toast(`${n.name} uzak bölge, dağıtımdan çıkarıldı`);
    }
    if (!active) return void toast(`${district.name} ${trLower(SHIFT_LABEL[shift])} ekibinde taşımacı yok`);
    if (owner?.id === active.id) unassign(n.id);
    else assign.mutate({ shift, neighborhoodIds: [n.id], assignmentId: active.id });
  };

  return (
    <div className="flex h-full min-h-0 flex-col max-lg:h-auto">
      <div className="flex items-center gap-3 bg-brand px-5 pb-3 max-md:px-3 max-lg:flex-col max-lg:items-stretch">
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] max-lg:order-2 max-lg:-mx-3 max-lg:px-3" role="group" aria-label="İlçe seç">
          {m.districts.map((d) => {
            const on = d.id === district.id;
            return (
              <button key={d.id} ref={on ? show : undefined} aria-pressed={on} onClick={() => { setDistrictFilter(d.id); setPicked(null); }}
                className={clsx('flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[15px] text-white max-lg:px-3.5 max-lg:h-11', on ? 'bg-ink font-medium' : 'bg-white/14 hover:bg-white/22')}>
                {d.name}<span className="text-[13px] tabular-nums text-white/80">{hedefMahalleler(m, d.id).filter((n) => !m.owner.has(n.id)).length}</span>
              </button>
            );
          })}
        </div>
        <BoardViewSwitch onDark />
      </div>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_440px] max-lg:flex max-lg:flex-col">
        <DistrictBoardMap districtId={district.id} neighborhoods={m.neighborhoods} onPick={pick}
          colorOf={(id) => { const a = m.owner.get(id); return a ? color(a.id) : null; }}
          ownerName={(id) => { const a = m.owner.get(id); return a ? m.carrierById.get(a.carrierId)?.fullName ?? null : null; }}
          hint={!edit ? 'Ayrıntı için mahalleye dokun.' : activeName ? `${activeName} seçili. Vermek ya da geri almak için mahalleye dokun.` : 'Dağıtmak için önce bu ilçeye taşımacı ekle.'} />

        <aside className="min-h-0 space-y-6 overflow-auto bg-white p-5 max-lg:overflow-visible max-md:px-3" aria-label={`${district.name} ekibi`}>
          <section>
            <div className="mb-2.5 flex items-center gap-1">
              <h2 className="mr-auto text-2xl font-semibold">{district.name} {trLower(SHIFT_LABEL[shift])} ekibi</h2>
              {edit && region && <button className="btn-ghost size-9 justify-center p-0" onClick={() => setRegionDlg({ open: true, region })} aria-label={`${region.name} düzenle`}><Pencil size={16} /></button>}
              {edit && <button className="btn-outline" onClick={() => setCarrierDlg({ open: true })}><UserPlus size={16} />Taşımacı</button>}
            </div>
            <ul className="space-y-2">
              {team.map((a) => {
                const c = m.carrierById.get(a.carrierId);
                if (!c) return null;
                const on = a.id === active?.id, l = m.load(a.neighborhoodIds);
                const nbs = a.neighborhoodIds.map((id) => m.nbById.get(id)).filter((n) => !!n).sort((p, q) => trCompare(p.name, q.name));
                return (
                  <li key={a.id} className={clsx('rounded-xl border-2', on ? 'border-ink' : 'border-line hover:border-brand')}>
                    <button aria-pressed={on} onClick={() => setPicked(a.id)} className={clsx('flex min-h-[60px] w-full items-center gap-3 px-3 py-2 text-left', on ? 'rounded-t-[9px] bg-ink text-white' : 'rounded-[9px]')}>
                      <span className="rounded-full [&>span]:!text-ink"><Avatar name={c.fullName} color={color(a.id)} size={36} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{c.fullName}</span>
                        <span className={clsx('block text-sm tabular-nums', on ? 'text-white/80' : 'text-mute')}>{l.neighborhoods ? `${l.neighborhoods} mahalle, ${fmt(l.streets)} sokak, ${fmt(l.km)} km` : 'Mahalle verilmedi'}</span>
                      </span>
                      <Plate plate={c.plate} />
                    </button>
                    {on && (
                      <div className="flex flex-wrap items-center gap-1.5 p-2.5">
                        {nbs.map((n) => (
                          <span key={n.id} className="inline-flex h-8 items-center rounded-full border border-line pl-3 text-sm max-lg:h-10">
                            <button className="hover:underline" onClick={() => setDrawer(n.id)}>{n.name}{n.districtId !== district.id && <span className="text-mute"> · {n.districtName}</span>}</button>
                            {edit ? <button className="grid h-full w-8 place-items-center rounded-full text-mute hover:bg-brand-50 hover:text-ink" onClick={() => unassign(n.id)} aria-label={`${n.name} atamasını kaldır`}><X size={14} /></button> : <span className="w-3" />}
                          </span>
                        ))}
                        {edit && <button className="btn-ghost h-8 text-brand max-lg:h-10" onClick={() => setCarrierDlg({ open: true, carrierId: c.id })}><Pencil size={14} />Bilgileri düzenle</button>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {team.length === 0 && <p className="text-mute">Bu ilçenin {trLower(SHIFT_LABEL[shift])} ekibinde taşımacı yok.</p>}
          </section>

          <section>
            <div className="mb-2.5 flex items-baseline"><h2 className="mr-auto text-2xl font-semibold">Dağıtılacak mahalleler</h2><span className="tabular-nums text-mute">{left.length}</span></div>
            {left.length === 0 && <p className="text-mute">Bu ilçede dağıtılacak mahalle kalmadı.</p>}
            <div className="flex flex-wrap gap-2">
              {left.map((n) => (
                <button key={n.id} onClick={() => pick(n)} className="inline-flex h-9 items-center gap-2 rounded-full border border-line px-3.5 text-[15px] hover:border-brand hover:bg-brand-50 max-lg:h-11">
                  {n.name}<span className="text-[13px] tabular-nums text-mute">{n.streetCount - n.avenueCount} sk</span>
                </button>
              ))}
            </div>
          </section>
          {edit && !region && <button className="btn-outline" onClick={() => setRegionDlg({ open: true, region: null })}><Plus size={16} />{district.name} için bölge ekle</button>}
        </aside>
      </div>

      <NeighborhoodDrawer id={drawer} onClose={() => setDrawer(null)} onSelect={setDrawer} />
      <RegionDialog open={regionDlg.open} region={regionDlg.region} onClose={() => setRegionDlg({ open: false })} />
      <CarrierDialog open={carrierDlg.open} carrier={carrierDlg.carrierId ? m.carrierById.get(carrierDlg.carrierId) : null}
        defaults={{ regionId: region?.id, shift }} onClose={() => setCarrierDlg({ open: false })} />
    </div>
  );
}
