import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import clsx from 'clsx';
import { AlertTriangle, ChevronDown, Map as MapIcon, RefreshCw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useDistricts } from '../api/hooks';
import { useDistrictTraffic, useTrafficIndex } from '../api/traffic';
import { LEVELS, statusOf, type DistrictTraffic } from '../lib/traffic';
import { Dot, Loading } from '../components/ui';
import { fmt1 } from '../lib/format';

const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '—');

type Sort = 'yogun' | 'hiz' | 'ad';
const SORTS: [Sort, string][] = [['yogun', 'En yoğun'], ['hiz', 'En yavaş'], ['ad', 'A–Z']];
/** Liste satırı ve başlığı aynı sütunları kullanır */
const COLS = 'grid items-center gap-x-4 grid-cols-[minmax(0,1fr)_auto_20px] md:grid-cols-[minmax(130px,1fr)_110px_minmax(160px,2fr)_80px_64px_20px]';

export function TrafficPage() {
  const [params, setParams] = useSearchParams();
  const ilce = params.get('ilce') ? Number(params.get('ilce')) : null;
  const setIlce = (id: number | null) => setParams(id == null ? {} : { ilce: String(id) }, { replace: true });
  const [sort, setSort] = useState<Sort>('yogun');
  const ds = useDistricts(), idx = useTrafficIndex(), tr = useDistrictTraffic();
  const qc = useQueryClient();

  if (!ds.data) return <Loading />;
  const by = tr.data?.byDistrict;
  const name = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'tr');
  const rows = [...ds.data].sort((a, b) => {
    const x = by?.get(a.id), y = by?.get(b.id);
    if (sort === 'ad' || (!x && !y)) return name(a, b);
    if (!x || !y) return x ? -1 : 1;
    return (sort === 'hiz' ? x.speed - y.speed : y.pct - x.pct) || name(a, b);
  });
  const err = idx.error ?? tr.error;
  const an = idx.data?.TI_An, st = an != null ? statusOf(an) : null;

  return (
    <div className="mx-auto max-w-[1600px] space-y-4 p-5">
      <section className="card grid gap-5 p-5 md:grid-cols-[1fr_auto] md:items-end md:gap-10">
        <div>
          <h2 className="text-sm font-medium text-mute">Anadolu Yakası şu an</h2>
          <p className="mt-1 flex items-baseline gap-3 font-display"><span className="text-5xl font-semibold tabular-nums">{an != null ? `%${an}` : '—'}</span>
            <span className="text-xl font-semibold">{st?.label ?? (idx.isLoading ? 'yükleniyor…' : 'veri yok')}</span></p>
          <Scale value={an} />
        </div>
        <dl className="grid grid-cols-3 gap-6 md:text-right">
          <div><dt className="text-xs text-mute">İstanbul geneli</dt><dd className="mt-1 font-display text-2xl font-semibold tabular-nums">{idx.data ? `%${idx.data.TI}` : '—'}</dd></div>
          <div><dt className="text-xs text-mute">Avrupa Yakası</dt><dd className="mt-1 font-display text-2xl font-semibold tabular-nums">{idx.data ? `%${idx.data.TI_Av}` : '—'}</dd></div>
          <div><dt className="text-xs text-mute">Güncelleme</dt><dd className="mt-1 font-display text-2xl font-semibold tabular-nums">{time(tr.data?.at)}</dd></div>
        </dl>
      </section>

      {err && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <p><b>İBB trafik servisine ulaşılamadı.</b> İBB bu veriyi yalnızca Türkiye'den gelen bağlantılara açıyor. VPN açıksa kapatın, veri gelince liste kendiliğinden dolar.</p>
        </div>
      )}

      <section className="card overflow-hidden">
        <header className="flex flex-wrap items-center gap-2 px-4 py-3">
          <h2 className="mr-auto text-lg font-semibold">İlçeler</h2>
          <div className="flex rounded-lg bg-canvas p-1" role="group" aria-label="Sıralama">
            {SORTS.map(([k, l]) => <button key={k} aria-pressed={sort === k} onClick={() => setSort(k)} className={clsx('h-7 rounded-md px-3 text-[13px]', sort === k ? 'bg-white font-semibold shadow-sm' : 'text-mute hover:text-ink')}>{l}</button>)}
          </div>
          <button className="btn-outline max-sm:hidden" onClick={() => void qc.invalidateQueries({ queryKey: ['trafik'] })} title="Her dakika kendiliğinden yenilenir"><RefreshCw size={15} className={clsx(tr.isFetching && 'animate-spin')} />Yenile</button>
        </header>
        <div className={clsx(COLS, 'hidden border-t border-line bg-canvas px-4 py-2 text-xs text-mute md:grid')}>
          <span>İlçe</span><span>Durum</span><span>Yolların dağılımı</span><span className="text-right">Ort. hız</span><span className="text-right">Yoğunluk</span><span />
        </div>
        <ul>
          {rows.map((d) => <Row key={d.id} id={d.id} name={d.name} color={d.color} t={by?.get(d.id)} loading={tr.isLoading && !err} open={ilce === d.id} onToggle={() => setIlce(ilce === d.id ? null : d.id)} />)}
        </ul>
        <footer className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-3 text-xs text-mute">
          {LEVELS.map((l) => <span key={l.c} className="inline-flex items-center gap-1.5"><Dot color={l.color} />{l.label}</span>)}
        </footer>
      </section>

      <details className="text-sm text-mute">
        <summary className="cursor-pointer">Yüzde nasıl hesaplanıyor?</summary>
        <p className="mt-2 max-w-3xl">Üstteki yaka değerleri İBB'nin resmî trafik indeksidir. İlçe yüzdeleri, ilçedeki yolların anlık yoğunluğundan hesaplanan tahmindir: akıcı yollar %25, yoğun yollar %75, çok yoğun yollar %100 sayılır ve uzun yollar daha çok etki eder.</p>
      </details>
    </div>
  );
}

/** Yoğunluk ölçeği: statusOf eşikleriyle aynı aralıklar, üstünde o anki değer */
function Scale({ value }: { value?: number }) {
  return (
    <div className="mt-4 max-w-md">
      <div className="relative">
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
          {([[0, 10], [10, 25], [25, 40], [40, 100]] as const).map(([a, b]) => <span key={a} style={{ width: `${b - a}%`, background: statusOf(a).color }} />)}
        </div>
        {value != null && <span className="absolute -top-1 h-[18px] w-1.5 -translate-x-1/2 rounded-full bg-ink ring-2 ring-white" style={{ left: `${Math.min(100, value)}%` }} aria-hidden />}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-mute"><span>Açık</span><span>Çok yoğun</span></div>
    </div>
  );
}

function Row({ id, name, color, t, loading, open, onToggle }: { id: number; name: string; color: string; t?: DistrictTraffic; loading: boolean; open: boolean; onToggle: () => void }) {
  const st = t ? statusOf(t.pct) : null;
  return (
    <li className="border-t border-line">
      <button onClick={onToggle} aria-expanded={open} className={clsx(COLS, 'w-full px-4 py-3 text-left hover:bg-canvas', open && 'bg-canvas')}>
        <span className="flex min-w-0 items-center gap-2.5 font-semibold"><Dot color={color} />{name}</span>
        <span className="inline-flex items-center gap-1.5 text-sm max-md:hidden">{st ? <><Dot color={st.color} />{st.label}</> : <span className="text-mute">{loading ? 'yükleniyor…' : 'veri yok'}</span>}</span>
        <span className={clsx('flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-brand-50 max-md:order-last max-md:col-span-3 max-md:mt-2', loading && 'animate-pulse')}>
          {t && LEVELS.map((l) => (t.share[l.c] ? <span key={l.c} style={{ width: `${t.share[l.c]! * 100}%`, background: l.color }} /> : null))}
        </span>
        <span className="text-right text-sm tabular-nums max-md:hidden">{t ? `${t.speed} km/s` : '—'}</span>
        <span className="text-right font-display text-lg font-semibold tabular-nums">{st && <span className="mr-2 font-sans text-sm font-normal text-mute md:hidden">{st.label}</span>}{t ? `%${t.pct}` : '—'}</span>
        <ChevronDown size={16} className={clsx('text-mute transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div className="space-y-4 bg-canvas px-4 pb-4 pt-1">
          {t ? <>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {LEVELS.map((l) => { const s = t.share[l.c] ?? 0; return (
                <div key={l.c} className="rounded-lg border border-line bg-white px-3 py-2">
                  <dt className="flex items-center gap-1.5 text-xs text-mute"><Dot color={l.color} />{l.label}</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums">{fmt1(s * t.km)} km <span className="font-normal text-mute">%{Math.round(s * 100)}</span></dd>
                </div>
              ); })}
            </dl>
            <p className="text-sm text-mute">Ortalama hız {t.speed} km/s, {fmt1(t.km)} km yol ölçülüyor.</p>
          </> : <p className="text-sm text-mute">Bu ilçe için şu an trafik verisi yok.</p>}
          <Link to={`/harita?d=${id}`} className="btn-outline"><MapIcon size={15} />Haritada göster</Link>
        </div>
      )}
    </li>
  );
}
