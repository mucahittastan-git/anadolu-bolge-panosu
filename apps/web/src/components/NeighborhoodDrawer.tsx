import { X } from 'lucide-react';
import { ROAD_TYPE_LABEL, SHIFTS, SHIFT_LABEL, type RoadType } from '@tms/shared';
import { useBoardActions, useModel, useNeighborhoodDetail } from '../api/hooks';
import { useCan } from '../api/auth';
import { fmt, fmt1 } from '../lib/format';
import { Avatar, Dot, ShiftIcon } from './ui';

export function NeighborhoodDrawer({ id, onClose, onSelect }: { id: number | null; onClose: () => void; onSelect?: (id: number) => void }) {
  const detail = useNeighborhoodDetail(id);
  const sabah = useModel('sabah');
  const aksam = useModel('aksam');
  const { assign } = useBoardActions();
  const { edit } = useCan();
  if (id == null) return null;
  const d = detail.data;
  const models = { sabah, aksam };

  return (
    <aside className="fixed inset-y-0 right-0 z-40 flex w-[min(100vw,400px)] flex-col border-l border-line bg-white shadow-2xl" aria-label="Mahalle ayrıntısı">
      <header className="flex items-start gap-2 border-b border-line px-5 py-4">
        <div className="mr-auto">
          <div className="text-xs font-medium text-mute">{d?.districtName ?? '…'}</div>
          <h2 className="text-xl font-semibold">{d?.name ?? 'Yükleniyor'}</h2>
        </div>
        <button className="btn-ghost size-9 justify-center p-0" onClick={onClose} aria-label="Kapat"><X size={18} /></button>
      </header>
      {d && (
        <div className="flex-1 space-y-5 overflow-auto px-5 py-4">
          <div className="grid grid-cols-4 gap-2 text-center">
            {[['Sokak', fmt(d.streetCount - d.avenueCount)], ['Cadde', fmt(d.avenueCount)], ['Yol km', fmt1(d.roadKm)], ['Alan km²', fmt1(d.areaKm2)]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-canvas py-2"><div className="font-display text-lg font-semibold">{v}</div><div className="text-[11px] text-mute">{k}</div></div>
            ))}
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Atama</h3>
            {SHIFTS.map((s) => {
              const m = models[s];
              const owner = m?.owner.get(d.id);
              const c = owner ? m!.carrierById.get(owner.carrierId) : undefined;
              return (
                <div key={s} className="flex items-center gap-2 rounded-lg border border-line p-2">
                  <ShiftIcon shift={s} />
                  <span className="w-12 text-sm font-medium">{SHIFT_LABEL[s]}</span>
                  {c && <Avatar name={c.fullName} color={c.color} size={24} />}
                  <select className="input h-8 flex-1" disabled={!edit} value={owner?.id ?? ''} aria-label={`${SHIFT_LABEL[s]} taşımacısı`}
                    onChange={(e) => assign.mutate({ shift: s, neighborhoodIds: [d.id], assignmentId: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">Atanmamış</option>
                    {m?.columns.filter((col) => col.cards.length).map((col) => (
                      <optgroup key={col.region.id} label={col.region.name}>
                        {col.cards.map((a) => <option key={a.id} value={a.id}>{m.carrierById.get(a.carrierId)?.fullName}</option>)}
                      </optgroup>
                    ))}
                  </select>
                </div>
              );
            })}
          </section>

          {d.neighbors.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Komşu mahalleler <span className="font-normal text-mute">(ilçe dışı dahil)</span></h3>
              <div className="flex flex-wrap gap-1.5">
                {d.neighbors.map((n) => (
                  <button key={n.id} className="chip border border-line bg-white hover:border-brand/40" onClick={() => onSelect?.(n.id)}>
                    {n.name}<span className="text-mute">· {n.districtName}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Cadde ve sokaklar <span className="font-normal text-mute">({d.roads.length})</span></h3>
            <ul className="divide-y divide-line rounded-lg border border-line text-sm">
              {d.roads.slice(0, 200).map((r) => (
                <li key={r.id} className="flex items-center gap-2 px-3 py-1.5">
                  <Dot color={r.type === 'sokak' || r.type === 'yol' ? '#c3cfcd' : '#0b5c63'} className="size-2" />
                  <span className="mr-auto">{r.name}</span>
                  <span className="text-xs text-mute">{ROAD_TYPE_LABEL[r.type as RoadType]} · {fmt(r.lengthM)} m</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </aside>
  );
}
