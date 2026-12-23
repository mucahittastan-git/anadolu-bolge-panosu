import { useEffect, useState } from 'react';
import { APP_NAME } from '../lib/kuryeApp';
import { fmtKm } from '../lib/km';

const DIGITS = '0123456789'.split('');

/** Dönen kilometre sayacı. KM yoksa boş tamburlar görünür. still: dönmeden doğrudan KM'yi gösterir (onay ekranı). */
export function Sayac({ km, still, className }: { km: number | null | undefined; still?: boolean; className?: string }) {
  const [shown, setShown] = useState<number | null>(still ? km ?? null : null);
  useEffect(() => { const t = requestAnimationFrame(() => setShown(km ?? null)); return () => cancelAnimationFrame(t); }, [km]);
  const target = km == null ? null : String(km);
  const now = shown == null ? '' : String(shown);
  return (
    <span className={`tambur ${className ?? ''}`} role="img" aria-label={km == null ? 'KM kaydı yok' : `${fmtKm(km)} km`}>
      {target == null
        ? Array.from({ length: 6 }, (_, i) => <span key={i} className="opacity-60">–</span>)
        : target.split('').map((_, i) => (
          // Sağdan numaralanır: basamak sayısı değişse de her tambur kendi yerinde kalır
          <span key={target.length - i}><i style={{ transform: `translateY(-${Number(now.at(i - target.length) ?? 0) * 10}%)` }}>{DIGITS.map((d) => <b key={d}>{d}</b>)}</i></span>
        ))}
      <span className="birim">km</span>
    </span>
  );
}

/** Uygulama adı, sayaç tamburlarına yazılmış */
export function Wordmark({ className }: { className?: string }) {
  const letters = APP_NAME.toLocaleUpperCase('tr-TR').split('');
  return (
    <span className={`tambur ${className ?? ''}`} role="img" aria-label={APP_NAME}>
      {letters.map((l, i) => <span key={i} className={i === letters.length - 1 ? 'birim' : undefined} style={i === letters.length - 1 ? { width: '0.74em', padding: 0 } : undefined}>{l}</span>)}
    </span>
  );
}
