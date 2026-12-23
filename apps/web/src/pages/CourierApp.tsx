import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, Camera, Check, Clock, Gauge, Keyboard, LoaderCircle, LogOut, Pencil, Play, ScanLine, Square, SquarePlus, X } from 'lucide-react';
import { SHIFT_LABEL } from '@tms/shared';
import { useKmPeople, type KmPerson } from '../api/km';
import {
  checkEnd, checkStart, compressImage, fmtDate, fmtKm, fmtTime, lastKm, matchPhoto, maxGap, plateKey, RULES, savePhoto, todayIst, useKmStore,
  type Check as KmCheck, type KmRecord, type Phase,
} from '../lib/km';
import type { OdoPick } from '../lib/odoPick';
import { IS_IOS, KURYE_APP, useInstallPrompt, useKmResume, useKuryeInstallable, workerReady } from '../lib/kuryeApp';
import { Avatar, Loading, Modal } from '../components/ui';

/** OCR yalnızca bu ekranda, ayrı parça olarak yüklenir */
const loadOdo = () => import('../lib/odo');
const WHO_KEY = 'tms.kurye.kim';

/** Taşımacının telefonda kullandığı tek ekran: yalnızca kendi KM girişi. KM listesi ve diğer taşımacılar burada görünmez. */
export function CourierApp() {
  const people = useKmPeople();
  useKuryeInstallable(!!people);
  useKmResume();
  useEffect(() => { document.title = 'KM Girişi'; void workerReady().then(loadOdo).then((o) => o.warmUpOdo()).catch(() => {}); }, []);
  const [who, setWho] = useState<string | null>(() => localStorage.getItem(WHO_KEY));
  const choose = (w: string | null) => { if (w) localStorage.setItem(WHO_KEY, w); else localStorage.removeItem(WHO_KEY); setWho(w); };
  const person = who ? people?.byWho.get(who) : undefined;

  return (
    <div className="min-h-dvh bg-[#ececf1] sm:py-6">
      <div className="mx-auto flex min-h-dvh max-w-[430px] flex-col bg-canvas shadow-xl sm:min-h-[820px] sm:overflow-hidden sm:rounded-[28px] sm:border sm:border-line">
        <header className="bg-brand px-4 pb-4 pt-[max(14px,env(safe-area-inset-top))] text-white">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-white px-1.5 py-0.5 text-sm font-black tracking-tight text-brand">hepsiJET</span>
            <span className="text-sm font-semibold">Kurye</span>
            <span className="ml-auto rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-medium">Prototip</span>
            {person && <button onClick={() => choose(null)} className="rounded-full p-1.5 hover:bg-white/20" aria-label="Çıkış yap"><LogOut size={18} /></button>}
          </div>
          {person && (
            <div className="mt-3 flex items-center gap-3">
              <Avatar name={person.fullName} color="#562898" size={42} />
              <div className="min-w-0">
                <div className="truncate font-semibold">{person.fullName}</div>
                <div className="text-xs text-white/85">{person.plate || 'Plaka yok'} · {person.shift ? SHIFT_LABEL[person.shift] : '—'} · {person.region.replace(/ Bölgesi$/, '')}</div>
              </div>
            </div>
          )}
        </header>
        <main className="flex-1 px-4 py-4">
          {!people ? <Loading /> : person ? <Home person={person} /> : <Login people={people.list} onPick={choose} />}
          {!KURYE_APP && <InstallCard />}
        </main>
      </div>
    </div>
  );
}

/** Taşımacı plakasını yazarak girer; başka taşımacıların adı ya da plakası gösterilmez */
function Login({ people, onPick }: { people: KmPerson[]; onPick: (who: string) => void }) {
  const [q, setQ] = useState('');
  const [error, setError] = useState(false);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const p = people.find((x) => plateKey(x.plate) !== '' && plateKey(x.plate) === plateKey(q));
    if (p) onPick(p.who); else setError(true);
  };
  return (<>
    <form onSubmit={submit} className="rounded-2xl border border-line bg-white p-4">
      <h1 className="text-lg font-semibold">Giriş</h1>
      <p className="mb-3 text-sm text-mute">Aracının plakasını yaz.</p>
      <input className="input h-14 w-full text-center font-display text-2xl tracking-wider" aria-label="Plaka" placeholder="34 ABC 123" autoComplete="off" autoCapitalize="characters" spellCheck={false}
        value={q} onChange={(e) => { setQ(e.target.value.trimStart().toUpperCase().replace(/İ/g, 'I')); setError(false); }} />
      {error && <Msg tone="error">Bu plaka kayıtlı değil. Kontrol et, doğruysa sorumluna haber ver.</Msg>}
      <button disabled={!q.trim()} className="mt-3 flex h-14 w-full items-center justify-center rounded-2xl bg-brand text-base font-semibold text-white active:bg-brand-600 disabled:bg-[#c9c3d1]">Devam et</button>
    </form>
    <HowTo />
  </>);
}

const STEPS = [
  { icon: Keyboard, title: 'Plakanı yaz', text: 'Aracının plakasıyla giriş yap.' },
  { icon: Camera, title: 'Göstergeyi çek', text: 'Kontağı aç, KM rakamlarını yakından ve net çek.' },
  { icon: Play, title: 'KM’yi kontrol et, slotu başlat', text: 'KM fotoğraftan okunur. Yanlışsa düzelt.' },
  { icon: Square, title: 'İş bitince tekrar çek', text: 'Bitiş KM’sini de aynı şekilde gir, slotu kapat.' },
];

/** Giriş ekranındaki kısa kullanım adımları */
function HowTo() {
  return (
    <section className="mt-4 px-1" aria-label="Nasıl kullanılır">
      <h2 className="mb-2 text-sm font-semibold text-mute">Nasıl kullanılır?</h2>
      <ol>
        {STEPS.map((s, i) => (
          <li key={s.title} className="relative flex gap-3 pb-3 last:pb-0">
            {i < STEPS.length - 1 && <span className="absolute bottom-0 left-[17px] top-9 w-0.5 bg-brand/20" aria-hidden />}
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand" aria-hidden><s.icon size={18} /></span>
            <span className="min-w-0"><b className="block text-sm font-semibold">{i + 1}. {s.title}</b><span className="block text-[13px] leading-snug text-mute">{s.text}</span></span>
          </li>
        ))}
      </ol>
      <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900"><AlertTriangle size={16} className="mt-0.5 shrink-0" />Yalnızca kendi aracının göstergesini çek. Başka aracın KM’si kabul edilmez.</p>
    </section>
  );
}

/** Ana ekrana ekleme düğmesi ve adımları */
function InstallCard() {
  const prompt = useInstallPrompt();
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-3 mt-4">
      <img src={`${import.meta.env.BASE_URL}km-icon-192.png`} alt="" className="size-11 shrink-0" />
      <div className="min-w-0 flex-1 text-sm"><b className="block font-semibold">Uygulama gibi kullan</b><span className="text-xs text-mute">Ana ekrandan tam ekran açılır.</span></div>
      <button className="btn-primary h-11" onClick={() => (prompt ? prompt() : setOpen(true))}><SquarePlus size={16} />Ekle</button>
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
  );
}

function Home({ person }: { person: KmPerson }) {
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

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-white p-4">
        <div className="flex items-center gap-2">
          <h2 className="mr-auto font-semibold">Bugünkü slot</h2>
          <span className="text-xs text-mute">{fmtDate(rec?.date ?? today)}</span>
          <span className={clsx('chip', state === 'bekliyor' && 'bg-plum-50 text-plum', state === 'acik' && 'bg-green-100 text-green-800', state === 'bitti' && 'bg-ink text-white')}>
            {state === 'bekliyor' ? 'Başlamadı' : state === 'acik' ? 'Slot açık' : 'Tamamlandı'}
          </span>
        </div>

        {fixing ? <>
          <div className="mt-3 flex items-center rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span className="mr-auto">{fixing === 'start' ? 'Başlangıç' : 'Bitiş'} KM düzeltiliyor. Yeniden fotoğraf çek.</span>
            <button className="min-h-11 px-2 font-semibold underline" onClick={() => setFixing(null)}>Vazgeç</button>
          </div>
          <KmForm key={`fix-${fixing}`} phase={fixing} fix person={person} all={all} rec={rec} prev={prev} onDone={() => setFixing(null)} />
        </> : <>
          {state === 'bekliyor' && <KmForm key="start" phase="start" person={person} all={all} rec={rec} prev={prev} />}
          {state === 'acik' && <>
            <Summary rec={rec!} />
            <FixButton onClick={() => setFixing('start')}>Başlangıç KM yanlış, düzelt</FixButton>
            <KmForm key="end" phase="end" person={person} all={all} rec={rec} />
          </>}
          {state === 'bitti' && <>
            <Done rec={rec!} />
            <FixButton onClick={() => setFixing('end')}>Bitiş KM yanlış, düzelt</FixButton>
          </>}
        </>}
      </section>
    </div>
  );
}

const FixButton = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick} className="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 text-sm font-medium text-plum"><Pencil size={14} />{children}</button>
);

function Summary({ rec }: { rec: KmRecord }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const mins = rec.startAt ? Math.max(0, Math.round((now - new Date(rec.startAt).getTime()) / 60000)) : null;
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
      <div className="rounded-xl bg-canvas p-3"><div className="text-xs text-mute">Başlangıç KM</div><div className="font-display text-lg font-semibold tabular-nums">{fmtKm(rec.startKm)}</div></div>
      <div className="rounded-xl bg-canvas p-3"><div className="flex items-center gap-1 text-xs text-mute"><Clock size={12} />Başlama</div><div className="font-display text-lg font-semibold">{fmtTime(rec.startAt) || '—'}</div>{mins != null && <div className="text-[11px] text-mute">{Math.floor(mins / 60)} sa {mins % 60} dk önce</div>}</div>
    </div>
  );
}

function Done({ rec }: { rec: KmRecord }) {
  return (
    <div className="mt-3 space-y-3">
      <div className="grid place-items-center gap-1 rounded-xl bg-green-50 py-4 text-green-800">
        <Check size={28} /><b>Slot kapatıldı</b>
        <span className="font-display text-3xl font-semibold tabular-nums">{fmtKm((rec.endKm ?? 0) - (rec.startKm ?? 0))} km</span>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-xl bg-canvas p-3"><div className="text-xs text-mute">Başlangıç · {fmtTime(rec.startAt)}</div><div className="font-semibold tabular-nums">{fmtKm(rec.startKm)}</div></div>
        <div className="rounded-xl bg-canvas p-3"><div className="text-xs text-mute">Bitiş · {fmtTime(rec.endAt)}</div><div className="font-semibold tabular-nums">{fmtKm(rec.endKm)}</div></div>
      </div>
    </div>
  );
}

type Ocr = 'okunuyor' | 'okunamadi' | OdoPick | null;

function KmForm({ phase, person, all, rec, prev, fix, onDone }: {
  phase: Phase; person: KmPerson; all: KmRecord[]; rec?: KmRecord; prev?: { km: number; date: string }; fix?: boolean; onDone?: () => void;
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

  const onFile = async (f?: File) => {
    if (!f) return;
    const n = ++shot.current;   // yeni fotoğraf çekilirse eski okumanın sonucu kullanılmaz
    const url = URL.createObjectURL(f);
    setBusy(true); setRaw(''); setNote(''); typed.current = false;
    try {
      setPhoto(await compressImage(f));
      setOcr('okunuyor');
      const r = await loadOdo().then((o) => o.readOdometer(url, phase === 'start' ? prev?.km ?? null : rec?.startKm ?? null, phase === 'start' && prev ? maxGap(prev.date, date) : RULES.maxSlot)).catch(() => null);
      if (n !== shot.current) return;
      setOcr(r ?? 'okunamadi');
      setPhotos((x) => x + 1);
      if (r && !typed.current) setRaw(String(r.km));
    } catch { setPhoto(null); } finally { URL.revokeObjectURL(url); setBusy(false); }
  };

  const commit = async () => {
    const key = rec?.key ?? `${person.who}|${today}`;
    const photoKey = `${key}|${phase}`;
    await savePhoto(photoKey, photo!);
    const now = new Date().toISOString();
    const base: KmRecord = rec ?? { key, who: person.who, date: today, plate: person.plate, startKm: null, endKm: null, source: 'uygulama' };
    upsert(phase === 'start'
      ? { ...base, source: 'uygulama', izin: false, startKm: km, startAt: (fix && base.startAt) || now, startPhoto: photoKey, startNote: note.trim() || undefined, startEdited: edited || fix, startUnverified: match?.unverified }
      : { ...base, source: 'uygulama', endKm: km, endAt: (fix && base.endAt) || now, endPhoto: photoKey, endNote: note.trim() || undefined, endEdited: edited || fix, endUnverified: match?.unverified });
    setConfirm(false);
    onDone?.();
  };

  return (
    <div className="mt-4 space-y-3">
      <ol className="space-y-3">
        <li>
          <div className="mb-1.5 flex items-center gap-2 text-sm font-medium"><Step n={1} done={!!photo && !rejected} />Kilometre fotoğrafı</div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
          {photo ? (
            <div className="relative overflow-hidden rounded-xl border border-line">
              <img src={photo} alt="Kilometre fotoğrafı" className="max-h-72 w-full bg-ink object-contain" />
              <button onClick={() => fileRef.current?.click()} className="absolute bottom-2 right-2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white">Yeniden çek</button>
            </div>
          ) : (
            <button onClick={() => fileRef.current?.click()} disabled={busy}
              className="grid w-full place-items-center gap-1 rounded-xl border-2 border-dashed border-brand/40 bg-brand-50 py-6 text-brand active:bg-brand-50/60">
              <Camera size={28} /><span className="text-sm font-semibold">{busy ? 'Hazırlanıyor…' : 'Göstergenin fotoğrafını çek'}</span>
              <span className="text-[11px] text-mute">KM fotoğraftan otomatik okunur, yakından ve net çek</span>
            </button>
          )}
        </li>
        <li ref={kmRef}>
          <div className="mb-1.5 flex items-center gap-2 text-sm font-medium"><Step n={2} done={!!check?.ok} />{phase === 'start' ? 'Başlangıç' : 'Bitiş'} KM</div>
          <div className="relative">
            <Gauge size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <input inputMode="numeric" pattern="[0-9]*" autoComplete="off" placeholder="örn. 245465"
              className={clsx('input h-14 w-full pl-10 font-display text-2xl tabular-nums tracking-wider', check && !check.ok && 'border-red-400 focus:border-red-500')}
              value={raw} onChange={(e) => { typed.current = true; setRaw(e.target.value.replace(/\D/g, '').slice(0, 7)); }} />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-mute">km</span>
          </div>
          {photo && <OcrStatus ocr={ocr} typed={km} photos={photos} rejected={rejected} />}
          <div className="mt-1 text-xs text-mute">
            {phase === 'start'
              ? prev ? <>Aracın son KM'si: <b className="text-ink">{fmtKm(prev.km)}</b> ({fmtDate(prev.date)})</> : 'Bu araç için ilk kayıt.'
              : <>Başlangıç: <b className="text-ink">{fmtKm(rec?.startKm)}</b>{km != null && rec?.startKm != null && km > rec.startKm && <> · Bugün: <b className="text-ink">{fmtKm(km - rec.startKm)} km</b></>}</>}
          </div>
          {check?.error && <Msg tone="error">{check.error}</Msg>}
          {check?.info && <p className="mt-1 text-xs text-mute">{check.info}</p>}
          {check?.warn && <Msg tone="warn">{check.warn}</Msg>}
        </li>
        {check?.needNote && (
          <li>
            <div className="mb-1.5 flex items-center gap-2 text-sm font-medium"><Step n={3} done={note.trim().length >= 5} />Açıklama</div>
            <textarea className="input h-20 w-full py-2 text-base" placeholder="örn. Servise gittim, araç değişti…" value={note} onChange={(e) => setNote(e.target.value)} />
          </li>
        )}
      </ol>
      <button disabled={!!missing} onClick={() => setConfirm(true)}
        className={clsx('flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-semibold text-white transition-colors', phase === 'start' ? 'bg-brand active:bg-brand-600' : 'bg-plum active:bg-plum-700', 'disabled:bg-[#c9c3d1]')}>
        {phase === 'start' ? <Play size={18} /> : <Square size={16} />}{label}
      </button>
      {missing && <p className="text-center text-xs text-mute">{missing}</p>}
      {confirm && <ConfirmSheet retype={!read?.sure || edited} km={km!} photo={photo!} label={label} onCancel={() => setConfirm(false)} onOk={commit} />}
    </div>
  );
}

function OcrStatus({ ocr, typed, photos, rejected }: { ocr: Ocr; typed: number | null; photos: number; rejected: boolean }) {
  if (!ocr) return null;
  if (ocr === 'okunuyor') return <p role="status" className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-plum"><LoaderCircle size={14} className="animate-spin" />Fotoğraftaki KM okunuyor… İlk kullanımda biraz sürebilir.</p>;
  if (ocr === 'okunamadi') return <Msg tone="warn">{photos < 2 ? 'KM fotoğraftan okunamadı. Daha yakından yeniden çek.' : 'KM yine okunamadı. Elle yazabilirsin; kayıt sorumlunun kontrolüne düşer.'}</Msg>;
  if (rejected) return null;   // nedeni kural mesajında yazıyor
  if (typed !== ocr.km) return <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-800"><Pencil size={14} />Fotoğraftan okunan: {fmtKm(ocr.km)}. Elle değiştirdin.</p>;
  if (!ocr.sure) return <Msg tone="warn">Fotoğraftan okundu ama net değil. Rakamları tek tek kontrol et.</Msg>;
  return <p role="status" className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-green-700"><ScanLine size={14} />Fotoğraftan okundu. Yanlışsa düzelt.</p>;
}

/** Son onay. KM fotoğraftan net okunmadıysa ya da elle değiştirildiyse ikinci kez yazdırılır: yanlış tuşlamayı yakalar */
function ConfirmSheet({ retype, km, photo, label, onCancel, onOk }: { retype: boolean; km: number; photo: string; label: string; onCancel: () => void; onOk: () => Promise<void> }) {
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const match = !retype || Number(again) === km;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal aria-label="KM onayı">
      <div className="w-full max-w-[430px] rounded-t-3xl bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center"><h3 className="mr-auto text-lg font-semibold">KM'ni onayla</h3><button onClick={onCancel} className="rounded-full p-1.5 hover:bg-plum-50" aria-label="Vazgeç"><X size={18} /></button></div>
        <img src={photo} alt="" className="mb-3 max-h-[42dvh] w-full rounded-xl bg-ink object-contain" />
        {retype ? <>
        <p className="text-sm text-mute">Fotoğraftaki rakamlara bakarak KM'ni bir kez daha yaz.</p>
        <input autoFocus inputMode="numeric" pattern="[0-9]*" className={clsx('input mt-2 h-14 w-full text-center font-display text-2xl tabular-nums tracking-wider', again && !match && 'border-red-400')}
          value={again} onChange={(e) => setAgain(e.target.value.replace(/\D/g, '').slice(0, 7))} placeholder="KM'yi tekrar yaz" />
        {again.length >= String(km).length && !match && <Msg tone="error">İki giriş aynı değil. Fotoğrafa bakıp kontrol et.</Msg>}
        </> : (
          <div className="text-center"><p className="text-sm text-mute">Fotoğraftaki KM bu mu?</p><div className="font-display text-4xl font-semibold tabular-nums">{fmtKm(km)}</div></div>
        )}
        <button disabled={!match || busy} onClick={async () => { setBusy(true); try { await onOk(); } finally { setBusy(false); } }}
          className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-base font-semibold text-white disabled:bg-[#c9c3d1]">
          <Check size={18} />{retype ? `${fmtKm(km)} km` : 'Evet'}, {label.toLocaleLowerCase('tr-TR')}
        </button>
      </div>
    </div>
  );
}

function Step({ n, done }: { n: number; done: boolean }) {
  return <span className={clsx('grid size-5 place-items-center rounded-full text-[11px] font-bold', done ? 'bg-green-600 text-white' : 'bg-plum-50 text-plum')}>{done ? <Check size={12} /> : n}</span>;
}

function Msg({ tone, children }: { tone: 'error' | 'warn'; children: React.ReactNode }) {
  return (
    <div className={clsx('mt-2 flex items-start gap-1.5 rounded-lg px-2.5 py-2 text-xs', tone === 'error' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900')}>
      <AlertTriangle size={14} className="mt-0.5 shrink-0" />{children}
    </div>
  );
}
