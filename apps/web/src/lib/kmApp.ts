/** "KM takibi"nin telefona uygulama olarak eklenmesi. Sitenin diğer sayfaları uygulamaya dahil değildir. */
import { useEffect, useSyncExternalStore } from 'react';
import { useKmStore } from './km';

const BASE = import.meta.env.BASE_URL;
const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Sayfa ana ekrandaki KM takibi simgesinden mi açıldı? */
export const KM_APP = standalone && window.location.pathname.replace(/\/$/, '') === `${BASE}km`;

// Çentikli ekranda üst şeridin durum çubuğunun altına uzanması için; diğer sayfaları etkilemez
if (KM_APP) document.querySelector('meta[name=viewport]')?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');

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

const HEAD: [string, Record<string, string>][] = [
  ['link', { rel: 'manifest', href: `${BASE}km-manifest.json` }],
  ['link', { rel: 'apple-touch-icon', href: `${BASE}km-icon-180.png` }],
  ['meta', { name: 'apple-mobile-web-app-title', content: 'KM Takibi' }],
  ['meta', { name: 'apple-mobile-web-app-capable', content: 'yes' }],
  ['meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' }],
];

/**
 * Yükleme bilgilerini yalnızca KM takibi açıkken sayfaya ekler, çıkınca kaldırır.
 * Servis çalışanı veri geldikten sonra (ready) başlar; indirilen dosyaların tamamı çevrimdışı için saklansın.
 */
export function useKmInstallable(ready: boolean) {
  useEffect(() => {
    const els = HEAD.map(([tag, attrs]) => {
      const el = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      document.head.append(el);
      return el;
    });
    return () => els.forEach((el) => el.remove());
  }, []);
  useEffect(() => {
    if (ready && import.meta.env.PROD && 'serviceWorker' in navigator) void registerWorker();
  }, [ready]);
}

async function registerWorker() {
  try {
    const reg = await navigator.serviceWorker.register(`${BASE}km-sw.js`, { scope: `${BASE}km` });
    const worker = reg.active ?? reg.waiting ?? reg.installing;
    const urls = performance.getEntriesByType('resource').map((r) => r.name);
    worker?.postMessage({ type: 'cache', urls });
  } catch { /* çevrimdışı açılış olmadan da çalışır */ }
}

/** Uygulama arka plandan dönünce kayıtları ve "bugün"ü tazeler */
export function useKmResume() {
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') void useKmStore.persist.rehydrate(); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
}
