/**
 * Taşımacının telefonu ile sunucu arasındaki bağlantı. KM önce telefona kaydedilir, sonra sırayla gönderilir;
 * internet yoksa kuyrukta bekler, bağlantı gelince gider. Gösterim sürümünde sunucu yoktur, kayıt telefonda kalır.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { KmGonderi, KmRecord, KuryeDurum, KvkkOnay, Phase, VeriSorumlusu } from '@tms/shared';
import { api, ApiError } from './api';
import { DEMO } from './demo';
import { IS_IOS, KURYE_APP } from './kuryeApp';
import { deletePhoto, loadPhoto, useKmStore } from './km';

export const SUNUCU = !DEMO;

interface Bekleyen { key: string; phase: Phase; v: number }
interface Baglanti {
  person: KuryeDurum['person'] | null;
  pushKey: string;
  sorumlu: VeriSorumlusu | null;
  /** Sunucuya henüz ulaşmamış KVKK yanıtları */
  onaylar: KvkkOnay[];
  kuyruk: Bekleyen[];
  /** Sunucunun kabul etmediği son giriş; taşımacı görüp kapatana kadar durur */
  ret: { phase: Phase; error: string } | null;
  /** Oturum düştü (yönetici kapattı ya da süresi doldu); bekleyen kayıtlar silinmez */
  oturumYok: boolean;
}

export const useBaglanti = create<Baglanti>()(persist(
  () => ({ person: null, pushKey: '', sorumlu: null, onaylar: [], kuyruk: [], ret: null, oturumYok: false }) as Baglanti,
  { name: 'kontak-baglanti' },
));
/** Gönderim şu an sürüyor mu / bağlantı yok mu; kalıcı değildir */
export const useGonderim = create<{ suruyor: boolean; cevrimdisi: boolean }>(() => ({ suruyor: false, cevrimdisi: false }));

/** Uyuyan ücretsiz sunucu bir dakikaya kadar uyanır */
const BEKLE = 90_000;
const istek = <T,>(path: string, json?: unknown) => api<T>(`/kurye/${path}`, { ...(json !== undefined && { method: 'POST', json }), signal: AbortSignal.timeout(BEKLE) });

const alanlar = (r: KmRecord, p: Phase): Partial<KmRecord> => (p === 'start'
  ? { startKm: r.startKm, startAt: r.startAt, startPhoto: r.startPhoto, startNote: r.startNote, startEdited: r.startEdited, startUnverified: r.startUnverified, startPlace: r.startPlace }
  : { endKm: r.endKm, endAt: r.endAt, endPhoto: r.endPhoto, endNote: r.endNote, endEdited: r.endEdited, endUnverified: r.endUnverified, endPlace: r.endPlace });

/** Sunucudaki hâli yazar; henüz gönderilmemiş girişler üstünde kalır */
function durumYaz(d: KuryeDurum) {
  const { kuyruk } = useBaglanti.getState();
  const yerel = useKmStore.getState().records;
  const yeni: Record<string, KmRecord> = Object.fromEntries(d.records.map((r) => [r.key, r]));
  for (const { key, phase } of kuyruk) {
    const r = yerel[key];
    if (r) yeni[key] = { ...(yeni[key] ?? { ...r, startKm: null, endKm: null }), ...alanlar(r, phase) };
  }
  useKmStore.setState({ records: yeni });
  useBaglanti.setState({ person: d.person, pushKey: d.pushKey, sorumlu: d.sorumlu, oturumYok: false });
}

/** Mesajın tamamı ya da yalnızca bağlantı yapıştırılabilir */
export const kodAyikla = (metin: string) => /[#?&]g=([\w-]{43})(?![\w-])/.exec(metin)?.[1] ?? null;
/** Ana ekrandaki iPhone uygulamasının açılış adresindeki kod */
const kurulumKodu = () => new URLSearchParams(window.location.search).get('k');

/** iPhone ana ekran uygulaması Safari'nin oturumunu göremez; kod sayfa adresinde ve uygulama bildiriminde durursa simge onunla açılır */
const kurulumAdresi = (k: string) => `${window.location.pathname}?k=${k}`;

export async function kuryeGir(kod: string) {
  const d = await istek<KuryeDurum>('giris', { kod, kurulum: IS_IOS && !KURYE_APP });
  // Aynı telefonda başka taşımacının bekleyen kaydı varsa üstüne geçilmez; kayıt sahibinin oturumuyla gitmeli
  const { kuyruk, person } = useBaglanti.getState();
  if (kuyruk.length && person && person.id !== d.person.id) {
    await istek('cikis', {}).catch(() => {});
    throw new Error(`Bu telefonda ${person.fullName} adına gönderilmemiş kayıt var. Önce o kişinin bağlantısıyla girip gönder.`);
  }
  durumYaz(d);
  // iPhone uygulama bildirimini sayfa açılırken okur: kodlu adresle baştan açılır
  if (d.kurulum) window.location.replace(kurulumAdresi(d.kurulum));
  else void esitle();
}

/** Bağlantıya dokununca ya da ana ekrandaki uygulama ilk açılınca kendiliğinden giriş için kod */
export function bekleyenKod(): string | null {
  const g = kodAyikla(window.location.hash);
  if (g) return g;
  const { person, oturumYok } = useBaglanti.getState();
  return !person || oturumYok ? kurulumKodu() : null;
}
/** Kullanılan bağlantı adres çubuğunda ve geçmişte kalmasın */
export const koduSil = () => { if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search); };

/** iPhone'da ana ekrana ekleme adımlarından önce: adreste kod yoksa alıp sayfayı kodlu açar */
export async function kurulumaHazirla(): Promise<boolean> {
  if (!SUNUCU || !IS_IOS || KURYE_APP || kurulumKodu() || !useBaglanti.getState().person) return true;
  const { kurulum } = await istek<{ kurulum: string }>('kurulum', {});
  window.location.replace(`${kurulumAdresi(kurulum)}&ekle=1`);
  return false;
}

/** Bekleyen kayıt varken çıkış yapılmaz: kayıtlar yalnızca bu telefondadır */
export async function kuryeCik() {
  const sub = await (await navigator.serviceWorker?.getRegistration(`${import.meta.env.BASE_URL}kurye`))?.pushManager?.getSubscription().catch(() => null);
  await istek('cikis', { endpoint: sub?.endpoint, kod: kurulumKodu() ?? undefined });
  await sub?.unsubscribe().catch(() => {});
  useKmStore.setState({ records: {} });
  useBaglanti.setState({ person: null, onaylar: [], ret: null, oturumYok: false });
  window.history.replaceState(null, '', window.location.pathname);
}

export function kuyrugaEkle(key: string, phase: Phase) {
  const { kuyruk } = useBaglanti.getState();
  const v = Date.now();
  // Bekleyen giriş düzeltildiyse sırası değişmez, yeni hâli gider
  const var_ = kuyruk.some((k) => k.key === key && k.phase === phase);
  useBaglanti.setState({ ret: null, kuyruk: var_ ? kuyruk.map((k) => (k.key === key && k.phase === phase ? { ...k, v } : k)) : [...kuyruk, { key, phase, v }] });
  void esitle();
}

/** Aydınlatmanın okunması ya da konum rızası; internet yoksa bekler, KM'den önce gider */
export function onayGonder(o: KvkkOnay) {
  if (!SUNUCU) return;
  useBaglanti.setState((s) => ({ onaylar: [...s.onaylar, o] }));
  void esitle();
}

async function gonder({ key, phase, v }: Bekleyen): Promise<void> {
  const r = useKmStore.getState().records[key];
  const photoKey = `${key}|${phase}`;
  const photo = await loadPhoto(photoKey);
  const cikar = () => useBaglanti.setState((s) => ({ kuyruk: s.kuyruk.filter((k) => !(k.key === key && k.phase === phase && k.v === v)) }));
  const [km, at] = phase === 'start' ? [r?.startKm, r?.startAt] : [r?.endKm, r?.endAt];
  if (!r || km == null || !at || !photo) {
    cikar();
    useBaglanti.setState({ ret: { phase, error: 'Fotoğraf telefonda bulunamadı. Göstergeyi yeniden çek.' } });
    return;
  }
  const g: KmGonderi = phase === 'start'
    ? { date: r.date, phase, km, at, photo, note: r.startNote, edited: !!r.startEdited, unverified: !!r.startUnverified, place: r.startPlace }
    : { date: r.date, phase, km, at, photo, note: r.endNote, edited: !!r.endEdited, unverified: !!r.endUnverified, place: r.endPlace };
  try {
    const d = await istek<KuryeDurum>('kayit', g);
    cikar();
    durumYaz(d);
    if (!useBaglanti.getState().kuyruk.some((k) => k.key === key && k.phase === phase)) await deletePhoto(photoKey).catch(() => {});
  } catch (e) {
    if (!(e instanceof ApiError) || ![400, 409, 413, 422].includes(e.status)) throw e;
    // Kural gereği kabul edilmedi: yeniden göndermek sonucu değiştirmez, taşımacı düzeltmeli
    cikar();
    useBaglanti.setState({ ret: { phase, error: e.message } });
  }
}

let calisan: Promise<void> | null = null;
/** Bekleyenleri sırayla gönderir, sonra sunucudaki son hâli alır. Aynı anda tek tur çalışır. */
export function esitle(): Promise<void> {
  if (!SUNUCU || !useBaglanti.getState().person) return Promise.resolve();
  calisan ??= (async () => {
    useGonderim.setState({ suruyor: true });
    let tamam = false;
    try {
      for (let o = useBaglanti.getState().onaylar[0]; o; o = useBaglanti.getState().onaylar[0]) {
        await istek('onay', o);
        useBaglanti.setState((s) => ({ onaylar: s.onaylar.slice(1) }));
      }
      for (let ilk = useBaglanti.getState().kuyruk[0]; ilk; ilk = useBaglanti.getState().kuyruk[0]) await gonder(ilk);
      durumYaz(await istek<KuryeDurum>('durum'));
      useGonderim.setState({ cevrimdisi: false });
      tamam = true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) useBaglanti.setState({ oturumYok: true });
      else useGonderim.setState({ cevrimdisi: true });
    } finally {
      calisan = null;
      useGonderim.setState({ suruyor: false });
      // Son hâl alınırken yeni giriş yapıldıysa beklemeden o da gitsin
      if (tamam && (useBaglanti.getState().kuyruk.length || useBaglanti.getState().onaylar.length)) void esitle();
    }
  })();
  return calisan;
}

/** Açılışta, uygulamaya dönünce ve bağlantı gelince eşitler; bekleyen varken yarım dakikada bir yeniden dener */
export function useKuryeEsitle() {
  useEffect(() => {
    if (!SUNUCU) return;
    const on = () => { if (document.visibilityState === 'visible') void esitle(); };
    const onStore = (e: StorageEvent) => { if (e.key === useBaglanti.persist.getOptions().name) void useBaglanti.persist.rehydrate(); };
    on();
    const t = setInterval(() => { if (useBaglanti.getState().kuyruk.length && !useBaglanti.getState().oturumYok) on(); }, 30_000);
    window.addEventListener('online', on);
    window.addEventListener('storage', onStore);
    document.addEventListener('visibilitychange', on);
    return () => { clearInterval(t); window.removeEventListener('online', on); window.removeEventListener('storage', onStore); document.removeEventListener('visibilitychange', on); };
  }, []);
}

/* ---------- telefon bildirimi ---------- */
export type BildirimHali = 'yok' | 'sor' | 'acik' | 'engelli';
export const bildirimHali = (): BildirimHali => (!SUNUCU || !('Notification' in window) || !('PushManager' in window) ? 'yok'
  : Notification.permission === 'granted' ? 'acik' : Notification.permission === 'denied' ? 'engelli' : 'sor');

/** İzin istenmişse aboneliği kurar ve sunucuya bildirir; her açılışta yinelenmesi zararsızdır */
export async function bildirimAc(sor: boolean): Promise<BildirimHali> {
  if (sor) await Notification.requestPermission();
  const hal = bildirimHali();
  const { pushKey } = useBaglanti.getState();
  if (hal !== 'acik' || !pushKey) return hal;
  const reg = await navigator.serviceWorker.getRegistration(`${import.meta.env.BASE_URL}kurye`);
  if (!reg?.active) throw new Error('Hatırlatma şu an açılamadı. Uygulamayı kapatıp açtıktan sonra yeniden dene.');
  const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey });
  const { endpoint, keys } = sub.toJSON();
  await istek('bildirim', { endpoint, keys });
  return 'acik';
}
