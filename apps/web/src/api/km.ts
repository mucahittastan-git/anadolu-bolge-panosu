import { useMemo } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { regionNames, SHIFT_LABEL, type HatirlatmaAyar, type KmListe, type KmRecord, type KuryeErisim, type Review, type Shift, type VeriSorumlusu } from '@tms/shared';
import { api } from '../lib/api';
import { DEMO } from '../lib/demo';
import { useBoard } from './hooks';
import { allRecords, upperTr, useKmStore } from '../lib/km';

export interface KmPerson { id: number; phone?: string | null; who: string; fullName: string; plate: string; color: string; shift: Shift | null; region: string }

/** Panodaki taşımacılar, KM kayıtlarındaki adla (büyük harf) eşleştirilmiş */
export function useKmPeople() {
  const board = useBoard();
  return useMemo(() => {
    const b = board.data;
    if (!b) return null;
    const list: KmPerson[] = b.carriers.map((c) => {
      const places = b.assignments.filter((x) => x.carrierId === c.id);
      const shift = places[0]?.shift ?? null;
      const region = regionNames(b.regions.filter((r) => places.some((a) => a.shift === shift && a.regionId === r.id)));
      return { id: c.id, phone: c.phone, who: upperTr(c.fullName), fullName: c.fullName, plate: c.plate ?? '', color: c.color, shift, region };
    }).sort((x, y) => x.fullName.localeCompare(y.fullName, 'tr'));
    const byWho = new Map(list.map((p) => [p.who, p]));
    const meta = (who: string) => { const p = byWho.get(who); return { shift: p?.shift ? SHIFT_LABEL[p.shift] : '', region: p?.region.replace(/ Bölgesi$/, '') ?? '' }; };
    return { list, byWho, meta };
  }, [board.data]);
}

/** KM listesi: sunucudan, sunucusuz gösterimde bu tarayıcıdan */
export function useKmList(hepsi: boolean) {
  const yerel = useKmStore((s) => s.records);
  const setYerel = useKmStore((s) => s.setReview);
  const qc = useQueryClient();
  // Canlı bildirim kaçarsa (sunucu uyuyup uyandıysa) liste yine de tazelenir
  const key = ['km', hepsi ? 'hepsi' : 'son'];
  const q = useQuery({
    queryKey: key, enabled: !DEMO, refetchInterval: 10 * 60_000, refetchOnWindowFocus: true, placeholderData: keepPreviousData,
    queryFn: async () => {
      const eski = qc.getQueryData<KmListe>(key);
      const yeni = await api<KmListe>(`/km?${new URLSearchParams(eski ? { sonra: eski.at } : hepsi ? { hepsi: '1' } : {})}`);
      return { at: yeni.at, records: [...new Map([...(eski?.records ?? []), ...yeni.records].map((r) => [r.id, r])).values()] };
    },
  });
  const m = useMutation({
    mutationFn: (v: { id: number; review: Review }) => api(`/km/${v.id}`, { method: 'PATCH', json: { review: v.review } }),
    onMutate: (v) => qc.setQueriesData<KmListe>({ queryKey: ['km'] }, (l) => l && { ...l, records: l.records.map((r) => (r.id === v.id ? { ...r, review: v.review } : r)) }),
    onError: (e: Error) => { toast.error(e.message); void qc.invalidateQueries({ queryKey: ['km'] }); },
  });
  const records = useMemo(() => (DEMO ? allRecords(yerel) : q.data?.records), [yerel, q.data]);
  const setReview = (r: KmRecord, review: Review) => (DEMO ? setYerel(r.key, review) : r.id && m.mutate({ id: r.id, review }));
  return { records, setReview, error: q.data ? null : q.error };
}

export const useKuryeErisim = (enabled: boolean) => useQuery({ queryKey: ['km-erisim'], queryFn: () => api<KuryeErisim[]>('/km/erisim'), enabled });
/** Kişisel giriş bağlantısını üretme ve bütün girişleri kapatma */
export function useErisimIslemleri() {
  const qc = useQueryClient();
  const onSettled = () => void qc.invalidateQueries({ queryKey: ['km-erisim'] });
  const onError = (e: Error) => toast.error(e.message);
  return {
    davet: useMutation({ mutationFn: (id: number) => api<{ kod: string }>(`/km/erisim/${id}`, { method: 'POST' }), onSettled, onError }),
    kapat: useMutation({ mutationFn: (id: number) => api(`/km/erisim/${id}`, { method: 'DELETE' }), onSettled, onError }),
  };
}
export const useVeriSorumlusu = (enabled: boolean) => useQuery({ queryKey: ['km-veri-sorumlusu'], queryFn: () => api<{ deger: VeriSorumlusu | null }>('/km/veri-sorumlusu'), enabled });
export function useVeriSorumlusuKaydet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: VeriSorumlusu) => api<{ deger: VeriSorumlusu }>('/km/veri-sorumlusu', { method: 'PUT', json: v }),
    onSuccess: (v) => { qc.setQueryData(['km-veri-sorumlusu'], v); toast.success('KVKK bilgileri kaydedildi'); },
    onError: (e: Error) => toast.error(e.message),
  });
}
export const useHatirlatmaAyar = (enabled: boolean) => useQuery({ queryKey: ['km-hatirlatma'], queryFn: () => api<HatirlatmaAyar>('/km/hatirlatma'), enabled });
export function useHatirlatmaKaydet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: HatirlatmaAyar) => api<HatirlatmaAyar>('/km/hatirlatma', { method: 'PUT', json: v }),
    onSuccess: (v) => { qc.setQueryData(['km-hatirlatma'], v); toast.success('Hatırlatma saatleri kaydedildi'); },
    onError: (e: Error) => toast.error(e.message),
  });
}
