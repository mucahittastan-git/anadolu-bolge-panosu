import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { CalendarClock, Check, Info, Play, RotateCcw, ShieldCheck, Trophy, Users, Volume2, VolumeX } from 'lucide-react';
import { SHIFT_LABEL, type Shift } from '@tms/shared';
import { useBoard } from '../api/hooks';
import { useUi } from '../store/ui';
import { Avatar, Loading, ShiftIcon } from '../components/ui';
import { VanScene, type Phase, type VanSceneHandle } from '../components/VanScene';
import { addDays, dayByIndex, dayOf, drawDays, fmtDay, todayIstanbul } from '../lib/draw';

interface Person { name: string; color: string; plate: string; region: string }

const seenKey = (shift: Shift, date: string) => `tms-cekilis-izlendi:${shift}:${date}`;

export default function DrawPage() {
  const board = useBoard();
  const shift = useUi((s) => s.shift);
  const [today, setToday] = useState(todayIstanbul);
  // sayfa açık kalırsa gün dönümünü yakala
  useEffect(() => { const id = setInterval(() => setToday(todayIstanbul()), 60_000); return () => clearInterval(id); }, []);
  const day = dayOf(today);

  const people = useMemo(() => {
    const b = board.data;
    if (!b) return null;
    const regions = new Map(b.regions.map((r) => [r.id, r.name.replace(/ Bölgesi$/, '')]));
    const map = new Map<string, Person>();
    for (const a of b.assignments) {
      if (a.shift !== shift) continue;
      const c = b.carriers.find((x) => x.id === a.carrierId);
      if (!c || !c.active || map.has(c.fullName)) continue;
      map.set(c.fullName, { name: c.fullName, color: c.color, plate: c.plate ?? '', region: regions.get(a.regionId) ?? '' });
    }
    return [...map.values()].sort((x, y) => x.name.localeCompare(y.name, 'tr'));
  }, [board.data, shift]);

  const history = useMemo(
    () => (people ? drawDays(people.map((p) => p.name), shift, Math.max(0, day.index)) : []),
    [people, shift, day.index],
  );
  const winners = day.index >= 0 ? history[day.index] ?? [] : [];
  const past = history.slice(0, Math.max(0, day.index)).map((w, i) => ({ day: dayByIndex(i), names: w })).reverse();
  /** Bu turda (herkes bir kez çıkana kadar) daha önce çıkanlar; bugünkü ikili hariç */
  const doneThisRound = useMemo(() => {
    const n = people?.length ?? 0;
    let set = new Set<string>();
    history.slice(0, Math.max(0, day.index)).forEach((w) => { for (const x of w) { if (set.size >= n) set = new Set(); set.add(x); } });
    if (set.size + winners.length > n) set = new Set([...set].filter((x) => !winners.includes(x)));
    return set.size >= n ? new Set<string>() : set;
  }, [history, day.index, people, winners]);
  const byName = new Map(people?.map((p) => [p.name, p]));

  const key = seenKey(shift, day.date);
  const [seen, setSeen] = useState(() => localStorage.getItem(key) === '1');
  const [phase, setPhase] = useState<Phase>('idle');
  const [muted, setMuted] = useState(() => localStorage.getItem('tms-cekilis-sessiz') === '1');
  const scene = useRef<VanSceneHandle>(null);

  useEffect(() => { setSeen(localStorage.getItem(key) === '1'); setPhase('idle'); }, [key]);
  useEffect(() => { if (phase === 'done' || phase === 'reveal') { localStorage.setItem(key, '1'); } }, [phase, key]);
  useEffect(() => { localStorage.setItem('tms-cekilis-sessiz', muted ? '1' : '0'); }, [muted]);

  if (!people) return <Loading />;
  const revealed = seen || phase === 'reveal' || phase === 'done';
  const running = phase === 'reversing' || phase === 'opening';
  const subtitle = `Araç indirme · ${fmtDay(day.date)}`;

  return (
    <div className="mx-auto grid max-w-6xl gap-4 p-5 max-md:gap-3 max-md:p-3">
      {/* hafta bilgisi */}
      <section className="card flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3.5 max-md:px-4">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand"><Trophy size={20} /></span>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 text-[13px] text-mute"><ShiftIcon shift={shift} />{SHIFT_LABEL[shift]} ekibi · günlük çekiliş</div>
            <b className="font-display text-lg">{fmtDay(day.date, true)}</b>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-1.5 text-[13px] text-mute max-md:ml-0">
          <CalendarClock size={15} />İsimler {fmtDay(addDays(day.date, 1))} 00:00'da yenilenir
        </div>
      </section>

      {/* sahne */}
      <section className="card relative overflow-hidden">
        <div className="relative aspect-[16/9] w-full bg-[#f3c9a0] max-lg:aspect-[4/3] max-sm:aspect-[4/5]">
          {winners.length > 0 && (
            <VanScene ref={scene} names={winners} subtitle={subtitle} muted={muted} startFinal={seen} onPhase={setPhase} />
          )}
          {winners.length === 0 && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-mute">Bu vardiyada panoya atanmış taşımacı yok.</div>
          )}

          {/* katman: başlat düğmesi */}
          {winners.length > 0 && !revealed && !running && (
            <div className="absolute inset-0 grid place-items-center bg-gradient-to-t from-plum-900/55 via-plum-900/15 to-transparent p-4">
              <div className="grid justify-items-center gap-3 text-center text-white">
                <p className="max-w-sm text-[15px] font-medium drop-shadow max-sm:text-sm">Bugünün araç indirme ekibini görmek için çekilişi başlat. Araç rampaya yanaşınca kapılar açılacak.</p>
                <button className="btn-primary h-12 rounded-xl px-6 text-base shadow-lg" onClick={() => scene.current?.play()}>
                  <Play size={18} fill="currentColor" />Çekilişi başlat
                </button>
              </div>
            </div>
          )}
          {running && (
            <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
              <span className="chip bg-white/90 px-3 py-1 text-[13px] text-plum shadow">{phase === 'reversing' ? 'Araç rampaya yanaşıyor…' : 'Kapılar açılıyor…'}</span>
            </div>
          )}

          {/* sahne kontrolleri */}
          <div className="absolute right-3 top-3 flex gap-2">
            <button className="grid size-10 place-items-center rounded-full bg-white/90 text-plum shadow hover:bg-white" onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Sesi aç' : 'Sesi kapat'} title={muted ? 'Sesi aç' : 'Sesi kapat'}>
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            {revealed && !running && (
              <button className="flex h-10 items-center gap-1.5 rounded-full bg-white/90 px-3.5 text-sm font-medium text-plum shadow hover:bg-white" onClick={() => scene.current?.play()}>
                <RotateCcw size={16} />Tekrar izle
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] max-md:gap-3">
        {/* sonuç */}
        <section className="card p-5 max-md:p-4">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><Trophy size={18} className="text-brand" />Bugün araç indirecekler</h2>
          {revealed ? (
            <ol className="grid gap-2.5 sm:grid-cols-2">
              {winners.map((n, i) => {
                const p = byName.get(n);
                return (
                  <li key={n} className="flex items-center gap-3 rounded-xl border border-brand/25 bg-brand-50 p-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-plum font-display text-sm font-bold text-white">{i + 1}</span>
                    <Avatar name={n} color={p?.color ?? '#ff6000'} size={38} />
                    <div className="min-w-0 leading-tight">
                      <div className="truncate font-semibold">{n}</div>
                      <div className="truncate text-[12.5px] text-mute">{[p?.region, p?.plate].filter(Boolean).join(' · ')}</div>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {[0, 1].map((i) => (
                <div key={i} className="flex h-[66px] items-center gap-3 rounded-xl border border-dashed border-line bg-canvas p-3 text-mute">
                  <span className="grid size-8 place-items-center rounded-full bg-white font-display text-sm font-bold">{i + 1}</span>?
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-[13px] text-mute">Bugün araç indirmeyi bu iki kişi yapar. Gece 00:00'da yeni gün başlar ve yeni iki isim çıkar.</p>

          <h3 className="mb-2 mt-5 text-[15px] font-semibold">Önceki günler</h3>
          {past.length ? (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {past.slice(0, 10).map(({ day: d, names }) => (
                <li key={d.date} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                  <span className="w-44 shrink-0 text-mute max-sm:w-full">{fmtDay(d.date)}</span>
                  <span className="font-medium">{names.join(', ')}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-mute">Çekiliş bugün başladı. Önceki günlerin kazananları burada listelenecek.</p>
          )}
        </section>

        {/* katılımcılar ve kurallar */}
        <section className="card p-5 max-md:p-4">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold"><Users size={18} className="text-plum" />{SHIFT_LABEL[shift]} ekibi <span className="text-sm font-normal text-mute">({people.length} kişi)</span></h2>
          <p className="mb-3 text-[13px] text-mute">Çekilişe Dağıtım panosunda {SHIFT_LABEL[shift].toLocaleLowerCase('tr-TR')} vardiyasına atanmış herkes katılır. Diğer ekibin çekilişi için üstten vardiyayı değiştir.</p>
          <ul className="flex flex-wrap gap-1.5">
            {people.map((p) => (
              <li key={p.name} className={clsx('chip border py-1 text-[12.5px]',
                revealed && winners.includes(p.name) ? 'border-brand bg-brand text-white'
                  : doneThisRound.has(p.name) ? 'border-line bg-canvas text-mute line-through decoration-mute/60' : 'border-line bg-white text-ink')}>
                {doneThisRound.has(p.name) && <Check size={12} className="no-underline" />}{p.name}
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-[12.5px] text-mute">
            Bu tur: {doneThisRound.size + (revealed ? winners.length : 0)} / {people.length} kişi çıktı. Üstü çizili olanlar herkes çıkana kadar tekrar çıkmaz.
          </p>
          <div className="mt-4 grid gap-2 rounded-xl bg-plum-50 p-3.5 text-[13px] text-plum-900">
            <div className="flex items-center gap-1.5 font-semibold"><ShieldCheck size={16} />Neden adil?</div>
            <p>Sonuç güne ve ekip listesine göre sabittir. Kim açarsa açsın, hangi cihazdan bakarsa baksın aynı iki ismi görür. Sayfayı yenilemek ya da tekrar izlemek sonucu değiştirmez.</p>
            <p>Her gün farklı iki kişi çıkar. Ekipteki herkes bir kez çıkmadan, daha önce çıkan kimse tekrar çıkmaz. Dün çıkanlar bugün asla çıkmaz.</p>
            <p className="flex gap-1.5 text-plum-700"><Info size={15} className="mt-0.5 shrink-0" />Ekibe kişi eklenir ya da çıkarılırsa sıra yeniden karılır.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
