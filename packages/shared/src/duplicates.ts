import { SHIFT_LABEL, trLower, type Board, type Carrier } from './index';

/** Karşılaştırma anahtarı: boşluk, tire, nokta ve küçük/büyük harf farkı yok sayılır (34abc123 = 34 ABC 123). */
export const plateKey = (p: string | null | undefined) =>
  (p ?? '').toLocaleUpperCase('tr-TR').replace(/İ/g, 'I').replace(/[^\p{L}\p{N}]/gu, '');

/** Plakayı "34 ABC 123" biçiminde yazar; tanınmayan biçimi yalnızca büyük harfe çevirir. Boşsa null. */
export function formatPlate(p: string | null | undefined): string | null {
  const key = plateKey(p);
  if (!key) return null;
  const m = /^(\d{2})(\p{L}{1,3})(\d{2,5})$/u.exec(key);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : p!.trim().replace(/\s+/g, ' ').toLocaleUpperCase('tr-TR');
}

/** 0532…, +90 532… ve 532… aynı numaradır. */
export const phoneKey = (p: string | null | undefined) => {
  const d = (p ?? '').replace(/\D/g, '');
  return d.length > 10 ? d.replace(/^(0090|90|0)(?=\d{10}$)/, '') : d;
};

export const nameKey = (n: string | null | undefined) => trLower(n ?? '').trim().replace(/\s+/g, ' ');

export type ConflictField = 'plate' | 'phone' | 'fullName';
export interface CarrierConflict { field: ConflictField; owner: Carrier; message: string }

const KEYS: Record<ConflictField, (v: string | null | undefined) => string> = { plate: plateKey, phone: phoneKey, fullName: nameKey };

/** "Ad Soyad (Sabah, Kartal Bölgesi)": kaydın sahibini görevleriyle yazar */
function describeOwner(board: Board, c: Carrier) {
  const places = board.assignments.filter((a) => a.carrierId === c.id)
    .map((a) => `${SHIFT_LABEL[a.shift]}, ${board.regions.find((r) => r.id === a.regionId)?.name ?? ''}`);
  return places.length ? `${c.fullName} (${places.join('; ')})` : c.fullName;
}

/**
 * Girilen plaka, telefon ya da ad başka bir taşımacıda kayıtlıysa çakışmaları döndürür.
 * selfId düzenlenen taşımacıdır; onun değişmeyen alanları denetlenmez, böylece eski bir mükerrer kayıt başka alanların düzenlenmesini engellemez.
 */
export function findCarrierConflicts(
  board: Board, input: Partial<Pick<Carrier, ConflictField>>, selfId?: number,
): CarrierConflict[] {
  const self = board.carriers.find((c) => c.id === selfId);
  const out: CarrierConflict[] = [];
  for (const field of ['plate', 'phone', 'fullName'] as const) {
    const keyOf = KEYS[field];
    const key = keyOf(input[field]);
    if (!key || (self && keyOf(self[field]) === key)) continue;
    const owner = board.carriers.find((c) => c.id !== selfId && keyOf(c[field]) === key);
    if (!owner) continue;
    const who = describeOwner(board, owner);
    out.push({
      field, owner,
      message: field === 'plate' ? `Bu plaka zaten sistemde kayıtlı. Araç sahibi: ${who}`
        : field === 'phone' ? `Bu telefon zaten sistemde kayıtlı. Sahibi: ${who}`
          : `Bu taşımacı zaten sistemde kayıtlı: ${who}${owner.plate ? `, plaka ${owner.plate}` : ''}`,
    });
  }
  return out;
}

/** Bölge adları tek metin: "Kadıköy Bölgesi", iki bölgede "Kadıköy, Maltepe" */
export const regionNames = (regions: { name: string }[]) =>
  regions.length > 1 ? regions.map((r) => r.name.replace(/ Bölgesi$/, '')).join(', ') : regions[0]?.name ?? '';

/** Aynı adlı başka bir bölge varsa uyarı metni döndürür. */
export function findRegionConflict(board: Pick<Board, 'regions'>, name: string | undefined, selfId?: number): string | null {
  const key = nameKey(name);
  const self = board.regions.find((r) => r.id === selfId);
  if (!key || (self && nameKey(self.name) === key)) return null;
  const same = board.regions.find((r) => r.id !== selfId && nameKey(r.name) === key);
  return same ? `"${same.name}" adında bir bölge zaten kayıtlı` : null;
}

/** Taşınan görevin taşımacısı hedef bölgede aynı vardiyada zaten varsa uyarı metni döndürür. */
export function findMoveConflict(board: Board, assignmentId: number, regionId: number): string | null {
  const a = board.assignments.find((x) => x.id === assignmentId);
  if (!a || !board.assignments.some((x) => x.id !== a.id && x.carrierId === a.carrierId && x.shift === a.shift && x.regionId === regionId)) return null;
  const name = board.carriers.find((c) => c.id === a.carrierId)?.fullName ?? 'Taşımacı';
  return `${name} ${SHIFT_LABEL[a.shift]} vardiyasında bu bölgede zaten var: ${board.regions.find((r) => r.id === regionId)?.name ?? ''}`;
}

/** Taşımacı bu vardiyada zaten bir bölgedeyse uyarı metni döndürür. */
export function findShiftConflict(board: Board, carrierId: number, shift: Board['assignments'][number]['shift']): string | null {
  const a = board.assignments.find((x) => x.carrierId === carrierId && x.shift === shift);
  if (!a) return null;
  const name = board.carriers.find((c) => c.id === carrierId)?.fullName ?? 'Taşımacı';
  return `${name} ${SHIFT_LABEL[shift]} vardiyasında zaten kayıtlı: ${board.regions.find((r) => r.id === a.regionId)?.name ?? ''}`;
}
