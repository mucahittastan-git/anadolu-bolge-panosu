import { useState } from 'react';
import { ChevronDown, MapPin, MapPinOff } from 'lucide-react';
import { Modal } from './ui';
import { rizaOku, rizaYaz } from '../lib/konum';
import { SUNUCU } from '../lib/kuryeSunucu';

/** Yayına geçmeden önce firmanın unvanı ve başvuru adresi yazılmalı */
const VERI_SORUMLUSU = 'Taşımacılık işini birlikte yürüttüğün firma';

/** KVKK m. 10 aydınlatması. Rıza sorusundan ayrı bir bölümdür. */
function Aydinlatma() {
  const p = (b: string, t: string) => <p><b className="font-semibold">{b}</b> {t}</p>;
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {p('Veri sorumlusu:', `${VERI_SORUMLUSU}.`)}
      {p('Hangi veriler:', 'Adın, plakan, başlangıç ve bitiş KM’n, gösterge fotoğrafın, slot saatlerin. İzin verirsen slotu başlattığın ve bitirdiğin andaki konumun.')}
      {p('Neden:', 'Çalışılan slotun ve gidilen yolun doğru kaydedilmesi, başka araca ait KM girilmesinin önlenmesi.')}
      {p('Hukuki dayanak:', 'KM, fotoğraf ve saat kayıtları sözleşmenin yürütülmesi için işlenir. Konum yalnızca açık rızanla işlenir.')}
      {p('Nerede durur, kim görür:', SUNUCU
        ? 'Kayıtlar Almanya’daki bir sunucuya gönderilir ve yalnızca yetkili yöneticiler görür. Gösterge fotoğrafı 30 gün sonra sunucudan silinir. Hatırlatmayı açarsan bildirim, telefonunun bildirim hizmeti (Google ya da Apple) üzerinden gelir.'
        : 'Deneme sürümünde kayıtlar yalnızca bu telefonda durur, bir sunucuya gönderilmez.')}
      {p('Hakların:', 'KVKK 11. maddeye göre verilerini öğrenmek, düzeltilmesini ya da silinmesini istemek için sorumluna başvurabilirsin. Konum iznini bu ekrandan istediğin an geri alabilirsin.')}
    </div>
  );
}

/** Konum rızası: ilk girişte bir kez sorulur, sonradan değiştirilebilir. Reddeden de slot açabilir. */
export function KonumIzni({ who }: { who: string }) {
  const [riza, setRiza] = useState(() => rizaOku(who));
  const [open, setOpen] = useState(riza == null);
  const [metin, setMetin] = useState(false);
  const sec = (izin: boolean) => {
    setRiza(rizaYaz(who, izin));
    setOpen(false);
    // Telefonun izin penceresi şimdi çıksın, slot başlatırken beklenmesin
    if (izin) navigator.geolocation?.getCurrentPosition(() => {}, () => {}, { timeout: 10_000 });
  };
  const on = riza?.izin === true;
  return (<>
    <button onClick={() => setOpen(true)} className="mt-5 flex min-h-11 w-full items-center gap-2 border-t border-line pt-3 text-left text-sm text-mute">
      {on ? <MapPin size={18} className="shrink-0 text-brand" /> : <MapPinOff size={18} className="shrink-0" />}
      <span className="mr-auto">{on ? 'Slot başında ve sonunda konumun kaydedilir.' : 'Konumun kaydedilmiyor.'}</span>
      <span className="font-semibold text-brand">Değiştir</span>
    </button>
    <Modal open={open} onClose={() => setOpen(false)} title="Konumun kayda eklensin mi?">
      <p>Konumun yalnızca <b className="font-semibold">slotu başlattığın ve bitirdiğin anda</b> alınır. Gün içinde takip edilmezsin.</p>
      <p className="mt-2 text-mute">İstemezsen de slot açabilirsin. Kararını sonra değiştirebilirsin.</p>
      <button onClick={() => setMetin(!metin)} aria-expanded={metin} className="mt-2 flex min-h-11 w-full items-center gap-1 font-semibold text-brand">KVKK aydınlatma metni<ChevronDown size={18} className={metin ? 'rotate-180' : undefined} /></button>
      {metin && <Aydinlatma />}
      <div className="mt-3 grid gap-2">
        <button onClick={() => sec(true)} className="h-14 rounded-xl bg-sari text-lg font-semibold text-ink active:brightness-95">Açık rıza veriyorum, eklensin</button>
        <button onClick={() => sec(false)} className="h-14 rounded-xl border border-line bg-white text-lg font-semibold active:bg-canvas">Konumsuz devam et</button>
      </div>
    </Modal>
  </>);
}
