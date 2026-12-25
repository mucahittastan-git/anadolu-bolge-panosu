import { useEffect, useState } from 'react';
import { Bell, Check, Copy, LockKeyhole, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { phoneKey, SAKLAMA, veriSorumlusu, type HatirlatmaAyar, type VeriSorumlusu } from '@tms/shared';
import { useErisimIslemleri, useHatirlatmaAyar, useHatirlatmaKaydet, useKuryeErisim, useVeriSorumlusu, useVeriSorumlusuKaydet, type KmPerson } from '../api/km';
import { APP_NAME } from '../lib/kuryeApp';
import { relTime } from '../lib/format';
import { Field, Loading, Modal, Plate } from './ui';

const mesaj = (p: KmPerson, kod: string) => `Merhaba ${p.fullName}, KM girişini artık ${APP_NAME} uygulamasından yapacaksın. Bu bağlantı sana özel, bir kez dokunman yeterli:\n${new URL(`${import.meta.env.BASE_URL}kurye`, window.location.href).href}#g=${kod}\n7 gün içinde aç, kimseyle paylaşma.`;

/** Taşımacılara kişisel giriş bağlantısı gönderme ve hatırlatma saatleri; yalnızca yöneticiye açılır */
export function KuryeErisimi({ open, onClose, people }: { open: boolean; onClose: () => void; people: KmPerson[] }) {
  const erisim = useKuryeErisim(open);
  const { davet, kapat } = useErisimIslemleri();
  /** Pencere açıkken aynı kişiye ikinci dokunuş aynı bağlantıyı gönderir */
  const [kodlar, setKodlar] = useState<Record<number, string>>({});
  const [gonderilen, setGonderilen] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => { if (!open) { setKodlar({}); setGonderilen(new Set()); } }, [open]);
  const durum = new Map(erisim.data?.map((e) => [e.carrierId, e]));
  const liste = people.filter((p) => durum.has(p.id));
  const giren = liste.filter((p) => durum.get(p.id)!.oturum > 0).length;

  const kodAl = async (id: number) => {
    if (kodlar[id]) return kodlar[id];
    const { kod } = await davet.mutateAsync(id);
    setKodlar((k) => ({ ...k, [id]: kod }));
    return kod;
  };
  const gonderildi = (id: number) => setGonderilen((g) => new Set(g).add(id));
  const whatsapp = async (p: KmPerson) => {
    // Pencere dokunuşla aynı anda açılmalı, yoksa tarayıcı engeller; adresi kod gelince yazılır
    const w = window.open('', '_blank');
    if (w) w.opener = null;
    try {
      const tel = phoneKey(p.phone);
      const url = `https://wa.me/${tel.length === 10 ? `90${tel}` : ''}?text=${encodeURIComponent(mesaj(p, await kodAl(p.id)))}`;
      if (w) w.location.replace(url); else window.location.assign(url);
      gonderildi(p.id);
    } catch { w?.close(); }
  };
  const kopyala = async (p: KmPerson) => {
    let kod: string;
    try { kod = await kodAl(p.id); } catch { return; }
    try { await navigator.clipboard.writeText(mesaj(p, kod)); toast.success('Mesaj kopyalandı'); gonderildi(p.id); } catch { toast.error('Kopyalanamadı, yeniden dokunun'); }
  };
  const girisiKapat = (p: KmPerson) => {
    if (!confirm(`${p.fullName} için bütün girişler kapatılsın mı? Telefonundaki oturum ve gönderilen bağlantılar geçersiz olur. Yeniden girmesi için yeni bağlantı gönderirsiniz.`)) return;
    setKodlar(({ [p.id]: _, ...kalan }) => kalan);
    setGonderilen((g) => new Set([...g].filter((x) => x !== p.id)));
    kapat.mutate(p.id, { onSuccess: () => toast.success(`${p.fullName}: girişler kapatıldı`) });
  };

  return (
    <Modal open={open} onClose={onClose} title="Taşımacı girişleri" wide>
      {!erisim.data ? <Loading /> : <>
        <KvkkBilgileri open={open} />
        <p className="max-w-[60ch] text-sm text-mute">Her taşımacıya kendi bağlantısını gönderin. Bir kez dokunur, telefonu onu hatırlar; plaka ya da şifre girmez ve yalnızca kendi KM ekranını görür.</p>
        <p className="mt-2 text-sm font-medium">{liste.length} taşımacıdan {giren} kişi girdi.</p>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {liste.map((p) => {
            const d = durum.get(p.id)!;
            const acik = d.oturum > 0;
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-2">
                <div className="mr-auto min-w-44">
                  <div className="flex items-center gap-2 font-medium">{p.fullName}{p.plate && <Plate plate={p.plate} />}</div>
                  <div className="flex items-center gap-1 text-xs text-mute">
                    {acik ? <><Check size={12} className="text-green-700" />girdi{d.lastSeen && `, ${relTime(d.lastSeen)}`}</> : d.davet ? 'Bağlantı gönderildi, henüz girmedi' : 'Bağlantı gönderilmedi'}
                    {d.oturum > 2 && <b className="ml-1 font-medium text-amber-800">{d.oturum} yerde açık</b>}
                    {d.bildirim && <><Bell size={12} className="ml-1" />hatırlatma açık</>}
                    {acik && !d.kvkk && <span className="ml-1">KVKK metnini henüz okumadı</span>}
                  </div>
                </div>
                {(acik || d.davet) && <button className="btn-ghost h-9 max-md:h-11" onClick={() => girisiKapat(p)}><LockKeyhole size={14} />Girişi kapat</button>}
                <button className="btn-outline h-9 max-md:h-11" onClick={() => void kopyala(p)} aria-label={`${p.fullName} için mesajı kopyala`}><Copy size={14} /></button>
                <button className={`${acik || gonderilen.has(p.id) ? 'btn-outline' : 'btn-primary'} h-9 max-md:h-11`} onClick={() => void whatsapp(p)}><MessageCircle size={14} />{gonderilen.has(p.id) ? 'Yeniden gönder' : 'WhatsApp'}</button>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-mute">Taşımacının telefonu kayıtlıysa sohbeti doğrudan açılır, değilse kişiyi WhatsApp'ta siz seçersiniz. iPhone'da tarayıcı ve ana ekran uygulaması iki ayrı giriş sayılır.</p>
        <Hatirlatmalar open={open} />
      </>}
    </Modal>
  );
}

/** Taşımacının okuduğu aydınlatma metnindeki firma bilgisi; girilene kadar açık durur */
function KvkkBilgileri({ open }: { open: boolean }) {
  const kayitli = useVeriSorumlusu(open);
  const kaydet = useVeriSorumlusuKaydet();
  const [v, setV] = useState<VeriSorumlusu>({ unvan: '', iletisim: '', adres: '' });
  const [hata, setHata] = useState<Partial<Record<keyof VeriSorumlusu, string>>>({});
  const deger = kayitli.data?.deger;
  useEffect(() => { if (deger) setV(deger); }, [deger]);
  if (!kayitli.data) return null;
  const alan = (k: keyof VeriSorumlusu, label: string, hint: string, placeholder: string) => (
    <Field label={label} hint={hint} error={hata[k]}><input className="input w-full" placeholder={placeholder} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>
  );
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = veriSorumlusu.safeParse(v);
    setHata(r.success ? {} : Object.fromEntries(r.error.issues.map((x) => [x.path[0], x.message])));
    if (r.success) kaydet.mutate(r.data);
  };
  return (
    <details open={!deger} className={`mb-4 rounded-xl border px-4 py-3 ${deger ? 'border-line' : 'border-amber-300 bg-amber-50'}`}>
      <summary className="cursor-pointer font-medium">{deger ? `KVKK bilgileri: ${deger.unvan}` : 'KVKK metni için firma bilgisi eksik'}</summary>
      <form onSubmit={submit} className="mt-2 grid gap-3" noValidate>
        <p className="text-sm text-mute">Taşımacı bu bilgileri uygulamadaki aydınlatma metninde görür. {deger ? 'Unvanı değiştirirseniz metin herkese yeniden gösterilir.' : 'Girilene kadar uygulama konum istemez.'}</p>
        {alan('unvan', 'Firma unvanı', 'Şirketse vergi levhasındaki tam ticaret unvanı, şahıs firmasıysa sahibinin adı soyadı.', '')}
        <div className="grid gap-3 md:grid-cols-2">
          {alan('iletisim', 'Başvuru e-postası ya da telefonu', 'Taşımacı verileri için buraya yazar.', '')}
          {alan('adres', 'Adres (isteğe bağlı)', 'Yazılı başvuru için.', '')}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="mr-auto max-w-[48ch] text-xs text-mute">Fotoğraf {SAKLAMA.fotoGun} gün, konum {SAKLAMA.konumGun} gün, KM kaydı {SAKLAMA.kayitYil} yıl sonra kendiliğinden silinir.</p>
          <button className="btn-primary h-10" disabled={kaydet.isPending}>Kaydet</button>
        </div>
      </form>
    </details>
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
