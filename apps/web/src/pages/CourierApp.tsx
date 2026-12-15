import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, Camera, Check, ChevronRight, Clock, Gauge, History, LogOut, Play, Search, Square, X } from 'lucide-react';
import { SHIFT_LABEL } from '@tms/shared';
import { useKmPeople, type KmPerson } from '../api/km';
import {
  allRecords, analyse, checkEnd, checkStart, compressImage, fmtDate, fmtKm, fmtTime, lastEnd, savePhoto, todayIst, useKmStore,
  type Check as KmCheck, type KmRecord, type Phase,
} from '../lib/km';
import { Avatar, Loading } from '../components/ui';

const WHO_KEY = 'tms.kurye.kim';

/** Taşımacının telefonda kullandığı ekran (mobil prototip) */
export function CourierApp() {
  const people = useKmPeople();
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
          {!people ? <Loading /> : person ? <Home person={person} /> : <Pick people={people.list} onPick={choose} />}
        </main>
      </div>
    </div>
  );
}

function Pick({ people, onPick }: { people: KmPerson[]; onPick: (who: string) => void }) {
  const [q, setQ] = useState('');
  const list = people.filter((p) => !q || p.fullName.toLocaleLowerCase('tr-TR').includes(q.toLocaleLowerCase('tr-TR')) || p.plate.replace(/\s/g, '').toLowerCase().includes(q.replace(/\s/g, '').toLowerCase()));
  return (
    <div>
      <h1 className="text-lg font-semibold">Giriş</h1>
      <p className="mb-3 text-sm text-mute">Gerçek uygulamada kurye kendi hesabıyla girer. Prototipte listeden seç.</p>
      <label className="relative block">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
        <input className="input h-11 w-full pl-9 text-base" placeholder="Ad veya plaka ara" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
        {list.map((p) => (
          <li key={p.who}>
            <button onClick={() => onPick(p.who)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-plum-50">
              <Avatar name={p.fullName} color={p.color} size={34} />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.fullName}</span><span className="block text-xs text-mute">{p.plate || '—'} · {p.shift ? SHIFT_LABEL[p.shift] : ''} · {p.region.replace(/ Bölgesi$/, '')}</span></span>
              <ChevronRight size={18} className="text-mute" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Home({ person }: { person: KmPerson }) {
  const app = useKmStore((s) => s.records);
  const all = useMemo(() => allRecords(app), [app]);
  const today = todayIst();
  const yesterday = new Date(new Date(today + 'T12:00:00').getTime() - 864e5).toISOString().slice(0, 10);
  /** Akşam ekibinin gece yarısını geçen slotu: dünkü açık slot bugün de kapatılabilir */
  const openYesterday = person.shift === 'aksam' ? all.find((r) => r.who === person.who && r.date === yesterday && r.startKm != null && r.endKm == null && r.source === 'uygulama') : undefined;
  const todayRec = all.find((r) => r.who === person.who && r.date === today);
  const rec = todayRec?.startKm != null ? todayRec : openYesterday ?? todayRec;
  const mine = useMemo(() => analyse(all).filter((r) => r.who === person.who && r.key !== rec?.key && r.date <= today).slice(-7).reverse(), [all, person.who, today, rec?.key]);
  const prev = lastEnd(all, person.who, person.plate, today);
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

        {state === 'bekliyor' && <KmForm phase="start" person={person} all={all} rec={rec} prevEnd={prev?.endKm ?? null} prevDate={prev?.date} />}
        {state === 'acik' && <>
          <Summary rec={rec!} />
          <KmForm phase="end" person={person} all={all} rec={rec} prevEnd={null} />
        </>}
        {state === 'bitti' && <Done rec={rec!} />}
      </section>

      <section>
        <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-mute"><History size={15} />Son günler</h2>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white text-sm">
          {mine.map((r) => (
            <li key={r.key} className="flex items-center gap-2 px-3 py-2">
              <span className="w-24 text-mute">{fmtDate(r.date)}</span>
              {r.izin ? <span className="text-mute">İzinli</span> : r.startKm == null && r.endKm == null ? <span className="text-mute">Kayıt yok</span> : <span className="tabular-nums">{fmtKm(r.startKm)} → {fmtKm(r.endKm)}</span>}
              <span className="ml-auto font-semibold tabular-nums">{r.diff != null ? `${fmtKm(r.diff)} km` : ''}</span>
            </li>
          ))}
          {mine.length === 0 && <li className="px-3 py-3 text-mute">Kayıt yok</li>}
        </ul>
      </section>
    </div>
  );
}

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

function KmForm({ phase, person, all, rec, prevEnd, prevDate }: {
  phase: Phase; person: KmPerson; all: KmRecord[]; rec?: KmRecord; prevEnd: number | null; prevDate?: string;
}) {
  const upsert = useKmStore((s) => s.upsert);
  const today = todayIst();
  const [photo, setPhoto] = useState<string | null>(null);
  const [raw, setRaw] = useState('');
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const km = raw ? Number(raw) : null;
  const check: KmCheck | null = km == null ? null : phase === 'start'
    ? checkStart(all, person.who, person.plate, today, km)
    : checkEnd(all, rec!, km);
  const missing = !photo ? 'Kilometre göstergesinin fotoğrafını çek.' : km == null ? `${phase === 'start' ? 'Başlangıç' : 'Bitiş'} KM'ni yaz.` : check && !check.ok ? check.error : check?.needNote && note.trim().length < 5 ? 'Açıklama yaz (en az 5 harf).' : null;
  const label = phase === 'start' ? 'Slot başlat' : 'Slot bitir';

  const onFile = async (f?: File) => { if (!f) return; setBusy(true); try { setPhoto(await compressImage(f)); } finally { setBusy(false); } };

  const commit = async () => {
    const key = `${person.who}|${today}`;
    const photoKey = `${key}|${phase}`;
    await savePhoto(photoKey, photo!);
    const now = new Date().toISOString();
    const base: KmRecord = rec ?? { key, who: person.who, date: today, plate: person.plate, startKm: null, endKm: null, source: 'uygulama' };
    upsert(phase === 'start'
      ? { ...base, source: 'uygulama', izin: false, startKm: km, startAt: now, startPhoto: photoKey, startNote: note.trim() || undefined }
      : { ...base, source: 'uygulama', endKm: km, endAt: now, endPhoto: photoKey, endNote: note.trim() || undefined });
    setConfirm(false);
  };

  return (
    <div className="mt-4 space-y-3">
      <ol className="space-y-3">
        <li>
          <div className="mb-1.5 flex items-center gap-2 text-sm font-medium"><Step n={1} done={!!photo} />Kilometre fotoğrafı</div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          {photo ? (
            <div className="relative overflow-hidden rounded-xl border border-line">
              <img src={photo} alt="Kilometre fotoğrafı" className="max-h-56 w-full object-cover" />
              <button onClick={() => fileRef.current?.click()} className="absolute bottom-2 right-2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-medium text-white">Yeniden çek</button>
            </div>
          ) : (
            <button onClick={() => fileRef.current?.click()} disabled={busy}
              className="grid w-full place-items-center gap-1 rounded-xl border-2 border-dashed border-brand/40 bg-brand-50 py-6 text-brand active:bg-brand-50/60">
              <Camera size={28} /><span className="text-sm font-semibold">{busy ? 'Hazırlanıyor…' : 'Göstergenin fotoğrafını çek'}</span>
              <span className="text-[11px] text-mute">KM rakamları net okunmalı</span>
            </button>
          )}
        </li>
        <li>
          <div className="mb-1.5 flex items-center gap-2 text-sm font-medium"><Step n={2} done={!!check?.ok} />{phase === 'start' ? 'Başlangıç' : 'Bitiş'} KM</div>
          <div className="relative">
            <Gauge size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <input inputMode="numeric" pattern="[0-9]*" autoComplete="off" placeholder="örn. 245465"
              className={clsx('input h-14 w-full pl-10 font-display text-2xl tabular-nums tracking-wider', check && !check.ok && 'border-red-400 focus:border-red-500')}
              value={raw} onChange={(e) => setRaw(e.target.value.replace(/\D/g, '').slice(0, 7))} />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-mute">km</span>
          </div>
          <div className="mt-1 text-xs text-mute">
            {phase === 'start'
              ? prevEnd != null ? <>Son bitiş KM'n: <b className="text-ink">{fmtKm(prevEnd)}</b> ({prevDate && fmtDate(prevDate)})</> : 'Önceki kayıt yok.'
              : <>Başlangıç: <b className="text-ink">{fmtKm(rec?.startKm)}</b>{km != null && rec?.startKm != null && km > rec.startKm && <> · Bugün: <b className="text-ink">{fmtKm(km - rec.startKm)} km</b></>}</>}
          </div>
          {check?.error && <Msg tone="error">{check.error}</Msg>}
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
      {confirm && <ConfirmSheet km={km!} photo={photo!} label={label} onCancel={() => setConfirm(false)} onOk={commit} />}
    </div>
  );
}

/** KM'nin ikinci kez yazılması: yanlış tuşlamayı yakalar */
function ConfirmSheet({ km, photo, label, onCancel, onOk }: { km: number; photo: string; label: string; onCancel: () => void; onOk: () => Promise<void> }) {
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const match = Number(again) === km;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal aria-label="KM onayı">
      <div className="w-full max-w-[430px] rounded-t-3xl bg-white p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="mb-3 flex items-center"><h3 className="mr-auto text-lg font-semibold">KM'ni onayla</h3><button onClick={onCancel} className="rounded-full p-1.5 hover:bg-plum-50" aria-label="Vazgeç"><X size={18} /></button></div>
        <img src={photo} alt="" className="mb-3 max-h-40 w-full rounded-xl object-cover" />
        <p className="text-sm text-mute">Fotoğraftaki rakamlara bakarak KM'ni bir kez daha yaz.</p>
        <input autoFocus inputMode="numeric" pattern="[0-9]*" className={clsx('input mt-2 h-14 w-full text-center font-display text-2xl tabular-nums tracking-wider', again && !match && 'border-red-400')}
          value={again} onChange={(e) => setAgain(e.target.value.replace(/\D/g, '').slice(0, 7))} placeholder="KM'yi tekrar yaz" />
        {again.length >= String(km).length && !match && <Msg tone="error">İki giriş aynı değil. Fotoğrafa bakıp kontrol et.</Msg>}
        <button disabled={!match || busy} onClick={async () => { setBusy(true); try { await onOk(); } finally { setBusy(false); } }}
          className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brand text-base font-semibold text-white disabled:bg-[#c9c3d1]">
          <Check size={18} />{fmtKm(km)} km ile {label.toLocaleLowerCase('tr-TR')}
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
