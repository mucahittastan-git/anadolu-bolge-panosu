import { useEffect } from 'react';
import { Gauge } from 'lucide-react';
import { useLiveUpdates } from '../api/hooks';
import { DEMO } from '../lib/demo';
import { KmPage } from './Km';

/** Ana ekrandaki simgeden açılan tam ekran KM takibi: yan menü ve diğer sayfalar yok */
export function KmApp() {
  useLiveUpdates();
  useEffect(() => { document.title = 'KM Takibi'; }, []);
  return (
    <div className="flex h-dvh flex-col bg-canvas">
      <header className="flex items-center gap-2.5 bg-plum pb-3 pl-[max(16px,env(safe-area-inset-left))] pr-[max(16px,env(safe-area-inset-right))] pt-[max(12px,env(safe-area-inset-top))] text-white">
        <span className="grid size-8 place-items-center rounded-lg bg-brand"><Gauge size={18} /></span>
        <h1 className="mr-auto text-lg font-semibold">KM takibi</h1>
        {DEMO && <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-medium">Gösterim</span>}
      </header>
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
        <KmPage />
      </main>
    </div>
  );
}
