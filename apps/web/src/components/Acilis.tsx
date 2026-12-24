import { useEffect, useState } from 'react';
import { APP_NAME } from '../lib/kuryeApp';

/** Sayfa yüklendiğinde bir kez oynar; uygulama arka plandan dönünce tekrarlanmaz */
let played = false;
const TICKS = Array.from({ length: 21 }, (_, i) => -120 + i * 12);

/** Açılış: kontak anahtarı döner, gösterge yanar, tamburlar adı yazar ve ekran üst bölüme toplanır. Dokununca atlanır. */
export function Acilis() {
  const [show, setShow] = useState(() => !played && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    played = true;
    // Animasyon bitiş olayı gelmezse (sekme arkadayken) ekran kapalı kalmasın
    const t = setTimeout(() => setShow(false), 3500);
    return () => clearTimeout(t);
  }, []);
  if (!show) return null;
  const letters = APP_NAME.toLocaleUpperCase('tr-TR').split('');
  return (
    <div className="acilis" role="img" aria-label={APP_NAME} onClick={() => setShow(false)} onAnimationEnd={(e) => { if (e.animationName === 'acilis-toplan') setShow(false); }}>
      <svg viewBox="0 0 240 240" aria-hidden>
        {TICKS.map((a, i) => <line key={a} className="acilis-cizgi" x1="120" y1="14" x2="120" y2={i % 5 === 0 ? 34 : 27} transform={`rotate(${a} 120 120)`} style={{ animationDelay: `${0.62 + i * 0.022}s` }} />)}
        <circle cx="120" cy="120" r="72" fill="#11201f" />
        <circle cx="120" cy="120" r="50" fill="#26403d" />
        <g className="acilis-anahtar"><rect x="112" y="80" width="16" height="80" rx="8" fill="#ffc629" /><rect x="118" y="92" width="4" height="56" rx="2" fill="#11201f" /></g>
      </svg>
      <span className="tambur text-[54px] max-[350px]:text-[46px]" aria-hidden>
        {letters.map((l, i) => (
          <span key={i} className={i === letters.length - 1 ? 'birim acilis-son' : undefined}>
            <i className="acilis-harf" style={{ animationDelay: `${0.7 + i * 0.07}s` }}><b>{(i * 3 + 2) % 10}</b><b>{(i * 3 + 5) % 10}</b><b>{(i * 3 + 8) % 10}</b><b>{l}</b></i>
          </span>
        ))}
      </span>
    </div>
  );
}
