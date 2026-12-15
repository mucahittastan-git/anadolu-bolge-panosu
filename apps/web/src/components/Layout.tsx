import { useEffect } from 'react';
import { NavLink, Outlet, useMatches } from 'react-router';
import clsx from 'clsx';
import {
  Activity, Download, LogOut, Users as UsersIcon, GitCompareArrows, Kanban, LayoutDashboard, Map, MapPin, Milestone, Route, Truck, Undo2, Building2, TrafficCone, Gauge,
} from 'lucide-react';
import { toast } from 'sonner';
import { SHIFTS, SHIFT_LABEL } from '@tms/shared';
import { useUi } from '../store/ui';
import { useBoard, useLiveUpdates, useNeighborhoods, useDistricts, useUndo } from '../api/hooks';
import { apiUrl } from '../lib/api';
import { DEMO, demoExportCsv, resetDemo } from '../lib/demo';
import { Avatar, ShiftIcon } from './ui';
import { useCan, useLogout } from '../api/auth';
import { ROLE_LABEL } from '@tms/shared';

export interface RouteHandle { title: string; shift?: boolean }

const NAV = [
  { section: 'Operasyon', items: [
    { to: '/', label: 'Genel bakış', icon: LayoutDashboard, end: true },
    { to: '/pano', label: 'Dağıtım panosu', icon: Kanban },
    { to: '/tasimacilar', label: 'Taşımacılar', icon: Truck, count: 'carriers' },
    { to: '/harita', label: 'Harita', icon: Map },
    { to: '/km', label: 'KM takibi', icon: Gauge },
    { to: '/trafik', label: 'Canlı trafik', icon: TrafficCone },
    { to: '/etkinlik', label: 'Etkinlik', icon: Activity },
    { to: '/kullanicilar', label: 'Kullanıcılar', icon: UsersIcon, admin: true },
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
  const { user, edit, admin } = useCan();
  const logout = useLogout();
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
            {g.items.filter((it) => !('admin' in it) || (admin && !DEMO)).map((it) => (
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
        {user && !DEMO && (
          <div className="mt-auto flex items-center gap-2 rounded-xl bg-white/10 p-2">
            <Avatar name={user.displayName} color="#ff6000" size={30} />
            <div className="mr-auto min-w-0 leading-tight"><div className="truncate text-sm font-medium text-white">{user.displayName}</div><div className="text-[11px] opacity-70">{ROLE_LABEL[user.role]}</div></div>
            <button onClick={logout} className="grid size-8 place-items-center rounded-lg hover:bg-white/15" aria-label="Çıkış yap" title="Çıkış yap"><LogOut size={16} /></button>
          </div>
        )}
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
          {edit && (
            <button className="btn-outline" onClick={undo} disabled={!stack.length} title="Geri al (Ctrl+Z)">
              <Undo2 size={16} />Geri al
            </button>
          )}
          {DEMO ? (
            <button className="btn-primary" onClick={() => void demoExportCsv(shift)}><Download size={16} />Dışa aktar</button>
          ) : (
            <a className="btn-primary" href={apiUrl(`/export.csv?shift=${shift}`)} download>
              <Download size={16} />Dışa aktar
            </a>
          )}
        </header>
        {DEMO && (
          <div className="flex flex-wrap items-center gap-2 border-b border-brand/30 bg-brand-50 px-5 py-1.5 text-[13px]">
            <b className="font-semibold text-brand-600">Gösterim sürümü</b>
            <span className="mr-auto text-mute">Yaptığınız değişiklikler yalnızca bu tarayıcıda saklanır, başkaları görmez.</span>
            <button className="text-plum underline" onClick={() => { if (confirm('Pano başlangıç haline dönsün mü?')) { resetDemo(); window.location.reload(); } }}>Başlangıca dön</button>
          </div>
        )}
        <main className="min-h-0 flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
