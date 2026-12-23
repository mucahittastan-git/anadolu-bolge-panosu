import { useEffect, useRef, type ReactNode } from 'react';
import clsx from 'clsx';
import { TriangleAlert, X } from 'lucide-react';
import { formatPlate, initials, type Shift } from '@tms/shared';
import { Moon, Sun } from 'lucide-react';

export function Avatar({ name, color, size = 32 }: { name: string; color: string; size?: number }) {
  return (
    <span className="inline-grid shrink-0 place-items-center rounded-full font-semibold text-white"
      style={{ background: color, width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span className={clsx('inline-block size-2.5 shrink-0 rounded-full', className)} style={{ background: color }} aria-hidden />;
}

export function ShiftIcon({ shift, className }: { shift: Shift; className?: string }) {
  return shift === 'sabah' ? <Sun className={clsx('text-amber-600', className)} size={16} /> : <Moon className={clsx('text-indigo-700', className)} size={16} />;
}

export function Modal({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal?.();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={onClose}
      className={clsx('m-auto w-[min(94vw,480px)] rounded-2xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-ink/50', wide && 'w-[min(94vw,720px)]')}>
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex items-center gap-2 border-b border-line px-5 py-3.5">
            <h2 className="mr-auto text-lg font-semibold">{title}</h2>
            <button className="btn-ghost size-9 justify-center p-0" onClick={onClose} aria-label="Kapat"><X size={18} /></button>
          </header>
          <div className="overflow-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex items-center gap-2 border-t border-line px-5 py-3">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

export function Warning({ children }: { children: ReactNode }) {
  return (
    <span role="alert" className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[13px] font-medium text-red-700">
      <TriangleAlert size={15} className="mt-0.5 shrink-0" />{children}
    </span>
  );
}

export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string | null }) {
  return (
    <label className="grid min-w-0 grid-cols-1 gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {error ? <Warning>{error}</Warning> : hint && <span className="text-xs text-mute">{hint}</span>}
    </label>
  );
}

/** Üst petrol bölümün devamı: sayfanın ana sayısı sayaçta, yanında ikincil sayılar */
export function Hero({ label, sayac, children, stats }: { label: string; sayac: ReactNode; children?: ReactNode; stats: { label: string; value: ReactNode; sub?: string; alert?: boolean }[] }) {
  return (
    <section className="bg-brand text-white">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-end gap-x-14 gap-y-5 px-5 pb-6 pt-3 max-md:px-3 max-md:pb-5">
        <div className="min-w-0 max-md:w-full">
          <h2 className="mb-2 font-sans text-sm font-medium tracking-normal text-white/85">{label}</h2>
          {sayac}
          {children}
        </div>
        <dl className={clsx('flex flex-wrap items-start gap-x-10 gap-y-3 max-md:grid max-md:w-full max-md:gap-x-4', stats.length === 3 ? 'max-md:grid-cols-3' : 'max-md:grid-cols-2')}>
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col-reverse justify-end">
              <dt className="text-sm text-white/85">{s.label}{s.sub && <span className="block text-xs text-white/70">{s.sub}</span>}</dt>
              <dd className={clsx('font-display text-3xl font-semibold tabular-nums leading-tight', s.alert && 'text-sari')}>{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** Yol çizgisi: tamamlanan kısım düz, kalan kısım kesik */
export function Yol({ value, max, onDark }: { value: number; max: number; onDark?: boolean }) {
  const pct = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <span className="flex items-center" aria-hidden>
      {pct > 0 && <span className={clsx('border-t-[3px]', onDark ? 'border-sari' : 'border-brand')} style={{ width: `${pct}%` }} />}
      <span className={clsx('size-2.5 shrink-0 rounded-full border-[3px]', onDark ? 'border-sari' : 'border-brand', pct > 0 && (onDark ? 'bg-sari' : 'bg-brand'))} />
      {pct < 100 && <span className={clsx('flex-1 border-t-[3px] border-dashed', onDark ? 'border-white/35' : 'border-brand/25')} />}
    </span>
  );
}

/** Plaka: solda mavi TR şeridi */
export function Plate({ plate, className }: { plate: string | null | undefined; className?: string }) {
  if (!plate) return <span className="text-xs text-mute">plaka yok</span>;
  return (
    <span className={clsx('inline-flex h-[22px] shrink-0 items-stretch overflow-hidden whitespace-nowrap rounded border border-line bg-white font-display text-sm font-semibold leading-none text-ink', className)}>
      <span className="flex w-3.5 items-end justify-center bg-[#0a3d91] pb-0.5 font-sans text-[7px] text-white" aria-hidden>TR</span>
      <span className="flex items-center px-1.5 tracking-wide">{formatPlate(plate) || plate}</span>
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-1 rounded-xl border border-dashed border-line px-4 py-10 text-center">
      <div className="font-medium">{title}</div>
      {children && <div className="text-sm text-mute">{children}</div>}
    </div>
  );
}

export function Loading({ label = 'Yükleniyor…' }: { label?: string }) {
  return <div className="grid h-full min-h-40 place-items-center text-sm text-mute" role="status">{label}</div>;
}

export function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-brand-50">
      <div className="h-full rounded-full" style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%`, background: color }} />
    </div>
  );
}

/** Etkin filtre varsa görünen "Temizle" düğmesi */
export function ClearFilters({ active, onClear, className }: { active: boolean; onClear: () => void; className?: string }) {
  if (!active) return null;
  return (
    <button type="button" onClick={onClear} className={clsx('btn h-8 bg-brand-50 text-brand hover:bg-brand-100', className)}>
      <X size={14} />Temizle
    </button>
  );
}
