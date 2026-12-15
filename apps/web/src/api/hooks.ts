import { useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { toast } from 'sonner';
import { create } from 'zustand';
import type {
  Adjacency, Assignment, Board, Carrier, CarrierInput, District, Neighborhood, Page, Region, RegionInput, Road, Shift,
} from '@tms/shared';
import { api, apiUrl } from '../lib/api';

const STATIC = { staleTime: Infinity, gcTime: Infinity } as const;

/* ---------- Referans veri ---------- */
export const useDistricts = () => useQuery({ queryKey: ['districts'], queryFn: () => api<District[]>('/districts'), ...STATIC });
export const useNeighborhoods = () => useQuery({ queryKey: ['neighborhoods'], queryFn: () => api<Neighborhood[]>('/neighborhoods'), ...STATIC });
export const useAdjacency = () => useQuery({ queryKey: ['adjacency'], queryFn: () => api<Adjacency[]>('/adjacency'), ...STATIC });
export const useGeo = <T = GeoJSON.FeatureCollection>(path: string) =>
  useQuery({ queryKey: ['geo', path], queryFn: () => api<T>('/geo/' + path), ...STATIC });

export type NeighborhoodDetail = Neighborhood & {
  roads: { id: number; name: string; type: string; lengthM: number }[];
  neighbors: { id: number; name: string; districtName: string; sharedM: number }[];
};
export const useNeighborhoodDetail = (id: number | null) =>
  useQuery({ queryKey: ['neighborhood', id], queryFn: () => api<NeighborhoodDetail>(`/neighborhoods/${id}`), enabled: id != null, ...STATIC });

export const useRoads = (params: Record<string, string | number | undefined>) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
  return useQuery({ queryKey: ['roads', qs.toString()], queryFn: () => api<Page<Road>>('/roads?' + qs), placeholderData: keepPreviousData, staleTime: 60_000 });
};

export const useActivity = () => useQuery({
  queryKey: ['activity'], queryFn: () => api<{ id: number; at: string; action: string; summary: string; userName: string | null }[]>('/activity?limit=40'),
});

/* ---------- Pano ---------- */
export const useBoard = () => useQuery({ queryKey: ['board'], queryFn: () => api<Board>('/board') });

/** Sunucudaki değişiklikleri (başka kullanıcılar dahil) dinler ve panoyu tazeler. */
export function useLiveUpdates() {
  const qc = useQueryClient();
  useEffect(() => {
    if (typeof EventSource === 'undefined' || import.meta.env.VITE_DEMO === '1') return;
    const es = new EventSource(apiUrl('/events'));
    let t: ReturnType<typeof setTimeout> | undefined;
    es.addEventListener('change', () => {
      clearTimeout(t);
      t = setTimeout(() => { qc.invalidateQueries({ queryKey: ['board'] }); qc.invalidateQueries({ queryKey: ['activity'] }); }, 150);
    });
    return () => { clearTimeout(t); es.close(); };
  }, [qc]);
}

/* ---------- Geri al ---------- */
interface UndoEntry { label: string; run: () => Promise<unknown> }
export const useUndo = create<{ stack: UndoEntry[]; push: (e: UndoEntry) => void; pop: () => UndoEntry | undefined }>((set, get) => ({
  stack: [],
  push: (e) => set((s) => ({ stack: [...s.stack.slice(-29), e] })),
  pop: () => { const s = get().stack; const e = s.at(-1); set({ stack: s.slice(0, -1) }); return e; },
}));

const onError = (e: Error) => toast.error(e.message);

/** Pano mutasyonları: iyimser güncelleme + geri alma kaydı */
export function useBoardActions() {
  const qc = useQueryClient();
  const push = useUndo((s) => s.push);
  const get = () => qc.getQueryData<Board>(['board']);
  const set = (fn: (b: Board) => Board) => { const b = get(); if (b) qc.setQueryData(['board'], fn(structuredClone(b))); };
  const refresh = () => qc.invalidateQueries({ queryKey: ['board'] });

  const move = useMutation({
    mutationFn: (v: { id: number; regionId: number; position: number; silent?: boolean }) =>
      api<Assignment>(`/assignments/${v.id}`, { method: 'PATCH', json: { regionId: v.regionId, position: v.position } }),
    onMutate: (v) => {
      const b = get();
      const a = b?.assignments.find((x) => x.id === v.id);
      if (!b || !a) return;
      if (!v.silent) push({ label: 'Kart taşıma', run: () => move.mutateAsync({ id: v.id, regionId: a.regionId, position: a.position, silent: true }) });
      set((d) => {
        const me = d.assignments.find((x) => x.id === v.id)!;
        const col = d.assignments.filter((x) => x.regionId === v.regionId && x.shift === me.shift && x.id !== me.id).sort((p, q) => p.position - q.position);
        col.splice(Math.min(v.position, col.length), 0, me);
        const old = me.regionId;
        me.regionId = v.regionId;
        col.forEach((x, i) => { x.position = i; });
        d.assignments.filter((x) => x.regionId === old && x.shift === me.shift).sort((p, q) => p.position - q.position).forEach((x, i) => { x.position = i; });
        return d;
      });
    },
    onError, onSettled: refresh,
  });

  const assign = useMutation({
    mutationFn: (v: { shift: Shift; neighborhoodIds: number[]; assignmentId: number | null; silent?: boolean }) =>
      api('/neighborhoods/assign', { method: 'POST', json: { shift: v.shift, neighborhoodIds: v.neighborhoodIds, assignmentId: v.assignmentId } }),
    onMutate: (v) => {
      const b = get();
      if (!b) return;
      if (!v.silent) {
        const prev = new Map<number | null, number[]>();
        for (const n of v.neighborhoodIds) {
          const owner = b.assignments.find((a) => a.shift === v.shift && a.neighborhoodIds.includes(n))?.id ?? null;
          (prev.get(owner) ?? prev.set(owner, []).get(owner)!).push(n);
        }
        push({ label: 'Mahalle ataması', run: () => Promise.all([...prev].map(([assignmentId, ids]) => assign.mutateAsync({ shift: v.shift, neighborhoodIds: ids, assignmentId, silent: true }))) });
      }
      set((d) => {
        for (const a of d.assignments) if (a.shift === v.shift) a.neighborhoodIds = a.neighborhoodIds.filter((n) => !v.neighborhoodIds.includes(n));
        const t = d.assignments.find((a) => a.id === v.assignmentId);
        if (t) t.neighborhoodIds.push(...v.neighborhoodIds);
        return d;
      });
    },
    onError, onSettled: refresh,
  });

  const addToShift = useMutation({
    mutationFn: (v: { carrierId: number; regionId: number; shift: Shift }) => api<Assignment>('/assignments', { method: 'POST', json: v }),
    onError, onSettled: refresh,
  });
  const removeFromShift = useMutation({
    mutationFn: (id: number) => api(`/assignments/${id}`, { method: 'DELETE' }),
    onSuccess: () => toast.success('Taşımacı vardiyadan çıkarıldı'), onError, onSettled: refresh,
  });

  const saveCarrier = useMutation({
    mutationFn: (v: { id?: number; data: CarrierInput & { regionId?: number; shift?: Shift } }) =>
      v.id ? api<Carrier>(`/carriers/${v.id}`, { method: 'PATCH', json: v.data }) : api<Carrier>('/carriers', { method: 'POST', json: v.data }),
    onSuccess: () => toast.success('Taşımacı kaydedildi'), onError, onSettled: refresh,
  });
  const deleteCarrier = useMutation({
    mutationFn: (id: number) => api(`/carriers/${id}`, { method: 'DELETE' }),
    onSuccess: () => toast.success('Taşımacı silindi'), onError, onSettled: refresh,
  });

  const saveRegion = useMutation({
    mutationFn: (v: { id?: number; data: Partial<RegionInput> }) =>
      v.id ? api<Region>(`/regions/${v.id}`, { method: 'PATCH', json: v.data }) : api<Region>('/regions', { method: 'POST', json: v.data }),
    onSuccess: () => toast.success('Bölge kaydedildi'), onError, onSettled: refresh,
  });
  const deleteRegion = useMutation({
    mutationFn: (id: number) => api(`/regions/${id}`, { method: 'DELETE' }),
    onSuccess: () => toast.success('Bölge silindi'), onError, onSettled: refresh,
  });

  return { move, assign, addToShift, removeFromShift, saveCarrier, deleteCarrier, saveRegion, deleteRegion };
}

/* ---------- Türetilmiş model ---------- */
export interface Load { neighborhoods: number; streets: number; avenues: number; km: number }

export function useModel(shift: Shift) {
  const board = useBoard();
  const nbs = useNeighborhoods();
  const districts = useDistricts();
  return useMemo(() => {
    const b = board.data, n = nbs.data, d = districts.data;
    if (!b || !n || !d) return null;
    const nbById = new Map(n.map((x) => [x.id, x]));
    const carrierById = new Map(b.carriers.map((c) => [c.id, c]));
    const regionById = new Map(b.regions.map((r) => [r.id, r]));
    const shiftAssignments = b.assignments.filter((a) => a.shift === shift);
    const owner = new Map<number, Assignment>();
    for (const a of shiftAssignments) for (const id of a.neighborhoodIds) owner.set(id, a);
    const load = (ids: number[]): Load => {
      let streets = 0, avenues = 0, km = 0;
      for (const id of ids) { const x = nbById.get(id); if (x) { streets += x.streetCount - x.avenueCount; avenues += x.avenueCount; km += x.roadKm; } }
      return { neighborhoods: ids.length, streets, avenues, km };
    };
    const columns = b.regions.map((r) => ({
      region: r,
      cards: shiftAssignments.filter((a) => a.regionId === r.id).sort((p, q) => p.position - q.position),
    }));
    /** Taşımacının hangi vardiyalarda nerede olduğu */
    const carrierPlaces = (carrierId: number) => b.assignments.filter((a) => a.carrierId === carrierId)
      .map((a) => ({ assignment: a, region: regionById.get(a.regionId)! }));
    return { board: b, neighborhoods: n, districts: d, nbById, carrierById, regionById, shiftAssignments, owner, load, columns, carrierPlaces };
  }, [board.data, nbs.data, districts.data, shift]);
}
export type Model = NonNullable<ReturnType<typeof useModel>>;
