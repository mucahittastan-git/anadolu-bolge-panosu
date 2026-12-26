import { useState } from 'react';
import clsx from 'clsx';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, izinAyi, izinli, SHIFT_LABEL, sonrakiIzin, weekday, type IzinSatiri, type Shift } from '@tms/shared';
import { Modal } from './ui';

const bicim = (o: Intl.DateTimeFormatOptions) => (iso: string) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', ...o }).format(new Date(iso));
const gunAy = bicim({ day: 'numeric', month: 'long' });
const gunAdi = bicim({ weekday: 'long' });
const ayAdi = bicim({ month: 'long', year: 'numeric' });
const tarih = (iso: string) => `${gunAy(iso)} ${gunAdi(iso)}`;
const ikisi = (g: string[]) => g.map(tarih).join(' ve ');

/** Bu ay ve sonraki iki ay görünür */
const AY_SAYISI = 3;
const ayEkle = (ay: string, n: number) => new Date(Date.UTC(Number(ay.slice(0, 4)), Number(ay.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);

function ozet(shift: Shift, today: string): [string, string] {
  const yarin = addDays(today, 1);
  if (izinli(shift, today)) {
    if (izinli(shift, yarin)) return ['Bugün ve yarın izinlisin', `${ikisi([today, yarin])}`];
    return ['Bugün izinlisin', `Sonraki iznin ${tarih(sonrakiIzin(shift, yarin))}`];
  }
  const ilk = sonrakiIzin(shift, yarin), ikinci = addDays(ilk, 1);
  const kalan = Math.round((Date.parse(ilk) - Date.parse(today)) / 864e5);
  const ne = kalan === 1 ? 'yarın' : `${kalan} gün sonra`;
  return izinli(shift, ikinci) ? [`Sonraki iznin ${ne}, iki gün art arda`, ikisi([ilk, ikinci])] : [`Sonraki iznin ${ne}`, tarih(ilk)];
}

/** Taşımacının kendi ekibinin izin günleri: sıradaki izin ve dokununca açılan aylık takvim */
export function IzinTakvimi({ shift, today }: { shift: Shift; today: string }) {
  const [open, setOpen] = useState(false);
  const [baslik, alt] = ozet(shift, today);
  const bugunIzin = izinli(shift, today);
  return (<>
    <button onClick={() => setOpen(true)} className={clsx('mb-5 flex min-h-14 w-full items-center gap-3 rounded-xl border p-3 text-left', bugunIzin ? 'border-sari-600 bg-sari' : 'border-line bg-white')}>
      <CalendarDays size={22} className={clsx('shrink-0', !bugunIzin && 'text-brand')} />
      <span className="min-w-0 flex-1 leading-snug"><b className="block font-semibold">{baslik}</b><span className={clsx('block text-sm', !bugunIzin && 'text-mute')}>{alt}</span></span>
      <span className={clsx('shrink-0 text-sm font-semibold', !bugunIzin && 'text-brand')}>Takvim</span>
    </button>
    <Modal open={open} onClose={() => setOpen(false)} title={`${SHIFT_LABEL[shift]} ekibi izin takvimi`}><Aylik shift={shift} today={today} /></Modal>
  </>);
}

function Aylik({ shift, today }: { shift: Shift; today: string }) {
  const [n, setN] = useState(0);
  const ay = ayEkle(today.slice(0, 7), n), ilk = `${ay}-01`;
  const gunSayisi = Number(addDays(`${ayEkle(ay, 1)}-01`, -1).slice(8));
  const ok = 'grid size-11 place-items-center rounded-lg text-brand active:bg-brand-50 disabled:opacity-30';
  return (
    <div>
      <div className="flex items-center">
        <button className={ok} aria-label="Önceki ay" disabled={n === 0} onClick={() => setN(n - 1)}><ChevronLeft size={22} /></button>
        <h3 aria-live="polite" className="flex-1 text-center text-xl font-semibold">{ayAdi(ilk)}</h3>
        <button className={ok} aria-label="Sonraki ay" disabled={n === AY_SAYISI - 1} onClick={() => setN(n + 1)}><ChevronRight size={22} /></button>
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1 text-center" aria-hidden>
        {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((g) => <span key={g} className="pb-1 text-xs text-mute">{g}</span>)}
        {Array.from({ length: gunSayisi }, (_, i) => {
          const d = addDays(ilk, i), izin = izinli(shift, d);
          return (
            <span key={d} style={i ? undefined : { gridColumnStart: weekday(ilk) + 1 }}
              className={clsx('flex h-11 flex-col items-center justify-center rounded-lg leading-none tabular-nums', izin ? 'bg-sari font-semibold' : 'bg-canvas', d === today && 'ring-2 ring-brand')}>
              {i + 1}{izin && <span className="mt-0.5 text-[11px]">İzin</span>}
            </span>
          );
        })}
      </div>
      <p className="mt-2 text-sm text-mute" aria-hidden>Sarı günler izinli{n === 0 && ', çerçeveli gün bugün'}. Diğer günler çalışıyorsun.</p>

      <ul className="mt-4 divide-y divide-line border-y border-line">
        {izinAyi(shift, ay).map((s) => <Satir key={s.gunler[0]} s={s} gecti={s.gunler.at(-1)! < today} />)}
      </ul>

      <h3 className="mt-4 text-lg font-semibold">İzinler nasıl değişiyor?</h3>
      <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-mute">
        <li>Her hafta bir gün izinlisin: iki hafta pazar, sonraki iki hafta pazartesi.</li>
        <li>Pazardan pazartesiye geçerken pazar ve pazartesi art arda izinlisin.</li>
        <li>Pazartesiden pazara geçerken o pazar ve pazartesi çalışırsın, iznin bir sonraki pazar olur.</li>
      </ul>
    </div>
  );
}

function Satir({ s, gecti }: { s: IzinSatiri; gecti: boolean }) {
  const calisma = s.tur === 'calisma';
  return (
    <li className={clsx('flex items-start gap-3 py-2.5', gecti && 'opacity-60')}>
      <span className={clsx('mt-0.5 w-16 shrink-0 rounded-md py-0.5 text-center text-sm font-semibold', calisma ? 'bg-ink text-white' : 'bg-sari')}>{calisma ? 'Çalışma' : 'İzin'}</span>
      <span className="min-w-0 leading-snug">
        <b className="font-semibold">{ikisi(s.gunler)}</b>
        {s.tur === 'cift' && <span className="block text-sm text-mute">İki gün art arda izinlisin.</span>}
        {calisma && <span className="block text-sm text-mute">İki gün de çalışıyorsun. Sonraki iznin {tarih(addDays(s.gunler[0]!, 7))}.</span>}
      </span>
    </li>
  );
}
