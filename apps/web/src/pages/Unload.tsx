import { useMemo } from 'react';
import clsx from 'clsx';
import { CalendarDays, Download, Info } from 'lucide-react';
import { SHIFTS, SHIFT_LABEL, type Shift } from '@tms/shared';
import { useBoard } from '../api/hooks';
import { Avatar, Loading, ShiftIcon } from '../components/ui';
import { DAYS, EXEMPT, OFF_DAYS, PINS, currentPlan, daysPerPerson, todayIndexIstanbul } from '../lib/unload';

interface Person { name: string; color: string; region: string }

export function UnloadPage() {
  const board = useBoard();
  const today = todayIndexIstanbul();

  const data = useMemo(() => {
    const b = board.data;
    if (!b) return null;
    const regions = new Map(b.regions.map((r) => [r.id, r.name.replace(/ Bölgesi$/, '')]));
    const out = {} as Record<Shift, { people: Map<string, Person>; list: string[][]; twice: string[]; none: string[] }>;
    for (const s of SHIFTS) {
      const people = new Map<string, Person>();
      for (const a of b.assignments) {
        if (a.shift !== s) continue;
        const c = b.carriers.find((x) => x.id === a.carrierId);
        if (!c || !c.active) continue;
        const seen = people.get(c.fullName);
        if (seen) { seen.region += `, ${regions.get(a.regionId) ?? ''}`; continue; }
        people.set(c.fullName, { name: c.fullName, color: c.color, region: regions.get(a.regionId) ?? '' });
      }
      const list = currentPlan([...people.keys()], s);
      const per = daysPerPerson(list);
      const twice = [...per].filter(([, n]) => n > 1).map(([n]) => n);
      const none = [...people.keys()].filter((n) => !per.has(n) && !EXEMPT[s].includes(n));
      out[s] = { people, list, twice, none };
    }
    return out;
  }, [board.data]);

  if (!data) return <Loading />;

  const exportXlsx = async () => {
    const XLSX = await import('xlsx');
    const cell = (s: Shift, i: number, k: number) => (OFF_DAYS[s].includes(i) ? (k === 0 ? 'İzinli' : '') : data[s].list[i]?.[k] ?? '');
    const rows = DAYS.map((d, i) => {
      const row: Record<string, string> = { 'Gün': d };
      for (const s of SHIFTS) for (let k = 0; k < 4; k++) row[`${SHIFT_LABEL[s]} ${k + 1}`] = cell(s, i, k);
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 12 }, ...Array.from({ length: 8 }, () => ({ wch: 22 }))];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Araç indirme');
    XLSX.writeFile(wb, 'arac-indirme-listesi.xlsx');
  };

  const Names = ({ s, i }: { s: Shift; i: number }) => (
    <ul className="flex flex-wrap gap-1.5">
      {OFF_DAYS[s].includes(i) && <li className="chip bg-canvas py-1 text-[13px] text-mute">İzinli</li>}
      {(data[s].list[i] ?? []).map((n) => {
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
          <p className="text-[13px] text-mute">Her gün sabah ve akşam ekibinden 3'er kişi (kalabalık ekipte bazı günler 4). Liste her hafta aynıdır, aynı günlerde aynı isimler çıkar.</p>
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
              <tr key={d} className={clsx(i === today && 'bg-brand-50')}>
                <td className="px-4 py-3 align-top">
                  <div className="font-semibold">{d}</div>
                  {i === today && <span className="chip mt-1 bg-sari text-ink">Bugün</span>}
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
          <section key={d} className={clsx('card p-3.5', i === today && 'border-brand bg-brand-50')}>
            <div className="mb-2 flex items-center gap-2">
              <b className="font-display text-base">{d}</b>
              {i === today && <span className="chip bg-sari text-ink">Bugün</span>}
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
        <p>İsimler Dağıtım panosundaki sabah ve akşam vardiyalarından alındı ({data.sabah.people.size} sabah, {data.aksam.people.size} akşam) ve bir kez rastgele karıldı. İsimler sırayla dağıtıldığı için kimse aynı gün iki kez yazılmaz ve görevler olabildiğince eşit dağılır.</p>
        {SHIFTS.map((s) => data[s].twice.length > 0 && (
          <p key={s}>{SHIFT_LABEL[s]} ekibinde haftada iki gün indirenler: <b className="text-ink">{data[s].twice.join(', ')}</b>.</p>
        ))}
        {SHIFTS.map((s) => data[s].none.length > 0 && (
          <p key={s + 'n'}>{SHIFT_LABEL[s]} ekibinde kişi sayısı 21'den fazla olduğu için listeye girmeyenler: <b className="text-ink">{data[s].none.join(', ')}</b>.</p>
        ))}
        {SHIFTS.flatMap((s) => Object.entries(PINS[s]).map(([d, ns]) => (
          <p key={s + d}>{SHIFT_LABEL[s]} ekibinde {DAYS[+d]} günü sabit: <b className="text-ink">{ns.join(', ')}</b>.</p>
        )))}
        {SHIFTS.map((s) => {
          const four = data[s].list.map((l, i) => (l.length > 3 ? DAYS[i] : null)).filter(Boolean);
          return four.length > 0 && <p key={s + '4'}>{SHIFT_LABEL[s]} ekibinde {four.join(', ')} günü 4 kişi indirir, böylece kimse dışarıda kalmaz.</p>;
        })}
        {SHIFTS.map((s) => OFF_DAYS[s].length > 0 && (
          <p key={s + 'off'}>{SHIFT_LABEL[s]} ekibi {OFF_DAYS[s].map((d) => DAYS[d]).join(', ')} günü izinli; o günün isimleri diğer günlere dağıtıldı.</p>
        ))}
        {SHIFTS.map((s) => EXEMPT[s].length > 0 && (
          <p key={s + 'ex'}>{SHIFT_LABEL[s]} ekibinde araç indirmeden muaf: <b className="text-ink">{EXEMPT[s].join(', ')}</b>.</p>
        ))}
        <p>Ekip değişirse liste yeniden karılmaz: yeni gelen, ayrılanın gününü alır, diğerlerinin günü aynı kalır.</p>
      </section>
    </div>
  );
}
