import { useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useMatches } from 'react-router';
import clsx from 'clsx';
import {
  Activity, Building2, ChevronDown, Download, Gauge, GitCompareArrows, Kanban, LayoutDashboard, LogOut, Map, MapPin, Menu, Milestone, Moon, PackageOpen, Route, Sun, TrafficCone, Truck, Undo2, Users as UsersIcon, X,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { SHIFTS, SHIFT_LABEL } from '@tms/shared';
import { useUi } from '../store/ui';
import { useBoard, useLiveUpdates, useNeighborhoods, useDistricts, useUndo } from '../api/hooks';
import { apiUrl } from '../lib/api';
import { DEMO, demoExportCsv, resetDemo } from '../lib/demo';
import { APP_NAME } from '../lib/kuryeApp';
import { Wordmark } from './Tambur';
import { useCan, useLogout } from '../api/auth';
import { ROLE_LABEL } from '@tms/shared';

export interface RouteHandle { title: string; shift?: boolean }

type NavItem = { to: string; label: string; short?: string; icon: LucideIcon; end?: boolean; admin?: boolean; count?: 'carriers' | 'districts' | 'neighborhoods' };
const MAIN: NavItem[] = [
  { to: '/', label: 'Genel bakış', short: 'Genel', icon: LayoutDashboard, end: true },
  { to: '/pano', label: 'Dağıtım panosu', short: 'Pano', icon: Kanban },
  { to: '/harita', label: 'Harita', icon: Map },
  { to: '/km', label: 'KM takibi', short: 'KM', icon: Gauge },
  { to: '/tasimacilar', label: 'Taşımacılar', icon: Truck, count: 'carriers' },
  { to: '/arac-indirme', label: 'Araç indirme', icon: PackageOpen },
  { to: '/trafik', label: 'Canlı trafik', icon: TrafficCone },
];
const GEO: NavItem[] = [
  { to: '/ilceler', label: 'İlçeler', icon: Building2, count: 'districts' },
  { to: '/mahalleler', label: 'Mahalleler', icon: MapPin, count: 'neighborhoods' },
  { to: '/caddeler', label: 'Caddeler', icon: Route },
  { to: '/sokaklar', label: 'Sokaklar', icon: Milestone },
  { to: '/komsuluk', label: 'Komşu mahalleler', icon: GitCompareArrows },
];
const SYSTEM: NavItem[] = [
  { to: '/etkinlik', label: 'Etkinlik', icon: Activity },
  { to: '/kullanicilar', label: 'Kullanıcılar', icon: UsersIcon, admin: true },
];
/** Telefonda alttaki çubukta duran sayfalar; kalanı "Menü"de */
const TABS = MAIN.slice(0, 4);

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
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);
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
  useEffect(() => { document.title = `${handle.title} · ${APP_NAME}`; }, [handle.title]);

  const show = (it: NavItem) => !it.admin || (admin && !DEMO);
  const menuList = (items: NavItem[]) => items.filter(show).map((it) => (
    <NavLink key={it.to} to={it.to} end={it.end}
      className={({ isActive }) => clsx('flex min-h-11 items-center gap-3 rounded-lg px-3 lg:min-h-10', isActive ? 'bg-ink font-medium text-white' : 'hover:bg-brand-50')}>
      <it.icon size={18} />{it.label}
      {it.count && counts[it.count] != null && <span className="ml-auto text-sm tabular-nums opacity-70">{counts[it.count]}</span>}
    </NavLink>
  ));
  const inGroup = (items: NavItem[]) => items.some((it) => location.pathname === it.to);
  const demoNote = DEMO && (
    <p className="text-[13px] opacity-85">
      Gösterim sürümü<span className="lg:max-xl:hidden">: değişiklikler yalnızca bu tarayıcıda saklanır</span>.{' '}
      <button className="underline underline-offset-2" onClick={() => { if (confirm('Pano başlangıç haline dönsün mü?')) { resetDemo(); window.location.reload(); } }}>Başlangıca dön</button>
    </p>
  );
  const exportLabel = <><Download size={16} /><span className="max-md:hidden">Dışa aktar</span></>;

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 bg-brand text-white">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-5 px-5 max-lg:hidden">
          <NavLink to="/" aria-label={`${APP_NAME} yönetim, genel bakış`} className="shrink-0 text-[26px] leading-none"><Wordmark /></NavLink>
          <nav className="flex min-w-0 flex-1 items-center gap-0.5" aria-label="Ana menü">
            {MAIN.map((it) => (
              <NavLink key={it.to} to={it.to} end={it.end}
                className={({ isActive }) => clsx('flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-[15px] transition-colors xl:px-3', isActive ? 'bg-ink font-medium text-white' : 'text-white/90 hover:bg-white/12')}>
                <it.icon size={17} className="max-xl:hidden" />{it.label}
              </NavLink>
            ))}
            <NavMenu label="Bölgeler" active={inGroup(GEO)}>{menuList(GEO)}</NavMenu>
          </nav>
          <NavMenu label={user && !DEMO ? user.displayName : 'Yönetim'} active={inGroup(SYSTEM)} right>
            {menuList(SYSTEM)}
            {user && !DEMO && <button onClick={logout} className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 hover:bg-brand-50"><LogOut size={18} />Çıkış yap<span className="ml-auto text-sm text-mute">{ROLE_LABEL[user.role]}</span></button>}
          </NavMenu>
        </div>

        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-2 gap-y-2 px-5 pb-3 pt-1 max-lg:pt-[max(12px,env(safe-area-inset-top))] max-md:px-3">
          <NavLink to="/" aria-label={`${APP_NAME} yönetim, genel bakış`} className="mr-auto text-[22px] leading-none lg:hidden"><Wordmark /></NavLink>
          <h1 className="text-[28px] font-semibold leading-none max-lg:order-3 max-lg:mr-auto max-lg:text-2xl">{handle.title}</h1>
          <div className="ml-2 mr-auto max-lg:hidden">{demoNote}</div>
          <span className="order-2 -mt-2 w-full lg:hidden" />
            {handle.shift && (
              <div className="inline-flex rounded-lg bg-white/12 p-0.5 max-lg:order-3" role="group" aria-label="Vardiya">
                {SHIFTS.map((s) => (
                  <button key={s} aria-pressed={shift === s} onClick={() => setShift(s)}
                    className={clsx('flex h-8 items-center gap-1.5 rounded-md px-3 text-sm max-md:px-2.5', shift === s ? 'bg-ink font-medium text-white' : 'text-white/90 hover:bg-white/10')}>
                    {s === 'sabah' ? <Sun size={15} className={clsx(shift === s && 'text-sari')} /> : <Moon size={15} className={clsx(shift === s && 'text-sari')} />}{SHIFT_LABEL[s]}
                  </button>
                ))}
              </div>
            )}
            {edit && (
              <button className="btn-top" onClick={undo} disabled={!stack.length} title="Geri al (Ctrl+Z)" aria-label="Geri al">
                <Undo2 size={16} /><span className="max-md:hidden">Geri al</span>
              </button>
            )}
            {DEMO ? <button className="btn-top" onClick={() => void demoExportCsv(shift)} aria-label="Dışa aktar">{exportLabel}</button>
              : <a className="btn-top" href={apiUrl(`/export.csv?shift=${shift}`)} download aria-label="Dışa aktar">{exportLabel}</a>}
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-auto">
        <Outlet />
      </main>

      <nav className="grid shrink-0 grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Alt menü">
        {TABS.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => clsx('flex h-14 flex-col items-center justify-center gap-0.5 text-xs', isActive ? 'font-semibold text-brand' : 'text-mute')}>
            {({ isActive }) => <><span className={clsx('grid h-7 w-12 place-items-center rounded-lg', isActive && 'bg-ink text-sari')}><it.icon size={19} /></span>{it.short ?? it.label}</>}
          </NavLink>
        ))}
        <button className="flex h-14 flex-col items-center justify-center gap-0.5 text-xs text-mute" onClick={() => setMenuOpen(true)} aria-expanded={menuOpen}><span className="grid h-7 w-12 place-items-center"><Menu size={19} /></span>Menü</button>
      </nav>

      {menuOpen && (
        <div className="fixed inset-0 z-50 flex items-end lg:hidden" role="dialog" aria-modal aria-label="Menü">
          <button className="absolute inset-0 bg-ink/55" aria-label="Menüyü kapat" onClick={() => setMenuOpen(false)} />
          <nav className="relative max-h-[85%] w-full overflow-auto rounded-t-2xl bg-white p-3 pb-[max(16px,env(safe-area-inset-bottom))]" aria-label="Tüm sayfalar">
            <div className="flex items-center px-3 pb-1"><b className="mr-auto font-display text-xl font-semibold">Tüm sayfalar</b><button className="btn-ghost size-11 justify-center p-0" onClick={() => setMenuOpen(false)} aria-label="Kapat"><X size={20} /></button></div>
            {demoNote && <div className="px-3 pb-2">{demoNote}</div>}
            {menuList(MAIN.slice(4))}
            <hr className="my-2 border-line" />
            {menuList(GEO)}
            <hr className="my-2 border-line" />
            {menuList(SYSTEM)}
            {user && !DEMO && <button onClick={logout} className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 hover:bg-brand-50"><LogOut size={18} />Çıkış yap<span className="ml-auto text-sm text-mute">{user.displayName}</span></button>}
          </nav>
        </div>
      )}
    </div>
  );
}

/** Üst menüde açılan liste; dışına tıklanınca, Esc'ye basılınca ya da sayfa değişince kapanır */
function NavMenu({ label, active, right, children }: { label: string; active: boolean; right?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={ref} className="relative shrink-0">
      <button aria-expanded={open} onClick={() => setOpen(!open)} className={clsx('flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[15px]', active ? 'bg-ink font-medium text-white' : 'text-white/90 hover:bg-white/12')}>
        {label}<ChevronDown size={15} className={clsx('transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div onClick={() => setOpen(false)} className={clsx('absolute top-11 z-50 w-60 rounded-xl border border-line bg-white p-1.5 text-ink shadow-xl', right ? 'right-0' : 'left-0')}>{children}</div>}
    </div>
  );
}
