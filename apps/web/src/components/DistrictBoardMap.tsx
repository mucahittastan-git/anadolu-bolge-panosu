import { useEffect, useMemo, useRef, useState } from 'react';
import type { Neighborhood } from '@tms/shared';
import { useGeo } from '../api/hooks';
import { boxOf, fitTo, pathOf } from '../lib/ilceHaritasi';
import { isUzak } from '../lib/uzakBolgeler';

/** Petrol zeminde birbirinden ve boş mahalleden ayrılan taşımacı renkleri; hepsinde siyah yazı okunur */
export const EKIP_RENK = ['#ffc629', '#ff9466', '#9cc2ff', '#dcb8ff', '#8fdc9a', '#ffb3c7'];
const BOS = '#dfebe9', UZAK = '#3b757b';

/** İlçenin mahalle haritası: mahalleye dokununca onPick çalışır */
export function DistrictBoardMap({ districtId, neighborhoods, colorOf, ownerName, onPick, hint }: {
  districtId: number; neighborhoods: Neighborhood[]; colorOf: (id: number) => string | null; ownerName: (id: number) => string | null; onPick: (n: Neighborhood) => void; hint: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const geo = useGeo('neighborhoods'), land = useGeo('districts'), context = useGeo('layers/context');

  const view = useMemo(() => {
    if (!geo.data || !size.w) return null;
    const byId = new Map(geo.data.features.map((f) => [Number(f.properties!.id), f.geometry]));
    const items = neighborhoods.filter((n) => n.districtId === districtId && byId.has(n.id));
    const near = items.filter((n) => !isUzak(n));
    if (!items.length) return null;
    const to = fitTo(boxOf((near.length ? near : items).map((n) => byId.get(n.id)!)), size.w, size.h, 18, 40);
    return {
      back: [...(land.data?.features ?? []), ...(context.data?.features ?? [])].map((f) => pathOf(f.geometry, to)).join(''),
      items: items.map((n) => {
        const g = byId.get(n.id)!, b = boxOf([g]), [x0, y1] = to([b[0], b[1]]), [x1, y0] = to([b[2], b[3]]), [x, y] = to([n.lon, n.lat]);
        const fs = Math.max(11.5, Math.min(size.w < 600 ? 13 : 16, ((x1 - x0) / n.name.length) * 1.8));
        // Sığmayan ad yazılmaz; ad sağdaki listede ve ipucunda durur
        return { n, uzak: isUzak(n), d: pathOf(g, to), x, y: y + fs / 3, fs, label: n.name.length * fs * 0.42 < x1 - x0 && fs * 1.2 < y1 - y0 };
      }),
    };
  }, [geo.data, land.data, context.data, neighborhoods, districtId, size]);

  return (
    <section aria-label="Mahalle haritası" className="relative min-h-0 min-w-0 overflow-hidden bg-brand max-lg:h-[min(56vh,440px)] max-lg:shrink-0">
      <div ref={ref} className="absolute inset-0">
        {view && (
          <svg width={size.w} height={size.h} className="block">
            <path d={view.back} fill="#0a5158" />
            {view.items.map(({ n, uzak, d }) => {
              const color = colorOf(n.id), label = `${n.name}, ${n.streetCount - n.avenueCount} sokak, ${ownerName(n.id) ?? (uzak ? 'uzak bölge, dağıtım yapılmıyor' : 'taşımacısı yok')}`;
              return (
                <path key={n.id} d={d} fill={color ?? (uzak ? UZAK : BOS)} stroke="#0b5c63" strokeWidth={1.5} role="button" tabIndex={0} aria-label={label}
                  className="cursor-pointer outline-none transition-[fill] hover:brightness-90 focus-visible:stroke-white focus-visible:[stroke-width:4]"
                  onClick={() => onPick(n)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(n); } }}>
                  <title>{label}</title>
                </path>
              );
            })}
            <g className="pointer-events-none font-display font-semibold" textAnchor="middle" strokeWidth={3} strokeLinejoin="round" style={{ paintOrder: 'stroke' }} aria-hidden>
              {view.items.filter((x) => x.label && !(x.uzak && !colorOf(x.n.id))).map((x) => <text key={x.n.id} x={x.x} y={x.y} fontSize={x.fs} fill="#11201f" stroke={colorOf(x.n.id) ?? BOS}>{x.n.name}</text>)}
            </g>
          </svg>
        )}
      </div>
      <p className="pointer-events-none absolute inset-x-5 top-1.5 text-[15px] font-medium text-white max-md:inset-x-3 max-md:text-sm">{hint}</p>
    </section>
  );
}
