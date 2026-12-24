import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Check, Download, Image as ImageIcon, KeyRound, MapPin, RotateCcw, Search, Smartphone, X } from 'lucide-react';
import { SHIFTS, SHIFT_LABEL, type Shift } from '@tms/shared';
import { useKmList, useKmPeople } from '../api/km';
import { useCan } from '../api/auth';
import {
  analyse, exportXlsx, FLAG_LABEL, fmtDate, fmtKm, fmtTime, loadPhoto, todayIst, useKmStore, type Flag, type Row,
} from '../lib/km';
import { DataTable, type Col } from '../components/DataTable';
import { KuryeErisimi } from '../components/KuryeErisimi';
import { Avatar, ClearFilters, Hero, Loading, Modal, Plate } from '../components/ui';
import { Sayac } from '../components/Tambur';
import { DEMO } from '../lib/demo';
import { APP_NAME, useKmResume } from '../lib/kuryeApp';
import { haritaUrl, konumYazi, type Nokta } from '../lib/konum';
import { mahalleBul } from '../lib/mahalleBul';
import { mapFonts } from '../lib/mapFonts';

const KonumHarita = lazy(async () => { await mapFonts(); return import('../components/KonumHarita'); });

type Period = 'bugun' | 'dun' | '7gun' | 'ay' | 'tumu';
const PERIODS: { v: Period; label: string }[] = [
  { v: 'bugun', label: 'Bugün' }, { v: 'dun', label: 'Dün' }, { v: '7gun', label: 'Son 7 gün' }, { v: 'ay', label: 'Bu ay' }, { v: 'tumu', label: 'Tümü' },
];
const SEVERE: Flag[] = ['eksik-bitis', 'eksik-baslangic', 'geri-sayim', 'sira-disi', 'dogrulanmadi'];
const SEG = 'h-8 rounded-md px-3 text-[13px] font-medium whitespace-nowrap max-md:h-10 max-md:flex-1 max-md:px-1';
const shiftDay = (d: string, n: number) => new Date(new Date(d + 'T12:00:00').getTime() + n * 864e5).toISOString().slice(0, 10);

export function KmPage() {
  useKmResume();
  const people = useKmPeople();
  const { admin, edit } = useCan();
  const [erisim, setErisim] = useState(false);
  const reset = useKmStore((s) => s.reset);
  const today = todayIst();
  const [period, setPeriod] = useState<Period>('7gun');
  const { records, setReview, error } = useKmList(period === 'tumu');
  const [shift, setShift] = useState<Shift | null>(null);
  const [q, setQ] = useState('');
  const [onlyFlags, setOnlyFlags] = useState(false);
  const [photo, setPhoto] = useState<{ row: Row; phase: 'start' | 'end' } | null>(null);

  const rows = useMemo(() => analyse(records ?? [], today), [records, today]);
  /** Bugün henüz KM girmemiş kişiler de satır olarak görünsün */
  const withMissing = useMemo(() => {
    if (!people) return rows;
    const have = new Set(rows.filter((r) => r.date === today).map((r) => r.who));
    const add: Row[] = people.list.filter((p) => !have.has(p.who) && p.shift).map((p) => ({
      key: `${p.who}|${today}`, who: p.who, date: today, plate: p.plate, startKm: null, endKm: null, source: 'uygulama', diff: null, gap: null, flags: [],
    }));
    return [...rows, ...add];
  }, [rows, people, today]);

  const filtered = useMemo(() => {
    const from = period === 'bugun' ? today : period === 'dun' ? shiftDay(today, -1) : period === '7gun' ? shiftDay(today, -6) : period === 'ay' ? today.slice(0, 8) + '01' : '0000';
    const to = period === 'dun' ? shiftDay(today, -1) : today;
    const lq = q.trim().toLocaleLowerCase('tr-TR');
    return withMissing.filter((r) => r.date >= from && r.date <= to
      && (!shift || people?.byWho.get(r.who)?.shift === shift)
      && (!lq || r.who.toLocaleLowerCase('tr-TR').includes(lq) || r.plate.toLowerCase().replace(/\s/g, '').includes(lq.replace(/\s/g, '')) || (people?.meta(r.who).region ?? '').toLocaleLowerCase('tr-TR').includes(lq))
      && (!onlyFlags || r.flags.some((f) => SEVERE.includes(f))));
  }, [withMissing, period, shift, q, onlyFlags, people, today]);

  if (error) return <p role="alert" className="p-6">KM kayıtları alınamadı: {error.message}. Sayfayı yenileyin.</p>;
  if (!people || !records) return <Loading />;
  const worked = filtered.filter((r) => !r.izin && r.startKm != null);
  const stats = {
    started: worked.length,
    ended: worked.filter((r) => r.endKm != null).length,
    km: worked.reduce((s, r) => s + (r.diff && r.diff > 0 ? r.diff : 0), 0),
    flagged: filtered.filter((r) => r.flags.some((f) => SEVERE.includes(f))).length,
    waiting: filtered.filter((r) => r.date === today && r.startKm == null && !r.izin).length,
  };
  const active = period !== '7gun' || shift != null || q !== '' || onlyFlags;
  const clear = () => { setPeriod('7gun'); setShift(null); setQ(''); setOnlyFlags(false); };

  const kmCell = (r: Row, phase: 'start' | 'end') => {
    const km = phase === 'start' ? r.startKm : r.endKm;
    const at = phase === 'start' ? r.startAt : r.endAt;
    const ph = phase === 'start' ? r.startPhoto : r.endPhoto;
    if (r.izin) return <span className="text-mute">İzinli</span>;
    if (km == null) return <span className="text-mute">—</span>;
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="tabular-nums">{fmtKm(km)}</span>
        {at && <span className="text-[11px] text-mute">{fmtTime(at)}</span>}
        {ph && <button onClick={(e) => { e.stopPropagation(); setPhoto({ row: r, phase }); }} className="rounded p-0.5 text-brand hover:bg-brand-50 max-md:p-2" aria-label="Fotoğrafı gör"><ImageIcon className="size-3.5 max-md:size-5" /></button>}
      </span>
    );
  };

  const reviewCell = (r: Row) => !edit || (r.startKm == null && r.endKm == null) ? null : (
    <span className="inline-flex gap-1 max-md:gap-2">
      <button title="Onayla" aria-label="Onayla" aria-pressed={r.review === 'onay'} onClick={(e) => { e.stopPropagation(); setReview(r, r.review === 'onay' ? null : 'onay'); }} className={clsx('grid size-7 place-items-center rounded-lg border max-md:size-11', r.review === 'onay' ? 'border-green-600 bg-green-600 text-white' : 'border-line hover:border-green-600')}><Check className="size-3.5 max-md:size-5" /></button>
      <button title="İtiraz" aria-label="İtiraz" aria-pressed={r.review === 'itiraz'} onClick={(e) => { e.stopPropagation(); setReview(r, r.review === 'itiraz' ? null : 'itiraz'); }} className={clsx('grid size-7 place-items-center rounded-lg border max-md:size-11', r.review === 'itiraz' ? 'border-red-600 bg-red-600 text-white' : 'border-line hover:border-red-600')}><X className="size-3.5 max-md:size-5" /></button>
    </span>
  );

  const cols: Col<Row>[] = [
    { key: 'tarih', header: 'Tarih', sort: (r) => r.date, cell: (r) => <span className="whitespace-nowrap">{fmtDate(r.date)}</span> },
    { key: 'kim', header: 'Taşımacı', sort: (r) => r.who, cell: (r) => { const p = people.byWho.get(r.who); return (
      <span className="flex items-center gap-2"><Avatar name={p?.fullName ?? r.who} color={p?.color ?? '#999'} size={24} /><span className="min-w-0"><span className="block truncate font-medium">{p?.fullName ?? r.who}</span><span className="block text-[11px] text-mute">{people.meta(r.who).region}</span></span></span>
    ); } },
    { key: 'plaka', header: 'Plaka', sort: (r) => r.plate, cell: (r) => <Plate plate={r.plate} /> },
    { key: 'vardiya', header: 'Vardiya', sort: (r) => people.meta(r.who).shift, cell: (r) => people.meta(r.who).shift },
    { key: 'bas', header: 'Başlangıç KM', align: 'right', sort: (r) => r.startKm ?? -1, cell: (r) => kmCell(r, 'start') },
    { key: 'bit', header: 'Bitiş KM', align: 'right', sort: (r) => r.endKm ?? -1, cell: (r) => kmCell(r, 'end') },
    { key: 'fark', header: 'Fark', align: 'right', sort: (r) => r.diff ?? -1, cell: (r) => r.diff != null ? <b className={clsx('tabular-nums', r.flags.includes('sira-disi') && 'text-red-700')}>{fmtKm(r.diff)}</b> : '' },
    { key: 'konum', header: 'Konum', sort: (r) => (typeof r.startPlace === 'object' ? 0 : 1), cell: (r) => <Yerler r={r} onOpen={(phase) => setPhoto({ row: r, phase })} /> },
    { key: 'gap', header: 'Önceki bitişe göre', align: 'right', sort: (r) => r.gap ?? -9e9, cell: (r) => r.gap != null ? <span className={clsx('tabular-nums', r.gap < 0 && 'font-semibold text-red-700')}>{r.gap > 0 ? '+' : ''}{fmtKm(r.gap)}</span> : '' },
    { key: 'durum', header: 'Durum', sort: (r) => r.flags.length, cell: (r) => <Flags r={r} today={today} /> },
    { key: 'onay', header: 'Kontrol', cell: reviewCell },
  ];

  /** Telefonda tablo satırı yerine kart */
  const card = (r: Row) => {
    const p = people.byWho.get(r.who);
    const m = people.meta(r.who);
    return (
      <div className="space-y-2.5">
        <div className="flex items-start gap-2.5">
          <Avatar name={p?.fullName ?? r.who} color={p?.color ?? '#999'} size={36} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">{p?.fullName ?? r.who}</div>
            <div className="text-xs text-mute">{[r.plate, m.shift, m.region].filter(Boolean).join(' · ')}</div>
          </div>
          <span className="shrink-0 text-xs text-mute">{fmtDate(r.date)}</span>
        </div>
        {(r.startKm != null || r.endKm != null) && !r.izin && (
          <dl className="grid grid-cols-[1fr_1fr_auto] gap-2 rounded-xl bg-canvas px-3 py-2">
            <div><dt className="text-[11px] text-mute">Başlangıç</dt><dd className="font-medium">{kmCell(r, 'start')}</dd></div>
            <div><dt className="text-[11px] text-mute">Bitiş</dt><dd className="font-medium">{kmCell(r, 'end')}</dd></div>
            <div className="text-right"><dt className="text-[11px] text-mute">Fark</dt><dd className={clsx('font-display text-base font-semibold tabular-nums', r.flags.includes('sira-disi') && 'text-red-700')}>{r.diff != null ? `${fmtKm(r.diff)} km` : '—'}</dd></div>
          </dl>
        )}
        <Yerler r={r} onOpen={(phase) => setPhoto({ row: r, phase })} />
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <Flags r={r} today={today} />
            {r.gap != null && (r.gap < 0 || r.gap > 30) && <div className={clsx('text-xs', r.gap < 0 ? 'text-red-700' : 'text-mute')}>Önceki bitişe göre {r.gap > 0 ? '+' : ''}{fmtKm(r.gap)} km</div>}
          </div>
          {reviewCell(r)}
        </div>
      </div>
    );
  };

  const courierUrl = `${import.meta.env.BASE_URL}kurye`;
  return (
    <>
    <Hero label={`Toplam yol, ${PERIODS.find((p) => p.v === period)!.label.toLocaleLowerCase('tr-TR')}`} sayac={<Sayac km={stats.km} digits={5} className="text-[72px] max-md:text-[min(60px,15.5vw)]" />}
      stats={[
        { label: 'Slot başlatan', value: stats.started },
        { label: 'Slot bitiren', sub: stats.started - stats.ended > 0 ? `${stats.started - stats.ended} açık ya da eksik` : undefined, value: stats.ended },
        { label: 'Uyarılı kayıt', value: stats.flagged, alert: stats.flagged > 0 },
        { label: 'Bugün KM girmeyen', value: stats.waiting },
      ]} />
    <div className="mx-auto max-w-[1600px] space-y-4 p-5 max-md:space-y-3 max-md:p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-mute">
        <p className="mr-auto max-w-[90ch]">Taşımacılar KM'lerini {APP_NAME} uygulamasından girer, bu listeyi görmez. KM gösterge fotoğrafından okunur; fotoğraf olmadan slot başlamaz ya da bitmez.</p>
        {!DEMO && admin && <button className="btn-outline text-ink" onClick={() => setErisim(true)}><KeyRound size={15} />Taşımacı girişleri</button>}
        <a className="btn-outline text-ink" href={courierUrl} target="_blank" rel="noreferrer"><Smartphone size={15} />Taşımacı uygulamasını aç</a>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-line bg-white p-0.5 max-md:w-full" role="group" aria-label="Dönem">
          {PERIODS.map((p) => <button key={p.v} onClick={() => setPeriod(p.v)} className={clsx(SEG, period === p.v ? 'bg-ink text-white' : 'hover:bg-brand-50')}>{p.label}</button>)}
        </div>
        <div className="flex rounded-lg border border-line bg-white p-0.5 max-md:w-full" role="group" aria-label="Vardiya">
          <button onClick={() => setShift(null)} className={clsx(SEG, shift == null ? 'bg-ink text-white' : 'hover:bg-brand-50')}>Tümü</button>
          {SHIFTS.map((s) => <button key={s} onClick={() => setShift(s)} className={clsx(SEG, shift === s ? 'bg-ink text-white' : 'hover:bg-brand-50')}>{SHIFT_LABEL[s]}</button>)}
        </div>
        <label className="relative max-md:w-full">
          <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
          <input className="input h-9 w-56 pl-8 max-md:h-11 max-md:w-full max-md:text-base" placeholder="Ad, plaka veya bölge" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="flex items-center gap-1.5 text-sm max-md:min-h-11"><input type="checkbox" checked={onlyFlags} onChange={(e) => setOnlyFlags(e.target.checked)} className="accent-brand max-md:size-5" />Yalnızca uyarılılar</label>
        <ClearFilters active={active} onClear={clear} />
        <span className="ml-auto" />
        <button className="btn-primary h-9 max-md:h-11" onClick={() => void exportXlsx(filtered.filter((r) => r.startKm != null || r.endKm != null || r.izin), (r) => people.meta(r.who), `${PERIODS.find((p) => p.v === period)!.label.toLocaleUpperCase('tr-TR').replace(/\s+/g, '-')}-${today}`)}>
          <Download size={15} />Excel'e aktar
        </button>
        {DEMO && <button className="btn-ghost h-9 text-mute max-md:h-11" onClick={() => { if (confirm('Prototipte girilen KM kayıtları silinsin mi? Excel geçmişi kalır.')) reset(); }}><RotateCcw size={15} />Sıfırla</button>}
      </div>

      <DataTable rows={filtered} cols={cols} rowKey={(r) => r.key} initialSort={{ key: 'tarih', dir: -1 }} pageSize={60} empty="Bu filtreyle kayıt yok" card={card} />

      <p className="text-xs text-mute">Kurallar: başlangıç KM, aynı aracın son KM'sinden az olamaz; fazla olabilir, çünkü araçlar taşımacıların kendi aracıdır ve iş dışında da kullanılır. Son kayıttan bu yana gün başına 1.000 km'yi aşan ya da son KM'den az olan fotoğraf "bu araca ait değil" diye reddedilir. Bitiş KM başlangıçtan az, bir slot 1.000 km'den fazla olamaz; 5 km altı, 400 km üstü ya da kişinin ortalamasının iki katından fazlası açıklama ister. Fotoğraf zorunludur; KM fotoğraftan okunur, net okumada yalnızca tek hane düzeltilebilir ("Düzeltildi"), iki fotoğrafta da net okunamayan KM "Fotoğraf doğrulanmadı" olarak işaretlenir.{DEMO ? ' 1-15 Aralık kayıtları gösterim için üretilmiş örnek veridir.' : ' İnternetsiz girilip sonradan gelen kayıt "Sonradan gönderildi" olur; saati telefonun saatidir. Fotoğraflar 30 gün sonra silinir, KM kaydı kalır.'}</p>

      {!DEMO && admin && <KuryeErisimi open={erisim} onClose={() => setErisim(false)} people={people.list} />}

      <PhotoModal sel={photo} name={photo ? people.byWho.get(photo.row.who)?.fullName ?? photo.row.who : ''} onClose={() => setPhoto(null)} />
    </div>
    </>
  );
}

function Flags({ r, today }: { r: Row; today: string }) {
  if (r.izin) return <span className="chip bg-brand-50 text-brand">İzinli</span>;
  if (r.startKm == null && r.endKm == null) return <span className="chip bg-canvas text-mute">{r.date === today ? 'KM bekleniyor' : 'Kayıt yok'}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {r.flags.length === 0 && <span className="chip bg-green-100 text-green-800">Tamam</span>}
      {r.flags.map((f) => (
        <span key={f} title={f === 'not' ? [r.startNote, r.endNote].filter(Boolean).join(' · ') : undefined}
          className={clsx('chip', f === 'acik-slot' ? 'bg-sky-100 text-sky-800' : f === 'not' || f === 'duzeltme' || f === 'gec' ? 'bg-amber-100 text-amber-900' : f === 'is-disi' ? 'bg-canvas text-mute' : 'bg-red-100 text-red-800')}>{FLAG_LABEL[f]}</span>
      ))}
    </span>
  );
}

/** Konumun mahallesi; bulunana kadar ya da 12 ilçenin dışındaysa "Haritada gör" */
function YerAdi({ k }: { k: Nokta }) {
  const [ad, setAd] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    setAd(null);
    void mahalleBul(k).then((a) => { if (!stop) setAd(a); }).catch(() => {});
    return () => { stop = true; };
  }, [k]);
  return <>{ad ?? 'Haritada gör'}</>;
}

/** Listede slotun başladığı ve bittiği yer; dokununca haritası açılır */
function Yerler({ r, onOpen }: { r: Row; onOpen: (phase: 'start' | 'end') => void }) {
  const satir = (phase: 'start' | 'end') => {
    const k = phase === 'start' ? r.startPlace : r.endPlace;
    if (!k) return null;
    const ad = phase === 'start' ? 'Başlangıç' : 'Bitiş';
    if (typeof k !== 'object') return <span className="block whitespace-nowrap text-xs text-mute">{ad}: {konumYazi(k)}</span>;
    return (
      <button onClick={(e) => { e.stopPropagation(); onOpen(phase); }} className="flex items-center gap-1 whitespace-nowrap text-left text-[13px] font-medium text-brand hover:underline max-md:min-h-11 max-md:text-sm" aria-label={`${ad} konumunu haritada gör`}>
        <MapPin size={14} className="shrink-0" /><span className="font-normal text-mute">{ad}</span><YerAdi k={k} />
      </button>
    );
  };
  return <>{satir('start')}{satir('end')}</>;
}

function PhotoModal({ sel, name, onClose }: { sel: { row: Row; phase: 'start' | 'end' } | null; name: string; onClose: () => void }) {
  const [src, setSrc] = useState<string | undefined>();
  const [yok, setYok] = useState(false);
  const foto = sel ? (sel.phase === 'start' ? sel.row.startPhoto : sel.row.endPhoto) : undefined;
  useEffect(() => {
    setSrc(undefined); setYok(false);
    if (foto) void loadPhoto(foto).then(setSrc);
  }, [foto]);
  const r = sel?.row;
  const km = r ? (sel!.phase === 'start' ? r.startKm : r.endKm) : null;
  const yer = r ? (sel!.phase === 'start' ? r.startPlace : r.endPlace) : undefined;
  const igneler = !r ? [] : ([['Başlangıç', r.startPlace, r.startAt, '#0b5c63'], ['Bitiş', r.endPlace, r.endAt, '#11201f']] as const)
    .flatMap(([ad, k, at, renk]) => (typeof k === 'object' ? [{ yer: k, ad: `${ad} ${fmtTime(at)}`.trim(), renk }] : []));
  const note = r ? (sel!.phase === 'start' ? r.startNote : r.endNote) : undefined;
  return (
    <Modal open={!!sel} onClose={onClose} title={`${name} · ${sel?.phase === 'start' ? 'Başlangıç' : 'Bitiş'}`} wide>
      {r && <>
        <div className={clsx('grid gap-3', igneler.length > 0 && 'md:grid-cols-2')}>
          {src ? <img src={src} onError={() => { setSrc(undefined); setYok(true); }} alt="Kilometre fotoğrafı" className={clsx('w-full rounded-xl bg-ink object-contain', igneler.length > 0 ? 'h-80' : 'max-h-[60vh]')} /> : foto && !yok ? <Loading label="Fotoğraf yükleniyor…" /> : <p className="grid h-40 place-items-center rounded-xl bg-canvas px-4 text-center text-sm text-mute">Fotoğraf yok. 30 günden eski fotoğraflar silinir.</p>}
          {igneler.length > 0 && <Suspense fallback={<Loading label="Harita yükleniyor…" />}><KonumHarita igneler={igneler} /></Suspense>}
        </div>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          <span>Girilen KM: <b className="font-display text-lg">{fmtKm(km)}</b></span>
          <span className="text-mute">{fmtDate(r.date)} {fmtTime(sel!.phase === 'start' ? r.startAt : r.endAt)}</span>
          {note && <span className="w-full rounded-lg bg-amber-50 px-2 py-1 text-amber-900">Açıklama: {note}</span>}
        </div>
        {yer && (
          <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-sm"><MapPin size={15} className="shrink-0 text-brand" />
            {typeof yer === 'object' ? <><b className="font-semibold"><YerAdi k={yer} /></b><span className="text-mute">±{yer.acc} m</span><a className="ml-2 text-brand underline" href={haritaUrl(yer)} target="_blank" rel="noreferrer">Google Haritalar'da aç</a></> : <span className="text-mute">{konumYazi(yer)}</span>}
          </p>
        )}
        <p className="mt-2 text-xs text-mute">Fotoğraftaki rakamlarla girilen KM'yi karşılaştırıp tablodan onaylayın ya da itiraz edin.</p>
      </>}
    </Modal>
  );
}
