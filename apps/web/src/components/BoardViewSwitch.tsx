import clsx from 'clsx';
import { Kanban, Map } from 'lucide-react';
import { useUi } from '../store/ui';

/** Dağıtım panosunun iki görünümü: haritadan dağıtım ve sürükle bırak kartlar */
export function BoardViewSwitch({ onDark }: { onDark?: boolean }) {
  const { boardView, setBoardView } = useUi();
  return (
    <div className={clsx('inline-flex shrink-0 rounded-lg p-0.5', onDark ? 'bg-white/12' : 'bg-brand-50')} role="group" aria-label="Pano görünümü">
      {([['harita', 'Harita', Map], ['kartlar', 'Kartlar', Kanban]] as const).map(([v, label, Icon]) => (
        <button key={v} aria-pressed={boardView === v} onClick={() => setBoardView(v)}
          className={clsx('flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-sm max-lg:h-9', boardView === v ? 'bg-ink font-medium text-white' : onDark ? 'text-white/90 hover:bg-white/10' : 'hover:bg-brand-100')}>
          <Icon size={15} />{label}
        </button>
      ))}
    </div>
  );
}
