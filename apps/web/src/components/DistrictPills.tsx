import clsx from 'clsx';
import type { District } from '@tms/shared';

export function DistrictPills({ districts, value, onChange, counts }: {
  districts: District[]; value: number | null; onChange: (id: number | null) => void; counts?: Map<number, number>;
}) {
  const pill = (active: boolean) => clsx('chip h-8 shrink-0 cursor-pointer border px-3 text-[13px] transition-colors',
    active ? 'border-plum bg-plum text-white' : 'border-line bg-white text-ink hover:border-plum/40');
  return (
    <div className="flex flex-wrap gap-1.5 max-md:-mx-3 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-3 max-md:pb-1" role="group" aria-label="İlçe filtresi">
      <button className={pill(value == null)} aria-pressed={value == null} onClick={() => onChange(null)}>Tümü</button>
      {districts.map((d) => (
        <button key={d.id} className={pill(value === d.id)} aria-pressed={value === d.id} onClick={() => onChange(d.id)}>
          <span className="size-2 rounded-full" style={{ background: d.color }} />
          {d.name}
          {counts && <span className={clsx('text-[11px]', value === d.id ? 'text-white/80' : 'text-mute')}>{counts.get(d.id) ?? 0}</span>}
        </button>
      ))}
    </div>
  );
}
