import { describe, expect, it } from 'vitest';
import { findCarrierConflicts, formatPlate, phoneKey, plateKey, type Board } from '@tms/shared';

const carrier = (id: number, fullName: string, plate: string | null, phone: string | null = null) => ({ id, fullName, plate, phone, color: '#ff6000', active: true });
const board: Board = {
  regions: [{ id: 1, name: 'Kartal Bölgesi', color: '#ff6000', position: 0 }],
  carriers: [carrier(1, 'Işıl İnce', '34 KIL 123', '0532 111 22 33'), carrier(2, 'Ali Can', '34 ABC 45'), carrier(3, 'Eski Mükerrer', '34 ABC 45')],
  assignments: [{ id: 1, carrierId: 1, regionId: 1, shift: 'sabah', position: 0, neighborhoodIds: [] }],
};

describe('mükerrer kayıt denetimi', () => {
  it('plaka yazım farkları aynı sayılır', () => {
    for (const p of ['34kil123', '34-KİL-123', ' 34 kıl 123 ']) expect(plateKey(p)).toBe('34KIL123');
    expect(formatPlate('34kil123')).toBe('34 KIL 123');
    expect(formatPlate(' - ')).toBeNull();
  });
  it('telefon ön ekleri aynı sayılır', () => {
    expect(new Set(['05321112233', '+90 532 111 22 33', '532 111 22 33', '0090 532 1112233'].map(phoneKey)).size).toBe(1);
  });
  it('uyarı araç sahibini ve görevini yazar', () => {
    expect(findCarrierConflicts(board, { fullName: 'Yeni', plate: '34 kil 123' })[0]!.message)
      .toBe('Bu plaka zaten sistemde kayıtlı. Araç sahibi: Işıl İnce (Sabah, Kartal Bölgesi)');
  });
  it('boş plaka çakışmaz; kendi kaydı ve değişmeyen eski mükerrer engellenmez', () => {
    expect(findCarrierConflicts(board, { fullName: 'Yeni', plate: '', phone: null })).toEqual([]);
    expect(findCarrierConflicts(board, board.carriers[2]!, 3)).toEqual([]);
    expect(findCarrierConflicts(board, { plate: '34 KIL 123' }, 3)).toHaveLength(1);
  });
});
