/** Taşımacının KM giriş ekranının telefona uygulama olarak eklenmesi. Sitenin diğer sayfaları uygulamaya dahil değildir. */
import { useEffect, useSyncExternalStore } from 'react';
import { useKmStore } from './km';

/** Uygulamanın adı. Değişirse public/kurye-manifest.json içindeki name ve short_name de değişmeli. */
export const APP_NAME = 'Kontak';
const THEME = '#0b5c63';

const BASE = import.meta.env.BASE_URL;
const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Sayfa ana ekrandaki simgeden mi açıldı? */
export const KURYE_APP = standalone && window.location.pathname.replace(/\/$/, '') === `${BASE}kurye`;

// Çentikli ekranda üst şeridin durum çubuğunun altına uzanması için; diğer sayfaları etkilemez
if (KURYE_APP) document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');

export const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/* ---------- Android / Chrome yükleme penceresi ---------- */
interface InstallEvent extends Event { prompt: () => Promise<unknown> }
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();
const setInstallEvent = (e: InstallEvent | null) => { installEvent = e; listeners.forEach((l) => l()); };
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); setInstallEvent(e as InstallEvent); });
window.addEventListener('appinstalled', () => setInstallEvent(null));

/** Tarayıcı kendi yükleme penceresini sunuyorsa onu açan işlev, yoksa null */
export function useInstallPrompt() {
  const e = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => installEvent);
  return e && (() => { void e.prompt(); setInstallEvent(null); });
}

/** Adreste kişisel kod varsa ana ekrandaki simge de o kodla açılır */
const manifest = () => {
  const k = new URLSearchParams(window.location.search).get('k');
  return k && import.meta.env.VITE_DEMO !== '1' ? `/api/kurye/manifest?k=${encodeURIComponent(k)}` : `${BASE}kurye-manifest.json`;
};
const HEAD: [string, Record<string, string>][] = [
  ['link', { rel: 'manifest', href: manifest() }],
  ['link', { rel: 'apple-touch-icon', href: `${BASE}kurye-icon-180.png` }],
  ['meta', { name: 'apple-mobile-web-app-title', content: APP_NAME }],
  ['meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }],
  ['meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' }],
];

/**
 * Yükleme bilgilerini yalnızca kurye ekranı açıkken sayfaya ekler, çıkınca kaldırır.
 * Servis çalışanı veri geldikten sonra (ready) başlar; indirilen dosyaların tamamı çevrimdışı için saklansın.
 */
export function useKuryeInstallable(ready: boolean) {
  useEffect(() => {
    const els = HEAD.map(([tag, attrs]) => {
      const el = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      document.head.append(el);
      return el;
    });
    // Tarayıcı şeridi ve sekme simgesi de uygulamanınki olsun; çıkınca panonunkiler geri gelir
    const swap = [['meta[name=theme-color]', 'content', THEME], ['link[rel=icon]', 'href', `${BASE}kurye-icon-192.png`]].map(([sel, attr, value]) => {
      const el = document.querySelector(sel!);
      const old = el?.getAttribute(attr!) ?? '';
      el?.setAttribute(attr!, value!);
      return () => el?.setAttribute(attr!, old);
    });
    return () => { els.forEach((el) => el.remove()); swap.forEach((undo) => undo()); };
  }, []);
  useEffect(() => {
    if (ready && import.meta.env.PROD && 'serviceWorker' in navigator) void registerWorker();
  }, [ready]);
}

/** Servis çalışanı sayfayı devralana kadar (en çok 4 sn) bekler: OCR modelleri onun üzerinden inerse çevrimdışı da kalır */
export function workerReady(): Promise<void> {
  const sw = navigator.serviceWorker;
  if (!import.meta.env.PROD || !sw || sw.controller) return Promise.resolve();
  return new Promise((ok) => { sw.addEventListener('controllerchange', () => ok(), { once: true }); setTimeout(ok, 4000); });
}

async function registerWorker() {
  try {
    const reg = await navigator.serviceWorker.register(`${BASE}kurye-sw.js`, { scope: `${BASE}kurye` });
    // Devralmadan önce inen her şey (geç yüklenen yazı tipleri dahil) listeye girsin
    await workerReady();
    // Henüz ekranda kullanılmamış kalınlıklar da insin; yoksa çevrimdışı ilk kez gerektiklerinde bulunamaz
    await Promise.all(['400 16px Barlow', '500 16px Barlow', '600 16px Barlow', '600 16px "Barlow Condensed"'].map((f) => document.fonts.load(f, 'AaĞğİıŞş')));
    await document.fonts.ready;
    const worker = reg.active ?? reg.waiting ?? reg.installing;
    const urls = [new URL(`${BASE}kurye-icon-192.png`, location.href).href, ...performance.getEntriesByType('resource').map((r) => r.name)];
    worker?.postMessage({ type: 'cache', urls });
  } catch { /* çevrimdışı açılış olmadan da çalışır */ }
}

// Uygulama ilk sürümde /km sayfasını açıyordu; o sürümden kalan servis çalışanı kaldırılır
void navigator.serviceWorker?.getRegistrations().then((rs) => rs.forEach((r) => { if (r.scope.endsWith(`${BASE}km`)) void r.unregister(); })).catch(() => {});

/** Uygulama arka plandan dönünce ya da başka pencerede kayıt girilince kayıtları ve "bugün"ü tazeler */
export function useKmResume() {
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') void useKmStore.persist.rehydrate(); };
    // Yan yana iki pencerede: birinde girilen KM diğerine de hemen düşsün, eski liste yenisinin üstüne yazılmasın
    const onStore = (e: StorageEvent) => { if (e.key === useKmStore.persist.getOptions().name) void useKmStore.persist.rehydrate(); };
    on();
    document.addEventListener('visibilitychange', on);
    window.addEventListener('storage', onStore);
    return () => { document.removeEventListener('visibilitychange', on); window.removeEventListener('storage', onStore); };
  }, []);
}
