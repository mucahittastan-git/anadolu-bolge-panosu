import { useEffect } from 'react';
import { NavLink, Outlet, useMatches } from 'react-router';
import clsx from 'clsx';
import {
  Activity, Download, GitCompareArrows, Kanban, LayoutDashboard, Map, MapPin, Milestone, Route, Truck, Undo2, Building2,
} from 'lucide-react';
import { toast } from 'sonner';
import { SHIFTS, SHIFT_LABEL } from '@tms/shared';
import { useUi } from '../store/ui';
import { useBoard, useLiveUpdates, useNeighborhoods, useDistricts, useUndo } from '../api/hooks';
import { apiUrl } from '../lib/api';
import { ShiftIcon } from './ui';

export interface RouteHandle { title: string; shift?: boolean }

const NAV = [
  { section: 'Operasyon', items: [
    { to: '/', label: 'Genel bakış', icon: LayoutDashboard, end: true },
    { to: '/pano', label: 'Dağıtım panosu', icon: Kanban },
    { to: '/tasimacilar', label: 'Taşımacılar', icon: Truck, count: 'carriers' },
    { to: '/harita', label: 'Harita', icon: Map },
    { to: '/etkinlik', label: 'Etkinlik', icon: Activity },
  ] },
  { section: 'Coğrafya', items: [
    { to: '/ilceler', label: 'İlçeler', icon: Building2, count: 'districts' },
    { to: '/mahalleler', label: 'Mahalleler', icon: MapPin, count: 'neighborhoods' },
    { to: '/caddeler', label: 'Caddeler', icon: Route },
    { to: '/sokaklar', label: 'Sokaklar', icon: Milestone },
    { to: '/komsuluk', label: 'Komşu mahalleler', icon: GitCompareArrows },
  ] },
] as const;

export function Layout() {
  useLiveUpdates();
  const matches = useMatches();
  const handle = (matches.at(-1)?.handle ?? { title: '' }) as RouteHandle;
  const { shift, setShift } = useUi();
  const board = useBoard();
  const nbs = useNeighborhoods();
  const ds = useDistricts();
  const { stack, pop } = useUndo();
  const counts: Record<string, number | undefined> = {
    carriers: board.data?.carriers.length, neighborhoods: nbs.data?.length, districts: ds.data?.length,
  };

  const undo = async () => {
    const e = pop();
    if (!e) return;
    try { await e.run(); toast(`Geri alındı: ${e.label}`); } catch { /* hata mutasyonda gösterilir */ }
  };
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !ev.shiftKey && !/INPUT|TEXTAREA|SELECT/.test(t.tagName)) { ev.preventDefault(); void undo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => { document.title = `${handle.title} · Anadolu TMS`; }, [handle.title]);

  return (
    <div className="grid h-full grid-cols-[236px_minmax(0,1fr)] max-md:grid-cols-1">
      <nav className="flex flex-col gap-0.5 overflow-auto bg-plum px-3 py-4 text-plum-100 max-md:hidden" aria-label="Ana menü">
        <div className="flex items-center gap-2.5 px-2 pb-4">
          <span className="grid size-9 place-items-center rounded-xl bg-brand">
            <Truck size={19} className="text-white" />
          </span>
          <span>
            <b className="block font-display text-[17px] leading-tight text-white">Anadolu TMS</b>
            <small className="text-[11.5px] opacity-70">Bölge dağılım paneli</small>
          </span>
        </div>
        {NAV.map((g) => (
          <div key={g.section} className="contents">
            <div className="px-2.5 pb-1 pt-3.5 text-[11px] font-medium uppercase tracking-wider opacity-55">{g.section}</div>
            {g.items.map((it) => (
              <NavLink key={it.to} to={it.to} end={'end' in it}
                className={({ isActive }) => clsx('flex min-h-10 items-center gap-2.5 rounded-lg px-2.5 transition-colors',
                  isActive ? 'bg-white font-semibold text-plum' : 'hover:bg-white/10')}>
                <it.icon size={18} />
                {it.label}
                {'count' in it && counts[it.count] != null && <span className="ml-auto text-[11.5px] opacity-75">{counts[it.count]}</span>}
              </NavLink>
            ))}
          </div>
        ))}
        <div className="mt-auto px-2.5 pt-4 text-[11.5px] opacity-55">İstanbul Anadolu Yakası · 12 ilçe</div>
      </nav>

      <div className="flex min-h-0 flex-col">
        <header className="flex flex-wrap items-center gap-2.5 border-b border-line bg-white px-5 py-3">
          <h1 className="mr-auto text-[22px] font-semibold">{handle.title}</h1>
          {handle.shift && (
            <div className="inline-flex gap-0.5 rounded-xl border border-line bg-canvas p-1" role="group" aria-label="Vardiya">
              {SHIFTS.map((s) => (
                <button key={s} aria-pressed={shift === s} onClick={() => setShift(s)}
                  className={clsx('flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-sm', shift === s ? 'bg-white font-semibold shadow-sm' : 'text-mute hover:text-ink')}>
                  <ShiftIcon shift={s} />{SHIFT_LABEL[s]}
                </button>
              ))}
            </div>
          )}
          <button className="btn-outline" onClick={undo} disabled={!stack.length} title="Geri al (Ctrl+Z)">
            <Undo2 size={16} />Geri al
          </button>
          <a className="btn-primary" href={apiUrl(`/export.csv?shift=${shift}`)} download>
            <Download size={16} />Dışa aktar
          </a>
        </header>
        <main className="min-h-0 flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
