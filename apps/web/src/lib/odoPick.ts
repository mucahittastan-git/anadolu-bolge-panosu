/** OCR'ın fotoğrafta bulduğu yazılardan kilometre sayacını seçer (hız, sıcaklık, saat ve yolculuk sayacını eler). */
export interface OcrToken { text: string; mean: number; box: [number, number][]; again: { text: string; mean: number }[] }   // box: ↖ ↗ ↘ ↙; again: farklı kesimlerle yeniden okumalar
export interface OdoPick { km: number; sure: boolean }

const MAX_KM = 3_000_000;
const LOOKALIKE: Record<string, string> = { O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', '|': '1', i: '1', Z: '2', z: '2', S: '5', s: '5', B: '8' };

interface Part { digits: string; x0: number; x1: number; y: number; h: number; mean: number; label: boolean; decimal: boolean; piece: boolean; votes: number; reads: number }

/** Tek bir yazıdaki kilometre olabilecek sayı; saat, sıcaklık, devir, hız çizelgesi gibi değerler için null */
function parse(t: Pick<OcrToken, 'text' | 'mean' | 'box'>): Part | null {
  let s = t.text.trim();
  const label = /km(?!\s*\/?\s*h)|odo|total|toplam/i.test(s);
  if (/[x×]\s*1\s?0{2,3}|min|rpm|km\s*\/?\s*h/i.test(s)) return null;
  s = s.replace(/km|odo(meter)?|total|toplam/gi, ' ').trim();
  if (/\d\s*[:°%/]|[°%/:]\s*\d|\d\s*[cC]$/.test(s)) return null;
  const digits = (s.match(/\d/g) ?? []).length;
  if (digits < 1 || digits < s.replace(/[\s.,]/g, '').length / 2) return null;
  s = s.replace(/[OoDQIl|iZzSsB]/g, (c) => LOOKALIKE[c]!);
  const m = s.match(/\d[\d\s.,]*/);
  if (!m) return null;
  let n = m[0].replace(/[\s.,]+$/, '');
  // "245.465" binlik ayırıcıdır; "342.1" ondalıktır (yolculuk sayacı ya da sayacın son hanesi)
  const dec = /[.,]\s?\d{1,2}$/.test(n);
  if (dec) n = n.replace(/[.,]\s?\d{1,2}$/, '');
  n = n.replace(/\D/g, '');
  if (!n) return null;
  if (n.length <= 3 && Number(n) <= 320 && Number(n) >= 20 && Number(n) % 10 === 0 && !label) return null;   // hız çizelgesi: 20, 40 … 320
  const xs = t.box.map((p) => p[0]), ys = t.box.map((p) => p[1]);
  return { digits: n, x0: Math.min(...xs), x1: Math.max(...xs), y: (Math.min(...ys) + Math.max(...ys)) / 2, h: Math.max(...ys) - Math.min(...ys), mean: t.mean, label, decimal: dec, piece: n.length < 3, votes: 1, reads: 1 };
}

/**
 * @param maxGap prev'e göre kabul edilen en fazla artış
 * @param prev aynı aracın bilinen son KM'si. Yalnızca adaylar arasında seçim yapmaya yarar;
 *             okunan değer değiştirilmez, küçükse de olduğu gibi döner ve kural denetiminde yakalanır.
 */
export function pickKm(tokens: OcrToken[], prev: number | null, maxGap = 1000): OdoPick | null {
  const parts = tokens.map(parse).filter((p) => p != null).sort((a, b) => a.x0 - b.x0);
  // Aynı yazının farklı okumaları ayrı aday olur; kaç okumanın tuttuğu sayılır
  const all = tokens.flatMap((t) => {
    const reads = [t, ...t.again.map((a) => ({ ...a, box: t.box }))].map(parse).filter((p) => p != null && !p.piece) as Part[];
    const uniq = new Map<string, Part>();
    for (const p of reads) {
      const u = uniq.get(p.digits);
      if (u) { u.votes++; u.mean = Math.max(u.mean, p.mean); } else uniq.set(p.digits, { ...p });
    }
    return [...uniq.values()].map((p) => ({ ...p, reads: 1 + t.again.length }));
  });
  // Ayrı kutulara bölünmüş sayaç: aynı satırda bitişik parçalar birleştirilir
  for (let i = 0; i < parts.length; i++) {
    let cur = parts[i]!;
    for (const n of parts.slice(i + 1)) {
      const h = Math.max(cur.h, n.h);
      if (cur.decimal || Math.abs(n.y - cur.y) > h * 0.35 || Math.min(cur.h, n.h) < h * 0.6 || n.x0 < cur.x1 - h * 0.3 || n.x0 - cur.x1 > h * 0.7) continue;
      cur = { ...cur, digits: cur.digits + n.digits, x1: n.x1, h, mean: Math.min(cur.mean, n.mean), label: cur.label || n.label, decimal: n.decimal, piece: false, votes: 1, reads: 1 };
      all.push(cur);
    }
  }
  const maxH = Math.max(1, ...all.map((p) => p.h));
  const scored = all.map((p) => {
    const km = Number(p.digits);
    const len = String(km).length;
    let score = p.mean * 2 + (p.h / maxH) * 0.5 + p.votes * 0.75;
    score += len >= 5 && len <= 6 ? 3 : len === 4 ? 1 : len === 7 ? 1.5 : -3;
    if (p.label) score += 1.5;
    if (p.decimal) score -= 1.5;
    if (prev != null) score += km >= prev && km - prev <= maxGap ? 5 : km < prev ? -2 : 0;
    return { km, len, score, mean: p.mean, agreed: p.votes === p.reads };
  }).filter((c) => c.len >= 3 && c.km <= MAX_KM).sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best) return null;
  const rival = scored.find((c) => c.km !== best.km);
  return { km: best.km, sure: best.agreed && best.mean >= 0.85 && best.len >= 4 && (!rival || best.score - rival.score >= 1) };
}
