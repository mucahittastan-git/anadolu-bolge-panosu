import { useState } from 'react';
import { FileText, MapPin, MapPinOff } from 'lucide-react';
import { SAKLAMA, type VeriSorumlusu } from '@tms/shared';
import { Modal } from './ui';
import { metinSurumu, onayOku, onayYaz, type OnayTuru } from '../lib/konum';
import { onayGonder, SUNUCU, useBaglanti } from '../lib/kuryeSunucu';

const P = ({ b, children }: { b: string; children: React.ReactNode }) => (
  <div><h3 className="font-semibold">{b}</h3><div className="text-mute">{children}</div></div>
);

const kim = (s: VeriSorumlusu | null) => s?.unvan ?? 'Sana bu bağlantıyı gönderen firma';

/** KVKK m. 10 aydınlatması. Rıza istemez; konum rızası ayrı metindir (Kurul ilke kararı 2026/347). */
function Aydinlatma({ sorumlu }: { sorumlu: VeriSorumlusu | null }) {
  if (!SUNUCU) return <p className="text-sm text-mute">Bu bir deneme sürümüdür. Girdiğin KM, fotoğraf ve konum yalnızca bu telefonda durur, hiçbir sunucuya gönderilmez.</p>;
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      <P b="Verilerinden kim sorumlu?">{sorumlu ? [sorumlu.unvan, sorumlu.adres].filter(Boolean).join(', ') : 'Sana bu bağlantıyı gönderen firma. Resmî unvanını sorumlundan öğrenebilirsin.'}</P>
      <P b="Hangi veriler, ne için, neye dayanarak?">
        <ul className="list-disc space-y-1.5 pl-4">
          <li>Adın, plakan, vardiyan ve bölgen, KM’n, gösterge fotoğrafın, slot saatlerin ve yazdığın açıklama: çalıştığın slotu ve yaptığın yolu kaydetmek için. Dayanağı seninle yapılan sözleşmenin yürütülmesi.</li>
          <li>Aynı KM ve fotoğraf: başka araca ait KM girilmesini önlemek için. Dayanağı firmanın meşru menfaati.</li>
          <li>Giriş kaydın, IP adresin ve hatırlatmayı açtıysan bildirim adresin: girişini korumak ve hatırlatma göndermek için. Dayanağı firmanın meşru menfaati.</li>
          <li>Konumun: yalnızca ayrıca açık rıza verirsen. Ayrıntısı konum izni ekranında.</li>
        </ul>
      </P>
      <P b="Nasıl toplanır?">Adını, plakanı ve bölgeni sorumlun girer. Gerisini sen uygulamaya girersin ya da telefonun gönderir. Fotoğraftaki KM telefonunda okunur.</P>
      <P b="Kim görür, nerede durur?">Firmanın yetkili yöneticileri görür. Kayıtlar barındırma hizmeti veren Render ve Neon şirketlerinin Almanya’daki sunucularında durur, yani yurt dışına aktarılır. Hatırlatmayı açarsan bildirim Google ya da Apple üzerinden gelir.</P>
      <P b="Ne zaman silinir?">Fotoğraf {SAKLAMA.fotoGun} gün, konum {SAKLAMA.konumGun} gün sonra silinir. KM kaydı, olası bir uyuşmazlık için en çok {SAKLAMA.kayitYil} yıl saklanır.</P>
      <P b="Hakların">KVKK’nın 11. maddesindeki hakların için {sorumlu ? <b className="font-semibold text-ink">{sorumlu.iletisim}</b> : 'sorumluna'} {sorumlu ? 'üzerinden başvurabilirsin.' : 'başvurabilirsin.'}</P>
    </div>
  );
}

/**
 * İlk girişte önce aydınlatma, sonra ayrı bir ekranda konum rızası. İkisi de sonradan açılabilir.
 * Rızayı kimin istediği belli olmalı: firma unvanı girilmeden konum sorulmaz ve alınmaz.
 */
export function Kvkk({ who }: { who: string }) {
  const sorumlu = useBaglanti((s) => s.sorumlu);
  return <Ekranlar key={metinSurumu(sorumlu?.unvan)} who={who} sorumlu={sorumlu} surum={metinSurumu(sorumlu?.unvan)} />;
}

function Ekranlar({ who, sorumlu, surum }: { who: string; sorumlu: VeriSorumlusu | null; surum: string }) {
  const sorulur = !SUNUCU || sorumlu != null;
  const [okundu, setOkundu] = useState(() => onayOku('aydinlatma', who, surum) != null);
  const [riza, setRiza] = useState(() => onayOku('konum', who, surum));
  const [acik, setAcik] = useState<OnayTuru | null>(!okundu ? 'aydinlatma' : sorulur && !riza ? 'konum' : null);
  /** Kapanan pencerenin olayı geç gelir; o arada açılan ötekini kapatmasın */
  const kapat = (tur: OnayTuru) => setAcik((x) => (x === tur ? null : x));
  const yaz = (tur: OnayTuru, izin: boolean) => {
    const o = onayYaz(tur, who, surum, izin);
    onayGonder({ tur, izin, surum, at: o.at });
    return o;
  };
  const oku = () => {
    if (!okundu) { yaz('aydinlatma', true); setOkundu(true); }
    setAcik(sorulur && !riza ? 'konum' : null);
  };
  const sec = (izin: boolean) => {
    setRiza(yaz('konum', izin));
    setAcik(null);
    // Telefonun izin penceresi şimdi çıksın, slot başlatırken beklenmesin
    if (izin) navigator.geolocation?.getCurrentPosition(() => {}, () => {}, { timeout: 10_000 });
  };
  const on = riza?.izin === true;
  return (<>
    <div className="mt-5 border-t border-line pt-1 text-sm">
      {sorulur && (
        <button onClick={() => setAcik('konum')} className="flex min-h-11 w-full items-center gap-2 text-left text-mute">
          {on ? <MapPin size={18} className="shrink-0 text-brand" /> : <MapPinOff size={18} className="shrink-0" />}
          <span className="mr-auto">{on ? 'Slot başında ve sonunda konumun kaydedilir.' : 'Konumun kaydedilmiyor.'}</span>
          <span className="font-semibold text-brand">Değiştir</span>
        </button>
      )}
      <button onClick={() => setAcik('aydinlatma')} className="flex min-h-11 w-full items-center gap-2 text-left text-mute">
        <FileText size={18} className="shrink-0" /><span className="mr-auto">KVKK aydınlatma metni</span><span className="font-semibold text-brand">Oku</span>
      </button>
    </div>
    <Modal open={acik === 'aydinlatma'} onClose={() => kapat('aydinlatma')} title="Verilerin nasıl kullanılıyor?"
      footer={<button onClick={oku} className="h-14 w-full rounded-xl bg-sari text-lg font-semibold text-ink active:brightness-95">{okundu ? 'Kapat' : 'Okudum, anladım'}</button>}>
      <Aydinlatma sorumlu={sorumlu} />
    </Modal>
    <Modal open={acik === 'konum'} onClose={() => kapat('konum')} title="Konumun kayda eklensin mi?">
      <p>Konumun yalnızca <b className="font-semibold">slotu başlattığın ve bitirdiğin anda</b> alınır. Gün içinde takip edilmezsin.</p>
      <p className="mt-2 text-mute">{SUNUCU
        ? `${kim(sorumlu)} bunu slotun nerede başlayıp bittiğini görmek için kullanır. Konum kayıtta ${SAKLAMA.konumGun} gün, fotoğrafın altındaki yazıda ${SAKLAMA.fotoGun} gün durur.`
        : 'Deneme sürümünde konum yalnızca bu telefonda durur.'}</p>
      <p className="mt-2 text-mute">İstemezsen de slot açabilirsin. İznini buradan istediğin an geri alabilirsin.</p>
      <div className="mt-3 grid gap-2">
        <button onClick={() => sec(true)} className="h-14 rounded-xl bg-sari text-lg font-semibold text-ink active:brightness-95">Açık rıza veriyorum, eklensin</button>
        <button onClick={() => sec(false)} className="h-14 rounded-xl border border-line bg-white text-lg font-semibold active:bg-canvas">Konumsuz devam et</button>
      </div>
    </Modal>
  </>);
}
