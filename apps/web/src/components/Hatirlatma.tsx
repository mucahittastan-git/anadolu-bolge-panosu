import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { bildirimAc, bildirimHali } from '../lib/kuryeSunucu';

/** Slotu başlatmayı ya da kapatmayı unutana gelen telefon bildirimi. iPhone'da yalnızca ana ekrana eklenmiş uygulamada çalışır. */
export function Hatirlatma() {
  const [hal, setHal] = useState(bildirimHali);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (hal === 'acik') void bildirimAc(false).catch(() => {}); }, [hal]);
  if (hal === 'yok') return null;
  const ac = async () => {
    setBusy(true); setError('');
    try { setHal(await bildirimAc(true)); } catch (e) { setError(e instanceof Error && e.name !== 'TypeError' && e.name !== 'AbortError' ? e.message : 'Hatırlatma açılamadı. İnternetini kontrol edip yeniden dene.'); } finally { setBusy(false); }
  };
  return (
    <div className="border-t border-line py-1 text-sm text-mute">
      <div className="flex min-h-11 items-center gap-2">
        {hal === 'acik' ? <Bell size={18} className="shrink-0 text-brand" /> : <BellOff size={18} className="shrink-0" />}
        <span className="mr-auto">{hal === 'acik' ? 'Slotu unutursan bildirim gelir.' : hal === 'engelli' ? 'Bildirimler kapalı. Telefonun ayarlarından Kontak için aç.' : 'Slotu unutursan haber verelim mi?'}</span>
        {hal === 'sor' && <button disabled={busy} onClick={() => void ac()} className="min-h-11 shrink-0 font-semibold text-brand">{busy ? 'Açılıyor…' : 'Hatırlatmayı aç'}</button>}
      </div>
      {error && <p role="alert" className="pb-2 text-red-800">{error}</p>}
    </div>
  );
}
