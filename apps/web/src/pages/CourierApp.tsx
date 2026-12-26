import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, Camera, Check, Clock, CloudUpload, Gauge, Keyboard, Link, LoaderCircle, LogOut, Pencil, Play, ScanLine, Square, SquarePlus, X } from 'lucide-react';
import { plateKey, SHIFT_LABEL, type KuryeDurum } from '@tms/shared';
import { useKmPeople } from '../api/km';
import {
  checkEnd, checkStart, compressImage, fmtDate, fmtKm, fmtTime, lastKm, matchPhoto, maxGap, RULES, savePhoto, todayIst, useKmStore,
  type Check as KmCheck, type KmRecord, type Phase,
} from '../lib/km';
import { bekleyenKod, kodAyikla, koduSil, kurulumaHazirla, kuryeCik, kuryeGir, kuyrugaEkle, SUNUCU, useBaglanti, useGonderim, useKuryeEsitle } from '../lib/kuryeSunucu';
import type { OdoPick } from '../lib/odoPick';
import { APP_NAME, IS_IOS, KURYE_APP, useInstallPrompt, useKmResume, useKuryeInstallable, workerReady } from '../lib/kuryeApp';
import { Loading, Modal } from '../components/ui';
import { Sayac, Wordmark } from '../components/Tambur';
import { Acilis } from '../components/Acilis';
import { Kvkk } from '../components/Kvkk';
import { IzinTakvimi } from '../components/IzinTakvimi';
import { Hatirlatma } from '../components/Hatirlatma';
import { damgala, konumAl, konumYazi, metinSurumu, onayOku, type Konum } from '../lib/konum';
import '../kurye.css';

/** OCR yalnızca bu ekranda, ayrı parça olarak yüklenir */
const loadOdo = () => import('../lib/odo');
const WHO_KEY = 'tms.kurye.kim';
type Kisi = Omit<KuryeDurum['person'], 'id' | 'color'>;

/** Taşımacının telefonda kullandığı tek ekran: yalnızca kendi KM girişi. KM listesi ve diğer taşımacılar burada görünmez. */
export function CourierApp() {
  useKmResume();
  useKuryeEsitle();
  useEffect(() => { document.title = APP_NAME; void workerReady().then(loadOdo).then((o) => o.warmUpOdo()).catch(() => {}); }, []);
  return (
    <div className="kurye min-h-dvh bg-[#dfe9e7] sm:py-6">
      <Acilis />
      <div className="mx-auto flex min-h-dvh max-w-[430px] flex-col bg-canvas shadow-xl sm:min-h-[820px] sm:overflow-hidden sm:rounded-[28px]">
        {SUNUCU ? <SunucuGovde /> : <DemoGovde />}
        {!KURYE_APP && <div className="px-4 pb-5"><InstallCard /></div>}
      </div>
    </div>
  );
}

/** Sunuculu sürüm: taşımacı kendisine gönderilen bağlantıyla bir kez girer, telefon onu hatırlar */
function SunucuGovde() {
  useKuryeInstallable(true);
  const { person, kuyruk, oturumYok } = useBaglanti();
  const [error, setError] = useState('');
  const [girisHatasi, setGirisHatasi] = useState('');
  const [kod, setKod] = useState(bekleyenKod);
  const giris = async (k: string) => {
    setKod(k); setGirisHatasi('');
    try { await kuryeGir(k); koduSil(); } catch (e) { setGirisHatasi(girisHataMetni(e)); } finally { setKod(null); }
  };
  const ilk = useRef(false);
  useEffect(() => { if (kod && !ilk.current) { ilk.current = true; void giris(kod); } });
  // Oturum düşmüşse ana ekran uygulaması kendi koduyla bir kez daha dener
  useEffect(() => { const k = oturumYok && !ilk.current ? bekleyenKod() : null; if (k) { ilk.current = true; void giris(k); } }, [oturumYok]);
  // Uygulama açıkken başka bir bağlantıya dokunulursa sayfa yenilenmez, yalnızca adres değişir
  useEffect(() => {
    const on = () => { const k = kodAyikla(window.location.hash); if (k) void giris(k); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (kod && (!person || oturumYok)) return <><Top /><Loading label="Giriş yapılıyor… İlk açılış bir dakika kadar sürebilir." /></>;
  if (!person || oturumYok) return <BaglantiBekle hata={girisHatasi} bilgi={person && oturumYok ? `Girişin kapatılmış. Sorumlundan yeni bağlantı iste.${kuyruk.length ? ' Bekleyen kaydın duruyor, girince gönderilir.' : ''}` : undefined}
    onKod={(k) => void giris(k)} yeniden={bekleyenKod() ? () => void giris(bekleyenKod()!) : undefined} />;
  const cik = async () => {
    if (kuyruk.length) { setError('Gönderilmemiş kaydın var. İnternet gelip gönderilince çıkış yapabilirsin.'); return; }
    if (!window.confirm('Çıkış yapılsın mı? Yeniden girmek için sorumlundan bağlantı istemen gerekir.')) return;
    try { await kuryeCik(); } catch { setError('Çıkış yapılamadı. İnternetini kontrol et.'); }
  };
  return <Home key={person.who} person={person} onExit={() => void cik()} uyari={girisHatasi || error} />;
}

const girisHataMetni = (e: unknown) => (e instanceof TypeError || (e as Error).name === 'TimeoutError' ? 'Bağlanılamadı. İnternetini kontrol edip yeniden dene.' : (e as Error).message);

/** Bağlantısız açılan uygulama: bağlantıya nasıl girileceğini anlatır, kopyalanan mesajı da kabul eder */
function BaglantiBekle({ hata, bilgi, onKod, yeniden }: { hata: string; bilgi?: string; onKod: (kod: string) => void; yeniden?: () => void }) {
  const [yanlis, setYanlis] = useState(false);
  const al = (metin: string) => { const k = kodAyikla(metin); setYanlis(!k && metin.trim() !== ''); if (k) onKod(k); };
  return (<>
    <Top><div className="mt-4">
      <h1 className="text-[32px] font-semibold leading-tight">Kontağı aç, göstergeyi çek.</h1>
      <p className="mt-1 text-white/85">Girmek için sorumlunun WhatsApp’tan gönderdiği bağlantıya dokun. Bir kez yeterli, telefonun seni hatırlar.</p>
      {(hata || bilgi) && <Msg tone={hata ? 'error' : 'warn'}>{hata || bilgi}</Msg>}
      {hata && yeniden && <button onClick={yeniden} className={clsx(CTA, 'mt-3')}>Yeniden dene</button>}
      <label className="mt-4 block text-sm text-white/85">Bağlantıya dokununca bu uygulama açılmıyorsa mesajı kopyalayıp buraya yapıştır:
        <input className="mt-1.5 h-14 w-full rounded-xl bg-white px-4 text-base text-ink outline-none placeholder:text-[#5f7371]" placeholder="Mesajı buraya yapıştır" autoComplete="off" autoCapitalize="off" spellCheck={false} value="" onChange={(e) => al(e.target.value)} />
      </label>
      {yanlis && <Msg tone="error">Bu metinde giriş bağlantısı yok. WhatsApp mesajının tamamını kopyala.</Msg>}
    </div></Top>
    <main className="flex-1 px-4 py-5"><HowTo /></main>
  </>);
}

/** Sunucusuz gösterim: panodaki plakayla girilir, kayıt telefonda kalır */
function DemoGovde() {
  const people = useKmPeople();
  useKuryeInstallable(!!people);
  const [who, setWho] = useState<string | null>(() => localStorage.getItem(WHO_KEY));
  const choose = (w: string | null) => { if (w) localStorage.setItem(WHO_KEY, w); else localStorage.removeItem(WHO_KEY); setWho(w); };
  const person = who ? people?.byWho.get(who) : undefined;
  if (!people) return <><Top /><Loading /></>;
  if (person) return <Home key={person.who} person={person} onExit={() => choose(null)} />;
  return <Login onSubmit={(plate) => {
    const p = people.list.find((x) => plateKey(x.plate) !== '' && plateKey(x.plate) === plateKey(plate));
    if (!p) throw new Error('Bu plaka kayıtlı değil. Kontrol et, doğruysa sorumluna haber ver.');
    choose(p.who);
  }} />;
}

/** Petrol üst bölüm: ad, varsa çıkış düğmesi ve ekranın ana bilgisi */
function Top({ onExit, children }: { onExit?: () => void; children?: React.ReactNode }) {
  return (
    <header className="bg-brand px-4 pb-5 pt-[max(14px,env(safe-area-inset-top))] text-white">
      <div className="flex min-h-11 items-center gap-2">
        <Wordmark className="text-[22px]" />
        <span className="ml-auto text-xs text-white/80">{!SUNUCU && 'Deneme sürümü'}</span>
        {onExit && <button onClick={onExit} className="-mr-2 grid size-11 place-items-center rounded-full active:bg-white/15" aria-label="Çıkış yap"><LogOut size={20} /></button>}
      </div>
      {children}
    </header>
  );
}

/** Plaka görünümü: solda mavi TR şeridi */
const Plate = ({ children, big }: { children: React.ReactNode; big?: boolean }) => (
  <span className={clsx('flex items-stretch overflow-hidden bg-white font-display font-semibold text-ink', big ? 'h-16 w-full rounded-xl' : 'h-7 shrink-0 rounded-md text-base')}>
    <span className={clsx('flex items-end justify-center bg-[#0a3d91] text-white', big ? 'w-9 pb-1.5 text-sm' : 'w-5 pb-0.5 text-[10px]')} aria-hidden>TR</span>
    {children}
  </span>
);

const CTA = 'flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-sari text-lg font-semibold text-ink transition-colors active:brightness-95';
const OFF = 'disabled:bg-(--kurye-pasif) disabled:text-mute';

/** Taşımacı plakasını yazarak girer; başka taşımacıların adı ya da plakası gösterilmez */
function Login({ onSubmit }: { onSubmit: (plate: string) => void }) {
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    try { onSubmit(q); } catch (err) { setError((err as Error).message); }
  };
  return (<>
    <Top><form onSubmit={submit} className="mt-4">
      <h1 className="text-[32px] font-semibold leading-tight">Kontağı aç, göstergeyi çek.</h1>
      <p className="mb-4 mt-1 text-white/85">Başlamak için aracının plakasını yaz.</p>
      <Plate big><input className="min-w-0 flex-1 bg-transparent text-center text-[30px] tracking-wider outline-none placeholder:text-[#8a9997]" aria-label="Plaka" placeholder="34 ABC 123" autoComplete="off" autoCapitalize="characters" spellCheck={false}
        value={q} onChange={(e) => { setQ(e.target.value.trimStart().toUpperCase().replace(/İ/g, 'I')); setError(''); }} /></Plate>
      {error && <Msg tone="error">{error}</Msg>}
      <button disabled={!q.trim()} className={clsx(CTA, 'mt-3 disabled:bg-white/20 disabled:text-white/80')}>Devam et</button>
    </form></Top>
    <main className="flex-1 px-4 py-5"><HowTo /></main>
  </>);
}

const STEPS = [
  SUNUCU ? { icon: Link, title: 'Bağlantına dokun', text: 'WhatsApp’tan gelen bağlantı seni içeri alır. Bir kez yeterli.' }
    : { icon: Keyboard, title: 'Plakanı yaz', text: 'Aracının plakasıyla giriş yap.' },
  { icon: Camera, title: 'Göstergeyi çek', text: 'Kontağı aç, KM rakamlarını yakından ve net çek.' },
  { icon: Play, title: 'KM’yi kontrol et, slotu başlat', text: 'KM fotoğraftan okunur. Yanlışsa düzelt.' },
  { icon: Square, title: 'İş bitince tekrar çek', text: 'Bitiş KM’sini de aynı şekilde gir, slotu kapat.' },
];

/** Giriş ekranındaki kısa kullanım adımları */
function HowTo() {
  return (
    <section aria-label="Nasıl kullanılır">
      <h2 className="mb-3 text-xl font-semibold">Nasıl kullanılır?</h2>
      <ol>
        {STEPS.map((s, i) => (
          <li key={s.title} className="relative flex gap-3 pb-3 last:pb-0">
            {i < STEPS.length - 1 && <span className="absolute bottom-0 left-[17px] top-9 border-l-2 border-dashed border-brand/35" aria-hidden />}
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-ink text-white" aria-hidden><s.icon size={18} /></span>
            <span className="min-w-0"><b className="block font-semibold">{i + 1}. {s.title}</b><span className="block text-sm leading-snug text-mute">{s.text}</span></span>
          </li>
        ))}
      </ol>
      <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900"><AlertTriangle size={16} className="mt-0.5 shrink-0" />Yalnızca kendi aracının göstergesini çek. Başka aracın KM’si kabul edilmez.</p>
    </section>
  );
}

/** Ana ekrana ekleme düğmesi ve adımları */
function InstallCard() {
  const prompt = useInstallPrompt();
  // iPhone'da kişisel kod alınınca sayfa yeniden açılır ve adımlar kaldığı yerden görünür
  const [open, setOpen] = useState(() => new URLSearchParams(window.location.search).has('ekle'));
  const [error, setError] = useState(false);
  const ekle = async () => {
    if (prompt) { prompt(); return; }
    setError(false);
    try { if (await kurulumaHazirla()) setOpen(true); } catch { setError(true); }
  };
  return (<>
    {error && <Msg tone="error">Hazırlanamadı. İnternetini kontrol edip yeniden dene.</Msg>}
    <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-3">
      <img src={`${import.meta.env.BASE_URL}kurye-icon-192.png`} alt="" className="size-11 shrink-0 rounded-[10px]" />
      <div className="min-w-0 flex-1 text-sm"><b className="block font-semibold">Uygulama gibi kullan</b><span className="text-xs text-mute">Ana ekrandan tam ekran açılır.</span></div>
      <button className="btn h-11 bg-brand text-white hover:bg-brand-600" onClick={() => void ekle()}><SquarePlus size={16} />Ekle</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Ana ekrana ekle">
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          {IS_IOS ? <>
            <li>Tarayıcının <b>Paylaş</b> düğmesine dokun (kare içinde yukarı ok).</li>
            <li>Listeyi kaydırıp <b>Ana Ekrana Ekle</b> satırını seç.</li>
            <li><b>Web uygulaması olarak aç</b> seçeneği görünüyorsa açık bırak, <b>Ekle</b>ye dokun.</li>
          </> : <>
            <li>Bu sayfayı <b>Chrome</b> ile aç ve sağ üstteki <b>üç nokta</b> menüsüne dokun.</li>
            <li><b>Ana ekrana ekle</b> ya da <b>Uygulamayı yükle</b> satırını seç.</li>
            <li><b>Yükle</b> düğmesiyle onayla.</li>
          </>}
        </ol>
      </Modal>
    </div>
  </>);
}

/** Kayıtların sunucuya ulaşıp ulaşmadığı ve kabul edilmeyen giriş */
function GonderimDurumu() {
  const { kuyruk, ret } = useBaglanti();
  const { suruyor, cevrimdisi } = useGonderim();
  if (!SUNUCU) return null;
  return <>
    {ret && (
      <div role="alert" className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
        <b className="font-semibold">{ret.phase === 'start' ? 'Başlangıç' : 'Bitiş'} KM kabul edilmedi.</b> {ret.error}
        <button className="block min-h-11 font-semibold underline" onClick={() => useBaglanti.setState({ ret: null })}>Tamam</button>
      </div>
    )}
    {kuyruk.length > 0 && (
      <p role="status" className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
        {suruyor ? <LoaderCircle size={16} className="mt-0.5 shrink-0 animate-spin" /> : <CloudUpload size={16} className="mt-0.5 shrink-0" />}
        <span>{suruyor && !cevrimdisi ? 'KM’n gönderiliyor…' : `İnternet yok, ${kuyruk.length} kaydın telefonda bekliyor. Bağlantı gelince uygulama açıkken kendiliğinden gönderilir.`}</span>
      </p>
    )}
  </>;
}

function Home({ person, onExit, uyari }: { person: Kisi; onExit: () => void; uyari?: string }) {
  const app = useKmStore((s) => s.records);
  // Yalnızca gerçekten girilen KM'ler; gösterim için üretilmiş örnek geçmiş kurallara karışmaz
  const all = useMemo(() => Object.values(app).filter((r) => r.source === 'uygulama'), [app]);
  const [fixing, setFixing] = useState<Phase | null>(null);
  const today = todayIst();
  const yesterday = new Date(new Date(today + 'T12:00:00').getTime() - 864e5).toISOString().slice(0, 10);
  /** Akşam ekibinin gece yarısını geçen slotu: dünkü açık slot bugün de kapatılabilir */
  const openYesterday = person.shift === 'aksam' ? all.find((r) => r.who === person.who && r.date === yesterday && r.startKm != null && r.endKm == null) : undefined;
  const todayRec = all.find((r) => r.who === person.who && r.date === today);
  const rec = todayRec?.startKm != null ? todayRec : openYesterday ?? todayRec;
  const prev = lastKm(all, person.who, person.plate, rec?.date ?? today);
  const state = !rec?.startKm ? 'bekliyor' : rec.endKm == null ? 'acik' : 'bitti';

  const hero = state === 'bekliyor' ? { km: prev?.km, label: prev ? `Aracın son KM'si, ${fmtDate(prev.date)}` : 'İlk kaydın burada görünecek' }
    : state === 'acik' ? { km: rec!.startKm, label: 'Başlangıç KM' }
    : { km: rec!.endKm! - rec!.startKm!, label: 'Slot kapatıldı. Bu slotta yaptığın yol' };

  return (<>
    <Top onExit={onExit}>
      <div className="mt-2 flex items-center gap-3">
        <div className="min-w-0 flex-1"><div className="truncate text-lg font-semibold leading-tight">{person.fullName}</div>
          <div className="truncate text-sm text-white/85">{[person.shift && SHIFT_LABEL[person.shift], person.region.replace(/ Bölgesi$/, '')].filter(Boolean).join(', ')}</div></div>
        {person.plate && <Plate><span className="px-2 leading-7">{person.plate}</span></Plate>}
      </div>
      <div className="mt-5 text-center">
        <Sayac km={hero.km} className="text-[52px] max-[350px]:text-[44px]" />
        <p className="mt-2 text-sm text-white/90">{hero.label}</p>
      </div>
    </Top>
    <main className="flex-1 px-4 py-5">
      {uyari && <div className="mb-3"><Msg tone="warn">{uyari}</Msg></div>}
      <GonderimDurumu />
      {person.shift && <IzinTakvimi shift={person.shift} today={today} />}
      <section>
        <div className="flex items-baseline gap-2">
          <h2 className="mr-auto text-xl font-semibold">Bugünkü slot</h2>
          <span className="text-sm text-mute">{fmtDate(rec?.date ?? today)}</span>
        </div>
        <Route state={state} rec={rec} />

        {fixing ? <>
          <div className="mt-3 flex items-center rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span className="mr-auto">{fixing === 'start' ? 'Başlangıç' : 'Bitiş'} KM düzeltiliyor. Yeniden fotoğraf çek.</span>
            <button className="min-h-11 px-2 font-semibold underline" onClick={() => setFixing(null)}>Vazgeç</button>
          </div>
          <KmForm key={`fix-${fixing}`} phase={fixing} fix person={person} all={all} rec={rec} prev={prev} onDone={() => setFixing(null)} />
        </> : <>
          {state === 'bekliyor' && <KmForm key="start" phase="start" person={person} all={all} rec={rec} prev={prev} />}
          {state === 'acik' && <>
            <FixButton onClick={() => setFixing('start')}>Başlangıç KM yanlış, düzelt</FixButton>
            <KmForm key="end" phase="end" person={person} all={all} rec={rec} />
          </>}
          {state === 'bitti' && <>
            <FixButton onClick={() => setFixing('end')}>Bitiş KM yanlış, düzelt</FixButton>
          </>}
        </>}
        <Kvkk who={person.who} />
        <Hatirlatma />
      </section>
    </main>
  </>);
}

const FixButton = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick} className="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 text-sm font-medium text-brand"><Pencil size={14} />{children}</button>
);

/** Slotun yolu: başlangıç, yolda, bitiş */
function Route({ state, rec }: { state: 'bekliyor' | 'acik' | 'bitti'; rec?: KmRecord }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const until = state === 'bitti' && rec?.endAt ? new Date(rec.endAt).getTime() : now;
  const mins = rec?.startAt ? Math.max(0, Math.round((until - new Date(rec.startAt).getTime()) / 60000)) : null;
  const end = (label: string, km: number | null | undefined, at: string | undefined, right?: boolean) => (
    <div className={clsx('min-w-0', right && 'text-right')}>
      <div className="text-sm font-semibold">{label}</div>
      <div className={clsx('font-display text-xl font-semibold tabular-nums', km == null && 'text-mute')}>{km == null ? 'Bekliyor' : fmtKm(km)}</div>
      <div className="min-h-5 text-sm text-mute">{km != null && fmtTime(at)}</div>
    </div>
  );
  const pin = (on: boolean) => <span className={clsx('size-3.5 shrink-0 rounded-full border-[3px]', on ? 'border-brand bg-brand' : 'border-brand/40 bg-canvas')} />;
  return (
    <div className="mt-3">
      <div className="flex items-center gap-1.5" aria-hidden>
        {pin(state !== 'bekliyor')}
        <span className={clsx('flex-1 border-t-[3px]', state === 'bitti' ? 'border-brand' : 'border-dashed', state === 'acik' ? 'border-brand' : state === 'bekliyor' && 'border-brand/30')} />
        {state !== 'bekliyor' && mins != null && <>
          <span className="flex items-center gap-1 text-sm font-medium text-brand"><Clock size={14} />{Math.floor(mins / 60)} sa {mins % 60} dk</span>
          <span className={clsx('flex-1 border-t-[3px]', state === 'bitti' ? 'border-brand' : 'border-dashed border-brand/30')} />
        </>}
        {pin(state === 'bitti')}
      </div>
      <div className="mt-1.5 flex justify-between gap-3">{end('Başlangıç', rec?.startKm, rec?.startAt)}{end('Bitiş', rec?.endKm, rec?.endAt, true)}</div>
    </div>
  );
}

type Ocr = 'okunuyor' | 'okunamadi' | OdoPick | null;

function KmForm({ phase, person, all, rec, prev, fix, onDone }: {
  phase: Phase; person: Kisi; all: KmRecord[]; rec?: KmRecord; prev?: { km: number; date: string }; fix?: boolean; onDone?: () => void;
}) {
  const upsert = useKmStore((s) => s.upsert);
  const today = todayIst();
  const [photo, setPhoto] = useState<string | null>(null);
  const [raw, setRaw] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ocr, setOcr] = useState<Ocr>(null);
  const [photos, setPhotos] = useState(0);
  const shot = useRef(0);
  const typed = useRef(false);
  const kmRef = useRef<HTMLLIElement>(null);
  // Okuma bitince sonuç (KM ya da ret nedeni) fotoğrafın altında kalmasın
  useEffect(() => { if (ocr && ocr !== 'okunuyor') kmRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [ocr]);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Fotoğrafın çekildiği an ve yer; konum arka planda bulunur, onay beklemez */
  const an = useRef<{ at: Date; yer: Promise<Konum> } | null>(null);
  const km = raw ? Number(raw) : null;
  const read = ocr && typeof ocr === 'object' ? ocr : null;
  const date = rec?.date ?? today;
  const rule = (v: number) => (phase === 'start' ? checkStart(all, person.who, person.plate, date, v) : checkEnd(all, rec!, v));
  const match = km == null || !photo || !ocr || ocr === 'okunuyor' ? null : matchPhoto(km, read, !!read && rule(read.km).ok, photos);
  const edited = !!match?.edited;
  const byRule = km == null ? null : rule(km);
  const check: KmCheck | null = !byRule?.ok || !match ? byRule
    : !match.ok ? { ok: false, error: match.error, needNote: false }
    : match.unverified && km !== read?.km ? { ...byRule, warn: byRule.warn ?? 'KM fotoğrafla doğrulanamadı, sorumlun kontrol edecek. Nedenini kısaca yaz.', needNote: true } : byRule;
  const rejected = !!read && km === read.km && !check?.ok;
  const missing = !photo ? 'Kilometre göstergesinin fotoğrafını çek.' : ocr === 'okunuyor' ? 'Fotoğraf okunuyor…' : km == null ? `${phase === 'start' ? 'Başlangıç' : 'Bitiş'} KM'ni yaz.` : check && !check.ok ? check.error : check?.needNote && note.trim().length < 5 ? 'Açıklama yaz (en az 5 harf).' : null;
  const label = fix ? 'KM’yi düzelt' : phase === 'start' ? 'Slot başlat' : 'Slot bitir';

  const oku = async (url: string) => {
    const { readOdometer } = await loadOdo();
    const son = phase === 'start' ? prev?.km ?? null : rec?.startKm ?? null;
    const gap = phase === 'start' && prev ? maxGap(prev.date, date) : RULES.maxSlot;
    return readOdometer(url, son, gap);
  };

  /** Telefonun kendi kamerası: dokunarak odaklama, yakın çekim ve flaş tarayıcı kamerasında her telefonda yok */
  const kameraAc = () => fileRef.current?.click();

  const onFile = async (f?: Blob) => {
    if (!f) return;
    an.current = { at: new Date(), yer: onayOku('konum', person.who, metinSurumu(useBaglanti.getState().sorumlu?.unvan))?.izin ? konumAl() : Promise.resolve('izinsiz') };
    const n = ++shot.current;   // yeni fotoğraf çekilirse eski okumanın sonucu kullanılmaz
    const url = URL.createObjectURL(f);
    setBusy(true); setRaw(''); setNote(''); typed.current = false;
    try {
      setPhoto(await compressImage(f));
      setOcr('okunuyor');
      const r = await oku(url).catch(() => null);
      if (n !== shot.current) return;
      setOcr(r ?? 'okunamadi');
      setPhotos((x) => x + 1);
      if (r && !typed.current) setRaw(String(r.km));
    } catch { setPhoto(null); } finally { URL.revokeObjectURL(url); setBusy(false); }
  };

  const commit = async () => {
    const key = rec?.key ?? `${person.who}|${today}`;
    const photoKey = `${key}|${phase}`;
    const yer = (await an.current?.yer) ?? 'alinamadi';
    const saat = (an.current?.at ?? new Date()).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'medium' });
    await savePhoto(photoKey, await damgala(photo!, [[person.plate, saat].filter(Boolean).join('   '), konumYazi(yer)]));
    const now = new Date().toISOString();
    const base: KmRecord = rec ?? { key, who: person.who, date: today, plate: person.plate, startKm: null, endKm: null, source: 'uygulama' };
    upsert(phase === 'start'
      ? { ...base, source: 'uygulama', izin: false, startKm: km, startAt: (fix && base.startAt) || now, startPhoto: photoKey, startNote: note.trim() || undefined, startEdited: edited || fix, startUnverified: match?.unverified, startPlace: (fix && base.startPlace) || yer }
      : { ...base, source: 'uygulama', endKm: km, endAt: (fix && base.endAt) || now, endPhoto: photoKey, endNote: note.trim() || undefined, endEdited: edited || fix, endUnverified: match?.unverified, endPlace: (fix && base.endPlace) || yer });
    if (SUNUCU) kuyrugaEkle(key, phase);
    setConfirm(false);
    onDone?.();
  };

  return (
    <div className="mt-4 space-y-3">
      <ol className="space-y-3">
        <li>
          <div className="mb-1.5 flex items-center gap-2 font-semibold"><Step n={1} done={!!photo && !rejected} />Kilometre fotoğrafı</div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
          {photo ? (
            <div className="relative overflow-hidden rounded-xl border border-line">
              <img src={photo} alt="Kilometre fotoğrafı" className="max-h-72 w-full bg-ink object-contain" />
              <button onClick={kameraAc} className="absolute bottom-2 right-2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white">Yeniden çek</button>
            </div>
          ) : (
            <button onClick={kameraAc} disabled={busy}
              className="grid w-full place-items-center gap-1 rounded-xl bg-ink py-7 text-white active:bg-ink/90">
              <Camera size={32} className="text-sari" /><span className="text-lg font-semibold">{busy ? 'Hazırlanıyor…' : 'Göstergenin fotoğrafını çek'}</span>
              <span className="px-4 text-sm text-white/80">Rakamlara dokunup odakla, bulanıksa biraz uzaklaş</span>
            </button>
          )}
        </li>
        <li ref={kmRef}>
          <div className="mb-1.5 flex items-center gap-2 font-semibold"><Step n={2} done={!!check?.ok} />{phase === 'start' ? 'Başlangıç' : 'Bitiş'} KM</div>
          <div className="relative">
            <Gauge size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <input inputMode="numeric" pattern="[0-9]*" autoComplete="off" placeholder="örn. 245465"
              className={clsx('input h-16 w-full rounded-xl pl-10 font-display text-[32px] font-semibold tabular-nums tracking-wider', check && !check.ok && 'border-red-400 focus:border-red-500')}
              value={raw} onChange={(e) => { typed.current = true; setRaw(e.target.value.replace(/\D/g, '').slice(0, 7)); }} />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-mute">km</span>
          </div>
          {photo && <OcrStatus ocr={ocr} typed={km} photos={photos} rejected={rejected} />}
          <div className="mt-1 text-sm text-mute">
            {phase === 'start'
              ? prev ? <>Aracın son KM'si: <b className="text-ink">{fmtKm(prev.km)}</b> ({fmtDate(prev.date)})</> : 'Bu araç için ilk kayıt.'
              : <>Başlangıç: <b className="text-ink">{fmtKm(rec?.startKm)}</b>{km != null && rec?.startKm != null && km > rec.startKm && check?.ok && <> · Bugün: <b className="text-ink">{fmtKm(km - rec.startKm)} km</b></>}</>}
          </div>
          {check?.error && <Msg tone="error">{check.error}</Msg>}
          {check?.info && <p className="mt-1 text-sm text-mute">{check.info}</p>}
          {check?.warn && <Msg tone="warn">{check.warn}</Msg>}
        </li>
        {check?.needNote && (
          <li>
            <div className="mb-1.5 flex items-center gap-2 font-semibold"><Step n={3} done={note.trim().length >= 5} />Açıklama</div>
            <textarea className="input h-20 w-full py-2 text-base" placeholder="örn. Servise gittim, araç değişti…" value={note} onChange={(e) => setNote(e.target.value)} />
          </li>
        )}
      </ol>
      <button disabled={!!missing} onClick={() => setConfirm(true)}
        className={clsx(CTA, OFF, phase === 'end' && 'bg-ink text-white')}>
        {phase === 'start' ? <Play size={18} /> : <Square size={16} />}{label}
      </button>
      {missing && missing !== check?.error && <p className="text-center text-sm text-mute">{missing}</p>}
      {confirm && <ConfirmSheet retype={!read?.sure || edited} km={km!} photo={photo!} label={label} onCancel={() => setConfirm(false)} onOk={commit} />}
    </div>
  );
}

function OcrStatus({ ocr, typed, photos, rejected }: { ocr: Ocr; typed: number | null; photos: number; rejected: boolean }) {
  if (!ocr) return null;
  if (ocr === 'okunuyor') return <p role="status" className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-brand"><LoaderCircle size={14} className="animate-spin" />Fotoğraftaki KM okunuyor… İlk kullanımda biraz sürebilir.</p>;
  if (ocr === 'okunamadi') return <Msg tone="warn">{photos < 2 ? 'KM fotoğraftan okunamadı. Rakamlara dokunup odakla, bulanıksa biraz uzaklaşıp yeniden çek.' : 'KM yine okunamadı. Elle yazabilirsin; kayıt sorumlunun kontrolüne düşer.'}</Msg>;
  if (rejected) return null;   // nedeni kural mesajında yazıyor
  if (typed !== ocr.km) return <p className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-amber-800"><Pencil size={14} />Fotoğraftan okunan: {fmtKm(ocr.km)}. Elle değiştirdin.</p>;
  if (!ocr.sure) return <Msg tone="warn">Fotoğraftan okundu ama net değil. Rakamları tek tek kontrol et.</Msg>;
  return <p role="status" className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-green-800"><ScanLine size={14} />Fotoğraftan okundu. Yanlışsa düzelt.</p>;
}

/** Son onay. KM fotoğraftan net okunmadıysa ya da elle değiştirildiyse ikinci kez yazdırılır: yanlış tuşlamayı yakalar */
function ConfirmSheet({ retype, km, photo, label, onCancel, onOk }: { retype: boolean; km: number; photo: string; label: string; onCancel: () => void; onOk: () => Promise<void> }) {
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const match = !retype || Number(again) === km;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal aria-label="KM onayı">
      <div className="w-full max-w-[430px] rounded-t-3xl bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center"><h3 className="mr-auto text-lg font-semibold">KM'ni onayla</h3><button onClick={onCancel} className="rounded-full p-1.5 hover:bg-brand-50" aria-label="Vazgeç"><X size={18} /></button></div>
        <img src={photo} alt="" className="mb-3 max-h-[42dvh] w-full rounded-xl bg-ink object-contain" />
        {retype ? <>
        <p className="text-sm text-mute">Fotoğraftaki rakamlara bakarak KM'ni bir kez daha yaz.</p>
        <input autoFocus inputMode="numeric" pattern="[0-9]*" className={clsx('input mt-2 h-14 w-full text-center font-display text-2xl tabular-nums tracking-wider', again && !match && 'border-red-400')}
          value={again} onChange={(e) => setAgain(e.target.value.replace(/\D/g, '').slice(0, 7))} placeholder="KM'yi tekrar yaz" />
        {again.length >= String(km).length && !match && <Msg tone="error">İki giriş aynı değil. Fotoğrafa bakıp kontrol et.</Msg>}
        </> : (
          <div className="text-center"><p className="text-sm text-mute">Fotoğraftaki KM bu mu?</p><Sayac still km={km} className="mt-2 text-[44px]" /></div>
        )}
        <button disabled={!match || busy} onClick={async () => { setBusy(true); try { await onOk(); } finally { setBusy(false); } }}
          className={clsx(CTA, OFF, 'mt-4')}>
          <Check size={18} />{retype ? `${fmtKm(km)} km` : 'Evet'}, {label.toLocaleLowerCase('tr-TR')}
        </button>
      </div>
    </div>
  );
}

function Step({ n, done }: { n: number; done: boolean }) {
  return <span className={clsx('grid size-6 place-items-center rounded-md text-xs font-semibold', done ? 'bg-green-700 text-white' : 'bg-ink text-white')}>{done ? <Check size={12} /> : n}</span>;
}

function Msg({ tone, children }: { tone: 'error' | 'warn'; children: React.ReactNode }) {
  return (
    <div className={clsx('mt-2 flex items-start gap-1.5 rounded-lg px-3 py-2 text-sm', tone === 'error' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900')}>
      <AlertTriangle size={14} className="mt-0.5 shrink-0" />{children}
    </div>
  );
}
