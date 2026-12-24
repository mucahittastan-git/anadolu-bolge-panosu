import { useEffect, useState } from 'react';
import { APP_NAME } from '../lib/kuryeApp';
import { fmtKm } from '../lib/km';

const DIGITS = '0123456789'.split('');

/** Dönen kilometre sayacı. KM yoksa boş tamburlar görünür. still: dönmeden doğrudan KM'yi gösterir (onay ekranı). */
export function Sayac({ km, still, className, unit = 'km', digits = 0 }: { km: number | null | undefined; still?: boolean; className?: string; unit?: string; /** en az basamak: 2 -> 002 */ digits?: number }) {
  const [shown, setShown] = useState<number | null>(still ? km ?? null : null);
  useEffect(() => { const t = requestAnimationFrame(() => setShown(km ?? null)); return () => cancelAnimationFrame(t); }, [km]);
  const target = km == null ? null : String(km).padStart(digits, '0');
  const now = shown == null ? '' : String(shown).padStart(digits, '0');
  return (
    <span className={`tambur ${className ?? ''}`} role="img" aria-label={km == null ? 'KM kaydı yok' : `${fmtKm(km)} ${unit}`}>
      {target == null
        ? Array.from({ length: 6 }, (_, i) => <span key={i} className="opacity-60">–</span>)
        : target.split('').map((_, i) => (
          // Sağdan numaralanır: basamak sayısı değişse de her tambur kendi yerinde kalır
          <span key={target.length - i}><i style={{ transform: `translateY(-${Number(now.at(i - target.length) ?? 0) * 10}%)` }}>{DIGITS.map((d) => <b key={d}>{d}</b>)}</i></span>
        ))}
      <span className="birim">{unit}</span>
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
