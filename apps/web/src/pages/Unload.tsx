import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { CalendarDays, ChevronLeft, ChevronRight, Download, Info } from 'lucide-react';
import { SHIFTS, SHIFT_LABEL, type Shift } from '@tms/shared';
import { useBoard } from '../api/hooks';
import { Avatar, Loading, ShiftIcon } from '../components/ui';
import { DAYS, EXEMPT, FIRST_WEEK, addDays, mondayOf, offDay, todayIstanbul, weekPlan, type Member } from '../lib/unload';

const dateLabel = (iso: string) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(iso));
const weekLabel = (monday: string) => `${dateLabel(monday)} - ${dateLabel(addDays(monday, 6))}`;

interface Person { name: string; color: string; region: string }

export function UnloadPage() {
  const board = useBoard();
  const today = todayIstanbul();
  const thisWeek = mondayOf(today);
  const [week, setWeek] = useState(thisWeek);
  const isToday = (i: number) => addDays(week, i) === today;

  const data = useMemo(() => {
    const b = board.data;
    if (!b) return null;
    const regions = new Map(b.regions.map((r) => [r.id, r.name.replace(/ Bölgesi$/, '')]));
    const out = {} as Record<Shift, { people: Map<string, Person>; team: Member[] }>;
    for (const s of SHIFTS) {
      const people = new Map<string, Person>();
      const team: Member[] = [];
      for (const a of b.assignments) {
        if (a.shift !== s) continue;
        const c = b.carriers.find((x) => x.id === a.carrierId);
        if (!c || !c.active) continue;
        const seen = people.get(c.fullName);
        if (seen) { seen.region += `, ${regions.get(a.regionId) ?? ''}`; continue; }
        team.push(c);
        people.set(c.fullName, { name: c.fullName, color: c.color, region: regions.get(a.regionId) ?? '' });
      }
      out[s] = { people, team };
    }
    return out;
  }, [board.data]);

  if (!data) return <Loading />;

  const list = { sabah: weekPlan(data.sabah.team, 'sabah', week), aksam: weekPlan(data.aksam.team, 'aksam', week) };

  const exportXlsx = async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    // izin düzeni dört haftada bir başa döner: görünen haftadan başlayarak dört sayfa
    for (let w = 0; w < 4; w++) {
      const monday = addDays(week, w * 7);
      const plan = SHIFTS.map((s) => ({ s, off: offDay(s, monday), days: weekPlan(data[s].team, s, monday) }));
      const most = Math.max(4, ...plan.flatMap((p) => p.days.map((l) => l.length)));
      const rows = DAYS.map((d, i) => {
        const row: Record<string, string> = { 'Tarih': dateLabel(addDays(monday, i)), 'Gün': d };
        for (const p of plan) for (let k = 0; k < most; k++) row[`${SHIFT_LABEL[p.s]} ${k + 1}`] = p.off === i ? (k === 0 ? 'İzinli' : '') : p.days[i]?.[k] ?? '';
        return row;
      });
      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [{ wch: 12 }, { wch: 12 }, ...Array.from({ length: most * 2 }, () => ({ wch: 22 }))];
      XLSX.utils.book_append_sheet(wb, ws, weekLabel(monday));
    }
    XLSX.writeFile(wb, 'arac-indirme-listesi.xlsx');
  };

  const Names = ({ s, i }: { s: Shift; i: number }) => (
    <ul className="flex flex-wrap gap-1.5">
      {offDay(s, week) === i && <li className="chip bg-canvas py-1 text-[13px] text-mute">İzinli</li>}
      {(list[s][i] ?? []).map((n) => {
        const p = data[s].people.get(n);
        return (
          <li key={n} className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-white py-1 pl-1 pr-2.5" title={p?.region}>
            <Avatar name={n} color={p?.color ?? '#0b5c63'} size={24} />
            <span className="truncate text-[13px] font-medium">{n}</span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="mx-auto grid max-w-[1600px] gap-4 p-5 max-md:gap-3 max-md:p-3">
      <section className="card flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 max-md:px-4">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand"><CalendarDays size={20} /></span>
        <div className="mr-auto min-w-0 leading-tight">
          <b className="font-display text-lg">Haftalık araç indirme listesi</b>
          <p className="text-[13px] text-mute">İzin günü iki haftada bir pazar ile pazartesi arasında değişir, liste buna göre kurulur.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button className="btn-ghost px-2" aria-label="Önceki hafta" disabled={week <= FIRST_WEEK} onClick={() => setWeek(addDays(week, -7))}><ChevronLeft size={18} /></button>
          <div className="min-w-44 text-center leading-tight">
            <b className="text-sm">{weekLabel(week)}</b>
            <div className="text-xs text-mute">{week === thisWeek ? 'Bu hafta' : week === addDays(thisWeek, 7) ? 'Gelecek hafta' : <button className="underline" onClick={() => setWeek(thisWeek)}>Bu haftaya dön</button>}</div>
          </div>
          <button className="btn-ghost px-2" aria-label="Sonraki hafta" onClick={() => setWeek(addDays(week, 7))}><ChevronRight size={18} /></button>
        </div>
        <button className="btn-primary" onClick={() => void exportXlsx()}><Download size={16} />Excel'e aktar</button>
      </section>

      {/* masaüstü: tablo */}
      <section className="card overflow-hidden max-md:hidden">
        <table className="w-full text-left">
          <thead className="border-b border-line bg-canvas text-[13px] text-mute">
            <tr>
              <th className="w-36 px-4 py-2.5 font-medium">Gün</th>
              {SHIFTS.map((s) => (
                <th key={s} className="px-4 py-2.5 font-medium"><span className="inline-flex items-center gap-1.5"><ShiftIcon shift={s} />{SHIFT_LABEL[s]} ekibi</span></th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {DAYS.map((d, i) => (
              <tr key={d} className={clsx(isToday(i) && 'bg-brand-50')}>
                <td className="px-4 py-3 align-top">
                  <div className="font-semibold">{d}</div>
                  <div className="text-[13px] text-mute">{dateLabel(addDays(week, i))}</div>
                  {isToday(i) && <span className="chip mt-1 bg-sari text-ink">Bugün</span>}
                </td>
                {SHIFTS.map((s) => <td key={s} className="px-4 py-3 align-top"><Names s={s} i={i} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* telefon: gün kartları */}
      <div className="grid gap-2.5 md:hidden">
        {DAYS.map((d, i) => (
          <section key={d} className={clsx('card p-3.5', isToday(i) && 'border-brand bg-brand-50')}>
            <div className="mb-2 flex items-center gap-2">
              <b className="font-display text-base">{d}</b>
              <span className="text-[13px] text-mute">{dateLabel(addDays(week, i))}</span>
              {isToday(i) && <span className="chip bg-sari text-ink">Bugün</span>}
            </div>
            <div className="grid gap-2.5">
              {SHIFTS.map((s) => (
                <div key={s}>
                  <div className="mb-1 flex items-center gap-1.5 text-[12.5px] text-mute"><ShiftIcon shift={s} className="size-3.5" />{SHIFT_LABEL[s]}</div>
                  <Names s={s} i={i} />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <section className="card grid gap-2 p-4 text-[13px] text-mute">
        <div className="flex items-center gap-1.5 font-semibold text-ink"><Info size={16} className="text-brand" />Liste nasıl hazırlandı?</div>
        <p>Ekipte {data.sabah.people.size} sabah, {data.aksam.people.size} akşam taşımacısı var. Ekibe biri eklenince, çıkınca ya da bölgesi değişince diğerlerinin günü değişmez.</p>
        <p>Bu listede {SHIFTS.map((s) => `${SHIFT_LABEL[s].toLocaleLowerCase('tr')} ekibi ${DAYS[offDay(s, week)]}`).join(', ')} günü izinli.</p>
        <p>Salı, çarşamba, cuma ve cumartesi isimleri her hafta aynıdır. Pazar ve pazartesi grubu izin gününe göre yer değiştirir. Ekip pazarı ve ertesi pazartesiyi art arda çalışınca aynı kişiler üst üste indirmesin diye o hafta pazartesi ile perşembe isimleri yer değiştirir.</p>
        {SHIFTS.map((s) => EXEMPT[s].length > 0 && (
          <p key={s + 'ex'}>{SHIFT_LABEL[s]} ekibinde araç indirmeden muaf: <b className="text-ink">{EXEMPT[s].join(', ')}</b>.</p>
        ))}
        <p>Biri çıkınca yeri boş kalır, yeni eklenen kişi kendi gününe yazılır ve o günde kalır.</p>
      </section>
    </div>
  );
}
