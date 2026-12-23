import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Check, Download, Image as ImageIcon, RotateCcw, Search, Smartphone, SquarePlus, X } from 'lucide-react';
import { SHIFTS, SHIFT_LABEL, type Shift } from '@tms/shared';
import { useKmPeople } from '../api/km';
import {
  allRecords, analyse, exportXlsx, FLAG_LABEL, fmtDate, fmtKm, fmtTime, loadPhoto, todayIst, useKmStore, type Flag, type Row,
} from '../lib/km';
import { DataTable, type Col } from '../components/DataTable';
import { Avatar, ClearFilters, Loading, Modal, Stat } from '../components/ui';
import { DEMO } from '../lib/demo';
import { IS_IOS, KM_APP, useInstallPrompt, useKmInstallable, useKmResume } from '../lib/kmApp';

type Period = 'bugun' | 'dun' | '7gun' | 'ay' | 'tumu';
const PERIODS: { v: Period; label: string }[] = [
  { v: 'bugun', label: 'Bugün' }, { v: 'dun', label: 'Dün' }, { v: '7gun', label: 'Son 7 gün' }, { v: 'ay', label: 'Bu ay' }, { v: 'tumu', label: 'Tümü' },
];
const SEVERE: Flag[] = ['eksik-bitis', 'eksik-baslangic', 'geri-sayim', 'kopukluk', 'sira-disi'];
const SEG = 'h-8 rounded-md px-3 text-[13px] font-medium whitespace-nowrap max-md:h-10 max-md:flex-1 max-md:px-1';
const shiftDay = (d: string, n: number) => new Date(new Date(d + 'T12:00:00').getTime() + n * 864e5).toISOString().slice(0, 10);

export function KmPage() {
  useKmResume();
  const people = useKmPeople();
  useKmInstallable(!!people);
  const app = useKmStore((s) => s.records);
  const setReview = useKmStore((s) => s.setReview);
  const reset = useKmStore((s) => s.reset);
  const today = todayIst();
  const [period, setPeriod] = useState<Period>('7gun');
  const [shift, setShift] = useState<Shift | null>(null);
  const [q, setQ] = useState('');
  const [onlyFlags, setOnlyFlags] = useState(false);
  const [photo, setPhoto] = useState<{ row: Row; phase: 'start' | 'end' } | null>(null);

  const rows = useMemo(() => analyse(allRecords(app), today), [app, today]);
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

  if (!people) return <Loading />;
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
        {ph && <button onClick={(e) => { e.stopPropagation(); setPhoto({ row: r, phase }); }} className="rounded p-0.5 text-plum hover:bg-plum-50 max-md:p-2" aria-label="Fotoğrafı gör"><ImageIcon className="size-3.5 max-md:size-5" /></button>}
      </span>
    );
  };

  const reviewCell = (r: Row) => r.startKm == null && r.endKm == null ? null : (
    <span className="inline-flex gap-1 max-md:gap-2">
      <button title="Onayla" aria-label="Onayla" aria-pressed={r.review === 'onay'} onClick={(e) => { e.stopPropagation(); setReview(r.key, r.review === 'onay' ? null : 'onay'); }} className={clsx('grid size-7 place-items-center rounded-lg border max-md:size-11', r.review === 'onay' ? 'border-green-600 bg-green-600 text-white' : 'border-line hover:border-green-600')}><Check className="size-3.5 max-md:size-5" /></button>
      <button title="İtiraz" aria-label="İtiraz" aria-pressed={r.review === 'itiraz'} onClick={(e) => { e.stopPropagation(); setReview(r.key, r.review === 'itiraz' ? null : 'itiraz'); }} className={clsx('grid size-7 place-items-center rounded-lg border max-md:size-11', r.review === 'itiraz' ? 'border-red-600 bg-red-600 text-white' : 'border-line hover:border-red-600')}><X className="size-3.5 max-md:size-5" /></button>
    </span>
  );

  const cols: Col<Row>[] = [
    { key: 'tarih', header: 'Tarih', sort: (r) => r.date, cell: (r) => <span className="whitespace-nowrap">{fmtDate(r.date)}</span> },
    { key: 'kim', header: 'Taşımacı', sort: (r) => r.who, cell: (r) => { const p = people.byWho.get(r.who); return (
      <span className="flex items-center gap-2"><Avatar name={p?.fullName ?? r.who} color={p?.color ?? '#999'} size={24} /><span className="min-w-0"><span className="block truncate font-medium">{p?.fullName ?? r.who}</span><span className="block text-[11px] text-mute">{people.meta(r.who).region}</span></span></span>
    ); } },
    { key: 'plaka', header: 'Plaka', sort: (r) => r.plate, cell: (r) => <span className="whitespace-nowrap text-[13px]">{r.plate}</span> },
    { key: 'vardiya', header: 'Vardiya', sort: (r) => people.meta(r.who).shift, cell: (r) => people.meta(r.who).shift },
    { key: 'bas', header: 'Başlangıç KM', align: 'right', sort: (r) => r.startKm ?? -1, cell: (r) => kmCell(r, 'start') },
    { key: 'bit', header: 'Bitiş KM', align: 'right', sort: (r) => r.endKm ?? -1, cell: (r) => kmCell(r, 'end') },
    { key: 'fark', header: 'Fark', align: 'right', sort: (r) => r.diff ?? -1, cell: (r) => r.diff != null ? <b className={clsx('tabular-nums', r.flags.includes('sira-disi') && 'text-red-700')}>{fmtKm(r.diff)}</b> : '' },
    { key: 'gap', header: 'Önceki bitişe göre', align: 'right', sort: (r) => r.gap ?? -9e9, cell: (r) => r.gap != null ? <span className={clsx('tabular-nums', (r.gap < 0 || r.gap > 30) && 'font-semibold text-red-700')}>{r.gap > 0 ? '+' : ''}{fmtKm(r.gap)}</span> : '' },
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
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <Flags r={r} today={today} />
            {r.gap != null && (r.gap < 0 || r.gap > 30) && <div className="text-xs text-red-700">Önceki bitişe göre {r.gap > 0 ? '+' : ''}{fmtKm(r.gap)} km</div>}
          </div>
          {reviewCell(r)}
        </div>
      </div>
    );
  };

  const courierUrl = `${import.meta.env.BASE_URL}kurye`;
  return (
    <div className="mx-auto max-w-[1400px] space-y-4 p-5 max-md:space-y-3 max-md:p-3">
      {!KM_APP && <InstallCard />}
      {!KM_APP && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-plum/20 bg-plum-50 px-4 py-3 text-sm">
        <Smartphone size={18} className="text-plum" />
        <span className="mr-auto">Taşımacılar KM'yi telefondaki kurye ekranından girer: fotoğraf ve başlangıç KM olmadan slot başlamaz, bitiş KM olmadan slot bitmez.</span>
        <a className="btn-primary h-8" href={courierUrl} target="_blank" rel="noreferrer"><Smartphone size={15} />Kurye ekranını aç</a>
      </div>}

      <div className="grid grid-cols-2 gap-3 max-md:gap-2 max-sm:[&>:last-child]:col-span-2 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Slot başlatan" value={stats.started} />
        <Stat label="Slot bitiren" value={stats.ended} sub={stats.started - stats.ended > 0 ? `${stats.started - stats.ended} açık / eksik` : 'hepsi kapalı'} />
        <Stat label="Toplam km" value={fmtKm(stats.km)} />
        <Stat label="Uyarılı kayıt" value={stats.flagged} accent={stats.flagged ? '#c62828' : undefined} />
        <Stat label="Bugün KM girmeyen" value={stats.waiting} sub="yalnızca bugün" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-line bg-white p-0.5 max-md:w-full" role="group" aria-label="Dönem">
          {PERIODS.map((p) => <button key={p.v} onClick={() => setPeriod(p.v)} className={clsx(SEG, period === p.v ? 'bg-plum text-white' : 'hover:bg-plum-50')}>{p.label}</button>)}
        </div>
        <div className="flex rounded-lg border border-line bg-white p-0.5 max-md:w-full" role="group" aria-label="Vardiya">
          <button onClick={() => setShift(null)} className={clsx(SEG, shift == null ? 'bg-plum text-white' : 'hover:bg-plum-50')}>Tümü</button>
          {SHIFTS.map((s) => <button key={s} onClick={() => setShift(s)} className={clsx(SEG, shift === s ? 'bg-plum text-white' : 'hover:bg-plum-50')}>{SHIFT_LABEL[s]}</button>)}
        </div>
        <label className="relative max-md:w-full">
          <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
          <input className="input h-9 w-56 pl-8 max-md:h-11 max-md:w-full max-md:text-base" placeholder="Ad, plaka veya bölge" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="flex items-center gap-1.5 text-sm max-md:min-h-11"><input type="checkbox" checked={onlyFlags} onChange={(e) => setOnlyFlags(e.target.checked)} className="accent-[#ff6000] max-md:size-5" />Yalnızca uyarılılar</label>
        <ClearFilters active={active} onClear={clear} />
        <span className="ml-auto" />
        <button className="btn-outline h-9 max-md:h-11" onClick={() => void exportXlsx(filtered.filter((r) => r.startKm != null || r.endKm != null || r.izin), (r) => people.meta(r.who), `${PERIODS.find((p) => p.v === period)!.label.toLocaleUpperCase('tr-TR').replace(/\s+/g, '-')}-${today}`, KM_APP)}>
          <Download size={15} />Excel'e aktar
        </button>
        {DEMO && <button className="btn-ghost h-9 text-mute max-md:h-11" onClick={() => { if (confirm('Prototipte girilen KM kayıtları silinsin mi? Excel geçmişi kalır.')) reset(); }}><RotateCcw size={15} />Sıfırla</button>}
      </div>

      <DataTable rows={filtered} cols={cols} rowKey={(r) => r.key} initialSort={{ key: 'tarih', dir: -1 }} pageSize={60} empty="Bu filtreyle kayıt yok" card={card} />

      <p className="text-xs text-mute">Kurallar: başlangıç KM, aynı aracın önceki bitiş KM'sinden küçük olamaz; arada 30 km'den fazla fark varsa kurye açıklama yazar. Bitiş KM başlangıçtan büyük olmalı; 400 km üstü kabul edilmez; 5 km altı ya da kişinin ortalamasının iki katından fazlası açıklama ister. KM iki kez yazılır, fotoğraf zorunludur. 1-15 Aralık kayıtları gösterim için üretilmiş örnek veridir.</p>

      <PhotoModal sel={photo} name={photo ? people.byWho.get(photo.row.who)?.fullName ?? photo.row.who : ''} onClose={() => setPhoto(null)} />
    </div>
  );
}

/** Telefonda: KM takibini ana ekrana ekleme düğmesi ve adımları */
function InstallCard() {
  const prompt = useInstallPrompt();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-3 md:hidden">
      <img src={`${import.meta.env.BASE_URL}km-icon-192.png`} alt="" className="size-11 shrink-0" />
      <div className="min-w-0 flex-1 text-sm"><b className="block font-semibold">Uygulama gibi kullan</b><span className="text-xs text-mute">Yalnızca KM takibi, tam ekran açılır.</span></div>
      <button className="btn-primary h-11" onClick={() => (prompt ? prompt() : setOpen(true))}><SquarePlus size={16} />Ekle</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Ana ekrana ekle">
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          {IS_IOS ? <>
            <li>Tarayıcının <b>Paylaş</b> düğmesine dokun (kare içinde yukarı ok).</li>
            <li>Listeyi kaydırıp <b>Ana Ekrana Ekle</b> satırını seç.</li>
            <li><b>Web uygulaması olarak aç</b> seçeneği görünüyorsa açık bırak, <b>Ekle</b>ye dokun.</li>
          </> : <>
            <li>Bu sayfayı <b>Chrome</b> ile aç ve sağ üstteki <b>üç nokta</b> menüsüne dokun.</li>
            <li><b>Ana ekrana ekle</b> ya da <b>Uygulamayı yükle</b> satırını seç.</li>
            <li><b>Yükle</b> düğmesiyle onayla.</li>
          </>}
        </ol>
      </Modal>
    </div>
  );
}

function Flags({ r, today }: { r: Row; today: string }) {
  if (r.izin) return <span className="chip bg-plum-50 text-plum">İzinli</span>;
  if (r.startKm == null && r.endKm == null) return <span className="chip bg-canvas text-mute">{r.date === today ? 'KM bekleniyor' : 'Kayıt yok'}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {r.flags.length === 0 && <span className="chip bg-green-100 text-green-800">Tamam</span>}
      {r.flags.map((f) => (
        <span key={f} title={f === 'not' ? [r.startNote, r.endNote].filter(Boolean).join(' · ') : undefined}
          className={clsx('chip', f === 'acik-slot' ? 'bg-sky-100 text-sky-800' : f === 'not' ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800')}>{FLAG_LABEL[f]}</span>
      ))}
    </span>
  );
}

function PhotoModal({ sel, name, onClose }: { sel: { row: Row; phase: 'start' | 'end' } | null; name: string; onClose: () => void }) {
  const [src, setSrc] = useState<string | undefined>();
  useEffect(() => {
    setSrc(undefined);
    const k = sel ? (sel.phase === 'start' ? sel.row.startPhoto : sel.row.endPhoto) : undefined;
    if (k) void loadPhoto(k).then(setSrc);
  }, [sel]);
  const r = sel?.row;
  const km = r ? (sel!.phase === 'start' ? r.startKm : r.endKm) : null;
  const note = r ? (sel!.phase === 'start' ? r.startNote : r.endNote) : undefined;
  return (
    <Modal open={!!sel} onClose={onClose} title={`${name} · ${sel?.phase === 'start' ? 'Başlangıç' : 'Bitiş'}`} wide>
      {r && <>
        {src ? <img src={src} alt="Kilometre fotoğrafı" className="max-h-[60vh] w-full rounded-xl object-contain" /> : <Loading label="Fotoğraf yükleniyor…" />}
        <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          <span>Girilen KM: <b className="font-display text-lg">{fmtKm(km)}</b></span>
          <span className="text-mute">{fmtDate(r.date)} {fmtTime(sel!.phase === 'start' ? r.startAt : r.endAt)}</span>
          {note && <span className="w-full rounded-lg bg-amber-50 px-2 py-1 text-amber-900">Açıklama: {note}</span>}
        </div>
        <p className="mt-2 text-xs text-mute">Fotoğraftaki rakamlarla girilen KM'yi karşılaştırıp tablodan onaylayın ya da itiraz edin.</p>
      </>}
    </Modal>
  );
}
