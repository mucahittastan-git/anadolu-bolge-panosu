import { useEffect, useState } from 'react';
import { Bell, Copy, KeyRound, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { phoneKey, type HatirlatmaAyar } from '@tms/shared';
import { useHatirlatmaAyar, useHatirlatmaKaydet, useKuryeErisim, usePinUret, type KmPerson } from '../api/km';
import { APP_NAME } from '../lib/kuryeApp';
import { relTime } from '../lib/format';
import { Field, Loading, Modal, Plate } from './ui';

const adres = () => new URL(`${import.meta.env.BASE_URL}kurye`, window.location.href).href;
const mesaj = (p: KmPerson, pin: string) => `Merhaba ${p.fullName}, KM girişini artık ${APP_NAME} uygulamasından yapacaksın.\nAdres: ${adres()}\nPlaka: ${p.plate}\nPIN: ${pin}\nPIN'ini kimseyle paylaşma.`;

/** Taşımacılara PIN verme ve hatırlatma saatleri; yalnızca yöneticiye açılır */
export function KuryeErisimi({ open, onClose, people }: { open: boolean; onClose: () => void; people: KmPerson[] }) {
  const erisim = useKuryeErisim(open);
  const uret = usePinUret();
  /** Üretilen PIN'ler sunucuda okunamaz biçimde durur, yalnızca bu pencere açıkken görünür */
  const [pinler, setPinler] = useState<Record<number, string>>({});
  useEffect(() => { if (!open) setPinler({}); }, [open]);
  const durum = new Map(erisim.data?.map((e) => [e.carrierId, e]));
  const plakali = people.filter((p) => p.plate && durum.has(p.id));
  const pinsiz = plakali.filter((p) => !durum.get(p.id)!.pin).map((p) => p.id);
  const plakasiz = people.filter((p) => !p.plate);
  const ver = async (ids: number[]) => {
    const yeni = await uret.mutateAsync(ids).catch(() => null);
    if (yeni) setPinler((eski) => ({ ...eski, ...Object.fromEntries(yeni.map((x) => [x.carrierId, x.pin])) }));
  };
  const yenile = (p: KmPerson) => { if (confirm(`${p.fullName} için yeni PIN üretilsin mi? Eski PIN geçersiz olur, telefonunda yeniden giriş yapması gerekir.`)) void ver([p.id]); };
  const kapat = () => { if (!Object.keys(pinler).length || confirm("PIN'ler bir daha gösterilmez. İlettiysen kapat.")) onClose(); };

  return (
    <Modal open={open} onClose={kapat} title="Taşımacı girişleri" wide>
      {!erisim.data ? <Loading /> : <>
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto max-w-[52ch] text-sm text-mute">Taşımacı, plakası ve PIN'iyle yalnızca kendi KM ekranına girer. PIN üretildiği an görünür, sonra gösterilmez; kaybolursa yenisi verilir.</p>
          {pinsiz.length > 0 && <button className="btn-primary h-10" disabled={uret.isPending} onClick={() => void ver(pinsiz)}><KeyRound size={15} />{uret.isPending ? 'Üretiliyor…' : `PIN'i olmayan ${pinsiz.length} kişiye PIN üret`}</button>}
        </div>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {plakali.map((p) => {
            const d = durum.get(p.id)!, pin = pinler[p.id], tel = phoneKey(p.phone);
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                <div className="mr-auto min-w-44">
                  <div className="flex items-center gap-2 font-medium">{p.fullName}<Plate plate={p.plate} /></div>
                  <div className="flex items-center gap-1 text-xs text-mute">{d.lastSeen ? `son giriş ${relTime(d.lastSeen)}` : d.pin ? 'PIN verildi, henüz girmedi' : 'PIN yok'}{d.bildirim && <><Bell size={12} className="ml-1" />hatırlatma açık</>}</div>
                </div>
                {pin ? <>
                  <b className="font-display text-xl tabular-nums tracking-wider">{pin}</b>
                  <button className="btn-outline h-9 max-md:h-11" onClick={() => void navigator.clipboard.writeText(mesaj(p, pin)).then(() => toast.success('Mesaj kopyalandı'), () => toast.error('Kopyalanamadı'))}><Copy size={14} />Kopyala</button>
                  {tel.length === 10 && <a className="btn-outline h-9 max-md:h-11" target="_blank" rel="noreferrer" href={`https://wa.me/90${tel}?text=${encodeURIComponent(mesaj(p, pin))}`}><MessageCircle size={14} />WhatsApp</a>}
                </> : <button className="btn-ghost h-9 max-md:h-11" disabled={uret.isPending} onClick={() => (d.pin ? yenile(p) : void ver([p.id]))}><KeyRound size={14} />{d.pin ? 'Yeni PIN' : 'PIN üret'}</button>}
              </li>
            );
          })}
        </ul>
        {plakasiz.length > 0 && <p className="mt-2 text-sm text-mute">Plakası olmadığı için giremeyenler: {plakasiz.map((p) => p.fullName).join(', ')}. Plakayı Taşımacılar sayfasından ekleyin.</p>}
        <Hatirlatmalar open={open} />
      </>}
    </Modal>
  );
}

function Hatirlatmalar({ open }: { open: boolean }) {
  const kayitli = useHatirlatmaAyar(open);
  const kaydet = useHatirlatmaKaydet();
  const [a, setA] = useState<HatirlatmaAyar | null>(null);
  useEffect(() => { if (kayitli.data) setA(kayitli.data); }, [kayitli.data]);
  if (!a) return null;
  const saat = (v: 'sabah' | 'aksam', k: 'bas' | 'bit', label: string) => (
    <Field label={label}><input type="time" className="input w-full" disabled={!a.acik} value={a[v][k]} onChange={(e) => e.target.value && setA({ ...a, [v]: { ...a[v], [k]: e.target.value } })} /></Field>
  );
  return (
    <section className="mt-5">
      <h3 className="text-lg font-semibold">Hatırlatma saatleri</h3>
      <p className="text-sm text-mute">Bu saatte slotunu başlatmamış ya da kapatmamış taşımacının telefonuna bir bildirim gider. Taşımacının uygulamada hatırlatmayı açmış olması gerekir.</p>
      <label className="mt-2 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand" checked={a.acik} onChange={(e) => setA({ ...a, acik: e.target.checked })} />Hatırlatma gönder</label>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {saat('sabah', 'bas', 'Sabah, başlatmadıysa')}{saat('sabah', 'bit', 'Sabah, kapatmadıysa')}{saat('aksam', 'bas', 'Akşam, başlatmadıysa')}{saat('aksam', 'bit', 'Akşam, kapatmadıysa')}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label className="mr-auto flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand" disabled={!a.acik} checked={a.pazar} onChange={(e) => setA({ ...a, pazar: e.target.checked })} />Pazar günleri de gönder</label>
        <button className="btn-primary h-10" disabled={kaydet.isPending || JSON.stringify(a) === JSON.stringify(kayitli.data)} onClick={() => kaydet.mutate(a)}>Saatleri kaydet</button>
      </div>
    </section>
  );
}
