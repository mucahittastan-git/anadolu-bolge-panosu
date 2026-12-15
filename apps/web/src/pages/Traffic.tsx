import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import clsx from 'clsx';
import { AlertTriangle, Camera as CameraIcon, Gauge, RefreshCw, Video } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useDistricts } from '../api/hooks';
import { useCameras, useDistrictTraffic, useTrafficIndex } from '../api/traffic';
import { LEVELS, statusOf, type Camera, type DistrictTraffic } from '../lib/traffic';
import { DistrictPills } from '../components/DistrictPills';
import { ClearFilters, Dot, Empty, Loading, Modal, Stat } from '../components/ui';
import { CameraPlayer, CameraSnapshot } from '../components/CameraView';
import { fmt1 } from '../lib/format';

const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '—');

export function TrafficPage() {
  const [params, setParams] = useSearchParams();
  const ilce = params.get('ilce') ? Number(params.get('ilce')) : null;
  const setIlce = (id: number | null) => setParams(id == null ? {} : { ilce: String(id) }, { replace: true });
  const ds = useDistricts();
  const idx = useTrafficIndex();
  const tr = useDistrictTraffic();
  const cams = useCameras();
  const qc = useQueryClient();
  const [open, setOpen] = useState<Camera | null>(null);

  const camsBy = useMemo(() => {
    const m = new Map<number, Camera[]>();
    for (const c of cams.data ?? []) if (c.districtId != null) m.set(c.districtId, [...(m.get(c.districtId) ?? []), c]);
    return m;
  }, [cams.data]);
  const camCounts = useMemo(() => new Map([...camsBy].map(([k, v]) => [k, v.length])), [camsBy]);

  if (!ds.data) return <Loading />;
  const districts = [...ds.data].sort((a, b) => (tr.data?.byDistrict.get(b.id)?.pct ?? -1) - (tr.data?.byDistrict.get(a.id)?.pct ?? -1));
  const shown = ilce == null ? districts : districts.filter((d) => d.id === ilce);
  const err = idx.error ?? tr.error ?? cams.error;
  const anIdx = idx.data?.TI_An;

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Anadolu Yakası (İBB indeksi)" value={anIdx != null ? `%${anIdx}` : '—'} accent={anIdx != null ? statusOf(anIdx).color : undefined}
          sub={anIdx != null ? statusOf(anIdx).label : idx.isLoading ? 'yükleniyor…' : 'veri yok'} />
        <Stat label="İstanbul geneli" value={idx.data ? `%${idx.data.TI}` : '—'} sub="İBB trafik yoğunluk indeksi" />
        <Stat label="Avrupa Yakası" value={idx.data ? `%${idx.data.TI_Av}` : '—'} sub="İBB trafik yoğunluk indeksi" />
        <div className="card flex flex-col justify-between p-4">
          <div className="text-xs font-medium text-mute">Son güncelleme</div>
          <div className="mt-1 font-display text-2xl font-semibold">{time(tr.data?.at)}</div>
          <button className="btn-ghost -ml-2 mt-1 h-7 w-fit text-xs" onClick={() => void qc.invalidateQueries({ queryKey: ['trafik'] })}>
            <RefreshCw size={13} className={clsx(tr.isFetching && 'animate-spin')} />Her dakika yenilenir · şimdi yenile
          </button>
        </div>
      </div>

      {err && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div><b>İBB trafik servisine ulaşılamadı.</b> {(err as Error).message}. İBB bu servisleri yalnızca Türkiye'den gelen bağlantılara açıyor; yurt dışından ya da bazı VPN'lerle veri gelmez. Biraz sonra yeniden denenir.</div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <DistrictPills districts={ds.data} value={ilce} onChange={setIlce} counts={cams.data ? camCounts : undefined} />
        <ClearFilters active={ilce != null} onClear={() => setIlce(null)} />
      </div>

      {tr.isLoading && !err && <Loading label="İlçe bazlı yoğunluk hesaplanıyor… (ilk açılışta yol ağı indirilir, birkaç saniye sürebilir)" />}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((d) => (
          <DistrictTrafficCard key={d.id} name={d.name} color={d.color} t={tr.data?.byDistrict.get(d.id)} cams={camsBy.get(d.id)?.length}
            active={ilce === d.id} onClick={() => setIlce(ilce === d.id ? null : d.id)} />
        ))}
      </div>

      {ilce != null && (
        <section className="card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold"><Video size={18} className="text-brand" />
            {ds.data.find((d) => d.id === ilce)?.name} kameraları <span className="font-normal text-mute">({camsBy.get(ilce)?.length ?? 0})</span></h2>
          {cams.isLoading ? <Loading label="Kameralar yükleniyor…" /> : (camsBy.get(ilce)?.length ?? 0) === 0 ? (
            <Empty title="Bu ilçede İBB'nin herkese açık kamerası yok" />
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {camsBy.get(ilce)!.map((c) => (
                <li key={c.id}>
                  <button onClick={() => setOpen(c)} className="group block w-full overflow-hidden rounded-xl border border-line text-left hover:border-brand">
                    <div className="relative aspect-video bg-plum-50">
                      <CameraSnapshot cam={c} className="h-full w-full" />
                      {c.kind === 'turistik'
                        ? <span className="absolute right-1.5 top-1.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">CANLI</span>
                        : <span className="absolute right-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">Trafik · görüntü</span>}
                    </div>
                    <div className="truncate px-2 py-1.5 text-[13px] font-medium group-hover:text-brand">{c.name}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {ilce == null && <p className="text-sm text-mute"><CameraIcon size={14} className="mr-1 inline" />Kameraları görmek için bir ilçe kartına tıklayın.</p>}

      <details className="text-xs text-mute">
        <summary className="cursor-pointer">Yüzde nasıl hesaplanıyor?</summary>
        <p className="mt-1 max-w-3xl">Kaynak İBB Ulaşım Yönetim Merkezi'nin açık servisleri. Üstteki yakaya göre değerler İBB'nin resmî trafik indeksidir. İlçe yüzdeleri, ilçe sınırı içindeki yol parçalarının anlık yoğunluk sınıfından hesaplanır: akıcı %25, yoğun %75, çok yoğun %100 sayılır, serbest ve açık yollar 0 sayılır, yol uzunluğuyla ağırlıklandırılır. Bu yöntemle şehir geneli değer İBB indeksiyle aynı düzeyde çıkar; ilçe değerleri yine de tahmindir. Kameralar İBB'nin trafik ve turistik kameralarıdır.</p>
      </details>

      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''} wide>
        {open && <>
          <CameraPlayer cam={open} />
          <p className="mt-2 text-xs text-mute">{open.kind === 'turistik' ? 'İBB turistik kamera' : 'İBB trafik kamerası'} · {ds.data.find((d) => d.id === open.districtId)?.name}</p>
        </>}
      </Modal>
    </div>
  );
}

function DistrictTrafficCard({ name, color, t, cams, active, onClick }: {
  name: string; color: string; t?: DistrictTraffic; cams?: number; active: boolean; onClick: () => void;
}) {
  const st = t ? statusOf(t.pct) : null;
  return (
    <button onClick={onClick} className={clsx('card p-4 text-left transition-colors', active ? 'border-brand ring-2 ring-brand/20' : 'hover:border-plum/40')}>
      <div className="flex items-center gap-2">
        <Dot color={color} /><b className="mr-auto">{name}</b>
        {st && <span className="chip text-white" style={{ background: st.color }}>{st.label}</span>}
      </div>
      <div className="mt-2 flex items-end gap-3">
        <span className="font-display text-3xl font-semibold" style={st ? { color: st.color } : undefined}>{t ? `%${t.pct}` : '—'}</span>
        <span className="mb-1 text-xs text-mute">trafik yoğunluğu</span>
      </div>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-plum-50" aria-label="Yol durumu dağılımı">
        {t && LEVELS.map((l) => <div key={l.c} style={{ width: `${(t.share[l.c] ?? 0) * 100}%`, background: l.color }} title={`${l.label}: %${Math.round((t.share[l.c] ?? 0) * 100)}`} />)}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-mute">
        <span className="inline-flex items-center gap-1"><Gauge size={13} />{t ? `ort. ${t.speed} km/s` : 'veri bekleniyor'}</span>
        {t && <span>{fmt1(t.km)} km yol ölçülüyor</span>}
        {cams != null && <span className="inline-flex items-center gap-1"><CameraIcon size={13} />{cams} kamera</span>}
      </div>
    </button>
  );
}
