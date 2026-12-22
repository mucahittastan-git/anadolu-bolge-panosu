import { useEffect, useRef, type ReactNode } from 'react';
import clsx from 'clsx';
import { TriangleAlert, X } from 'lucide-react';
import { initials, type Shift } from '@tms/shared';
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
  return shift === 'sabah' ? <Sun className={clsx('text-amber-500', className)} size={16} /> : <Moon className={clsx('text-plum', className)} size={16} />;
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
      className={clsx('m-auto w-[min(94vw,480px)] rounded-2xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-plum-900/40', wide && 'w-[min(94vw,720px)]')}>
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

export function Stat({ label, value, sub, accent }: { label: string; value: ReactNode; sub?: ReactNode; accent?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium text-mute">{label}</div>
      <div className="mt-1 font-display text-2xl font-semibold" style={accent ? { color: accent } : undefined}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-mute">{sub}</div>}
    </div>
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
    <div className="h-2 overflow-hidden rounded-full bg-plum-50">
      <div className="h-full rounded-full" style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%`, background: color }} />
    </div>
  );
}

/** Etkin filtre varsa görünen "Temizle" düğmesi */
export function ClearFilters({ active, onClear, className }: { active: boolean; onClear: () => void; className?: string }) {
  if (!active) return null;
  return (
    <button type="button" onClick={onClear} className={clsx('btn h-8 border border-brand/40 bg-brand-50 text-brand-600 hover:bg-brand-50/60', className)}>
      <X size={14} />Temizle
    </button>
  );
}
